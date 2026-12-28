const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

// ── Helmet ──────────────────────────────────────────────────────
const helmetConfig = helmet({
  contentSecurityPolicy: false, // API-only, no HTML served
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

// ── CORS ────────────────────────────────────────────────────────
// Vercel frontend calls API with credentials: 'include'
// → must allow credentials: true + explicit origin (NOT *)
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const corsConfig = cors({
  origin(origin, cb) {
    // Allow requests with no Origin (curl, Railway health checks)
    if (!origin) return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    console.warn('[cors] blocked origin:', origin);
    return cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

// ── Global API rate limiter ─────────────────────────────────────
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,       // 1 minute
  max: 300,                   // 300 req/min per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
});

// ── Strict limiter for owner unlock (brute-force protection) ────
const ownerUnlockLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 minutes
  max: 20,                     // 20 attempts per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many unlock attempts. Try again later.' },
});

// ── Order creation limiter (spam protection) ────────────────────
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
