// Input validation for admin API bodies. Every helper throws a coded 400 error; nothing echoes the value.
export class InputError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

export function text(v, field, { min = 0, max = 200, optional = false, pattern = null } = {}) {
  if (v === undefined || v === null || v === '') { if (optional || min === 0) return optional ? null : ''; throw new InputError(`${field}_REQUIRED`); }
  if (typeof v !== 'string') throw new InputError(`${field}_INVALID`);
  const s = v.trim();
  if (s.length < min) throw new InputError(`${field}_REQUIRED`);
  if (s.length > max || CONTROL.test(s) || /[<>]/.test(s) || (pattern && !pattern.test(s))) throw new InputError(`${field}_INVALID`);
  return s;
}
export function secret(v, field, { max = 128 } = {}) {
  if (typeof v !== 'string' || !v || v.length > max || CONTROL.test(v) || /[\s/\\?#]/.test(v)) throw new InputError(`${field}_INVALID`);
  return v;
}
export function bool(v, field) { if (typeof v !== 'boolean') throw new InputError(`${field}_INVALID`); return v; }
export function oneOf(v, field, values) { if (!values.includes(v)) throw new InputError(`${field}_INVALID`); return v; }
export function int(v, field, { min, max, optional = false }) {
  if ((v === null || v === undefined || v === '') && optional) return null;
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new InputError(`${field}_INVALID`);
  return n;
}
export function httpsUrl(v, field, { optional = false, allowQuery = false } = {}) {
  if ((v === null || v === undefined || v === '') && optional) return null;
  if (typeof v !== 'string' || v.length > 2048) throw new InputError(`${field}_INVALID`);
  let u; try { u = new URL(v.trim()); } catch { throw new InputError(`${field}_INVALID`); }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || (!allowQuery && u.search)) throw new InputError(`${field}_INVALID`);
  return u.href;
}
export function httpsOrigin(v, field) {
  const href = httpsUrl(v, field);
  const u = new URL(href);
  if (u.pathname !== '/' ) throw new InputError(`${field}_INVALID`);
  return u.origin;
}
export const ID = /^[a-z]{2,4}_[0-9a-f]{12,16}$/;
export function id(v, field) { if (typeof v !== 'string' || !ID.test(v)) throw new InputError(`${field}_INVALID`); return v; }
export function obj(v) { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new InputError('BODY_INVALID'); return v; }
