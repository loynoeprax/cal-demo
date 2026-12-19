# Precision Calculator — Data Model (v1.2)

```mermaid
erDiagram
  CalcState {
    string id PK
    string display
    string expression
    ________________null operator
    number_null pending_value
  }
  HistoryEntry {
    string entry_id PK
    string session_id FK
    string expression
    string result
    ISO_8601 created_at
  }
  CalcState ||--o{ HistoryEntry : "1 : N"
```

## Invariants & Rules
- [LOCKED] **Precision**: Normalize numeric outputs to eliminate -0, trailing zeros, and IEEE-754 drift.
- **Cap**: Keep latest 20 HistoryEntry rows in a LIFO array keyed by entry_id.
