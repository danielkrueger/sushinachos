'use strict';

const crypto = require('node:crypto');

// No 0/O/1/I/L to avoid confusion when read aloud or typed at the register.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomSegment(length) {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

// 'SN-XXX-XXX'
function generateCouponCode() {
  return `SN-${randomSegment(3)}-${randomSegment(3)}`;
}

// Accepts free typing at the register: no hyphens, lowercase, extra spaces.
function normalizeCouponCode(input) {
  const cleaned = String(input == null ? '' : input).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const match = cleaned.match(/^(?:SN)?(.{3})(.{3})$/);
  return match ? `SN-${match[1]}-${match[2]}` : null;
}

module.exports = { ALPHABET, generateCouponCode, normalizeCouponCode };
