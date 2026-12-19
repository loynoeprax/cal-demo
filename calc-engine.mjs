/**
 * Pure zero-dependency precision calculator engine.
 * Isolates all exact decimal arithmetic, normalization, state transitions,
 * LIFO history (max 20), and keyboard-to-action mapping.
 */

export const ERROR_DIV_ZERO = 'Cannot divide by zero';
export const ERROR_OVERFLOW = 'Result out of range';
export const HISTORY_LIMIT = 20;
export const MAX_INPUT_DIGITS = 16;

export const OP_SYMBOLS = Object.freeze({
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
});

let idCounter = 0;

function createId(prefix) {
  idCounter += 1;
  const ts = Date.now().toString(36);
  const seq = idCounter.toString(36).padStart(4, '0');
  return `${prefix}_${ts}_${seq}`;
}

/**
 * Normalizes a finite JS number to a display string with 12-significant-digit
 * decimal rounding, eliminating -0, trailing zeros, and IEEE-754 display drift.
 * Falls back to clean exponential notation for very large/small magnitudes.
 */
export function formatNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  if (value === 0) return '0';

  const rounded = Number(value.toPrecision(12));
  if (!Number.isFinite(rounded)) return null;
  if (rounded === 0) return '0';

  const abs = Math.abs(rounded);
  if (abs >= 1e12 || abs < 1e-6) {
    const exp = rounded.toExponential(11);
    const [mantissa, exponent] = exp.split('e');
    const cleanMantissa = mantissa.replace(/\.?0+$/, '');
    return `${cleanMantissa}e${exponent}`;
  }

  return String(rounded);
}

/**
 * Parses a decimal numeric string into { int: BigInt, scale: number } when
 * feasible for exact scaled BigInt arithmetic (+, -, *).
 */
function parseExactDecimal(num) {
  const str = String(num);
  if (/e/i.test(str)) return null;
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) return null;
  const [, sign, intPart, fracPart = ''] = match;
  if (fracPart.length > 24 || intPart.length > 24) return null;
  const scale = fracPart.length;
  const combined = BigInt((sign || '') + intPart + fracPart);
  return { int: combined, scale };
}

function scaledBigIntToNumber(intVal, scale) {
  if (intVal === 0n) return 0;
  if (scale <= 0) return Number(intVal);
  const negative = intVal < 0n;
  const digits = (negative ? -intVal : intVal).toString();
  let decimalStr;
  if (digits.length <= scale) {
    decimalStr = `0.${'0'.repeat(scale - digits.length)}${digits}`;
  } else {
    const split = digits.length - scale;
    decimalStr = `${digits.slice(0, split)}.${digits.slice(split)}`;
  }
  return Number(negative ? `-${decimalStr}` : decimalStr);
}

/**
 * Evaluates a binary arithmetic operation with exact scaled decimals for
 * +, -, * and 12-significant-digit normalization for all operations.
 */
export function computeOperation(left, right, operator) {
  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    return { ok: false, error: ERROR_OVERFLOW };
  }

  if (operator === '/' && right === 0) {
    return { ok: false, error: ERROR_DIV_ZERO };
  }

  let raw;
  const exactA = operator !== '/' ? parseExactDecimal(left) : null;
  const exactB = operator !== '/' ? parseExactDecimal(right) : null;

  if (exactA && exactB) {
    if (operator === '+' || operator === '-') {
      const maxScale = Math.max(exactA.scale, exactB.scale);
      const aScaled = exactA.int * 10n ** BigInt(maxScale - exactA.scale);
      const bScaled = exactB.int * 10n ** BigInt(maxScale - exactB.scale);
      const resInt = operator === '+' ? aScaled + bScaled : aScaled - bScaled;
      raw = scaledBigIntToNumber(resInt, maxScale);
    } else if (operator === '*') {
      const resInt = exactA.int * exactB.int;
      raw = scaledBigIntToNumber(resInt, exactA.scale + exactB.scale);
    }
  }

  if (raw === undefined) {
    switch (operator) {
      case '+':
        raw = left + right;
        break;
      case '-':
        raw = left - right;
        break;
      case '*':
        raw = left * right;
        break;
      case '/':
        raw = left / right;
        break;
      default:
        return { ok: false, error: ERROR_OVERFLOW };
    }
  }

  const formatted = formatNumber(raw);
  if (formatted === null) {
    return { ok: false, error: ERROR_OVERFLOW };
  }

  return {
    ok: true,
    formatted,
    numeric: Number(formatted),
  };
}

export function createCalcState(options = {}) {
  return {
    id: options.id || createId('calc'),
    display: '0',
    expression: '',
    operator: null,
    pending_value: null,
    awaitingOperand: false,
    justEvaluated: false,
    lastOperator: null,
    lastOperand: null,
    error: false,
    errorMessage: '',
    history: [],
  };
}

function resetPreservingSession(state) {
  return {
    ...state,
    display: '0',
    expression: '',
    operator: null,
    pending_value: null,
    awaitingOperand: false,
    justEvaluated: false,
    lastOperator: null,
    lastOperand: null,
    error: false,
    errorMessage: '',
  };
}

