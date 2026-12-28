/**
 * Builds a wa.me link with the full order summary.
 *
 * NOTE: wa.me / WhatsApp Web cannot attach raw binary files — so we include
 * the ImageKit image URLs directly in the message text. The owner can tap
 * each URL to preview the product image.
 */
function buildWhatsAppLink(order, frontendUrl) {
  const phone = String(process.env.OWNER_WHATSAPP || '').replace(/\D/g, '');
  const o = order;
  const snap = o.productSnapshot || {};

  const lines = [
    '*Akazz Clothing — New Order*',
    '',
    `Order Code: ${o.orderCode}`,
    `Item: ${snap.name || ''}`,
    `Size: ${snap.size || '-'}  ·  Color: ${snap.color || '-'}  ·  Qty: ${snap.qty || 1}`,
    `Price: Rs. ${Number(snap.price || 0).toLocaleString('en-LK')}`,
    '',
    `Customer: ${o.customer?.name || ''}`,
    `Phone: ${o.customer?.phone || ''}`,
    `Address: ${o.customer?.address || ''}`,
    '',
  ];

  if (snap.images && snap.images.length) {
    lines.push('Images:');
    snap.images.forEach((u) => lines.push(u));
    lines.push('');
  }

  lines.push(
    `Order link: ${frontendUrl}/order.html?orderCode=${o.orderCode}`,
    '',
    '(Note: wa.me / WhatsApp Web cannot attach raw binary files — please use the ImageKit image URLs above.)'
  );

  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

module.exports = { buildWhatsAppLink };
