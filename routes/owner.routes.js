const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {
  OWNER_COOKIE,
  ownerCookieOpts,
  signOwner,
} = require('../middleware/auth');
const { ownerUnlockLimiter } = require('../middleware/security');

const router = express.Router();

/* ═══════════════════════════════════════════════════════════════
   POST /api/owner/unlock
   Body: { code }  ← 6-digit PIN from owner-shot.html
   Rate-limited + constant-time comparison → sets HttpOnly owner cookie (12h)
   ═══════════════════════════════════════════════════════════════ */
router.post('/unlock', ownerUnlockLimiter, (req, res) => {
  const { code } = req.body || {};
  const expected = String(process.env.OWNER_ACCESS_CODE || '');

  if (!code || !expected) {
    return res.status(401).json({ error: 'Invalid code' });
  }

  // Constant-time comparison — prevents timing side-channels
  const a = Buffer.from(String(code), 'utf8');
  const b = Buffer.from(expected, 'utf8');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Invalid code' });
  }

  res.cookie(OWNER_COOKIE, signOwner(), ownerCookieOpts());
  res.json({ ok: true });
});

/* ═══════════════════════════════════════════════════════════════
   GET /api/owner/session — is the owner cookie still valid?
   ═══════════════════════════════════════════════════════════════ */
router.get('/session', (req, res) => {
  try {
    const token = req.cookies && req.cookies[OWNER_COOKIE];
    if (!token) return res.json({ unlocked: false });
    jwt.verify(token, process.env.OWNER_SESSION_SECRET);
    res.json({ unlocked: true });
  } catch (e) {
    res.json({ unlocked: false });
  }
});

/* ═══════════════════════════════════════════════════════════════
   POST /api/owner/lock — clear owner cookie
   ═══════════════════════════════════════════════════════════════ */
router.post('/lock', (req, res) => {
  res.clearCookie(OWNER_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
  res.json({ ok: true });
});

module.exports = router;
