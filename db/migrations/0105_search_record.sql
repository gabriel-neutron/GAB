-- =============================================================================================
-- 0105 — the record "nothing found in the local sources"                                 ORDERED
--
-- A RESEARCH AGENT SEARCHES THE HELD DOCUMENTS FOR ONE ITEM OF ONE ENTITY, AND CAN FIND NOTHING
-- (#1534, ADR 0040). The row keeps the day and the documents that were read, so the completeness
-- report does not show the item as work to do, and a later decision on external research reads it.
-- It is no fact of the graph: no proposal, no review and no public read.
--
-- NO FOREIGN KEY ON entity_id. A merge deletes the absorbed row, and a removed act deletes an
-- entity. A key would stop the act. The report resolves a merged id through entity_alias.
--
-- NO ROLE WRITES THE TABLE. The function record_nothing_found is the only way in
-- (db/apply/40_functions.sql), and a trigger refuses each change of a row.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

CREATE TABLE search_record (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id   uuid NOT NULL,
  item        text NOT NULL
              CONSTRAINT search_record_item CHECK (item IN ('operator', 'parent', 'downstream')),
  documents   text[] NOT NULL
              CONSTRAINT search_record_documents CHECK (cardinality(documents) > 0),
  note        text CONSTRAINT search_record_note
              CHECK (note IS NULL OR char_length(note) <= 2000),
  author      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

RESET ROLE;
