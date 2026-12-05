-- Synthetic release cases. Scope totals are compared per period after preserving line counts.
CREATE TEMP VIEW approved AS
SELECT
    line_id,
    CASE WHEN line_id <= 7 THEN 'Period A' ELSE 'Period B' END AS period,
    200 AS amount
FROM range(1, 13) AS rows(line_id);

CREATE TEMP VIEW candidates AS
SELECT 'Same file replayed' AS scenario, * FROM approved
UNION ALL
SELECT 'Amount changed', line_id, period, CASE WHEN line_id <= 2 THEN 0 ELSE amount END
FROM approved
UNION ALL
SELECT 'Period missing', * FROM approved WHERE period = 'Period A';

CREATE TEMP VIEW release_checks AS
WITH approved_by_period AS (
    SELECT period, count(*) AS line_count, sum(amount) AS amount
    FROM approved GROUP BY period
), candidate_by_period AS (
    SELECT scenario, period, count(*) AS line_count, sum(amount) AS amount
    FROM candidates GROUP BY scenario, period
), scenario_names AS (
    SELECT DISTINCT scenario FROM candidates
), period_scope AS (
    SELECT period FROM approved_by_period
    UNION
    SELECT period FROM candidate_by_period
), period_checks AS (
    SELECT
        scenarios.scenario,
        candidate.line_count,
        candidate.amount,
        candidate.line_count IS NOT DISTINCT FROM approved.line_count AS same_count,
        candidate.amount IS NOT DISTINCT FROM approved.amount AS same_amount
    FROM scenario_names AS scenarios
    CROSS JOIN period_scope AS periods
    LEFT JOIN approved_by_period AS approved USING (period)
    LEFT JOIN candidate_by_period AS candidate
        ON candidate.scenario = scenarios.scenario AND candidate.period = periods.period
)
SELECT
    scenario,
    count(line_count) AS periods,
    sum(line_count) AS lines,
    sum(amount) AS total,
    bool_and(same_count) AS count_period_pass,
    bool_and(same_count AND same_amount) AS reconciliation_pass
FROM period_checks
GROUP BY scenario;
