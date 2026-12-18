-- =============================================================================================
-- 0113 — the NATO pair of each fact is stored                                         ORDERED
--
-- A RELEASE IS AN EXPORT OF STORED VALUES (#1609). Before this file, the release calculated the
-- NATO pair of each claim again: the digit (fact_digit) and the best letter of the support
-- (fact_support). On the record this one statement ran for more than 25 minutes.
--
-- The table holds the pair of each fact that has a full pair. The function below writes the pair
-- of the facts that it gets again, from the same two functions. The triggers of the re-runnable
-- files call it after each statement that changes an input of the pair, so the stored pair never
-- goes stale. A change of fact_digit or fact_support is a change of the rule: it needs a new
-- migration that calls refresh_fact_mark for each claim key (ADR 0003).
--
-- The file writes the pair of each claim key of the record one time. On the record this takes
-- about as long as one release before this file. The new indexes lock the writes of the acts and
-- the citations until the file ends, and the triggers come only with the re-runnable files. So
-- stop the worker and each writer before this file, and start them after `pnpm db:apply`.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

CREATE TABLE fact_mark (
  claim_key  text PRIMARY KEY,
  letter     char(1) NOT NULL CONSTRAINT fact_mark_letter CHECK (letter IN ('A','B','C','D','E','F')),
  digit      smallint NOT NULL CONSTRAINT fact_mark_digit CHECK (digit BETWEEN 1 AND 6)
);

-- The triggers find the facts of a changed input with these indexes: the acts of an author name,
-- the acts that change the attributes of one element, and the citations of a document.
CREATE INDEX proposals_originator_key_idx ON proposals (name_key(originator))
  WHERE originator IS NOT NULL;
CREATE INDEX proposals_attrs_target_idx ON proposals (target_id) WHERE op = 'update_attrs';
CREATE INDEX citation_doc_idx ON citation (doc_id);

-- THE PAIR OF EACH FACT IN p_keys, WRITTEN AGAIN. A fact with no digit, or with no known author in
-- its support, has no row. The function changes only a row whose pair changes: a row that it locks
-- for no change makes two writers of near facts wait for each other, and then they can deadlock.
-- plpgsql reads fact_digit and fact_support only when it runs, because the re-runnable files
-- create them after the ordered files. No role holds this step.
--
-- ONE WRITER AT A TIME FOR EACH FACT. A transaction does not see the uncommitted acts of another
-- one. Without a lock, two writers that each add a citation to one fact each store the digit of
-- their own citation, and the digit of the two together is never stored. So the function locks
-- each fact until its transaction ends, and only then reads the inputs, in a new statement that
-- sees each committed act (READ COMMITTED). The keys are locked in order, so two writers of one
-- set wait in turn and do not deadlock. A large set takes one lock for all facts, because the table of locks is
-- small; each small set holds that lock shared.
CREATE FUNCTION refresh_fact_mark(p_keys text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_keys text[] := ARRAY(SELECT DISTINCT u FROM unnest(p_keys) AS u WHERE u IS NOT NULL ORDER BY u);
  v_key  text;
BEGIN
  IF cardinality(v_keys) > 200 THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('fact_mark', 0));
  ELSE
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('fact_mark', 0));
    FOREACH v_key IN ARRAY v_keys LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('fact_mark:' || v_key, 0));
    END LOOP;
  END IF;
  CREATE TEMP TABLE IF NOT EXISTS fact_mark_new
    (claim_key text PRIMARY KEY, letter char(1), digit smallint) ON COMMIT DROP;
  TRUNCATE fact_mark_new;
  -- OFFSET 0 holds the planner from a call of fact_digit for each column that reads it.
  INSERT INTO fact_mark_new (claim_key, letter, digit)
  SELECT j.claim_key, j.letter, j.digit
    FROM (SELECT k.claim_key, public.fact_digit(k.claim_key) AS digit,
                 (SELECT min(s.letter) FROM public.fact_support(k.claim_key) s
                   WHERE s.author IS NOT NULL) AS letter
            FROM unnest(v_keys) AS k(claim_key)
           OFFSET 0) j;
  DELETE FROM public.fact_mark m
   USING fact_mark_new n
   WHERE n.claim_key = m.claim_key AND (n.digit IS NULL OR n.letter IS NULL);
  UPDATE public.fact_mark m SET letter = n.letter, digit = n.digit
    FROM fact_mark_new n
   WHERE n.claim_key = m.claim_key AND n.digit IS NOT NULL AND n.letter IS NOT NULL
     AND (m.letter, m.digit) IS DISTINCT FROM (n.letter, n.digit);
  INSERT INTO public.fact_mark (claim_key, letter, digit)
  SELECT n.claim_key, n.letter, n.digit FROM fact_mark_new n
   WHERE n.digit IS NOT NULL AND n.letter IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.fact_mark m WHERE m.claim_key = n.claim_key)
   ORDER BY n.claim_key
  ON CONFLICT (claim_key) DO UPDATE SET letter = EXCLUDED.letter, digit = EXCLUDED.digit;
END $$;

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
