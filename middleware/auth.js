const jwt = require('jsonwebtoken');

/* ── Cookie names ─────────────────────────────────────────────── */
const USER_COOKIE = 'akazz_session';
const OWNER_COOKIE = 'akazz_owner';

/* ── Cookie options — Vercel (frontend) ↔ Railway (backend) ──── */
// Must be SameSite=None + Secure for cross-origin; HttpOnly blocks JS access
function userCookieOpts() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  };
}

function ownerCookieOpts() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 12 * 60 * 60 * 1000, // 12 hours
  };
}

/* ── Token signing ────────────────────────────────────────────── */
function signUser(user) {
  return jwt.sign(
    { uid: user._id.toString(), email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  );
}

function signOwner() {
  return jwt.sign({ owner: true }, process.env.OWNER_SESSION_SECRET, {
    expiresIn: '12h',
  });
}

/* ── Middleware: any signed-in user ───────────────────────────── */
function requireUser(req, res, next) {
  try {
    const token = req.cookies && req.cookies[USER_COOKIE];
    if (!token) return res.status(401).json({ error: 'Sign in required' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = payload.uid;
    req.userEmail = payload.email;
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}

/* ── Middleware: owner only (for studio session check) ────────── */
function requireOwner(req, res, next) {
  try {
    const token = req.cookies && req.cookies[OWNER_COOKIE];
    if (!token) return res.status(401).json({ error: 'Owner session required' });
    jwt.verify(token, process.env.OWNER_SESSION_SECRET);
    req.isOwner = true;
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid or expired owner session' });
  }
}

/* ── Middleware: BOTH user + owner (product create/edit/delete) ─ */
function requireOwnerAndUser(req, res, next) {
  try {
    const uToken = req.cookies && req.cookies[USER_COOKIE];
    const oToken = req.cookies && req.cookies[OWNER_COOKIE];

    if (!uToken) return res.status(401).json({ error: 'Google sign-in required' });
    if (!oToken) return res.status(401).json({ error: 'Owner session required' });

    const u = jwt.verify(uToken, process.env.JWT_SECRET);
    jwt.verify(oToken, process.env.OWNER_SESSION_SECRET);

    req.userId = u.uid;
    req.userEmail = u.email;
    req.isOwner = true;
    next();
  } catch (e) {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

module.exports = {
  USER_COOKIE,
  OWNER_COOKIE,
  userCookieOpts,
  ownerCookieOpts,
  signUser,
  signOwner,
  requireUser,
  requireOwner,
  requireOwnerAndUser,
};
