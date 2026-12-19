import assert from 'node:assert/strict';
import {
  ERROR_DIV_ZERO,
  HISTORY_LIMIT,
  applyPercent,
  backspace,
  chooseOperator,
  clearAll,
  clearHistory,
  createCalcState,
  dispatchAction,
  evaluate,
  formatNumber,
  inputDecimal,
  inputDigit,
  mapKeyToAction,
  recallHistory,
  toggleSign,
} from './calc-engine.mjs';

function runSequence(initial, tokens) {
  let s = initial;
  for (const token of tokens) {
    const action = mapKeyToAction(token);
    assert.ok(action, `Unmapped token: ${token}`);
    s = dispatchAction(s, action);
  }
  return s;
}

// 1. Exact decimal arithmetic & IEEE-754 drift elimination (0.1 + 0.2 = 0.3)
{
  let s = createCalcState({ id: 'sess_1' });
  s = runSequence(s, ['0', '.', '1', '+', '0', '.', '2', '=']);
  assert.equal(s.display, '0.3');
  assert.equal(s.expression, '0.1 + 0.2 =');
  assert.equal(s.history.length, 1);
  assert.equal(s.history[0].session_id, 'sess_1');
  assert.equal(s.history[0].result, '0.3');
  assert.ok(s.history[0].entry_id);
  assert.ok(!Number.isNaN(Date.parse(s.history[0].created_at)));

  // More floating-point drift traps
  let s2 = runSequence(createCalcState(), ['0', '.', '3', '-', '0', '.', '1', '=']);
  assert.equal(s2.display, '0.2');

  let s3 = runSequence(createCalcState(), ['1', '.', '0', '0', '5', '*', '1', '0', '0', '=']);
  assert.equal(s3.display, '100.5');

  let s4 = runSequence(createCalcState(), ['1', '/', '3', '=']);
  assert.equal(s4.display, '0.333333333333');
}

// 2. Normalization: -0, trailing zeros, exponential fallback
{
  assert.equal(formatNumber(-0), '0');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(0.1 + 0.2), '0.3');
  assert.equal(formatNumber(1.5000), '1.5');
  assert.equal(formatNumber(1e15), '1e+15');
  assert.equal(formatNumber(1.25e15), '1.25e+15');
  assert.equal(formatNumber(1e-7), '1e-7');

  // Toggling sign on 0 must never produce -0
  let s = toggleSign(createCalcState());
  assert.equal(s.display, '0');
}

// 3. Chained operations, %, ±, Backspace, AC, repeated =
{
  // Chained: 12 + 8 × 3 = 60
  let s = runSequence(createCalcState(), ['1', '2', '+', '8', '*', '3', '=']);
  assert.equal(s.display, '60');

  // Repeated '=': 60 × 3 = 180
  s = evaluate(s);
  assert.equal(s.display, '180');

  // Contextual %: 200 + 10% = 220
  let p = runSequence(createCalcState(), ['2', '0', '0', '+', '1', '0', '%', '=']);
  assert.equal(p.display, '220');

  // Standalone %: 50% = 0.5
  let p2 = applyPercent(runSequence(createCalcState(), ['5', '0']));
  assert.equal(p2.display, '0.5');

  // Sign toggle & Backspace
  let b = runSequence(createCalcState(), ['4', '2', 'F9', 'Backspace']);
  assert.equal(b.display, '-4');
  b = backspace(b);
  assert.equal(b.display, '0');

  // Operator switch before second operand: 9 + - 4 = 5
  let sw = runSequence(createCalcState(), ['9', '+', '-', '4', '=']);
  assert.equal(sw.display, '5');

  // AC resets display/operator but preserves history
  sw = clearAll(sw);
  assert.equal(sw.display, '0');
  assert.equal(sw.operator, null);
  assert.equal(sw.pending_value, null);
  assert.equal(sw.history.length, 1);
}

// 4. Safe division by zero & clean recovery on next digit
{
  let s = runSequence(createCalcState(), ['1', '2', '/', '0', '=']);
  assert.equal(s.error, true);
  assert.equal(s.display, ERROR_DIV_ZERO);
  assert.equal(s.errorMessage, 'Cannot divide by zero');

  // Next digit press resets cleanly
  s = inputDigit(s, '7');
  assert.equal(s.error, false);
  assert.equal(s.display, '7');
  assert.equal(s.expression, '');

  // Decimal press from error state resets to '0.'
  let s2 = runSequence(createCalcState(), ['5', '/', '0', '=']);
  assert.equal(s2.error, true);
  s2 = inputDecimal(s2);
  assert.equal(s2.error, false);
  assert.equal(s2.display, '0.');
}

// 5. History LIFO cap (20), one-click recall, and clearHistory
{
  let s = createCalcState();
  for (let i = 1; i <= 25; i += 1) {
    s = clearAll(s);
    s = runSequence(s, [...String(i), '+', '1', '=']);
  }
  assert.equal(s.history.length, HISTORY_LIMIT);
  assert.equal(s.history[0].result, '26');
  assert.equal(s.history[HISTORY_LIMIT - 1].result, '7');

  // Recall older entry into active display
  const target = s.history[5];
  s = recallHistory(s, target.entry_id);
  assert.equal(s.display, target.result);

  // Recall into pending operation: 100 + [recalled]
  s = chooseOperator(runSequence(s, ['Escape', '1', '0', '0']), '+');
  s = recallHistory(s, target.entry_id);
  s = evaluate(s);
  assert.equal(s.display, String(100 + Number(target.result)));

  // Clear history
  s = clearHistory(s);
  assert.equal(s.history.length, 0);
}

console.log('cal-demo unit assertions passed');