function enterErrorState(state, message, expression) {
  return {
    ...state,
    display: message,
    expression: expression ?? state.expression,
    operator: null,
    pending_value: null,
    awaitingOperand: false,
    justEvaluated: false,
    lastOperator: null,
    lastOperand: null,
    error: true,
    errorMessage: message,
  };
}

function countDigits(str) {
  return str.replace(/[^0-9]/g, '').length;
}

export function inputDigit(state, digit) {
  if (!/^[0-9]$/.test(String(digit))) return state;
  const d = String(digit);

  if (state.error) {
    return {
      ...resetPreservingSession(state),
      display: d,
    };
  }

  if (state.justEvaluated) {
    return {
      ...resetPreservingSession(state),
      display: d,
    };
  }

  if (state.awaitingOperand) {
    return {
      ...state,
      display: d,
      awaitingOperand: false,
    };
  }

  if (state.display === '0') {
    return { ...state, display: d };
  }

  if (state.display === '-0') {
    return { ...state, display: `-${d}` };
  }

  if (countDigits(state.display) >= MAX_INPUT_DIGITS) {
    return state;
  }

  return {
    ...state,
    display: state.display + d,
  };
}

export function inputDecimal(state) {
  if (state.error || state.justEvaluated) {
    return {
      ...resetPreservingSession(state),
      display: '0.',
    };
  }

  if (state.awaitingOperand) {
    return {
      ...state,
      display: '0.',
      awaitingOperand: false,
    };
  }

  if (state.display.includes('.') || /e/i.test(state.display)) {
    return state;
  }

  return {
    ...state,
    display: `${state.display}.`,
  };
}

export function chooseOperator(state, operator) {
  if (!Object.prototype.hasOwnProperty.call(OP_SYMBOLS, operator)) {
    return state;
  }

  if (state.error) {
    return state;
  }

  const symbol = OP_SYMBOLS[operator];

  // Switching operator before entering the second operand
  if (state.operator !== null && state.awaitingOperand) {
    const leftStr = formatNumber(state.pending_value) ?? '0';
    return {
      ...state,
      operator,
      expression: `${leftStr} ${symbol}`,
    };
  }

  // Chained operation: compute intermediate result first
  if (state.operator !== null && state.pending_value !== null && !state.awaitingOperand) {
    const currentVal = Number(state.display);
    const outcome = computeOperation(state.pending_value, currentVal, state.operator);
    if (!outcome.ok) {
      const leftStr = formatNumber(state.pending_value) ?? '0';
      const rightStr = formatNumber(currentVal) ?? state.display;
      return enterErrorState(
        state,
        outcome.error,
        `${leftStr} ${OP_SYMBOLS[state.operator]} ${rightStr}`,
      );
    }

    return {
      ...state,
      display: outcome.formatted,
      pending_value: outcome.numeric,
      operator,
      expression: `${outcome.formatted} ${symbol}`,
      awaitingOperand: true,
      justEvaluated: false,
      lastOperator: null,
      lastOperand: null,
    };
  }

  // Starting a fresh binary operation
  const normalized = formatNumber(Number(state.display)) ?? '0';
  return {
    ...state,
    display: normalized,
    pending_value: Number(normalized),
    operator,
    expression: `${normalized} ${symbol}`,
    awaitingOperand: true,
    justEvaluated: false,
    lastOperator: null,
    lastOperand: null,
  };
}

export function evaluate(state, options = {}) {
  if (state.error) return state;

  const timestamp =
    options.now instanceof Date ? options.now.toISOString() : new Date().toISOString();

  // Case 1: Active pending binary operation
  if (state.operator !== null && state.pending_value !== null) {
    const left = state.pending_value;
    const right = Number(state.display);
    const leftStr = formatNumber(left) ?? '0';
    const rightStr = formatNumber(right) ?? '0';
    const symbol = OP_SYMBOLS[state.operator];
    const outcome = computeOperation(left, right, state.operator);

    if (!outcome.ok) {
      return enterErrorState(state, outcome.error, `${leftStr} ${symbol} ${rightStr}`);
    }

    const expression = `${leftStr} ${symbol} ${rightStr} =`;
    const entry = {
      entry_id: createId('hist'),
      session_id: state.id,
      expression,
      result: outcome.formatted,
      created_at: timestamp,
    };

    return {
      ...state,
      display: outcome.formatted,
      expression,
      operator: null,
      pending_value: null,
      awaitingOperand: false,
      justEvaluated: true,
      lastOperator: state.operator,
      lastOperand: right,
      error: false,
      errorMessage: '',
      history: [entry, ...state.history].slice(0, HISTORY_LIMIT),
    };
  }

  // Case 2: Repeated '=' repeats the last operation
  if (state.justEvaluated && state.lastOperator !== null && state.lastOperand !== null) {
    const left = Number(state.display);
    const right = state.lastOperand;
    const leftStr = formatNumber(left) ?? '0';
    const rightStr = formatNumber(right) ?? '0';
    const symbol = OP_SYMBOLS[state.lastOperator];
    const outcome = computeOperation(left, right, state.lastOperator);

    if (!outcome.ok) {
      return enterErrorState(state, outcome.error, `${leftStr} ${symbol} ${rightStr}`);
    }

    const expression = `${leftStr} ${symbol} ${rightStr} =`;
    const entry = {
      entry_id: createId('hist'),
      session_id: state.id,
      expression,
      result: outcome.formatted,
      created_at: timestamp,
    };

    return {
      ...state,
      display: outcome.formatted,
      expression,
      justEvaluated: true,
      history: [entry, ...state.history].slice(0, HISTORY_LIMIT),
    };
  }

  // Case 3: Normalize standalone value (eliminates -0 and trailing decimals)
  const normalized = formatNumber(Number(state.display)) ?? '0';
  return {
    ...state,
    display: normalized,
  };
}

