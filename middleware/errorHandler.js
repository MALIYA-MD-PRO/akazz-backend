module.exports = function errorHandler(err, req, res, next) {
  // Always log the full error for debugging
  console.error('[error]', err && err.message ? err.message : err);

  if (res.headersSent) return next(err);

  // CORS errors → 403
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  // Multer errors → 400
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Image too large (max 8MB)' });
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: 'Too many images (max 7)' });
  }

  // Mongoose validation → 400
  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: 'Validation failed', details: err.message });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid ID format' });
  }

  // Default
  const status = err.status || 500;
  const message = err.expose ? err.message : 'Server error';
  res.status(status).json({ error: message });
};
