// Declarative import rules per live source (roadmap row 12): strip noise from names, rename exact
// names, map or drop groups. Applied at preview time so the owner sees the effect before commit.
// Rules change only display name and group; the channel key (stable id) is the parser's, so ids,
// manual edits and merges survive a rule change. Cleaner names feed the variant merge key.
import * as v from './validate.mjs';
import { InputError } from './validate.mjs';

export const RULE_LIMITS = Object.freeze({ strip: 20, rename: 200, groupMap: 100, dropGroups: 50, text: 80 });
export const EMPTY_RULES = Object.freeze({ strip: [], rename: [], groupMap: [], dropGroups: [] });

export function validateRules(input) {
  if (input === null) return { ...EMPTY_RULES };
  v.obj(input);
  const list = (x, field, max) => { if (x === undefined) return []; if (!Array.isArray(x) || x.length > max) throw new InputError(`${field}_INVALID`); return x; };
  const t = (x, field) => v.text(x, field, { min: 1, max: RULE_LIMITS.text });
  const strip = [...new Set(list(input.strip, 'RULES_STRIP', RULE_LIMITS.strip).map(x => t(x, 'RULES_STRIP')))];
  const pairs = (xs, field) => {
    const seen = new Set();
    return xs.map(p => { v.obj(p); const from = t(p.from, field), to = t(p.to, field); const k = from.toLowerCase(); if (seen.has(k)) throw new InputError(`${field}_DUPLICATE`); seen.add(k); return { from, to }; });
  };
  return {
    strip,
    rename: pairs(list(input.rename, 'RULES_RENAME', RULE_LIMITS.rename), 'RULES_RENAME'),
    groupMap: pairs(list(input.groupMap, 'RULES_GROUP', RULE_LIMITS.groupMap), 'RULES_GROUP'),
    dropGroups: [...new Set(list(input.dropGroups, 'RULES_DROP', RULE_LIMITS.dropGroups).map(x => t(x, 'RULES_DROP')))],
  };
}

const lower = s => s.toLocaleLowerCase('en');
/** Literal, case-insensitive removal (no regular expressions from configuration). */
function stripAll(name, needles) {
  let out = name;
  for (const n of needles) {
    const ln = lower(n);
    for (let i = lower(out).indexOf(ln); i >= 0; i = lower(out).indexOf(ln)) out = out.slice(0, i) + ' ' + out.slice(i + n.length);
  }
  return out.replace(/\s+/g, ' ').replace(/^[\s|:\-–]+|[\s|:\-–]+$/g, '').trim();
}

/** Applies rules to parsed channels; returns the new list and counts for the preview. */
export function applyRules(channels, rules = EMPTY_RULES) {
  const rename = new Map(rules.rename.map(r => [lower(r.from), r.to]));
  const groupMap = new Map(rules.groupMap.map(r => [lower(r.from), r.to]));
  const drop = new Set(rules.dropGroups.map(lower));
  const counts = { stripped: 0, renamed: 0, regrouped: 0, dropped: 0 };
  const out = [];
  for (const c of channels) {
    if (c.group && drop.has(lower(c.group))) { counts.dropped++; continue; }
    let name = c.name;
    const s = rules.strip.length ? stripAll(name, rules.strip) : name;
    if (s && s !== name) { name = s; counts.stripped++; }
    const r = rename.get(lower(name)) ?? rename.get(lower(c.name));
    if (r && r !== name) { name = r; counts.renamed++; }
    let group = c.group;
    const g = group ? groupMap.get(lower(group)) : undefined;
    if (g && g !== group) { group = g; counts.regrouped++; }
    out.push(name === c.name && group === c.group ? c : { ...c, name, group });
  }
  return { channels: out, counts };
}
