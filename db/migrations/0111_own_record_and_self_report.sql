-- =============================================================================================
-- 0111 — a list counts alone for its own record, and a company report counts alone      ORDERED
--
-- THE OPERATOR CHANGED RULE S3 ON 16 DECEMBER 2026 (decisions.md S3).
--
-- AN AUTHOR CAN COUNT ALONE ONLY FOR ITS OWN RECORD. A sanctions list or an official journal
-- states its own record: a listing, a designation, a restriction and the identity data of the
-- listed party. A sentence of its statement of reasons, such as "X owns Y", is a claim of the
-- author about another party. The column marks such an author. The mark only narrows what counts
-- alone, so the operator sets it once from the reference set file, and it is never taken back.
--
-- A COMPANY REPORT ABOUT ITSELF CAN COUNT ALONE. The table holds the declaration that one stored
-- document is a dated statutory report or IFRS report of one company. The declaration names the
-- company, the kind, the date of the report and the passage that gives the date. The rule
-- self_report reads it. A declaration is written once.
--
-- AN AI REVIEWER CAN REMOVE AN ACCEPTED FIGURE. A figure is neither an entity nor a relation, so
-- the removal of a figure has no target. It names the act that made the figure, and the row of
-- the figure names that act too.
--
-- No row of the record changes: each author keeps the mark off, the table is empty, and the rule
-- self_report has no decision yet.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

ALTER TABLE author ADD COLUMN own_record_only boolean NOT NULL DEFAULT false;

CREATE TABLE issuer_report (
  document_id    doc_id PRIMARY KEY
                 CONSTRAINT issuer_report_document_fkey REFERENCES documents(id)
                 ON UPDATE RESTRICT ON DELETE RESTRICT,
  -- No foreign key: a join can absorb the entity, and the rule reads the entity that stays.
  issuer_id      uuid NOT NULL,
  kind           text NOT NULL CONSTRAINT issuer_report_kind CHECK (kind IN ('statutory', 'ifrs')),
  report_date    date NOT NULL,
  text_extractor text NOT NULL,
  page           int NOT NULL,
  span_start     int NOT NULL,
  span_end       int NOT NULL,
  declared_by    text NOT NULL DEFAULT session_user,
  declared_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT issuer_report_span CHECK (span_start >= 0 AND span_start < span_end)
);

ALTER TABLE rule_config DROP CONSTRAINT rule_config_rule;
ALTER TABLE rule_config ADD CONSTRAINT rule_config_rule
  CHECK (rule IN ('impossible', 'doubt', 'reference_dataset', 'strong_sources', 'self_report',
                  'weak_sources'));
-- The age of the report and the letter of its author, as the operator approved them.
INSERT INTO rule_config (rule, version, settings)
VALUES ('self_report', 1, '{"months": 24, "letter": "C"}');

ALTER TABLE proposals DROP CONSTRAINT proposals_target_required;
ALTER TABLE proposals ADD CONSTRAINT proposals_target_required
  CHECK (op IN ('create_entity','create_relation','map_document','create_observation','remove_act')
         OR target_id IS NOT NULL);

ALTER TABLE proposals DROP CONSTRAINT proposals_remove_act_shape;
ALTER TABLE proposals ADD CONSTRAINT proposals_remove_act_shape
  CHECK (op <> 'remove_act'
         OR (cardinality(names) = 1
             AND cardinality(src) >= 1
             AND payload = '{}'::jsonb
             AND (target_kind IS NULL) = (target_id IS NULL)));

RESET ROLE;
