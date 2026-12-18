---
'@tanstack/charts': patch
---

Reuse running aggregates in cumulative transforms and avoid intermediate value arrays in rolling reductions. Cumulative source rows and indexes are materialized on first access.
