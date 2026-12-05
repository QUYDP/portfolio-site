-- Synthetic ledger and term registry. Every person, item, code and amount is invented.
CREATE TEMP TABLE ledger AS
SELECT * FROM (VALUES
    ('TX-101', DATE '2025-01-05', 'RETAIL-X', 'SUP-A', 'ITEM-A', 'Oat Bites',     'Direct retail', 1200),
    ('TX-102', DATE '2025-01-06', 'RETAIL-X', 'SUP-B', 'ITEM-B', 'Tomato Soup',   'Direct retail',  800),
    ('TX-103', DATE '2025-01-08', 'RETAIL-X', 'SUP-C', 'ITEM-C', 'Barley Kit',    'Food service',   400),
    ('TX-104', DATE '2025-01-09', 'RETAIL-X', 'SUP-D', 'ITEM-D', 'Seed Crackers', 'Consignment',    300),
    ('TX-105', DATE '2025-01-10', 'RETAIL-X', 'SUP-B', 'ITEM-E', 'Berry Bars',    'Direct retail',  500),
    ('TX-106', DATE '2025-01-11', 'RETAIL-X', 'SUP-B', 'ITEM-F', 'Lentil Crisps', 'Direct retail',  200)
) AS row_data (transaction_id, sale_date, account, supplier_code, item_code, item_name, sales_model, amount);

CREATE TEMP TABLE terms AS
SELECT * FROM (VALUES
    ('TERM-01', 'RETAIL-X', 'SUP-A', 'ITEM-A', DATE '2025-01-01', DATE '2026-01-01', 'approved'),
    ('TERM-02', 'RETAIL-X', 'SUP-B', 'ITEM-B', DATE '2025-01-01', DATE '2026-01-01', 'approved'),
    ('TERM-03', 'RETAIL-X', 'SUP-B', 'ITEM-E', DATE '2025-01-01', DATE '2026-01-01', 'approved'),
    ('TERM-04', 'RETAIL-X', 'SUP-B', 'ITEM-E', DATE '2025-01-01', DATE '2026-01-01', 'approved'),
    ('TERM-05', 'RETAIL-X', 'SUP-B', 'ITEM-F', DATE '2025-01-01', DATE '2026-01-01', 'pending')
) AS row_data (term_id, account, supplier_code, item_code, effective_from, effective_until, approval);

-- Retain all active candidates for review. Resolve to ledger grain before summing money.
CREATE TEMP VIEW ledger_evidence AS
WITH term_matches AS (
    SELECT
        ledger.transaction_id,
        list(terms.term_id ORDER BY terms.term_id) FILTER (WHERE terms.term_id IS NOT NULL) AS term_ids,
        count(terms.term_id) AS active_count,
        count(terms.term_id) FILTER (WHERE terms.approval = 'approved') AS approved_count
    FROM ledger
    LEFT JOIN terms
        ON ledger.account = terms.account
        AND ledger.supplier_code = terms.supplier_code
        AND ledger.item_code = terms.item_code
        AND ledger.sale_date >= terms.effective_from
        AND ledger.sale_date < terms.effective_until
    GROUP BY ledger.transaction_id
)
SELECT ledger.*, term_matches.term_ids,
    CASE
        WHEN ledger.sales_model = 'Consignment' THEN 'Excluded'
        WHEN ledger.sales_model = 'Food service' THEN 'Separate scope'
        WHEN ledger.sales_model <> 'Direct retail' THEN 'Unknown sales model'
        WHEN term_matches.approved_count > 1 THEN 'Conflicting approved terms'
        WHEN term_matches.approved_count = 1 THEN 'Eligible'
        WHEN term_matches.active_count > 0 THEN 'Pending approval'
        ELSE 'Missing mapping'
    END AS disposition
FROM ledger
JOIN term_matches USING (transaction_id);

-- Compare the submitted direct-retail rows against the approved subset of that scope.
CREATE TEMP VIEW rebate_summary AS
SELECT
    sum(amount) AS source_total,
    sum(amount) FILTER (WHERE sales_model = 'Direct retail') AS submitted_direct_retail,
    sum(amount) FILTER (WHERE disposition = 'Eligible') AS eligible_base,
    sum(amount) FILTER (WHERE sales_model = 'Direct retail' AND disposition <> 'Eligible') AS held,
    sum(amount) FILTER (WHERE sales_model = 'Food service') AS food_service,
    sum(amount) FILTER (WHERE sales_model = 'Consignment') AS consignment
FROM ledger_evidence;
