# Precision Calculator — Architecture (v1.2)

```mermaid
flowchart LR
  ar-1["Calculator UI<br/>index.html"]
  ar-2["Pure Engine<br/>calc-engine.mjs"]
  ar-3["Local Runtime<br/>server.mjs"]
  ar-4["GitHub Pages CI<br/>deploy-pages.yml"]
  ar-1 -->|"import"| ar-2
  ar-1 -->|"serve"| ar-3
  ar-3 -->|"push"| ar-4
```

## Boundaries & Decisions
- [LOCKED] **Engine**: Isolate all arithmetic and state transitions in calc-engine.mjs with zero DOM or npm dependencies.
- **UI**: Render responsive Light Monochrome Craft layout in index.html using tabular monospace numerals.
- [LOCKED] **Deploy**: Run node syntax + unit assertions inside deploy-pages.yml before publishing to GitHub Pages.
