'use strict';
// Normalisation used for matching names/codes across imports.
const norm = (s) => String(s ?? '').replace(/ /g, ' ').trim().replace(/\.+$/, '').replace(/\s+/g, ' ').toLowerCase();
const clean = (s) => String(s ?? '').replace(/ /g, ' ').trim().replace(/\s+/g, ' ');
module.exports = { norm, clean };
