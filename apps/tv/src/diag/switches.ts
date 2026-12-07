// Dev diagnostic switches (M1 slowdown bisection, 2026-12-07). Only a build staged with
// LORI_DIAG=1 defines __LORI_DIAG__ as true; in every other build `diagOff` is constantly false and the
// switched-off paths are never taken. The harness sets `window.__loriDiagOff = { observer: true, ... }`.
declare const __LORI_DIAG__: boolean | undefined;
export const DIAG_BUILD: boolean = typeof __LORI_DIAG__ !== 'undefined' && __LORI_DIAG__ === true;
export type DiagSwitch = 'observer' | 'positionUi' | 'labels' | 'learn' | 'save' | 'health' | 'events';
export function diagOff(key: DiagSwitch): boolean {
  if (!DIAG_BUILD) return false;
  const off = (globalThis as { __loriDiagOff?: Partial<Record<DiagSwitch, boolean>> }).__loriDiagOff;
  return !!off && off[key] === true;
}
