# Why Sangam is built this way

## What the best CRMs do, and what we took
| Pattern (Salesforce Financial Services Cloud and Indian MFD platforms) | In Sangam |
|---|---|
| Household view: one picture of a family's relationships and money | Families from NJ "Group", family totals, member links |
| Goals and life events at the centre of advice | NJ goal gaps (lumpsum and SIP) drive the highest-value actions |
| Advisor productivity: the system tells the advisor what to do next | To-do ranked by priority and value, generated from every report |
| Case management with request types, owners and service levels | Service desk: 15 request types, SLA per type, auto-assignment, escalation, history |
| Automated workflows that connect front office and back office | RM raises → ops works → RM confirms; notifications both ways |
| Analytics for decisions | Team, targets from data, ops SLA dashboard, change feed, concentration |
| Compliance-grade records | Immutable audit trail, interaction log per client, encrypted PII, role-based access |
| Periodic client reviews with documented outcomes (wealth-management standard) | Quarterly reviews with an admin-editable questionnaire, family coverage, verification by management |
| Cross-sell / share-of-wallet visibility | Product checklist per client → Cross-sell page and automatic "interested" actions |
| Never miss a SIP renewal / never lose a client (Indian MFD CRMs) | SIP stopped/reduced alerts, win-back for exited clients, review cadence by tier |

## AMFI code of conduct and record keeping
Distributors must keep adequate client records, including KYC and correspondence, and must not churn
investments for commission. Sangam supports this by:
- logging every interaction and service request against the client, with timestamps and author;
- storing KYC / nominee status and risk profile on the client profile;
- keeping every NJ snapshot so the client's history can be shown in an audit;
- recording who saw a PAN and when.

## Rules the action engine applies (see `src/modules/opportunities/rules.js`)
| Action | When | Closes automatically when |
|---|---|---|
| Goal gap — lumpsum | NJ lumpsum gap > 0 | gap is closed in a later report |
| Goal gap — SIP | NJ SIP gap > 0 | gap is closed |
| Invested, no SIP | MF AUM ≥ ₹1 L and no live SIP | a SIP appears (converted) |
| SIP top-up | SIP ≥ ₹2,000, no top-up, no new SIP for 12 months | top-up appears |
| Tax saving (ELSS) | Jan–Mar, AUM ≥ ₹2 L, no tax-plan purchase or ELSS SIP this FY | ELSS done (converted) or season ends |
| Win back | AUM zero and net outflow this FY | money comes back |
| Review due | Platinum and Gold not met this quarter; Silver every 180 days | a quarterly review (or review interaction) is logged |
| Interested in <product> | ticked "Interested" at a quarterly review | a later review says the client has it (converted) or is no longer interested |
| Low returns review | XIRR < 8%, AUM ≥ ₹5 L, ≥ 1 year with NJ | XIRR recovers |
| E-Wealth activation | No active E-Wealth account, AUM ≥ ₹50 k | account active |
| SIP stopped / reduced, large redemption | detected between two reports | RM closes it, or it expires after 30 days |
| Welcome new investor | investor appears for the first time (after the first report) | RM closes it |

All thresholds live in `src/config/business.js`.

## RM assignment from the NJ report
Every import reads the Partner/Employee column and links each name to a person without manual mapping:
- the same person spelled two ways ("Khandelwal Monika", "Monika Khandelwal") becomes one login;
- a name that matches an existing user is linked to them; otherwise an RM login is created (no usable password until an admin issues one);
- firm and branch codes ("… Private Limited", "MyAdvisor Godhra Branch") stay as house accounts with no RM;
- clients, open actions, tickets and history move with the name. Admin can change any link in Settings → NJ name mapping.

## Interactive screens
Every chart filters the screen it sits on, and every row opens something:
- **Command centre** — RM ranking (switch the measure), review coverage per RM, pipeline, tickets, live activity; any bar opens that RM's quick view.
- **To-do** — click a type bar or KPI to filter; Log / Won / Lost straight from the row; a row opens the client quick view.
- **Investors** — segment cards, tier donut and AUM-by-RM bars filter the list; filters live in the URL so a view can be bookmarked or shared.
- **Quarterly reviews** — click an RM's bar to see who they still have to meet; "Behind schedule" lists RMs under the pace for the quarter.
- **Leads** — drag cards across stages; Won links the new NJ investor, Lost asks why.
- **Cross-sell** — penetration and opportunity per product; click a product for its call list and CSV.
- **My performance** — any time horizon, change vs the previous period, team average and rank.
- **Contests, Targets, Team, Operations, Activity log** — leaderboards and charts that open the person behind each bar.
