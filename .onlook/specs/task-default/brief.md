# Precision Calculator — Brief (v1.2)

> [LOCKED] Design and deploy a responsive Light Monochrome precision calculator with exact decimal arithmetic, full keyboard shortcuts, calculation history recall, and safe division-by-zero handling.

## Flow
```mermaid
flowchart LR
  bf-1["Key Input<br/>click / keyboard"]
  bf-2["Parse Token<br/>digit / op / fn"]
  bf-3["Exact Eval<br/>12-sig decimal"]
  bf-4["Display & Log<br/>tabular + history"]
  bf-1 -->|"press"| bf-2
  bf-2 -->|"eval"| bf-3
  bf-3 -->|"sync"| bf-4
```

## Logic
- [LOCKED] Eliminate floating-point display drift via 12-significant-digit decimal rounding (0.1 + 0.2 = 0.3).
- [LOCKED] Support +, −, ×, ÷, %, ±, AC, Backspace, decimal point, chained operations, and full keyboard input.
- Persist recent calculation history entries in memory with one-click recall and clear action.

## Excluded / Non-Goals
- ~~No scientific trig/matrix functions in v1~~
- ~~No external backend database~~
