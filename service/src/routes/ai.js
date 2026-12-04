const express = require('express');
const { sendProblem, unauthorized, PROBLEM_TYPES } = require('../problem');
const { requireScope } = require('../auth/require-scope');
const { logSecurityEvent } = require('../security/audit-logger');
const { handleAssistantChat, buildResearchAnalytics } = require('../ai/assistant');
const { logResearchQuery } = require('../store/ai');

const router = express.Router();

/**
 * POST /v1/ai/chat
 * Authenticated AI Library Assistant endpoint.
 */
router.post('/chat', async (req, res, next) => {
  try {
    if (!req.principal) {
      logSecurityEvent({
        event: 'ai.chat.unauthorized',
        actorId: 'anonymous',
        method: req.method,
        path: req.originalUrl,
        result: 'denied',
        requestId: req.id
      });
      return unauthorized(res);
    }

    const body = req.body || {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const currentPath = typeof body.currentPath === 'string' ? body.currentPath.slice(0, 120) : '/';

    if (!message || message.length > 500) {
      return sendProblem(res, {
        status: 422,
        type: PROBLEM_TYPES.VALIDATION_FAILED,
        title: 'Validation failed',
        detail: 'Message must be between 1 and 500 characters.',
        instance: req.originalUrl
      });
    }

    const result = await handleAssistantChat({
      message,
      currentPath,
      principal: req.principal
    });

    logSecurityEvent({
      event: 'ai.chat.success',
      actorId: req.principal.subject,
      method: req.method,
      path: req.originalUrl,
      result: 'success',
      requestId: req.id
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /v1/ai/queries/log
 * Logs an anonymized research query from portal search inputs.
 */
router.post('/queries/log', async (req, res, next) => {
  try {
    if (!req.principal) {
      return unauthorized(res);
    }
    const body = req.body || {};
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const source = typeof body.source === 'string' ? body.source.slice(0, 40) : 'portal_search';

    if (!query || query.length < 3 || query.length > 300) {
      return sendProblem(res, {
        status: 422,
        type: PROBLEM_TYPES.VALIDATION_FAILED,
        title: 'Validation failed',
        detail: 'Query must be between 3 and 300 characters.',
        instance: req.originalUrl
      });
    }

    const saved = await logResearchQuery(query, source);
    return res.status(201).json(saved);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /v1/ai/analytics
 * Staff/Admin-only Student Research Analytics endpoint.
 */
router.get('/analytics', requireScope('admin:manage'), async (req, res, next) => {
  try {
    const startDate = typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
      ? req.query.startDate
      : undefined;
    const endDate = typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
      ? req.query.endDate
      : undefined;
    const domain = typeof req.query.domain === 'string' ? req.query.domain : 'all';
    const topic = typeof req.query.topic === 'string' ? req.query.topic : 'all';
    const period = req.query.period === 'week' ? 'week' : 'day';
    const includeSample = req.query.includeSample !== 'false';

    const data = await buildResearchAnalytics({
      startDate,
      endDate,
      domain,
      topic,
      period,
      includeSample
    });

    logSecurityEvent({
      event: 'ai.analytics.read',
      actorId: req.principal.subject,
      method: req.method,
      path: req.originalUrl,
      result: 'success',
      requestId: req.id
    });

    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
