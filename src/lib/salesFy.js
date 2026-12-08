'use strict';
// The NJ report's "(FY)" columns belong to whichever financial year was chosen when it was exported
// (the header carries it, e.g. "2025-2026"). Everything that reads those columns goes through here.
function salesFy(label) {
  const m = String(label || '').match(/(\d{4})\s*-\s*(\d{2,4})/);
  if (!m) return null;
  const y = Number(m[1]);
  return { label: `FY ${y}-${String(y + 1).slice(2)}`, start: `${y}-04-01`, end: `${y + 1}-03-31` };
}

module.exports = { salesFy };