export function toggleSign(state) {
  if (state.error) return state;

  const num = Number(state.display);
  if (num === 0) {
    return {
      ...state,
      display: '0',
      awaitingOperand: false,
    };
  }

  let nextDisplay;
  if (state.display.startsWith('-')) {
    nextDisplay = state.display.slice(1);
  } else {
    nextDisplay = `-${state.display}`;
  }

  if (Number(nextDisplay) === 0) {
    nextDisplay = '0';
  }

  return {
    ...state,
    display: nextDisplay,
    expression: state.justEvaluated ? '' : state.expression,
    awaitingOperand: false,
    justEvaluated: false,
  };
}

export function applyPercent(state) {
  if (state.error) return state;

  const current = Number(state.display);
  let outcome;

  if (
    state.operator !== null &&
    state.pending_value !== null &&
    !state.awaitingOperand &&
    (state.operator === '+' || state.operator === '-')
  ) {
    // Contextual percentage: e.g. 200 + 10% => 200 + 20
    const ratio = computeOperation(current, 100, '/');
    if (!ratio.ok) return enterErrorState(state, ratio.error);
    outcome = computeOperation(state.pending_value, ratio.numeric, '*');
  } else {
    outcome = computeOperation(current, 100, '/');
  }

  if (!outcome.ok) {
    return enterErrorState(state, outcome.error);
  }

  return {
    ...state,
    display: outcome.formatted,
    expression: state.justEvaluated ? '' : state.expression,
    awaitingOperand: false,
    justEvaluated: false,
  };
}

export function backspace(state) {
  if (state.error) {
    return resetPreservingSession(state);
  }

  if (state.awaitingOperand) {
    return state;
  }

  if (state.justEvaluated) {
    return {
      ...state,
      expression: '',
      justEvaluated: false,
    };
  }

  if (/e/i.test(state.display)) {
    return { ...state, display: '0' };
  }

  const sliced = state.display.slice(0, -1);
  if (sliced === '' || sliced === '-' || sliced === '-0') {
    return { ...state, display: '0' };
  }

  return {
    ...state,
    display: sliced,
  };
}

export function clearAll(state) {
  return resetPreservingSession(state);
}

export function recallHistory(state, entryId) {
  const entry = state.history.find((item) => item.entry_id === entryId);
  if (!entry) return state;

  if (!state.error && state.operator !== null && state.awaitingOperand) {
    return {
      ...state,
      display: entry.result,
      awaitingOperand: false,
      justEvaluated: false,
    };
  }

  return {
    ...resetPreservingSession(state),
    display: entry.result,
  };
}

export function clearHistory(state) {
  return {
    ...state,
    history: [],
  };
}

export function mapKeyToAction(key) {
  if (typeof key !== 'string') return null;
  if (/^[0-9]$/.test(key)) return { type: 'digit', value: key };
  switch (key) {
    case '.':
      return { type: 'decimal' };
    case '+':
    case '-':
    case '*':
    case '/':
      return { type: 'operator', value: key };
    case '%':
      return { type: 'percent' };
    case 'Enter':
    case '=':
      return { type: 'evaluate' };
    case 'Backspace':
      return { type: 'backspace' };
    case 'Escape':
    case 'Delete':
    case 'c':
    case 'C':
      return { type: 'clear' };
    case 'F9':
      return { type: 'sign' };
    default:
      return null;
  }
}

export function dispatchAction(state, action, options = {}) {
  if (!action || typeof action.type !== 'string') return state;
  switch (action.type) {
    case 'digit':
      return inputDigit(state, action.value);
    case 'decimal':
      return inputDecimal(state);
    case 'operator':
      return chooseOperator(state, action.value);
    case 'evaluate':
      return evaluate(state, options);
    case 'sign':
      return toggleSign(state);
    case 'percent':
      return applyPercent(state);
    case 'backspace':
      return backspace(state);
    case 'clear':
      return clearAll(state);
    case 'recall':
      return recallHistory(state, action.entryId);
    case 'clearHistory':
      return clearHistory(state);
    default:
      return state;
  }
}
