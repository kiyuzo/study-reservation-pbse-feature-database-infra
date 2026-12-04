/**
 * Baseline HTTP security headers (helmet-equivalent, no dependency).
 */

function securityHeaders(req, res, next) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  // The API only returns JSON; lock it down. /docs renders Swagger UI HTML,
  // so it keeps its own (default) policy.
  const isDocs = req.path === '/docs' || req.path.startsWith('/docs/');
  if (!isDocs) {
    res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }

  if (process.env.NODE_ENV === 'production') {
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Never cache credentials / tokens.
  if (req.path.startsWith('/v1/auth')) {
    res.set('Cache-Control', 'no-store');
    res.set('Pragma', 'no-cache');
  }

  next();
}

module.exports = { securityHeaders };
