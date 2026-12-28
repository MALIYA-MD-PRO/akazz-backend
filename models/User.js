const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    googleSub: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, default: '', maxlength: 120 },
    email: { type: String, required: true, index: true, maxlength: 200 },
    avatarUrl: { type: String, default: '', maxlength: 500 },
    phone: { type: String, default: '', maxlength: 40 },
    deliveryAddress: { type: String, default: '', maxlength: 500 },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
