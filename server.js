require('dotenv').config();

const express = require('express');
const cookieParser = require('cookie-parser');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');

const connectDB = require('./config/db');
const { helmetConfig, corsConfig, apiLimiter } = require('./middleware/security');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const ownerRoutes = require('./routes/owner.routes');
const productRoutes = require('./routes/products.routes');
const orderRoutes = require('./routes/orders.routes');

const app = express();

// Railway sits behind a proxy — required for secure cookies + rate-limit IPs
app.set('trust proxy', 1);

// Connect to MongoDB (retries forever; server stays up even if DB is down)
connectDB();

// ── Security middleware ─────────────────────────────────────────
app.use(helmetConfig);
app.use(corsConfig);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use(mongoSanitize());
app.use(hpp());
app.use('/api', apiLimiter);

// ── Health check (Railway uses this) ────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'akazz-api', ts: Date.now() });
});

// ── Routes ──────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);

// ── 404 + error handling ────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

// ── Crash resilience: NEVER let the process die on a bad promise ─
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason && reason.message ? reason.message : reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err && err.message ? err.message : err);
});
process.on('SIGTERM', () => {
  console.log('[shutdown] SIGTERM received, closing gracefully');
  process.exit(0);
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`[akazz] API listening on :${PORT}`);
  console.log(`[akazz] CORS origins: ${process.env.CORS_ORIGIN || '(none)'}`);
});
