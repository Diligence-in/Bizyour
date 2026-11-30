'use strict';
// GST place-of-supply helpers (30 Nov 2026 — IGST + real purchase GST).
//
// The rule the app follows (GST law, simplified for a goods trader):
//   seller's state == place of supply  → CGST + SGST (intra-state)
//   seller's state != place of supply  → IGST         (inter-state)
// The TOTAL tax on a bill never changes — only how it is split. So the
// stored invoice gst_amount stays the authority and these helpers only
// decide the split.
//
// States are stored as their names everywhere in the app (the existing
// INDIAN_STATES list); the 2-digit GST state code is derived here.

const STATE_CODES = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', 'Punjab': '03', 'Chandigarh': '04',
  'Uttarakhand': '05', 'Haryana': '06', 'Delhi': '07', 'Rajasthan': '08', 'Uttar Pradesh': '09',
  'Bihar': '10', 'Sikkim': '11', 'Arunachal Pradesh': '12', 'Nagaland': '13', 'Manipur': '14',
  'Mizoram': '15', 'Tripura': '16', 'Meghalaya': '17', 'Assam': '18', 'West Bengal': '19',
  'Jharkhand': '20', 'Odisha': '21', 'Chhattisgarh': '22', 'Madhya Pradesh': '23', 'Gujarat': '24',
  'Dadra and Nagar Haveli and Daman and Diu': '26', 'Maharashtra': '27', 'Karnataka': '29',
  'Goa': '30', 'Lakshadweep': '31', 'Kerala': '32', 'Tamil Nadu': '33', 'Puducherry': '34',
  'Andaman and Nicobar Islands': '35', 'Telangana': '36', 'Andhra Pradesh': '37', 'Ladakh': '38'
};
const CODE_TO_STATE = Object.fromEntries(Object.entries(STATE_CODES).map(([n, c]) => [c, n]));
// Old codes still printed on some GSTINs.
CODE_TO_STATE['25'] = 'Dadra and Nagar Haveli and Daman and Diu';
CODE_TO_STATE['28'] = 'Andhra Pradesh';

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const cleanGstin = (g) => String(g || '').trim().toUpperCase();
const validGstin = (g) => GSTIN_RE.test(cleanGstin(g));

function stateCode(name) {
  const n = String(name || '').trim();
  if (!n) return '';
  if (STATE_CODES[n]) return STATE_CODES[n];
  const hit = Object.keys(STATE_CODES).find((k) => k.toLowerCase() === n.toLowerCase());
  return hit ? STATE_CODES[hit] : '';
}
function stateName(code) { return CODE_TO_STATE[String(code || '')] || ''; }
// A GSTIN's first two digits are its state code.
function gstinState(g) { return validGstin(g) ? cleanGstin(g).slice(0, 2) : ''; }

// The shop's own state code: GSTIN first (it is what the portal knows),
// then the state picked in Settings. '' = unknown → never IGST.
function businessStateCode(biz) {
  if (!biz) return '';
  return gstinState(biz.gstin) || stateCode(biz.state);
}
// A party's (customer / supplier) state code: the state picked on the
// party, else its GSTIN prefix. '' = unknown (treated as local).
function partyStateCode(party) {
  if (!party) return '';
  return stateCode(party.state) || gstinState(party.gstin);
}
// Place of supply for a sale (or the supplier's state for a purchase).
// Unknown party state → the shop's own state (walk-in counter sale).
function placeOfSupply(biz, party) {
  const own = businessStateCode(biz);
  const pos = partyStateCode(party) || own;
  return { pos, own, igst: !!(own && pos && own !== pos) };
}

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
// Split a tax amount: IGST takes all of it; otherwise half CGST, half SGST
// (CGST rounds, SGST takes the remainder so the two always add up).
function splitTax(tax, igst) {
  const t = round2(tax);
  if (igst) return { cgst: 0, sgst: 0, igst: t };
  const cgst = round2(t / 2);
  return { cgst, sgst: round2(t - cgst), igst: 0 };
}

module.exports = {
  STATE_CODES, stateCode, stateName, gstinState, validGstin, cleanGstin,
  businessStateCode, partyStateCode, placeOfSupply, splitTax
};
