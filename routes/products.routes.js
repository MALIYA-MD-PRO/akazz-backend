const express = require('express');
const multer = require('multer');
const imagekit = require('../config/imagekit');
const Product = require('../models/Product');
const asyncHandler = require('../middleware/asyncHandler');
const { requireOwnerAndUser } = require('../middleware/auth');

const router = express.Router();

/* ── Multer: memory storage, up to 7 images, 8MB each ─────────── */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 7 },
});

/* ── Parse comma-separated or JSON array list ─────────────────── */
function parseList(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean).map(String);
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.startsWith('[')) {
      try {
        const arr = JSON.parse(t);
        if (Array.isArray(arr)) return arr.filter(Boolean).map(String);
      } catch (_) {}
    }
    return t
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/* ═══════════════════════════════════════════════════════════════
   GET /api/products
   Query: ?q=&category=&color=&size=
   Returns: { products: [...] }
   ═══════════════════════════════════════════════════════════════ */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { q, category, color, size } = req.query;
    const filter = {};

    if (q) {
      const safeQ = String(q).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: new RegExp(safeQ, 'i') },
        { shortDesc: new RegExp(safeQ, 'i') },
      ];
    }
    if (category) filter.category = String(category).slice(0, 60);
    if (color) filter.colors = String(color).slice(0, 40);
    if (size) filter.sizes = String(size).slice(0, 40);

    const products = await Product.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ products });
  })
);

/* ═══════════════════════════════════════════════════════════════
   GET /api/products/:id
   Returns: { product }
   ═══════════════════════════════════════════════════════════════ */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json({ product });
  })
);

/* ═══════════════════════════════════════════════════════════════
   POST /api/products
   Protected: requires BOTH Google session + owner cookie
   Body: multipart/form-data
     name, shortDesc, longDesc, category, price, discountPrice,
     stock, colors, sizes, images[] (up to 7)
   Returns: { product }
   ═══════════════════════════════════════════════════════════════ */
router.post(
  '/',
  requireOwnerAndUser,
  upload.array('images', 7),
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const price = Number(req.body.price);

    if (!name) return res.status(400).json({ error: 'Name is required' });
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: 'Valid price is required' });
    }

    let discountPrice;
    if (req.body.discountPrice !== undefined && req.body.discountPrice !== '') {
      const dp = Number(req.body.discountPrice);
      if (!Number.isFinite(dp) || dp < 0) {
        return res.status(400).json({ error: 'Invalid discount price' });
      }
      discountPrice = dp;
    }

    const files = req.files || [];

    // Upload each image to ImageKit → collect URLs
    const images = [];
    for (const f of files) {
      const safeName = String(f.originalname || 'img').replace(/[^a-zA-Z0-9._-]/g, '_');
      const result = await imagekit.upload({
        file: f.buffer,
        fileName: `akazz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`,
        folder: '/akazz',
      });
      images.push(result.url);
    }

    const product = await Product.create({
      name: name.slice(0, 120),
      shortDesc: String(req.body.shortDesc || '').slice(0, 300),
      longDesc: String(req.body.longDesc || '').slice(0, 4000),
      category: String(req.body.category || 'Apparel').slice(0, 60),
      price,
      discountPrice,
      colors: parseList(req.body.colors),
      sizes: parseList(req.body.sizes),
      stock: Number(req.body.stock) || 0,
      images,
    });

    res.status(201).json({ product });
  })
);

/* ═══════════════════════════════════════════════════════════════
   PATCH /api/products/:id
   Protected: requires BOTH Google session + owner cookie
   ═══════════════════════════════════════════════════════════════ */
router.patch(
  '/:id',
  requireOwnerAndUser,
  asyncHandler(async (req, res) => {
    const update = {};
    const body = req.body || {};

    if (typeof body.name === 'string') update.name = body.name.trim().slice(0, 120);
    if (typeof body.shortDesc === 'string') update.shortDesc = body.shortDesc.slice(0, 300);
    if (typeof body.longDesc === 'string') update.longDesc = body.longDesc.slice(0, 4000);
    if (typeof body.category === 'string') update.category = body.category.slice(0, 60);
    if (body.price !== undefined) update.price = Number(body.price);
    if (body.discountPrice !== undefined && body.discountPrice !== '') {
      update.discountPrice = Number(body.discountPrice);
    }
    if (body.stock !== undefined) update.stock = Number(body.stock);
    if (body.colors !== undefined) update.colors = parseList(body.colors);
    if (body.sizes !== undefined) update.sizes = parseList(body.sizes);

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    );
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json({ product });
  })
);

/* ═══════════════════════════════════════════════════════════════
   DELETE /api/products/:id
   Protected: requires BOTH Google session + owner cookie
   ═══════════════════════════════════════════════════════════════ */
router.delete(
  '/:id',
  requireOwnerAndUser,
  asyncHandler(async (req, res) => {
    const deleted = await Product.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Product not found' });
    res.json({ ok: true });
  })
);

module.exports = router;
