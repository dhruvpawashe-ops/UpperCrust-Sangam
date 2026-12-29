'use strict';
// Fund house (AMC) and broad category from the scheme name NJ writes ("HDFC Mid Cap Fund - Gr"). Names are fairly
// regular, so patterns are enough: the first match wins, most specific first. Used as SQL CASE expressions so the
// grouping happens in the database.

const AMCS = [
  ['Aditya Birla Sun Life', /^aditya birla/i], ['ICICI Prudential', /^icici/i], ['Nippon India', /^nippon/i], ['Mirae Asset', /^mirae/i],
  ['Parag Parikh', /^parag parikh|^ppfas/i], ['Canara Robeco', /^canara/i], ['Franklin Templeton', /^franklin|^templeton/i],
  ['Motilal Oswal', /^motilal/i], ['Bajaj Finserv', /^bajaj/i], ['Baroda BNP Paribas', /^baroda/i], ['Bank of India', /^bank of india|^boi/i],
  ['Mahindra Manulife', /^mahindra/i], ['Trust MF', /^trust/i], ['JioBlackRock', /^jio/i], ['360 ONE', /^360 ?one|^iifl/i],
  ...['HDFC', 'SBI', 'Kotak', 'Axis', 'Edelweiss', 'DSP', 'Invesco', 'Quant', 'HSBC', 'Tata', 'Bandhan', 'WhiteOak', 'Sundaram', 'UTI', 'PGIM',
    'Groww', 'ITI', 'NJ', 'Abakkus', 'Helios', 'LIC', 'JM', 'Navi', 'Shriram', 'Carnelian', 'Union', 'Quantum', 'Samco', 'Zerodha', 'Old Bridge']
    .map((n) => [n, new RegExp(`^${n}\\b`, 'i')]),
];

// Order matters: "Large & Mid Cap" before "Mid Cap", "Balanced Advantage" before "Hybrid", debt words last.
const CATEGORIES = [
  ['Gold & silver', /gold|silver|precious/i],
  ['International', /global|us tech|nasdaq|international|world|overseas|greater china|japan|emerging market|feeder|s&p 500/i],
  ['ELSS (tax saver)', /elss|tax ?saver|long term equity|tax ?plan/i],
  ['Index & ETF', /index|nifty|sensex|\betf\b|smallcap250|midcap150|momentum/i],
  ['Arbitrage', /arbitrage/i],
  ['Balanced advantage', /balanced? advantage|dynamic asset|asset allocation/i],
  ['Multi asset', /multi ?-? ?asset/i],
  ['Hybrid', /hybrid|equity savings|balanced|retirement|children|childrens/i],
  ['Liquid & overnight', /liquid|overnight|money market/i],
  ['Debt', /ultra short|short term|short duration|low duration|corporate bond|banking & psu|banking and psu|gilt|credit|bond|income|duration|debt|floater|floating|treasury|savings fund|psu debt|medium to long/i],
  ['Sector & theme', /defen[cs]e|manufactur|pharma|health|bank|financial|infra|energy|power|psu|consum|fmcg|tech|teck|digital|mnc|esg|innovat|business cycle|transport|logistic|auto|commodit|realty|housing|rural|special|opportunit|services|export|tourism|conglomerate|ethical|build india|t\.?i\.?g\.?e\.?r|bharat 22|multi factor|minimum variance|sector/i],
  ['Large & mid cap', /large ?& ?mid|large and mid|large & midcap/i],
  ['Small cap', /small ?cap/i],
  ['Mid cap', /mid ?cap/i],
  ['Large cap', /large ?cap|bluechip|blue chip|top 100|frontline/i],
  ['Flexi & multi cap', /flexi|multi ?-? ?cap|multicap|focused|value|contra|dividend yield|equity fund|growth fund|diversified|mid & small|long term fund/i],
];

const lit = (re) => `'${re.source.replace(/'/g, "''").replace(/\\b/g, '\\y')}'`;
const caseSql = (list, col, other) => `CASE ${list.map(([name, re]) => `WHEN ${col} ~* ${lit(re)} THEN '${name.replace(/'/g, "''")}'`).join(' ')} ELSE '${other}' END`;
const AMC_SQL = (col) => caseSql(AMCS, col, 'Other fund houses');
const CATEGORY_SQL = (col) => caseSql(CATEGORIES, col, 'Other equity');
const amcOf = (name) => (AMCS.find(([, re]) => re.test(name)) || ['Other fund houses'])[0];
const categoryOf = (name) => (CATEGORIES.find(([, re]) => re.test(name)) || ['Other equity'])[0];

module.exports = { AMC_SQL, CATEGORY_SQL, amcOf, categoryOf, CATEGORIES: CATEGORIES.map(([n]) => n) };
