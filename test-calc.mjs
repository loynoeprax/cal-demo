import assert from 'node:assert/strict';
import { createCalcState } from './calc-engine.mjs';

const s = createCalcState();
assert.equal(s.display, '0');
console.log('cal-demo smoke check passed');
