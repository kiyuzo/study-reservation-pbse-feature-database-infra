const express = require('express');
const crypto = require('crypto');
const { sendProblem, PROBLEM_TYPES } = require('../problem');
const { logSecurityEvent } = require('../security/audit-logger');
const { hashPassword, verifyPassword, verifyAgainstDummy } = require('../auth/passwords');
const { PREDEFINED_PERSONAS, mintToken } = require('../auth/tokens');
const userStore = require('../store/users');
const { rateLimit, createFailureTracker, tooManyRequests } = require('../middleware/rate-limit');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = ['student-a', 'student-b', 'student-limited', 'staff-admin'];
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// Rate limiters
const signupLimiter = rateLimit({
  name: 'auth.signup_rate_limit',
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10
});

const loginLimiter = rateLimit({
  name: 'auth.login_rate_limit',
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20
});

// Per-account brute-force lockout (5 failures -> 15 min lock)
const loginFailures = createFailureTracker({
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000
});

function toPublicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at
  };
}

/**
 * POST /v1/auth/signup
 * Body: { name, email, password, role }
 */
router.post('/signup', signupLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = typeof body.role === 'string' ? body.role.trim() : '';

    const invalidParams = [];
    if (!name || name.length < 2 || name.length > 100) {
      invalidParams.push({ name: 'name', reason: 'Must be between 2 and 100 characters.' });
    }
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      invalidParams.push({ name: 'email', reason: 'Must be a valid email address.' });
    }
    if (!password || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      invalidParams.push({
        name: 'password',
        reason: `Must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`
      });
    }
    if (!VALID_ROLES.includes(role)) {
      invalidParams.push({
        name: 'role',
        reason: `Must be one of: ${VALID_ROLES.join(', ')}.`
      });
    }

    if (invalidParams.length > 0) {
      return sendProblem(res, {
        status: 422,
        type: PROBLEM_TYPES.VALIDATION_FAILED,
        title: 'Validation failed',
        detail: invalidParams.map((p) => `${p.name}: ${p.reason}`).join(' '),
        instance: req.originalUrl,
        invalidParams
      });
    }

    // In production, block self-registration as staff-admin unless explicitly enabled
    if (
      role === 'staff-admin' &&
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_ADMIN_SIGNUP !== '1'
    ) {
      logSecurityEvent({
        event: 'auth.signup.denied',
        actorId: email,
        method: req.method,
        path: req.originalUrl,
        result: 'denied',
        reason: 'admin_self_signup_disabled',
        requestId: req.id
      });
      return sendProblem(res, {
        status: 403,
        type: 'https://api.library.example/problems/forbidden',
        title: 'Admin registration disabled',
        detail: 'Library Staff accounts cannot be self-registered in production.',
        instance: req.originalUrl
      });
    }

    const passwordHash = await hashPassword(password);
    let created;
    try {
      created = await userStore.createUser({
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash,
        role
      });
    } catch (err) {
      if (err && err.code === 'DUPLICATE_EMAIL') {
        logSecurityEvent({
          event: 'auth.signup.conflict',
          actorId: email,
          method: req.method,
          path: req.originalUrl,
          result: 'denied',
          reason: 'duplicate_email',
          requestId: req.id
        });
        return sendProblem(res, {
          status: 409,
          type: PROBLEM_TYPES.CONFLICT,
          title: 'Email already registered',
          detail: 'An account with this email address already exists.',
          instance: req.originalUrl
        });
      }
      throw err;
    }

    logSecurityEvent({
      event: 'auth.signup.success',
      actorId: created.id,
      method: req.method,
      path: req.originalUrl,
      result: 'success',
      requestId: req.id,
      metadata: { role: created.role }
    });

    return res.status(201).json({ user: toPublicUser(created) });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /v1/auth/login
 * Body: { email, password }
 */
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return sendProblem(res, {
        status: 400,
        type: PROBLEM_TYPES.BAD_REQUEST,
        title: 'Missing credentials',
        detail: 'Email and password are required.',
        instance: req.originalUrl
      });
    }

    // Check per-account lockout
    const lockRemaining = loginFailures.lockedFor(email);
    if (lockRemaining > 0) {
      return tooManyRequests(req, res, lockRemaining, 'account_locked');
    }

    const user = await userStore.findByEmail(email);
    const check = user
      ? await verifyPassword(password, user.password_hash)
      : await verifyAgainstDummy(password);

    if (!user || !check.ok) {
      loginFailures.recordFailure(email);
      logSecurityEvent({
        event: 'auth.login.failure',
        actorId: user ? user.id : 'anonymous',
        method: req.method,
        path: req.originalUrl,
        result: 'denied',
        reason: 'invalid_credentials',
        requestId: req.id
      });
      return sendProblem(res, {
        status: 401,
        type: 'https://api.library.example/problems/unauthorized',
        title: 'Invalid credentials',
        detail: 'Invalid email or password.',
        instance: req.originalUrl
      });
    }

    // Successful login: reset failure tracker & upgrade legacy hash if needed
    loginFailures.reset(email);
    if (check.needsRehash) {
      const upgraded = await hashPassword(password);
      await userStore.updatePasswordHash(user.id, upgraded);
    }
    await userStore.recordLogin(user.id);

    const persona = PREDEFINED_PERSONAS[user.role];
    const scopes = persona ? persona.scopes : [];
    const token = mintToken({
      subject: user.id,
      scopes
    });

    logSecurityEvent({
      event: 'auth.login.success',
      actorId: user.id,
      method: req.method,
      path: req.originalUrl,
      result: 'success',
      requestId: req.id,
      metadata: { role: user.role }
    });

    return res.status(200).json({
      token,
      user: toPublicUser(user)
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /v1/auth/me
 * Returns the authenticated user's profile (if backed by a DB account).
 */
router.get('/me', async (req, res, next) => {
  try {
    if (!req.principal) {
      return sendProblem(res, {
        status: 401,
        type: 'https://api.library.example/problems/unauthorized',
        title: 'Authentication is required',
        detail: 'A valid Bearer token is required.',
        instance: req.originalUrl
      });
    }

    const row = await userStore.findById(req.principal.subject);
    return res.status(200).json({
      authenticated: true,
      user: row ? toPublicUser(row) : null,
      principal: req.principal
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
