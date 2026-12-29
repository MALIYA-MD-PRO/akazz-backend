const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

/* ── Helmet ──────────────────────────────────────────────────── */
const helmetConfig = helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

/* ── CORS ────────────────────────────────────────────────────── */
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * CORS delegate function.
 *
 * IMPORTANT: Google Identity Services in `ux_mode: "redirect"` POSTs a
 * full-page form from accounts.google.com (Safari sometimes sends
 * `Origin: null`). No JavaScript reads the response — CORS is not a
 * security boundary here. Protection comes from:
 *   - Google's signed ID token (verified server-side)
 *   - g_csrf_token double-submit check
 *
 * So we let `/api/auth/google` accept any origin; every other endpoint
 * still enforces the strict allowlist.
 */
const corsConfig = cors((req, callback) => {
  const origin = req.header('Origin');

  // 1. Google redirect form POST → always allow
  if (req.path === '/api/auth/google') {
    return callback(null, { origin: true, credentials: true });
  }

  // 2. No Origin header (same-origin, curl, health checks) → allow
  if (!origin) {
    return callback(null, { origin: true, credentials: true });
  }

  // 3. Safari sends the literal string "null" for the redirect POST
  if (origin === 'null') {
    return callback(null, { origin: true, credentials: true });
  }

  // 4. Normal allowlist check
  if (allowedOrigins.includes(origin)) {
    return callback(null, { origin: true, credentials: true });
  }

  console.warn('[cors] blocked origin:', origin, 'path:', req.path);
  return callback(new Error('Not allowed by CORS'));
});

/* ── Global API rate limiter ─────────────────────────────────── */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
});

/* ── Owner unlock limiter ────────────────────────────────────── */
const ownerUnlockLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many unlock attempts. Try again later.' },
});

/* ── Order creation limiter ──────────────────────────────────── */
const orderLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many orders — please wait a moment.' },
});

module.exports = {
  helmetConfig,
  corsConfig,
  apiLimiter,
  ownerUnlockLimiter,
  orderLimiter,
};
