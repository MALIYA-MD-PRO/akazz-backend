const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const asyncHandler = require('../middleware/asyncHandler');
const {
  USER_COOKIE,
  userCookieOpts,
  signUser,
  requireUser,
} = require('../middleware/auth');

const router = express.Router();

/* ── Helper: read the site's canonical frontend URL ───────────── */
function frontendUrl() {
  return (process.env.CORS_ORIGIN || '').split(',')[0].trim();
}

/* ═══════════════════════════════════════════════════════════════
   POST /api/auth/google
   Body: { credential }  ← Google ID token from GSI
   Verifies with google-auth-library, upserts User, sets HttpOnly cookie.
   Preserves user-edited phone & deliveryAddress on repeat logins.
   ═══════════════════════════════════════════════════════════════ */
router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const { credential } = req.body || {};
    if (!credential) {
      return res.status(400).json({ error: 'Missing credential' });
    }

    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();

    if (!p || !p.sub || !p.email) {
      return res.status(400).json({ error: 'Invalid Google token payload' });
    }

    // Upsert — auto-save googleSub, fullName, email, avatarUrl, lastLoginAt
    // but DO NOT overwrite user-edited phone & deliveryAddress
    const user = await User.findOneAndUpdate(
      { googleSub: p.sub },
      {
        $set: {
          fullName: p.name || '',
          email: p.email || '',
          avatarUrl: p.picture || '',
          lastLoginAt: new Date(),
        },
        $setOnInsert: {
          googleSub: p.sub,
          phone: '',
          deliveryAddress: '',
        },
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      }
    ).lean();

    res.cookie(USER_COOKIE, signUser(user), userCookieOpts());
    res.json({ user });
  })
);

/* ═══════════════════════════════════════════════════════════════
   GET /api/auth/me — return current signed-in user
   ═══════════════════════════════════════════════════════════════ */
router.get(
  '/me',
  requireUser,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  })
);

/* ═══════════════════════════════════════════════════════════════
   PATCH /api/auth/profile — user edits phone + deliveryAddress
   Body: { phone, deliveryAddress }
   ═══════════════════════════════════════════════════════════════ */
router.patch(
  '/profile',
  requireUser,
  asyncHandler(async (req, res) => {
    const { phone, deliveryAddress } = req.body || {};
    const update = {};

    if (typeof phone === 'string') {
      update.phone = phone.trim().slice(0, 40);
    }
    if (typeof deliveryAddress === 'string') {
      update.deliveryAddress = deliveryAddress.trim().slice(0, 500);
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'Nothing to update' });
    }

    const user = await User.findByIdAndUpdate(
      req.userId,
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  })
);

/* ═══════════════════════════════════════════════════════════════
   POST /api/auth/logout — clear session cookie
   ═══════════════════════════════════════════════════════════════ */
router.post('/logout', (req, res) => {
  res.clearCookie(USER_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
  res.json({ ok: true });
});

module.exports = router;
