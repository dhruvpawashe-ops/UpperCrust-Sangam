'use strict';
// "Crossed a mark" milestones: compare a figure before and after an upload against the rule's steps.
// Only the highest mark crossed is posted; lower ones crossed at the same time are recorded silently.
const { record } = require('./post');

function crossed(steps, before, after) {
  return (steps || []).filter((s) => before < s && after >= s).sort((a, b) => a - b);
}

// people: [{ id, name, before, after }]; text(name, mark) → { title, body }
async function checkPeople(c, { rule, cfg, people, sourceRef, text }) {
  if (!cfg.enabled) return 0;
  let n = 0;
  for (const p of people) {
    const hit = crossed(cfg.steps, p.before, p.after);
    if (!hit.length) continue;
    const top = hit[hit.length - 1];
    const key = (s) => `${rule}:${p.id}:${s}`;
    const id = await record(c, { key: key(top), rule, userId: p.id, sourceRef, also: hit.slice(0, -1).map(key), ...text(p.name, top) });
    if (id) n += 1;
  }
  return n;
}

async function checkFirm(c, { rule, cfg, before, after, sourceRef, text }) {
  if (!cfg.enabled) return 0;
  const hit = crossed(cfg.steps, before, after);
  if (!hit.length) return 0;
  const top = hit[hit.length - 1];
  const key = (s) => `${rule}:firm:${s}`;
  const id = await record(c, { key: key(top), rule, sourceRef, everyone: true, also: hit.slice(0, -1).map(key), ...text(top) });
  return id ? 1 : 0;
}

module.exports = { crossed, checkPeople, checkFirm };
