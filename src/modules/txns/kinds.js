'use strict';
// NJ transaction types, sorted into what they mean for the business. Money in, or money going out.
const KINDS = {
  sip:          { label: 'SIP instalment',  dir: 'in' },
  lumpsum:      { label: 'Lumpsum purchase', dir: 'in' },
  nfo:          { label: 'NFO',             dir: 'in' },
  stp_in:       { label: 'STP in',          dir: 'in' },
  switch_in:    { label: 'Switch in',       dir: 'in' },
  transfer_in:  { label: 'Transfer in',     dir: 'in' },
  div_reinvest: { label: 'Dividend reinvested', dir: 'in' },
  redemption:   { label: 'Redemption',      dir: 'out' },
  swp:          { label: 'SWP',             dir: 'out' },
  stp_out:      { label: 'STP out',         dir: 'out' },
  switch_out:   { label: 'Switch out',      dir: 'out' },
  transfer_out: { label: 'Transfer out',    dir: 'out' },
  dividend:     { label: 'Dividend paid',   dir: 'out' },
  other_in:     { label: 'Other purchase',  dir: 'in' },
  other_out:    { label: 'Other withdrawal', dir: 'out' },
};

// Order matters: the more specific patterns come first. "side" is the half of the report the row came from,
// used only when the type alone does not say.
function kindOf(type, side) {
  const t = String(type || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (/SWP/.test(t)) return 'swp';
  if (/STP/.test(t)) return /^(SWO|SO|STO|TO|TOUT|RED)|OUT/.test(t) ? 'stp_out' : /^(SWI|SI|STI|TIN)|IN\b/.test(t) ? 'stp_in' : side === 'redemption' ? 'stp_out' : 'stp_in';
  if (/^SWO|SWITCH ?OUT/.test(t)) return 'switch_out';
  if (/^SWI|SWITCH ?IN/.test(t)) return 'switch_in';
  if (/^RED|REDEMP/.test(t)) return 'redemption';
  if (/^(TOUT|TO\b|TRANSFER ?OUT)/.test(t)) return 'transfer_out';
  if (/^(TIN|TRANSFER ?IN)/.test(t)) return 'transfer_in';
  if (/^DIV ?R|REINV/.test(t)) return 'div_reinvest';
  if (/^DIV/.test(t)) return 'dividend';
  if (/^(IPO|NFO)/.test(t)) return 'nfo';
  if (/SIP/.test(t)) return 'sip';
  if (/^(PIP|PUR|ADD|FRESH)/.test(t)) return 'lumpsum';
  return side === 'redemption' ? 'other_out' : 'other_in';
}

const directionOf = (kind) => KINDS[kind]?.dir || 'in';
// The kinds the Transactions page is about; SIPs and lumpsums have their own pages.
const OUTFLOW = ['redemption', 'swp', 'stp_out', 'switch_out', 'transfer_out', 'dividend', 'other_out'];
const MOVES = ['stp_in', 'stp_out', 'switch_in', 'switch_out'];

module.exports = { KINDS, kindOf, directionOf, OUTFLOW, MOVES };
