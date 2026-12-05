# Reproduce the portfolio exhibits

These fixtures use invented transactions, amounts, term IDs and periods. They demonstrate the reasoning in the case study. The original negotiation brief, reconciliation workbook and scenario dashboards were verified as project artifacts. This demonstration contains no copies of those files.

## What the tools do

- [DuckDB SQL for rebate eligibility](rebate.sql) links independently sourced terms to each original transaction. It uses account, supplier, item and sale date. The query keeps the term IDs for review and resolves the join to one row per transaction before adding up amounts.
- [DuckDB SQL for the release gate](release.sql) rolls up line counts and amounts by period, then compares three candidates with the approved snapshot.
- [Python verifier](verify.py) runs both SQL files in memory. It asserts the expected transaction dispositions, scope totals and release decisions, then prints the evidence. It uses no credentials or inputs from the original project.

Keep the three source files in one directory. In a Python virtual environment with DuckDB installed, run `python verify.py` from that directory. Only the `duckdb` package is required. This fixture was tested with DuckDB 2.0.0.

## Rebate decision

Which direct-retail transactions belong in the comparison period and have a single approved term in force? The evidence table preserves the source transaction and any candidate term IDs so a reviewer can reproduce each decision. Amounts are synthetic units and represent the sales base for a proposal.

| Control | Amount |
| --- | ---: |
| Source total | 3,400 |
| Food service, separate scope | 400 |
| Consignment, excluded | 300 |
| Submitted direct-retail scope | 2,700 |
| Direct retail held for review | 700 |
| Approved direct-retail base for the comparison | 2,000 |

`TX-105` has two approved terms and stays in review. `TX-106` has a pending term and stays in review. The approval of an eligible base does not establish retailer acceptance or realized savings.

## Release decision

Can the candidate replace the approved snapshot? A file that changes the amount without changing the number of lines or covered periods passes the first gate. A second gate also reconciles period amounts and holds that change for review.

| Candidate | Periods | Lines | Total | Count and period gate | Reconciliation gate |
| --- | ---: | ---: | ---: | --- | --- |
| Same file replayed | 2 | 12 | 2,400 | Pass | Pass |
| Amount changed | 2 | 12 | 2,000 | Pass | Hold |
| Period missing | 1 | 7 | 1,400 | Hold | Hold |
