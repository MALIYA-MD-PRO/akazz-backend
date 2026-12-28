const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    name: { type: String, maxlength: 80 },
    rating: { type: Number, min: 1, max: 5, default: 5 },
    text: { type: String, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    shortDesc: { type: String, default: '', maxlength: 300 },
    longDesc: { type: String, default: '', maxlength: 4000 },
    category: { type: String, default: 'Apparel', maxlength: 60 },
    price: { type: Number, required: true, min: 0 },
    discountPrice: { type: Number, min: 0 },
    colors: [{ type: String, maxlength: 40 }],
    sizes: [{ type: String, maxlength: 40 }],
    stock: { type: Number, default: 0, min: 0 },
    images: [{ type: String, maxlength: 500 }],
    rating: { type: Number, default: 5, min: 1, max: 5 },
    reviews: [reviewSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Product', productSchema);
