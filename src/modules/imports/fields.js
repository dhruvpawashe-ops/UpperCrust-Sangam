'use strict';
// Column map for NJ "Business Insight Report - Financial Year Wise".
// Matched on the normalised deepest header label, so column order may change safely.
const key = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');

const FIELDS = [
  { label: 'Sr.No.',                                   field: 'sr',               type: 'int',  required: true },
  { label: 'Partner/Employee',                         field: 'rm_code',          type: 'text', required: true },
  { label: 'Group',                                    field: 'group_name',       type: 'text', required: true },
  { label: 'Investors',                                field: 'name',             type: 'text', required: true },
  { label: 'MF Investment Age in NJ (Years)',          field: 'nj_age_years',     type: 'num' },
  { label: 'MF Net Sales(FY)(₹)',                      field: 'net_sales_fy',     type: 'num',  sum: true },
  { label: 'MF Net SIP Sales(FY)(₹)',                  field: 'net_sip_sales_fy', type: 'num',  sum: true },
  { label: 'Total Live SIP Amount(FY) (₹)',            field: 'live_sip_fy',      type: 'num',  sum: true },
  { label: 'Sales In TAX Plans(FY)(₹)',                field: 'tax_sales_fy',     type: 'num',  sum: true },
  { label: 'No. of Active E-Wealth Account',           field: 'active_ewa',       type: 'int',  sum: true },
  { label: 'MF Net Investment(₹)',                     field: 'net_investment',   type: 'num',  sum: true },
  { label: 'Live SIP Amount(₹)',                       field: 'live_sip',         type: 'num',  sum: true, required: true },
  { label: 'Top-Up SIP Amount(₹)',                     field: 'topup_sip',        type: 'num',  sum: true },
  { label: 'Latest SIP Started On',                    field: 'latest_sip_date',  type: 'date' },
  { label: 'Live SIP Amount in Tax Plans - ELSS (₹)',  field: 'elss_sip',         type: 'num',  sum: true },
  { label: 'Equity AUM(₹)',                            field: 'equity_aum',       type: 'num',  sum: true },
  { label: 'Total MF AUM(₹)',                          field: 'mf_aum',           type: 'num',  sum: true, required: true },
  { label: 'Equity AUM(% of Total AUM)',               field: 'equity_pct',       type: 'num' },
  { label: 'Total MF Investment(₹)',                   field: 'total_investment', type: 'num',  sum: true },
  { label: 'Total AUM - MF + PMS (₹)',                 field: 'total_aum',        type: 'num',  sum: true, required: true },
  { label: 'MF-Total',                                 field: 'xirr',             type: 'num',  nullable: true },
  { label: 'As On Date',                               field: 'xirr_as_on',       type: 'date' },
  { label: 'No. of Mapped Need with gap',              field: 'needs_with_gap',   type: 'int',  sum: true },
  { label: 'Total SIP Gap Amount(₹)',                  field: 'sip_gap',          type: 'num',  sum: true },
  { label: 'Total Lumpsum Gap Amount(₹)',              field: 'lumpsum_gap',      type: 'num',  sum: true },
].map((f) => ({ ...f, key: key(f.label) }));

const METRICS = FIELDS.filter((f) => !['sr', 'rm_code', 'group_name', 'name'].includes(f.field)).map((f) => f.field);

module.exports = { FIELDS, METRICS, key };
