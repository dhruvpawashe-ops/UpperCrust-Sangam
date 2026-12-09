// Which details matter for each kind of holding. Fields not listed stay hidden in the form.
const COVER = ['provider', 'plan', 'reference', 'sumAssured', 'premium', 'premiumFreq', 'startDate', 'renewalDate', 'maturityDate'];
const DEPOSIT = ['provider', 'plan', 'reference', 'invested', 'currentValue', 'rate', 'startDate', 'maturityDate'];
const INVEST = ['provider', 'plan', 'reference', 'invested', 'currentValue', 'valueAsOf', 'startDate'];

export const FIELDS = {
  life_insurance: COVER, health_insurance: COVER, accident_cover: COVER, general_insurance: COVER,
  life_savings: [...COVER, 'currentValue', 'valueAsOf'],
  fixed_deposit: DEPOSIT, bonds: DEPOSIT, small_savings: DEPOSIT,
  pms: INVEST, aif: INVEST, direct_equity: INVEST, gold: INVEST, nps: INVEST, real_estate: INVEST, other_investment: INVEST,
  loan_against_mf: ['provider', 'reference', 'currentValue', 'rate', 'startDate', 'maturityDate'],
  will: ['provider', 'startDate'],
};
export const fieldsFor = (code) => FIELDS[code] || INVEST;

export const LABELS = {
  provider: ['Provider', 'Bank, insurer, AMC or PMS house'], plan: ['Plan / scheme', ''], reference: ['Policy / FD / folio no.', 'Stored encrypted'],
  invested: ['Amount invested (₹)', ''], currentValue: ['Current value (₹)', ''], valueAsOf: ['Value as of', ''],
  sumAssured: ['Cover / sum assured (₹)', ''], premium: ['Premium (₹)', ''], premiumFreq: ['Paid', ''], rate: ['Interest / coupon (% a year)', ''],
  startDate: ['Start date', ''], maturityDate: ['Maturity / end date', ''], renewalDate: ['Next premium / renewal', ''],
};
export const loanLabel = { currentValue: ['Outstanding (₹)', ''] };

export const FREQ = [['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['half_yearly', 'Half-yearly'], ['yearly', 'Yearly'], ['single', 'Single premium']];
export const PROVIDERS = {
  pms: ['UpperCrust Wealth Fund (UCWF)', 'UpperCrust Growth Fund (UCGF)', 'UpperCrust Prosperity Fund (UCPF)'],
};
export const CATEGORY = { protection: 'Insurance', investment: 'Investments', fixed_income: 'Fixed income', retirement: 'Retirement', estate: 'Estate', other: 'Other' };
export const isCover = (cat) => cat === 'protection';
