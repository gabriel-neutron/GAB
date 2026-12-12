-- =============================================================================================
-- 0110 — a search record can state a search of a register                                ORDERED
--
-- AN OWNERSHIP CHAIN CAN END AT A REGISTER (#1570, ADR 0040). A register was searched, and it does
-- not publish the owner (`not_published`), or it holds no record of the company (`no_record`).
-- The row then names the register, the day of the search and the query: the name or the number
-- that was searched. With no query, a register with no record is the same as a wrong search.
--
-- THE FOUR COLUMNS ARE SET TOGETHER, AND ONLY FOR THE PARENT OF A PARTY. A row with none of them
-- is a search of the held documents, as before: it never states how a chain ends.
--
-- THE LIST OF THE REGISTERS IS IN THE DOOR (db/apply/40_functions.sql), so a new register needs no
-- migration. The table checks only the form of the key.
--
-- No row of the record changes: each old row has the four columns empty.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

ALTER TABLE search_record
  ADD COLUMN register_case text,
  ADD COLUMN register      text,
  ADD COLUMN searched_on   date,
  ADD COLUMN query         text;

ALTER TABLE search_record ADD CONSTRAINT search_record_register_case
  CHECK (register_case IS NULL OR register_case IN ('not_published', 'no_record'));
ALTER TABLE search_record ADD CONSTRAINT search_record_register_key
  CHECK (register IS NULL OR register ~ '^[a-z][a-z0-9_]*$');
ALTER TABLE search_record ADD CONSTRAINT search_record_query
  CHECK (query IS NULL OR (btrim(query) <> '' AND char_length(query) <= 500));
-- num_nonnulls never yields NULL, so no NULL passes this check by three-valued logic.
ALTER TABLE search_record ADD CONSTRAINT search_record_register_whole
  CHECK (num_nonnulls(register_case, register, searched_on, query) = 0
         OR (num_nonnulls(register_case, register, searched_on, query) = 4 AND item = 'parent'));

RESET ROLE;
