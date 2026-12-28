const mongoose = require('mongoose');

let retryTimer = null;

module.exports = async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.warn('[db] MONGODB_URI missing — running without database');
    return;
  }

  try {
    await mongoose.connect(uri, {
      autoIndex: true,
      serverSelectionTimeoutMS: 8000,
    });
    console.log('[db] connected to MongoDB');
  } catch (err) {
    console.error('[db] connect error:', err.message);
    // Retry forever — never crash the server over a DB hiccup
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(connectDB, 5000);
  }
};

mongoose.connection.on('disconnected', () => {
  console.warn('[db] disconnected — will reconnect on next operation');
});

mongoose.connection.on('error', (err) => {
  console.error('[db] connection error:', err.message);
});
