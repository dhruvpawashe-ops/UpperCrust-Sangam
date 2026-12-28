'use strict';
// Ticket statuses in one place. "Waiting" statuses pause the SLA clock: the ticket is with someone outside ops.
const ACTIVE = ['open', 'in_progress', 'pending_client', 'pending_rm', 'pending_amc'];
const PAUSED = ['pending_client', 'pending_rm'];
const sqlList = (xs) => `(${xs.map((s) => `'${s}'`).join(',')})`;

module.exports = { ACTIVE, PAUSED, ACTIVE_SQL: sqlList(ACTIVE), sqlList };
