'use strict';
// Round rupee figures for headlines: ₹25 Cr, ₹1.5 Cr, ₹10 L, ₹40k, ₹8,500.
const trim = (x) => x.toLocaleString('en-IN', { maximumFractionDigits: 2 });

function inrRound(n) {
  const a = Math.abs(Number(n) || 0);
  if (a >= 1e7) return `₹${trim(a / 1e7)} Cr`;
  if (a >= 1e5) return `₹${trim(a / 1e5)} L`;
  if (a >= 1e4) return `₹${trim(a / 1e3)}k`;
  return `₹${Math.round(a).toLocaleString('en-IN')}`;
}

module.exports = { inrRound };
