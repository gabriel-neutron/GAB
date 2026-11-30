-- =============================================================================================
-- 0105 — the passages of a document have a vector                                        ORDERED
--
-- A RESEARCH AGENT MUST FIND A DOCUMENT THAT NO NODE CITES. Each row is one window of a page of
-- the newest text set, as the vector that a local embedding model gives for it. The window starts
-- at the code point `start` of the page. The row holds no text: a read takes it from document_text.
--
-- THE ROWS ARE DERIVED. A run of the index command builds them again. One door writes them and
-- replaces all the rows of one document. No release and no audit view shows them.
--
-- STORAGE PLAIN keeps the vector in the row, so a parallel scan reads it. There is no vector
-- index: an exact scan is correct with each filter. Add an index when a measured read is slow.
-- =============================================================================================

CREATE EXTENSION IF NOT EXISTS vector;

SET LOCAL ROLE gabriel_owner;

CREATE TABLE document_vector (
  document_id  doc_id NOT NULL,
  extractor    text NOT NULL,
  page         int NOT NULL,
  start        int NOT NULL CHECK (start >= 0),
  embedding    halfvec(1024) NOT NULL,
  PRIMARY KEY (document_id, extractor, page, start),
  CONSTRAINT document_vector_text_fkey FOREIGN KEY (document_id, extractor, page)
    REFERENCES document_text (document_id, extractor, page)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

ALTER TABLE document_vector ALTER COLUMN embedding SET STORAGE PLAIN;

RESET ROLE;
