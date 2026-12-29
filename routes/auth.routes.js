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

/* ── Canonical frontend URL ──────────────────────────────────── */
function frontendUrl() {
  const raw = (process.env.CORS_ORIGIN || '').split(',')[0].trim();
  return raw.replace(/\/+$/, ''); // strip trailing slash
}

/* ═══════════════════════════════════════════════════════════════
   POST /api/auth/google
   Handles TWO flows with one endpoint:
     1. JSON POST (AJAX fetch)      → returns { user }
     2. Form POST (Google redirect) → verifies CSRF, redirects to frontend

   Google's redirect UX mode POSTs form-encoded data with:
     - credential      (JWT ID token)
     - g_csrf_token    (form field, must match cookie)
   ═══════════════════════════════════════════════════════════════ */
router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const contentType = String(req.headers['content-type'] || '');
    const isFormPost = contentType.includes('application/x-www-form-urlencoded');
    const fe = frontendUrl();

    const body = req.body || {};
    const credential = body.credential;
    const bodyCsrf = body.g_csrf_token;
    const cookieCsrf = req.cookies && req.cookies.g_csrf_token;

    // ── CSRF check (only for form POST / redirect mode) ────────
    // Google sets BOTH a cookie and a form field. If both are present,
    // they must match — otherwise it's a CSRF attempt.
    if (isFormPost && cookieCsrf && bodyCsrf && cookieCsrf !== bodyCsrf) {
      console.warn('[auth] CSRF token mismatch');
      return res.redirect(303, `${fe}/profile.html?auth=csrf_failed`);
    }

    if (!credential) {
      if (isFormPost) {
        return res.redirect(303, `${fe}/profile.html?auth=missing_credential`);
      }
      return res.status(400).json({ error: 'Missing credential' });
    }

    // ── Verify Google ID token ────────────────────────────────
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();

    if (!p || !p.sub || !p.email) {
      if (isFormPost) {
        return res.redirect(303, `${fe}/profile.html?auth=invalid_token`);
      }
      return res.status(400).json({ error: 'Invalid Google token payload' });
    }

    // ── Upsert user (preserve phone + deliveryAddress) ────────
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

    // ── Set session cookie ────────────────────────────────────
    res.cookie(USER_COOKIE, signUser(user), userCookieOpts());

    // ── Respond based on request type ─────────────────────────
    if (isFormPost) {
      // Redirect flow — user is currently on Railway URL
      // Send them back to the frontend
      return res.redirect(303, `${fe}/profile.html?auth=success`);
    }

    // JSON flow — return user object
    res.json({ user });
  })
);

/* ── GET /api/auth/me ────────────────────────────────────────── */
router.get(
  '/me',
  requireUser,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  })
);

/* ── PATCH /api/auth/profile ─────────────────────────────────── */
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

/* ── POST /api/auth/logout ───────────────────────────────────── */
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
