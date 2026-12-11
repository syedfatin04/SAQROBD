/**
 * Manufacturer-enhanced ("custom") PIDs, Torque-style:
 * formula variables A, B, C … are the data bytes AFTER the echoed service/PID bytes.
 */
export interface CustomPid {
  id: string;
  name: string;
  /** request, e.g. "2182" or "221627" */
  cmd: string;
  /** request header (CAN), empty = default broadcast 7DF */
  header: string;
  /** receive filter, e.g. 7E8. Empty = any */
  rx: string;
  formula: string;
  unit: string;
  min: number;
  max: number;
  enabled: boolean;
  note?: string;
  /** Treat as temperature for unit conversion */
  quantity?: 'temp' | 'pressure' | 'none';
}

export const TOYOTA_PRESETS: CustomPid[] = [
  {
    id: 'tq_atf_ab', name: 'ATF temp (2182 · A,B)', cmd: '2182', header: '', rx: '', formula: '((((A*256)+B)*(7/100))-400)/10', unit: '°C', min: 0, max: 150, enabled: false, quantity: 'temp',
    note: 'Popular Toyota trans-temp PID (2nd gen Tacoma, 4Runner 4th/5th gen, FJ). Try A,B first; if the value looks wrong try the C,D variant.',
  },
  {
    id: 'tq_atf_cd', name: 'ATF temp (2182 · C,D)', cmd: '2182', header: '', rx: '', formula: '((((C*256)+D)*(7/100))-400)/10', unit: '°C', min: 0, max: 150, enabled: false, quantity: 'temp',
    note: 'Alternate byte position reported by some owners for transmission fluid temp 1 (pan).',
  },
  {
    id: 'tq_atf_21d9', name: 'ATF temp (21D9, 2003-09)', cmd: '21D9', header: '', rx: '', formula: 'A-40', unit: '°C', min: 0, max: 150, enabled: false, quantity: 'temp',
    note: 'Reported for 4th gen 4Runner / early FJ. Verify the reading against a warm engine before trusting it.',
  },
  {
    id: 'tq_atf_1627', name: 'ATF pan temp (221627, 2016+ V6)', cmd: '221627', header: '701', rx: '709', formula: 'A-40', unit: '°C', min: 0, max: 150, enabled: false, quantity: 'temp',
    note: '3rd gen Tacoma V6 automatic. Experimental — formula may need adjustment.',
  },
  {
    id: 'tq_atf_1628', name: 'Torque converter temp (221628, 2016+ V6)', cmd: '221628', header: '701', rx: '709', formula: 'A-40', unit: '°C', min: 0, max: 160, enabled: false, quantity: 'temp',
    note: '3rd gen Tacoma V6 automatic (post-converter). Experimental.',
  },
];

const cache = new Map<string, (b: number[]) => number>();
const VARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function compileFormula(formula: string): (b: number[]) => number {
  const hit = cache.get(formula);
  if (hit) return hit;
  // only allow math-ish characters
  if (!/^[\sA-Z0-9+\-*/().,%<>&|^?:]*$/.test(formula.replace(/Math\.\w+/g, ''))) throw new Error('Formula contains invalid characters');
  // eslint-disable-next-line no-new-func
  const f = new Function(...VARS, `"use strict"; return (${formula});`) as (...a: number[]) => number;
  const fn = (b: number[]) => f(...VARS.map((_, i) => b[i] ?? 0));
  cache.set(formula, fn);
  return fn;
}

/** number of request bytes echoed in a positive response (service + pid bytes) */
export function echoLength(cmd: string) {
  return cmd.length / 2;
}
