const express = require('express');
const crypto = require('crypto');
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const asyncHandler = require('../middleware/asyncHandler');
const { requireUser } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/security');
const { buildWhatsAppLink } = require('../utils/whatsapp');

const router = express.Router();

/* ── Order code: AKZ-XXXXXXXX (8 hex chars) ───────────────────── */
function genOrderCode() {
  return 'AKZ-' + crypto.randomBytes(4).toString('hex').toUpperCase();
}

/* ── Canonical frontend URL for order links ───────────────────── */
function frontendUrl() {
  return (process.env.CORS_ORIGIN || '').split(',')[0].trim();
}

/* ═══════════════════════════════════════════════════════════════
   POST /api/orders
   Protected: requires Google session
   Body: { productId, size, color, qty, customer: { name, phone, address } }
   Returns: { order, whatsappUrl }
   ═══════════════════════════════════════════════════════════════ */
router.post(
  '/',
  orderLimiter,
  requireUser,
  asyncHandler(async (req, res) => {
    const { productId, size, color, qty = 1, customer } = req.body || {};

    if (!productId) {
      return res.status(400).json({ error: 'productId is required' });
    }

    const product = await Product.findById(productId);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const cName = String((customer && customer.name) || '').trim().slice(0, 120);
    const cPhone = String((customer && customer.phone) || '').trim().slice(0, 40);
    const cAddr = String((customer && customer.address) || '').trim().slice(0, 500);

    if (!cName || !cPhone || !cAddr) {
      return res.status(400).json({ error: 'Customer name, phone and address are required' });
    }

    const orderCode = genOrderCode();

    const order = await Order.create({
      orderCode,
      user: req.userId,
      product: product._id,
      productSnapshot: {
        name: product.name,
        images: product.images || [],
        price: product.discountPrice || product.price,
        size: String(size || '').slice(0, 40),
        color: String(color || '').slice(0, 40),
        qty: Math.max(1, Math.min(99, Number(qty) || 1)),
      },
      customer: { name: cName, phone: cPhone, address: cAddr },
      status: 'pending',
    });

    // Auto-save customer info to the user profile (convenience)
    await User.findByIdAndUpdate(
      req.userId,
      { $set: { phone: cPhone, deliveryAddress: cAddr } },
      { new: true }
    ).catch(() => {});

    const whatsappUrl = buildWhatsAppLink(order.toObject(), frontendUrl());

    res.status(201).json({ order, whatsappUrl });
  })
);

/* ═══════════════════════════════════════════════════════════════
   GET /api/orders/mine
   Protected: returns current user's orders (newest first)
   Returns: { orders }
   ═══════════════════════════════════════════════════════════════ */
router.get(
  '/mine',
  requireUser,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ user: req.userId })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ orders });
  })
);

/* ═══════════════════════════════════════════════════════════════
   GET /api/orders/:code
   Public — the order code is random (8 hex), shared via WhatsApp.
   Returns: { order }
   ═══════════════════════════════════════════════════════════════ */
router.get(
  '/:code',
  asyncHandler(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Order code required' });

    const order = await Order.findOne({ orderCode: code }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Strip internal user id before returning
    delete order.user;
    res.json({ order });
  })
);

module.exports = router;
