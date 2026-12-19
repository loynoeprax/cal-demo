export function createCalcState() {
  return {
    display: '0',
    expression: '',
    operator: null,
    pendingValue: null,
    awaitingOperand: false,
    error: false,
    history: [],
  };
}
