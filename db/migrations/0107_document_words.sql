-- =============================================================================================
-- 0107 — the passages of a document have their words                                     ORDERED
--
-- THE SEARCH BY MEANING MISSES A NAME. A rare name, an identifier and an exact number are words,
-- and a vector blurs them. Each row is the full-text form of one window that document_vector
-- holds: the same page, the same start, the same text. A search by words and a search by meaning
-- then rank the same passages and fuse in one list.
--
-- THE ROWS ARE DERIVED, as the vectors are. One door rebuilds the rows of one document from the
-- text and from the windows of document_vector. No release and no audit view shows them.
--
-- The text configuration is `russian`: it stems a Cyrillic word with the Russian rules and a Latin
-- word with the English rules, which fits the languages of the record. Ukrainian has no rules of
-- its own and gets the Russian ones. The query uses the same configuration.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

CREATE TABLE document_words (
  document_id  doc_id NOT NULL,
  extractor    text NOT NULL,
  page         int NOT NULL,
  start        int NOT NULL CHECK (start >= 0),
  words        tsvector NOT NULL,
  PRIMARY KEY (document_id, extractor, page, start),
  CONSTRAINT document_words_text_fkey FOREIGN KEY (document_id, extractor, page)
    REFERENCES document_text (document_id, extractor, page)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

-- The table is empty here, so the index costs nothing now: the door fills it row by row.
CREATE INDEX document_words_words_idx ON document_words USING gin (words) WITH (fastupdate = off);

RESET ROLE;
