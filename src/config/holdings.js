'use strict';
// How each product counts in a client's total wealth on the wealth card.
// Pure cover (term, health, accident, motor) adds protection, not wealth; a loan is a liability.
const CLASS = {
  pms: 'PMS',
  aif: 'Equity & alternatives', direct_equity: 'Equity & alternatives',
  fixed_deposit: 'Fixed income', bonds: 'Fixed income', small_savings: 'Fixed income',
  gold: 'Gold', nps: 'Retirement', life_savings: 'Insurance savings',
  real_estate: 'Other assets', other_investment: 'Other assets',
};
const COVER = { life_insurance: 'Life cover', life_savings: 'Life cover', health_insurance: 'Health cover',
  accident_cover: 'Accident / illness cover', general_insurance: 'General insurance' };
const LIABILITY = new Set(['loan_against_mf']);

module.exports = { CLASS, COVER, LIABILITY, dueWithinDays: 45 };
