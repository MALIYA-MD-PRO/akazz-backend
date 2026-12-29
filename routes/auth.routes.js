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
  return raw.replace(/\/+$/, '');
}

/* ═══════════════════════════════════════════════════════════════
   POST /api/auth/google
   Handles TWO flows with one endpoint:
     1. JSON POST (AJAX fetch)      → returns { user }
     2. Form POST (Google redirect) → verifies CSRF, redirects to frontend
   ═══════════════════════════════════════════════════════════════ */
router.post(
  '/google',
  asyncHandler(async (req, res) => {
    console.log('[auth] ─────────────────────────────');
    console.log('[auth] POST /api/auth/google received');
    console.log('[auth] content-type:', req.headers['content-type']);

    const contentType = String(req.headers['content-type'] || '');
    const isFormPost = contentType.includes('application/x-www-form-urlencoded');
    const fe = frontendUrl();

    const body = req.body || {};
    const credential = body.credential;
    const bodyCsrf = body.g_csrf_token;
    const cookieCsrf = req.cookies && req.cookies.g_csrf_token;

    // ── CSRF check (form POST only) ───────────────────────────
    if (isFormPost && cookieCsrf && bodyCsrf && cookieCsrf !== bodyCsrf) {
      console.warn('[auth] CSRF token mismatch');
      return res.redirect(303, `${fe}/profile.html?auth=csrf_failed`);
    }

    if (!credential) {
      console.warn('[auth] no credential in body');
      if (isFormPost) {
        return res.redirect(303, `${fe}/profile.html?auth=missing_credential`);
      }
      return res.status(400).json({ error: 'Missing credential' });
    }

    // ── Verify Google ID token ────────────────────────────────
    let payload;
    try {
      const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
      const ticket = await client.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
      console.log('[auth] ✓ token verified:', {
        aud: payload.aud,
        email: payload.email,
        sub: payload.sub,
        name: payload.name,
      });
    } catch (verifyErr) {
      console.error('[auth] ✗ token verification failed:', verifyErr.message);
      if (isFormPost) {
        return res.redirect(303, `${fe}/profile.html?auth=invalid_token`);
      }
      return res.status(401).json({ error: 'Invalid token' });
    }

    if (!payload || !payload.sub || !payload.email) {
      console.error('[auth] token payload missing required fields');
      if (isFormPost) {
        return res.redirect(303, `${fe}/profile.html?auth=invalid_token`);
      }
      return res.status(400).json({ error: 'Invalid Google token payload' });
    }

    // ── MANUAL FIND-OR-CREATE (no upsert — easier to debug) ───
    // Step A: try to find by googleSub (normal case)
    let user = await User.findOne({ googleSub: payload.sub });
    console.log('[auth] find by googleSub:', user ? 'FOUND' : 'not found');

    // Step B: if not found, try by email (link existing record)
    if (!user) {
      user = await User.findOne({ email: payload.email });
      console.log('[auth] find by email:', user ? 'FOUND (will link googleSub)' : 'not found');
    }

    // Step C: update or create
    try {
      if (user) {
        user.googleSub = payload.sub;
        user.fullName = payload.name || user.fullName || '';
        user.email = payload.email || user.email || '';
        user.avatarUrl = payload.picture || user.avatarUrl || '';
        user.lastLoginAt = new Date();
        await user.save();
        console.log('[auth] ✓ user updated:', user._id.toString());
      } else {
        user = await User.create({
          googleSub: payload.sub,
          fullName: payload.name || '',
          email: payload.email || '',
          avatarUrl: payload.picture || '',
          phone: '',
          deliveryAddress: '',
          lastLoginAt: new Date(),
        });
        console.log('[auth] ✓ user created:', user._id.toString());
      }
    } catch (dbErr) {
      console.error('[auth] ✗ DB operation failed:', dbErr.message);
      console.error('[auth] DB error details:', {
        name: dbErr.name,
        code: dbErr.code,
        keyPattern: dbErr.keyPattern,
        keyValue: dbErr.keyValue,
      });
      // Re-throw so error handler catches it (still logs full detail)
      throw dbErr;
    }

    // ── Set session cookie ────────────────────────────────────
    res.cookie(USER_COOKIE, signUser(user), userCookieOpts());
    console.log('[auth] ✓ session cookie set for', user.email);

    // ── Respond based on request type ─────────────────────────
    if (isFormPost) {
      console.log('[auth] → 303 redirect to frontend');
      return res.redirect(303, `${fe}/profile.html?auth=success`);
    }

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
