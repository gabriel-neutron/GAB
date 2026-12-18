-- =============================================================================================
-- 0113 — the NATO pair of each fact is stored                                         ORDERED
--
-- A RELEASE IS AN EXPORT OF STORED VALUES (#1609). Before this file, the release calculated the
-- NATO pair of each claim again: the digit (fact_digit) and the best letter of the support
-- (fact_support). On the record this one statement ran for more than 25 minutes.
--
-- The table fact_mark holds the pair of each fact that has a full pair. After each statement that
-- changes an input of the pair, a trigger of the re-runnable files adds the touched facts to the
-- queue fact_mark_stale, and takes no lock. The worker empties the queue each minute, and the
-- release empties it before it reads (refresh_stale_fact_marks). The refresher runs in its own
-- transaction after the writers commit, so it reads only committed acts, and a fact that changes
-- while it runs stays in the queue for the next turn. A change of fact_digit or fact_support is a
-- change of the rule: it needs a new migration that writes each pair again (ADR 0003).
--
-- The file writes the pair of each claim key of the record one time. On the record this takes
-- about as long as one release before this file. The new indexes lock the writes of the acts and
-- the citations until the file ends. So stop the worker and each writer before this file, and
-- start them after `pnpm db:apply`.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

CREATE TABLE fact_mark (
  claim_key  text PRIMARY KEY,
  letter     char(1) NOT NULL CONSTRAINT fact_mark_letter CHECK (letter IN ('A','B','C','D','E','F')),
  digit      smallint NOT NULL CONSTRAINT fact_mark_digit CHECK (digit BETWEEN 1 AND 6)
);

-- A fact can be in the queue more than once: a writer only appends, so two writers never wait
-- for each other here.
CREATE TABLE fact_mark_stale (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  claim_key  text NOT NULL
);
-- The read of a pair looks for its facts in the queue.
CREATE INDEX fact_mark_stale_key_idx ON fact_mark_stale (claim_key);

-- The triggers find the facts of a changed input with these indexes: the acts of an author name,
-- the acts that change the attributes of one element, and the citations of a document.
CREATE INDEX proposals_originator_key_idx ON proposals (name_key(originator))
  WHERE originator IS NOT NULL;
CREATE INDEX proposals_attrs_target_idx ON proposals (target_id) WHERE op = 'update_attrs';
CREATE INDEX citation_doc_idx ON citation (doc_id);

-- THE PAIR OF EACH FACT IN p_keys, WRITTEN AGAIN. A fact with no digit, or with no known author in
-- its support, has no row. Only a row whose pair changes is written. plpgsql reads fact_digit and
-- fact_support only when it runs, because the re-runnable files create them after the ordered
-- files. No role holds this step.
CREATE FUNCTION refresh_fact_mark(p_keys text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- MATERIALIZED: each fact is judged once, and each part of the statement reads that one answer.
  WITH judged AS MATERIALIZED (
    SELECT k.claim_key, public.fact_digit(k.claim_key) AS digit,
           (SELECT min(s.letter) FROM public.fact_support(k.claim_key) s
             WHERE s.author IS NOT NULL) AS letter
      FROM (SELECT DISTINCT u AS claim_key FROM unnest(p_keys) AS u WHERE u IS NOT NULL) k
  ), gone AS (
    DELETE FROM public.fact_mark m USING judged j
     WHERE j.claim_key = m.claim_key AND (j.digit IS NULL OR j.letter IS NULL)
  ), moved AS (
    UPDATE public.fact_mark m SET letter = j.letter, digit = j.digit
      FROM judged j
     WHERE j.claim_key = m.claim_key AND j.digit IS NOT NULL AND j.letter IS NOT NULL
       AND (m.letter, m.digit) IS DISTINCT FROM (j.letter, j.digit)
  )
  INSERT INTO public.fact_mark (claim_key, letter, digit)
  SELECT j.claim_key, j.letter, j.digit FROM judged j
   WHERE j.digit IS NOT NULL AND j.letter IS NOT NULL
  ON CONFLICT (claim_key) DO NOTHING;
END $$;

-- THE QUEUE, EMPTIED: the pair of at most p_limit queued facts is written again, and the function
-- gives the number of queue rows that it took. One refresher runs at a time: a slow refresher must
-- not write an older pair over the pair of a newer one. Call it alone in its transaction, under
-- READ COMMITTED, so its lock is the first lock of the transaction and its read sees each
-- committed act. A queue row that a writer has not committed yet stays for the next call.
CREATE FUNCTION refresh_stale_fact_marks(p_limit int DEFAULT 5000) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_ids  bigint[];
  v_keys text[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('fact_mark_stale', 0));
  SELECT array_agg(q.id), array_agg(q.claim_key) INTO v_ids, v_keys
    FROM (SELECT s.id, s.claim_key FROM public.fact_mark_stale s ORDER BY s.id LIMIT p_limit) q;
  IF v_ids IS NULL THEN
    RETURN 0;
  END IF;
  PERFORM public.refresh_fact_mark(v_keys);
  DELETE FROM public.fact_mark_stale s WHERE s.id = ANY (v_ids);
  RETURN cardinality(v_ids);
END $$;

REVOKE ALL ON FUNCTION refresh_stale_fact_marks(int) FROM PUBLIC;
REVOKE ALL ON FUNCTION refresh_fact_mark(text[]) FROM PUBLIC;

-- An empty database has no fact_digit yet, and no fact.
SET LOCAL statement_timeout = 0;
DO $$
BEGIN
  IF to_regprocedure('public.fact_digit(text)') IS NOT NULL THEN
    PERFORM public.refresh_fact_mark(ARRAY(
      SELECT DISTINCT p.claim_key FROM public.proposals p
       WHERE p.claim_key IS NOT NULL AND p.originator IS NOT NULL AND p.status <> 'rejected'));
  END IF;
END $$;

RESET ROLE;
