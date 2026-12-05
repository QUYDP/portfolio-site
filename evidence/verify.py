"""Run and verify the synthetic exhibits in a memory-only DuckDB database."""

from pathlib import Path

import duckdb


EVIDENCE_DIR = Path(__file__).resolve().parent


def check(actual, expected):
    if actual != expected:
        raise AssertionError(f"Expected {expected!r}, got {actual!r}")


def main():
    with duckdb.connect(":memory:") as conn:
        for file in ("rebate.sql", "release.sql"):
            conn.execute((EVIDENCE_DIR / file).read_text(encoding="utf-8"))

        evidence = conn.sql("""
            SELECT transaction_id, item_name, amount, disposition, term_ids
            FROM ledger_evidence ORDER BY transaction_id
        """).fetchall()
        check(evidence, [
            ("TX-101", "Oat Bites", 1200, "Eligible", ["TERM-01"]),
            ("TX-102", "Tomato Soup", 800, "Eligible", ["TERM-02"]),
            ("TX-103", "Barley Kit", 400, "Separate scope", None),
            ("TX-104", "Seed Crackers", 300, "Excluded", None),
            ("TX-105", "Berry Bars", 500, "Conflicting approved terms", ["TERM-03", "TERM-04"]),
            ("TX-106", "Lentil Crisps", 200, "Pending approval", ["TERM-05"]),
        ])
        summaries = conn.table("rebate_summary").fetchall()
        check(summaries, [(3400, 2700, 2000, 700, 400, 300)])
        [(source_total, direct_retail, eligible, held, food_service, consignment)] = summaries
        check(eligible + held, direct_retail)
        check(direct_retail + food_service + consignment, source_total)

        releases = conn.sql("SELECT * FROM release_checks ORDER BY scenario").fetchall()
        check(releases, [
            ("Amount changed", 2, 12, 2000, True, False),
            ("Period missing", 1, 7, 1400, False, False),
            ("Same file replayed", 2, 12, 2400, True, True),
        ])

        print("Source evidence by transaction")
        for tx, item, amount, disposition, term_ids in evidence:
            joined_terms = ", ".join(term_ids) if term_ids else "none"
            print(f"{tx} | {item} | {amount:,} | {disposition} | {joined_terms}")
        print(f"Submitted direct retail {direct_retail:,} | Eligible {eligible:,} | Held {held:,}")
        print("Release | Periods | Lines | Total | Count and period gate | Reconciliation gate")
        for scenario, periods, lines, total, basic, reconciled in releases:
            basic_result = "Pass" if basic else "Hold"
            reconciled_result = "Pass" if reconciled else "Hold"
            print(f"{scenario} | {periods} | {lines} | {total:,} | {basic_result} | {reconciled_result}")
        print("All synthetic checks passed.")


if __name__ == "__main__":
    main()
