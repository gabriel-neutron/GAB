-- =============================================================================================
-- 40 — the guards and the doors                                                    RE-RUNNABLE
--
-- Every SECURITY DEFINER function carries SET search_path. Measured on #15: without it, a
-- caller created a temporary table named `entities`, granted it to the owner, and the function
-- wrote one row there and ZERO rows in public.entities. It returned normally.
-- =============================================================================================

SET ROLE gabriel_owner;

-- =========================================================================== THE VOCABULARY ==
-- Departure: M11 puts no vocabulary tier here. `attrs_valid` holds the shape of each key and
-- each attribute on the column, and nothing else is a rule on the free half of the model.

-- Departure: no table describes a key. The cost is that `coal_stock`, `coal_stock_t` and
-- `coal_stock_tonnes` can stand on one type, all valid.

-- External constraint: this file runs again at each apply, so the drop below removes the old
-- vocabulary functions from a database that still holds them.
DROP FUNCTION IF EXISTS attrs_gate() CASCADE;
DROP FUNCTION IF EXISTS proposals_vocabulary_gate() CASCADE;
DROP FUNCTION IF EXISTS attrs_declared(jsonb);


-- ============================================================================== THE WITNESS ==
-- current_user inside a SECURITY DEFINER function is the OWNER, never the caller. session_user
-- is the caller. It separates gabriel_agent from gabriel_app, and it CANNOT separate the
-- operator from the backend, because both hold the name gabriel_app.
-- What makes two machine acts the same act: the operation, the target, the payload, the
-- sources and the role that wrote it. The stamp below and the batch door read it, so both compute
-- one digest. Two roles are two witnesses, and the digest keeps them apart: a merge would lose the
-- second witness. The originator is not part of it, because a model words the same party in more
-- than one way, and each wording would make a second act of one claim.
--
-- A NEW ENTITY ALSO KEEPS ITS PASSAGES IN THE DIGEST. A label does not identify a unit: one page
-- can name two battalions "3rd Motorized Rifle Battalion", each under a different brigade. Two
-- creations with one type and one label, that cite different passages, are two acts. A retry
-- cites the same passages, so it still returns the act that waits. The passages are the cited
-- spans, which code calculated from the excerpts. A relation and new attributes have no
-- passages in the digest: their target and their payload identify the fact.
--
-- An act that waited before this digest keeps the digest it was written with, because a pending
-- act is frozen. A retry of such an act writes it once more.
DROP FUNCTION IF EXISTS act_digest_of(text,text,uuid,jsonb,text[]);
DROP FUNCTION IF EXISTS act_digest_of(text,text,uuid,jsonb,text[],text);
DROP FUNCTION IF EXISTS act_digest_of(text,text,uuid,jsonb,text[],text,text);
CREATE OR REPLACE FUNCTION act_digest_of(
  p_op text, p_target_kind text, p_target_id uuid, p_payload jsonb, p_src text[],
  p_author_role text, p_passages jsonb DEFAULT NULL)
RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  -- With no passages, the digest is the digest of an act that waits already.
  SELECT md5(CASE WHEN p_passages IS NULL
                  THEN jsonb_build_array(p_op, p_target_kind, p_target_id, p_payload, p_src,
                                         p_author_role)
                  ELSE jsonb_build_array(p_op, p_target_kind, p_target_id, p_payload, p_src,
                                         p_author_role, p_passages) END::text)
$$;

-- THE PASSAGES OF A NEW ENTITY, in one order. Each citation of the item gives its document, its
-- text, its page, and its span or its transcription. Another item gives no passages.
CREATE OR REPLACE FUNCTION act_passages_of(p_op text, p_citations jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN p_op = 'create_entity' THEN
    (SELECT coalesce(jsonb_agg(DISTINCT x.passage ORDER BY x.passage), '[]'::jsonb)
       FROM (SELECT jsonb_build_object(
                      'document', c->>'document', 'text_extractor', c->>'text_extractor',
                      'page', (c->>'page')::int, 'start', (c->>'start')::int,
                      'end', (c->>'end')::int, 'transcription', c->>'transcription') AS passage
               FROM jsonb_array_elements(
                      CASE WHEN jsonb_typeof(p_citations) = 'array' THEN p_citations
                           ELSE '[]'::jsonb END) AS c) AS x)
  END
$$;

-- THE FACT OF A PAYLOAD, WITHOUT ITS DOCUMENTS. A machine act writes its documents into
-- payload.sources and into the src of each attribute (packages/proposal/src/machine.ts). Two
-- payloads that differ only there state one fact.
CREATE OR REPLACE FUNCTION payload_without_documents(p_payload jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN jsonb_typeof(p_payload) <> 'object' THEN p_payload
    WHEN jsonb_typeof(p_payload->'attrs') = 'object' THEN
      (p_payload - 'sources') || jsonb_build_object('attrs',
        (SELECT coalesce(jsonb_object_agg(a.key, CASE WHEN jsonb_typeof(a.value) = 'object'
                                                      THEN a.value - 'src' ELSE a.value END),
                         '{}'::jsonb)
           FROM jsonb_each(p_payload->'attrs') AS a))
    ELSE p_payload - 'sources'
  END
$$;

-- THE ELEMENTS OF A HISTORY VALUE: a list, the text of a list that an old writer stored, or one
-- value. A JSON null is no element.
CREATE OR REPLACE FUNCTION history_list(p_v jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(jsonb_agg(x.e ORDER BY x.n) FILTER (WHERE x.e <> 'null'::jsonb), '[]'::jsonb)
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_v) = 'array' THEN p_v
           WHEN jsonb_typeof(p_v) = 'string' AND pg_input_is_valid(p_v #>> '{}', 'jsonb') THEN
             CASE WHEN jsonb_typeof((p_v #>> '{}')::jsonb) = 'array' THEN (p_v #>> '{}')::jsonb
                  ELSE jsonb_build_array(p_v) END
           ELSE jsonb_build_array(coalesce(p_v, 'null'::jsonb)) END) WITH ORDINALITY AS x(e, n)
$$;

-- A HISTORY KEY GROWS, AND NEVER LOSES A VALUE. An update of the MMSI list or the call signs of a
-- vessel adds its new values after the values of the record, unless its list holds each old value
-- in the order of the record: that list gives the full history, so its order stands, and it can
-- put an older value before the others. The last value is the current one. The src is the list
-- of the documents of all the values: each document of the old value, then the new ones. It does
-- not link one value to one document. When the act adds no value, the old value stays as it is,
-- so the promotion sees no change.
CREATE OR REPLACE FUNCTION history_value(p_old jsonb, p_new jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  WITH old_v AS (
    SELECT x.e, x.n FROM jsonb_array_elements(public.history_list(p_old->'v'))
      WITH ORDINALITY AS x(e, n)),
  new_v AS (
    SELECT min(y.n) AS n, y.e
      FROM jsonb_array_elements(public.history_list(p_new->'v')) WITH ORDINALITY AS y(e, n)
     GROUP BY y.e),
  added AS (SELECT n, e FROM new_v WHERE NOT EXISTS (SELECT 1 FROM old_v WHERE old_v.e = new_v.e))
  SELECT jsonb_build_object(
    'v', CASE WHEN NOT EXISTS (SELECT 1 FROM added) THEN p_old->'v'
              WHEN NOT EXISTS (SELECT 1 FROM old_v
                                WHERE NOT EXISTS (SELECT 1 FROM new_v WHERE new_v.e = old_v.e))
               AND NOT EXISTS (SELECT 1 FROM old_v a JOIN new_v na ON na.e = a.e,
                                             old_v b JOIN new_v nb ON nb.e = b.e
                                WHERE a.n < b.n AND na.n > nb.n)
                THEN (SELECT jsonb_agg(e ORDER BY n) FROM new_v)
              ELSE coalesce((SELECT jsonb_agg(e ORDER BY n) FROM old_v), '[]'::jsonb)
                   || (SELECT jsonb_agg(e ORDER BY n) FROM added) END,
    'src', coalesce(p_old->'src', '[]'::jsonb) || coalesce(
      (SELECT jsonb_agg(z.doc ORDER BY z.ord)
         FROM jsonb_array_elements(p_new->'src') WITH ORDINALITY AS z(doc, ord)
        WHERE NOT coalesce(p_old->'src', '[]'::jsonb) @> jsonb_build_array(z.doc)),
      '[]'::jsonb))
$$;

-- A LIST WITH ONE VALUE LESS: each copy of the value leaves, and the other values keep their
-- order. The src stays as it is. NULL when no value is left. A list that does not hold the value
-- is refused. No role holds this step: the promotion runs it.
CREATE OR REPLACE FUNCTION list_without(p_old jsonb, p_value jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_list jsonb := public.history_list(p_old->'v');
  v_kept jsonb;
BEGIN
  IF p_old IS NULL OR NOT v_list @> jsonb_build_array(p_value) THEN
    RAISE EXCEPTION 'the target holds no value % under this key', p_value
      USING CONSTRAINT = 'value_held', HINT = 'value';
  END IF;
  SELECT jsonb_agg(x.e ORDER BY x.n) INTO v_kept
    FROM jsonb_array_elements(v_list) WITH ORDINALITY AS x(e, n) WHERE x.e <> p_value;
  RETURN CASE WHEN v_kept IS NULL THEN NULL
              ELSE jsonb_build_object('v', v_kept, 'src', p_old->'src') END;
END $$;

-- MORE DOCUMENTS FOR A ROW OF THE RECORD. The row-level list takes them when p_row is true, and
-- the src of each named attribute takes them. A document that a list holds already is not added
-- again. No role holds this step: the promotion runs it.
CREATE OR REPLACE FUNCTION cite_on_row(p_kind text, p_id uuid, p_row boolean, p_keys text[],
                                       p_docs text[])
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF coalesce(cardinality(p_docs), 0) = 0 THEN
    RETURN;
  END IF;
  EXECUTE format(
    'UPDATE public.%I r
        SET sources = CASE WHEN $3 THEN r.sources || ARRAY(
                             SELECT DISTINCT d FROM unnest($2) AS d
                              WHERE NOT d = ANY (r.sources::text[]))::doc_id[]
                           ELSE r.sources END,
            attrs = r.attrs || coalesce((
              SELECT jsonb_object_agg(k, r.attrs->k || jsonb_build_object(''src'',
                       coalesce(r.attrs->k->''src'', ''[]''::jsonb) || coalesce((
                         SELECT jsonb_agg(DISTINCT d) FROM unnest($2) AS d
                          WHERE NOT coalesce(r.attrs->k->''src'', ''[]''::jsonb)
                                    @> jsonb_build_array(d)), ''[]''::jsonb)))
                FROM unnest($4) AS k
               WHERE jsonb_typeof(r.attrs->k) = ''object''), ''{}''::jsonb)
      WHERE r.id = $1',
    CASE p_kind WHEN 'entity' THEN 'entities' WHEN 'relation' THEN 'relations' END)
  USING p_id, p_docs, p_row, coalesce(p_keys, '{}');
END $$;

CREATE OR REPLACE FUNCTION stamp_author_role() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF session_user NOT IN ('gabriel_agent','gabriel_app','gabriel_research') THEN
    RAISE EXCEPTION 'role % may not write a proposal', session_user
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW.author_role := session_user;
  NEW.status      := 'pending';
  NEW.decided_at  := NULL;
  NEW.decided_by  := NULL;
  NEW.prior_value := NULL;
  NEW.created_at  := now();
  NEW.xact        := pg_current_xact_id();
  -- A machine act names the call that made it. This runs on the insert alone, so an agent row
  -- from before the call table existed is still decided: the freeze trigger never reads this.
  IF NEW.author_role = 'gabriel_agent' AND NEW.model_call_id IS NULL THEN
    RAISE EXCEPTION 'a proposal of gabriel_agent names the model call that made it'
      USING ERRCODE = 'check_violation';
  END IF;
  -- THE DIGEST OF A MACHINE ACT. A pending act with the same digest is the same act, and the
  -- unique index returns it to a retry. The operator gets none, so an act of the operator is
  -- never joined to an act of a machine. The passages of a new entity come from propose_batch,
  -- which sets them for each item before its insert. No role inserts a proposal by hand, so only
  -- a door sets them.
  NEW.act_digest := CASE WHEN NEW.author_role = 'gabriel_app' THEN NULL
    ELSE act_digest_of(NEW.op, NEW.target_kind, NEW.target_id, NEW.payload, NEW.src::text[],
                       NEW.author_role,
                       CASE WHEN NEW.op = 'create_entity'
                            THEN nullif(current_setting('gabriel.act_passages', true), '')::jsonb
                       END) END;
  RETURN NEW;
END $$;

-- THE SAME WITNESS ON THE QUEUE. A name a worker passed for claimed_by proved nothing about
-- who holds the row, so the taker is the connection role. The release writes no hour, and the
-- name goes with it: the two columns move as one pair.
CREATE OR REPLACE FUNCTION stamp_claimed_by() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.claimed_at IS NULL THEN
    NEW.claimed_by := NULL;
  ELSE
    NEW.claimed_by := session_user;
  END IF;
  RETURN NEW;
END $$;

-- INVARIANT 2 for proposals.src. An array cannot carry a foreign key, so a trigger carries it.
CREATE OR REPLACE FUNCTION proposals_src_exists_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE missing text;
BEGIN
  SELECT string_agg(d, ', ' ORDER BY d) INTO missing
    FROM unnest(NEW.src) AS d
   WHERE NOT EXISTS (SELECT 1 FROM public.documents x WHERE x.id = d);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'the proposal cites a document that does not exist: %', missing
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;

-- THE UNIT OF DECISION (P11). The operator decides one entity with the relations that depend on
-- it. A relation from an entity of the record to a pending entity outside its group, or the
-- reverse, joins the unit of that pending entity: a later session can link an entity that waits.
-- Any other relation whose end is a pending act outside its group, or a relation, is a
-- unit of its own, so that no entity waits for another group or for a relation. If not, a
-- relation belongs to its source end when that end is a pending entity of the same group, then to
-- its target end. Every other act is its own unit. An entity act has the identifier of the entity
-- it creates, so the unit of an entity is that identifier. A change of the place of a pending
-- entity joins the unit of that entity in the same way, from any group: the promotion writes it
-- after the entity. The unit is frozen with the act.
CREATE OR REPLACE FUNCTION stamp_unit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_src  uuid;
  v_dst  uuid;
  v_wait uuid;
BEGIN
  NEW.unit_id := NEW.id;
  IF NEW.op = 'update_entity' AND NEW.payload ? 'geom' THEN
    -- The lock waits for a decision on the entity that runs now, so the place never joins a unit
    -- that the operator rejects at the same time.
    PERFORM 1 FROM public.proposals o
      WHERE o.id = NEW.target_id AND o.status = 'pending' AND o.op = 'create_entity'
      FOR SHARE;
    IF FOUND THEN
      NEW.unit_id := NEW.target_id;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.op <> 'create_relation' THEN
    RETURN NEW;
  END IF;
  -- The door checks the shape of the payload after this stamp, so an end that is no identifier
  -- names no act here, and the door words its own refusal.
  v_src := CASE WHEN pg_input_is_valid(NEW.payload->>'src_id', 'uuid')
                THEN (NEW.payload->>'src_id')::uuid END;
  v_dst := CASE WHEN pg_input_is_valid(NEW.payload->>'dst_id', 'uuid')
                THEN (NEW.payload->>'dst_id')::uuid END;
  -- One end is a pending entity of another group, and the other end is an entity of the record.
  SELECT o.id INTO v_wait FROM public.proposals o
   WHERE o.id IN (v_src, v_dst) AND o.status = 'pending' AND o.op = 'create_entity'
     AND NOT coalesce(o.batch_id = NEW.batch_id, false)
     AND EXISTS (SELECT 1 FROM public.entities e
                  WHERE e.id = CASE WHEN o.id = v_src THEN v_dst ELSE v_src END);
  IF FOUND THEN
    NEW.unit_id := v_wait;
    RETURN NEW;
  END IF;
  IF NEW.batch_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals o
              WHERE o.id IN (v_src, v_dst) AND o.status = 'pending'
                AND NOT (o.op = 'create_entity'
                         AND o.batch_id IS NOT DISTINCT FROM NEW.batch_id))
     OR EXISTS (SELECT 1 FROM public.relations r WHERE r.id IN (v_src, v_dst)) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals o
              WHERE o.id = v_src AND o.status = 'pending' AND o.op = 'create_entity'
                AND o.batch_id = NEW.batch_id) THEN
    NEW.unit_id := v_src;
  ELSIF EXISTS (SELECT 1 FROM public.proposals o
                 WHERE o.id = v_dst AND o.status = 'pending' AND o.op = 'create_entity'
                   AND o.batch_id = NEW.batch_id) THEN
    NEW.unit_id := v_dst;
  END IF;
  RETURN NEW;
END $$;

-- THE CLAIM OF THE ACT, with no identity that a run mints: it finds a claim that the operator
-- rejected before. An end that waits gives the key of its act, so the stamp reads it at the
-- insert, and the key is frozen with the act.
CREATE OR REPLACE FUNCTION stamp_claim_key() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  NEW.claim_key := claim_key_of(NEW.op, NEW.target_kind, NEW.target_id, NEW.payload);
  RETURN NEW;
END $$;

-- THE LOG IS FROZEN AT THE INSERT, AND NOT AT THE DECISION. A pending act is already public
-- under PU1, so an agent that runs again must not rewrite what it said. Measured on #16: a
-- table owner ignores a column grant, and only a trigger held.
CREATE OR REPLACE FUNCTION proposals_append_only_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a proposal is never deleted. It is the record of what was set aside';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'proposal % is already %, and a decided act is frozen', OLD.id, OLD.status;
  END IF;
  -- A PENDING ACT SENT AGAIN IS CHECKED AGAIN (propose_batch): only its dispute and the reason of
  -- the dispute change, and it stays pending. The dispute is the verdict of code and of a checker
  -- on the act, and not what the author said, so a fix of a rule reaches the acts that wait.
  -- The generated proposer is not computed yet in a BEFORE trigger, so the test leaves it out.
  IF NEW.status = 'pending'
     AND (NEW.dissent, NEW.dissent_reason) IS DISTINCT FROM (OLD.dissent, OLD.dissent_reason)
     AND to_jsonb(NEW) - '{dissent,dissent_reason,proposer}'::text[]
         = to_jsonb(OLD) - '{dissent,dissent_reason,proposer}'::text[] THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'pending' THEN
    RAISE EXCEPTION 'a proposal leaves pending and never returns to it';
  END IF;
  -- A rejection keeps why. The door words the refusal; this is the guard of every other path.
  IF NEW.status = 'rejected' AND NEW.reject_reason IS NULL THEN
    RAISE EXCEPTION 'a rejection names one reason' USING CONSTRAINT = 'rejection_reason';
  END IF;
  IF NEW.status <> 'rejected' AND (NEW.reject_reason, NEW.reject_note) IS DISTINCT FROM
     (OLD.reject_reason, OLD.reject_note) THEN
    RAISE EXCEPTION 'only a rejection writes a reason and a note';
  END IF;
  -- A decision that names no rule is a decision of the operator.
  IF NEW.decision_origin IS NULL THEN
    NEW.decision_origin := 'validated manually by the operator';
  END IF;
  -- Everything except the decision and its snapshot is frozen.
  IF (NEW.id, NEW.op, NEW.target_kind, NEW.target_id, NEW.payload, NEW.src, NEW.names,
      NEW.dissent, NEW.dissent_reason, NEW.author_role, NEW.xact, NEW.created_at,
      NEW.model_call_id, NEW.act_digest, NEW.originator, NEW.batch_id, NEW.unit_id,
      NEW.claim_key, NEW.found_by)
     IS DISTINCT FROM
     (OLD.id, OLD.op, OLD.target_kind, OLD.target_id, OLD.payload, OLD.src, OLD.names,
      OLD.dissent, OLD.dissent_reason, OLD.author_role, OLD.xact, OLD.created_at,
      OLD.model_call_id, OLD.act_digest, OLD.originator, OLD.batch_id, OLD.unit_id,
      OLD.claim_key, OLD.found_by) THEN
    RAISE EXCEPTION 'a proposal is frozen at the insert';
  END IF;
  RETURN NEW;
END $$;

-- A CALL IS A FACT AND NOT A STATE: it is written once and never changes. The owner and the
-- superuser ignore a grant, so a trigger holds it.
CREATE OR REPLACE FUNCTION model_call_append_only_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a model call is never deleted. It is the record of what the model was asked';
  END IF;
  RAISE EXCEPTION 'a model call is never updated. It is the record of what the model was asked';
END $$;

-- A CITATION IS A FACT AND NOT A STATE: where a page states a claim is written once, with the
-- claim. A citation that changed after the decision would change the proof in silence. The owner
-- and the superuser ignore a grant, so a trigger holds it. The reading table went in 0041, and
-- the drop below removes its function, and the trigger that used it, from an older database.
DROP FUNCTION IF EXISTS claim_reading_append_only_fn() CASCADE;
CREATE OR REPLACE FUNCTION citation_append_only_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'a citation is never %. It is the record of where a page states a claim',
    CASE TG_OP WHEN 'DELETE' THEN 'deleted' ELSE 'updated' END;
END $$;

-- M4. src_id and dst_id carry no foreign key, because the target is polymorphic. FOR KEY SHARE
-- is the point: without the lock, one session adds a relation while another deletes the
-- endpoint, and both commit.
CREATE OR REPLACE FUNCTION check_relation_endpoints() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ok boolean;
BEGIN
  IF NEW.src_kind = 'entity'
    THEN PERFORM 1 FROM public.entities  WHERE id = NEW.src_id FOR KEY SHARE;
    ELSE PERFORM 1 FROM public.relations WHERE id = NEW.src_id FOR KEY SHARE;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the source % does not exist', NEW.src_id
      USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'relation_ends_exist',
            HINT = 'srcId';
  END IF;

  IF NEW.dst_kind = 'entity'
    THEN PERFORM 1 FROM public.entities  WHERE id = NEW.dst_id FOR KEY SHARE;
    ELSE PERFORM 1 FROM public.relations WHERE id = NEW.dst_id FOR KEY SHARE;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the target % does not exist', NEW.dst_id
      USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'relation_ends_exist',
            HINT = 'dstId';
  END IF;

  RETURN NEW;
END $$;


-- The record holds the code of a known registration jurisdiction (migration 0079). The act keeps
-- the value that its writer gave, and the cited passage keeps the text of the source.
CREATE OR REPLACE FUNCTION code_entity_jurisdiction() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  NEW.attrs := public.coded_jurisdiction(NEW.attrs);
  RETURN NEW;
END $$;


-- M6. An interval belongs to a type that takes one, and the type row says so. FOR SHARE is the
-- point: the foreign key takes FOR KEY SHARE alone, which does not block an update of
-- takes_interval, so without it a dated insert and a flip of the flag to false both commit.
-- The refusal keeps the name of the check it replaced.
CREATE OR REPLACE FUNCTION check_relation_interval() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE dated boolean;
BEGIN
  IF NEW.valid_from IS NULL AND NEW.valid_to IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT t.takes_interval INTO dated FROM public.relation_type t
   WHERE t.key = NEW.type FOR SHARE;
  IF NOT coalesce(dated, false) THEN
    RAISE EXCEPTION 'a relation of type % takes no interval, so it has no first and no last day',
      NEW.type
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rel_dates_scope', HINT = 'validFrom';
  END IF;
  RETURN NEW;
END $$;

-- A RELATION OF A DATED TYPE HAS AN END DATE, AND ITS PAIR OF ENDS HOLDS ONE OPEN RELATION OF THAT
-- TYPE. Open means no `valid_to`. Without the rule, a second `owns` between the same two ends is a
-- second claim that nothing closes, and a reader cannot say which one stands. A type that takes no
-- interval has no end date, so it may repeat. The advisory lock makes two concurrent inserts wait
-- for each other: the second sees the first once it commits, and is refused.
CREATE OR REPLACE FUNCTION check_relation_one_open() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE dated boolean;
BEGIN
  IF NEW.valid_to IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT t.takes_interval INTO dated FROM public.relation_type t WHERE t.key = NEW.type;
  IF NOT coalesce(dated, false) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    NEW.type || '|' || NEW.src_kind || '|' || NEW.src_id::text
             || '|' || NEW.dst_kind || '|' || NEW.dst_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.relations r
              WHERE r.type = NEW.type
                AND r.src_kind = NEW.src_kind AND r.src_id = NEW.src_id
                AND r.dst_kind = NEW.dst_kind AND r.dst_id = NEW.dst_id
                AND r.valid_to IS NULL
                AND r.id <> NEW.id) THEN
    RAISE EXCEPTION 'a relation of type % between these ends is already open: give it an end date first', NEW.type
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'relations_one_open_per_type',
            HINT = 'validTo';
  END IF;
  RETURN NEW;
END $$;

-- AN END DATE GOES ONLY ON AN OPEN RELATION OF A DATED TYPE, ON OR AFTER ITS START. The batch door
-- reads it so that an act that can never apply does not wait in the queue, and the promotion
-- reads it again, because another act can close the relation in between. The promotion locks the
-- row first, so two acts that close one relation wait for each other; the door takes no lock.
CREATE OR REPLACE FUNCTION check_relation_close(p_target uuid, p_day date)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_rel   public.relations%ROWTYPE;
  v_dated boolean;
BEGIN
  SELECT * INTO v_rel FROM public.relations WHERE id = p_target;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the relation % does not exist, so it gets no end date', p_target
      USING CONSTRAINT = 'target_exists', HINT = 'targetId';
  END IF;
  SELECT t.takes_interval INTO v_dated FROM public.relation_type t WHERE t.key = v_rel.type;
  IF NOT coalesce(v_dated, false) THEN
    RAISE EXCEPTION 'a relation of type % takes no interval, so it has no end date', v_rel.type
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rel_dates_scope', HINT = 'validTo';
  END IF;
  IF v_rel.valid_to IS NOT NULL THEN
    RAISE EXCEPTION 'the relation ended on % already, and an end date is never changed',
      v_rel.valid_to
      USING ERRCODE = 'check_violation', CONSTRAINT = 'relation_open', HINT = 'validTo';
  END IF;
  IF p_day < v_rel.valid_from THEN
    RAISE EXCEPTION 'the relation starts on %, and it cannot end before that day on %',
      v_rel.valid_from, p_day
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rel_dates_order', HINT = 'validTo';
  END IF;
END $$;

-- A START DATE GOES ONLY ON A RELATION OF A DATED TYPE THAT HAS NO START, ON OR BEFORE ITS END. The
-- batch door reads it so that an act that can never apply does not wait in the queue, and the
-- promotion reads it again under the row lock, because another act can date the relation in
-- between.
CREATE OR REPLACE FUNCTION check_relation_start(p_target uuid, p_day date)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_rel   public.relations%ROWTYPE;
  v_dated boolean;
BEGIN
  SELECT * INTO v_rel FROM public.relations WHERE id = p_target;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the relation % does not exist, so it gets no start date', p_target
      USING CONSTRAINT = 'target_exists', HINT = 'targetId';
  END IF;
  SELECT t.takes_interval INTO v_dated FROM public.relation_type t WHERE t.key = v_rel.type;
  IF NOT coalesce(v_dated, false) THEN
    RAISE EXCEPTION 'a relation of type % takes no interval, so it has no start date', v_rel.type
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rel_dates_scope', HINT = 'validFrom';
  END IF;
  IF v_rel.valid_from IS NOT NULL THEN
    RAISE EXCEPTION 'the relation started on % already, and a start date is never changed',
      v_rel.valid_from
      USING ERRCODE = 'check_violation', CONSTRAINT = 'relation_has_start', HINT = 'validFrom';
  END IF;
  IF p_day > v_rel.valid_to THEN
    RAISE EXCEPTION 'the relation ends on %, and it cannot start after that day on %',
      v_rel.valid_to, p_day
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rel_dates_order', HINT = 'validFrom';
  END IF;
END $$;

-- A SOURCE GOES ONLY ON A RELATION OF THE RECORD, AND ONLY WITH A DOCUMENT THAT THE RELATION DOES
-- NOT CITE YET. An act that adds nothing would wait for ever, because the promotion refuses it. The
-- batch door reads it, and the promotion reads it again under the row lock.
CREATE OR REPLACE FUNCTION check_relation_add_source(p_target uuid, p_docs text[])
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_rel public.relations%ROWTYPE;
BEGIN
  SELECT * INTO v_rel FROM public.relations WHERE id = p_target;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the relation % does not exist, so it gets no source', p_target
      USING CONSTRAINT = 'target_exists', HINT = 'targetId';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM unnest(p_docs) AS d WHERE NOT d = ANY (v_rel.sources::text[])) THEN
    RAISE EXCEPTION 'the relation cites each of these documents already, so the act adds no source'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'relation_has_sources', HINT = 'targetId';
  END IF;
END $$;

-- A SOURCE ACT CAN ALSO ADD A PAGE: A DOCUMENT THAT THE RELATION CITES ALREADY, WITH A PASSAGE THAT NO
-- ACCEPTED ACT OF THE RELATION HOLDS YET. The relation and its sources stay as they are, and the
-- citation row is the whole change. p_cites holds the passages of the act (document, text_extractor,
-- page, start, end). p_self is the act itself, once it is written, so that it never counts as held.
CREATE OR REPLACE FUNCTION relation_adds_citation(p_target uuid, p_cites jsonb, p_self uuid)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.relations r, jsonb_array_elements(p_cites) AS c
                  WHERE r.id = p_target AND c->>'document' = ANY (r.sources::text[]))
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_cites) AS c
        WHERE EXISTS (
          SELECT 1 FROM public.citation h JOIN public.proposals q ON q.id = h.claim_id
           WHERE q.status = 'accepted' AND q.target_id = p_target AND q.id IS DISTINCT FROM p_self
             AND h.doc_id = c->>'document' AND h.text_extractor = c->>'text_extractor'
             AND h.page = (c->>'page')::int AND h.start IS NOT DISTINCT FROM (c->>'start')::int
             AND h."end" IS NOT DISTINCT FROM (c->>'end')::int));
$$;

-- A TYPE CHANGE GOES ONLY ON A designated_by RELATION, AND ONLY WHEN NO OPEN restricted_by RELATION
-- LINKS THE SAME TWO ENDS. The batch door reads it so that an act that can never apply does not
-- wait in the queue, and the promotion reads it again under the row lock, because another act can
-- change the row in between.
CREATE OR REPLACE FUNCTION check_relation_retype(p_target uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_rel public.relations%ROWTYPE;
BEGIN
  SELECT * INTO v_rel FROM public.relations WHERE id = p_target;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the relation % does not exist, so it gets no new type', p_target
      USING CONSTRAINT = 'target_exists', HINT = 'targetId';
  END IF;
  IF v_rel.type <> 'designated_by' THEN
    RAISE EXCEPTION 'the relation has the type %, and only designated_by changes to restricted_by',
      v_rel.type
      USING ERRCODE = 'check_violation', CONSTRAINT = 'relation_retype_from', HINT = 'type';
  END IF;
  IF EXISTS (SELECT 1 FROM public.relations r
              WHERE r.type = 'restricted_by' AND r.valid_to IS NULL
                AND r.src_kind = v_rel.src_kind AND r.src_id = v_rel.src_id
                AND r.dst_kind = v_rel.dst_kind AND r.dst_id = v_rel.dst_id) THEN
    RAISE EXCEPTION 'a restricted_by relation between these ends is open already'
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'relation_retype_collision',
            HINT = 'type';
  END IF;
END $$;

-- The other side of the same rule: a type stops taking an interval only when no dated relation
-- of it stands. The update holds the row lock, so a dated insert that waits on FOR SHARE above
-- commits first and is seen here, or starts after and is refused there.
CREATE OR REPLACE FUNCTION check_relation_type_interval() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.takes_interval AND NOT NEW.takes_interval AND EXISTS (
       SELECT 1 FROM public.relations r
        WHERE r.type = NEW.key AND (r.valid_from IS NOT NULL OR r.valid_to IS NOT NULL)) THEN
    RAISE EXCEPTION 'relation type % still holds a relation with an interval', NEW.key
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rel_dates_scope',
            TABLE = 'relation_type', SCHEMA = 'public';
  END IF;
  RETURN NEW;
END $$;


-- ================================================================================ THE DOORS ==
-- Fifteen functions, and no role holds INSERT, UPDATE or DELETE on any table.

-- P6, one ingestion door. The object goes to the store first, the row records it, and the job
-- row is written IN THE SAME TRANSACTION: a document row with no job row is invisible to the
-- agents and to the interface, and a job row with no document row names nothing.
--
-- THE PROVIDER IS THE LAST PARAMETER AND IT IS OPTIONAL, so every caller that passes the first
-- nine by position stays correct. A document with no provider is internal tier. The foreign key
-- is the one rule for an unknown provider: the door does no lookup of its own, and the refusal
-- names the value in its detail.
--
-- THE COST IS AFTER THE PROVIDER, AND IT IS OPTIONAL TOO, for the same reason. It is the price
-- of a bought filing in euros. put_fetched_document passes ten arguments by position, so it
-- stores no cost, and a fetch costs nothing that the record must keep.
--
-- THE TYPE IS AFTER THE COST, AND IT IS OPTIONAL TOO. A caller that gives none stores `other`.
--
-- The earlier signatures are dropped here: a re-runnable file that only replaces would leave them
-- side by side, and a call with fewer arguments would then be ambiguous.
DROP FUNCTION IF EXISTS put_document(text,text,text,text,text,text,text,text,date);
DROP FUNCTION IF EXISTS put_document(text,text,text,text,text,text,text,text,date,text);
DROP FUNCTION IF EXISTS put_document(text,text,text,text,text,text,text,text,date,text,numeric);
CREATE OR REPLACE FUNCTION put_document(
  p_id           text,
  p_kind         text,
  p_title        text,
  p_s3_key       text DEFAULT NULL,
  p_uri          text DEFAULT NULL,
  p_archive_uri  text DEFAULT NULL,
  p_sha256       text DEFAULT NULL,
  p_mime         text DEFAULT NULL,
  p_retrieved_at date DEFAULT NULL,
  p_provider_id  text DEFAULT NULL,
  p_cost_eur     numeric DEFAULT NULL,
  p_doc_type     text DEFAULT 'other')
RETURNS doc_id
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
-- MEASURED, 20 August 2026: a plpgsql variable OF A DOMAIN TYPE is initialised to NULL, and the
-- domain checks it on entry. `DECLARE v_id doc_id` therefore raised doc_id_check before the
-- function ran one statement. The variable is plain text; the RETURN value still carries the
-- domain, and it is never null.
DECLARE v_id text;
BEGIN
  INSERT INTO public.documents
    (id, kind, title, s3_key, uri, archive_uri, sha256, mime, retrieved_at, provider_id,
     cost_eur, doc_type)
  VALUES
    (p_id::doc_id, p_kind, p_title, p_s3_key, p_uri, p_archive_uri, p_sha256, p_mime,
     p_retrieved_at, p_provider_id, p_cost_eur, coalesce(p_doc_type, 'other'))
  RETURNING id INTO v_id;

  -- STORING A DOCUMENT STARTS NO WORK. The row says that the document entered the door, and it is
  -- born `done`: nothing claims it and nothing finishes it. Work is asked for by enqueue_job,
  -- for the one document that needs it, with the kind of work it needs.
  --
  -- A HAND-ENTERED SOURCE IS THE ONE EXCEPTION, and it is a rule of this line alone. A `manual`
  -- row carries no file and no address, so an agent would have nothing to read and the queue
  -- holds no row for it. The queue is therefore not the whole record of what passed the door.
  --
  -- THE DATE IS NOT WHAT DECIDES IT. Since migration 0011 the retrieval date is demanded of the
  -- BYTES and not of the kind (doc_retrieved_with_bytes), so a `url` row with no date is a
  -- lawful row that names an address nobody has read yet. Such a row DOES earn a job.
  INSERT INTO public.jobs (document_id, kind, status, finished_at)
  SELECT v_id::doc_id, 'store_only', 'done', now() WHERE p_kind <> 'manual';

  RETURN v_id;
END $$;

-- THE SENTENCE OF EACH RULE THAT A TABLE HOLDS. PostgreSQL composes the message of a CHECK, a
-- key or a unique index itself, and that message names a table and not the fault. A door that
-- writes a table catches such a refusal and raises the sentence below in its place, with the same
-- code and the same rule name. The field is the field of the request that the caller corrects.
-- A door names its rule and no table, so a reader of the refusal can tell the two apart.
CREATE OR REPLACE FUNCTION raise_rule(p_rule text, p_table text, p_code text)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_sentence text;
  v_field    text;
BEGIN
  IF coalesce(p_table, '') = '' THEN
    RETURN;
  END IF;
  SELECT r.sentence, r.field INTO v_sentence, v_field FROM (VALUES
    ('proposals_payload_attrs', 'attrs',
     'each attribute key is lower case words of letters and digits, joined by one underscore, '
     'with 63 characters at most, and each value is a text that is not blank, a number, a yes '
     'or no, or a flat list of them'),
    ('entities_attrs_valid', 'attrs',
     'each attribute key is lower case words of letters and digits, joined by one underscore, '
     'with 63 characters at most, and each value is a text that is not blank, a number, a yes '
     'or no, or a flat list of them'),
    ('relations_attrs_valid', 'attrs',
     'each attribute key is lower case words of letters and digits, joined by one underscore, '
     'with 63 characters at most, and each value is a text that is not blank, a number, a yes '
     'or no, or a flat list of them'),
    ('proposals_update_names_attrs', 'attrs', 'an update names at least one attribute'),
    ('proposals_retype_relation_shape', 'type',
     'a type change of a relation names the type restricted_by, and the act that gives it holds '
     'no other value'),
    ('proposals_close_relation_shape', 'validTo',
     'an end date of a relation is a day of the calendar, written as year, month and day: '
     '2026-01-31, and the act that gives it holds no other value'),
    ('proposals_start_relation_shape', 'validFrom',
     'a start date of a relation is a day of the calendar, written as year, month and day: '
     '2026-01-31, and the act that gives it holds no other value'),
    ('proposals_update_entity_shape', 'label',
     'the act names a new name, a new type, a new geometry, or any of them, and neither the name '
     'nor the type is blank'),
    ('proposals_create_entity_shape', 'label',
     'a new entity has a type and a name, and neither one is blank'),
    ('entities_label_check', 'label', 'the name of an entity is not blank'),
    ('proposals_create_relation_shape', 'validFrom',
     'a new relation has a type and two ends, and each day of its interval is a day of the '
     'calendar, written as year, month and day: 2026-01-31'),
    ('relations_type_check', 'type', 'the type of a relation is not blank'),
    ('proposals_create_relation_type_length', 'type',
     'the type of a relation is 200 characters at most'),
    ('relations_type_length', 'type', 'the type of a relation is 200 characters at most'),
    ('rel_dates_order', 'validFrom', 'an interval starts on or before the day it ends'),
    ('proposals_payload_geom', 'geom',
     'the geometry is a Point, a MultiPoint, a LineString, a MultiLineString, a Polygon or a '
     'MultiPolygon, with a type, coordinates and no other key, and with no empty list'),
    ('proposals_payload_geom_position', 'geom',
     'each position of the geometry is a longitude from -180 to 180 and a latitude from -90 to '
     '90, and no third number'),
    ('entities_geom_on_globe', 'geom',
     'the geometry is not a valid shape on the globe: a line has two positions or more, and a '
     'ring has four or more and ends on the position it starts on'),
    ('proposals_geom_method', 'geomMethod',
     'a geometry needs a method of geolocation: register_address, osm_object, '
     'operator_statement, satellite_match, photo_video_match, source_coordinates or not_stated'),
    ('proposals_geom_clear_method', 'geomMethod',
     'an act that clears the geometry (geom null) has no method of geolocation'),
    ('entities_geom_method_closed', 'geomMethod',
     'the method of geolocation is register_address, osm_object, operator_statement, '
     'satellite_match, photo_video_match, source_coordinates or not_stated'),
    ('proposals_op_target_kind', 'targetKind', 'the act names a target of the wrong kind'),
    ('proposals_target_pairs', 'targetId', 'the act names its target with a kind and an id'),
    ('proposals_target_required', 'targetId', 'the act names its target'),
    ('proposals_map_document_shape', 'mapping',
     'a mapping names one document and the call of its model, a table name, a header signature '
     'of 64 hexadecimal characters, a modality of enacts, asserts, attributes, alleges or '
     'denies, its rows as an object and its relations as a list, an optional publisher as a '
     'text, and no other key'),
    ('proposals_create_observation_shape', 'measure',
     'a figure cites one document and names a measure of lower case words joined by one '
     'underscore with 100 characters at most, a number as its value, a unit of 1 to 40 '
     'characters with no space at its ends, a period written as 2024, 2024-Q1, 2024-03 or '
     '2024-W09, a reporter and an optional partner as codes of the area list, a method and a '
     'publisher of 1 to 200 characters, an optional subject as the id of an entity, and no other '
     'value'),
    ('proposals_src_shape', 'documents', 'the act cites at least one document'),
    ('proposals_merge_shape', 'absorbedId',
     'a merge or its undo names one entity beside its target, and the two are not the same '
     'entity'),
    ('proposals_machine_not_reserved', 'documents',
     'a machine cannot cite the reserved documents manual and inherited'),
    ('proposals_src_within', 'documents',
     'each document that a value cites is also a document of the act')
  ) AS r(rule, field, sentence)
  WHERE r.rule = p_rule;
  IF v_sentence IS NULL THEN
    RETURN;
  END IF;
  RAISE EXCEPTION USING MESSAGE = v_sentence, ERRCODE = p_code, CONSTRAINT = p_rule,
    HINT = v_field;
END $$;

-- A REFUSAL OF ONE ITEM OF A BATCH. The rule keeps its own sentence and its field from the table
-- above, and the sentence goes on with the number of the item, so the caller corrects that item.
-- A rule that the table does not word keeps the sentence that it raised.
CREATE OR REPLACE FUNCTION raise_item_rule(p_item int, p_rule text, p_code text, p_said text)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_said  text := p_said;
  v_field text := '';
BEGIN
  BEGIN
    PERFORM public.raise_rule(p_rule, 'proposals', p_code);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_said = MESSAGE_TEXT, v_field = PG_EXCEPTION_HINT;
  END;
  RAISE EXCEPTION 'item %: %', p_item, v_said
    USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = coalesce(p_rule, ''),
          HINT = coalesce(v_field, '');
END $$;

-- THE DOOR OF THE OPERATOR. gabriel_app alone calls it, through the writer. A machine proposes
-- through propose_batch, which writes the citations with the act. The author role is stamped by
-- a trigger and is never a parameter.
--
-- The earlier signatures are dropped here: a re-runnable file that only replaces would leave them
-- side by side, and a call with fewer arguments would then be ambiguous.
DROP FUNCTION IF EXISTS propose_change(text,jsonb,text[],text,uuid,uuid[],numeric,boolean);
DROP FUNCTION IF EXISTS propose_change(text,jsonb,text[],text,uuid,uuid[],numeric,boolean,uuid,text);
DROP FUNCTION IF EXISTS propose_change(text,jsonb,text[],text,uuid,uuid[],numeric,boolean,uuid,text,uuid);
DROP FUNCTION IF EXISTS propose_change(text,jsonb,text[],text,uuid,uuid[],numeric,boolean,uuid);
CREATE OR REPLACE FUNCTION propose_change(
  p_op              text,
  p_payload         jsonb,
  p_src             text[],
  p_target_kind     text    DEFAULT NULL,
  p_target_id       uuid    DEFAULT NULL,
  p_names           uuid[]  DEFAULT '{}',
  p_dissent         boolean DEFAULT false,
  p_model_call_id   uuid    DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_id    uuid;
  v_rule  text;
  v_table text;
  v_code  text;
BEGIN
  INSERT INTO public.proposals
    (op, target_kind, target_id, payload, src, names, dissent, author_role, model_call_id)
  VALUES
    (p_op, p_target_kind, p_target_id, p_payload, p_src::doc_id[],
     coalesce(p_names, '{}'::uuid[]), coalesce(p_dissent, false),
     session_user,          -- overwritten by the stamp trigger; a value is needed for NOT NULL
     p_model_call_id)
  RETURNING id INTO v_id;
  RETURN v_id;
EXCEPTION WHEN integrity_constraint_violation THEN
  GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_table = TABLE_NAME, v_code = RETURNED_SQLSTATE;
  PERFORM public.raise_rule(v_rule, v_table, v_code);
  RAISE;
END $$;

-- THE ONE DOOR OF A MACHINE. gabriel_agent and gabriel_research call it with a batch of items.
-- Each item is one act, the party that first stated it, and its citations: the page and the span
-- that code found for each excerpt. The door writes every act and every citation in one
-- transaction, so a fault in one item refuses the whole batch.
--
-- CODE MINTS THE IDENTIFIER OF EACH ITEM, so an item can name an entity that an earlier item of
-- the batch creates. The promotion gives the new row that identifier.
--
-- A PENDING ACT THAT IS ALREADY WRITTEN IS RETURNED, NOT WRITTEN AGAIN. The unique index on the
-- digest of a pending act makes a retry return the act that waits, and the retry checks its
-- dispute again. That act keeps its own
-- identifier and its own originator, so each later item that named the minted one names the act
-- that waits instead. The door adds to that act each citation of the item that it does not hold
-- yet, so a second passage of the same witness is kept, and a retry writes no citation twice.
-- A new entity keeps its passages in the digest, so a creation with the same type and the same
-- label that cites another passage is a new act, and not a second passage of the first.
--
-- THE RULES OF THE DATA ARE HERE. A machine proposes a new entity, a new relation or new
-- attributes. A machine act cites at least one page. The page exists in the text of the document,
-- the span lies in that page, and the document is a source of the act. A citation of a PNG or JPEG
-- document can give a transcription in place of a span: the words that the AI read from the image.
-- Its act is disputed, so the operator compares the words with the image. Each refusal names the
-- item. The tool finds the excerpt, and it checks that each end and each target exists, so that a
-- model gets its fault before the write; the promotion holds those two rules too.
--
-- THE ITEMS THAT NAME EACH OTHER ARE ONE BATCH: a group, which is a label and a filter. The
-- operator decides one unit of it (P11). An item that names no other item, and that no other item
-- names, stays a single act: a faulty claim never blocks a good claim of the same page. A retry joins the batch of the act that waits.
CREATE OR REPLACE FUNCTION propose_batch(p_items jsonb)
RETURNS TABLE (item int, proposal_id uuid, written boolean)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_item     jsonb;
  v_no       int;
  v_minted   uuid;
  v_id       uuid;
  v_payload  text;
  v_names    uuid[];
  v_target   uuid;
  v_src      text[];
  v_cite     jsonb;
  v_length   int;
  v_moved    jsonb := '{}'::jsonb;
  v_from     text;
  v_to       text;
  v_rule     text;
  v_code     text;
  v_said     text;
  v_hint     text;
  v_valid    boolean;
  v_absorbed uuid;
  v_survivor uuid;
  v_group    jsonb := '{}'::jsonb;
  v_joined   text[];
  v_key      text;
  v_batches  jsonb := '{}'::jsonb;
  v_batch    uuid;
  v_held     uuid;
  v_written  uuid[] := '{}';
  v_passages jsonb;
  v_lock     bigint;
  v_join     uuid[];
BEGIN
  IF coalesce(jsonb_typeof(p_items), 'absent') <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'a batch holds at least one item'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- THE LOCK THAT A MERGE WAITS FOR. A merge takes the same advisory keys, in the same order,
  -- before it reads the acts that wait. The merge then waits for this batch, sees its acts and
  -- refuses. When the merge commits first, this batch waits here, and the alias check below sees
  -- the alias. All keys are taken now, in the order of the key, so a batch that names both
  -- entities of a merge in two items cannot lock out the merge. An advisory key holds no row, so
  -- it never conflicts with the row locks of a promotion. A key for a row that does not exist is
  -- harmless, and no table is read.
  -- shortcut: a relation that a promotion adds to the absorbed entity after the merge read its
  -- relations has no key. Upgrade when that window shows in a test.
  FOR v_lock IN
    SELECT DISTINCT hashtextextended('record_row:' || lower(r.ref), 0) AS k
      FROM (SELECT x.value->>'target_id' AS ref FROM jsonb_array_elements(p_items) AS x
            UNION ALL SELECT x.value->'payload'->>'src_id' FROM jsonb_array_elements(p_items) AS x
            UNION ALL SELECT x.value->'payload'->>'dst_id' FROM jsonb_array_elements(p_items) AS x
            UNION ALL SELECT n FROM jsonb_array_elements(p_items) AS x,
                      LATERAL jsonb_array_elements_text(
                        CASE WHEN jsonb_typeof(x.value->'names') = 'array' THEN x.value->'names'
                             ELSE '[]'::jsonb END) AS n) AS r
     WHERE r.ref IS NOT NULL
     ORDER BY k
  LOOP
    PERFORM pg_advisory_xact_lock_shared(v_lock);
  END LOOP;

  -- THE GROUPS OF LINKED ITEMS. Each item starts as a group of its own. Each item then joins its
  -- group to the groups of the items that it names, in any order of the items. Each group takes
  -- the identifier of one of its items.
  SELECT coalesce(jsonb_object_agg(e.value->>'id', e.value->>'id'), '{}'::jsonb) INTO v_group
    FROM jsonb_array_elements(p_items) AS e WHERE e.value->>'id' IS NOT NULL;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT array_agg(DISTINCT v_group->>n.ref) INTO v_joined
      FROM (SELECT jsonb_array_elements_text(
                     CASE WHEN jsonb_typeof(v_item->'names') = 'array' THEN v_item->'names'
                          ELSE '[]'::jsonb END)
            UNION SELECT v_item->>'id'
            UNION SELECT v_item->>'target_id'
            UNION SELECT v_item->'payload'->>'src_id'
            UNION SELECT v_item->'payload'->>'dst_id') AS n(ref)
     WHERE n.ref IS NOT NULL AND v_group ? n.ref;
    IF cardinality(v_joined) > 1 THEN
      v_key := v_joined[1];
      SELECT jsonb_object_agg(g.key, CASE WHEN g.value = ANY (v_joined) THEN v_key ELSE g.value END)
        INTO v_group FROM jsonb_each_text(v_group) AS g;
    END IF;
  END LOOP;

  -- The entities go first, so that the unit stamp of each relation finds the entity acts of its
  -- batch in any order of the items. Each answer keeps the number of its item.
  FOR v_item, v_no IN SELECT e.value, e.ordinality::int FROM jsonb_array_elements(p_items)
                         WITH ORDINALITY AS e(value, ordinality)
                       ORDER BY e.value->>'op' IS DISTINCT FROM 'create_entity', e.ordinality LOOP
    v_minted  := (v_item->>'id')::uuid;
    -- The promotion gives the new row this identifier, so it must not be the identifier of a
    -- row that the record already holds.
    IF EXISTS (SELECT 1 FROM public.entities e WHERE e.id = v_minted)
       OR EXISTS (SELECT 1 FROM public.relations r WHERE r.id = v_minted) THEN
      RAISE EXCEPTION 'item %: the identifier % is already the identifier of a row of the record',
        v_no, v_minted
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_payload := coalesce(v_item->'payload', 'null'::jsonb)::text;
    v_names   := ARRAY(SELECT jsonb_array_elements_text(coalesce(v_item->'names', '[]'))::uuid);
    v_target  := (v_item->>'target_id')::uuid;
    v_src     := ARRAY(SELECT jsonb_array_elements_text(coalesce(v_item->'src', '[]')));

    -- An earlier item that waited already gave its own identifier. A minted identifier is a
    -- random uuid, so a text replace finds it alone.
    FOR v_from, v_to IN SELECT key, value #>> '{}' FROM jsonb_each(v_moved) LOOP
      v_payload := replace(v_payload, v_from, v_to);
      v_names   := array_replace(v_names, v_from::uuid, v_to::uuid);
      IF v_target = v_from::uuid THEN v_target := v_to::uuid; END IF;
    END LOOP;

    -- An entity that a merge absorbed is no longer in the graph: the act names its survivor.
    SELECT a.absorbed_id, a.survivor_id INTO v_absorbed, v_survivor
      FROM public.entity_alias a
     WHERE a.absorbed_id = v_target OR a.absorbed_id = ANY (v_names)
        -- As uuid and not as text: the shape accepts each spelling of a uuid. The cast is in the
        -- select list, so an end that is no uuid reaches the refusal of the shape.
        OR a.absorbed_id IN (SELECT x::uuid
                               FROM unnest(ARRAY[v_payload::jsonb->>'src_id',
                                                 v_payload::jsonb->>'dst_id']) AS x
                              WHERE pg_input_is_valid(x, 'uuid'))
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'item %: a merge absorbed the entity % into the entity %, so the act names '
                      'the entity %', v_no, v_absorbed, v_survivor, v_survivor
        USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'entity_merged';
    END IF;

    IF btrim(coalesce(v_item->>'originator', ''), E' \t\n\r\f\v') = '' THEN
      RAISE EXCEPTION 'item %: a machine act names the party that first stated it', v_no
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    -- THE ORIGINATOR OF THE V1 IMPORT IS RESERVED. The review names an act with it "v1 import",
    -- so only an item that cites the stored v1 ORBAT alone may name it.
    IF btrim(v_item->>'originator', E' \t\n\r\f\v') = 'GAB v1 ORBAT (operator)'
       AND (cardinality(v_src) = 0
            OR EXISTS (SELECT 1 FROM unnest(v_src) AS s(doc)
                        WHERE NOT EXISTS (
                                SELECT 1 FROM public.documents d
                                 WHERE d.id = s.doc AND d.title =
                                   'GAB v1 ORBAT: military units and organisations of the v1 '
                                   'GeoPackage'))) THEN
      RAISE EXCEPTION 'item %: the originator "GAB v1 ORBAT (operator)" belongs to the import of '
                      'the v1 work, and the item cites a document that is not the v1 ORBAT', v_no
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    -- A change of a name or a type and a deletion rewrite what the operator already decided. An
    -- end date on an open relation adds to it, and changes nothing that stands, and so does a start
    -- date on a relation that has none. A type change of a designated_by relation to restricted_by
    -- is a correction of the type, with the same rule. A place for an entity that has none adds to
    -- the record. A place that differs from the place of the record waits as a doubt (S3), so the
    -- proposal of a place is no rewrite in silence.
    IF coalesce(v_item->>'op', '') NOT IN ('create_entity','create_relation','update_attrs',
                                            'update_relation','update_entity',
                                            'create_observation')
       OR (v_item->>'op' = 'update_entity'
           AND NOT (jsonb_typeof(v_item->'payload') = 'object'
                    AND (v_item->'payload') ? 'geom'
                    AND (v_item->'payload') - 'geom' - 'geom_method' = '{}'::jsonb))
       OR (v_item->>'op' = 'update_relation'
           AND NOT (jsonb_typeof(v_item->'payload') = 'object'
                    AND (((v_item->'payload') ? 'valid_to'
                          AND (v_item->'payload') - 'valid_to' - 'end_rule' = '{}'::jsonb)
                         OR ((v_item->'payload') ? 'valid_from'
                             AND (v_item->'payload') - 'valid_from' = '{}'::jsonb)
                         OR ((v_item->'payload') ? 'type'
                             AND (v_item->'payload') - 'type' = '{}'::jsonb)
                         OR ((v_item->'payload') ? 'add_source'
                             AND (v_item->'payload') - 'add_source' = '{}'::jsonb))))
       -- A value leaves a list only through the door of a reviewer (ai_remove_value).
       OR (jsonb_typeof(v_item->'payload') = 'object' AND (v_item->'payload') ? 'remove_value') THEN
      RAISE EXCEPTION 'item %: a machine proposes a new entity, a new relation, new attributes '
                      'or the start or end date of a relation, or the type change of a relation, or '
                      'a source for a relation, or '
                      'the geometry of an entity, or a figure, and never a change of a name, a type '
                      'or a relation, nor a deletion', v_no
        USING ERRCODE = 'invalid_parameter_value', HINT = 'op';
    END IF;
    IF coalesce(v_item->>'modality', '') NOT IN ('enacts','asserts','attributes','alleges',
                                                 'denies') THEN
      RAISE EXCEPTION 'item %: the modality is one of enacts, asserts, attributes, alleges, '
                      'denies', v_no
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF coalesce(jsonb_typeof(v_item->'citations'), 'absent') <> 'array'
       OR jsonb_array_length(v_item->'citations') = 0 THEN
      RAISE EXCEPTION 'item %: a machine act cites at least one page', v_no
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    FOR v_cite IN SELECT value FROM jsonb_array_elements(v_item->'citations') LOOP
      IF NOT (v_cite->>'document') = ANY (v_src) THEN
        RAISE EXCEPTION 'item %: the act cites page % of %, and that document is not a source '
                        'of the act', v_no, v_cite->>'page', v_cite->>'document'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
      SELECT char_length(t.text) INTO v_length
        FROM public.document_text t
       WHERE t.document_id = v_cite->>'document'
         AND t.extractor = v_cite->>'text_extractor'
         AND t.page = (v_cite->>'page')::int;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'item %: page % of the text % of document % does not exist', v_no,
          v_cite->>'page', v_cite->>'text_extractor', v_cite->>'document'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
      -- A TRANSCRIPTION IS WORDS THAT THE AI READ FROM AN IMAGE, which the OCR text does not hold.
      -- Only a PNG or JPEG document has one, and only an act that the operator sees as disputed.
      IF coalesce(jsonb_typeof(v_cite->'transcription'), 'null') <> 'null' THEN
        IF coalesce(jsonb_typeof(v_cite->'start'), 'null') <> 'null'
           OR coalesce(jsonb_typeof(v_cite->'end'), 'null') <> 'null' THEN
          RAISE EXCEPTION 'item %: a citation of page % of % gives a span or a transcription, '
                          'and never both', v_no, v_cite->>'page', v_cite->>'document'
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF jsonb_typeof(v_cite->'transcription') <> 'string'
           OR btrim(v_cite->>'transcription', E' \t\n\r\f\v') = ''
           OR char_length(v_cite->>'transcription') > 600 THEN
          RAISE EXCEPTION 'item %: a transcription of page % of % is a text of 1 to 600 '
                          'characters', v_no, v_cite->>'page', v_cite->>'document'
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.documents d
                        WHERE d.id = v_cite->>'document'
                          AND lower(split_part(d.mime, ';', 1)) IN ('image/png', 'image/jpeg')) THEN
          RAISE EXCEPTION 'item %: document % is no PNG or JPEG image, so its citation gives the '
                          'span of an excerpt of its text', v_no, v_cite->>'document'
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF NOT coalesce((v_item->>'dissent')::boolean, false) THEN
          RAISE EXCEPTION 'item %: an act that cites words read from an image is disputed, so '
                          'the operator compares them with the image', v_no
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF v_item->>'model_call_id' IS NOT NULL THEN
          RAISE EXCEPTION 'item %: an agent cites the stored text, and never words read from an '
                          'image', v_no
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        CONTINUE;
      END IF;
      -- char_length counts the characters of the database encoding, which is UTF-8: code points.
      IF coalesce((v_cite->>'start')::int < 0 OR (v_cite->>'start')::int >= (v_cite->>'end')::int
                  OR (v_cite->>'end')::int > v_length, true) THEN
        RAISE EXCEPTION 'item %: the span % to % lies outside page %, which holds % code points',
          v_no, v_cite->>'start', v_cite->>'end', v_cite->>'page', v_length
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
    END LOOP;

    -- THREE RULES THAT THE TABLE CANNOT HOLD, AND THE PROMOTION HOLDS TOO LATE. A relation table
    -- and a geometry column refuse them, after the act waited in the queue. The scope of an
    -- interval reads the type row, so no CHECK of this table can hold it.
    IF v_item->>'op' = 'create_relation' THEN
      IF NOT coalesce(pg_input_is_valid(v_payload::jsonb->>'valid_from', 'date'), true)
         OR NOT coalesce(pg_input_is_valid(v_payload::jsonb->>'valid_to', 'date'), true) THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_create_relation_shape', '23514',
                                       'the day is not a day of the calendar');
      END IF;
      IF (v_payload::jsonb->>'valid_from')::date > (v_payload::jsonb->>'valid_to')::date THEN
        PERFORM public.raise_item_rule(v_no, 'rel_dates_order', '23514',
                                       'an interval starts on or before the day it ends');
      END IF;
      IF (v_payload::jsonb ? 'valid_from' OR v_payload::jsonb ? 'valid_to')
         AND NOT EXISTS (SELECT 1 FROM public.relation_type t
                          WHERE t.key = v_payload::jsonb->>'type' AND t.takes_interval) THEN
        RAISE EXCEPTION 'item %: a relation of type % takes no interval, so it has no first and '
                        'no last day', v_no, v_payload::jsonb->>'type'
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'rel_dates_scope',
                HINT = 'validFrom';
      END IF;
    END IF;
    IF v_item->>'op' = 'update_relation' AND v_payload::jsonb ? 'type' THEN
      IF v_payload::jsonb IS DISTINCT FROM '{"type": "restricted_by"}'::jsonb THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_retype_relation_shape', '23514',
                                       'the type change names the type restricted_by');
      END IF;
      IF v_item->>'target_kind' IS DISTINCT FROM 'relation' THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_op_target_kind', '23514',
                                       'the act names a target of the wrong kind');
      END IF;
      BEGIN
        PERFORM public.check_relation_retype(v_target);
      EXCEPTION WHEN raise_exception OR check_violation OR unique_violation THEN
        GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_said = MESSAGE_TEXT,
                                v_hint = PG_EXCEPTION_HINT;
        RAISE EXCEPTION 'item %: %', v_no, v_said
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = v_rule, HINT = v_hint;
      END;
    ELSIF v_item->>'op' = 'update_relation' AND v_payload::jsonb ? 'add_source' THEN
      IF v_payload::jsonb IS DISTINCT FROM '{"add_source": true}'::jsonb THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_add_source_shape', '23514',
                                       'the source form holds the flag add_source and nothing else');
      END IF;
      IF v_item->>'target_kind' IS DISTINCT FROM 'relation' THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_op_target_kind', '23514',
                                       'the act names a target of the wrong kind');
      END IF;
      BEGIN
        IF NOT public.relation_adds_citation(
                 v_target, coalesce(v_item->'citations', '[]'::jsonb), NULL) THEN
          PERFORM public.check_relation_add_source(
            v_target, ARRAY(SELECT jsonb_array_elements_text(v_item->'src')));
        END IF;
      EXCEPTION WHEN raise_exception OR check_violation THEN
        GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_said = MESSAGE_TEXT,
                                v_hint = PG_EXCEPTION_HINT;
        RAISE EXCEPTION 'item %: %', v_no, v_said
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = v_rule, HINT = v_hint;
      END;
    ELSIF v_item->>'op' = 'update_relation' AND v_payload::jsonb ? 'valid_from' THEN
      IF NOT coalesce(v_payload::jsonb->>'valid_from' ~ '^\d{4}-\d{2}-\d{2}$'
                      AND pg_input_is_valid(v_payload::jsonb->>'valid_from', 'date'), false) THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_start_relation_shape', '23514',
                                       'the day is not a day of the calendar');
      END IF;
      IF v_item->>'target_kind' IS DISTINCT FROM 'relation' THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_op_target_kind', '23514',
                                       'the act names a target of the wrong kind');
      END IF;
      BEGIN
        PERFORM public.check_relation_start(v_target, (v_payload::jsonb->>'valid_from')::date);
      EXCEPTION WHEN raise_exception OR check_violation THEN
        GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_said = MESSAGE_TEXT,
                                v_hint = PG_EXCEPTION_HINT;
        RAISE EXCEPTION 'item %: %', v_no, v_said
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = v_rule, HINT = v_hint;
      END;
    ELSIF v_item->>'op' = 'update_relation' THEN
      IF NOT coalesce(v_payload::jsonb->>'valid_to' ~ '^\d{4}-\d{2}-\d{2}$'
                      AND pg_input_is_valid(v_payload::jsonb->>'valid_to', 'date'), false) THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_close_relation_shape', '23514',
                                       'the day is not a day of the calendar');
      END IF;
      IF v_item->>'target_kind' IS DISTINCT FROM 'relation' THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_op_target_kind', '23514',
                                       'the act names a target of the wrong kind');
      END IF;
      BEGIN
        PERFORM public.check_relation_close(v_target, (v_payload::jsonb->>'valid_to')::date);
      EXCEPTION WHEN raise_exception OR check_violation THEN
        GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_said = MESSAGE_TEXT,
                                v_hint = PG_EXCEPTION_HINT;
        RAISE EXCEPTION 'item %: %', v_no, v_said
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = v_rule, HINT = v_hint;
      END;
    END IF;
    -- A FIGURE (ADR 0031) cites the span of one excerpt, because its row points at the words that
    -- state it. The table cannot read the area list or the entities, so the door checks them.
    IF v_item->>'op' = 'create_observation' THEN
      IF jsonb_array_length(v_item->'citations') <> 1
         OR (v_item->'citations'->0->>'transcription') IS NOT NULL THEN
        RAISE EXCEPTION 'item %: a figure cites the span of one excerpt of the stored text', v_no
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'observation_one_span';
      END IF;
      IF (SELECT count(*) FROM public.area_code a WHERE a.code = v_payload::jsonb->>'reporter') <> 1
      THEN
        RAISE EXCEPTION 'item %: the reporter "%" is not a code of the area list', v_no,
          v_payload::jsonb->>'reporter'
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'observation_reporter_fkey',
                HINT = 'reporter';
      END IF;
      IF v_payload::jsonb ? 'partner'
         AND (SELECT count(*) FROM public.area_code a
               WHERE a.code = v_payload::jsonb->>'partner') <> 1 THEN
        RAISE EXCEPTION 'item %: the partner "%" is not a code of the area list', v_no,
          v_payload::jsonb->>'partner'
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'observation_partner_fkey',
                HINT = 'partner';
      END IF;
      IF v_payload::jsonb ? 'subject_id'
         AND NOT EXISTS (SELECT 1 FROM public.entities e
                          WHERE e.id::text = v_payload::jsonb->>'subject_id') THEN
        RAISE EXCEPTION 'item %: the subject % is no entity of the record', v_no,
          v_payload::jsonb->>'subject_id'
          USING ERRCODE = 'invalid_parameter_value', HINT = 'subjectId';
      END IF;
    END IF;
    -- A MACHINE GIVES A PLACE WITH THE METHOD THAT FOUND IT. The shape of the act allows the key
    -- and checks its words, and it cannot require the key: an act written before the key waits in
    -- the queue. So the door of a machine requires it.
    -- AN ACT THAT CLEARS THE PLACE (geom null) HAS NO PLACE TO DESCRIBE, so it carries no method
    -- and no shape to check.
    IF v_item->>'op' = 'update_entity' AND jsonb_typeof(v_payload::jsonb->'geom') = 'null' THEN
      IF v_payload::jsonb ? 'geom_method' THEN
        PERFORM public.raise_item_rule(v_no, 'proposals_geom_clear_method', '23514',
                                       'an act that clears the geometry has no method');
      END IF;
    ELSIF v_payload::jsonb ? 'geom'
       AND NOT coalesce(v_payload::jsonb->>'geom_method' IN (
                          'register_address','osm_object','operator_statement','satellite_match',
                          'photo_video_match','source_coordinates','not_stated'), false) THEN
      PERFORM public.raise_item_rule(v_no, 'proposals_geom_method', '23514',
                                     'a geometry needs a method of geolocation');
    END IF;
    IF v_payload::jsonb ? 'geom'
       AND NOT (v_item->>'op' = 'update_entity'
                AND jsonb_typeof(v_payload::jsonb->'geom') = 'null') THEN
      BEGIN
        v_valid := public.ST_IsValid(public.ST_GeomFromGeoJSON(v_payload::jsonb->'geom'));
      EXCEPTION WHEN OTHERS THEN
        v_valid := false;
      END;
      IF NOT coalesce(v_valid, false) THEN
        PERFORM public.raise_item_rule(v_no, 'entities_geom_on_globe', '23514',
                                       'the geometry is not a valid shape on the globe');
      END IF;
    END IF;

    -- A group of one item is a single act. The first item of a group that already waits gives
    -- the group its batch, so a retry joins the batch that the first call made.
    v_key   := v_group->>(v_item->>'id');
    v_batch := CASE WHEN (SELECT count(*) FROM jsonb_each_text(v_group) g WHERE g.value = v_key) > 1
                    THEN coalesce((v_batches->>v_key)::uuid, v_key::uuid) END;

    v_id := NULL;
    -- The stamp trigger reads the passages of a new entity into its digest.
    v_passages := public.act_passages_of(v_item->>'op', v_item->'citations');
    PERFORM set_config('gabriel.act_passages', coalesce(v_passages::text, ''), true);

    -- THE SAME FACT FROM THE SAME AUTHOR IN A NEW DOCUMENT JOINS THE ACT THAT WAITS (ADR 0012, the
    -- trust boundary): the item adds its citations to that act, and no second act waits. The
    -- author of a citation is the author of its act, and the check of a second model belongs to
    -- the act. So only an item of the same author, with the same modality and no words read from
    -- an image, joins: such a citation adds no independent author and no support, so the citation
    -- that no model checked cannot make the fact stronger. An item of another author is a second
    -- act, with its own letter and its own check, and the promotion closes the act that repeats it.
    -- A new entity never joins: a label does not identify a unit, so two documents can name two
    -- units with one label. An exact retry keeps the act of its digest. An older act keeps the
    -- first match.
    -- shortcut: two batches that write the same fact at the same time can both write an act, as
    -- before this join; the promotion closes the second one. Lock the claim key if this shows.
    v_join := NULL;
    IF v_item->>'op' IN ('update_entity', 'update_attrs', 'update_relation')
       AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(
                         CASE WHEN jsonb_typeof(v_item->'citations') = 'array'
                              THEN v_item->'citations' ELSE '[]'::jsonb END) AS c
                        WHERE c->>'transcription' IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM public.proposals x
                        WHERE x.status = 'pending'
                          AND x.act_digest = act_digest_of(v_item->>'op', v_item->>'target_kind',
                                                           v_target, v_payload::jsonb, v_src,
                                                           session_user::text, v_passages)) THEN
      SELECT array_agg(j.id ORDER BY j.created_at, j.id) INTO v_join
        FROM (SELECT p.id, p.created_at FROM public.proposals p
               WHERE p.status = 'pending' AND p.author_role = session_user
                 AND p.claim_key = public.claim_key_of(v_item->>'op', v_item->>'target_kind',
                                                       v_target, v_payload::jsonb)
                 AND p.op = v_item->>'op'
                 AND p.target_kind IS NOT DISTINCT FROM v_item->>'target_kind'
                 AND p.target_id IS NOT DISTINCT FROM v_target
                 AND public.payload_without_documents(p.payload)
                     = public.payload_without_documents(v_payload::jsonb)
                 AND p.names @> v_names AND p.names <@ v_names
                 AND p.dissent = coalesce((v_item->>'dissent')::boolean, false)
                 AND (public.name_key(p.originator) = public.name_key(v_item->>'originator')
                      OR public.author_of(p.originator) = public.author_of(v_item->>'originator'))
                 AND NOT EXISTS (SELECT 1 FROM public.citation c
                                  WHERE c.claim_id = p.id
                                    AND (c.modality IS DISTINCT FROM v_item->>'modality'
                                         OR c.transcription IS NOT NULL))
               ORDER BY p.created_at, p.id
               LIMIT 1
               FOR SHARE OF p) AS j;
    END IF;

    -- THE SAME PLACE ON A NEW ENTITY THAT WAITS. The change joins the unit of that entity, and the
    -- promotion refuses an act that changes nothing, so the whole unit could never be written. An
    -- exact retry keeps its act.
    -- A CLEAR OF A NEW ENTITY THAT HAS NO PLACE. The change joins the unit of that entity, and the
    -- promotion refuses an act that changes nothing, so the whole unit could never be written.
    IF v_join IS NULL AND v_item->>'op' = 'update_entity'
       AND jsonb_typeof(v_payload::jsonb->'geom') = 'null'
       AND EXISTS (SELECT 1 FROM public.proposals o
                    WHERE o.id = v_target AND o.status = 'pending' AND o.op = 'create_entity'
                      AND NOT o.payload ? 'geom') THEN
      RAISE EXCEPTION 'item %: the new entity % has no place to clear', v_no, v_target
        USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'act_changes_something';
    END IF;
    IF v_join IS NULL AND v_item->>'op' = 'update_entity'
       AND jsonb_typeof(v_payload::jsonb->'geom') = 'object' THEN
      -- Two batches that give one place at the same time wait for each other here.
      PERFORM pg_advisory_xact_lock(hashtextextended('entity_place:' || v_target::text, 0));
      SELECT CASE WHEN w.op = 'create_entity'
                  THEN format('item %s: the new entity %s has this place already', v_no, v_target)
                  ELSE format('item %s: the act %s gives this place to the new entity %s already',
                              v_no, w.id, v_target) END
        INTO v_said
        FROM public.proposals w
       WHERE w.status = 'pending' AND w.payload ? 'geom'
         AND ((w.op = 'create_entity' AND w.id = v_target)
              OR (w.op = 'update_entity' AND w.target_id = v_target AND w.unit_id = v_target
                  AND w.act_digest IS DISTINCT FROM
                      act_digest_of(v_item->>'op', v_item->>'target_kind', v_target,
                                    v_payload::jsonb, v_src, session_user::text, v_passages)))
         AND EXISTS (SELECT 1 FROM public.proposals o
                      WHERE o.id = v_target AND o.status = 'pending' AND o.op = 'create_entity')
         AND public.ST_Equals(public.ST_GeomFromGeoJSON(nullif(w.payload->'geom', 'null'::jsonb)),
                              public.ST_GeomFromGeoJSON(v_payload::jsonb->'geom'))
       ORDER BY w.op <> 'create_entity', w.id
       LIMIT 1;
      IF FOUND THEN
        RAISE EXCEPTION '%', v_said
          USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'act_changes_something';
      END IF;
    END IF;

    -- A rule of the table refuses the act, and the caller must know which item it refused.
    IF v_join IS NULL THEN BEGIN
      INSERT INTO public.proposals
        (id, op, target_kind, target_id, payload, src, names, dissent, dissent_reason,
         author_role, model_call_id, originator, batch_id, found_by)
      VALUES
        (v_minted, v_item->>'op', v_item->>'target_kind', v_target, v_payload::jsonb,
         v_src::doc_id[], v_names, coalesce((v_item->>'dissent')::boolean, false),
         v_item->>'dissent_reason',
         session_user,        -- overwritten by the stamp trigger; a value is needed for NOT NULL
         (v_item->>'model_call_id')::uuid, btrim(v_item->>'originator', E' \t\n\r\f\v'),
         v_batch, v_item->>'found_by')
      ON CONFLICT (act_digest) WHERE status = 'pending' DO NOTHING
      RETURNING id, batch_id INTO v_id, v_held;
    EXCEPTION WHEN integrity_constraint_violation OR data_exception THEN
      GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_code = RETURNED_SQLSTATE,
                              v_said = MESSAGE_TEXT;
      PERFORM public.raise_item_rule(v_no, v_rule, v_code, v_said);
    END; END IF;

    written := v_id IS NOT NULL;
    IF v_join IS NOT NULL THEN
      -- The joined act keeps its batch, and the group of the item keeps its own.
      v_id := v_join[1];
      v_held := NULL;
      v_moved := v_moved || jsonb_build_object(v_minted::text, v_id::text);
    ELSIF v_id IS NULL THEN
      -- The conflict is the only way to get no row, so the act waits under its digest.
      -- The share lock waits for a decision on that act that runs now. So a retry never joins a
      -- unit that the operator decides at the same time.
      -- A re-check writes the act, so it takes the write lock now: two retries that both held a
      -- share lock and then wrote would wait for each other.
      IF session_user = 'gabriel_research' AND coalesce((v_item->>'recheck')::boolean, false) THEN
        SELECT p.id, p.batch_id INTO v_id, v_held FROM public.proposals p
         WHERE p.status = 'pending'
           AND p.act_digest = act_digest_of(v_item->>'op', v_item->>'target_kind', v_target,
                                            v_payload::jsonb, v_src, session_user::text,
                                            v_passages)
           FOR NO KEY UPDATE;
      ELSE
        SELECT p.id, p.batch_id INTO v_id, v_held FROM public.proposals p
         WHERE p.status = 'pending'
           AND p.act_digest = act_digest_of(v_item->>'op', v_item->>'target_kind', v_target,
                                            v_payload::jsonb, v_src, session_user::text,
                                            v_passages)
           FOR SHARE;
      END IF;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'item %: the operator decided the act that this item repeats while the '
                        'batch was written, so send the batch again', v_no
          USING CONSTRAINT = 'proposal_pending';
      END IF;
      v_moved := v_moved || jsonb_build_object(v_minted::text, v_id::text);
    END IF;
    IF v_batch IS NOT NULL AND NOT v_batches ? v_key THEN
      v_batches := v_batches || jsonb_build_object(v_key, coalesce(v_held, v_batch));
    END IF;

    -- A PENDING ACT SENT AGAIN IS CHECKED AGAIN. The tool computes the dispute again with the code
    -- and the checker of today, and gives recheck when a check ran. Only the research AI sends it,
    -- because its door alone replaces the check of an act that waits. The act that waits then takes
    -- the new dispute and its reason, so a fix of a rule needs no rejection and no new proposal.
    -- A decided act is never here: the digest returns a pending act only. An act that cites words
    -- read from an image stays disputed, so the operator still compares them with the image.
    IF NOT written AND v_join IS NULL AND session_user = 'gabriel_research'
       AND coalesce((v_item->>'recheck')::boolean, false)
       AND (coalesce((v_item->>'dissent')::boolean, false)
            OR NOT EXISTS (SELECT 1 FROM public.citation c
                            WHERE c.claim_id = v_id AND c.transcription IS NOT NULL)) THEN
      UPDATE public.proposals p
         SET dissent = coalesce((v_item->>'dissent')::boolean, false),
             dissent_reason = v_item->>'dissent_reason'
       WHERE p.id = v_id AND p.status = 'pending'
         -- The checker read the claim of the item, so the act must state the same claim: the
         -- digest leaves out the originator and the modality.
         AND public.name_key(p.originator) = public.name_key(v_item->>'originator')
         AND NOT EXISTS (SELECT 1 FROM public.citation c
                          WHERE c.claim_id = p.id AND c.modality IS DISTINCT FROM v_item->>'modality')
         AND (p.dissent, p.dissent_reason) IS DISTINCT FROM
             (coalesce((v_item->>'dissent')::boolean, false), v_item->>'dissent_reason');
    END IF;

    -- An act that waits already and is not disputed takes no words read from an image.
    IF NOT written
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_item->'citations') AS c
                    WHERE c->>'transcription' IS NOT NULL)
       AND NOT (SELECT p.dissent FROM public.proposals p WHERE p.id = v_id) THEN
      RAISE EXCEPTION 'item %: the act that this item repeats waits with no dispute, so it takes '
                      'no words read from an image', v_no
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    INSERT INTO public.citation
      (claim_id, doc_id, text_extractor, page, start, "end", transcription, modality)
    SELECT DISTINCT v_id, c->>'document', c->>'text_extractor', (c->>'page')::int,
           (c->>'start')::int, (c->>'end')::int, c->>'transcription', v_item->>'modality'
      FROM jsonb_array_elements(v_item->'citations') AS c
     WHERE NOT EXISTS (
             SELECT 1 FROM public.citation h
              WHERE h.claim_id = v_id AND h.doc_id = c->>'document'
                AND h.text_extractor = c->>'text_extractor' AND h.page = (c->>'page')::int
                AND h.start IS NOT DISTINCT FROM (c->>'start')::int
                AND h."end" IS NOT DISTINCT FROM (c->>'end')::int
                AND h.transcription IS NOT DISTINCT FROM c->>'transcription'
                AND h.modality = v_item->>'modality');

    v_written := v_written || v_id;
    item := v_no; proposal_id := v_id;
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('gabriel.act_passages', '', true);

  -- The rules run on each unit of the batch, and on each unit that shares a claim with it: a new
  -- act can add a source to a fact of a unit that waits.
  PERFORM public.run_rules(ARRAY(
    SELECT DISTINCT q.unit_id FROM public.proposals q
     WHERE q.status = 'pending'
       AND (q.unit_id IN (SELECT w.unit_id FROM public.proposals w WHERE w.id = ANY (v_written))
            OR q.claim_key IN (SELECT w.claim_key FROM public.proposals w
                                WHERE w.id = ANY (v_written)))));
END $$;

-- THE DOOR OF A MAPPING. gabriel_agent alone calls it: the mapper is the one agent that proposes
-- how the columns of a table map, and it names the call of the model that gave the mapping. The
-- table holds the rules of the payload. The call must be a call of the map_structured job of the
-- document that the caller runs now, so a mapping never names the call of another job. A pending
-- mapping that is written already is returned, as the batch door returns a pending act, so a retry
-- writes nothing twice.
CREATE OR REPLACE FUNCTION propose_mapping(p_document text, p_mapping jsonb, p_model_call uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_id    uuid;
  v_rule  text;
  v_table text;
  v_code  text;
BEGIN
  IF NOT EXISTS (SELECT 1
                   FROM public.model_call m
                   JOIN public.jobs j ON j.id = m.job_id
                  WHERE m.id = p_model_call AND j.kind = 'map_structured'
                    AND j.status = 'running' AND j.claimed_by = session_user
                    AND j.document_id = p_document::doc_id) THEN
    RAISE EXCEPTION 'the call of a mapping belongs to the map_structured job of the document, '
                    'and this job must run under this role'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.proposals
    (op, payload, src, author_role, model_call_id)
  VALUES
    ('map_document', p_mapping, ARRAY[p_document]::doc_id[],
     session_user,          -- overwritten by the stamp trigger; a value is needed for NOT NULL
     p_model_call)
  ON CONFLICT (act_digest) WHERE status = 'pending' DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT p.id INTO v_id FROM public.proposals p
     WHERE p.status = 'pending'
       AND p.act_digest = act_digest_of('map_document', NULL, NULL, p_mapping,
                                        ARRAY[p_document], session_user::text);
  END IF;
  RETURN v_id;
EXCEPTION WHEN integrity_constraint_violation THEN
  GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_table = TABLE_NAME, v_code = RETURNED_SQLSTATE;
  PERFORM public.raise_rule(v_rule, v_table, v_code);
  RAISE;
END $$;

-- THE ONE DOOR INTO THE RECORD OF A MODEL CALL. gabriel_agent holds it, and the role writes no
-- table by hand. It takes the digest of the prompt and never the prompt, and the table refuses a
-- digest that is not 64 hexadecimal characters. The outcome list is a CHECK of the table, so a
-- word outside it is refused there, and a test holds that list against packages/model.
CREATE OR REPLACE FUNCTION record_model_call(
  p_agent           text,
  p_agent_version   text,
  p_endpoint        text,
  p_requested_model text,
  p_prompt_sha256   text,
  p_latency_ms      int,
  p_outcome         text,
  p_job_id          uuid DEFAULT NULL,
  p_served_model    text DEFAULT NULL,
  p_input_tokens    int  DEFAULT NULL,
  p_output_tokens   int  DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.model_call
    (job_id, agent, agent_version, endpoint, requested_model, served_model, prompt_sha256,
     input_tokens, output_tokens, latency_ms, outcome)
  VALUES
    (p_job_id, p_agent, p_agent_version, p_endpoint, p_requested_model, p_served_model,
     p_prompt_sha256, p_input_tokens, p_output_tokens, p_latency_ms, p_outcome)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- THE ACT THAT SET A VALUE OF AN ENTITY: the last accepted act that named the key on the entity,
-- or else the act that made the entity. An act that a removal took away does not count. A merge
-- names each value that it moved to the survivor, with the act that set it on the absorbed
-- entity, so a moved value keeps its act. The label of the views reads the same rule. No role
-- holds this step.
CREATE OR REPLACE FUNCTION value_act(p_entity uuid, p_key text) RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE WHEN u.op = 'update_attrs' THEN u.id
                 ELSE (u.prior_value->'acts'->>p_key)::uuid END
       FROM public.proposals u
      WHERE u.status = 'accepted' AND u.target_kind = 'entity' AND u.target_id = p_entity
        AND ((u.op = 'update_attrs' AND u.payload->'attrs' ? p_key)
             OR (u.op = 'merge_entities' AND u.prior_value->'acts' ? p_key))
        -- A removed act set no value that stands (remove_accepted_act).
        AND NOT EXISTS (SELECT 1 FROM public.proposals x
                         WHERE x.op = 'remove_act' AND x.names[1] = u.id
                           AND x.status = 'accepted')
      ORDER BY u.decided_at DESC, u.id DESC LIMIT 1),
    (SELECT e.promoted_from FROM public.entities e WHERE e.id = p_entity))
$$;

-- THE MERGE (M12). The survivor takes each relation and each value of the absorbed entity, and
-- the absorbed row leaves the graph. The answer is the full copy that an undo restores: the
-- absorbed row and its position, each relation that named it, the relations and the values of the
-- survivor that the merge changed (before and after), the act of each value that it moved, and
-- the aliases that it moved to the survivor. No role holds this step: it runs inside the
-- promotion.
--
-- A RELATION THAT WOULD STAND TWICE LEAVES THE GRAPH, and the copy keeps it: a relation between
-- the two entities, and a relation that the survivor holds already with the same type, the same
-- other end and the same last day. That twin of the survivor takes its documents and the earlier
-- first day. A value that the survivor holds already stays as the survivor holds it. When the two
-- values are equal, the value keeps the documents of both.
DROP FUNCTION IF EXISTS merge_entity(uuid, uuid, uuid);
CREATE OR REPLACE FUNCTION merge_entity(p_act uuid, p_survivor uuid, p_absorbed uuid,
                                        p_keep_name boolean)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_keep     public.entities%ROWTYPE;
  v_gone     public.entities%ROWTYPE;
  v_twin     public.relations%ROWTYPE;
  v_rel      record;
  v_rels     jsonb;
  v_dropped  uuid[];
  v_moved    uuid[];
  v_aliases  uuid[];
  v_kept     jsonb := '{}'::jsonb;
  v_pairs    jsonb;
  v_attrs    jsonb;
  v_changed  jsonb := '{}'::jsonb;
  v_acts     jsonb := '{}'::jsonb;
  v_key      text;
  v_val      jsonb;
  v_joined   jsonb;
  v_list     jsonb;
BEGIN
  -- The order of the identifiers, so two merges of one pair wait for each other and never lock
  -- each other out.
  PERFORM 1 FROM public.entities WHERE id IN (p_survivor, p_absorbed) ORDER BY id FOR UPDATE;
  SELECT * INTO v_keep FROM public.entities WHERE id = p_survivor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the survivor % does not exist, and nothing was merged', p_survivor
      USING CONSTRAINT = 'target_exists', HINT = 'survivorId';
  END IF;
  SELECT * INTO v_gone FROM public.entities WHERE id = p_absorbed;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the absorbed entity % does not exist, and nothing was merged', p_absorbed
      USING CONSTRAINT = 'target_exists', HINT = 'absorbedId';
  END IF;
  IF v_keep.type <> v_gone.type THEN
    RAISE EXCEPTION 'the two entities have two types, % and %: give them one type first, and '
                    'then merge them', v_keep.type, v_gone.type
      USING CONSTRAINT = 'merge_one_type', HINT = 'absorbedId';
  END IF;

  PERFORM 1 FROM public.relations r
   WHERE (r.src_kind = 'entity' AND r.src_id = p_absorbed)
      OR (r.dst_kind = 'entity' AND r.dst_id = p_absorbed)
   ORDER BY r.id FOR UPDATE;
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]'::jsonb) INTO v_rels
    FROM public.relations r
   WHERE (r.src_kind = 'entity' AND r.src_id = p_absorbed)
      OR (r.dst_kind = 'entity' AND r.dst_id = p_absorbed);

  -- Each relation that leaves the graph, with the twin of the survivor that it would double. A
  -- relation between the two entities has no twin.
  SELECT coalesce(jsonb_agg(jsonb_build_object('dropped', c.id, 'twin', c.twin) ORDER BY c.id),
                  '[]'::jsonb)
    INTO v_pairs
    FROM (SELECT r.id, m.self,
                 CASE WHEN NOT m.self
                      THEN (SELECT o.id FROM public.relations o
                             WHERE o.id <> r.id AND o.type = r.type
                               AND o.src_kind = r.src_kind AND o.src_id = m.src
                               AND o.dst_kind = r.dst_kind AND o.dst_id = m.dst
                               AND o.valid_to IS NOT DISTINCT FROM r.valid_to
                               AND NOT ((o.src_kind = 'entity' AND o.src_id = p_absorbed)
                                        OR (o.dst_kind = 'entity' AND o.dst_id = p_absorbed))
                             ORDER BY o.id LIMIT 1) END AS twin
            FROM public.relations r
           CROSS JOIN LATERAL (
             SELECT x.src, x.dst,
                    (r.src_kind = 'entity' AND r.dst_kind = 'entity'
                     AND x.src = p_survivor AND x.dst = p_survivor) AS self
               FROM (SELECT CASE WHEN r.src_kind = 'entity' AND r.src_id = p_absorbed
                                 THEN p_survivor ELSE r.src_id END AS src,
                            CASE WHEN r.dst_kind = 'entity' AND r.dst_id = p_absorbed
                                 THEN p_survivor ELSE r.dst_id END AS dst) AS x) AS m
           WHERE (r.src_kind = 'entity' AND r.src_id = p_absorbed)
              OR (r.dst_kind = 'entity' AND r.dst_id = p_absorbed)) AS c
   WHERE c.self OR c.twin IS NOT NULL;
  SELECT coalesce(array_agg((x->>'dropped')::uuid ORDER BY x->>'dropped'), '{}'::uuid[])
    INTO v_dropped FROM jsonb_array_elements(v_pairs) AS x;

  -- An act that waits and names the absorbed entity, or a relation that the merge removes, could
  -- never apply after the merge.
  IF EXISTS (SELECT 1 FROM public.proposals o
              WHERE o.status = 'pending' AND o.id <> p_act
                AND ((o.target_kind = 'entity' AND o.target_id = p_absorbed)
                     OR (o.target_kind = 'relation' AND o.target_id = ANY (v_dropped))
                     OR p_absorbed = ANY (o.names)
                     -- As uuid and not as text: the shape accepts each spelling of a uuid.
                     OR p_absorbed IN (SELECT x::uuid
                                         FROM unnest(ARRAY[o.payload->>'src_id',
                                                           o.payload->>'dst_id']) AS x
                                        WHERE pg_input_is_valid(x, 'uuid')))) THEN
    RAISE EXCEPTION 'an act that waits names the absorbed entity, or a relation that the merge '
                    'removes: decide it first, and then merge the two entities'
      USING CONSTRAINT = 'merge_absorbed_free', HINT = 'absorbedId';
  END IF;
  IF EXISTS (SELECT 1 FROM public.relations u
              WHERE (u.src_kind = 'relation' AND u.src_id = ANY (v_dropped))
                 OR (u.dst_kind = 'relation' AND u.dst_id = ANY (v_dropped))) THEN
    RAISE EXCEPTION 'the merge removes a relation that stands twice, and that relation is an end '
                    'of another relation: delete that other relation first'
      USING CONSTRAINT = 'endpoint_free', HINT = 'absorbedId';
  END IF;

  -- The twin of the survivor takes the documents of the removed relation, and the earlier first
  -- day.
  FOR v_rel IN SELECT (x->>'twin')::uuid AS twin, r.sources, r.valid_from
                 FROM jsonb_array_elements(v_pairs) AS x
                 JOIN public.relations r ON r.id = (x->>'dropped')::uuid
                WHERE x->>'twin' IS NOT NULL ORDER BY x->>'twin', x->>'dropped' LOOP
    SELECT * INTO v_twin FROM public.relations WHERE id = v_rel.twin FOR UPDATE;
    IF NOT v_kept ? v_twin.id::text THEN
      v_kept := v_kept || jsonb_build_object(v_twin.id::text, jsonb_build_object('before',
                  jsonb_build_object('sources', to_jsonb(v_twin.sources),
                                     'valid_from', v_twin.valid_from)));
    END IF;
    UPDATE public.relations o
       SET sources = o.sources || ARRAY(SELECT d FROM unnest(v_rel.sources) WITH ORDINALITY AS x(d, n)
                                        WHERE NOT d = ANY (o.sources) ORDER BY n),
           valid_from = CASE WHEN o.valid_from IS NULL OR v_rel.valid_from IS NULL
                             THEN coalesce(o.valid_from, v_rel.valid_from)
                             ELSE least(o.valid_from, v_rel.valid_from) END,
           updated_at = now()
     WHERE o.id = v_rel.twin;
  END LOOP;
  SELECT coalesce(jsonb_object_agg(k.key, k.value || jsonb_build_object('after',
           jsonb_build_object('sources', to_jsonb(r.sources), 'valid_from', r.valid_from))),
         '{}'::jsonb)
    INTO v_kept
    FROM jsonb_each(v_kept) AS k(key, value) JOIN public.relations r ON r.id = k.key::uuid;

  DELETE FROM public.relations WHERE id = ANY (v_dropped);

  WITH moved AS (
    UPDATE public.relations r
       SET src_id = CASE WHEN r.src_kind = 'entity' AND r.src_id = p_absorbed
                         THEN p_survivor ELSE r.src_id END,
           dst_id = CASE WHEN r.dst_kind = 'entity' AND r.dst_id = p_absorbed
                         THEN p_survivor ELSE r.dst_id END,
           updated_at = now()
     WHERE (r.src_kind = 'entity' AND r.src_id = p_absorbed)
        OR (r.dst_kind = 'entity' AND r.dst_id = p_absorbed)
    RETURNING r.id)
  SELECT coalesce(array_agg(moved.id ORDER BY moved.id), '{}'::uuid[]) INTO v_moved FROM moved;

  v_attrs := v_keep.attrs;
  FOR v_key, v_val IN SELECT a.key, a.value FROM jsonb_each(v_gone.attrs) AS a LOOP
    IF NOT v_attrs ? v_key THEN
      v_changed := v_changed || jsonb_build_object(v_key,
                     jsonb_build_object('before', NULL, 'after', v_val));
      v_acts := v_acts || jsonb_build_object(v_key, public.value_act(p_absorbed, v_key));
      v_attrs := v_attrs || jsonb_build_object(v_key, v_val);
    ELSIF v_attrs->v_key->'v' = v_val->'v' THEN
      v_joined := jsonb_build_object('v', v_attrs->v_key->'v', 'src',
                    (v_attrs->v_key->'src') || coalesce(
                      (SELECT jsonb_agg(y.doc ORDER BY y.ord)
                         FROM jsonb_array_elements(v_val->'src') WITH ORDINALITY AS y(doc, ord)
                        WHERE NOT (v_attrs->v_key->'src') @> jsonb_build_array(y.doc)),
                      '[]'::jsonb));
      IF v_joined IS DISTINCT FROM v_attrs->v_key THEN
        v_changed := v_changed || jsonb_build_object(v_key,
                       jsonb_build_object('before', v_attrs->v_key, 'after', v_joined));
        v_attrs := v_attrs || jsonb_build_object(v_key, v_joined);
      END IF;
    END IF;
  END LOOP;

  -- The name of the absorbed entity, kept as a former name of the survivor. The documents of the
  -- absorbed row hold the name up, and the merge is the act that set the value. The name of the
  -- survivor in another case or spacing is no former name.
  IF p_keep_name AND public.name_key(v_gone.label) <> public.name_key(v_keep.label) THEN
    v_val := v_attrs->'former_names';
    v_list := CASE WHEN v_val IS NULL THEN '[]'::jsonb
                   WHEN jsonb_typeof(v_val->'v') = 'array' THEN v_val->'v'
                   ELSE jsonb_build_array(v_val->'v') END;
    IF NOT v_list @> jsonb_build_array(v_gone.label) THEN
      v_list := v_list || jsonb_build_array(v_gone.label);
    END IF;
    v_joined := jsonb_build_object('v', v_list, 'src',
                  coalesce(v_val->'src', '[]'::jsonb) || coalesce(
                    (SELECT jsonb_agg(to_jsonb(d) ORDER BY n)
                       FROM unnest(v_gone.sources) WITH ORDINALITY AS x(d, n)
                      WHERE NOT coalesce(v_val->'src', '[]'::jsonb) @> jsonb_build_array(d)),
                    '[]'::jsonb));
    IF v_joined IS DISTINCT FROM v_val THEN
      v_changed := v_changed || jsonb_build_object('former_names', jsonb_build_object(
                     'before', CASE WHEN v_changed ? 'former_names'
                                    THEN v_changed->'former_names'->'before' ELSE v_val END,
                     'after', v_joined));
      v_acts := v_acts || jsonb_build_object('former_names', p_act);
      v_attrs := v_attrs || jsonb_build_object('former_names', v_joined);
    END IF;
  END IF;

  IF v_changed <> '{}'::jsonb THEN
    UPDATE public.entities SET attrs = v_attrs, updated_at = now() WHERE id = p_survivor;
  END IF;

  -- An entity that the absorbed one absorbed before now resolves to the survivor.
  WITH moved AS (
    UPDATE public.entity_alias a SET survivor_id = p_survivor
     WHERE a.survivor_id = p_absorbed
    RETURNING a.absorbed_id)
  SELECT coalesce(array_agg(moved.absorbed_id ORDER BY moved.absorbed_id), '{}'::uuid[])
    INTO v_aliases FROM moved;

  -- The position is kept as the text of the geometry, which the restore reads back with no loss.
  -- The place on the graph is kept too, before the delete takes it.
  v_val := jsonb_build_object(
    'entity', (to_jsonb(v_gone) - 'geom') || jsonb_build_object('geom', v_gone.geom::text),
    'layout', (SELECT to_jsonb(l) FROM public.entity_layout l WHERE l.entity_id = p_absorbed),
    'relations', v_rels,
    'moved', to_jsonb(v_moved),
    'dropped', to_jsonb(v_dropped),
    'kept', v_kept,
    'survivor_attrs', v_changed,
    'acts', v_acts,
    'aliases', to_jsonb(v_aliases));

  DELETE FROM public.entities WHERE id = p_absorbed;
  INSERT INTO public.entity_alias (absorbed_id, survivor_id, merged_by)
  VALUES (p_absorbed, p_survivor, p_act);
  RETURN v_val;
END $$;

-- THE UNDO OF A MERGE. The absorbed row and its place come back from the copy, as they were.
-- Each relation that the merge moved goes back to it, and each relation that the merge removed
-- comes back while its two ends stand. Each relation and each value of the survivor that the
-- merge changed goes back, while it is still what the merge wrote. A later act stands: a relation
-- that a later act deleted stays deleted, and a value that a later act changed stays changed.
-- Only the last merge into a survivor can be undone, because a later merge wrote over what the
-- earlier one wrote. No role holds this step: it runs inside the promotion.
CREATE OR REPLACE FUNCTION restore_entity(p_absorbed uuid, p_survivor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_alias   public.entity_alias%ROWTYPE;
  v_copy    jsonb;
  v_target  uuid;
  v_attrs   jsonb;
  v_key     text;
  v_val     jsonb;
BEGIN
  -- The survivor is locked first, as the merge locks it, so a merge and an undo of one survivor
  -- wait for each other and never lock each other out.
  PERFORM 1 FROM public.entities e
   WHERE e.id = (SELECT a.survivor_id FROM public.entity_alias a WHERE a.absorbed_id = p_absorbed)
   FOR UPDATE;
  SELECT * INTO v_alias FROM public.entity_alias WHERE absorbed_id = p_absorbed FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no merge that stands absorbed the entity %', p_absorbed
      USING CONSTRAINT = 'merge_stands', HINT = 'absorbedId';
  END IF;
  SELECT m.prior_value, m.target_id INTO v_copy, v_target
    FROM public.proposals m WHERE m.id = v_alias.merged_by;
  IF v_alias.survivor_id <> v_target THEN
    RAISE EXCEPTION 'a later merge absorbed the survivor % into %: undo that merge first',
                    v_target, v_alias.survivor_id
      USING CONSTRAINT = 'merge_last', HINT = 'absorbedId';
  END IF;
  IF EXISTS (SELECT 1 FROM public.entity_alias x
              WHERE x.survivor_id = v_target AND x.merged_at > v_alias.merged_at) THEN
    RAISE EXCEPTION 'a later merge into the survivor % stands: undo that merge first', v_target
      USING CONSTRAINT = 'merge_last', HINT = 'absorbedId';
  END IF;
  IF p_survivor IS DISTINCT FROM v_target THEN
    RAISE EXCEPTION 'the undo names the survivor %, and the merge kept the entity %',
                    p_survivor, v_target
      USING CONSTRAINT = 'merge_survivor', HINT = 'absorbedId';
  END IF;
  SELECT e.attrs INTO v_attrs FROM public.entities e WHERE e.id = v_target;

  INSERT INTO public.entities
  -- A copy made before the method existed has no such key, and the record function gives NULL.
  SELECT * FROM jsonb_populate_record(NULL::public.entities,
    jsonb_build_object('geom_method', 'not_stated') || (v_copy->'entity'));
  IF jsonb_typeof(v_copy->'layout') = 'object' THEN
    INSERT INTO public.entity_layout
    SELECT * FROM jsonb_populate_record(NULL::public.entity_layout, v_copy->'layout');
  END IF;

  UPDATE public.relations r
     SET src_id = CASE WHEN o.src_kind = 'entity' AND o.src_id = p_absorbed
                        AND r.src_kind = 'entity' AND r.src_id = v_target
                       THEN p_absorbed ELSE r.src_id END,
         dst_id = CASE WHEN o.dst_kind = 'entity' AND o.dst_id = p_absorbed
                        AND r.dst_kind = 'entity' AND r.dst_id = v_target
                       THEN p_absorbed ELSE r.dst_id END,
         -- A relation that no later act changed is as it was, also in its day of change.
         updated_at = CASE WHEN (r.type, r.valid_from, r.valid_to, r.attrs, r.sources)
                                IS NOT DISTINCT FROM
                                (o.type, o.valid_from, o.valid_to, o.attrs, o.sources)
                           THEN o.updated_at ELSE now() END
    FROM jsonb_populate_recordset(NULL::public.relations, v_copy->'relations') AS o
   WHERE r.id = o.id
     AND o.id IN (SELECT x::uuid FROM jsonb_array_elements_text(v_copy->'moved') AS x);

  -- A later act that gave the twin its end date added its own documents, and they stay: the undo
  -- takes away only the documents that the merge added, and none that a later end date cites. A
  -- twin whose later end date is before its own first day keeps the first day of the merge, and
  -- with it the documents that hold that day up, so the undo leaves it as it is.
  UPDATE public.relations r
     SET sources = ARRAY(SELECT x.d FROM unnest(r.sources) WITH ORDINALITY AS x(d, n)
                          WHERE (k.value->'before'->'sources') @> to_jsonb(x.d)
                             OR NOT (k.value->'after'->'sources') @> to_jsonb(x.d)
                             OR x.d = ANY (c.cited)
                          ORDER BY x.n)::doc_id[],
         valid_from = (k.value->'before'->>'valid_from')::date,
         updated_at = now()
    FROM jsonb_each(coalesce(v_copy->'kept', '{}'::jsonb)) AS k(key, value)
   CROSS JOIN LATERAL (
     SELECT coalesce(array_agg(DISTINCT d.doc), '{}'::text[]) AS cited
       FROM public.proposals a, unnest(a.src::text[]) AS d(doc)
      WHERE a.op = 'update_relation' AND a.status = 'accepted'
        AND a.target_id = k.key::uuid
        AND (a.payload ? 'valid_to' OR a.payload ? 'type' OR a.payload ? 'add_source')) AS c
   WHERE r.id = k.key::uuid
     AND to_jsonb(r.sources) @> (k.value->'after'->'sources')
     AND NOT EXISTS (SELECT 1 FROM unnest(r.sources::text[]) AS y(d)
                      WHERE NOT (k.value->'after'->'sources') @> to_jsonb(y.d)
                        AND NOT y.d = ANY (c.cited))
     AND r.valid_from IS NOT DISTINCT FROM (k.value->'after'->>'valid_from')::date
     AND NOT coalesce(r.valid_to < (k.value->'before'->>'valid_from')::date, false);

  INSERT INTO public.relations
  SELECT o.* FROM jsonb_populate_recordset(NULL::public.relations, v_copy->'relations') AS o
   WHERE o.id IN (SELECT x::uuid FROM jsonb_array_elements_text(v_copy->'dropped') AS x)
     AND NOT EXISTS (SELECT 1 FROM public.relations x WHERE x.id = o.id)
     AND CASE WHEN o.src_kind = 'entity'
              THEN EXISTS (SELECT 1 FROM public.entities e WHERE e.id = o.src_id)
              ELSE EXISTS (SELECT 1 FROM public.relations x WHERE x.id = o.src_id) END
     AND CASE WHEN o.dst_kind = 'entity'
              THEN EXISTS (SELECT 1 FROM public.entities e WHERE e.id = o.dst_id)
              ELSE EXISTS (SELECT 1 FROM public.relations x WHERE x.id = o.dst_id) END;

  FOR v_key, v_val IN SELECT a.key, a.value FROM jsonb_each(v_copy->'survivor_attrs') AS a LOOP
    IF v_attrs->v_key IS NOT DISTINCT FROM v_val->'after' THEN
      v_attrs := CASE WHEN jsonb_typeof(v_val->'before') = 'object'
                      THEN v_attrs || jsonb_build_object(v_key, v_val->'before')
                      ELSE v_attrs - v_key END;
    END IF;
  END LOOP;
  UPDATE public.entities e SET attrs = v_attrs, updated_at = now()
   WHERE e.id = v_target AND e.attrs IS DISTINCT FROM v_attrs;

  UPDATE public.entity_alias a SET survivor_id = p_absorbed
   WHERE a.survivor_id = v_target
     AND a.absorbed_id IN (SELECT x::uuid FROM jsonb_array_elements_text(v_copy->'aliases') AS x);
  DELETE FROM public.entity_alias WHERE absorbed_id = p_absorbed;

  RETURN jsonb_build_object('merge', v_alias.merged_by);
END $$;

-- THE ENTITY THAT HOLDS AN ENTITY TODAY: the entity itself, or the entity that a join or a merge
-- absorbed it into. A later merge moves each alias to the new survivor, so one read is enough.
-- No role holds this step.
CREATE OR REPLACE FUNCTION joined_entity(p_id uuid) RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((SELECT a.survivor_id FROM public.entity_alias a WHERE a.absorbed_id = p_id),
                  p_id)
$$;

-- THE ACT THAT SET A VALUE OF A RELATION: the last accepted act that named the key on the
-- relation and that no removal took away, or else the act that made the relation. No role holds
-- this step.
CREATE OR REPLACE FUNCTION relation_value_act(p_relation uuid, p_key text) RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(
    (SELECT u.id FROM public.proposals u
      WHERE u.status = 'accepted' AND u.op = 'update_attrs' AND u.target_kind = 'relation'
        AND u.target_id = p_relation AND u.payload->'attrs' ? p_key
        AND NOT EXISTS (SELECT 1 FROM public.proposals x
                         WHERE x.op = 'remove_act' AND x.names[1] = u.id
                           AND x.status = 'accepted')
      ORDER BY u.decided_at DESC, u.id DESC LIMIT 1),
    (SELECT r.promoted_from FROM public.relations r WHERE r.id = p_relation))
$$;

-- A DOCUMENT THAT ANOTHER ACT OF A RELATION STILL CITES: the act that made the relation, or an
-- accepted act on it that no removal took away, other than p_except. Its source, its sources or
-- its passage counts. No role holds this step.
CREATE OR REPLACE FUNCTION relation_doc_cited(p_relation uuid, p_doc text, p_except uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.proposals u
     WHERE u.status = 'accepted' AND u.id <> p_except
       AND ((u.op = 'create_relation' AND u.id = p_relation)
            OR (u.op IN ('update_relation', 'update_attrs') AND u.target_kind = 'relation'
                AND u.target_id = p_relation
                AND NOT (u.op = 'update_relation' AND u.payload ? 'remove_source')))
       AND NOT EXISTS (SELECT 1 FROM public.proposals x
                        WHERE x.op = 'remove_act' AND x.names[1] = u.id
                          AND x.status = 'accepted')
       AND (p_doc = ANY (u.src::text[])
            OR (jsonb_typeof(u.payload->'sources') = 'array'
                AND u.payload->'sources' @> jsonb_build_array(p_doc))
            OR EXISTS (SELECT 1 FROM public.citation c
                        WHERE c.claim_id = u.id AND c.doc_id = p_doc)))
$$;

-- THE REMOVAL OF AN ACCEPTED ACT (ADR 0035, ADR 0038). An accepted act is frozen, so the act
-- `remove_act` takes away what it wrote, and the ledger keeps both acts. These acts can be
-- removed:
-- - a new relation (`create_relation`): the relation row leaves the graph, as a delete of the
--   relation does, and the copy keeps the row. A relation that is an end of another relation
--   stays. A relation that an act in the queue names stays: that act is decided first. Each
--   later act on the relation leaves the count with it (public.removed_act).
-- - a change of the values of an entity or of a relation (`update_attrs`): each value that the
--   act set goes back to the value before the act, or leaves the row when it had none. The act
--   must still be the last act that set each of its values: a later act wrote over it, and that
--   act is removed first. When a join absorbed the entity, the values are on the entity that
--   stays. A removal of one value of a list is an `update_attrs` act too, so its removal puts the
--   list back.
-- - a change of the name of an entity (`update_entity` with a label only): the name and the row
--   sources go back to the copy, when the act still gave the name that stands.
-- - a start, an end or a source of a relation (`update_relation`): the start or the end goes back
--   to the copy, when the act still gave the date that stands. Each document that the act added
--   leaves the row sources, unless another act of the relation that stands still cites it, and
--   the relation keeps a source. The removal of a removed source puts the document back. A change
--   of the type is refused: the operator decides it.
-- - a figure (`create_observation`): its row leaves the record, and the copy keeps the row.
-- Each other act is refused: a merge is undone by the operator, and an entity leaves through a
-- join or a delete. The removal locks the removed act. Two removals of one act thus wait for each
-- other, and the unique index refuses the second one. The answer is the copy of what the removal
-- took away. No role holds this step: it runs inside the promotion.
CREATE OR REPLACE FUNCTION remove_accepted_act(p_removal uuid, p_act uuid, p_target_kind text,
                                               p_target uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  r       public.proposals%ROWTYPE;
  v_kind  text;
  v_id    uuid;
  v_row   jsonb;
  v_uses  bigint;
  v_attrs jsonb;
  v_was   jsonb := '{}'::jsonb;
  v_back  jsonb := '{}'::jsonb;
  v_key   text;
  v_col   text;
  v_docs  text[];
  v_gone  text[] := '{}';
  v_doc   text;
BEGIN
  SELECT * INTO r FROM public.proposals WHERE id = p_act FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the record holds no act %', p_act
      USING CONSTRAINT = 'proposal_exists', HINT = 'actId';
  END IF;
  IF r.status <> 'accepted' THEN
    RAISE EXCEPTION 'the act % is %, and only an accepted act is removed: reject an act that '
                    'waits', p_act, r.status
      USING CONSTRAINT = 'remove_accepted', HINT = 'actId';
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals x
              WHERE x.op = 'remove_act' AND x.names[1] = p_act AND x.status = 'accepted'
                AND x.id <> p_removal) THEN
    RAISE EXCEPTION 'the act % is removed already', p_act
      USING CONSTRAINT = 'remove_once', HINT = 'actId';
  END IF;
  IF r.op = 'create_relation' THEN
    v_kind := 'relation';
    v_id := r.id;
  ELSIF r.op = 'update_attrs' AND r.target_kind = 'entity' THEN
    v_kind := 'entity';
    v_id := public.joined_entity(r.target_id);
  ELSIF r.op = 'update_attrs' AND r.target_kind = 'relation' THEN
    v_kind := 'relation';
    v_id := r.target_id;
  ELSIF r.op = 'update_entity' AND r.payload - 'label' = '{}'::jsonb THEN
    v_kind := 'entity';
    v_id := public.joined_entity(r.target_id);
  ELSIF r.op = 'update_relation'
        AND r.payload ?| ARRAY['valid_to', 'valid_from', 'add_source', 'remove_source'] THEN
    v_kind := 'relation';
    v_id := r.target_id;
  ELSIF r.op = 'create_observation' THEN
    -- A figure is neither an entity nor a relation: the removal has no target.
    v_kind := NULL;
    v_id := NULL;
  ELSE
    RAISE EXCEPTION 'the act % is a % act, and only a new relation, a change of the values, a '
                    'change of the name of an entity, a start, an end or a source of a '
                    'relation, or a figure is removed', p_act, r.op
      USING CONSTRAINT = 'remove_kind', HINT = 'actId';
  END IF;
  IF (p_target_kind, p_target) IS DISTINCT FROM (v_kind, v_id) THEN
    RAISE EXCEPTION 'the removal targets % %, and the act % wrote % %', p_target_kind, p_target,
                    p_act, v_kind, v_id
      USING CONSTRAINT = 'remove_target', HINT = 'actId';
  END IF;

  -- A FIGURE: its one row names the act that made it, and it leaves the record.
  IF r.op = 'create_observation' THEN
    SELECT to_jsonb(o) INTO v_row FROM public.observation o WHERE o.mapping_id = r.id FOR UPDATE;
    IF v_row IS NULL THEN
      RAISE EXCEPTION 'the figure of the act % is not in the record, and nothing is left to remove',
                      p_act
        USING CONSTRAINT = 'target_exists', HINT = 'actId';
    END IF;
    DELETE FROM public.observation WHERE mapping_id = r.id;
    RETURN v_row;
  END IF;

  IF r.op = 'create_relation' THEN
    SELECT to_jsonb(x) INTO v_row FROM public.relations x WHERE x.id = v_id FOR UPDATE;
    IF v_row IS NULL THEN
      RAISE EXCEPTION 'the relation of the act % is not in the graph: a delete or a merge took '
                      'it away already, and nothing is left to remove', p_act
        USING CONSTRAINT = 'target_exists', HINT = 'actId';
    END IF;
    SELECT count(*) INTO v_uses FROM public.relations x
     WHERE (x.src_kind = 'relation' AND x.src_id = v_id)
        OR (x.dst_kind = 'relation' AND x.dst_id = v_id);
    IF v_uses > 0 THEN
      RAISE EXCEPTION 'the relation is an end of % other %, and it stays: remove those first',
                      v_uses, CASE WHEN v_uses = 1 THEN 'relation' ELSE 'relations' END
        USING CONSTRAINT = 'endpoint_free', HINT = 'actId';
    END IF;
    IF EXISTS (SELECT 1 FROM public.proposals o
                WHERE o.status = 'pending' AND o.op <> 'remove_act'
                  AND ((o.target_kind = 'relation' AND o.target_id = v_id)
                       OR v_id = ANY (o.names)
                       OR v_id IN (SELECT x::uuid
                                     FROM unnest(ARRAY[o.payload->>'src_id',
                                                       o.payload->>'dst_id']) AS x
                                    WHERE pg_input_is_valid(x, 'uuid')))) THEN
      RAISE EXCEPTION 'an act in the queue names the relation: decide that act first, and then '
                      'remove the relation'
        USING CONSTRAINT = 'remove_named_free', HINT = 'actId';
    END IF;
    DELETE FROM public.relations WHERE id = v_id;
    -- The same copy as a delete of the relation, so each read of the ends of a deleted relation
    -- reads it.
    RETURN v_row;
  END IF;

  IF v_kind = 'entity' THEN
    SELECT to_jsonb(e) INTO v_row FROM public.entities e WHERE e.id = v_id FOR UPDATE;
  ELSE
    SELECT to_jsonb(x) INTO v_row FROM public.relations x WHERE x.id = v_id FOR UPDATE;
  END IF;
  IF v_row IS NULL THEN
    RAISE EXCEPTION 'the % of the act % is not in the graph: a delete took it away already, and '
                    'nothing is left to remove', v_kind, p_act
      USING CONSTRAINT = 'target_exists', HINT = 'actId';
  END IF;

  -- THE NAME OF AN ENTITY.
  IF r.op = 'update_entity' THEN
    IF v_row->>'label' IS DISTINCT FROM r.payload->>'label'
       OR EXISTS (SELECT 1 FROM public.proposals u
                   WHERE u.status = 'accepted' AND u.op = 'update_entity'
                     AND u.target_kind = 'entity' AND u.payload ? 'label' AND u.id <> r.id
                     AND public.joined_entity(u.target_id) = v_id
                     AND (u.decided_at, u.id) > (r.decided_at, r.id)
                     AND NOT EXISTS (SELECT 1 FROM public.proposals x
                                      WHERE x.op = 'remove_act' AND x.names[1] = u.id
                                        AND x.status = 'accepted')) THEN
      RAISE EXCEPTION 'a later act gave the entity its name: remove that act first'
        USING CONSTRAINT = 'remove_last_value', HINT = 'actId';
    END IF;
    UPDATE public.entities
       SET label = r.prior_value->>'label',
           sources = ARRAY(SELECT jsonb_array_elements_text(r.prior_value->'sources'))::doc_id[],
           updated_at = now()
     WHERE id = v_id;
    RETURN jsonb_build_object('label', v_row->'label', 'sources', v_row->'sources');
  END IF;

  -- A START, AN END OR A SOURCE OF A RELATION.
  IF r.op = 'update_relation' THEN
    IF r.payload ? 'remove_source' THEN
      IF NOT (v_row->'sources') @> jsonb_build_array(r.payload->>'remove_source') THEN
        UPDATE public.relations x
           SET sources = x.sources || (r.payload->>'remove_source')::doc_id, updated_at = now()
         WHERE x.id = v_id;
      END IF;
      RETURN jsonb_build_object('sources', v_row->'sources');
    END IF;
    v_col := CASE WHEN r.payload ? 'valid_to' THEN 'valid_to'
                  WHEN r.payload ? 'valid_from' THEN 'valid_from' END;
    IF v_col IS NOT NULL
       AND (v_row->>v_col IS DISTINCT FROM r.payload->>v_col
            OR EXISTS (SELECT 1 FROM public.proposals u
                        WHERE u.status = 'accepted' AND u.op = 'update_relation'
                          AND u.target_kind = 'relation' AND u.target_id = v_id
                          AND u.payload ? v_col AND u.id <> r.id
                          AND (u.decided_at, u.id) > (r.decided_at, r.id)
                          AND NOT EXISTS (SELECT 1 FROM public.proposals x
                                           WHERE x.op = 'remove_act' AND x.names[1] = u.id
                                             AND x.status = 'accepted'))) THEN
      RAISE EXCEPTION 'a later act set the % of the relation: remove that act first',
                      CASE v_col WHEN 'valid_to' THEN 'end' ELSE 'start' END
        USING CONSTRAINT = 'remove_last_value', HINT = 'actId';
    END IF;
    -- The documents that the act added to the row, and that no other act that stands cites.
    SELECT array_agg(d.doc) INTO v_docs
      FROM (SELECT x.doc FROM unnest(r.src::text[]) AS x(doc)
            UNION SELECT c.doc_id::text FROM public.citation c WHERE c.claim_id = r.id) AS d
     WHERE NOT coalesce(r.prior_value->'sources', '[]'::jsonb) @> jsonb_build_array(d.doc);
    FOREACH v_doc IN ARRAY coalesce(v_docs, '{}') LOOP
      IF NOT public.relation_doc_cited(v_id, v_doc, r.id) THEN
        v_gone := v_gone || v_doc;
      END IF;
    END LOOP;
    -- A relation keeps a source.
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_row->'sources') AS s(doc)
                    WHERE NOT s.doc = ANY (v_gone)) THEN
      v_gone := '{}';
    END IF;
    UPDATE public.relations x
       SET valid_to = CASE WHEN v_col = 'valid_to'
                           THEN (r.prior_value->>'valid_to')::date ELSE x.valid_to END,
           valid_from = CASE WHEN v_col = 'valid_from'
                             THEN (r.prior_value->>'valid_from')::date ELSE x.valid_from END,
           sources = ARRAY(SELECT s.doc FROM unnest(x.sources) WITH ORDINALITY AS s(doc, n)
                            WHERE NOT s.doc::text = ANY (v_gone) ORDER BY s.n)::doc_id[],
           updated_at = now()
     WHERE x.id = v_id;
    RETURN jsonb_build_object('sources', v_row->'sources')
           || CASE WHEN v_col IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object(v_col, v_row->v_col) END;
  END IF;

  -- THE VALUES OF AN ENTITY OR OF A RELATION.
  v_attrs := v_row->'attrs';
  FOR v_key IN SELECT k FROM jsonb_object_keys(coalesce(r.payload->'attrs', '{}'::jsonb)) AS k
                ORDER BY k LOOP
    IF (CASE WHEN v_kind = 'entity' THEN public.value_act(v_id, v_key)
             ELSE public.relation_value_act(v_id, v_key) END) IS DISTINCT FROM p_act THEN
      RAISE EXCEPTION 'a later act set the value "%" of the %: remove that act first', v_key,
                      v_kind
        USING CONSTRAINT = 'remove_last_value', HINT = 'actId';
    END IF;
    IF v_attrs ? v_key THEN
      v_was := v_was || jsonb_build_object(v_key, v_attrs->v_key);
    END IF;
    IF r.prior_value ? v_key THEN
      v_back := v_back || jsonb_build_object(v_key, r.prior_value->v_key);
    END IF;
    v_attrs := v_attrs - v_key;
  END LOOP;
  IF v_kind = 'entity' THEN
    UPDATE public.entities SET attrs = v_attrs || v_back, updated_at = now() WHERE id = v_id;
  ELSE
    UPDATE public.relations SET attrs = v_attrs || v_back, updated_at = now() WHERE id = v_id;
  END IF;
  RETURN jsonb_build_object('attrs', v_was, 'restored', v_back);
END $$;


-- THE STEP THAT WRITES THE EVIDENTIARY LAYER. No role holds it: it runs inside the doors below,
-- which are owned by the same role. It encodes no rule about WHO may decide. The mode says how
-- the operator decided: one unit, or a group action. The act that the operator signs is no
-- decision on the queue, and it has no mode.
DROP FUNCTION IF EXISTS apply_proposal_as(uuid, text, text, text);
CREATE OR REPLACE FUNCTION apply_proposal_as(p_id uuid, p_decided_by text, p_mode text,
                                             p_origin text, p_reason text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  p       public.proposals%ROWTYPE;
  v_id    uuid;
  v_old   jsonb;
  v_prior jsonb;
  v_attrs jsonb;
  v_type  text;
  v_uses  bigint;
  v_kind  text;
  v_keys  text[];
  v_key   text;
  v_row   boolean;
  v_twin  public.proposals%ROWTYPE;
  v_cite  public.citation%ROWTYPE;
  v_span  text;
  v_rep   text;
  v_par   text;
  v_space text;
BEGIN
  IF p_decided_by IS NULL OR btrim(p_decided_by, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a decision names who took it' USING CONSTRAINT = 'decision_named';
  END IF;

  -- FOR UPDATE closes the concurrent replay; the status test closes the serial one. #17 (a).
  SELECT * INTO p FROM public.proposals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the record holds no act %', p_id USING CONSTRAINT = 'proposal_exists';
  END IF;
  IF p.status <> 'pending' THEN
    RAISE EXCEPTION 'the act % is % already, and a decided act is frozen', p_id, p.status
      USING CONSTRAINT = 'proposal_pending';
  END IF;

  -- ---------------------------------------------------------------------------- creations --
  IF p.op = 'create_entity' THEN
    -- #93: an unrecognised word never refuses the row. It lands as `unknown` and survives
    -- beside it, so WHERE type = 'unknown' is a sorted worklist.
    SELECT t.key INTO v_type FROM public.entity_type t
      WHERE t.key = p.payload->>'type' AND NOT t.retired;
    -- S2: the row-level list backs label, type and geom, and never whatever an attribute's own
    -- src cites. payload.sources is the act's own citation for those columns; a candidate that
    -- gives none (no agent proposes a create today, #25) keeps the wider p.src, as before.
    -- The new row takes the identifier of its act, so an act of the same batch that names it
    -- before the promotion names the row that the promotion makes.
    INSERT INTO public.entities
      (id, type, proposed_type, label, geom, geom_method, attrs, sources, promoted_from)
    VALUES (
      p.id,
      coalesce(v_type, 'unknown'),
      CASE WHEN v_type IS NULL THEN p.payload->>'type' END,
      p.payload->>'label',
      CASE WHEN p.payload ? 'geom'
           THEN public.ST_SetSRID(public.ST_GeomFromGeoJSON(p.payload->'geom'), 4326) END,
      coalesce(p.payload->>'geom_method', 'not_stated'),
      coalesce(p.payload->'attrs', '{}'::jsonb),
      CASE WHEN p.payload ? 'sources'
           THEN ARRAY(SELECT jsonb_array_elements_text(p.payload->'sources'))::doc_id[]
           ELSE p.src END,
      p.id)
    RETURNING id INTO v_id;

  ELSIF p.op = 'create_relation' THEN
    -- The same fallback as create_entity: a word that is not a live type lands as `unknown`,
    -- and the word survives beside it. S2, the same split as create_entity above.
    SELECT t.key INTO v_type FROM public.relation_type t
      WHERE t.key = p.payload->>'type' AND NOT t.retired;
    INSERT INTO public.relations
      (id, type, proposed_type, src_kind, src_id, dst_kind, dst_id, valid_from, valid_to, attrs,
       sources, promoted_from)
    VALUES (
      p.id,
      coalesce(v_type, 'unknown'),
      CASE WHEN v_type IS NULL THEN p.payload->>'type' END,
      coalesce(p.payload->>'src_kind','entity'), (p.payload->>'src_id')::uuid,
      coalesce(p.payload->>'dst_kind','entity'), (p.payload->>'dst_id')::uuid,
      (p.payload->>'valid_from')::date, (p.payload->>'valid_to')::date,
      coalesce(p.payload->'attrs', '{}'::jsonb),
      CASE WHEN p.payload ? 'sources'
           THEN ARRAY(SELECT jsonb_array_elements_text(p.payload->'sources'))::doc_id[]
           ELSE p.src END,
      p.id)
    RETURNING id INTO v_id;

  -- ----------------------------------------------------------- dates and type of a relation --
  -- S2: the row-level list backs the dates, so the documents of the act join the documents of
  -- the relation, and no document of the old row is lost.
  ELSIF p.op = 'update_relation' AND p.payload ? 'type' THEN
    PERFORM 1 FROM public.relations r WHERE r.id = p.target_id FOR UPDATE;
    -- The lock of the open-relation rule, with the new type: a concurrent create of an open
    -- restricted_by relation for the same ends waits for this act, or this act waits for it.
    PERFORM pg_advisory_xact_lock(hashtextextended(
      'restricted_by|' || r.src_kind || '|' || r.src_id::text
                       || '|' || r.dst_kind || '|' || r.dst_id::text, 0))
       FROM public.relations r WHERE r.id = p.target_id;
    PERFORM public.check_relation_retype(p.target_id);
    SELECT jsonb_build_object('type', r.type, 'sources', to_jsonb(r.sources)) INTO v_prior
      FROM public.relations r WHERE r.id = p.target_id;
    UPDATE public.relations r
       SET type       = p.payload->>'type',
           sources    = r.sources || ARRAY(SELECT x.d FROM unnest(p.src) WITH ORDINALITY AS x(d, n)
                                            WHERE NOT x.d = ANY (r.sources)
                                            GROUP BY x.d ORDER BY min(x.n)),
           updated_at = now()
     WHERE r.id = p.target_id;
    v_id := p.target_id;

  ELSIF p.op = 'update_relation' AND p.payload ? 'add_source' THEN
    PERFORM 1 FROM public.relations r WHERE r.id = p.target_id FOR UPDATE;
    IF NOT public.relation_adds_citation(
             p.target_id,
             (SELECT coalesce(jsonb_agg(jsonb_build_object('document', c.doc_id,
                'text_extractor', c.text_extractor, 'page', c.page, 'start', c.start,
                'end', c."end")), '[]'::jsonb) FROM public.citation c WHERE c.claim_id = p.id),
             p.id) THEN
      PERFORM public.check_relation_add_source(p.target_id, p.src::text[]);
    END IF;
    SELECT jsonb_build_object('sources', to_jsonb(r.sources)) INTO v_prior
      FROM public.relations r WHERE r.id = p.target_id;
    UPDATE public.relations r
       SET sources    = r.sources || ARRAY(SELECT x.d FROM unnest(p.src) WITH ORDINALITY AS x(d, n)
                                            WHERE NOT x.d = ANY (r.sources)
                                            GROUP BY x.d ORDER BY min(x.n)),
           updated_at = now()
     WHERE r.id = p.target_id;
    v_id := p.target_id;

  ELSIF p.op = 'update_relation' AND p.payload ? 'valid_from' THEN
    PERFORM 1 FROM public.relations r WHERE r.id = p.target_id FOR UPDATE;
    PERFORM public.check_relation_start(p.target_id, (p.payload->>'valid_from')::date);
    SELECT jsonb_build_object('valid_from', NULL, 'sources', to_jsonb(r.sources)) INTO v_prior
      FROM public.relations r WHERE r.id = p.target_id;
    UPDATE public.relations r
       SET valid_from = (p.payload->>'valid_from')::date,
           sources    = r.sources || ARRAY(SELECT x.d FROM unnest(p.src) WITH ORDINALITY AS x(d, n)
                                            WHERE NOT x.d = ANY (r.sources)
                                            GROUP BY x.d ORDER BY min(x.n)),
           updated_at = now()
     WHERE r.id = p.target_id;
    v_id := p.target_id;

  ELSIF p.op = 'update_relation' AND p.payload ? 'valid_to' THEN
    PERFORM 1 FROM public.relations r WHERE r.id = p.target_id FOR UPDATE;
    PERFORM public.check_relation_close(p.target_id, (p.payload->>'valid_to')::date);
    SELECT jsonb_build_object('valid_to', NULL, 'sources', to_jsonb(r.sources)) INTO v_prior
      FROM public.relations r WHERE r.id = p.target_id;
    UPDATE public.relations r
       SET valid_to   = (p.payload->>'valid_to')::date,
           sources    = r.sources || ARRAY(SELECT x.d FROM unnest(p.src) WITH ORDINALITY AS x(d, n)
                                            WHERE NOT x.d = ANY (r.sources)
                                            GROUP BY x.d ORDER BY min(x.n)),
           updated_at = now()
     WHERE r.id = p.target_id;
    v_id := p.target_id;

  -- A SOURCE LEAVES A RELATION (ai_remove_source). The relation keeps at least one source, and a
  -- start or an end keeps a document of its act. The copy is the list before.
  ELSIF p.op = 'update_relation' AND p.payload ? 'remove_source' THEN
    SELECT to_jsonb(r.sources) INTO v_old FROM public.relations r WHERE r.id = p.target_id
       FOR UPDATE;
    IF v_old IS NULL THEN
      RAISE EXCEPTION 'the target % does not exist, and nothing was applied', p.target_id
        USING CONSTRAINT = 'target_exists', HINT = 'targetId';
    END IF;
    IF NOT v_old @> jsonb_build_array(p.payload->>'remove_source') THEN
      RAISE EXCEPTION 'the relation does not cite the document %', p.payload->>'remove_source'
        USING CONSTRAINT = 'source_held', HINT = 'document';
    END IF;
    IF jsonb_array_length(v_old) = 1 THEN
      RAISE EXCEPTION 'the document % is the one source of the relation, and a relation keeps a '
                      'source: remove the relation with remove_act', p.payload->>'remove_source'
        USING CONSTRAINT = 'source_last', HINT = 'document';
    END IF;
    IF EXISTS (SELECT 1 FROM public.proposals b
                WHERE b.status = 'accepted' AND b.op = 'update_relation'
                  AND b.target_kind = 'relation' AND b.target_id = p.target_id
                  AND b.payload ?| ARRAY['valid_from', 'valid_to']
                  AND (p.payload->>'remove_source') = ANY (b.src::text[])
                  AND NOT EXISTS (SELECT 1 FROM public.proposals x
                                   WHERE x.op = 'remove_act' AND x.names[1] = b.id
                                     AND x.status = 'accepted')
                  AND NOT EXISTS (SELECT 1 FROM unnest(b.src::text[]) AS d(doc)
                                   WHERE d.doc <> (p.payload->>'remove_source')
                                     AND v_old @> jsonb_build_array(d.doc))) THEN
      RAISE EXCEPTION 'the document % is the one source of the start or the end of the relation: '
                      'remove that act first', p.payload->>'remove_source'
        USING CONSTRAINT = 'source_of_bound', HINT = 'document';
    END IF;
    v_prior := jsonb_build_object('sources', v_old);
    UPDATE public.relations r
       SET sources = array_remove(r.sources, (p.payload->>'remove_source')::doc_id),
           updated_at = now()
     WHERE r.id = p.target_id;
    v_id := p.target_id;

  -- A VALUE LEAVES A LIST (ai_remove_value). Each copy of the value leaves, and the other values
  -- keep their order. The src stays: it is one list for all the values, and it links no value to
  -- one document. A list with no value left leaves the entity. A relation loses the value of one
  -- of its keys in the same way (migration 0104), and the relation stays.
  ELSIF p.op = 'update_attrs' AND p.payload ? 'remove_value' THEN
    IF p.target_kind = 'entity'
      THEN SELECT attrs INTO v_old FROM public.entities  WHERE id = p.target_id FOR UPDATE;
      ELSE SELECT attrs INTO v_old FROM public.relations WHERE id = p.target_id FOR UPDATE;
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'the target % does not exist, and nothing was applied', p.target_id
        USING CONSTRAINT = 'target_exists', HINT = 'targetId';
    END IF;
    SELECT k INTO v_key FROM jsonb_object_keys(p.payload->'attrs') AS k;
    v_attrs := public.list_without(v_old->v_key, p.payload->'attrs'->v_key->'v');
    v_prior := jsonb_build_object(v_key, v_old->v_key);
    v_attrs := CASE WHEN v_attrs IS NULL THEN v_old - v_key
                    ELSE v_old || jsonb_build_object(v_key, v_attrs) END;
    IF p.target_kind = 'entity' THEN
      UPDATE public.entities  SET attrs = v_attrs, updated_at = now() WHERE id = p.target_id;
    ELSE
      UPDATE public.relations SET attrs = v_attrs, updated_at = now() WHERE id = p.target_id;
    END IF;
    v_id := p.target_id;

  -- ------------------------------------------------------------------------------ updates --
  ELSIF p.op IN ('update_attrs','update_relation') THEN
    IF p.target_kind = 'entity'
      THEN SELECT attrs INTO v_old FROM public.entities  WHERE id = p.target_id FOR UPDATE;
      ELSE SELECT attrs INTO v_old FROM public.relations WHERE id = p.target_id FOR UPDATE;
    END IF;
    -- #17 (c): a promotion that applies nothing must not commit as a success.
    IF NOT FOUND THEN
      RAISE EXCEPTION 'the target % does not exist, and nothing was applied', p.target_id
        USING CONSTRAINT = 'target_exists', HINT = 'targetId';
    END IF;

    -- S2: the src of an attribute backs that one value alone. A changed value cites the sources
    -- of the act alone, and prior_value keeps the old claim. A kept value keeps each document it
    -- already cites, and then adds the new ones, so no act loses a corroboration. jsonb equality
    -- reads 41200.0 as 41200, and the record compares the code of a jurisdiction (migration 0079).
    -- A history key or a list of names of an entity is the exception: history_value adds to it,
    -- and a value leaves it only through its own act (ai_remove_value).
    SELECT jsonb_object_agg(n.k,
             CASE WHEN p.target_kind = 'entity' AND v_old ? n.k
                       AND n.k IN ('mmsi_history', 'call_sign', 'aliases', 'former_names',
                                   'flag_history')
                  THEN public.history_value(v_old->n.k, n.val)
                  WHEN v_old ? n.k AND v_old->n.k->'v' = n.val->'v'
                  THEN jsonb_build_object('v', n.val->'v', 'src',
                         (v_old->n.k->'src') || coalesce(
                           (SELECT jsonb_agg(y.doc ORDER BY y.ord)
                              FROM jsonb_array_elements(n.val->'src') WITH ORDINALITY AS y(doc, ord)
                             WHERE NOT (v_old->n.k->'src') @> jsonb_build_array(y.doc)),
                           '[]'::jsonb))
                  ELSE n.val END)
      INTO v_attrs
      FROM jsonb_each(CASE WHEN p.target_kind = 'entity'
                           THEN public.coded_jurisdiction(coalesce(p.payload->'attrs','{}'::jsonb))
                           ELSE coalesce(p.payload->'attrs','{}'::jsonb) END) AS n(k, val);

    -- ONLY THE KEYS THE ACT NAMED. A whole-row copy would freeze and republish every other
    -- key, and api.proposal publishes the copy.
    SELECT jsonb_object_agg(ok.k, v_old -> ok.k) INTO v_prior
      FROM jsonb_object_keys(coalesce(p.payload->'attrs','{}'::jsonb)) AS ok(k)
     WHERE v_old ? ok.k;

    IF p.target_kind = 'entity' THEN
      UPDATE public.entities
         SET attrs = attrs || coalesce(v_attrs,'{}'::jsonb), updated_at = now()
       WHERE id = p.target_id;
    ELSE
      UPDATE public.relations
         SET attrs = attrs || coalesce(v_attrs,'{}'::jsonb), updated_at = now()
       WHERE id = p.target_id;
    END IF;
    -- The row-level `sources` list is NOT extended here. It backs the typed columns outside
    -- `attrs`: label, type and geom on an entity; type, both endpoints and valid_from/valid_to
    -- on a relation. An attribute's own `src` backs that one value alone.
    v_id := p.target_id;

  -- ------------------------------------------------------------------------ name and type --
  ELSIF p.op = 'update_entity' THEN
    SELECT to_jsonb(e) INTO v_old FROM public.entities e WHERE id = p.target_id FOR UPDATE;
    IF v_old IS NULL THEN
      RAISE EXCEPTION 'the target % does not exist, and nothing was applied', p.target_id
        USING CONSTRAINT = 'target_exists', HINT = 'targetId';
    END IF;

    SELECT t.key INTO v_type FROM public.entity_type t
      WHERE t.key = p.payload->>'type' AND NOT t.retired;

    v_prior := jsonb_build_object('sources', v_old->'sources');
    IF p.payload ? 'label' THEN
      v_prior := v_prior || jsonb_build_object('label', v_old->'label');
    END IF;
    IF p.payload ? 'type' THEN
      v_prior := v_prior || jsonb_build_object('type', v_old->'type',
                                               'proposed_type', v_old->'proposed_type');
    END IF;
    -- P4: the old geometry stays in the history. NULL says that the entity had no place.
    IF p.payload ? 'geom' THEN
      v_prior := v_prior || jsonb_build_object('geom',
        (SELECT public.ST_AsGeoJSON(e.geom)::jsonb FROM public.entities e WHERE e.id = p.target_id),
        'geom_method', v_old->'geom_method');
    END IF;

    UPDATE public.entities e
       SET label         = coalesce(p.payload->>'label', e.label),
           type          = CASE WHEN p.payload ? 'type'
                                THEN coalesce(v_type, 'unknown') ELSE e.type END,
           proposed_type = CASE WHEN NOT p.payload ? 'type' THEN e.proposed_type
                                WHEN v_type IS NULL THEN p.payload->>'type' END,
           -- A geom of JSON null clears the place: the parse of a null gives NULL.
           geom          = CASE WHEN p.payload ? 'geom'
                                THEN public.ST_SetSRID(public.ST_GeomFromGeoJSON(
                                       nullif(p.payload->'geom', 'null'::jsonb)), 4326)
                                ELSE e.geom END,
           -- The method belongs to the place: a new place brings the method that found it. The
           -- same place with `not_stated` keeps the method it holds, so a repeat of a place with
           -- no method never takes a stated method away.
           geom_method   = CASE WHEN NOT p.payload ? 'geom' THEN e.geom_method
                                WHEN jsonb_typeof(p.payload->'geom') = 'null' THEN 'not_stated'
                                WHEN coalesce(p.payload->>'geom_method', 'not_stated') = 'not_stated'
                                 AND public.ST_Equals(e.geom, public.ST_SetSRID(
                                       public.ST_GeomFromGeoJSON(p.payload->'geom'), 4326))
                                THEN e.geom_method
                                ELSE coalesce(p.payload->>'geom_method', 'not_stated') END,
           -- The row-level list backs the name, the type and the location together, so an
           -- act that changes one of them replaces the whole list with its own sources.
           sources       = p.src,
           updated_at    = now()
     WHERE e.id = p.target_id
       AND (e.label, e.type, e.proposed_type, e.geom::text, e.geom_method) IS DISTINCT FROM
           (coalesce(p.payload->>'label', e.label),
            CASE WHEN p.payload ? 'type' THEN coalesce(v_type, 'unknown') ELSE e.type END,
            CASE WHEN NOT p.payload ? 'type' THEN e.proposed_type
                 WHEN v_type IS NULL THEN p.payload->>'type' END,
            CASE WHEN p.payload ? 'geom'
                 THEN public.ST_SetSRID(public.ST_GeomFromGeoJSON(
                        nullif(p.payload->'geom', 'null'::jsonb)), 4326)::text
                 ELSE e.geom::text END,
            CASE WHEN NOT p.payload ? 'geom' THEN e.geom_method
                 WHEN jsonb_typeof(p.payload->'geom') = 'null' THEN 'not_stated'
                 WHEN coalesce(p.payload->>'geom_method', 'not_stated') = 'not_stated'
                  AND public.ST_Equals(e.geom, public.ST_SetSRID(
                        public.ST_GeomFromGeoJSON(p.payload->'geom'), 4326))
                 THEN e.geom_method
                 ELSE coalesce(p.payload->>'geom_method', 'not_stated') END);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'the act changes neither the name, the type nor the geometry of the entity, '
                      'and nothing was applied'
        USING CONSTRAINT = 'act_changes_something';
    END IF;
    v_id := p.target_id;

  -- ------------------------------------------------------------------------------ deletes --
  ELSIF p.op IN ('delete_entity','delete_relation') THEN
    IF p.target_kind = 'entity' THEN
      SELECT to_jsonb(e) INTO v_prior FROM public.entities e WHERE id = p.target_id FOR UPDATE;
      IF v_prior IS NULL THEN
        RAISE EXCEPTION 'the target % does not exist, and nothing was applied', p.target_id
          USING CONSTRAINT = 'target_exists', HINT = 'targetId';
      END IF;
      SELECT count(*) INTO v_uses FROM public.relations r
       WHERE (r.src_kind = 'entity' AND r.src_id = p.target_id)
          OR (r.dst_kind = 'entity' AND r.dst_id = p.target_id);
      IF v_uses > 0 THEN
        RAISE EXCEPTION 'the entity is an endpoint of % %, and it is not deleted. Delete each of '
                        'those relations first, and then delete the entity again',
                        v_uses, CASE WHEN v_uses = 1 THEN 'relation' ELSE 'relations' END
          USING CONSTRAINT = 'endpoint_free', HINT = 'targetId';
      END IF;
      -- M12: an old identifier always resolves, so a survivor stays while its alias stands.
      IF EXISTS (SELECT 1 FROM public.entity_alias a WHERE a.survivor_id = p.target_id) THEN
        RAISE EXCEPTION 'the entity absorbed another entity in a merge, and it is not deleted. '
                        'Undo each of those merges first'
          USING CONSTRAINT = 'survivor_kept', HINT = 'targetId';
      END IF;
      DELETE FROM public.entities WHERE id = p.target_id;
    ELSE
      SELECT to_jsonb(r) INTO v_prior FROM public.relations r WHERE id = p.target_id FOR UPDATE;
      IF v_prior IS NULL THEN
        RAISE EXCEPTION 'the target % does not exist, and nothing was applied', p.target_id
          USING CONSTRAINT = 'target_exists', HINT = 'targetId';
      END IF;
      SELECT count(*) INTO v_uses FROM public.relations r
       WHERE (r.src_kind = 'relation' AND r.src_id = p.target_id)
          OR (r.dst_kind = 'relation' AND r.dst_id = p.target_id);
      IF v_uses > 0 THEN
        RAISE EXCEPTION 'the relation is an endpoint of % %, and it is not deleted. Delete each '
                        'of those relations first, and then delete this relation again',
                        v_uses, CASE WHEN v_uses = 1 THEN 'relation' ELSE 'relations' END
          USING CONSTRAINT = 'endpoint_free', HINT = 'targetId';
      END IF;
      DELETE FROM public.relations WHERE id = p.target_id;
    END IF;
    v_id := p.target_id;

  -- ---------------------------------------------------------------------------- a mapping --
  -- A MAPPING WRITES NOTHING TO THE GRAPH. It queues the load of its document in the same
  -- transaction, and the load proposes each row. The unique index holds one open job of a kind
  -- for a document, and the sentence below says it in place of the name of the index.
  ELSIF p.op = 'map_document' THEN
    BEGIN
      -- The load reads the table of the text set that the mapping job read.
      INSERT INTO public.jobs (document_id, kind, mapping, text_set)
      VALUES (p.src[1], 'load_mapped', p.id, public.mapping_text_set(p.id))
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'document % has a load that is queued or runs already. Promote this '
                      'mapping when that load ends', p.src[1]
        USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'jobs_one_open_per_kind';
    END;

  -- ---------------------------------------------------------------------------- a figure --
  -- ADR 0031: the act writes one figure, through the table of the loaded figures. The figure names
  -- the act where a loaded figure names its mapping, and it has no load job. Its span is the span
  -- of the excerpt (P9). The licence comes from the provider of the document, as in
  -- put_observations, and a document with no provider is `restricted`. The publisher is the word
  -- of the act that the reviewer read.
  ELSIF p.op = 'create_observation' THEN
    IF p.payload ? 'subject_id'
       AND NOT EXISTS (SELECT 1 FROM public.entities e
                        WHERE e.id = (p.payload->>'subject_id')::uuid) THEN
      RAISE EXCEPTION 'the subject % of the figure is no entity of the record',
        p.payload->>'subject_id'
        USING CONSTRAINT = 'observation_subject';
    END IF;
    -- A code names one row of the area list. A code of two systems is ambiguous, and refused.
    SELECT min(a.system) INTO v_rep FROM public.area_code a WHERE a.code = p.payload->>'reporter'
    HAVING count(*) = 1;
    IF v_rep IS NULL THEN
      RAISE EXCEPTION 'the reporter "%" is not one code of the area list', p.payload->>'reporter'
        USING CONSTRAINT = 'observation_reporter_fkey';
    END IF;
    v_par := NULL;
    IF p.payload ? 'partner' THEN
      SELECT min(a.system) INTO v_par FROM public.area_code a WHERE a.code = p.payload->>'partner'
      HAVING count(*) = 1;
      IF v_par IS NULL THEN
        RAISE EXCEPTION 'the partner "%" is not one code of the area list', p.payload->>'partner'
          USING CONSTRAINT = 'observation_partner_fkey';
      END IF;
    END IF;
    SELECT * INTO v_cite FROM public.citation c
     WHERE c.claim_id = p.id AND c.start IS NOT NULL
     ORDER BY c.created_at, c.start
     LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'the figure has no span of an excerpt' USING CONSTRAINT = 'observation_one_span';
    END IF;
    -- THE SPAN HOLDS THE VALUE (ADR 0031). The tool marks the act disputed when it does not, and
    -- the promotion refuses it, so a write that does not use the tool cannot pass. The door finds
    -- each number of the span, as the rule NUMBER of the tool does: an optional minus, then one to
    -- three digits and groups of three digits after a space, or digits alone, then an optional
    -- decimal part after a point or a comma. No digit and no letter touches a number. Each number
    -- gives its readings: the comma is a decimal mark, and one mark before exactly three digits
    -- can also join groups. A reading that is equal to the value, as a number, states it.
    -- A number with two kinds of marks ("1,234.5", "1.234,5") has one reading: the last mark is the
    -- decimal mark, and the other marks join groups of three digits. Two or more of the same mark
    -- ("1,445,593") join groups only.
    -- The span counts code points, as substr does (packages/tools/src/excerpt.ts).
    SELECT substr(t.text, v_cite.start + 1, v_cite."end" - v_cite.start) INTO v_span
      FROM public.document_text t
     WHERE t.document_id = v_cite.doc_id AND t.extractor = v_cite.text_extractor
       AND t.page = v_cite.page;
    v_space := '[ ' || chr(160) || chr(8201) || chr(8239) || ']';
    IF NOT EXISTS (
         SELECT 1
           FROM regexp_matches(coalesce(v_span, ''),
                  '(?<![[:alnum:]])(?<![0-9][.,])([-' || chr(8722) || ']?(?:[0-9]{1,3}(?:'
                  || v_space || '[0-9]{3})+|[1-9][0-9]{0,2}(?:,[0-9]{3})+(?=[.][0-9])'
                  || '|[1-9][0-9]{0,2}(?:[.][0-9]{3})+(?=,[0-9])|[1-9][0-9]{0,2}(?:,[0-9]{3}){2,}'
                  || '|[1-9][0-9]{0,2}(?:[.][0-9]{3}){2,}|[0-9]+)(?:[.,][0-9]+)?)(?![0-9])(?![.,][0-9])',
                  'g') AS m(token),
                LATERAL (SELECT replace(regexp_replace(m.token[1], v_space, '', 'g'),
                                        chr(8722), '-') AS plain) AS n,
                LATERAL (SELECT CASE
                                  WHEN n.plain ~ '^-?[0-9]{1,3}(,[0-9]{3})+[.][0-9]+$'
                                    OR n.plain ~ '^-?[0-9]{1,3}(,[0-9]{3}){2,}$'
                                    THEN replace(n.plain, ',', '')
                                  WHEN n.plain ~ '^-?[0-9]{1,3}([.][0-9]{3}){2,}$'
                                    THEN replace(n.plain, '.', '')
                                  WHEN n.plain ~ '^-?[0-9]{1,3}([.][0-9]{3})+,[0-9]+$'
                                    THEN replace(replace(n.plain, '.', ''), ',', '.')
                                  -- Any other token with two marks, as an IP address, has no reading.
                                  WHEN n.plain ~ '[.,].*[.,]' THEN NULL
                                  ELSE replace(n.plain, ',', '.') END AS reading
                         UNION ALL
                         SELECT regexp_replace(n.plain, '[.,]', '')
                          WHERE n.plain ~ '^-?[0-9]+[.,][0-9]{3}$') AS r
          WHERE r.reading::numeric = (p.payload->>'value')::numeric) THEN
      RAISE EXCEPTION 'the cited excerpt does not hold the value % of the figure',
        p.payload->>'value'
        USING CONSTRAINT = 'observation_value_stated';
    END IF;
    -- The key of the table: one figure for each key in one edition.
    IF EXISTS (
         SELECT 1 FROM public.observation o
          WHERE o.document_id = v_cite.doc_id AND o.measure = p.payload->>'measure'
            AND o.unit = p.payload->>'unit' AND o.period = p.payload->>'period'
            AND o.reporter_system = v_rep AND o.reporter = p.payload->>'reporter'
            AND o.partner_system IS NOT DISTINCT FROM v_par
            AND o.partner IS NOT DISTINCT FROM p.payload->>'partner'
            AND o.product_system IS NULL AND o.product IS NULL
            AND o.method = p.payload->>'method' AND o.publisher = p.payload->>'publisher'
            AND o.subject_id IS NOT DISTINCT FROM (p.payload->>'subject_id')::uuid) THEN
      RAISE EXCEPTION 'document % holds this figure already', v_cite.doc_id
        USING CONSTRAINT = 'observation_key';
    END IF;
    INSERT INTO public.observation
      (measure, value, unit, period, method, publisher, reporter_system, reporter,
       partner_system, partner, subject_id, licence, document_id, text_extractor, page,
       span_start, span_end, mapping_id, job_id)
    SELECT p.payload->>'measure', (p.payload->>'value')::numeric, p.payload->>'unit',
           p.payload->>'period', p.payload->>'method', p.payload->>'publisher',
           v_rep, p.payload->>'reporter', v_par, p.payload->>'partner',
           (p.payload->>'subject_id')::uuid, coalesce(v.licence, 'restricted'), v_cite.doc_id,
           v_cite.text_extractor, v_cite.page, v_cite.start, v_cite."end", p.id, NULL
      FROM public.documents d
      LEFT JOIN public.document_provider v ON v.id = d.provider_id
     WHERE d.id = v_cite.doc_id
    RETURNING id INTO v_id;

  -- ------------------------------------------------------------------- a merge, an undo --
  -- M12: identity is a judgement of the operator. A rule and a decision on the queue give a
  -- mode, so only the merge doors reach the write. The one exception is the join door of an AI
  -- reviewer (ai_join_entities), which the operator asked for (ADR 0035): it gives the origin
  -- of an AI reviewer and no mode, and it merges only. An undo stays with the operator.
  ELSIF p.op IN ('merge_entities','undo_merge') THEN
    IF p_mode IS NOT NULL
       OR (p_origin IS NOT NULL
           AND NOT (p.op = 'merge_entities' AND p_origin = 'decided by an AI reviewer')) THEN
      RAISE EXCEPTION 'only the operator merges two entities or undoes a merge, through the '
                      'merge doors, and an AI reviewer joins two entities through its join door'
        USING CONSTRAINT = 'merge_by_operator';
    END IF;
    IF p.op = 'merge_entities' THEN
      v_prior := public.merge_entity(p.id, p.target_id, p.names[1],
                                     coalesce((p.payload->>'keep_name')::boolean, false));
    ELSE
      v_prior := public.restore_entity(p.target_id, p.names[1]);
    END IF;
    v_id := p.target_id;

  -- --------------------------------------------------------------------- a removal --
  ELSIF p.op = 'remove_act' THEN
    v_prior := public.remove_accepted_act(p.id, p.names[1], p.target_kind, p.target_id);
    v_id := p.target_id;

  ELSE
    RAISE EXCEPTION 'the act % has no write path', p.op USING CONSTRAINT = 'op_has_path';
  END IF;

  -- THE DOCUMENTS OF AN ACT THAT A LATER ITEM JOINED (propose_batch). The act is frozen, so its
  -- src does not name them, and its citations do. The row takes them as it takes the src.
  IF p.op IN ('create_entity', 'create_relation', 'update_entity', 'update_attrs',
              'update_relation') THEN
    v_kind := CASE p.op WHEN 'create_entity' THEN 'entity' WHEN 'create_relation' THEN 'relation'
                        ELSE p.target_kind END;
    v_row  := p.op NOT IN ('update_attrs', 'update_relation')
              OR p.payload ?| ARRAY['type', 'valid_from', 'valid_to', 'add_source'];
    v_keys := CASE WHEN jsonb_typeof(p.payload->'attrs') = 'object'
                   THEN ARRAY(SELECT jsonb_object_keys(p.payload->'attrs')) END;
    PERFORM public.cite_on_row(v_kind, v_id, v_row, v_keys,
      ARRAY(SELECT DISTINCT c.doc_id::text FROM public.citation c
             WHERE c.claim_id = p.id AND NOT c.doc_id = ANY (p.src)));
  END IF;

  -- THE ACTS THAT REPEAT THIS FACT. Each one waits in a unit of its own: an act of another author
  -- keeps its own author and its own check, and the rules count it as a source of the fact.
  -- Once the fact is in the record, a second promotion would write a second entity, or change
  -- nothing. So the row takes the documents of each such act, and the act is closed as a
  -- duplicate. An act that shares its unit, or that another act names, stays: its rejection
  -- would take an end from that act. An act of the same batch stays: a decision of the group can
  -- hold it.
  -- shortcut: such an act waits as a second fact; the operator rejects it. Add a fault "promoted
  -- already" if that shows in the queue.
  IF p.op IN ('create_entity', 'update_entity', 'update_attrs') AND p.author_role <> 'gabriel_app'
  THEN
    FOR v_twin IN
      SELECT q.* FROM public.proposals q
       WHERE q.status = 'pending' AND q.claim_key = p.claim_key AND q.op = p.op
         AND q.target_kind IS NOT DISTINCT FROM p.target_kind
         AND q.target_id IS NOT DISTINCT FROM p.target_id
         AND q.unit_id <> p.unit_id AND q.author_role <> 'gabriel_app'
         AND (p.batch_id IS NULL OR q.batch_id IS DISTINCT FROM p.batch_id)
         AND public.payload_without_documents(q.payload)
             = public.payload_without_documents(p.payload)
         AND NOT EXISTS (SELECT 1 FROM public.proposals n
                          WHERE n.status = 'pending' AND n.id <> q.id
                            AND (n.unit_id = q.unit_id OR q.id = ANY (n.names)
                                 OR q.id = n.target_id
                                 OR q.id::text IN (n.payload->>'src_id', n.payload->>'dst_id')))
       ORDER BY q.id
         FOR UPDATE
    LOOP
      PERFORM public.cite_on_row(v_kind, v_id, v_row, v_keys,
        ARRAY(SELECT d::text FROM unnest(v_twin.src) AS d
              UNION SELECT c.doc_id::text FROM public.citation c WHERE c.claim_id = v_twin.id));
      UPDATE public.proposals
         SET status = 'rejected', decided_at = now(), decided_by = p_decided_by,
             -- The mode of the promotion: 'rule' only when a named rule promoted the act.
             decided_as = p_mode, reject_reason = 'duplicate',
             reject_note = 'the same fact as the act ' || p.id || ', which is promoted',
             decision_origin = 'closed when the act ' || p.id || ' was promoted'
       WHERE id = v_twin.id;
    END LOOP;
  END IF;

  UPDATE public.proposals
     SET status      = 'accepted',
         decided_at  = now(),
         decided_by  = p_decided_by,
         decided_as  = p_mode,
         decision_origin = p_origin,
         decision_reason = p_reason,
         prior_value = v_prior
   WHERE id = p_id AND status = 'pending';

  RETURN v_id;
END $$;

-- THE WRITE OF AN ACT THAT THE OPERATOR DECIDES: no rule gives an origin, so the freeze trigger
-- records "validated manually by the operator".
CREATE OR REPLACE FUNCTION apply_proposal(p_id uuid, p_decided_by text, p_mode text)
RETURNS uuid
LANGUAGE sql
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.apply_proposal_as(p_id, p_decided_by, p_mode, NULL)
$$;

-- THE PENDING ACTS OF ONE UNIT, LOCKED. The lock closes a second decision on the same unit while
-- this one runs. No role holds this step: it runs inside the doors of the unit.
CREATE OR REPLACE FUNCTION pending_unit(p_unit uuid)
RETURNS uuid[]
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_left uuid[];
BEGIN
  PERFORM 1 FROM public.proposals
    WHERE unit_id = p_unit AND status = 'pending' ORDER BY id FOR UPDATE;
  SELECT array_agg(id ORDER BY id) INTO v_left FROM public.proposals
   WHERE unit_id = p_unit AND status = 'pending';
  IF v_left IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.proposals WHERE unit_id = p_unit) THEN
      RAISE EXCEPTION 'the unit % is decided already, and a decided act is frozen', p_unit
        USING CONSTRAINT = 'unit_pending';
    END IF;
    RAISE EXCEPTION 'the record holds no unit %', p_unit USING CONSTRAINT = 'unit_exists';
  END IF;
  RETURN v_left;
END $$;

-- THE UNITS THAT ONE UNIT NEEDS: the other units of the queue that hold an act that a relation of
-- the unit names. The promotion of the unit waits until each of them is in the record. The check
-- of the faults, the group action and the reads of the groups read this one rule. No role holds
-- this step.
--
-- Departure: PL/pgSQL and not SQL, for the plans that it keeps (see the name of an element). The
-- check of the faults calls it for each end of each unit of the queue.
CREATE OR REPLACE FUNCTION unit_needs(p_unit uuid)
RETURNS SETOF uuid
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RETURN QUERY
  SELECT DISTINCT o.unit_id
    FROM public.proposals x,
         LATERAL (VALUES ((x.payload->>'src_id')::uuid), ((x.payload->>'dst_id')::uuid)) AS e(ref)
    JOIN public.proposals o ON o.id = e.ref AND o.status = 'pending'
   WHERE x.unit_id = p_unit AND x.status = 'pending' AND x.op = 'create_relation'
     AND o.unit_id <> p_unit;
END $$;

-- THE UNITS THAT ONE UNIT WAITS FOR, directly or through a chain. A unit waits for another unit
-- when one of its relations names an act that waits in that other unit. Two relations of one group
-- can make a circle: "A to B" belongs to the unit of A and "B to A" to the unit of B, so each unit
-- waits for the other. A unit that is in its own list waits in a circle, and no promotion ends the
-- wait. The check of the faults reads this list, and the promotion reads that check. No role
-- holds this step.
--
-- Departure: a loop and not a recursive query. Measured on 8 October 2026: a recursive query that
-- calls the needs of each unit took 35 ms for each unit, and the check of the faults of the queue
-- took 40 s, against 0.7 s with this loop.
CREATE OR REPLACE FUNCTION unit_waits_for(p_unit uuid)
RETURNS SETOF uuid
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_seen uuid[] := '{}';
  v_next uuid[] := ARRAY(SELECT n.unit_id FROM public.unit_needs(p_unit) AS n(unit_id));
BEGIN
  WHILE cardinality(v_next) > 0 LOOP
    v_seen := v_seen || v_next;
    v_next := ARRAY(SELECT DISTINCT n.unit_id
                      FROM unnest(v_next) AS u(unit_id), public.unit_needs(u.unit_id) AS n(unit_id)
                     WHERE NOT n.unit_id = ANY (v_seen));
  END LOOP;
  RETURN QUERY SELECT unnest(v_seen);
END $$;

-- THE WRITE OF ONE UNIT, WITH NO CHECK OF ITS FAULTS. No role holds this step. The promotion of one
-- unit runs the check first, and the group action runs the check once for its whole list and then
-- writes each clean unit here. It writes each act that waits in the unit, an entity before the
-- relation that names it, or it writes none: the first refusal stops the whole unit, and the
-- sentence names the act and the reason. A relation is written only when each end is in the
-- record or comes with the unit.
DROP FUNCTION IF EXISTS write_unit_as(uuid, text, text, text);
CREATE OR REPLACE FUNCTION write_unit_as(p_unit uuid, p_decided_by text, p_mode text,
                                         p_origin text, p_reason text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_left  uuid[];
  v_head  uuid;
  v_id    uuid;
  v_act   text;
  v_end   uuid;
  v_name  text;
  p       public.proposals%ROWTYPE;
  v_said  text;
  v_rule  text;
  v_table text;
  v_code  text;
BEGIN
  IF p_decided_by IS NULL OR btrim(p_decided_by, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a decision names who took it' USING CONSTRAINT = 'decision_named';
  END IF;
  v_left := public.pending_unit(p_unit);

  -- The measured forgery: propose and accept inside one transaction. Refused by a stored
  -- column, so the legitimate shape — proposed now, decided later — still passes. The operator
  -- signs an act of its own in one transaction through sign_change, which proposes it there.
  -- A named rule runs in the transaction of the act, and it is no machine that decides: no role
  -- holds the function of the rules, so a rule skips this test. Every other decision takes it.
  IF p_mode IS DISTINCT FROM 'rule' AND EXISTS (SELECT 1 FROM public.proposals
              WHERE id = ANY (v_left) AND xact = pg_current_xact_id()) THEN
    RAISE EXCEPTION 'the unit % was written by this transaction, and an act is not decided by '
                    'the transaction that proposed it', p_unit
      USING ERRCODE = 'insufficient_privilege', CONSTRAINT = 'decided_later';
  END IF;

  -- In a group action, an end that an earlier unit of the list failed to write is named here.
  SELECT x.payload->>'type', e.ref INTO v_act, v_end
    FROM public.proposals x,
         LATERAL (VALUES ((x.payload->>'src_id')::uuid), ((x.payload->>'dst_id')::uuid)) AS e(ref)
   WHERE x.id = ANY (v_left) AND x.op = 'create_relation'
     AND NOT e.ref = ANY (v_left)
     AND NOT EXISTS (SELECT 1 FROM public.entities n WHERE n.id = e.ref)
     AND NOT EXISTS (SELECT 1 FROM public.relations r WHERE r.id = e.ref)
   ORDER BY x.id
   LIMIT 1;
  IF FOUND THEN
    v_name := coalesce(public.element_name(v_end), v_end::text);
    RAISE EXCEPTION 'nothing of the unit is promoted, because its relation % waits for %, which '
                    'is not in the record', v_act, v_name
      USING CONSTRAINT = 'unit_end_waits';
  END IF;

  WHILE cardinality(v_left) > 0 LOOP
    -- The next act names no act of the unit that still waits.
    SELECT * INTO p FROM public.proposals x
     WHERE x.id = ANY (v_left)
       AND NOT EXISTS (
             SELECT 1 FROM unnest(x.names || ARRAY[x.target_id,
                                                   (x.payload->>'src_id')::uuid,
                                                   (x.payload->>'dst_id')::uuid]) AS n(id)
              WHERE n.id = ANY (v_left) AND n.id <> x.id)
     ORDER BY x.id
     LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'nothing of the unit is promoted, because its acts name each other in a '
                      'circle' USING CONSTRAINT = 'unit_order';
    END IF;
    BEGIN
      v_id := public.apply_proposal_as(p.id, p_decided_by, p_mode, p_origin, p_reason);
    EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception THEN
      GET STACKED DIAGNOSTICS v_said = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                              v_table = TABLE_NAME, v_code = RETURNED_SQLSTATE;
      -- A rule of a table gets its own sentence.
      BEGIN
        PERFORM public.raise_rule(v_rule, v_table, v_code);
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_said = MESSAGE_TEXT;
      END;
      RAISE EXCEPTION 'nothing of the unit is promoted, because the record refuses its %: %',
        CASE p.op
          WHEN 'create_entity'   THEN 'new entity ' || (p.payload->>'label')
          WHEN 'create_relation' THEN 'new relation ' || (p.payload->>'type')
          WHEN 'create_observation' THEN 'new figure ' || (p.payload->>'measure') || ' '
                                         || (p.payload->>'period')
          ELSE 'act ' || p.id::text END,
        v_said
        USING ERRCODE = v_code, CONSTRAINT = coalesce(nullif(v_rule, ''), 'unit_item');
    END;
    IF p.id = p_unit THEN
      v_head := v_id;
    END IF;
    v_left := array_remove(v_left, p.id);
  END LOOP;
  RETURN v_head;
END $$;

-- The wrapper of the write of a unit had no caller. A database that still holds it loses it here.
DROP FUNCTION IF EXISTS write_unit(uuid, text, text);

-- THE PROMOTION OF ONE UNIT, WITH ITS ORIGIN. No role holds this step: the door of the operator
-- and the door of an AI reviewer run it. It runs the check of the faults that the screen reads,
-- and refuses a unit that the check blocks, or that waits for an entity of its own group, with
-- the words of each such fault. Then it writes the unit whole, or nothing. A NULL origin is a
-- decision of the operator.
CREATE OR REPLACE FUNCTION promote_unit_as(p_unit uuid, p_decided_by text, p_origin text,
                                           p_reason text)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_left  uuid[];
  v_stops text;
BEGIN
  IF p_decided_by IS NULL OR btrim(p_decided_by, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a decision names who took it' USING CONSTRAINT = 'decision_named';
  END IF;
  -- The lock comes before the check, so the check reads the acts that the write writes.
  v_left := public.pending_unit(p_unit);

  -- The measured forgery: propose and accept inside one transaction. Refused by a stored
  -- column, so the legitimate shape — proposed now, decided later — still passes. The operator
  -- signs an act of its own in one transaction through sign_change, which proposes it there.
  IF EXISTS (SELECT 1 FROM public.proposals
              WHERE id = ANY (v_left) AND xact = pg_current_xact_id()) THEN
    RAISE EXCEPTION 'the unit % was written by this transaction, and an act is not decided by '
                    'the transaction that proposed it', p_unit
      USING ERRCODE = 'insufficient_privilege', CONSTRAINT = 'decided_later';
  END IF;

  SELECT string_agg(x->>'said', '; ') INTO v_stops
    FROM public.unit_faults(ARRAY[p_unit]) AS f, jsonb_array_elements(f.faults) AS x
   WHERE x->>'level' IN ('blocks', 'waits');
  IF v_stops IS NOT NULL THEN
    RAISE EXCEPTION 'nothing of the unit is promoted: %', v_stops
      USING CONSTRAINT = 'unit_blocked';
  END IF;
  RETURN public.write_unit_as(p_unit, p_decided_by, 'unit', p_origin, p_reason);
END $$;

-- THE PROMOTION OF ONE UNIT (P11), BY THE OPERATOR. Only the operator role holds it.
CREATE OR REPLACE FUNCTION promote_unit(p_unit uuid, p_decided_by text)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.promote_unit_as(p_unit, p_decided_by, NULL, NULL)
$$;

-- THE REASON OF A REJECTION, CHECKED. It is one word of a fixed list, and "other" needs a note.
-- A blank note is no note. The note is private, as the reason is. No role holds this step.
CREATE OR REPLACE FUNCTION rejection_note(p_reason text, p_note text, p_decided_by text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r\f\v'), '');
BEGIN
  IF p_decided_by IS NULL OR btrim(p_decided_by, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a decision names who took it' USING CONSTRAINT = 'decision_named';
  END IF;
  IF coalesce(p_reason, '') NOT IN ('wrong_value', 'not_in_source', 'wrong_type', 'duplicate',
                                    'out_of_scope', 'end_rejected', 'other') THEN
    RAISE EXCEPTION 'a rejection names one reason: wrong value, not in the source, wrong type, '
                    'duplicate, out of scope, end rejected, or other'
      USING CONSTRAINT = 'rejection_reason';
  END IF;
  IF p_reason = 'other' AND v_note IS NULL THEN
    RAISE EXCEPTION 'a rejection for another reason says that reason in its note'
      USING CONSTRAINT = 'rejection_note';
  END IF;
  IF char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'the note of a rejection is 500 characters at most'
      USING CONSTRAINT = 'rejection_note';
  END IF;
  RETURN v_note;
END $$;

-- AN END OF A NEW RELATION, OR A NEW ENTITY THAT A PLACE NAMES, THAT THE OPERATOR REJECTED. Only
-- such an act takes the reason "end rejected", so the reason never hides another one. It takes the
-- operation, the payload and the target of the act, so a query can give the columns of any row.
-- No role holds this step.
DROP FUNCTION IF EXISTS end_was_rejected(public.proposals);
DROP FUNCTION IF EXISTS end_was_rejected(text, jsonb);
CREATE OR REPLACE FUNCTION end_was_rejected(p_op text, p_payload jsonb, p_target uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT (p_op = 'create_relation'
          AND EXISTS (SELECT 1 FROM public.proposals w
                       WHERE w.id IN ((p_payload->>'src_id')::uuid, (p_payload->>'dst_id')::uuid)
                         AND w.status = 'rejected'))
      OR (p_op = 'update_entity'
          AND EXISTS (SELECT 1 FROM public.proposals w
                       WHERE w.id = p_target AND w.op = 'create_entity'
                         AND w.status = 'rejected'))
$$;

-- AN ACT THAT JOINED THE UNIT OF A PENDING ENTITY FROM OUTSIDE: a relation or a change of the
-- place of that entity, from another group. Its own fact is not judged with the entity, so a rejection
-- of the unit gives it the reason "end rejected". No role holds this step.
CREATE OR REPLACE FUNCTION joined_unit(p_act public.proposals, p_head public.proposals,
                                       p_left uuid[])
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT p_act.id <> p_head.id AND p_head.id = ANY (p_left)
     AND ((p_act.op = 'create_relation'
           AND NOT coalesce(p_act.batch_id = p_head.batch_id, false))
          OR (p_act.op = 'update_entity' AND p_act.target_id = p_head.id
              AND NOT coalesce(p_act.batch_id = p_head.batch_id, false)))
$$;

-- THE REJECTION OF ONE UNIT, WITH ITS ORIGIN. No role holds this step: the door of the operator
-- and the door of an AI reviewer run it. It rejects every act that waits in the unit, with one
-- reason and one note, and it leaves each row: a rejected act is never deleted, because it is the
-- record of what was set aside. A NULL origin is a decision of the operator.
CREATE OR REPLACE FUNCTION reject_unit_as(p_unit uuid, p_reason text, p_note text,
                                          p_decided_by text, p_origin text, p_why text)
RETURNS int
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_note text := public.rejection_note(p_reason, p_note, p_decided_by);
  v_left uuid[] := public.pending_unit(p_unit);
BEGIN
  IF p_reason = 'end_rejected'
     AND EXISTS (SELECT 1 FROM public.proposals x
                  WHERE x.id = ANY (v_left)
                    AND NOT public.end_was_rejected(x.op, x.payload, x.target_id)) THEN
    RAISE EXCEPTION 'the reason "end rejected" is only for a relation whose other end was rejected'
      USING CONSTRAINT = 'rejection_end';
  END IF;
  -- A relation of another group joined the unit through its pending entity, and a change of
  -- place joined it through the entity that it names. The fact of such an act was not judged, so
  -- it takes the reason "end rejected".
  UPDATE public.proposals x
     SET status = 'rejected', decided_at = now(), decided_by = p_decided_by,
         decided_as = 'unit',
         reject_reason = CASE WHEN public.joined_unit(x, h, v_left)
                              THEN 'end_rejected' ELSE p_reason END,
         reject_note = CASE WHEN public.joined_unit(x, h, v_left) THEN NULL ELSE v_note END,
         decision_origin = p_origin, decision_reason = p_why
    FROM public.proposals h
   WHERE x.id = ANY (v_left) AND h.id = p_unit;
  RETURN cardinality(v_left);
END $$;

-- THE REJECTION OF ONE UNIT, BY THE OPERATOR. Only the operator role holds it.
CREATE OR REPLACE FUNCTION reject_unit(p_unit uuid, p_reason text, p_note text,
                                       p_decided_by text)
RETURNS int
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.reject_unit_as(p_unit, p_reason, p_note, p_decided_by, NULL, NULL)
$$;

-- ONE ACT THAT REPEATS ANOTHER ACT THAT WAITS, BY THE OPERATOR. The two acts state the same fact
-- of the same author, from two documents: they were written before a repeat joined the act that
-- waits (propose_batch). The survivor takes each citation of the duplicate, and the duplicate is
-- rejected as a duplicate, with a note that names the survivor. The duplicate must be alone in
-- its unit. The rules then judge the unit of the survivor again. Only the operator role holds it.
CREATE OR REPLACE FUNCTION merge_waiting_act(p_duplicate uuid, p_survivor uuid,
                                             p_decided_by text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  d public.proposals%ROWTYPE;
  s public.proposals%ROWTYPE;
  v_note text := 'merged into the act ' || p_survivor;
BEGIN
  PERFORM public.rejection_note('duplicate', v_note, p_decided_by);
  PERFORM 1 FROM public.proposals WHERE id IN (p_duplicate, p_survivor) ORDER BY id FOR UPDATE;
  SELECT * INTO d FROM public.proposals WHERE id = p_duplicate;
  SELECT * INTO s FROM public.proposals WHERE id = p_survivor;
  IF d.id IS NULL OR s.id IS NULL OR d.id = s.id
     OR d.status <> 'pending' OR s.status <> 'pending' THEN
    RAISE EXCEPTION 'the duplicate and the survivor are two acts that wait'
      USING CONSTRAINT = 'proposal_pending';
  END IF;
  IF (d.claim_key, d.op, d.target_kind, d.target_id, d.author_role, d.dissent)
       IS DISTINCT FROM (s.claim_key, s.op, s.target_kind, s.target_id, s.author_role, s.dissent)
     OR d.author_role = 'gabriel_app'
     OR NOT (d.names @> s.names AND d.names <@ s.names)
     OR public.payload_without_documents(d.payload) <> public.payload_without_documents(s.payload)
     OR NOT coalesce(public.name_key(d.originator) = public.name_key(s.originator)
                     OR public.author_of(d.originator) = public.author_of(s.originator), false)
     OR (SELECT array_agg(DISTINCT c.modality ORDER BY c.modality) FROM public.citation c
          WHERE c.claim_id = d.id)
        IS DISTINCT FROM (SELECT array_agg(DISTINCT c.modality ORDER BY c.modality)
                            FROM public.citation c WHERE c.claim_id = s.id)
     OR EXISTS (SELECT 1 FROM public.citation c
                 WHERE c.claim_id IN (d.id, s.id) AND c.transcription IS NOT NULL) THEN
    RAISE EXCEPTION 'the two acts do not state the same fact of the same author with the same '
                    'modality, or one cites words read from an image'
      USING CONSTRAINT = 'merge_same_fact';
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals n
              WHERE n.status = 'pending' AND n.id <> d.id
                AND (n.unit_id = d.unit_id OR d.id = ANY (n.names) OR d.id = n.target_id
                     OR d.id::text IN (n.payload->>'src_id', n.payload->>'dst_id'))) THEN
    RAISE EXCEPTION 'another act waits with the duplicate or names it, so it is not merged'
      USING CONSTRAINT = 'merge_alone';
  END IF;
  INSERT INTO public.citation
    (claim_id, doc_id, text_extractor, page, start, "end", transcription, modality)
  SELECT s.id, c.doc_id, c.text_extractor, c.page, c.start, c."end", c.transcription, c.modality
    FROM public.citation c
   WHERE c.claim_id = d.id
     AND NOT EXISTS (SELECT 1 FROM public.citation h
                      WHERE h.claim_id = s.id AND h.doc_id = c.doc_id
                        AND h.text_extractor = c.text_extractor AND h.page = c.page
                        AND h.start IS NOT DISTINCT FROM c.start
                        AND h."end" IS NOT DISTINCT FROM c."end"
                        AND h.modality = c.modality);
  UPDATE public.proposals
     SET status = 'rejected', decided_at = now(), decided_by = p_decided_by,
         decided_as = 'unit', reject_reason = 'duplicate', reject_note = v_note
   WHERE id = d.id;
  PERFORM public.run_rules(ARRAY[s.unit_id]);
  RETURN s.id;
END $$;

-- THE REJECTION OF ONE RELATION OF A UNIT, WITH ITS ORIGIN. No role holds this step. One bad link
-- does not block a correct entity: the rest of the unit waits, and it stays one unit.
CREATE OR REPLACE FUNCTION reject_relation_as(p_id uuid, p_reason text, p_note text,
                                              p_decided_by text, p_origin text, p_why text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_note text := public.rejection_note(p_reason, p_note, p_decided_by);
  p      public.proposals%ROWTYPE;
BEGIN
  SELECT * INTO p FROM public.proposals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the record holds no act %', p_id USING CONSTRAINT = 'proposal_exists';
  END IF;
  IF p.status <> 'pending' THEN
    RAISE EXCEPTION 'the act % is % already, and a decided act is frozen', p_id, p.status
      USING CONSTRAINT = 'proposal_pending';
  END IF;
  IF p.op <> 'create_relation' THEN
    RAISE EXCEPTION 'the act % is no new relation: reject its unit', p_id
      USING CONSTRAINT = 'relation_only';
  END IF;
  IF p_reason = 'end_rejected' AND NOT public.end_was_rejected(p.op, p.payload, p.target_id) THEN
    RAISE EXCEPTION 'the reason "end rejected" is only for a relation whose other end was rejected'
      USING CONSTRAINT = 'rejection_end';
  END IF;
  UPDATE public.proposals
     SET status = 'rejected', decided_at = now(), decided_by = p_decided_by,
         decided_as = 'relation', reject_reason = p_reason, reject_note = v_note,
         decision_origin = p_origin, decision_reason = p_why
   WHERE id = p_id;
  -- The rest of the unit can be clean now, so it does not wait for a new act.
  PERFORM public.run_rules(ARRAY[p.unit_id]);
END $$;

-- THE REJECTION OF ONE RELATION OF A UNIT, BY THE OPERATOR. Only the operator role holds it.
CREATE OR REPLACE FUNCTION reject_relation(p_id uuid, p_reason text, p_note text,
                                           p_decided_by text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.reject_relation_as(p_id, p_reason, p_note, p_decided_by, NULL, NULL)
$$;

-- A WAITING UNIT IS NOT FOR A REVIEWER (skill review-unit, ADR 0035). The lane "waiting" holds
-- each unit that the rules before the sources do not decide (review_units): it waits for a better
-- source, and only the rules or the operator promote it. An AI reviewer decides a doubt. A unit
-- that the rules call impossible is blocked, and the check of the faults words its own refusal.
-- No role holds these steps.
CREATE OR REPLACE FUNCTION waiting_lane_said()
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog AS $$
  SELECT 'the unit is in the lane "waiting", and the rule "a waiting unit is not for a reviewer" '
         'applies: an AI reviewer decides a doubt only, and the rules or the operator decide '
         'this unit'::text
$$;

CREATE OR REPLACE FUNCTION refuse_waiting_lane(p_unit uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_faults jsonb;
BEGIN
  SELECT f.faults INTO v_faults FROM public.unit_faults(ARRAY[p_unit]) AS f;
  IF v_faults IS NOT NULL AND public.rule_before_sources(p_unit, v_faults) IS NULL THEN
    RAISE EXCEPTION '%', public.waiting_lane_said() USING CONSTRAINT = 'review_lane';
  END IF;
END $$;

-- THE DECISIONS OF AN AI REVIEWER. Only the research role holds them. Each one is the decision of
-- the page, with the same check of the faults, and it records its own origin, "decided by an AI
-- reviewer", with the reason that the AI gives. It is not a rule and it is not a decision of the
-- operator. Which session decides is a rule of the research skills: the session that proposed a
-- unit does not decide it. A refusal keeps its sentence and names the field to correct in its
-- hint, and it gives what the decision took: the name and the count of its acts.
CREATE OR REPLACE FUNCTION ai_decision(p_kind text, p_id uuid, p_reason text, p_note text,
                                       p_why text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  c_origin CONSTANT text := 'decided by an AI reviewer';
  c_by     CONSTANT text := 'an AI reviewer, through the MCP server';
  v_why    text := btrim(coalesce(p_why, ''), E' \t\n\r\f\v');
  v_said   jsonb;
  v_text   text;
  v_rule   text;
  v_code   text;
BEGIN
  BEGIN
    IF v_why = '' OR char_length(v_why) > 1000 THEN
      RAISE EXCEPTION 'an AI reviewer gives the reason of its decision, in 1,000 characters at most'
        USING CONSTRAINT = 'review_reason';
    END IF;
    IF p_kind = 'relation' THEN
      v_said := public.decision_said(NULL, p_id);
      PERFORM public.reject_relation_as(p_id, p_reason, p_note, c_by, c_origin, v_why);
    ELSE
      v_said := public.decision_said(p_id);
      IF p_kind = 'promote' THEN
        PERFORM public.refuse_waiting_lane(p_id);
        PERFORM public.promote_unit_as(p_id, c_by, c_origin, v_why);
      ELSE
        PERFORM public.reject_unit_as(p_id, p_reason, p_note, c_by, c_origin, v_why);
      END IF;
    END IF;
  EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
              OR insufficient_privilege THEN
    GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                            v_code = RETURNED_SQLSTATE;
    RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
      HINT = CASE WHEN v_rule IN ('rejection_reason', 'rejection_end') THEN 'reason'
                  WHEN v_rule = 'rejection_note' THEN 'note'
                  WHEN v_rule = 'review_reason' THEN 'why'
                  WHEN p_kind = 'relation' THEN 'relationId'
                  ELSE 'unitId' END;
  END;
  RETURN v_said;
END $$;

CREATE OR REPLACE FUNCTION ai_promote_unit(p_unit uuid, p_why text)
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.ai_decision('promote', p_unit, NULL, NULL, p_why)
$$;

CREATE OR REPLACE FUNCTION ai_reject_unit(p_unit uuid, p_reason text, p_note text, p_why text)
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.ai_decision('reject', p_unit, p_reason, p_note, p_why)
$$;

CREATE OR REPLACE FUNCTION ai_reject_relation(p_id uuid, p_reason text, p_note text, p_why text)
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.ai_decision('relation', p_id, p_reason, p_note, p_why)
$$;

-- ONE UNIT THAT IS A DOUBT JOINS A UNIT THAT WAITS (ADR 0029). Two units state one event of one
-- site on one day, and the doubted unit cites a second source of it. The waiting unit takes the
-- passages of the doubted unit, and the doubted unit is closed as a duplicate, with a note that
-- names the waiting unit. A citation is written once (citation_append_only), so the waiting act
-- takes copies of the passages, as merge_waiting_act does, and the promotion reads them.
--
-- Both units are events, with the same kind, site and day in their names, and the doubted unit
-- holds one act only. The one exception: a waiting occurred_at relation of a recorded event takes a
-- doubted unit of two acts, the event and its occurred_at link to the site where the relation ends.
-- The names then match by kind and day, the site is matched through the link, and the step closes
-- both acts. The doubted unit is a doubt, and the waiting unit is no doubt of its own
-- once the doubted unit is closed: the doubt of a check spreads to every act of one claim, so the
-- state of the waiting unit is read after the join, and a doubt rolls the whole step back. The
-- two sets of modalities must be equal: a denial never joins an assertion. The waiting unit must
-- not cite each document of the doubted unit already. The step takes the lock of the acts of both
-- units, in the order of their ids, so two reviewers on one pair run one after the other: the
-- second finds the doubted unit closed and is refused. The rules do not run here: the waiting
-- unit stays for its reviewer. No role holds this step.
CREATE OR REPLACE FUNCTION join_unit_as(p_doubted uuid, p_waiting uuid, p_decided_by text,
                                        p_origin text, p_why text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  c_name CONSTANT text := '^(.+?) — (.+) — (\d{4}-\d{2}(?:-\d{2})?)$';
  d        public.proposals%ROWTYPE;
  w        public.proposals%ROWTYPE;
  v_dname  text[];
  v_wname  text[];
  v_wlabel text;
  v_link   uuid;
  v_note   text;
  v_docs   int;
  v_copied int;
  v_rule   text;
  v_cause  text;
BEGIN
  PERFORM public.rejection_note('duplicate', NULL, p_decided_by);
  IF p_doubted IS NULL OR p_waiting IS NULL OR p_doubted = p_waiting THEN
    RAISE EXCEPTION 'a join names two units, a doubted unit and a unit that waits'
      USING CONSTRAINT = 'join_doubted';
  END IF;
  PERFORM 1 FROM public.proposals
   WHERE unit_id IN (p_doubted, p_waiting) AND status = 'pending' ORDER BY id FOR UPDATE;
  SELECT * INTO d FROM public.proposals WHERE id = p_doubted;
  SELECT * INTO w FROM public.proposals WHERE id = p_waiting;
  IF d.id IS NULL OR d.status <> 'pending' OR d.unit_id <> d.id THEN
    RAISE EXCEPTION 'the unit % is no unit that waits for a decision', p_doubted
      USING CONSTRAINT = 'join_doubted';
  END IF;
  IF w.id IS NULL OR w.status <> 'pending' OR w.unit_id <> w.id THEN
    RAISE EXCEPTION 'the unit % is no unit that waits for a decision', p_waiting
      USING CONSTRAINT = 'join_waiting';
  END IF;
  IF d.op <> 'create_entity' OR d.payload->>'type' <> 'event' THEN
    RAISE EXCEPTION 'the unit % is no new event', p_doubted USING CONSTRAINT = 'join_doubted';
  END IF;
  -- The waiting unit is a new event, or the occurred_at relation of an event of the record: the
  -- name of that event is the name of the unit.
  IF w.op = 'create_relation' AND w.payload->>'type' = 'occurred_at'
     AND coalesce(w.payload->>'src_kind', 'entity') = 'entity' THEN
    SELECT e.label INTO v_wlabel FROM public.entities e
     WHERE e.id = (w.payload->>'src_id')::uuid AND e.type = 'event';
  ELSIF w.op = 'create_entity' AND w.payload->>'type' = 'event' THEN
    v_wlabel := w.payload->>'label';
  END IF;
  IF v_wlabel IS NULL THEN
    RAISE EXCEPTION 'the unit % is no new event and no occurred_at relation of an event of the '
                    'record', p_waiting USING CONSTRAINT = 'join_waiting';
  END IF;
  v_dname := regexp_match(d.payload->>'label', c_name);
  v_wname := regexp_match(v_wlabel, c_name);
  -- A waiting relation is for the site that it ends at, and the record may write the name of that
  -- site otherwise than the doubted event does. So the doubted unit holds its own occurred_at link
  -- to the same site, and the names are compared by their kind and their day.
  IF w.op = 'create_relation' THEN
    SELECT l.id INTO v_link FROM public.proposals l
     WHERE l.status = 'pending' AND l.unit_id = d.unit_id AND l.id <> d.id
       AND l.op = 'create_relation' AND l.payload->>'type' = 'occurred_at'
       AND l.payload->>'src_id' = d.id::text
       AND coalesce(l.payload->>'dst_kind', 'entity') = coalesce(w.payload->>'dst_kind', 'entity')
       AND l.payload->>'dst_id' = w.payload->>'dst_id';
  END IF;
  IF v_dname IS NULL OR v_wname IS NULL
     OR ARRAY(SELECT public.name_key(x) FROM unnest(
          CASE WHEN v_link IS NULL THEN v_dname ELSE ARRAY[v_dname[1], v_dname[3]] END) AS x)
        IS DISTINCT FROM ARRAY(SELECT public.name_key(x) FROM unnest(
          CASE WHEN v_link IS NULL THEN v_wname ELSE ARRAY[v_wname[1], v_wname[3]] END) AS x) THEN
    RAISE EXCEPTION 'the two units are not for the same kind of event, at the same site, on the '
                    'same day'
      USING CONSTRAINT = 'join_same_event';
  END IF;
  IF public.unit_rule(p_doubted) IS DISTINCT FROM 'doubt' THEN
    RAISE EXCEPTION 'the unit % is no doubt', p_doubted USING CONSTRAINT = 'join_doubted';
  END IF;
  v_cause := coalesce(public.unit_doubt_cause(p_doubted), 'a fault of the check');
  IF EXISTS (SELECT 1 FROM public.proposals n
              WHERE n.status = 'pending' AND n.id <> d.id AND n.id IS DISTINCT FROM v_link
                AND (n.unit_id = d.unit_id OR d.id = ANY (n.names) OR d.id = n.target_id
                     OR d.id::text IN (n.payload->>'src_id', n.payload->>'dst_id'))) THEN
    RAISE EXCEPTION 'another act waits with the doubted unit or names it, so it is not joined'
      USING CONSTRAINT = 'join_doubted';
  END IF;
  IF (SELECT array_agg(DISTINCT c.modality ORDER BY c.modality) FROM public.citation c
       WHERE c.claim_id = ANY (ARRAY[d.id, v_link]))
     IS DISTINCT FROM (SELECT array_agg(DISTINCT c.modality ORDER BY c.modality)
                         FROM public.citation c WHERE c.claim_id = w.id)
     OR EXISTS (SELECT 1 FROM public.citation c
                 WHERE c.claim_id IN (d.id, v_link, w.id) AND c.transcription IS NOT NULL) THEN
    RAISE EXCEPTION 'the two units cite their passages in two modalities, or one cites words read '
                    'from an image'
      USING CONSTRAINT = 'join_modality';
  END IF;
  SELECT count(DISTINCT c.doc_id) INTO v_docs
    FROM public.citation c
   WHERE c.claim_id = d.id
     AND NOT EXISTS (SELECT 1 FROM public.citation h
                      WHERE h.claim_id = w.id AND h.doc_id = c.doc_id);
  IF v_docs = 0 THEN
    RAISE EXCEPTION 'the waiting unit cites each of these documents already'
      USING CONSTRAINT = 'join_new_source';
  END IF;
  INSERT INTO public.citation
    (claim_id, doc_id, text_extractor, page, start, "end", transcription, modality)
  SELECT w.id, c.doc_id, c.text_extractor, c.page, c.start, c."end", c.transcription, c.modality
    FROM public.citation c
   WHERE c.claim_id = d.id
     AND NOT EXISTS (SELECT 1 FROM public.citation h
                      WHERE h.claim_id = w.id AND h.doc_id = c.doc_id);
  GET DIAGNOSTICS v_copied = ROW_COUNT;
  v_note := 'joined into the unit ' || w.unit_id || '; it was a doubt: ' || v_cause;
  UPDATE public.proposals
     SET status = 'rejected', decided_at = now(), decided_by = p_decided_by,
         decided_as = 'unit', reject_reason = 'duplicate', reject_note = v_note,
         decision_origin = p_origin, decision_reason = p_why
   WHERE id IN (d.id, v_link);
  v_rule := public.unit_rule(w.unit_id);
  IF v_rule IS DISTINCT FROM 'weak_sources' THEN
    RAISE EXCEPTION 'the unit % is a doubt of its own, or it is no unit that waits for a source',
                    p_waiting
      USING CONSTRAINT = 'join_waiting';
  END IF;
  RETURN jsonb_build_object('name', v_wlabel, 'doubted', d.id, 'waiting', w.unit_id,
                            'documents', v_docs, 'passages', v_copied);
END $$;

-- THE JOIN OF A DOUBTED UNIT, BY AN AI REVIEWER. Only the research role holds it. It records the
-- origin "decided by an AI reviewer" and the reason that the AI gives. A refusal keeps its
-- sentence and names the field to correct in its hint.
CREATE OR REPLACE FUNCTION ai_join_unit(p_doubted uuid, p_waiting uuid, p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why  text := btrim(coalesce(p_why, ''), E' \t\n\r\f\v');
  v_text text;
  v_rule text;
  v_code text;
BEGIN
  IF v_why = '' OR char_length(v_why) > 1000 THEN
    RAISE EXCEPTION 'an AI reviewer gives the reason of its decision, in 1,000 characters at most'
      USING CONSTRAINT = 'review_reason', HINT = 'why';
  END IF;
  RETURN public.join_unit_as(p_doubted, p_waiting, 'an AI reviewer, through the MCP server',
                             'decided by an AI reviewer', v_why);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'join_doubted' THEN 'unitId'
                WHEN v_rule LIKE 'join\_%' THEN 'waitingId' END;
END $$;

-- THE CITED PASSAGE OF A REVIEW ACT: one span of one stored page, from the tool that found the
-- excerpt in the page. The act cites the document of the passage. No role holds this step.
CREATE OR REPLACE FUNCTION check_review_citation(p_citation jsonb)
RETURNS void
LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog AS $$
BEGIN
  IF coalesce(jsonb_typeof(p_citation), 'absent') <> 'object'
     OR NOT p_citation ?& ARRAY['document', 'text_extractor', 'page', 'start', 'end']
     OR coalesce(jsonb_typeof(p_citation->'document'), 'absent') <> 'string' THEN
    RAISE EXCEPTION 'a review act cites one passage: the document, the text, the page and the span'
      USING CONSTRAINT = 'review_passage';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION put_review_citation(p_claim uuid, p_citation jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.check_review_citation(p_citation);
  BEGIN
    INSERT INTO public.citation (claim_id, doc_id, text_extractor, page, start, "end", modality)
    VALUES (p_claim, p_citation->>'document', p_citation->>'text_extractor',
            (p_citation->>'page')::int, (p_citation->>'start')::int, (p_citation->>'end')::int,
            'asserts');
  EXCEPTION WHEN integrity_constraint_violation OR data_exception THEN
    RAISE EXCEPTION 'the passage is not one span of a stored page of document %',
                    p_citation->>'document'
      USING CONSTRAINT = 'review_passage';
  END;
END $$;

-- THE REASON OF AN AI REVIEWER, checked, as the decision doors check it. No role holds this step.
CREATE OR REPLACE FUNCTION review_why(p_why text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog AS $$
DECLARE
  v_why text := btrim(coalesce(p_why, ''), E' \t\n\r\f\v');
BEGIN
  IF v_why = '' OR char_length(v_why) > 1000 THEN
    RAISE EXCEPTION 'an AI reviewer gives the reason of its decision, in 1,000 characters at most'
      USING CONSTRAINT = 'review_reason';
  END IF;
  RETURN v_why;
END $$;

-- AN AI REVIEWER REMOVES AN ACCEPTED ACT (ADR 0035). Only the research role holds it. The door
-- writes the act `remove_act` with its cited passage and decides it in the same transaction, as
-- the operator signs an act of its own (sign_change): the act adds no fact to the record, it only
-- takes one away, and the reason and the passage are required. The act records the origin
-- "decided by an AI reviewer", the reason, who and when. The removed act stays in the ledger, and
-- `removed_act` names it, so a count of the accepted acts leaves it out. A refusal names its field.
CREATE OR REPLACE FUNCTION ai_remove_act(p_act uuid, p_citation jsonb, p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  r        public.proposals%ROWTYPE;
  v_why    text;
  v_kind   text;
  v_id     uuid;
  v_name   text;
  v_act    uuid;
  v_text   text;
  v_rule   text;
  v_code   text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  SELECT * INTO r FROM public.proposals WHERE id = p_act;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the record holds no act %', p_act USING CONSTRAINT = 'proposal_exists';
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals x
              WHERE x.op = 'remove_act' AND x.names[1] = p_act AND x.status = 'accepted') THEN
    RAISE EXCEPTION 'the act % is removed already', p_act USING CONSTRAINT = 'remove_once';
  END IF;
  v_kind := CASE WHEN r.op = 'create_relation' THEN 'relation' ELSE r.target_kind END;
  v_id := CASE WHEN r.op = 'create_relation' THEN r.id
               WHEN r.target_kind = 'entity' THEN public.joined_entity(r.target_id)
               ELSE r.target_id END;
  v_name := CASE WHEN r.op = 'create_observation'
                 THEN 'figure ' || (r.payload->>'measure') || ' ' || (r.payload->>'period')
                 ELSE coalesce(public.element_name(v_id), v_id::text) END;
  -- A figure has no target. Another act with no target cannot be removed, and the removal refuses
  -- it with its reason.
  v_act := public.propose_change('remove_act', '{}'::jsonb, ARRAY[p_citation->>'document'],
             CASE WHEN r.op = 'create_observation' THEN NULL ELSE coalesce(v_kind, 'entity') END,
             CASE WHEN r.op = 'create_observation' THEN NULL ELSE coalesce(v_id, p_act) END,
             ARRAY[p_act]);
  PERFORM public.put_review_citation(v_act, p_citation);
  PERFORM public.apply_proposal_as(v_act, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  RETURN jsonb_build_object('removal', v_act, 'act', p_act, 'name', v_name);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                ELSE 'actId' END;
END $$;

-- AN AI REVIEWER JOINS TWO ENTITIES OF ONE THING (ADR 0035). Only the research role holds it.
-- The operator gave this judgement of identity to an AI reviewer, with a reason and a cited
-- passage. The older entity stays (the earlier creation, then the lower identifier), and the newer
-- one is absorbed: the merge moves its values, its relations, its documents and its aliases to
-- the older one, keeps its name as a former name, and keeps the full copy for an undo (M12). The
-- act records the origin "decided by an AI reviewer" and the reason, and `entity_alias` names the
-- act. The door refuses one entity named twice and two entities of two types; the merge checks
-- the types again under its lock. An undo stays with the operator. A refusal names its field.
CREATE OR REPLACE FUNCTION ai_join_entities(p_one uuid, p_other uuid, p_citation jsonb,
                                            p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why   text;
  v_keep  public.entities%ROWTYPE;
  v_gone  public.entities%ROWTYPE;
  v_lock  bigint;
  v_act   uuid;
  v_text  text;
  v_rule  text;
  v_code  text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  IF p_one IS NOT DISTINCT FROM p_other THEN
    RAISE EXCEPTION 'a join names two entities, and the two identifiers name one entity'
      USING CONSTRAINT = 'join_two';
  END IF;
  SELECT * INTO v_keep FROM public.entities e WHERE e.id IN (p_one, p_other)
   ORDER BY e.created_at, e.id LIMIT 1;
  SELECT * INTO v_gone FROM public.entities e WHERE e.id IN (p_one, p_other)
   ORDER BY e.created_at DESC, e.id DESC LIMIT 1;
  IF v_keep.id IS NULL OR v_keep.id = v_gone.id THEN
    RAISE EXCEPTION 'the entity % is not in the graph',
                    CASE WHEN EXISTS (SELECT 1 FROM public.entities e WHERE e.id = p_one)
                         THEN p_other ELSE p_one END
      USING CONSTRAINT = 'target_exists';
  END IF;
  IF v_keep.type <> v_gone.type THEN
    RAISE EXCEPTION 'the two entities have two types, % and %, and a join takes two entities of '
                    'one type', least(v_keep.type, v_gone.type), greatest(v_keep.type, v_gone.type)
      USING CONSTRAINT = 'merge_one_type';
  END IF;
  -- The advisory keys of a batch, as the merge door of the operator takes them.
  FOR v_lock IN
    SELECT DISTINCT hashtextextended('record_row:' || x.id::text, 0) AS k
      FROM (SELECT v_keep.id AS id UNION SELECT v_gone.id
            UNION SELECT r.id FROM public.relations r
             WHERE (r.src_kind = 'entity' AND r.src_id = v_gone.id)
                OR (r.dst_kind = 'entity' AND r.dst_id = v_gone.id)) AS x
     ORDER BY k
  LOOP
    PERFORM pg_advisory_xact_lock(v_lock);
  END LOOP;
  v_act := public.propose_change('merge_entities', '{"keep_name": true}'::jsonb,
                                 ARRAY[p_citation->>'document'], 'entity', v_keep.id,
                                 ARRAY[v_gone.id]);
  PERFORM public.put_review_citation(v_act, p_citation);
  PERFORM public.apply_proposal_as(v_act, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  RETURN jsonb_build_object('join', v_act, 'kept', v_keep.id, 'absorbed', v_gone.id,
                            'name', v_keep.label);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                ELSE 'entityIds' END;
END $$;

-- THE CORRECTIONS OF AN AI REVIEWER (ADR 0038). Only the research role holds them. Each door
-- signs its act with the cited passage and decides it in the same transaction, as ai_remove_act
-- does. The act records the origin "decided by an AI reviewer", the reason, who and when, and its
-- copy keeps what it changed, so remove_act takes it back. A refusal names its field.

-- ONE VALUE LEAVES A LIST OF AN ENTITY: an alias, a former name, a flag, an MMSI or a call sign.
-- Each copy of the value leaves, and the other values keep their order. ONE VALUE ALSO LEAVES A
-- KEY OF A RELATION (migration 0104), and the relation stays: a source that gives a value for all
-- the relations of a party does not give it for each one. The target is an entity or a relation.
-- The parameter took a new name, so the function is made again.
DROP FUNCTION IF EXISTS ai_remove_value(uuid, text, jsonb, jsonb, text);
CREATE FUNCTION ai_remove_value(p_target uuid, p_key text, p_value jsonb,
                                p_citation jsonb, p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why   text;
  v_id    uuid;
  v_kind  text := 'entity';
  v_act   uuid;
  v_left  jsonb;
  v_text  text;
  v_rule  text;
  v_code  text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  IF EXISTS (SELECT 1 FROM public.relations r WHERE r.id = p_target) THEN
    v_kind := 'relation';
    v_id := p_target;
  ELSE
    v_id := public.joined_entity(p_target);
  END IF;
  IF p_key IS NULL OR (v_kind = 'entity'
                       AND p_key NOT IN ('aliases', 'former_names', 'flag_history',
                                         'mmsi_history', 'call_sign')) THEN
    RAISE EXCEPTION 'a value leaves one of these lists of an entity: aliases, former_names, '
                    'flag_history, mmsi_history, call_sign, or one key of a relation'
      USING CONSTRAINT = 'remove_value_key';
  END IF;
  IF coalesce(jsonb_typeof(p_value), 'absent') IN ('absent', 'null', 'array', 'object') THEN
    RAISE EXCEPTION 'the value is one text or one number of the list'
      USING CONSTRAINT = 'value_held';
  END IF;
  IF v_kind = 'entity' AND NOT EXISTS (SELECT 1 FROM public.entities e WHERE e.id = v_id) THEN
    RAISE EXCEPTION 'the entity or the relation % is not in the graph', p_target
      USING CONSTRAINT = 'target_exists';
  END IF;
  v_act := public.propose_change('update_attrs',
             jsonb_build_object('attrs', jsonb_build_object(p_key, jsonb_build_object(
               'v', p_value, 'src', jsonb_build_array(p_citation->>'document'))),
               'remove_value', true),
             ARRAY[p_citation->>'document'], v_kind, v_id);
  PERFORM public.put_review_citation(v_act, p_citation);
  PERFORM public.apply_proposal_as(v_act, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  IF v_kind = 'entity'
    THEN SELECT e.attrs->p_key->'v' INTO v_left FROM public.entities e WHERE e.id = v_id;
    ELSE SELECT r.attrs->p_key->'v' INTO v_left FROM public.relations r WHERE r.id = v_id;
  END IF;
  RETURN jsonb_build_object('removal', v_act, v_kind, v_id,
                            'name', coalesce(public.element_name(v_id), v_id::text),
                            'left', public.history_list(v_left));
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                WHEN v_rule = 'remove_value_key' THEN 'key'
                WHEN v_rule = 'value_held' THEN 'value'
                ELSE v_kind || 'Id' END;
END $$;

-- AN ENTITY TAKES ITS CURRENT NAME, and the name before goes to its former names or its aliases.
-- Two acts: the change of the name (update_entity), and the old name added to the list
-- (update_attrs). The change of a name gives the row its own sources, so the door gives the row
-- back each document that it held before, and the copy of the act keeps them for a removal. A
-- name that another entity of the same type holds is refused: that is a join.
CREATE OR REPLACE FUNCTION ai_rename_entity(p_entity uuid, p_label text, p_keep_as text,
                                            p_citation jsonb, p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why    text;
  v_label  text := btrim(coalesce(p_label, ''), E' \t\n\r\f\v');
  v_row    public.entities%ROWTYPE;
  v_rename uuid;
  v_kept   uuid;
  v_text   text;
  v_rule   text;
  v_code   text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  IF p_keep_as IS NULL OR p_keep_as NOT IN ('former_names', 'aliases') THEN
    RAISE EXCEPTION 'the name before goes to former_names or to aliases'
      USING CONSTRAINT = 'rename_keep_as';
  END IF;
  IF v_label = '' OR char_length(v_label) > 500 THEN
    RAISE EXCEPTION 'the new name has 1 to 500 characters' USING CONSTRAINT = 'rename_label';
  END IF;
  SELECT * INTO v_row FROM public.entities e WHERE e.id = public.joined_entity(p_entity)
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the entity % is not in the graph', p_entity
      USING CONSTRAINT = 'target_exists';
  END IF;
  -- A change of the case, the accents or the signs is a correction too.
  IF v_label = v_row.label THEN
    RAISE EXCEPTION 'the entity has this name already: "%"', v_row.label
      USING CONSTRAINT = 'rename_label';
  END IF;
  IF EXISTS (SELECT 1 FROM public.entities o
              WHERE o.id <> v_row.id AND o.type = v_row.type
                AND public.name_key(o.label) = public.name_key(v_label)) THEN
    RAISE EXCEPTION 'another % of the record has the name "%": join the two entities with '
                    'join_entities', v_row.type, v_label
      USING CONSTRAINT = 'rename_twin';
  END IF;
  v_rename := public.propose_change('update_entity', jsonb_build_object('label', v_label),
                                    ARRAY[p_citation->>'document'], 'entity', v_row.id);
  PERFORM public.put_review_citation(v_rename, p_citation);
  PERFORM public.apply_proposal_as(v_rename, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  UPDATE public.entities e
     SET sources = v_row.sources || ARRAY(SELECT x.d FROM unnest(e.sources) AS x(d)
                                           WHERE NOT x.d = ANY (v_row.sources))
   WHERE e.id = v_row.id;
  v_kept := public.propose_change('update_attrs',
              jsonb_build_object('attrs', jsonb_build_object(p_keep_as, jsonb_build_object(
                'v', jsonb_build_array(v_row.label),
                'src', jsonb_build_array(p_citation->>'document')))),
              ARRAY[p_citation->>'document'], 'entity', v_row.id);
  PERFORM public.put_review_citation(v_kept, p_citation);
  PERFORM public.apply_proposal_as(v_kept, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  RETURN jsonb_build_object('rename', v_rename, 'kept', v_kept, 'entity', v_row.id,
                            'before', v_row.label, 'after', v_label);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                WHEN v_rule = 'rename_keep_as' THEN 'keepAs'
                WHEN v_rule IN ('rename_label', 'rename_twin') THEN 'label'
                ELSE 'entityId' END;
END $$;

-- AN ENTITY TAKES ITS CORRECT TYPE, such as a company that a source called a bank. One act, the
-- change of the type (update_entity), whose copy keeps the type before. The change of a type
-- gives the row its own sources, so the door gives the row back each document that it held
-- before. The type is a type of the vocabulary that is not retired. A name that another entity
-- of the new type holds is refused: that is a join. A wrong correction is corrected the same way.
CREATE OR REPLACE FUNCTION ai_retype_entity(p_entity uuid, p_type text, p_citation jsonb,
                                            p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why    text;
  v_row    public.entities%ROWTYPE;
  v_act    uuid;
  v_text   text;
  v_rule   text;
  v_code   text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  IF NOT EXISTS (SELECT 1 FROM public.entity_type t WHERE t.key = p_type AND NOT t.retired)
     OR p_type = 'unknown' THEN
    RAISE EXCEPTION 'the type "%" is no type of the vocabulary that an entity can take', p_type
      USING CONSTRAINT = 'retype_type';
  END IF;
  SELECT * INTO v_row FROM public.entities e WHERE e.id = public.joined_entity(p_entity)
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the entity % is not in the graph', p_entity
      USING CONSTRAINT = 'target_exists';
  END IF;
  IF v_row.type = p_type THEN
    RAISE EXCEPTION 'the entity has this type already: %', p_type USING CONSTRAINT = 'retype_type';
  END IF;
  IF EXISTS (SELECT 1 FROM public.entities o
              WHERE o.id <> v_row.id AND o.type = p_type
                AND public.name_key(o.label) = public.name_key(v_row.label)) THEN
    RAISE EXCEPTION 'another % of the record has the name "%": join the two entities with '
                    'join_entities after the change of the type', p_type, v_row.label
      USING CONSTRAINT = 'rename_twin';
  END IF;
  v_act := public.propose_change('update_entity', jsonb_build_object('type', p_type),
                                 ARRAY[p_citation->>'document'], 'entity', v_row.id);
  PERFORM public.put_review_citation(v_act, p_citation);
  PERFORM public.apply_proposal_as(v_act, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  UPDATE public.entities e
     SET sources = v_row.sources || ARRAY(SELECT x.d FROM unnest(e.sources) AS x(d)
                                           WHERE NOT x.d = ANY (v_row.sources))
   WHERE e.id = v_row.id;
  RETURN jsonb_build_object('retype', v_act, 'entity', v_row.id, 'name', v_row.label,
                            'before', v_row.type, 'after', p_type);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                WHEN v_rule = 'retype_type' THEN 'type'
                ELSE 'entityId' END;
END $$;

-- ONE SOURCE LEAVES A RELATION. The relation keeps at least one source, and a start or an end
-- keeps a document of its act: the promotion holds these rules.
CREATE OR REPLACE FUNCTION ai_remove_source(p_relation uuid, p_document text, p_citation jsonb,
                                            p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why   text;
  v_act   uuid;
  v_left  text[];
  v_text  text;
  v_rule  text;
  v_code  text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  IF NOT EXISTS (SELECT 1 FROM public.relations r WHERE r.id = p_relation) THEN
    RAISE EXCEPTION 'the relation % is not in the graph', p_relation
      USING CONSTRAINT = 'target_exists';
  END IF;
  v_act := public.propose_change('update_relation',
                                 jsonb_build_object('remove_source', p_document),
                                 ARRAY[p_citation->>'document'], 'relation', p_relation);
  PERFORM public.put_review_citation(v_act, p_citation);
  PERFORM public.apply_proposal_as(v_act, 'an AI reviewer, through the MCP server', NULL,
                                   'decided by an AI reviewer', v_why);
  SELECT r.sources::text[] INTO v_left FROM public.relations r WHERE r.id = p_relation;
  RETURN jsonb_build_object('removal', v_act, 'relation', p_relation,
                            'name', coalesce(public.element_name(p_relation), p_relation::text),
                            'sources', to_jsonb(v_left));
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                WHEN v_rule IN ('source_held', 'source_last', 'source_of_bound') THEN 'document'
                ELSE 'relationId' END;
END $$;

-- THE TITLE OF A STORED DOCUMENT. A document is no act, so the history of its title is the table
-- document_title_change: each change keeps the title before and after, who, when, why and the
-- cited passage. The bytes, the hash and the address stay. A second change is the undo. No role
-- holds this step: the two doors below run it.
CREATE OR REPLACE FUNCTION change_document_title(p_document text, p_from text, p_to text,
                                                 p_decided_by text, p_origin text,
                                                 p_reason text, p_citation jsonb)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_to text := btrim(coalesce(p_to, ''), E' \t\n\r\f\v');
BEGIN
  IF v_to = '' THEN
    RAISE EXCEPTION 'the corrected title is blank'
      USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'title_text';
  END IF;
  UPDATE public.documents SET title = v_to
   WHERE id = p_document::doc_id AND title = p_from AND title <> v_to;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO public.document_title_change
    (document_id, before, after, decided_by, origin, reason, citation)
  VALUES (p_document, p_from, v_to, p_decided_by, p_origin, p_reason, p_citation);
  RETURN true;
END $$;

-- AN AI REVIEWER CORRECTS THE TITLE OF A DOCUMENT, with a reason and a cited passage.
CREATE OR REPLACE FUNCTION ai_retitle_document(p_document text, p_title text, p_citation jsonb,
                                               p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why    text;
  v_before text;
  v_to     text := btrim(coalesce(p_title, ''), E' \t\n\r\f\v');
  v_text   text;
  v_rule   text;
  v_code   text;
BEGIN
  v_why := public.review_why(p_why);
  PERFORM public.check_review_citation(p_citation);
  IF NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.id = (p_citation->>'document')) THEN
    RAISE EXCEPTION 'the passage cites no stored document' USING CONSTRAINT = 'review_passage';
  END IF;
  IF v_to = '' OR char_length(v_to) > 500 THEN
    RAISE EXCEPTION 'the new title has 1 to 500 characters' USING CONSTRAINT = 'title_text';
  END IF;
  SELECT d.title INTO v_before FROM public.documents d WHERE d.id = p_document FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the record holds no document %', p_document
      USING CONSTRAINT = 'document_exists';
  END IF;
  IF v_before = v_to THEN
    RAISE EXCEPTION 'the document has this title already' USING CONSTRAINT = 'title_text';
  END IF;
  PERFORM public.change_document_title(p_document, v_before, v_to,
                                       'an AI reviewer, through the MCP server',
                                       'decided by an AI reviewer', v_why, p_citation);
  RETURN jsonb_build_object('document', p_document, 'before', v_before, 'after', v_to);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
            OR insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'review_passage' OR v_code = '23503' THEN 'passage'
                WHEN v_rule = 'title_text' THEN 'title'
                ELSE 'document' END;
END $$;

-- THE GROUP ACTION (P11): "promote the clean proposals of this group". No role holds this step:
-- the door of the operator and the door of an AI reviewer run it. It takes the group and the exact list of units that the screen showed, so a unit that
-- came after the view is never written. It locks the acts of the list, runs the check of the
-- faults once for the whole list, and writes only the units that are still pending, still in the
-- group and still clean. A unit that others need is written first: a parent before its child, so
-- a child whose parent is in the list can be written. Each unit runs in its own savepoint, so a
-- unit that fails rolls back only itself, and a unit whose end failed before it is refused with
-- the name of that end. It gives one result for each unit of the list: the refused units first,
-- in the order of the list, then the units in the order of the writes.
CREATE OR REPLACE FUNCTION promote_group_as(p_group uuid, p_units uuid[], p_decided_by text,
                                            p_origin text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_units   uuid[];
  v_clean   uuid[] := '{}';
  v_ready   uuid[];
  v_unit    uuid;
  v_name    text;
  v_said    text;
  v_out     jsonb := '[]'::jsonb;
  r         record;
BEGIN
  IF p_decided_by IS NULL OR btrim(p_decided_by, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a decision names who took it' USING CONSTRAINT = 'decision_named';
  END IF;
  IF p_group IS NULL OR coalesce(cardinality(p_units), 0) = 0 THEN
    RAISE EXCEPTION 'a group action names its group and the units of it that the screen showed'
      USING CONSTRAINT = 'group_named';
  END IF;
  SELECT array_agg(u.id ORDER BY u.at) INTO v_units
    FROM (SELECT l.id, min(l.at) AS at FROM unnest(p_units) WITH ORDINALITY AS l(id, at)
           WHERE l.id IS NOT NULL GROUP BY l.id) AS u;

  -- The lock comes before the check, so the check reads the acts that the writes write.
  PERFORM 1 FROM public.proposals
    WHERE unit_id = ANY (v_units) AND status = 'pending' ORDER BY id FOR UPDATE;

  FOR r IN
    SELECT u.id, f.state,
           (SELECT string_agg(x->>'said', '; ') FROM jsonb_array_elements(f.faults) AS x
             WHERE x->>'level' IN ('blocks', 'not_clean')) AS stops,
           -- An AI reviewer decides a doubt only (refuse_waiting_lane).
           (p_origin IS NOT NULL AND f.faults IS NOT NULL
            AND public.rule_before_sources(u.id, f.faults) IS NULL) AS waits,
           -- The group of a unit is the group of its head act: a relation of another group can
           -- join the unit of a pending entity.
           EXISTS (SELECT 1 FROM public.proposals p
                    WHERE p.id = u.id AND p.unit_id = u.id AND p.status = 'pending'
                      AND p.batch_id = p_group) AS in_group,
           EXISTS (SELECT 1 FROM public.proposals p WHERE p.unit_id = u.id) AS known
      FROM unnest(v_units) WITH ORDINALITY AS u(id, at)
      LEFT JOIN public.unit_faults(v_units) AS f ON f.unit_id = u.id
     ORDER BY u.at
  LOOP
    v_said := CASE
      WHEN NOT r.known THEN 'The record holds no such unit'
      WHEN r.state IS NULL THEN 'The unit is decided already'
      WHEN NOT r.in_group THEN 'The unit is not in this group'
      WHEN r.state = 'blocked' THEN 'Blocked: ' || r.stops
      WHEN r.state = 'not_clean' THEN 'Not clean: ' || r.stops
      WHEN r.waits THEN public.waiting_lane_said() END;
    IF v_said IS NULL THEN
      v_clean := v_clean || r.id;
    ELSE
      v_out := v_out || jsonb_build_object(
        'unit', r.id, 'name', coalesce(public.element_name(r.id), r.id::text),
        'outcome', 'refused', 'said', v_said);
    END IF;
  END LOOP;

  WHILE cardinality(v_clean) > 0 LOOP
    -- The units of the list that wait for no unit of the list that is still to write.
    SELECT array_agg(c.id ORDER BY c.at) INTO v_ready
      FROM unnest(v_clean) WITH ORDINALITY AS c(id, at)
     WHERE NOT EXISTS (SELECT 1 FROM public.unit_needs(c.id) AS n(unit_id)
                        WHERE n.unit_id = ANY (v_clean));
    -- A circle has no first unit. The check blocks it, so this is a guard: each unit of it is
    -- tried, and the write refuses it with the name of the end that waits.
    v_ready := coalesce(v_ready, v_clean);
    FOREACH v_unit IN ARRAY v_ready LOOP
      v_name := coalesce(public.element_name(v_unit), v_unit::text);
      BEGIN
        PERFORM public.write_unit_as(v_unit, p_decided_by, 'group', p_origin, p_reason);
        v_out := v_out || jsonb_build_object(
          'unit', v_unit, 'name', v_name, 'outcome', 'promoted', 'said', NULL);
      EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception
                  OR insufficient_privilege THEN
        GET STACKED DIAGNOSTICS v_said = MESSAGE_TEXT;
        v_out := v_out || jsonb_build_object(
          'unit', v_unit, 'name', v_name, 'outcome', 'refused', 'said', v_said);
      END;
    END LOOP;
    v_clean := ARRAY(SELECT c FROM unnest(v_clean) AS c WHERE NOT c = ANY (v_ready));
  END LOOP;
  RETURN v_out;
END $$;

-- THE GROUP ACTION, BY THE OPERATOR. Only the operator role holds it.
CREATE OR REPLACE FUNCTION promote_group(p_group uuid, p_units uuid[], p_decided_by text)
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.promote_group_as(p_group, p_units, p_decided_by, NULL, NULL)
$$;

-- THE GROUP ACTION OF AN AI REVIEWER. Only the research role holds it. It is the group action of
-- the page, with the same check of the faults: each clean unit of the list is written as its own
-- decision, with the origin "decided by an AI reviewer" and the one reason that the AI gives, and
-- each other unit is refused with the reason. A refusal of the whole call names its field.
CREATE OR REPLACE FUNCTION ai_promote_group(p_group uuid, p_units uuid[], p_why text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_why  text := btrim(coalesce(p_why, ''), E' \t\n\r\f\v');
  v_text text;
  v_rule text;
  v_code text;
BEGIN
  IF v_why = '' OR char_length(v_why) > 1000 THEN
    RAISE EXCEPTION 'an AI reviewer gives the reason of its decision, in 1,000 characters at most'
      USING CONSTRAINT = 'review_reason', HINT = 'why';
  END IF;
  RETURN public.promote_group_as(p_group, p_units, 'an AI reviewer, through the MCP server',
                                 'decided by an AI reviewer', v_why);
EXCEPTION WHEN raise_exception OR integrity_constraint_violation OR data_exception THEN
  GET STACKED DIAGNOSTICS v_text = MESSAGE_TEXT, v_rule = CONSTRAINT_NAME,
                          v_code = RETURNED_SQLSTATE;
  RAISE EXCEPTION USING MESSAGE = v_text, ERRCODE = v_code, CONSTRAINT = v_rule,
    HINT = CASE WHEN v_rule = 'review_reason' THEN 'why'
                WHEN v_rule = 'group_named' THEN 'unitIds'
                ELSE 'groupId' END;
END $$;

-- THE RAIL OF THE GROUPS, FOR THE OPERATOR. The groups come in the order of the queue, with the
-- subject of that order. For each group that holds a unit that waits: its subject, its proposer, its document, the count of its units and of its clean units, and for each
-- fault that keeps a unit out of the group action, the count of the units that have it. A clean
-- unit that needs a unit that is not clean, directly or through a chain, is not counted clean:
-- the group action cannot write it. The faults read private data, so only the operator role holds
-- this read.
--
-- Departure: no compiled plan (jit), as for the page of the queue.
CREATE OR REPLACE FUNCTION review_groups()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET jit = off
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_rail jsonb;
BEGIN
  WITH RECURSIVE waiting AS (
    SELECT p.id, p.unit_id, p.batch_id, p.proposer, p.src
      FROM public.proposals p
     WHERE p.status = 'pending' AND p.batch_id IS NOT NULL
  ), units AS (
    -- The group of a unit is the group of its head act.
    SELECT DISTINCT w.unit_id, w.batch_id FROM waiting w WHERE w.id = w.unit_id
  ), checked AS (
    SELECT u.batch_id, u.unit_id, f.state, f.faults
      FROM units u
      JOIN public.unit_faults(ARRAY(SELECT unit_id FROM units)) AS f ON f.unit_id = u.unit_id
  ), needs AS (
    SELECT u.unit_id, n.needed FROM units u, public.unit_needs(u.unit_id) AS n(needed)
  ), spoiled AS (
    SELECT c.unit_id FROM checked c WHERE c.state <> 'clean'
    UNION
    SELECT n.unit_id FROM needs n JOIN spoiled s ON s.unit_id = n.needed
  ), counted AS (
    SELECT c.batch_id, count(*) AS units,
           count(*) FILTER (WHERE c.unit_id NOT IN (SELECT s.unit_id FROM spoiled s)) AS clean
      FROM checked c GROUP BY c.batch_id
  ), kinds AS (
    SELECT k.batch_id, jsonb_object_agg(k.kind, k.n) AS faults
      FROM (SELECT c.batch_id, x->>'kind' AS kind, count(DISTINCT c.unit_id) AS n
              FROM checked c, jsonb_array_elements(c.faults) AS x
             WHERE x->>'level' IN ('blocks', 'not_clean')
             GROUP BY c.batch_id, x->>'kind') AS k
     GROUP BY k.batch_id
  ), heads AS (
    SELECT w.batch_id, mode() WITHIN GROUP (ORDER BY w.proposer) AS proposer,
           mode() WITHIN GROUP (ORDER BY s.doc) AS document
      FROM waiting w LEFT JOIN LATERAL unnest(w.src) AS s(doc) ON true
     GROUP BY w.batch_id
  ), lines AS (
    SELECT n.batch_id, q.subject, q.sort_key, h.proposer, d.id AS doc,
           d.title, d.uri, n.units, n.clean, coalesce(k.faults, '{}'::jsonb) AS faults
      FROM counted n
      JOIN public.queue_groups() AS q ON q.batch_id = n.batch_id
      JOIN heads h ON h.batch_id = n.batch_id
      LEFT JOIN kinds k ON k.batch_id = n.batch_id
      LEFT JOIN public.documents d ON d.id = h.document
  )
  SELECT jsonb_build_object('groups', coalesce(jsonb_agg(jsonb_build_object(
           'id', l.batch_id, 'subject', l.subject, 'proposer', l.proposer,
           'document', CASE WHEN l.doc IS NULL THEN NULL
                            ELSE jsonb_build_object('id', l.doc, 'title', l.title, 'uri', l.uri)
                       END,
           'units', l.units, 'clean', l.clean, 'faults', l.faults)
           ORDER BY l.sort_key), '[]'::jsonb))
    INTO v_rail
    FROM lines l;
  RETURN v_rail;
END $$;

-- THE UNITS OF ONE GROUP THAT WAIT, FOR THE CONFIRMATION OF THE GROUP ACTION. Each unit comes with
-- its state, the kind and the level of each fault, the count of its entities and relations, the
-- parent of its entity (the other end of its relation "subordinate to", with the unit of that end
-- when it waits in the queue), and whether the group action can write it: a clean unit is
-- writable when each unit that it needs, directly or through a chain, is a clean unit of the same
-- group. The rail of the groups counts the clean units by the same rule. The screen draws the tree
-- of the writable units, and it sends back the units that it showed. Only the operator role holds
-- this read, as for the queue.
--
-- Departure: no compiled plan (jit). Measured on the record on 8 October 2026: the compile took
-- 0.9 s of the 1 s of the read of the largest group.
CREATE OR REPLACE FUNCTION review_group(p_group uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET jit = off
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  -- The group of a unit is the group of its head act.
  v_units uuid[] := ARRAY(SELECT DISTINCT p.unit_id FROM public.proposals p
                           WHERE p.batch_id = p_group AND p.status = 'pending'
                             AND p.id = p.unit_id);
  v_read  jsonb;
BEGIN
  IF cardinality(v_units) = 0 THEN
    RAISE EXCEPTION 'no unit of this group waits' USING CONSTRAINT = 'group_waits';
  END IF;
  WITH RECURSIVE acts AS (
    SELECT a.* FROM public.proposals a WHERE a.unit_id = ANY (v_units) AND a.status = 'pending'
  ), heads AS (
    SELECT DISTINCT ON (a.unit_id) a.unit_id, a.op, a.payload, a.target_id
      FROM acts a ORDER BY a.unit_id, (a.id <> a.unit_id), a.created_at, a.id
  ), sizes AS (
    SELECT a.unit_id, count(*) FILTER (WHERE a.op = 'create_entity') AS entities,
           count(*) FILTER (WHERE a.op = 'create_relation') AS relations
      FROM acts a GROUP BY a.unit_id
  ), parents AS (
    SELECT h.unit_id, (l.payload->>'dst_id')::uuid AS parent
      FROM heads h, public.parent_link(h.unit_id, true) AS l
     WHERE h.op = 'create_entity'
  ), checked AS (
    SELECT f.unit_id, f.state, f.faults FROM public.unit_faults(v_units) AS f
  ), needs AS (
    SELECT h.unit_id, n.needed FROM heads h, public.unit_needs(h.unit_id) AS n(needed)
  ), spoiled AS (
    -- The group action writes a clean unit only when it writes each unit that it needs too.
    SELECT c.unit_id FROM checked c WHERE c.state <> 'clean'
    UNION
    SELECT n.unit_id FROM needs n WHERE NOT n.needed = ANY (v_units)
    UNION
    SELECT n.unit_id FROM needs n JOIN spoiled s ON s.unit_id = n.needed
  ), named AS (
    SELECT h.*, coalesce(public.element_name(
                  CASE WHEN h.op IN ('create_entity', 'create_relation')
                       THEN h.unit_id ELSE h.target_id END), '') AS name
      FROM heads h
  )
  SELECT jsonb_agg(jsonb_build_object(
           'unit', h.unit_id,
           'kind', CASE WHEN h.op = 'create_entity' THEN 'entity'
                        WHEN h.op = 'create_relation' THEN 'link'
                        ELSE 'change' END,
           'name', h.name,
           'type', CASE WHEN h.op IN ('create_entity', 'create_relation')
                        THEN h.payload->>'type' END,
           'state', f.state,
           'faults', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', x->>'kind',
                                                                   'level', x->>'level')),
                                      '[]'::jsonb)
                        FROM jsonb_array_elements(f.faults) AS x),
           'entities', s.entities, 'relations', s.relations,
           'writable', h.unit_id NOT IN (SELECT sp.unit_id FROM spoiled sp),
           'parent', CASE WHEN pa.parent IS NULL THEN NULL
                          ELSE jsonb_build_object(
                                 'unit', (SELECT w.unit_id FROM public.proposals w
                                           WHERE w.id = pa.parent AND w.status = 'pending'),
                                 'name', coalesce(public.element_name(pa.parent),
                                                  pa.parent::text)) END)
           ORDER BY lower(h.name), h.unit_id)
    INTO v_read
    FROM named h
    JOIN sizes s ON s.unit_id = h.unit_id
    JOIN checked f ON f.unit_id = h.unit_id
    LEFT JOIN parents pa ON pa.unit_id = h.unit_id;
  RETURN jsonb_build_object('id', p_group, 'subject', public.group_subject(p_group),
                            'units', v_read);
END $$;

-- THE DECIDED ACTS, FOR THE OPERATOR: each promoted and each rejected act, the newest decision
-- first, with how the operator decided it (one unit, one relation or a group action) and the name
-- of the element that it proposed. A rejected act comes with its reason and its note, which are
-- private, so only the operator role holds this read. The public read shows no rejected act.
--
-- The read comes in pages: a page starts after the hour and the identifier of the last act of the
-- page before, and it gives the key of its own last act when more acts follow.
DROP FUNCTION IF EXISTS review_decided();
CREATE OR REPLACE FUNCTION review_decided(p_after_at timestamptz, p_after_id uuid, p_size int)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_size int := greatest(1, least(coalesce(p_size, 100), 500));
BEGIN
  RETURN (
    WITH page AS (
      SELECT p.*, row_number() OVER (ORDER BY p.decided_at DESC, p.id) AS no
        FROM (SELECT * FROM public.proposals q
               WHERE q.status <> 'pending'
                 AND (p_after_at IS NULL
                      OR q.decided_at < p_after_at
                      OR (q.decided_at = p_after_at AND q.id > p_after_id))
               ORDER BY q.decided_at DESC, q.id
               LIMIT v_size + 1) AS p
    )
    SELECT jsonb_build_object(
      'acts', coalesce(jsonb_agg(jsonb_build_object(
                'id', p.id, 'op', p.op, 'payload', p.payload, 'targetKind', p.target_kind,
                'targetId', p.target_id, 'proposer', p.proposer, 'status', p.status,
                'createdAt', p.created_at, 'decidedAt', p.decided_at, 'decidedBy', p.decided_by,
                'decidedAs', p.decided_as, 'rejectReason', p.reject_reason,
                'rejectNote', p.reject_note, 'decisionOrigin', p.decision_origin,
                'decisionReason', p.decision_reason,
                'priorType', CASE WHEN p.op = 'update_relation' AND p.payload ? 'type'
                                  THEN coalesce(p.prior_value->>'type',
                                                (SELECT r.type FROM public.relations r
                                                  WHERE r.id = p.target_id)) END,
                'name', public.element_name(coalesce(p.target_id, p.id)))
                ORDER BY p.no) FILTER (WHERE p.no <= v_size), '[]'::jsonb),
      'next', (SELECT jsonb_build_object('decidedAt', l.decided_at, 'id', l.id)
                 FROM page l
                WHERE l.no = v_size AND EXISTS (SELECT 1 FROM page m WHERE m.no > v_size)))
      FROM page p);
END $$;

-- THE ACT OF THE OPERATOR: one proposal and its promotion, in one transaction. Only the operator
-- role holds it, so a machine still proposes and never decides. The act is written whole or not
-- at all: a refusal at the promotion rolls the proposal back with it.
CREATE OR REPLACE FUNCTION sign_change(
  p_decided_by  text,
  p_op          text,
  p_payload     jsonb,
  p_src         text[],
  p_target_kind text,
  p_target_id   uuid,
  p_names       uuid[])
RETURNS TABLE (proposal_id uuid, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_rule  text;
  v_table text;
  v_code  text;
BEGIN
  proposal_id := public.propose_change(p_op, p_payload, p_src, p_target_kind, p_target_id,
                                       p_names);
  target_id := public.apply_proposal(proposal_id, p_decided_by, NULL);
  RETURN NEXT;
EXCEPTION WHEN integrity_constraint_violation THEN
  GET STACKED DIAGNOSTICS v_rule = CONSTRAINT_NAME, v_table = TABLE_NAME, v_code = RETURNED_SQLSTATE;
  PERFORM public.raise_rule(v_rule, v_table, v_code);
  RAISE;
END $$;

-- THE MERGE DOORS OF THE OPERATOR (M12). Each one writes its act and promotes it in one
-- transaction, as the signed act does, and only the operator role holds them. A merge names the
-- survivor and the absorbed entity, and an undo names the absorbed entity alone: the door reads
-- the survivor from the merge that stands. Each act cites the hand-entered document, because the
-- identity of two entities is a judgement of the operator. A merge can keep the name of the
-- absorbed entity as a former name of the survivor, and its undo takes that name away again.
DROP FUNCTION IF EXISTS merge_entities(text, uuid, uuid);
CREATE OR REPLACE FUNCTION merge_entities(p_decided_by text, p_survivor uuid, p_absorbed uuid,
                                          p_keep_name boolean DEFAULT false)
RETURNS TABLE (proposal_id uuid, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_lock bigint;
BEGIN
  -- The advisory keys of a batch (see propose_batch): the two entities and the relations of the
  -- absorbed entity, in the order of the key. The merge waits here for each open batch that names
  -- one of them, and then it sees the acts of that batch.
  FOR v_lock IN
    SELECT DISTINCT hashtextextended('record_row:' || x.id::text, 0) AS k
      FROM (SELECT p_survivor AS id UNION SELECT p_absorbed
            UNION SELECT r.id FROM public.relations r
             WHERE (r.src_kind = 'entity' AND r.src_id = p_absorbed)
                OR (r.dst_kind = 'entity' AND r.dst_id = p_absorbed)) AS x
     ORDER BY k
  LOOP
    PERFORM pg_advisory_xact_lock(v_lock);
  END LOOP;
  proposal_id := public.propose_change('merge_entities',
                   CASE WHEN p_keep_name THEN '{"keep_name": true}'::jsonb ELSE '{}'::jsonb END,
                   ARRAY['manual'], 'entity', p_survivor, ARRAY[p_absorbed]);
  target_id := public.apply_proposal(proposal_id, p_decided_by, NULL);
  RETURN NEXT;
END $$;

-- THE PAIRS OF VESSELS OF THE RECORD WITH ONE IMO NUMBER, for the operator to merge. Three
-- vessels with one number give three pairs, and each merge takes one pair off the list.
CREATE OR REPLACE FUNCTION imo_duplicate_pairs()
RETURNS TABLE (imo text, first_id uuid, first_label text, second_id uuid, second_label text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH vessels AS (
    SELECT e.id, e.label, public.imo_key(e.attrs->'imo'->'v') AS imo
      FROM public.entities e
     WHERE e.type = 'vessel' AND public.imo_key(e.attrs->'imo'->'v') IS NOT NULL
  )
  SELECT a.imo, a.id, a.label, b.id, b.label
    FROM vessels a JOIN vessels b ON b.imo = a.imo AND b.id > a.id
   ORDER BY a.imo, a.id, b.id
$$;

-- THE MERGE CANDIDATES ACROSS A LATIN AND A CYRILLIC SPELLING. A worker command computes the
-- transliteration key of each name and stores the pairs, and the operator confirms or refuses each
-- one. A pair holds the identifiers of the day it was found. A merge deletes an absorbed row, so
-- each read resolves an identifier to its survivor of today first: a refusal then still holds
-- after a merge of one of its two entities.
CREATE OR REPLACE FUNCTION entity_today(p_id uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((SELECT a.survivor_id FROM public.entity_alias a WHERE a.absorbed_id = p_id),
                  p_id)
$$;

-- Each stored pair with the identifiers of today, the smaller one first, and the name of each.
CREATE OR REPLACE FUNCTION name_candidates_today()
RETURNS TABLE (stored_first uuid, stored_second uuid, first_id uuid, second_id uuid, key text,
               first_name text, second_name text, state text, found_at timestamptz)
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT r.first_id, r.second_id,
         CASE WHEN r.a < r.b THEN r.a ELSE r.b END,
         CASE WHEN r.a < r.b THEN r.b ELSE r.a END,
         r.key,
         CASE WHEN r.a < r.b THEN r.first_name ELSE r.second_name END,
         CASE WHEN r.a < r.b THEN r.second_name ELSE r.first_name END,
         r.state, r.found_at
    FROM (SELECT c.*, public.entity_today(c.first_id) AS a, public.entity_today(c.second_id) AS b
            FROM public.name_candidate c) r
$$;

-- The pairs that wait for the operator: two entities of the record of one type, that no merge
-- joined, and that no refusal or confirmation names today.
CREATE OR REPLACE FUNCTION name_candidates()
RETURNS TABLE (key text, type text, first_id uuid, first_label text, first_name text,
               second_id uuid, second_label text, second_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT w.key, w.type, w.first_id, w.first_label, w.first_name, w.second_id, w.second_label,
         w.second_name
    FROM (SELECT DISTINCT ON (t.first_id, t.second_id)
                 t.key, f.type, f.id AS first_id, f.label AS first_label, t.first_name,
                 s.id AS second_id, s.label AS second_label, t.second_name
            FROM public.name_candidates_today() t
            JOIN public.entities f ON f.id = t.first_id
            JOIN public.entities s ON s.id = t.second_id AND s.type = f.type
           WHERE t.state = 'proposed' AND t.first_id <> t.second_id
             AND NOT EXISTS (SELECT 1 FROM public.name_candidates_today() d
                              WHERE d.state <> 'proposed'
                                AND (d.first_id, d.second_id) = (t.first_id, t.second_id))
           ORDER BY t.first_id, t.second_id, t.found_at, t.key) w
   ORDER BY w.type, w.key, w.first_id, w.second_id
$$;

-- THE COMMAND STORES WHAT IT FOUND. A pair that a row names today, in any state, stays as it is,
-- so a refused or confirmed pair never comes back. A pair that waits and that the command did not
-- find again leaves the table: a name changed, or an entity left the record. The two entities of
-- a new pair stand in the record and have one type.
CREATE OR REPLACE FUNCTION store_name_candidates(p_pairs jsonb)
RETURNS TABLE (added integer, kept integer, dropped integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_bad text;
BEGIN
  IF jsonb_typeof(p_pairs) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the pairs are not a list' USING CONSTRAINT = 'name_candidate_shape';
  END IF;

  SELECT coalesce(g.first_id::text, '?') || ' ' || coalesce(g.second_id::text, '?') INTO v_bad
    FROM jsonb_to_recordset(p_pairs)
         AS g(first_id uuid, second_id uuid, key text, first_name text, second_name text)
    LEFT JOIN public.entities f ON f.id = g.first_id
    LEFT JOIN public.entities s ON s.id = g.second_id
   WHERE g.first_id IS NULL OR g.second_id IS NULL OR g.first_id >= g.second_id
      OR btrim(coalesce(g.key, '')) = '' OR g.first_name IS NULL OR g.second_name IS NULL
      OR f.id IS NULL OR s.id IS NULL OR f.type <> s.type
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'the pair % is not two entities of the record of one type, in order, with a key',
      v_bad USING CONSTRAINT = 'name_candidate_shape';
  END IF;

  WITH seen AS (
    SELECT DISTINCT ON (g.first_id, g.second_id) g.*
      FROM jsonb_to_recordset(p_pairs)
           AS g(first_id uuid, second_id uuid, key text, first_name text, second_name text)
     ORDER BY g.first_id, g.second_id, g.key
  ), gone AS (
    DELETE FROM public.name_candidate c
     USING public.name_candidates_today() t
     WHERE (t.stored_first, t.stored_second) = (c.first_id, c.second_id)
       AND c.state = 'proposed'
       AND NOT EXISTS (SELECT 1 FROM seen g
                        WHERE (g.first_id, g.second_id) = (t.first_id, t.second_id))
    RETURNING 1
  ), fresh AS (
    INSERT INTO public.name_candidate (first_id, second_id, key, first_name, second_name)
    SELECT g.first_id, g.second_id, g.key, g.first_name, g.second_name
      FROM seen g
     WHERE NOT EXISTS (SELECT 1 FROM public.name_candidates_today() t
                        WHERE (t.first_id, t.second_id) = (g.first_id, g.second_id))
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM fresh)::integer,
         (SELECT count(*) FROM seen)::integer - (SELECT count(*) FROM fresh)::integer,
         (SELECT count(*) FROM gone)::integer
    INTO added, kept, dropped;
  RETURN NEXT;
END $$;

-- The stored rows of the pair that waits between two entities of today, locked, or a refusal.
CREATE OR REPLACE FUNCTION name_candidate_rows(p_one uuid, p_other uuid)
RETURNS TABLE (first_id uuid, second_id uuid)
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.name_candidates() n
                  WHERE (n.first_id, n.second_id) = (LEAST(p_one, p_other), GREATEST(p_one, p_other)))
  THEN
    RAISE EXCEPTION 'no candidate that waits joins these two entities'
      USING CONSTRAINT = 'name_candidate_waits';
  END IF;
  RETURN QUERY
    SELECT c.first_id, c.second_id
      FROM public.name_candidate c
      JOIN public.name_candidates_today() t
        ON (t.stored_first, t.stored_second) = (c.first_id, c.second_id)
     WHERE c.state = 'proposed'
       AND (t.first_id, t.second_id) = (LEAST(p_one, p_other), GREATEST(p_one, p_other))
       FOR UPDATE OF c;
END $$;

-- THE OPERATOR CONFIRMS A PAIR: the absorbed entity merges into the survivor that the operator
-- chose, and its name becomes a former name of the survivor. The merge and the state of the pair
-- are written in one transaction. The rows are read before the merge, because after it both
-- identifiers resolve to the survivor.
CREATE OR REPLACE FUNCTION confirm_name_candidate(p_decided_by text, p_survivor uuid,
                                                  p_absorbed uuid)
RETURNS TABLE (proposal_id uuid, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_firsts uuid[];
  v_seconds uuid[];
BEGIN
  SELECT array_agg(r.first_id), array_agg(r.second_id) INTO v_firsts, v_seconds
    FROM public.name_candidate_rows(p_survivor, p_absorbed) r;
  SELECT m.proposal_id, m.target_id INTO proposal_id, target_id
    FROM public.merge_entities(p_decided_by, p_survivor, p_absorbed, true) m;
  UPDATE public.name_candidate c
     SET state = 'confirmed', decided_at = now(), decided_by = p_decided_by,
         merged_by = confirm_name_candidate.proposal_id
   WHERE (c.first_id, c.second_id) IN (SELECT * FROM unnest(v_firsts, v_seconds));
  RETURN NEXT;
END $$;

-- THE OPERATOR REFUSES A PAIR. The row stays, so the command never proposes the pair again.
CREATE OR REPLACE FUNCTION refuse_name_candidate(p_decided_by text, p_one uuid, p_other uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.name_candidate c
     SET state = 'refused', decided_at = now(), decided_by = p_decided_by
    FROM public.name_candidate_rows(p_one, p_other) r
   WHERE (c.first_id, c.second_id) = (r.first_id, r.second_id);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- The number of pairs in each state, for the release. A pair that waits counts when the list of
-- the operator holds it, and a confirmed pair while its merge stands: an undo leaves the pair
-- decided, so it does not come back, and it counts in no state.
CREATE OR REPLACE FUNCTION name_candidate_counts()
RETURNS TABLE (proposed integer, confirmed integer, refused integer)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT (SELECT count(*)::integer FROM public.name_candidates()),
         (SELECT count(*)::integer FROM public.name_candidate c
           WHERE c.state = 'confirmed'
             AND EXISTS (SELECT 1 FROM public.entity_alias a WHERE a.merged_by = c.merged_by)),
         (SELECT count(*)::integer FROM public.name_candidate c WHERE c.state = 'refused')
$$;

CREATE OR REPLACE FUNCTION undo_merge(p_decided_by text, p_absorbed uuid)
RETURNS TABLE (proposal_id uuid, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_survivor uuid;
BEGIN
  SELECT m.target_id INTO v_survivor
    FROM public.entity_alias a JOIN public.proposals m ON m.id = a.merged_by
   WHERE a.absorbed_id = p_absorbed;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no merge that stands absorbed the entity %', p_absorbed
      USING CONSTRAINT = 'merge_stands', HINT = 'absorbedId';
  END IF;
  proposal_id := public.propose_change('undo_merge', '{}'::jsonb, ARRAY['manual'], 'entity',
                                       p_absorbed, ARRAY[v_survivor]);
  target_id := public.apply_proposal(proposal_id, p_decided_by, NULL);
  RETURN NEXT;
END $$;

-- THE CLAIM. It is a door and not a table write, because no role holds UPDATE on any table, and
-- a worker that could write `jobs` directly could also write it into a state no claim produced.
--
-- SKIP LOCKED KEEPS TWO CLAIMS OFF ONE ROW. The row is locked for the length of the caller's
-- transaction, so a second claim walks past it instead of waiting behind it.
--
-- IT TAKES A WORK KIND AND NEVER A `store_only` ROW. The kind goes back to the caller, because
-- the runner that routes the row has to know which path it takes. A lead has no document, and its
-- text goes back with it: the worker reads the text of the lead that it holds and of no other.
--
-- IT TAKES NO NAME. The taker is stamped from session_user by a trigger, because a label the
-- caller supplies proves nothing about who holds the row. The earlier signatures are dropped
-- here: a re-runnable file that only replaces would leave them side by side.
DROP FUNCTION IF EXISTS claim_job(text);
DROP FUNCTION IF EXISTS claim_job();
CREATE OR REPLACE FUNCTION claim_job()
RETURNS TABLE (job_id uuid, job_document text, job_kind text, job_lead text, job_mapping uuid,
               job_author text, job_budget integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  SELECT j.id INTO v_id
    FROM public.jobs j
   WHERE j.status = 'queued'
     AND j.kind IN ('extract_text','map_structured','load_mapped','research_lead','rate_author')
     -- A rating waits for the approval of the reference set: with no set, no model can compare.
     AND (j.kind <> 'rate_author' OR EXISTS (SELECT 1 FROM public.reference_approval))
   ORDER BY j.created_at, j.id
   LIMIT 1
   FOR UPDATE SKIP LOCKED;

  -- An empty queue is not a failure. The caller gets no row and waits.
  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.jobs j
     SET status     = 'running',
         claimed_at = now(),
         updated_at = now()
   WHERE j.id = v_id
  RETURNING j.id, j.document_id, j.kind, j.lead, j.mapping, j.author, j.token_budget
       INTO job_id, job_document, job_kind, job_lead, job_mapping, job_author, job_budget;

  RETURN NEXT;
END $$;


-- THE WAY BACK AFTER A CRASH. A runner that stops in the middle of a job leaves its row `running`,
-- and the open-job index then refuses a new job of that kind for that document. The runner calls
-- this at its start, before its first claim, so the work continues.
--
-- ONLY THE ROWS OF THE CALLER GO BACK. One runner works for one operator, so at its start no job
-- of its role is in the hands of a live process.
CREATE OR REPLACE FUNCTION requeue_running_jobs()
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_requeued int;
BEGIN
  UPDATE public.jobs j
     SET status     = 'queued',
         claimed_at = NULL,
         updated_at = now()
   WHERE j.status = 'running' AND j.claimed_by = session_user;

  GET DIAGNOSTICS v_requeued = ROW_COUNT;
  RETURN v_requeued;
END $$;

-- THE OPERATOR TRIES A FAILED RATING AGAIN. A rating that failed by a fault leaves its name F
-- until a new act of the name. The operator puts each such job back in the queue in one call, and
-- the door gives the names. Each job costs one call to the model at the next run.
--
-- A REFUSED RATING STAYS FAILED. A job with a refusal (so with refused parts) does not go back:
-- the model refused the name, and the same question gets the same refusal.
--
-- A JOB BACK IN THE QUEUE STARTS WITH NO ATTEMPT: no taker, no end and no reason. The row keeps no
-- record of the earlier attempt, so the door returns the reason of that attempt with each name,
-- and the command prints it.
--
-- ONE JOB FOR ONE NAME. Only the newest failed job of a name goes back, and only when no other
-- job of the name waits, runs, is done or holds a refusal. The unique index of the jobs would
-- refuse a second one, and that refusal would stop the whole call. The earlier signature returned
-- the refusal too, so it is dropped first.
DROP FUNCTION IF EXISTS requeue_failed_ratings();
CREATE OR REPLACE FUNCTION requeue_failed_ratings()
RETURNS TABLE (author text, failure_reason text)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH newest AS (
    SELECT DISTINCT ON (f.author) f.id, f.author, f.failure_reason
      FROM public.jobs f
     WHERE f.kind = 'rate_author' AND f.status = 'failed' AND f.refusal IS NULL
     ORDER BY f.author, f.created_at DESC, f.id DESC
  )
  UPDATE public.jobs j
     SET status         = 'queued',
         failure_reason = NULL,
         claimed_by     = NULL,
         claimed_at     = NULL,
         finished_at    = NULL,
         updated_at     = now()
    FROM newest n
   WHERE j.id = n.id
     AND NOT EXISTS (SELECT 1 FROM public.jobs o
                      WHERE o.kind = 'rate_author' AND o.author = n.author AND o.id <> n.id
                        AND (o.status IN ('queued','running','done')
                             OR (o.status = 'failed' AND o.refusal IS NOT NULL)))
  RETURNING j.author, n.failure_reason
$$;

-- THE WAIT OF THE RUNNER ON AN EMPTY QUEUE, AS ONE STRICT READ. The number is a row, and a row
-- that is absent stops the runner loudly. The door returns this number and no other row of the
-- table. The earlier signature returned three numbers, so it is dropped first.
DROP FUNCTION IF EXISTS runner_settings();
CREATE OR REPLACE FUNCTION runner_settings()
RETURNS TABLE (empty_wait_seconds double precision)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  SELECT p.value::double precision INTO empty_wait_seconds
    FROM public.parameter p WHERE p.key = 'runner_empty_wait_seconds';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the parameter runner_empty_wait_seconds is absent, and no default stands';
  END IF;
  RETURN NEXT;
END $$;

-- THE END OF A JOB THAT FAILED. The runner calls it on the first failure, so the operator sees
-- the reason and can queue the document again.
--
-- ONLY A RUNNING ROW ENDS, and the reason is required: a `failed` row with no reason gives the
-- operator nothing to act on. No failure kind is written, because the three kinds name the fault
-- of one call to the model, and this is the end of the job.
--
-- THE FAILURE IS WRITTEN EVEN WHEN A RULE RAISES. The rules run on the units of the job after the
-- status write. A rule that raises would undo the write, and the job would stay running: the next
-- start puts it back in the queue, and it runs and pays for its model calls again. The fault of
-- the rules stays in the server log as a warning.
CREATE OR REPLACE FUNCTION fail_job(p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_reason IS NULL OR btrim(p_reason, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a failed job states why it failed';
  END IF;
  UPDATE public.jobs
     SET status = 'failed', failure_reason = p_reason, finished_at = now(), updated_at = now()
   WHERE id = p_id AND status = 'running';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % is not running, and only a running job fails', p_id;
  END IF;
  BEGIN
    PERFORM public.run_rules(public.units_of_job(p_id));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'the rules of failed job % raised: %', p_id, SQLERRM;
  END;
END $$;


-- THE DOOR THAT ASKS FOR WORK. A stored document starts none, so this is the one way a work job
-- appears. It takes a work kind alone, because `store_only` is written by put_document and is
-- never queued. A document with no bytes has nothing to read, so it is refused. The unique index
-- of the table refuses a second open job of one kind for one document, and it answers for two
-- callers at one instant, which a check made here could not. The door words that refusal itself,
-- so no caller reads the name of the index.
-- A MAPPING JOB CAN NAME THE TEXT SET OF A WORKBOOK TABLE. The set must exist, so the job never
-- reads "the newest set" by chance. The earlier signature is dropped: a re-runnable file that only
-- replaces would leave both side by side.
DROP FUNCTION IF EXISTS enqueue_job(text,text);
CREATE OR REPLACE FUNCTION enqueue_job(p_document text, p_kind text, p_text_set text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_id    uuid;
  v_bytes text;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('extract_text','map_structured') THEN
    RAISE EXCEPTION
      'a job asks for extract_text or map_structured, and this one asked for %',
      coalesce(p_kind, 'nothing')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_text_set IS NOT NULL AND p_kind <> 'map_structured' THEN
    RAISE EXCEPTION 'only a mapping job names a text set'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_text_set IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.document_text t
                                             WHERE t.document_id = p_document::doc_id
                                               AND t.extractor = p_text_set) THEN
    RAISE EXCEPTION 'document % holds no text set named %', p_document, p_text_set
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT d.s3_key INTO v_bytes FROM public.documents d WHERE d.id = p_document::doc_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF v_bytes IS NULL THEN
    RAISE EXCEPTION 'document % holds no bytes, so no work can read it', p_document
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  BEGIN
    INSERT INTO public.jobs (document_id, kind, text_set)
    VALUES (p_document::doc_id, p_kind, p_text_set)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'document % has a job of kind % that is queued or runs already',
      p_document, p_kind
      USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'jobs_one_open_per_kind';
  END;
  RETURN v_id;
END $$;

-- THE DOOR THAT STARTS A LEAD. The operator and the research AI give a short text, and the worker
-- searches and stores the sources for it. The role that asked is kept from the connection, never
-- from a label of the caller. The worker role holds no grant on it, so the agent that runs a lead
-- starts no lead of its own.
CREATE OR REPLACE FUNCTION start_lead(p_lead text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF p_lead IS NULL OR btrim(p_lead, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a lead states what to search for'
      USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'jobs_lead_text';
  END IF;
  INSERT INTO public.jobs (kind, lead, lead_by)
  VALUES ('research_lead', btrim(p_lead, E' \t\n\r\f\v'), session_user)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- THE ONLY WAY INTO search_record (ADR 0040). An item must fit the entity: an operator is searched
-- for a located asset, a parent for a party, and a downstream link for a field or a pipeline
-- segment. Each document must hold a text, because a search reads the text. The author is the
-- role of the connection.
--
-- A SEARCH OF A REGISTER (#1570) states its four values together: the case, the register, the day
-- of the search and the query. It is a search for the parent of a party, and its documents hold
-- the stored answer of the register. THE LIST OF THE REGISTERS IS HERE: a new register is one more
-- key of the list below and of the tool, and no migration. `other` is a register that the list
-- does not hold, and its note names it, so a count by register stays exact.
DROP FUNCTION IF EXISTS record_nothing_found(uuid,text,text[],text);
CREATE OR REPLACE FUNCTION record_nothing_found(
  p_entity uuid, p_item text, p_documents text[], p_note text,
  p_case text DEFAULT NULL, p_register text DEFAULT NULL, p_searched_on date DEFAULT NULL,
  p_query text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_type    text;
  v_kind    text;
  v_located boolean;
  v_unread  text;
  v_id      uuid;
BEGIN
  SELECT e.type, e.attrs #>> '{asset_kind,v}', e.geom IS NOT NULL
    INTO v_type, v_kind, v_located
    FROM public.entities e WHERE e.id = p_entity;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'entity % does not exist', p_entity USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT coalesce(
       CASE p_item
         WHEN 'operator' THEN
           v_located AND v_type NOT IN ('military_unit', 'company', 'bank', 'person', 'state_body')
         WHEN 'parent' THEN v_type IN ('company', 'bank', 'person', 'state_body')
         WHEN 'downstream' THEN v_kind IN ('field', 'pipeline_segment')
       END, false) THEN
    RAISE EXCEPTION 'the item % does not fit entity %: operator is for a located asset, parent for a company, a bank, a person or a state body, downstream for a field or a pipeline segment',
      coalesce(p_item, 'nothing'), p_entity
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF coalesce(cardinality(p_documents), 0) = 0 THEN
    RAISE EXCEPTION 'a record names the documents that were read'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF num_nonnulls(p_case, p_register, p_searched_on, p_query) > 0 THEN
    IF p_register IS NULL THEN
      RAISE EXCEPTION 'a search of a register names the register'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_case IS NULL OR p_searched_on IS NULL
       OR coalesce(btrim(p_query, E' \t\n\r\f\v'), '') = '' THEN
      RAISE EXCEPTION 'a search of a register states its case, the day of the search and the query'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_case NOT IN ('not_published', 'no_record') THEN
      RAISE EXCEPTION 'the case % is not one of not_published, no_record', p_case
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_register NOT IN ('ru_egrul', 'uk_psc', 'hk_companies_registry', 'other') THEN
      RAISE EXCEPTION 'the register % is not in the list: ru_egrul, uk_psc, hk_companies_registry, other',
        p_register USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_register = 'other' AND coalesce(btrim(p_note, E' \t\n\r\f\v'), '') = '' THEN
      RAISE EXCEPTION 'the note names a register that the list does not hold'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_item IS DISTINCT FROM 'parent' THEN
      RAISE EXCEPTION 'a search of a register is a search for the parent of a party'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    -- One day of margin: the caller can be one day ahead of the UTC day of the database.
    IF p_searched_on > (now() AT TIME ZONE 'UTC')::date + 1 THEN
      RAISE EXCEPTION 'the day of the search % is in the future', p_searched_on
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END IF;
  SELECT coalesce(d, 'nothing') INTO v_unread
    FROM unnest(p_documents) AS d
   WHERE NOT EXISTS (SELECT 1 FROM public.document_text t WHERE t.document_id = d)
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'document % holds no stored text, so no search read it', v_unread
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.search_record (entity_id, item, documents, note, author,
                                    register_case, register, searched_on, query)
  VALUES (p_entity, p_item, p_documents, nullif(btrim(p_note, E' \t\n\r\f\v'), ''), session_user,
          p_case, p_register, p_searched_on, btrim(p_query, E' \t\n\r\f\v'))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- THE RECORD OF WHAT A LEAD STORED. Only the worker that runs the lead calls it, and only while
-- the lead runs. A second record of one document is no fault, and it writes nothing.
CREATE OR REPLACE FUNCTION record_lead_document(p_job uuid, p_document text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.jobs j
   WHERE j.id = p_job AND j.kind = 'research_lead' AND j.status = 'running';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % is not a running lead, and only a running lead stores a document', p_job
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.lead_document (job_id, document_id) VALUES (p_job, p_document::doc_id)
  ON CONFLICT DO NOTHING;
END $$;

-- THE LEADS, FOR THE OPERATOR. Each lead comes with its text, its state and the documents that it
-- stored, the newest lead first. The text is private, so only the operator role holds this read.
CREATE OR REPLACE FUNCTION lead_jobs()
RETURNS TABLE (job_id uuid, lead text, lead_by text, job_status text, job_reason text,
               created_at timestamptz, documents jsonb)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT j.id, j.lead, j.lead_by, j.status, j.failure_reason, j.created_at,
         coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'url', d.uri)
                                    ORDER BY l.created_at, d.id)
                     FROM public.lead_document l
                     JOIN public.documents d ON d.id = l.document_id
                    WHERE l.job_id = j.id), '[]'::jsonb)
    FROM public.jobs j
   WHERE j.kind = 'research_lead'
   ORDER BY j.created_at DESC, j.id
$$;

-- THE NAME OF AN ELEMENT FOR THE REVIEW: the label of an entity, in the record or in its act, and
-- for a relation its source, the words of its type and its target. The act gives the name also
-- when the operator rejected it, so the review names an end that was rejected. A relation names its
-- ends by their labels only, so a name never walks a chain of relations.
--
-- Departure: PL/pgSQL and not SQL. The page names about a thousand units, and a SQL function
-- that cannot be inlined is planned again at each call. Measured on 7 October 2026: 2.8 s for one
-- page of the v1 import, against 0.2 s with the plans that PL/pgSQL keeps.
CREATE OR REPLACE FUNCTION entity_label(p_id uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_label text;
BEGIN
  SELECT e.label INTO v_label FROM public.entities e WHERE e.id = p_id;
  IF v_label IS NULL THEN
    SELECT w.payload->>'label' INTO v_label FROM public.proposals w
     WHERE w.id = p_id AND w.op = 'create_entity';
  END IF;
  RETURN v_label;
END $$;

CREATE OR REPLACE FUNCTION relation_name(p_src uuid, p_type text, p_dst uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_words text;
BEGIN
  SELECT t.label INTO v_words FROM public.relation_type t WHERE t.key = p_type;
  RETURN coalesce(public.entity_label(p_src), 'an element') || ' ' || coalesce(v_words, p_type)
         || ' ' || coalesce(public.entity_label(p_dst), 'an element');
END $$;

CREATE OR REPLACE FUNCTION element_name(p_id uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_name text := public.entity_label(p_id);
  v_src  uuid;
  v_type text;
  v_dst  uuid;
BEGIN
  IF v_name IS NOT NULL THEN RETURN v_name; END IF;
  SELECT r.src_id, r.type, r.dst_id INTO v_src, v_type, v_dst
    FROM public.relations r WHERE r.id = p_id;
  IF NOT FOUND THEN
    SELECT (w.payload->>'src_id')::uuid, w.payload->>'type', (w.payload->>'dst_id')::uuid
      INTO v_src, v_type, v_dst
      FROM public.proposals w
     WHERE w.id = p_id AND w.op = 'create_relation';
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  RETURN public.relation_name(v_src, v_type, v_dst);
END $$;

-- WHAT ONE DECISION TAKES: the name of the unit, or of the one relation, and the count of its
-- pending entities, relations and other acts. The writer reads it in the statement of the
-- decision, with the snapshot of that statement, so it reads the acts that the decision writes or
-- rejects: a promotion writes the whole unit or nothing, and a rejection takes every act that
-- waits. A relation named alone is that relation. Only the operator role holds it.
CREATE OR REPLACE FUNCTION decision_said(p_unit uuid, p_relation uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT jsonb_build_object(
    'name', coalesce((SELECT CASE WHEN h.op = 'create_observation'
                                  THEN concat_ws(' ', h.payload->>'measure', h.payload->>'period',
                                                 h.payload->>'reporter')
                                  ELSE public.element_name(
                                         CASE WHEN h.op IN ('create_entity', 'create_relation')
                                              THEN h.id ELSE h.target_id END) END
                        FROM public.proposals h WHERE h.id = coalesce(p_relation, p_unit)), ''),
    'entities', count(*) FILTER (WHERE a.op = 'create_entity'),
    'relations', count(*) FILTER (WHERE a.op = 'create_relation'),
    'others', count(*) FILTER (WHERE a.op NOT IN ('create_entity', 'create_relation')))
    FROM public.proposals a
   WHERE a.status = 'pending'
     AND (CASE WHEN p_relation IS NULL THEN a.unit_id = p_unit ELSE a.id = p_relation END)
$$;

-- THE CITED WORDS OF THE NAMED ACTS, each with the two lines before and after them. The offsets
-- of a citation count code points.
--
-- Departure: each cited page is cut into lines once, and each citation is placed by the start of
-- its line. A substr of a long page counts the code points from its start at each call. Measured
-- on 7 October 2026: the one page of the v1 import holds about 500,000 characters, and a substr
-- for each citation took 2.7 s for a page of 200 units.
--
-- A citation with a transcription gives its words as they are, with no line before or after, and
-- `transcribed` says that the AI read them from the image. `modality` says how the passage
-- supports the act.
--
-- External constraint: CREATE OR REPLACE cannot change the columns of a function, so each apply
-- drops it first. No view, no grant and no function body that the catalogue tracks depends on it.
DROP FUNCTION IF EXISTS cited_passages(uuid[]);
CREATE FUNCTION cited_passages(p_claims uuid[])
RETURNS TABLE (claim_id uuid, doc_id text, page int, before text, cited text, after text,
               transcribed boolean, modality text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_page  record;
  v_cite  record;
  v_lines text[];
  v_at    int[];
  v_first int;
  v_last  int;
  v_count int;
BEGIN
  RETURN QUERY
    SELECT c.claim_id, c.doc_id::text, c.page, ''::text, c.transcription, ''::text, true,
           c.modality
      FROM public.citation c
     WHERE c.claim_id = ANY (p_claims) AND c.transcription IS NOT NULL;
  transcribed := false;
  FOR v_page IN SELECT DISTINCT c.doc_id, c.text_extractor, c.page FROM public.citation c
                 WHERE c.claim_id = ANY (p_claims) AND c.transcription IS NULL LOOP
    SELECT string_to_array(t.text, E'\n') INTO v_lines FROM public.document_text t
     WHERE t.document_id = v_page.doc_id AND t.extractor = v_page.text_extractor
       AND t.page = v_page.page;
    CONTINUE WHEN v_lines IS NULL;
    v_count := cardinality(v_lines);
    -- v_at[i] is the offset of the first code point of line i; one more entry closes the page.
    v_at := ARRAY[0];
    FOR i IN 1 .. v_count LOOP
      v_at := v_at || (v_at[i] + char_length(v_lines[i]) + 1);
    END LOOP;
    v_first := 1;
    FOR v_cite IN SELECT c.claim_id, c.start, c."end", c.modality FROM public.citation c
                   WHERE c.claim_id = ANY (p_claims) AND c.doc_id = v_page.doc_id
                     AND c.text_extractor = v_page.text_extractor AND c.page = v_page.page
                     AND c.transcription IS NULL
                   ORDER BY c.start, c.claim_id LOOP
      WHILE v_first < v_count AND v_at[v_first + 1] <= v_cite.start LOOP
        v_first := v_first + 1;
      END LOOP;
      v_last := v_first;
      WHILE v_last < v_count AND v_at[v_last + 1] < v_cite."end" LOOP
        v_last := v_last + 1;
      END LOOP;
      claim_id := v_cite.claim_id;
      modality := v_cite.modality;
      doc_id := v_page.doc_id;
      page := v_page.page;
      -- A slice of an array (`v_lines[a:b]`) copies the whole array, and the one page of the v1
      -- import holds 58,000 lines. So `before` and `after` read each line by its own subscript.
      -- A citation of many lines keeps the slice: it is rare, and its copy is linear.
      before := '';
      FOR i IN greatest(1, v_first - 2) .. v_first - 1 LOOP
        before := before || v_lines[i] || E'\n';
      END LOOP;
      before := before || substr(v_lines[v_first], 1, v_cite.start - v_at[v_first]);
      IF v_first = v_last THEN
        cited := substr(v_lines[v_first], v_cite.start - v_at[v_first] + 1,
                        v_cite."end" - v_cite.start);
      ELSE
        cited := array_to_string(
                   substr(v_lines[v_first], v_cite.start - v_at[v_first] + 1)
                   || v_lines[v_first + 1:v_last - 1]
                   || substr(v_lines[v_last], 1, v_cite."end" - v_at[v_last]), E'\n');
      END IF;
      after := substr(v_lines[v_last], v_cite."end" - v_at[v_last] + 1);
      FOR i IN v_last + 1 .. least(v_count, v_last + 2) LOOP
        after := after || E'\n' || v_lines[i];
      END LOOP;
      RETURN NEXT;
    END LOOP;
  END LOOP;
END $$;

-- THE ACT THAT PUTS AN ENTITY UNDER ITS PARENT: the first act, by its hour, that proposes the
-- relation "subordinate to" from the entity. With p_pending, only an act that waits. The parent of
-- an entity, the faults, the tree of a group and the order of the queue read this one rule. No row
-- says that no act puts the entity under a parent. No role holds this step.
--
-- Departure: no fixed search path, so the planner puts the body inside the query that calls it.
-- The body names each table with its schema, and the function runs with the rights of its caller.
-- Measured on 8 October 2026: as a function of its own, it took 0.3 s of the check of the faults
-- of the queue.
CREATE OR REPLACE FUNCTION parent_link(p_child uuid, p_pending boolean)
RETURNS SETOF public.proposals
LANGUAGE sql STABLE AS $$
  SELECT w.* FROM public.proposals w
   WHERE w.names @> ARRAY[p_child] AND w.op = 'create_relation'
     AND w.payload->>'type' = 'subordinate_to' AND (w.payload->>'src_id')::uuid = p_child
     AND (w.status = 'pending' OR NOT p_pending)
   ORDER BY w.created_at, w.id
   LIMIT 1
$$;

-- THE PARENT OF AN ENTITY OF THE RECORD: the target of its relation "subordinate to", in the queue
-- or in the record. A pending act comes first, because it is the newest claim.
CREATE OR REPLACE FUNCTION parent_of(p_id uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_parent uuid;
BEGIN
  SELECT (l.payload->>'dst_id')::uuid INTO v_parent FROM public.parent_link(p_id, true) AS l;
  IF v_parent IS NULL THEN
    SELECT r.dst_id INTO v_parent FROM public.relations r
     WHERE r.src_id = p_id AND r.src_kind = 'entity' AND r.type = 'subordinate_to'
     ORDER BY r.valid_to DESC NULLS FIRST, r.id
     LIMIT 1;
  END IF;
  RETURN v_parent;
END $$;

-- THE SUBJECT OF A GROUP. A group with a tree (an entity of the group put under a parent) is named
-- by the top of its tree: its entity that is under no other entity of the group. A group with no
-- tree, as the extractor gives, is named by the document that its acts cite most. A group with no
-- top, because its parents make a circle, or with no document, is named by its first entity. An
-- act keeps its group after the decision, so the subject stays the same while the operator decides
-- the group.
CREATE OR REPLACE FUNCTION group_subject(p_batch uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_subject text;
  v_tree    boolean;
BEGIN
  SELECT EXISTS (
           SELECT 1 FROM public.proposals r
             JOIN public.proposals c ON c.id = (r.payload->>'src_id')::uuid
                                    AND c.op = 'create_entity' AND c.batch_id = p_batch
            WHERE r.batch_id = p_batch AND r.op = 'create_relation'
              AND r.payload->>'type' = 'subordinate_to')
    INTO v_tree;
  IF v_tree THEN
    SELECT g.payload->>'label' INTO v_subject
      FROM public.proposals g
     WHERE g.batch_id = p_batch AND g.op = 'create_entity'
       AND NOT EXISTS (
             SELECT 1 FROM public.proposals r
               JOIN public.proposals d ON d.id = (r.payload->>'dst_id')::uuid
              WHERE r.op = 'create_relation' AND r.batch_id = p_batch
                AND r.payload->>'type' = 'subordinate_to' AND (r.payload->>'src_id')::uuid = g.id
                AND d.op = 'create_entity' AND d.batch_id = p_batch)
     ORDER BY g.created_at, g.payload->>'label', g.id
     LIMIT 1;
  ELSE
    SELECT d.title INTO v_subject
      FROM public.proposals g, unnest(g.src) AS s(doc)
      JOIN public.documents d ON d.id = s.doc
     WHERE g.batch_id = p_batch
     GROUP BY d.id, d.title
     ORDER BY count(*) DESC, d.id
     LIMIT 1;
  END IF;
  IF v_subject IS NULL THEN
    SELECT g.payload->>'label' INTO v_subject
      FROM public.proposals g
     WHERE g.batch_id = p_batch AND g.op = 'create_entity'
     ORDER BY g.created_at, g.payload->>'label', g.id
     LIMIT 1;
  END IF;
  RETURN v_subject;
END $$;

-- THE WORDS OF A DISPUTE. The checks store their verdict as a code and a value by the name of its
-- field, and the operator reads words. A reason with no code stays as it is. A ref of an item that
-- an older checker wrote, such as "e3", stays too: the record keeps no ref and no order of the
-- items of a batch, so no act answers to it. The propose tool now writes the name in its place.
-- No role holds this step: the reads of the operator call it.
CREATE OR REPLACE FUNCTION dispute_said(p_reason text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, pg_temp AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           regexp_replace(p_reason,
             'the checker says not_supported',
             'the checker finds that the passage does not support the act', 'g'),
           'the checker says unclear', 'the checker finds the passage unclear', 'g'),
           '(states |, )label "', '\1the name "', 'g'),
           '(states |, )validFrom "', '\1the start date "', 'g'),
           '(states |, )validTo "', '\1the end date "', 'g'),
           '(states |, )attrs\.', '\1', 'g')
$$;

-- THE GAP BETWEEN TWO PLACES OF ONE ENTITY, for the reason of a doubt of place. Any other place
-- stays a doubt (S3): the gap only tells the operator how far apart the two points are. A point
-- has a role (the attribute point_role: plant, port, gate or berth). Two points of one role that
-- are more than the limit of that role apart (1 km for a plant or a port, 200 m for a gate or a
-- berth) are two different places, and the reason says so. Two points of two roles are not
-- compared: an office entrance and the process units of a plant are both right. The distance is
-- the shortest one on the WGS 84 ellipsoid, in whole metres.
CREATE OR REPLACE FUNCTION place_gap_said(p_held geometry, p_given geometry, p_held_role text,
                                          p_given_role text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH gap AS (
    SELECT round(public.ST_Distance(public.ST_SetSRID(p_held, 4326)::public.geography,
                                    public.ST_SetSRID(p_given, 4326)::public.geography))::bigint
             AS metres,
           -- A limit holds only for two points of one known role: a point with no role can be
           -- any of them.
           CASE WHEN p_held_role = p_given_role THEN
             CASE p_held_role WHEN 'plant' THEN 1000 WHEN 'port' THEN 1000
                              WHEN 'gate' THEN 200 WHEN 'berth' THEN 200 END END AS limit_metres
  )
  SELECT coalesce(', ' || g.metres || ' m apart' ||
         CASE
           WHEN p_held_role IS NOT NULL AND p_given_role IS NOT NULL
                AND p_held_role <> p_given_role
             THEN ', and the two points have two roles (' || p_held_role || ', ' || p_given_role
                  || '), so they are not compared'
           WHEN g.limit_metres IS NOT NULL AND g.metres > g.limit_metres
             THEN ', more than the ' || g.limit_metres || ' m of one ' || p_held_role
                  || ': two sources give two places'
           ELSE '' END, '')
    FROM gap g
$$;

-- THE FAULTS OF EACH UNIT, AND ITS STATE. The queue, the promotion and the group action read this
-- one check, so the screen and the record always agree on "clean". Each fault has a level:
--
--   blocks       Promote cannot write the unit: an end waits in another group or in a circle, was
--                rejected or does not exist; a relation points to itself or to a relation that is
--                not in the record; an end date goes on a relation that ended already; an act of a
--                machine cites no passage. The operator names the
--                documents of an own act, and a mapping names its whole document: they cite no
--                passage.
--   waits        Promote of this unit alone waits for an entity of its own group. The unit stays
--                clean, because the group action writes the parent before the child.
--   not_clean    The operator decides the unit alone, and never in a group action: a dispute; two
--                acts that set one key differently, or two acts that end one relation; a source that reports a claim and does not
--                state a fact; the same name and type under the same parent; a vessel with the IMO
--                number of another vessel, in the record or in the queue; an unknown type; a
--                claim that the operator rejected before (the newest rejection gives the day, and
--                the key of its reason and its note, which stay private to the operator); a value
--                that an import broke; an entity whose link to a rejected parent the operator
--                rejected, so that it has no parent now; a point of a reference dataset in whole
--                degrees, or the same as the point of another site of the record.
--   information  The unit stays clean: sources from the parent (a decision of the operator for the
--                v1 import), an approximate position, a note, the same name under another parent.
--
-- A relation alone (a link, or a relation with no group) waits until each end is in the record.
--
-- THE V1 IMPORT SAYS "SOURCES FROM THE PARENT" in two places, and only an act of the v1 import is
-- read for it. A new import writes the parent in the payload, where the promotion does not copy
-- it. The acts of the first import have it only in the cited line, which the importer ends with
-- "| sources of <name> (v1 <id>): <addresses>".
--
-- THE CHECK READS A LIST OF UNITS AT ONCE, so a group action checks its whole list in one call.
--
-- Departure: PL/pgSQL and not SQL, for the plans that it keeps (see the name of an element).
CREATE OR REPLACE FUNCTION unit_faults(p_units uuid[])
RETURNS TABLE (unit_id uuid, state text, faults jsonb)
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RETURN QUERY
  WITH acts AS (
    SELECT a.* FROM public.proposals a
     WHERE a.unit_id = ANY (p_units) AND a.status = 'pending'
  ), units AS (
    -- The group of a unit is the group of its head act: a relation of another group can join it.
    SELECT a.unit_id, (array_agg(a.batch_id ORDER BY a.id <> a.unit_id, a.id))[1] AS batch_id,
           bool_or(a.op = 'create_entity' AND a.id = a.unit_id) AS entity_unit
      FROM acts a GROUP BY a.unit_id
  ), ends AS (
    SELECT a.id AS act, a.unit_id, e.ref,
           CASE WHEN e.kind = 'relation'
                THEN EXISTS (SELECT 1 FROM public.relations r WHERE r.id = e.ref)
                ELSE EXISTS (SELECT 1 FROM public.entities x WHERE x.id = e.ref) END AS held
      FROM acts a,
           LATERAL (VALUES ((a.payload->>'src_id')::uuid,
                            coalesce(a.payload->>'src_kind', 'entity')),
                           ((a.payload->>'dst_id')::uuid,
                            coalesce(a.payload->>'dst_kind', 'entity')),
                           (a.target_id, a.target_kind)) AS e(ref, kind)
     WHERE e.ref IS NOT NULL AND e.ref <> a.id
  ), placed AS (
    SELECT DISTINCT ON (n.act, n.ref) n.*, u.entity_unit, u.batch_id, w.status AS end_status,
           w.op AS end_op, w.unit_id AS end_unit, w.batch_id AS end_batch,
           w.decided_at AS end_decided, coalesce(public.element_name(n.ref), n.ref::text) AS name
      FROM ends n
      JOIN units u ON u.unit_id = n.unit_id
      LEFT JOIN public.proposals w ON w.id = n.ref
     WHERE NOT n.held
       AND w.unit_id IS DISTINCT FROM n.unit_id
     ORDER BY n.act, n.ref
  ), circles AS (
    SELECT DISTINCT ON (p.unit_id) p.unit_id, p.act, p.name
      FROM placed p
     WHERE p.end_status = 'pending'
       AND p.unit_id IN (SELECT public.unit_waits_for(p.end_unit))
     ORDER BY p.unit_id, p.name
  ), waits AS (
    SELECT p.*, coalesce(p.entity_unit AND p.end_batch = p.batch_id, false) AS own_group
      FROM placed p
     WHERE p.end_status = 'pending' AND p.end_op = 'create_entity'
       AND p.unit_id NOT IN (SELECT c.unit_id FROM circles c)
  ), sets AS (
    SELECT a.unit_id,
           CASE a.op WHEN 'create_entity' THEN a.id::text
                     WHEN 'create_relation'
                       THEN concat_ws(' ', a.payload->>'type', a.payload->>'src_id',
                                      a.payload->>'dst_id')
                     ELSE a.target_id::text END AS element,
           s.key, s.value
      FROM acts a,
           LATERAL (SELECT t.k, t.v->'v'
                      FROM jsonb_each(coalesce(a.payload->'attrs', '{}'::jsonb)) AS t(k, v)
                    UNION ALL
                    SELECT f.k, a.payload->f.k FROM unnest(ARRAY['valid_from', 'valid_to']) AS f(k)
                     WHERE a.payload ? f.k) AS s(key, value)
  ), subjects AS (
    SELECT b.batch_id, coalesce(public.group_subject(b.batch_id), 'with no subject') AS subject
      FROM (SELECT DISTINCT w.batch_id FROM public.proposals w
             WHERE w.status = 'pending' AND w.batch_id IS NOT NULL) AS b
  ), named AS (
    -- A pending entity is not in the record, so its parent is in a pending act.
    SELECT a.unit_id, a.id, public.name_key(a.payload->>'label') AS key,
           a.payload->>'type' AS type, (pa.payload->>'dst_id')::uuid AS parent,
           pa.claim_key AS parent_key
      FROM acts a
      LEFT JOIN LATERAL public.parent_link(a.id, true) AS pa ON true
     WHERE a.op = 'create_entity'
  ), twins AS (
    -- TWO PENDING EVENTS WITH ONE NAME ARE NO TWINS. The name of an event is its kind, its site
    -- and its day, so two posts that give one name are two witnesses of one claim, and they
    -- corroborate each other. An event that the record holds already stays a twin.
    SELECT n.unit_id, n.parent, o.payload->>'label' AS label,
           (pa.payload->>'dst_id')::uuid AS other_parent,
           CASE WHEN o.batch_id IS NULL THEN 'waits in the queue (no group)'
                ELSE 'waits in the queue (group ' || sb.subject || ')' END AS place
      FROM named n
      JOIN public.proposals o ON o.status = 'pending' AND o.op = 'create_entity' AND o.id <> n.id
                             AND o.payload->>'type' = n.type AND n.type <> 'event'
                             AND public.name_key(o.payload->>'label') = n.key
      LEFT JOIN LATERAL public.parent_link(o.id, true) AS pa ON true
      LEFT JOIN subjects sb ON sb.batch_id = o.batch_id
    UNION ALL
    SELECT n.unit_id, n.parent, e.label, public.parent_of(e.id), 'is in the record'
      FROM named n
      JOIN public.entities e ON e.type = n.type AND public.name_key(e.label) = n.key
  ), imos AS (
    SELECT a.unit_id, a.id, public.imo_key(a.payload #> '{attrs,imo,v}') AS imo
      FROM acts a
     WHERE a.op = 'create_entity' AND a.payload->>'type' = 'vessel'
       AND public.imo_key(a.payload #> '{attrs,imo,v}') IS NOT NULL
  ), same_imo AS (
    SELECT n.unit_id, n.imo, o.payload->>'label' AS label, o.id AS other,
           CASE WHEN o.batch_id IS NULL THEN 'waits in the queue (no group)'
                ELSE 'waits in the queue (group ' || sb.subject || ')' END AS place
      FROM imos n
      JOIN public.proposals o ON o.status = 'pending' AND o.op = 'create_entity' AND o.id <> n.id
                             AND o.payload->>'type' = 'vessel'
                             AND public.imo_key(o.payload #> '{attrs,imo,v}') = n.imo
      LEFT JOIN subjects sb ON sb.batch_id = o.batch_id
    UNION ALL
    SELECT n.unit_id, n.imo, e.label, e.id, 'is in the record'
      FROM imos n
      JOIN public.entities e ON e.type = 'vessel' AND public.imo_key(e.attrs->'imo'->'v') = n.imo
  ), inherited AS (
    SELECT a.unit_id, a.payload->>'sources_from' AS holder
      FROM acts a
     WHERE a.op = 'create_entity' AND a.proposer = 'v1_import' AND a.payload ? 'sources_from'
    UNION ALL
    SELECT a.unit_id, substring(q.cited FROM '\| sources of (.+) \(v1 [^)]*\):[^|]*$')
      FROM public.cited_passages(ARRAY(
             SELECT x.id FROM acts x
              WHERE x.op = 'create_entity' AND x.proposer = 'v1_import'
                AND NOT x.payload ? 'sources_from')) AS q
      JOIN acts a ON a.id = q.claim_id
  ), before AS (
    -- The newest rejection of the same claim, for each unit. The key of an entity holds no
    -- parent, so that a key never changes, and the match of an entity also compares the claim
    -- of its parent: the first act that puts it under a parent. No parent matches no parent. So a
    -- rejected "1st battalion" marks only a "1st battalion" under the same parent.
    SELECT DISTINCT ON (a.unit_id) a.unit_id, a.id AS act, r.decided_at, r.reject_reason,
           r.reject_note
      FROM acts a
      JOIN public.proposals r ON r.claim_key = a.claim_key AND r.status = 'rejected'
                             AND r.id <> a.id AND r.decided_as IS DISTINCT FROM 'rule'
                             AND r.reject_reason IS DISTINCT FROM 'duplicate'
      LEFT JOIN named n ON n.id = a.id
     WHERE a.op <> 'create_entity'
        OR n.parent_key IS NOT DISTINCT FROM (SELECT l.claim_key
                                                FROM public.parent_link(r.id, false) AS l)
     ORDER BY a.unit_id, r.decided_at DESC, r.id
  ), found (unit_id, level, kind, act, said) AS (
    -- -------------------------------------------------------------------------------- blocks --
    SELECT w.unit_id, 'blocks', 'end_waits', w.act,
           'Waits for ' || w.name
           || CASE WHEN w.end_batch IS NULL THEN ' (no group)'
                   ELSE ' (group ' || sb.subject || ')' END
      FROM waits w LEFT JOIN subjects sb ON sb.batch_id = w.end_batch
     WHERE NOT w.own_group
    UNION ALL
    SELECT c.unit_id, 'blocks', 'circle', c.act,
           'Waits in a circle with ' || c.name || ', which waits for this unit: reject one '
           || 'relation of the circle'
      FROM circles c
    UNION ALL
    SELECT p.unit_id, 'blocks', 'end_relation_waits', p.act,
           'Points to the relation ' || p.name || ', which is not in the record yet'
      FROM placed p WHERE p.end_status = 'pending' AND p.end_op = 'create_relation'
    UNION ALL
    SELECT p.unit_id, 'blocks', 'end_rejected', p.act,
           CASE WHEN p.entity_unit THEN 'The other end ' ELSE 'The end ' END || p.name
           || ' was rejected on '
           || to_char(p.end_decided AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      FROM placed p WHERE p.end_status = 'rejected'
    UNION ALL
    SELECT p.unit_id, 'blocks', 'end_missing', p.act,
           'The end ' || p.name || ' is not in the record and not in the queue'
      FROM placed p WHERE p.end_status IS NULL OR p.end_status = 'accepted'
    UNION ALL
    SELECT a.unit_id, 'blocks', 'self', a.id,
           'The relation ' || coalesce(public.element_name(a.id), a.payload->>'type')
           || ' has the same element at its two ends'
      FROM acts a
     WHERE a.op = 'create_relation' AND a.payload->>'src_id' = a.payload->>'dst_id'
    UNION ALL
    SELECT a.unit_id, 'blocks', 'relation_closed', a.id,
           'The relation ' || coalesce(public.element_name(a.target_id), a.target_id::text)
           || ' ended on ' || r.valid_to || ' already'
      FROM acts a JOIN public.relations r ON r.id = a.target_id
     WHERE a.op = 'update_relation' AND a.payload ? 'valid_to' AND r.valid_to IS NOT NULL
    UNION ALL
    SELECT a.unit_id, 'blocks', 'relation_started', a.id,
           'The relation ' || coalesce(public.element_name(a.target_id), a.target_id::text)
           || ' started on ' || r.valid_from || ' already'
      FROM acts a JOIN public.relations r ON r.id = a.target_id
     WHERE a.op = 'update_relation' AND a.payload ? 'valid_from' AND r.valid_from IS NOT NULL
    UNION ALL
    SELECT a.unit_id, 'blocks', 'no_source', a.id,
           'The act ' || coalesce(public.element_name(coalesce(a.target_id, a.id)), a.op)
           || ' cites no passage of a source'
      FROM acts a
     WHERE a.author_role <> 'gabriel_app' AND a.op <> 'map_document'
       AND NOT EXISTS (SELECT 1 FROM public.citation c WHERE c.claim_id = a.id)
    -- --------------------------------------------------------------------------------- waits --
    UNION ALL
    SELECT w.unit_id, 'waits', 'end_waits_in_group', w.act,
           'Waits for ' || w.name || ' in this group: promote it first'
      FROM waits w WHERE w.own_group
    -- ----------------------------------------------------------------------------- not clean --
    UNION ALL
    SELECT a.unit_id, 'not_clean', 'dispute', a.id,
           coalesce('Disputed: ' || public.dispute_said(a.dissent_reason),
                    'Disputed. The check recorded no reason')
      FROM acts a WHERE a.dissent
    UNION ALL
    SELECT s.unit_id, 'not_clean', 'contradiction', NULL::uuid,
           'Two acts set ' || s.key || ' differently: '
           || string_agg(DISTINCT coalesce(s.value #>> '{}', s.value::text), ' and ')
      FROM sets s
     GROUP BY s.unit_id, s.element, s.key
    HAVING count(DISTINCT s.value) > 1
    UNION ALL
    -- Each act that ends or starts a relation is a unit of its own, so two of them on one relation
    -- are two units, and only one of them can apply.
    SELECT a.unit_id, 'not_clean', 'contradiction', a.id,
           'Two acts give the relation '
           || coalesce(public.element_name(a.target_id), a.target_id::text) || ' an end date: '
           || string_agg(DISTINCT o.payload->>'valid_to', ' and ')
      FROM acts a
      JOIN public.proposals o ON o.status = 'pending' AND o.op = 'update_relation'
                             AND o.target_id = a.target_id AND o.payload ? 'valid_to'
     WHERE a.op = 'update_relation' AND a.payload ? 'valid_to'
     GROUP BY a.unit_id, a.id, a.target_id
    HAVING count(DISTINCT o.payload->>'valid_to') > 1
    UNION ALL
    SELECT a.unit_id, 'not_clean', 'contradiction', a.id,
           'Two acts give the relation '
           || coalesce(public.element_name(a.target_id), a.target_id::text) || ' a start date: '
           || string_agg(DISTINCT o.payload->>'valid_from', ' and ')
      FROM acts a
      JOIN public.proposals o ON o.status = 'pending' AND o.op = 'update_relation'
                             AND o.target_id = a.target_id AND o.payload ? 'valid_from'
     WHERE a.op = 'update_relation' AND a.payload ? 'valid_from'
     GROUP BY a.unit_id, a.id, a.target_id
    HAVING count(DISTINCT o.payload->>'valid_from') > 1
    UNION ALL
    -- A start after the end can never apply: the end is in the record, or it waits in another act.
    SELECT a.unit_id, 'not_clean', 'contradiction', a.id,
           'The relation ' || coalesce(public.element_name(a.target_id), a.target_id::text)
           || ' would start on ' || (a.payload->>'valid_from') || ' and end before that day, on '
           || string_agg(DISTINCT e.day::text, ' and ')
      FROM acts a
      CROSS JOIN LATERAL (
        SELECT r.valid_to AS day FROM public.relations r
         WHERE r.id = a.target_id AND r.valid_to IS NOT NULL
        UNION
        SELECT (o.payload->>'valid_to')::date FROM public.proposals o
         WHERE o.status = 'pending' AND o.op = 'update_relation'
           AND o.target_id = a.target_id AND o.payload ? 'valid_to') AS e
     WHERE a.op = 'update_relation' AND a.payload ? 'valid_from'
       AND e.day < (a.payload->>'valid_from')::date
     GROUP BY a.unit_id, a.id, a.target_id, a.payload
    UNION ALL
    SELECT a.unit_id, 'not_clean', 'contradiction', a.id,
           'The relation ' || coalesce(public.element_name(a.target_id), a.target_id::text)
           || ' would end on ' || (a.payload->>'valid_to') || ' and start after that day, on '
           || string_agg(DISTINCT (o.payload->>'valid_from'), ' and ')
      FROM acts a
      JOIN public.proposals o ON o.status = 'pending' AND o.op = 'update_relation'
                             AND o.target_id = a.target_id AND o.payload ? 'valid_from'
     WHERE a.op = 'update_relation' AND a.payload ? 'valid_to'
       AND (o.payload->>'valid_from')::date > (a.payload->>'valid_to')::date
     GROUP BY a.unit_id, a.id, a.target_id, a.payload
    UNION ALL
    SELECT DISTINCT ON (a.id) a.unit_id, 'not_clean', 'reported_claim', a.id,
           'The source reports a claim (' || c.modality || ') and does not state a fact'
      FROM acts a JOIN public.citation c ON c.claim_id = a.id
     WHERE c.modality IN ('alleges', 'attributes', 'denies')
    UNION ALL
    SELECT t.unit_id, 'not_clean', 'duplicate', NULL::uuid,
           'Same name and type under the same parent: '
           || string_agg(t.label || ' ' || t.place, '; ' ORDER BY t.place, t.label)
      FROM twins t WHERE t.other_parent IS NOT DISTINCT FROM t.parent
     GROUP BY t.unit_id
    UNION ALL
    SELECT d.unit_id, 'not_clean', 'duplicate', NULL::uuid,
           'Same IMO number ' || d.imo || ' as another vessel: '
           || string_agg(d.label || ' (' || d.other || ') ' || d.place, '; '
                         ORDER BY d.place, d.label, d.other)
      FROM same_imo d
     GROUP BY d.unit_id, d.imo
    UNION ALL
    SELECT a.unit_id, 'not_clean', 'unknown_type', a.id,
           CASE WHEN a.op = 'create_entity' THEN 'The entity type ' ELSE 'The relation type ' END
           || CASE WHEN a.payload->>'type' = 'unknown' THEN 'is unknown'
                   ELSE (a.payload->>'type') || ' is not a type of the record' END
      FROM acts a
     WHERE (a.op = 'create_entity'
            AND NOT EXISTS (SELECT 1 FROM public.entity_type t
                             WHERE t.key = a.payload->>'type' AND NOT t.retired
                               AND t.key <> 'unknown'))
        OR (a.op = 'create_relation'
            AND NOT EXISTS (SELECT 1 FROM public.relation_type t
                             WHERE t.key = a.payload->>'type' AND NOT t.retired
                               AND t.key <> 'unknown'))
    UNION ALL
    -- The reason and the note go with the fault as a key and a text, and the page words the key.
    SELECT b.unit_id, 'not_clean', 'rejected_before', b.act,
           'Rejected before on ' || to_char(b.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      FROM before b
    UNION ALL
    -- The v1 import wrote an object of its source file as the text "[object Object]", and a list
    -- that it cut at each space as "[object" and "Object]".
    SELECT DISTINCT a.unit_id, 'not_clean', 'broken_value', a.id, 'A value is broken: ' || k.key
      FROM acts a, jsonb_each(coalesce(a.payload->'attrs', '{}'::jsonb)) AS k(key, held)
     WHERE (jsonb_typeof(k.held->'v') = 'string' AND k.held->>'v' = '[object Object]')
        OR (jsonb_typeof(k.held->'v') = 'array'
            AND (k.held->'v') ?| ARRAY['[object Object]', '[object', 'Object]'])
    UNION ALL
    -- An entity whose link to its parent the operator rejected after the parent: it has no parent
    -- now, and the operator decides it alone.
    SELECT DISTINCT ON (n.unit_id) n.unit_id, 'not_clean', 'parent_rejected', l.id,
           'Its parent ' || coalesce(public.element_name(d.id), d.id::text) || ' was rejected on '
           || to_char(d.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      FROM named n
      JOIN public.proposals l ON l.names @> ARRAY[n.id] AND l.status = 'rejected'
                             AND l.op = 'create_relation'
                             AND l.payload->>'type' = 'subordinate_to'
                             AND (l.payload->>'src_id')::uuid = n.id
      JOIN public.proposals d ON d.id = (l.payload->>'dst_id')::uuid AND d.status = 'rejected'
     WHERE n.parent IS NULL
    UNION ALL
    -- A loaded row, or a row of a reference dataset, that gives another value for a key which the
    -- entity holds already. A load never replaces a value of the record in silence.
    SELECT a.unit_id, 'not_clean', 'record_disagrees', a.id,
           'The record holds ' || k.key || ' ' || coalesce(e.attrs->k.key->>'v', 'with no value')
           || CASE WHEN public.act_reference_dataset(a.id) IS NOT NULL
                   THEN ', and the reference dataset gives ' ELSE ', and the loaded row gives ' END
           || coalesce(k.held->>'v', 'no value')
      FROM acts a
      JOIN public.entities e ON e.id = a.target_id
      CROSS JOIN LATERAL jsonb_each(coalesce(a.payload->'attrs', '{}'::jsonb)) AS k(key, held)
     WHERE a.op = 'update_attrs' AND e.attrs ? k.key
       AND e.attrs->k.key->'v' IS DISTINCT FROM k.held->'v'
       AND (a.found_by IS NOT NULL OR public.act_reference_dataset(a.id) IS NOT NULL)
    UNION ALL
    -- The same for a relation: a new edition that gives another share of an ownership link. The
    -- load proposes the changed value, and the operator decides it. Each machine act that changes
    -- a held value is held, as for a place: a model call alone proves no load.
    SELECT a.unit_id, 'not_clean', 'record_disagrees', a.id,
           'The relation holds ' || k.key || ' ' || coalesce(r.attrs->k.key->>'v', 'with no value')
           || CASE WHEN public.act_reference_dataset(a.id) IS NOT NULL
                   THEN ', and the reference dataset gives ' ELSE ', and the loaded row gives ' END
           || coalesce(k.held->>'v', 'no value')
      FROM acts a
      JOIN public.relations r ON r.id = a.target_id
      CROSS JOIN LATERAL jsonb_each(coalesce(a.payload->'attrs', '{}'::jsonb)) AS k(key, held)
     WHERE a.op = 'update_attrs' AND a.target_kind = 'relation' AND r.attrs ? k.key
       AND r.attrs->k.key->'v' IS DISTINCT FROM k.held->'v'
       AND (public.act_reference_dataset(a.id) IS NOT NULL OR a.author_role <> 'gabriel_app')
    UNION ALL
    -- A loaded row that found its entity by the name alone. Two entities can share a name, so the
    -- operator checks that the row names this one (merge candidates do not change, ADR 0022).
    SELECT a.unit_id, 'not_clean', 'name_only_match', a.id,
           'The load found ' || coalesce(public.element_name(a.target_id), a.target_id::text)
           || ' by its name only'
      FROM acts a
     WHERE a.op IN ('update_attrs', 'update_entity') AND a.found_by = 'label'
    UNION ALL
    -- A loaded row, or a row of a reference dataset, that gives another place for an entity which
    -- has a place already. A load sets a missing geometry, and it never replaces a place of the
    -- record in silence (S3).
    SELECT a.unit_id, 'not_clean', 'record_disagrees', a.id,
           'The record holds another geometry than the ' ||
           CASE WHEN public.act_reference_dataset(a.id) IS NOT NULL
                THEN 'reference dataset gives' ELSE 'loaded row gives' END ||
           public.place_gap_said(e.geom, public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb)),
                                 e.attrs->'point_role'->>'v', a.payload->'attrs'->'point_role'->>'v')
      FROM acts a
      JOIN public.entities e ON e.id = a.target_id
     WHERE a.op = 'update_entity' AND a.payload ? 'geom' AND e.geom IS NOT NULL
       AND (a.found_by IS NOT NULL OR public.act_reference_dataset(a.id) IS NOT NULL
            OR a.author_role <> 'gabriel_app')
       AND NOT public.ST_Equals(e.geom,
             public.ST_SetSRID(public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb)), 4326))
    UNION ALL
    -- A change of place that joined a new entity which gives a place of its own. The change is
    -- written after the entity and replaces that place, so the operator compares the two (S3).
    SELECT a.unit_id, 'not_clean', 'record_disagrees', a.id,
           'The new entity gives another geometry than this change of place' ||
           public.place_gap_said(public.ST_GeomFromGeoJSON(n.payload->'geom'),
                                 public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb)),
                                 n.payload->'attrs'->'point_role'->>'v', a.payload->'attrs'->'point_role'->>'v')
      FROM acts a
      JOIN acts n ON n.id = a.target_id AND n.op = 'create_entity' AND n.payload ? 'geom'
     WHERE a.op = 'update_entity' AND a.payload ? 'geom'
       AND NOT public.ST_Equals(public.ST_GeomFromGeoJSON(n.payload->'geom'),
                                public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb)))
    UNION ALL
    -- Two changes of place of one entity in one unit. The promotion writes both, and the last one
    -- replaces the other, so the operator compares them (S3).
    SELECT a.unit_id, 'not_clean', 'record_disagrees', a.id,
           'Another change of place of the unit gives another geometry' ||
           coalesce((SELECT public.place_gap_said(public.ST_GeomFromGeoJSON(nullif(o.payload->'geom', 'null'::jsonb)),
                                                  public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb)),
                                                  o.payload->'attrs'->'point_role'->>'v',
                                                  a.payload->'attrs'->'point_role'->>'v')
                       FROM acts o
                      WHERE o.id <> a.id AND o.op = 'update_entity' AND o.payload ? 'geom'
                        AND o.target_id = a.target_id
                        AND NOT public.ST_Equals(public.ST_GeomFromGeoJSON(nullif(o.payload->'geom', 'null'::jsonb)),
                                                 public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb)))
                      ORDER BY o.id LIMIT 1), '')
      FROM acts a
     WHERE a.op = 'update_entity' AND a.payload ? 'geom'
       AND EXISTS (SELECT 1 FROM acts o
                    WHERE o.id <> a.id AND o.op = 'update_entity' AND o.payload ? 'geom'
                      AND o.target_id = a.target_id
                      AND NOT public.ST_Equals(public.ST_GeomFromGeoJSON(nullif(o.payload->'geom', 'null'::jsonb)),
                                               public.ST_GeomFromGeoJSON(nullif(a.payload->'geom', 'null'::jsonb))))
    UNION ALL
    -- A point of a reference dataset in whole degrees (both ordinates are integers) is a coarse
    -- point: the file rounds a place that it does not know. A rule that accepts the row would
    -- put the entity on the wrong place, so the operator decides it.
    SELECT a.unit_id, 'not_clean', 'coarse_point', a.id,
           'The point of the reference dataset is in whole degrees, so it is coarse'
      FROM acts a
     WHERE CASE WHEN a.op IN ('create_entity', 'update_entity')
                 AND a.payload#>>'{geom,type}' = 'Point'
                 AND jsonb_typeof(a.payload#>'{geom,coordinates,0}') = 'number'
                 AND jsonb_typeof(a.payload#>'{geom,coordinates,1}') = 'number'
                THEN (a.payload#>>'{geom,coordinates,0}')::numeric % 1 = 0
                 AND (a.payload#>>'{geom,coordinates,1}')::numeric % 1 = 0
                 AND public.act_reference_dataset(a.id) IS NOT NULL
                ELSE false END
    UNION ALL
    -- A point of a reference dataset that is the point of another site (a facility or a port) of
    -- the record. Two sites do not share one point: the file repeats a point, or it gives the
    -- point of a town for a site that it cannot place.
    SELECT a.unit_id, 'not_clean', 'repeated_point', a.id,
           'The point of the reference dataset is the point of ' ||
           coalesce(public.element_name(o.id), o.id::text) || ', another site'
      FROM acts a
      CROSS JOIN LATERAL (SELECT e.id FROM public.entities e
                           WHERE e.type IN ('facility', 'port')
                             AND e.id IS DISTINCT FROM coalesce(a.target_id, a.id)
                             AND public.ST_GeometryType(e.geom) = 'ST_Point'
                             AND public.ST_Equals(e.geom,
                                   CASE WHEN a.op IN ('create_entity', 'update_entity')
                                         AND a.payload#>>'{geom,type}' = 'Point'
                                         AND jsonb_typeof(a.payload#>'{geom,coordinates,0}') = 'number'
                                         AND jsonb_typeof(a.payload#>'{geom,coordinates,1}') = 'number'
                                        THEN public.ST_SetSRID(public.ST_MakePoint(
                                               (a.payload#>>'{geom,coordinates,0}')::float8,
                                               (a.payload#>>'{geom,coordinates,1}')::float8), 4326)
                                   END)
                           ORDER BY e.id LIMIT 1) AS o
     WHERE CASE WHEN a.op IN ('create_entity', 'update_entity')
                 AND a.payload#>>'{geom,type}' = 'Point'
                THEN public.act_reference_dataset(a.id) IS NOT NULL
                ELSE false END
    -- --------------------------------------------------------------------------- information --
    UNION ALL
    SELECT DISTINCT i.unit_id, 'information', 'sources_from_parent', NULL::uuid,
           'Sources from the parent ' || i.holder
      FROM inherited i WHERE i.holder IS NOT NULL
    UNION ALL
    SELECT a.unit_id, 'information', 'approximate_position', a.id, 'The position is approximate'
      FROM acts a WHERE a.payload#>>'{attrs,position_precision,v}' = 'approximate'
    UNION ALL
    SELECT a.unit_id, 'information', 'note', a.id, 'Note: ' || (a.payload#>>'{attrs,note,v}')
      FROM acts a WHERE a.payload->'attrs' ? 'note'
    UNION ALL
    -- Origin of the number: three names fit on one line of the right column.
    SELECT o.unit_id, 'information', 'same_name', NULL::uuid,
           'Same name under ' || array_to_string((array_agg(o.parent ORDER BY o.parent))[1:3], ', ')
           || CASE WHEN count(*) > 3 THEN ' and ' || (count(*) - 3)::text || ' more' ELSE '' END
      FROM (SELECT DISTINCT t.unit_id,
                   coalesce(public.element_name(t.other_parent), 'no parent') AS parent
              FROM twins t WHERE t.other_parent IS DISTINCT FROM t.parent) AS o
     GROUP BY o.unit_id
  )
  SELECT u.unit_id,
         CASE WHEN bool_or(f.level = 'blocks') THEN 'blocked'
              WHEN bool_or(f.level = 'not_clean') THEN 'not_clean'
              ELSE 'clean' END,
         coalesce(jsonb_agg(jsonb_build_object('kind', f.kind, 'level', f.level, 'act', f.act,
                                               'said', f.said)
                            || CASE WHEN f.kind = 'rejected_before'
                                    THEN jsonb_build_object('reason', b.reject_reason,
                                                            'note', b.reject_note)
                                    ELSE '{}'::jsonb END
                            ORDER BY array_position(ARRAY['blocks', 'waits', 'not_clean',
                                                          'information'],
                                                    f.level), f.kind, f.said)
                    FILTER (WHERE f.kind IS NOT NULL), '[]'::jsonb)
    FROM units u
    LEFT JOIN found f ON f.unit_id = u.unit_id
    LEFT JOIN before b ON b.unit_id = u.unit_id
   GROUP BY u.unit_id;
END $$;

-- THE GROUPS OF THE QUEUE, IN THE ORDER OF THE QUEUE. The queue and the rail of the groups read
-- this one order. Each group that holds a pending act gives its subject, its sort key and the
-- count of its pending units.
--
-- A group that other groups wait for comes before them. A group waits for another group when one
-- of its relations names an act of that group. The height of a group is the longest chain of
-- groups that wait for it, and a larger height comes first. Then the subject, then the
-- identifier. The sort key is ARRAY['0', 999 - height, subject in lower case, identifier]: the
-- numbers have a fixed width, because the key compares as text.
--
-- THE ORDER READS EVERY ACT OF A GROUP, pending or decided. An act and its group never change, so
-- a decision never moves a group, and a page read after a decision starts where the screen left.
-- No role holds this step: the reads of the operator call it.
CREATE OR REPLACE FUNCTION queue_groups()
RETURNS TABLE (batch_id uuid, subject text, sort_key text[], pending_units int)
LANGUAGE sql STABLE
SET jit = off
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH RECURSIVE every AS (
    SELECT DISTINCT p.batch_id FROM public.proposals p WHERE p.batch_id IS NOT NULL
  ), waits AS (
    -- Group "waiter" waits for group "held".
    SELECT DISTINCT r.batch_id AS waiter, o.batch_id AS held
      FROM public.proposals r,
           LATERAL (VALUES ((r.payload->>'src_id')::uuid), ((r.payload->>'dst_id')::uuid)) AS e(ref)
      JOIN public.proposals o ON o.id = e.ref
     WHERE r.op = 'create_relation' AND r.batch_id IS NOT NULL
       AND o.batch_id IS NOT NULL AND o.batch_id <> r.batch_id
  ), climb (root, last, path, height) AS (
    SELECT g.batch_id, g.batch_id, ARRAY[g.batch_id], 0 FROM every g
    UNION ALL
    SELECT c.root, w.waiter, c.path || w.waiter, c.height + 1
      FROM climb c JOIN waits w ON w.held = c.last
     WHERE NOT w.waiter = ANY (c.path)
  ), pending AS (
    SELECT p.batch_id, count(DISTINCT p.unit_id)::int AS units
      FROM public.proposals p
     WHERE p.status = 'pending' AND p.batch_id IS NOT NULL AND p.id = p.unit_id
     GROUP BY p.batch_id
  )
  SELECT n.batch_id, n.subject,
         ARRAY['0', lpad((999 - least(n.height, 999))::text, 3, '0'),
               lower(coalesce(n.subject, '')), n.batch_id::text],
         n.units
    FROM (SELECT g.batch_id, public.group_subject(g.batch_id) AS subject, g.units,
                 (SELECT max(c.height) FROM climb c WHERE c.root = g.batch_id) AS height
            FROM pending g) AS n
$$;

-- ============================================================================== THE NAMED RULES (A) ==
-- The three reads of one unit stand here, before the review read that calls them. The rest of the
-- rules stand with the decision (apply_rules) below.

-- WHY A UNIT IS A DOUBT WHEN NO FAULT SAYS IT. The doubt rule reads three causes beside the faults:
-- a check that disputes a fact, a denial by a party to the conflict, and a source whose name
-- joined an author A or B and waits for the decision of the operator. The first one that holds
-- gives its key, and NULL means none holds. The rule and the sentence of the review page read
-- this one function. No role holds this step.
CREATE OR REPLACE FUNCTION unit_doubt_cause(p_unit uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RETURN (SELECT CASE
           WHEN EXISTS (SELECT 1 FROM public.act_check k WHERE k.proposal_id = f.id
                                                           AND k.verdict = 'not_supported')
             THEN 'check_disputes'
           WHEN EXISTS (SELECT 1 FROM public.citation c
                          JOIN public.author w ON w.id = public.author_of(f.originator)
                         WHERE c.claim_id = f.id AND c.modality = 'denies' AND w.party)
             THEN 'party_denies'
           WHEN EXISTS (SELECT 1 FROM public.name_row(public.name_key(f.originator)) n
                         WHERE n.waits)
             THEN 'name_joins'
         END
    FROM public.proposals a
    JOIN public.proposals f ON f.claim_key = a.claim_key AND f.status <> 'rejected'
                           AND f.originator IS NOT NULL
   WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL
     AND (EXISTS (SELECT 1 FROM public.act_check k WHERE k.proposal_id = f.id
                                                     AND k.verdict = 'not_supported')
          OR EXISTS (SELECT 1 FROM public.citation c
                       JOIN public.author w ON w.id = public.author_of(f.originator)
                      WHERE c.claim_id = f.id AND c.modality = 'denies' AND w.party)
          OR EXISTS (SELECT 1 FROM public.name_row(public.name_key(f.originator)) n
                      WHERE n.waits))
   LIMIT 1);
END $$;

-- THE TEXT SET OF A MAPPING: the set that the mapping job read, or NULL for the newest set. The
-- load of the mapping and its dry join read this set, so they read the rows that the model read.
CREATE OR REPLACE FUNCTION mapping_text_set(p_mapping uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT j.text_set
    FROM public.proposals p
    JOIN public.model_call m ON m.id = p.model_call_id
    JOIN public.jobs j ON j.id = m.job_id
   WHERE p.id = p_mapping AND p.op = 'map_document'
$$;

-- THE REFERENCE DATASET OF AN ACT. An act is a row of a promoted mapping when the worker wrote it
-- under the model call of an accepted mapping. It comes from a reference dataset when the one
-- document that it cites is an edition that the operator approved (reference_dataset). The name
-- of the dataset, or NULL. No role holds this step.
CREATE OR REPLACE FUNCTION act_reference_dataset(p_act uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT d.dataset
    FROM public.proposals a
    JOIN public.reference_dataset d ON a.src = ARRAY[d.document_id]
   WHERE a.id = p_act AND a.author_role = 'gabriel_agent'
     AND a.op IN ('create_entity', 'update_attrs', 'update_entity', 'create_relation')
     -- The load of that mapping runs, or ran, on the one document that the act cites. A model
     -- call alone proves nothing, because another act can carry the same call.
     AND EXISTS (SELECT 1 FROM public.proposals m
                   JOIN public.jobs j ON j.mapping = m.id AND j.kind = 'load_mapped'
                                     AND j.document_id = d.document_id
                  WHERE m.op = 'map_document' AND m.status = 'accepted'
                    AND m.model_call_id = a.model_call_id)
$$;

-- THE REFERENCE DATASET OF A UNIT: the name when each act of the unit that waits comes from one
-- reference dataset, else NULL. One act of another origin keeps the unit out of the rule.
CREATE OR REPLACE FUNCTION unit_reference_dataset(p_unit uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN count(*) > 0 AND count(s.dataset) = count(*) AND count(DISTINCT s.dataset) = 1
              THEN min(s.dataset) END
    FROM public.proposals a
    CROSS JOIN LATERAL (SELECT public.act_reference_dataset(a.id) AS dataset) AS s
   WHERE a.unit_id = p_unit AND a.status = 'pending'
$$;

-- THE RULE THAT MATCHES A UNIT. The rules read in this order, and the first one that matches
-- decides:
--
--   impossible      a link to an element that was rejected, or from an element to itself;
--   doubt           any fault of the check that the review page reads at the level "not clean",
--                   except a contradiction or a reported claim from an author F (the unit waits);
--                   a check that disputes a fact, a denial by a party to the conflict, or a
--                   source whose name joined an author A or B;
--   reference_dataset  no fault stops the unit, and each act of it is a row of a promoted mapping
--                   that loads an edition which the operator approved as a reference dataset
--                   (see unit_reference_dataset). It needs no second source and no second check;
--   strong_sources  no fault stops the unit, and each fact is strong (see fact_is_strong). A fact
--                   with no passed second check never passes, a research fact included;
--   self_report     no fault stops the unit, and each fact is strong or reported by the company
--                   itself in a dated report (see fact_self_report);
--   own_release     no fault stops the unit, and each fact is strong or a direct holder, the
--                   revenue or the net income of the company in its dated release (see
--                   fact_own_release);
--   own_website     no fault stops the unit, and each fact is strong or the website that the
--                   company states and one independent author confirms (see fact_own_website);
--   weak_sources    every other unit. It waits.
--
-- The function reads and writes nothing. NULL when the unit has no act that waits.
--
-- THE RULE READS THE FAULTS OF THE UNIT, and the check of the faults is the costly step. So the
-- rules stand in rule_of_faults, which takes the faults as an argument, and a list of units checks
-- its faults once in one call of unit_faults. unit_rule is the rule of one unit. No role holds
-- rule_of_faults.
--
-- THE FIRST TWO RULES ARE IN THIS FUNCTION. It gives 'impossible', 'doubt', or NULL when a later rule decides. The
-- lane of a unit reads only these two, so a read of the queue does not judge the sources of each
-- fact. No role holds this step.
CREATE OR REPLACE FUNCTION rule_before_sources(p_unit uuid, p_faults jsonb)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_faults IS NULL THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_faults) AS x
              WHERE x->>'kind' IN ('self', 'end_rejected')) THEN
    RETURN 'impossible';
  END IF;
  -- A contradiction or a reported claim from an author F is no doubt: the unit waits, and the card
  -- shows the conflict. A reported claim reads the author of its act. A contradiction has no
  -- single act, so it reads every act of the unit: it waits only when each one is from an author F.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_faults) AS x
              WHERE x->>'level' = 'not_clean'
                AND NOT (x->>'kind' = 'contradiction'
                         AND NOT EXISTS (SELECT 1 FROM public.proposals a
                                          WHERE a.unit_id = p_unit AND a.status = 'pending'
                                            AND (a.originator IS NULL
                                                 OR public.letter_of(a.originator) <> 'F')))
                AND NOT (x->>'kind' = 'reported_claim'
                         AND EXISTS (SELECT 1 FROM public.proposals r
                                      WHERE r.id = (x->>'act')::uuid AND r.originator IS NOT NULL
                                        AND public.letter_of(r.originator) = 'F')))
     OR public.unit_doubt_cause(p_unit) IS NOT NULL
  THEN
    RETURN 'doubt';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION rule_of_faults(p_unit uuid, p_faults jsonb)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_first  text;
  v_single text;
  v_pair   text;
  v_other  text;
  v_strong  boolean;
  v_self    boolean;
  v_release boolean;
  v_website boolean;
BEGIN
  IF p_faults IS NULL THEN
    RETURN NULL;
  END IF;
  v_first := public.rule_before_sources(p_unit, p_faults);
  IF v_first IS NOT NULL THEN
    RETURN v_first;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_faults) AS x
              WHERE x->>'level' IN ('blocks', 'waits')) THEN
    RETURN 'weak_sources';
  END IF;
  IF public.unit_reference_dataset(p_unit) IS NOT NULL THEN
    RETURN 'reference_dataset';
  END IF;
  SELECT c.settings->>'single', c.settings->>'pair', c.settings->>'other'
    INTO v_single, v_pair, v_other
    FROM public.rule_config c WHERE c.rule = 'strong_sources';
  -- Each act is strong, or else each act is strong or reported by the company itself in a report,
  -- or in a release, or else each act is strong or the own website of the company. Each test runs
  -- only for an act that the tests before it did not pass.
  SELECT coalesce(bool_and(s.state = 'strong'), true),
         coalesce(bool_and(s.state IN ('strong', 'self')), true),
         coalesce(bool_and(s.state IN ('strong', 'release')), true),
         coalesce(bool_and(s.state IN ('strong', 'website')), true)
    INTO v_strong, v_self, v_release, v_website
    FROM (SELECT CASE
                   WHEN NOT (a.claim_key IS NOT NULL AND a.originator IS NOT NULL AND NOT a.dissent
                             AND EXISTS (SELECT 1 FROM public.act_check k
                                          WHERE k.proposal_id = a.id AND k.passed)) THEN 'none'
                   WHEN public.fact_is_strong(a.claim_key, v_single, v_pair, v_other) THEN 'strong'
                   WHEN public.fact_self_report(a.claim_key) IS NOT NULL THEN 'self'
                   WHEN public.fact_own_release(a.claim_key) IS NOT NULL THEN 'release'
                   WHEN public.fact_own_website(a.claim_key) IS NOT NULL THEN 'website'
                   ELSE 'none'
                 END AS state
            FROM public.proposals a
           WHERE a.unit_id = p_unit AND a.status = 'pending') AS s;
  IF v_strong THEN
    RETURN 'strong_sources';
  END IF;
  IF v_self THEN
    RETURN 'self_report';
  END IF;
  IF v_release THEN
    RETURN 'own_release';
  END IF;
  IF v_website THEN
    RETURN 'own_website';
  END IF;
  RETURN 'weak_sources';
END $$;

CREATE OR REPLACE FUNCTION unit_rule(p_unit uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.rule_of_faults(p_unit, (SELECT f.faults FROM public.unit_faults(ARRAY[p_unit]) AS f));
$$;

-- WHAT THE REVIEW PAGE SAYS OF A UNIT THAT A RULE DID NOT DECIDE. A doubt gives its reason: the
-- sentences of its faults that are not clean, or the cause that the doubt rule read beside them.
-- A unit that waits gives the source that it needs. The sentence of the missing check or letter
-- comes first, because nothing else can help while it is missing. The letters come from the
-- configuration of the strong rule, so a new threshold changes the sentence. NULL when the unit
-- has no act that waits. The conflict of an author F that waits is told before the need. No role
-- holds this step: only the read of the operator calls it. The read gives the faults that it
-- checked already, so the costly check runs once for each unit.
DROP FUNCTION IF EXISTS unit_said(uuid, text);
CREATE OR REPLACE FUNCTION unit_said(p_unit uuid, p_rule text, p_faults jsonb)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_faults jsonb := p_faults;
  v_said   text;
  v_conflict text;
  v_need   text;
  v_single text;
  v_pair   text;
  v_other  text;
BEGIN
  IF v_faults IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_rule = 'doubt' THEN
    SELECT string_agg(x->>'said', '; ') INTO v_said
      FROM jsonb_array_elements(v_faults) AS x WHERE x->>'level' = 'not_clean';
    RETURN coalesce(v_said, CASE public.unit_doubt_cause(p_unit)
      WHEN 'check_disputes' THEN 'A second model says that a source does not support a fact'
      WHEN 'party_denies' THEN 'A party to the conflict denies a fact'
      WHEN 'name_joins' THEN 'The name of a source joined an author of letter A or B'
    END);
  END IF;
  SELECT string_agg(x->>'said', '; ') INTO v_said
    FROM jsonb_array_elements(v_faults) AS x WHERE x->>'level' IN ('blocks', 'waits');
  IF v_said IS NOT NULL THEN
    RETURN v_said;
  END IF;
  -- A conflict that waits is a fault of an author F: the card shows it before the need.
  SELECT string_agg(x->>'said', '; ') INTO v_conflict
    FROM jsonb_array_elements(v_faults) AS x WHERE x->>'level' = 'not_clean';
  SELECT c.settings->>'single', c.settings->>'pair', c.settings->>'other'
    INTO v_single, v_pair, v_other
    FROM public.rule_config c WHERE c.rule = 'strong_sources';
  IF EXISTS (SELECT 1 FROM public.proposals a
              WHERE a.unit_id = p_unit AND a.status = 'pending'
                AND (a.claim_key IS NULL OR a.originator IS NULL)) THEN
    v_need := 'A cited source with a known author for each act';
  ELSIF EXISTS (SELECT 1 FROM public.proposals a
                 WHERE a.unit_id = p_unit AND a.status = 'pending'
                   AND NOT EXISTS (SELECT 1 FROM public.act_check k
                                    WHERE k.proposal_id = a.id AND k.passed)) THEN
    v_need := 'A passed check by a second model family for each fact';
  ELSIF EXISTS (SELECT 1 FROM public.proposals a
                  JOIN public.proposals p ON p.claim_key = a.claim_key AND p.status <> 'rejected'
                                         AND p.originator IS NOT NULL
                 WHERE a.unit_id = p_unit AND a.status = 'pending'
                   AND public.author_of(p.originator) IS NOT NULL
                   AND public.letter_of(p.originator) <= v_pair
                   AND EXISTS (SELECT 1 FROM public.act_check k
                                WHERE k.proposal_id = p.id AND k.passed)) THEN
    v_need := 'A second independent author, ' || v_other || ' or better';
  ELSE
    v_need := 'One source ' || v_single || ' on a site of its author, or two independent authors, '
              || v_pair || ' or better and ' || v_other || ' or better';
  END IF;
  -- An author of the reference set that the record held before the sites has none, so its source
  -- cannot count alone. The operator gives the sites with one command.
  IF EXISTS (SELECT 1 FROM public.proposals a
               JOIN public.proposals p ON p.claim_key = a.claim_key AND p.status <> 'rejected'
                                      AND p.originator IS NOT NULL
               JOIN public.author w ON w.id = public.author_of(p.originator)
              WHERE a.unit_id = p_unit AND a.status = 'pending'
                AND w.reference_set AND cardinality(w.sites) = 0
                AND public.letter_of(p.originator) <= v_single) THEN
    v_need := v_need || '. A source author ' || v_single || ' has no site yet, so it cannot count '
              || 'alone: run pnpm worker reference-set sites <file>';
  END IF;
  -- A list counts alone only for its own record.
  IF EXISTS (SELECT 1 FROM public.proposals a
               JOIN public.proposals p ON p.claim_key = a.claim_key AND p.status <> 'rejected'
                                      AND p.originator IS NOT NULL
               JOIN public.author w ON w.id = public.author_of(p.originator)
              WHERE a.unit_id = p_unit AND a.status = 'pending'
                AND w.own_record_only AND public.letter_of(p.originator) <= v_single
                AND NOT public.own_record_act(p.id)) THEN
    v_need := v_need || '. A list counts alone only for its own record (a listing, a designation, '
              || 'identity data), and not for a claim about another party';
  END IF;
  RETURN CASE WHEN v_conflict IS NULL THEN v_need ELSE v_conflict || '; ' || v_need END;
END $$;

-- ONE PAGE OF THE REVIEW QUEUE, FOR THE OPERATOR. Each unit comes with its state and its faults,
-- its acts, the ends of each act, the proposer, the group, the documents and the cited passages
-- with two lines of context. Each passage names the element of the act that it supports. A
-- passage of the v1 import is the whole line of its unit, and the lines around it state other
-- units, so the passage says so. Each act, and each unit whose every act is such a relation, says
-- whether the reason "end rejected" fits it. Each act gives the check of a second model on it, or
-- null when no model checked it.
-- The passages and the reason of a dispute are private, so only the operator role holds this
-- read. The page starts after the sort key of the last unit of the page before, so a long queue
-- is never read whole. Only the units of the page read their acts, their ends and their passages.
--
-- THE GROUP IS NAMED BY ITS SUBJECT: the entity of the group that is the source of no relation to
-- another entity of the group.
--
-- THE ORDER clears the import fast:
--   1. the groups in the order of the groups of the queue, and after them the acts with no group;
--   2. in a group, the units with a fault (not clean or blocked) first, then the clean units;
--   3. the depth in the tree of the group, so a parent comes before its child. A unit that is not
--      an entity comes after the tree;
--   4. the name, then the identifier of the unit, so two units never share a key.
-- The numbers of the key have a fixed width, because the key compares as text. The depth reads
-- every act of the group, pending or decided, so a decision never changes it.
--
-- THE LIMIT OF THE ORDER: the fault of a unit can change after a decision. When the operator
-- rejects a parent, its children become blocked and move to the start of their group, before the
-- place of the screen. The next page then does not show them. They show again when the operator
-- reads the queue from its first unit, or filters by the fault.
--
-- THE LANES: the rules sort the units that wait in two lists. The lane "doubt" holds the units that
-- the doubt rule sent to the operator, each with its reason. The lane "waiting" holds every other
-- unit, each with the source that it needs. The lane is a filter too: a null lane keeps both. A
-- lane check reads every unit that the other filters keep, as a fault filter does. The answer
-- counts the units that rules decided, and the units of each lane, over the whole queue.
--
-- THE FILTERS: the group, the proposer, a kind of fault, a cited document, a part of the name
-- in any case, and the identifier of one unit. A null filter keeps every unit. The filter of one
-- unit opens a link to a unit that is not on the first page; a unit that waits no more gives no
-- unit.
--
-- THE CHECK OF THE FAULTS IS THE COSTLY STEP, so it runs once for each unit that waits, in one
-- call, and the lanes, the filters and the sentences read its result. A page with no fault filter
-- sorts only the groups that the page can reach: the group of the key that the page starts after,
-- and the next groups until they hold one unit more than the page. A fault filter sorts every
-- unit that the other filters keep.
--
-- The answer also counts every unit of the queue, the units that the filters keep, and the units
-- of the filters before the page, and it gives the choices of the filters: each group in the order
-- of the queue, each document that a pending act cites, and each proposer of a unit that waits.
--
-- Departure: no compiled plan (jit). Measured on the record on 2026-10-07: the compile of the
-- check of the faults took longer than the check.
--
-- Departure: a plan for each call (plan_cache_mode). Measured on the record on 2026-11-29: the
-- generic plan of the read of one unit is much slower than the plan for the given unit, and it
-- hits the statement limit. A session gets the generic plan after five reads through one prepared
-- statement.
DROP FUNCTION IF EXISTS review_units(text[], int);
DROP FUNCTION IF EXISTS review_units(text[], int, uuid, text, text, text, text);
DROP FUNCTION IF EXISTS review_units(text[], int, uuid, text, text, text, text, uuid);
CREATE OR REPLACE FUNCTION review_units(p_after text[], p_size int, p_group uuid DEFAULT NULL,
  p_proposer text DEFAULT NULL, p_fault text DEFAULT NULL, p_document text DEFAULT NULL,
  p_name text DEFAULT NULL, p_unit uuid DEFAULT NULL, p_lane text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET jit = off
SET plan_cache_mode = force_custom_plan
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH RECURSIVE size AS (
    SELECT greatest(1, least(coalesce(p_size, 50), 200)) AS n
  ), heads AS (
    -- The head act of each unit: the entity of an entity unit, or the one act of any other unit.
    SELECT DISTINCT ON (p.unit_id) p.unit_id, p.op, p.payload, p.proposer, p.batch_id,
           p.target_id
      FROM public.proposals p
     WHERE p.status = 'pending'
     ORDER BY p.unit_id, (p.id <> p.unit_id), p.created_at, p.id
  ), faulted AS (
    -- The faults of every unit that waits, from one call. The lanes, the fault filter and the
    -- sentence of each unit read them here, so the costly check runs once for each unit.
    SELECT f.unit_id, f.state, f.faults
      FROM public.unit_faults(ARRAY(SELECT h.unit_id FROM heads h)) AS f
  ), ruled AS (
    -- The doubt rule makes the lane "doubt", and any other result is the lane "waiting". So the
    -- read runs only the rules before the sources: the later rules cost the most and change no
    -- lane. OFFSET 0 stops the planner from copying the call into the rule and the lane, so the
    -- rule runs once for each unit and not twice.
    SELECT r.unit_id, r.rule, CASE WHEN r.rule = 'doubt' THEN 'doubt' ELSE 'waiting' END AS lane
      FROM (SELECT f.unit_id, public.rule_before_sources(f.unit_id, f.faults) AS rule
              FROM faulted f OFFSET 0) AS r
  ), groups AS (
    SELECT q.batch_id, q.subject, q.sort_key AS group_key FROM public.queue_groups() AS q
  ), tree (start, at, path, depth) AS (
    -- The depth of each pending entity in the tree of its own group, read on every act.
    SELECT h.unit_id, h.unit_id, ARRAY[h.unit_id], 0
      FROM heads h WHERE h.op = 'create_entity' AND h.batch_id IS NOT NULL
    UNION ALL
    SELECT t.start, d.id, t.path || d.id, t.depth + 1
      FROM tree t
      JOIN public.proposals r ON r.op = 'create_relation'
                             AND r.payload->>'type' = 'subordinate_to'
                             AND (r.payload->>'src_id')::uuid = t.at
      JOIN public.proposals d ON d.id = (r.payload->>'dst_id')::uuid
                             AND d.op = 'create_entity' AND d.batch_id = r.batch_id
     WHERE NOT d.id = ANY (t.path)
  ), depths AS (
    SELECT t.start AS unit_id, max(t.depth) AS depth FROM tree t GROUP BY t.start
  ), kept AS (
    -- Each unit that the filters other than the fault keep, with its key up to the fault.
    SELECT u.*,
           coalesce(g.group_key, ARRAY['1', '', '', '']) AS group_key,
           ARRAY[lpad(coalesce(dp.depth, 999)::text, 3, '0'), lower(u.name), u.unit_id::text]
             AS tail_key
      FROM (SELECT h.unit_id, h.op, h.proposer, h.batch_id, h.payload, gs.subject,
                   -- A figure names no element, so its words name it (ADR 0031).
                   CASE WHEN h.op = 'create_observation'
                        THEN concat_ws(' ', h.payload->>'measure', h.payload->>'period',
                                       h.payload->>'reporter')
                        ELSE coalesce(public.element_name(
                               CASE WHEN h.op IN ('create_entity', 'create_relation')
                                    THEN h.unit_id ELSE h.target_id END), '') END AS name
              FROM heads h
              LEFT JOIN groups gs ON gs.batch_id = h.batch_id
             WHERE (p_group IS NULL OR h.batch_id = p_group)
               AND (p_unit IS NULL OR h.unit_id = p_unit)
               AND (p_proposer IS NULL OR h.proposer = p_proposer)
               AND (p_document IS NULL
                    OR EXISTS (SELECT 1 FROM public.proposals a
                                WHERE a.unit_id = h.unit_id AND a.status = 'pending'
                                  AND p_document = ANY (a.src)))) AS u
      LEFT JOIN groups g ON g.batch_id = u.batch_id
      LEFT JOIN depths dp ON dp.unit_id = u.unit_id
     WHERE p_name IS NULL OR strpos(lower(u.name), lower(p_name)) > 0
  ), counted AS (
    SELECT k.group_key, count(*) AS units FROM kept k GROUP BY k.group_key
  ), reached AS (
    -- The groups that the page can reach, when no fault filter asks to check every unit.
    SELECT c.group_key FROM counted c
     WHERE p_after IS NOT NULL AND c.group_key = p_after[1:4]
    UNION ALL
    SELECT r.group_key
      FROM (SELECT c.group_key,
                   coalesce(sum(c.units) OVER (ORDER BY c.group_key
                              ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS earlier
              FROM counted c
             WHERE p_after IS NULL OR c.group_key > p_after[1:4]) AS r
     WHERE r.earlier < (SELECT n FROM size) + 1
  ), checked AS (
    SELECT fa.unit_id, fa.state, fa.faults,
           p_fault IS NULL OR fa.faults @> jsonb_build_array(jsonb_build_object('kind', p_fault))
             AS hit
      FROM faulted fa
     WHERE fa.unit_id IN (SELECT k.unit_id FROM kept k
                           WHERE p_fault IS NOT NULL OR p_lane IS NOT NULL
                              OR k.group_key IN (SELECT group_key FROM reached))
  ), keyed AS (
    SELECT k.*, ch.state, ch.faults, ru.rule, ru.lane,
           k.group_key || CASE WHEN ch.state = 'clean' THEN '1' ELSE '0' END || k.tail_key
             AS sort_key
      FROM kept k
      JOIN checked ch ON ch.unit_id = k.unit_id
      JOIN ruled ru ON ru.unit_id = k.unit_id
     WHERE ch.hit AND (p_lane IS NULL OR ru.lane = p_lane)
  ), page AS (
    SELECT k.*, row_number() OVER (ORDER BY k.sort_key) AS no
      FROM (SELECT * FROM keyed
             WHERE p_after IS NULL OR sort_key > p_after
             ORDER BY sort_key
             LIMIT (SELECT n FROM size) + 1) AS k
  ), shown AS (
    SELECT * FROM page WHERE no <= (SELECT n FROM size)
  ), acts AS (
    SELECT a.*
      FROM shown s
      JOIN public.proposals a ON a.unit_id = s.unit_id AND a.status = 'pending'
  ), ends AS (
    SELECT x.id,
           jsonb_build_object(
             'name', public.element_name(x.id),
             'state', CASE
                        WHEN EXISTS (SELECT 1 FROM public.proposals w
                                      WHERE w.id = x.id AND w.status = 'pending') THEN 'pending'
                        WHEN EXISTS (SELECT 1 FROM public.entities e WHERE e.id = x.id)
                          OR EXISTS (SELECT 1 FROM public.relations r WHERE r.id = x.id)
                          THEN 'record'
                        WHEN EXISTS (SELECT 1 FROM public.proposals w
                                      WHERE w.id = x.id AND w.status = 'rejected')
                          THEN 'rejected'
                        ELSE 'missing' END,
             'group', (SELECT w.batch_id FROM public.proposals w
                        WHERE w.id = x.id AND w.status = 'pending'),
             'rejectedOn', (SELECT to_char(w.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
                              FROM public.proposals w
                             WHERE w.id = x.id AND w.status = 'rejected')) AS said
      FROM (SELECT DISTINCT e.ref AS id
              FROM acts a,
                   LATERAL (VALUES ((a.payload->>'src_id')::uuid), ((a.payload->>'dst_id')::uuid),
                                   (a.target_id)) AS e(ref)
             WHERE e.ref IS NOT NULL) AS x
  ), acted AS (
    SELECT a.unit_id,
           jsonb_agg(jsonb_build_object(
             'id', a.id, 'op', a.op, 'payload', a.payload, 'targetId', a.target_id,
             'targetFrom', (SELECT r.valid_from FROM public.relations r
                             WHERE a.op = 'update_relation' AND r.id = a.target_id),
             'targetTo', (SELECT r.valid_to FROM public.relations r
                           WHERE a.op = 'update_relation' AND r.id = a.target_id),
             'targetType', (SELECT r.type FROM public.relations r
                             WHERE a.op = 'update_relation' AND r.id = a.target_id),
             'createdAt', a.created_at, 'dissent', a.dissent,
             'endRejected', public.end_was_rejected(a.op, a.payload, a.target_id),
             'dissentReason', public.dispute_said(a.dissent_reason),
             'check', (SELECT jsonb_build_object('model', k.checker_model, 'verdict', k.verdict,
                                                 'passed', k.passed, 'reason', k.reason)
                         FROM public.act_check k WHERE k.proposal_id = a.id),
             'target', et.said, 'src', es.said, 'dst', ed.said)
             ORDER BY (a.op <> 'create_entity'), a.created_at, a.id) AS acts,
           bool_and(public.end_was_rejected(a.op, a.payload, a.target_id)) AS end_rejected
      FROM acts a
      LEFT JOIN ends et ON et.id = a.target_id
      LEFT JOIN ends es ON es.id = (a.payload->>'src_id')::uuid
      LEFT JOIN ends ed ON ed.id = (a.payload->>'dst_id')::uuid
     GROUP BY a.unit_id
  ), cited AS (
    SELECT c.unit_id,
           jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'uri', d.uri,
                                        'mime', d.mime) ORDER BY d.id) AS documents
      FROM (SELECT DISTINCT a.unit_id, s.doc FROM acts a, unnest(a.src) AS s(doc)) AS c
      JOIN public.documents d ON d.id = c.doc
     GROUP BY c.unit_id
  ), quoted AS (
    SELECT a.unit_id,
           jsonb_agg(jsonb_build_object(
             'act', q.claim_id,
             'supports', coalesce(public.element_name(coalesce(a.target_id, a.id)), a.op),
             'ownLine', a.proposer = 'v1_import',
             'document', q.doc_id, 'page', q.page, 'before', q.before,
             'text', q.cited, 'after', q.after, 'transcribed', q.transcribed)
             ORDER BY q.claim_id, q.doc_id, q.page) AS passages
      FROM public.cited_passages(ARRAY(SELECT id FROM acts)) AS q
      JOIN acts a ON a.id = q.claim_id
     GROUP BY a.unit_id
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM heads),
    'matched', CASE WHEN p_fault IS NULL AND p_lane IS NULL THEN (SELECT count(*) FROM kept)
                    ELSE (SELECT count(*) FROM keyed) END,
    -- A unit of a group before the groups that the page reaches was not checked, and comes
    -- before the page whatever its faults.
    'counts', jsonb_build_object(
      'decided', (SELECT count(DISTINCT q.unit_id) FROM public.proposals q
                   WHERE q.decided_as = 'rule'),
      'doubt', (SELECT count(*) FROM ruled WHERE lane = 'doubt'),
      'waiting', (SELECT count(*) FROM ruled WHERE lane = 'waiting')),
    'before', CASE WHEN p_after IS NULL THEN 0
                   ELSE (SELECT count(*) FROM keyed WHERE sort_key <= p_after)
                        + (SELECT count(*) FROM kept k
                            WHERE k.unit_id NOT IN (SELECT unit_id FROM checked)
                              AND k.group_key < p_after[1:4]) END,
    'next', (SELECT p.sort_key FROM page p
              WHERE p.no = (SELECT n FROM size)
                AND EXISTS (SELECT 1 FROM page q WHERE q.no > (SELECT n FROM size))),
    'choices', jsonb_build_object(
      'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.batch_id,
                                                              'subject', g.subject)
                                           ORDER BY g.group_key)
                            FROM groups g), '[]'::jsonb),
      'documents', coalesce((
        SELECT jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title) ORDER BY d.title, d.id)
          FROM public.documents d
         WHERE d.id IN (SELECT s.doc FROM public.proposals a, unnest(a.src) AS s(doc)
                         WHERE a.status = 'pending')), '[]'::jsonb),
      'proposers', coalesce((SELECT jsonb_agg(DISTINCT h.proposer ORDER BY h.proposer)
                               FROM heads h), '[]'::jsonb)),
    'units', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'unit', s.unit_id,
               'kind', CASE
                         WHEN s.op = 'create_entity' THEN 'entity'
                         WHEN s.op = 'create_relation' AND s.batch_id IS NOT NULL THEN 'link'
                         WHEN s.op = 'create_relation' THEN 'relation'
                         ELSE 'change' END,
               'name', s.name,
               'type', CASE WHEN s.op IN ('create_entity', 'create_relation')
                            THEN s.payload->>'type' END,
               'proposer', s.proposer,
               'group', CASE WHEN s.batch_id IS NULL THEN NULL
                             ELSE jsonb_build_object('id', s.batch_id, 'subject', s.subject) END,
               'state', s.state,
               'faults', s.faults,
               'lane', s.lane,
               'said', public.unit_said(s.unit_id, s.rule, s.faults),
               'endRejected', ac.end_rejected,
               'acts', coalesce(ac.acts, '[]'::jsonb),
               'documents', coalesce(ci.documents, '[]'::jsonb),
               'passages', coalesce(qu.passages, '[]'::jsonb))
             ORDER BY s.sort_key)
        FROM shown s
        LEFT JOIN acted ac ON ac.unit_id = s.unit_id
        LEFT JOIN cited ci ON ci.unit_id = s.unit_id
        LEFT JOIN quoted qu ON qu.unit_id = s.unit_id), '[]'::jsonb))
$$;

-- THE WORDS OF THE PARTS THAT A JOB COULD NOT PROPOSE. The status of a done job and the reason of
-- a failed one read the same words, so they are made here alone.
CREATE OR REPLACE FUNCTION refused_parts_said(p_parts int, p_refusal text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN p_parts > 0
              THEN p_parts || CASE WHEN p_parts = 1 THEN ' part' ELSE ' parts' END
                   || ' refused: ' || p_refusal END
$$;

-- THE HOST OF AN ADDRESS, in lower case and with no `www.`. A file with no address has none.
CREATE OR REPLACE FUNCTION uri_host(p_uri text) RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, pg_temp AS $$
  SELECT lower(regexp_replace(
           substring(p_uri FROM '^[A-Za-z][A-Za-z0-9+.-]*://(?:[^/?#@]*@)?([^/?#:]+)'),
           '^www\.', ''))
$$;

-- THE SHAPE OF A TEXT SET: its name with no version of the reader, so the sheet or the layer and
-- the filter. "xlsx-1|sheet=Fields|where=Country=Russia" gives "|sheet=Fields|where=Country=Russia".
-- A better reader of the same sheet and filter gives the same shape. NULL (the newest set of the
-- whole file) and a name with no "|" segment (one set of the whole file) give the same shape, the
-- empty text.
CREATE OR REPLACE FUNCTION text_set_shape(p_text_set text) RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, pg_temp AS $$
  SELECT regexp_replace(coalesce(p_text_set, ''), '^[^|]*', '')
$$;

-- THE EARLIER EDITIONS OF A TABLE (ADR 0021). The documents that a load read to its end under the
-- same promoted mapping, from the same host and with the same shape of text set, and that entered
-- the record before the document of this load. The same mapping keeps out another table with the
-- same header that a different mapping reads. An older document only, so a reload of an old
-- edition does not report the links of a newer edition as dropped. The loader reports each open
-- relation that such a document backs and that the new edition no longer gives, and it closes
-- none. The caller holds the running load.
CREATE OR REPLACE FUNCTION earlier_editions(p_job uuid)
RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_document text;
  v_entered  timestamptz;
  v_mapping  uuid;
  v_set      text;
  v_sig      text;
  v_host     text;
BEGIN
  SELECT j.document_id, d.created_at, j.mapping, j.text_set, m.payload->>'header_sig',
         public.uri_host(d.uri)
    INTO v_document, v_entered, v_mapping, v_set, v_sig, v_host
    FROM public.jobs j
    JOIN public.proposals m ON m.id = j.mapping AND m.op = 'map_document'
    JOIN public.documents d ON d.id = j.document_id
   WHERE j.id = p_job AND j.kind = 'load_mapped' AND j.status = 'running'
     AND j.claimed_by = session_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % is not a load that runs under this role', p_job
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_host IS NULL THEN
    RETURN ARRAY[]::text[];
  END IF;
  RETURN coalesce((
    SELECT array_agg(DISTINCT j.document_id::text ORDER BY j.document_id::text)
      FROM public.jobs j
      JOIN public.proposals m ON m.id = j.mapping AND m.op = 'map_document'
      JOIN public.documents d ON d.id = j.document_id
     WHERE j.kind = 'load_mapped' AND j.status = 'done'
       AND j.mapping = v_mapping
       AND j.document_id::text <> v_document
       AND (d.created_at, d.id::text) < (v_entered, v_document)
       AND m.payload->>'header_sig' = v_sig
       AND public.uri_host(d.uri) = v_host
       AND public.text_set_shape(j.text_set) IS NOT DISTINCT FROM public.text_set_shape(v_set)),
    ARRAY[]::text[]);
END $$;

-- THE REUSE OF A MAPPING. A new file from the same host with the same header is loaded under the
-- mapping that the operator already promoted, and no model reads it. The door finds the newest
-- accepted mapping of the same host and the same header, and queues the load. It returns no
-- identifier when there is none, and the caller asks the model. A file with no address has no
-- host, so it always gets a mapping of its own. The caller runs the map_structured job of the
-- document. The loader reads the header of the file again and stops on a header that differs, so
-- a caller that states a false header loads nothing. A load that is open already for the document
-- is returned, so a job that runs again queues no second one. The mapping of the document itself
-- comes first. A caller that holds a recipe for the table asks for the mapping of its own
-- document only (p_own_only), because two files of one host can share a header and differ in the
-- measure that their recipes give.
DROP FUNCTION IF EXISTS enqueue_mapped_load(text, text);
CREATE OR REPLACE FUNCTION enqueue_mapped_load(
  p_document text, p_header_sig text, p_own_only boolean DEFAULT false)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_host    text;
  v_mapping uuid;
  v_id      uuid;
  v_set     text;
BEGIN
  IF coalesce(p_header_sig, '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'the header signature is 64 hexadecimal characters, the digest of the header'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- The load reads the text set that the mapping job read.
  SELECT j.text_set INTO v_set FROM public.jobs j
   WHERE j.document_id = p_document::doc_id AND j.kind = 'map_structured'
     AND j.status = 'running' AND j.claimed_by = session_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this role holds no running map_structured job of document %', p_document
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT public.uri_host(d.uri) INTO v_host
    FROM public.documents d WHERE d.id = p_document::doc_id;

  SELECT j.id INTO v_id FROM public.jobs j
   WHERE j.document_id = p_document::doc_id AND j.kind = 'load_mapped'
     AND j.status IN ('queued','running');
  IF FOUND THEN
    RETURN v_id;
  END IF;

  SELECT p.id INTO v_mapping
    FROM public.proposals p
    JOIN public.documents d ON d.id = p.src[1]
   WHERE p.op = 'map_document' AND p.status = 'accepted'
     AND p.payload->>'header_sig' = p_header_sig
     AND v_host IS NOT NULL AND public.uri_host(d.uri) = v_host
     AND (NOT p_own_only OR p.src[1] = p_document::doc_id)
     -- Two sheets of one workbook, or two filters of one sheet, can give the same header. The
     -- mapping applies again only to the same sheet or layer and the same filter.
     AND public.text_set_shape(public.mapping_text_set(p.id))
         IS NOT DISTINCT FROM public.text_set_shape(v_set)
   ORDER BY (p.src[1] = p_document::doc_id) DESC, p.decided_at DESC, p.id
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO public.jobs (document_id, kind, mapping, text_set)
    VALUES (p_document::doc_id, 'load_mapped', v_mapping, v_set)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    -- Another caller queued the load between the read and the insert.
    SELECT j.id INTO v_id FROM public.jobs j
     WHERE j.document_id = p_document::doc_id AND j.kind = 'load_mapped'
       AND j.status IN ('queued','running');
  END;
  RETURN v_id;
END $$;

-- THE FIELDS OF THE FIRST RECORD OF A TABLE TEXT (ADR 0030), with the rules of the table reader of
-- the worker: a CSV record cuts at a comma, with the quotes of RFC 4180, and a TSV record cuts at a
-- tab and holds no quote. A record ends at the first line break outside a quote. Each field is
-- trimmed of the white space that the loader trims. NULL means a quote that never closes, or,
-- with p_whole, a text that is more than one record. Without p_whole the text is the start of a
-- page: a mark of byte order and the empty lines before the first record are no part of it, as
-- the reader skips them.
DROP FUNCTION IF EXISTS table_record(text, boolean);
CREATE OR REPLACE FUNCTION table_record(p_text text, p_tab boolean, p_whole boolean)
RETURNS text[]
LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  -- The white space of String.prototype.trim, written out, so the locale changes nothing.
  c_trim   CONSTANT text := '^[\t\n\v\f\r    -     　﻿]+'
                            '|[\t\n\v\f\r    -     　﻿]+$';
  v_text   text := regexp_replace(p_text, '^﻿', '');
  v_fields text[] := '{}';
  v_field  text := '';
  v_quoted boolean := false;
  v_at     int := 1;
  v_length int;
  v_point  text;
BEGIN
  IF NOT p_whole THEN
    v_text := regexp_replace(v_text, '^[\r\n]+', '');
  END IF;
  IF p_tab OR strpos(v_text, '"') = 0 THEN
    IF p_whole AND v_text ~ '[\r\n]' THEN
      RETURN NULL;
    END IF;
    RETURN ARRAY(SELECT regexp_replace(f, c_trim, '', 'g')
                   FROM unnest(string_to_array(substring(v_text FROM '^[^\r\n]*'),
                                               CASE WHEN p_tab THEN E'\t' ELSE ',' END))
                        WITH ORDINALITY AS u(f, n)
                  ORDER BY n);
  END IF;
  v_length := char_length(v_text);
  WHILE v_at <= v_length LOOP
    v_point := substr(v_text, v_at, 1);
    IF v_quoted THEN
      IF v_point = '"' AND substr(v_text, v_at + 1, 1) = '"' THEN
        v_field := v_field || '"';
        v_at := v_at + 2;
        CONTINUE;
      ELSIF v_point = '"' THEN
        v_quoted := false;
      ELSE
        v_field := v_field || v_point;
      END IF;
    ELSIF v_point = '"' AND v_field = '' THEN
      v_quoted := true;
    ELSIF v_point = ',' THEN
      v_fields := v_fields || v_field;
      v_field := '';
    ELSIF v_point IN (E'\r', E'\n') THEN
      IF p_whole THEN
        RETURN NULL;
      END IF;
      EXIT;
    ELSE
      v_field := v_field || v_point;
    END IF;
    v_at := v_at + 1;
  END LOOP;
  IF v_quoted THEN
    RETURN NULL;
  END IF;
  v_fields := v_fields || v_field;
  RETURN ARRAY(SELECT regexp_replace(f, c_trim, '', 'g')
                 FROM unnest(v_fields) WITH ORDINALITY AS u(f, n) ORDER BY n);
END $$;

-- THE CODE OF THE AREA LIST FOR A CELL OF A REPORTER OR A PARTNER (ADR 0030). `iso3166` takes the
-- cell as it is. `eurostat` takes the code that area_code_source gives, or else the cell. The answer
-- holds no row when the list holds no such code. The loader asks it for each distinct cell, and the
-- door of a figure asks it again, so the two give one answer.
CREATE OR REPLACE FUNCTION area_of(p_codes text, p_cell text)
RETURNS TABLE (area_system text, area_code text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH named AS (
    SELECT s.system, s.code FROM public.area_code_source s
     WHERE s.codes = p_codes AND s.source_code = p_cell
  ), wanted AS (
    SELECT n.system, n.code FROM named n
    UNION ALL
    SELECT 'iso3166', p_cell
     WHERE p_codes IN ('iso3166', 'eurostat') AND p_cell ~ '^[A-Z]{2}$'
       AND NOT EXISTS (SELECT 1 FROM named)
  )
  SELECT a.system, a.code FROM public.area_code a JOIN wanted w USING (system, code)
$$;

-- THE DOOR OF A FIGURE (ADR 0030). The worker writes the rows of a promoted observation mapping
-- here, and nowhere else. The promotion of the mapping is the promotion of each row, so the door
-- holds the checks that a decision of the operator would hold, and it reads each value itself:
--   - the caller holds the running load of the document, under a mapping that the operator
--     accepted, and the mapping maps observations;
--   - the caller gives only the span of a row (and the subject that its lookup found). The span
--     is one whole record of the text set that the job reads, from a line start to a line end.
--     The door reads the header of that page, checks it against the signature of the mapping,
--     reads the row with the rules of the table reader, and takes each cell from the column that
--     the mapping names (P9). The subject is the one value that the caller chooses: the door
--     checks only that the record holds that entity;
--   - the measure, the method and a constant unit come from the mapping. The licence and the
--     publisher come from the provider of the document, so neither a caller nor a model gives
--     them. A document with no provider is `restricted`, and its publisher is the one that the
--     mapping states.
-- p_rows is a JSON array. The door writes the batch or nothing, and it returns one line for each
-- row: `written`, `held` when this edition holds the same figure already (a load that runs again),
-- or `other_value` with the value that this edition holds for the same key.
-- A FAULT OF THE LOAD (the job, the mapping, the batch, the header) IS invalid_parameter_value. A
-- FAULT OF ONE ROW IS data_exception, so the loader sends that row to the report and stops on the
-- other kind.
DROP FUNCTION IF EXISTS put_observations(uuid, jsonb);
CREATE FUNCTION put_observations(p_job uuid, p_rows jsonb)
RETURNS TABLE (item int, outcome text, held_value numeric)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_document   text;
  v_mapping    jsonb;
  v_mapping_id uuid;
  v_rows       jsonb;
  v_licence    text;
  v_publisher  text;
  v_tab        boolean;
  v_set        text;
  v_mime       text;
  v_row        jsonb;
  v_no         int := 0;
  v_text       text;
  v_page       text;
  v_length     int;
  v_bytes      bytea;
  v_header     text[];
  v_span       text;
  v_fields     text[];
  v_start      int;
  v_end        int;
  v_value      numeric;
  v_unit       text;
  v_period     text;
  v_cell       text;
  v_rep_sys    text;
  v_rep_code   text;
  v_par_sys    text;
  v_par_code   text;
  v_product    text;
  v_subject    uuid;
  v_flag       text;
  v_held       numeric;
  v_before     text;
  v_after      text;
  v_quotes     boolean;
  v_starts     int[];
  v_ix         int;
  v_wide       boolean;
  v_measure    text;
  v_cstart     int;
  v_cend       int;
  v_pos        int;
  v_col        int;
  v_celltext   text;
  v_json       boolean;
  v_members    jsonb;
  v_data       json;
BEGIN
  SELECT j.document_id, p.payload, p.id, coalesce(v.licence, 'restricted'),
         coalesce(v.name, p.payload->>'publisher', p.payload->>'table'),
         coalesce(j.text_set, public.newest_text_extractor(j.document_id)),
         lower(btrim(split_part(coalesce(d.mime, ''), ';', 1)))
    INTO v_document, v_mapping, v_mapping_id, v_licence, v_publisher, v_set, v_mime
    FROM public.jobs j
    JOIN public.proposals p ON p.id = j.mapping
    JOIN public.documents d ON d.id = j.document_id
    LEFT JOIN public.document_provider v ON v.id = d.provider_id
   WHERE j.id = p_job AND j.kind = 'load_mapped' AND j.status = 'running'
     AND j.claimed_by = session_user AND p.op = 'map_document' AND p.status = 'accepted';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % is no running load of an accepted mapping under this role', p_job
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_rows := v_mapping->'rows';
  -- A wide table (ADR 0032) has the months as columns: each cell under a month header is a figure.
  v_wide := v_rows ? 'wide';
  IF NOT (v_rows ? 'measure' OR v_wide) THEN
    RAISE EXCEPTION 'the mapping of job % maps no observation', p_job
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF coalesce(jsonb_typeof(p_rows), 'absent') <> 'array' THEN
    RAISE EXCEPTION 'the rows of a load of figures are a JSON array'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- The inherited row says that nothing supports the value, so no provider makes it public.
  IF v_document = 'inherited' THEN
    v_licence := 'restricted';
  END IF;
  -- The words that hold for every row are checked once: a fault in them is a fault of the load.
  IF coalesce(btrim(v_publisher, E' \t\n\r\f\v'), '') = '' OR char_length(v_publisher) > 200
     OR coalesce(btrim(v_rows->>'method', E' \t\n\r\f\v'), '') = ''
     OR char_length(v_rows->>'method') > 200 THEN
    RAISE EXCEPTION 'the publisher and the method of a figure are 1 to 200 characters'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- The format of the reader: the reader of a workbook or a layer writes a CSV, and else the type
  -- of the document decides.
  v_tab := v_set NOT LIKE 'xlsx-1|%' AND v_set NOT LIKE 'geojson-1|%'
           AND v_mime = 'text/tab-separated-values';
  -- A JSON answer with a `data` list of objects (UN Comtrade) is a table of one row for each
  -- element. The type of the document decides, as it does for a TSV.
  v_json := v_set NOT LIKE 'xlsx-1|%' AND v_set NOT LIKE 'geojson-1|%'
            AND (v_mime = 'application/json' OR v_mime LIKE '%+json');

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_no := v_no + 1;
    IF NOT (coalesce(pg_input_is_valid(v_row->>'page', 'int'), false)
            AND coalesce(pg_input_is_valid(v_row->>'start', 'int'), false)
            AND coalesce(pg_input_is_valid(v_row->>'end', 'int'), false)) THEN
      RAISE EXCEPTION 'row %: the page, the start and the end are whole numbers', v_no
        USING ERRCODE = 'data_exception';
    END IF;
    v_start := (v_row->>'start')::int;
    v_end := (v_row->>'end')::int;
    -- A figure of a wide table cites its cell. The row that holds the cell is the record that the
    -- door reads.
    IF v_wide THEN
      IF NOT (coalesce(pg_input_is_valid(v_row->>'row_start', 'int'), false)
              AND coalesce(pg_input_is_valid(v_row->>'row_end', 'int'), false)
              AND coalesce(pg_input_is_valid(v_row->>'position', 'int'), false)) THEN
        RAISE EXCEPTION 'row %: the row start, the row end and the position are whole numbers',
          v_no USING ERRCODE = 'data_exception';
      END IF;
      v_cstart := v_start;
      v_cend := v_end;
      v_start := (v_row->>'row_start')::int;
      v_end := (v_row->>'row_end')::int;
      v_pos := (v_row->>'position')::int;
    END IF;
    IF v_row->>'text_extractor' IS DISTINCT FROM v_set THEN
      RAISE EXCEPTION 'the rows of job % cite the text set %, which the load reads', p_job, v_set
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    -- A page of a table can hold megabytes, and each row of a batch cites the same page, so the
    -- door reads the page and its header once for each batch.
    IF v_page IS DISTINCT FROM (v_row->>'text_extractor') || '|' || (v_row->>'page') THEN
      SELECT t.text INTO v_text FROM public.document_text t
       WHERE t.document_id = v_document AND t.extractor = v_row->>'text_extractor'
         AND t.page = (v_row->>'page')::int;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'row %: page % of the text % of document % does not exist', v_no,
          v_row->>'page', v_row->>'text_extractor', v_document
          USING ERRCODE = 'data_exception';
      END IF;
      v_page := (v_row->>'text_extractor') || '|' || (v_row->>'page');
      v_length := char_length(v_text);
      -- substr counts the code points of a UTF-8 text from its start, so it is slow on a page of
      -- megabytes. On a page of ASCII text a code point is one byte, and a cut of the bytes is
      -- the same span.
      v_bytes := CASE WHEN octet_length(v_text) = v_length THEN convert_to(v_text, 'UTF8') END;
      -- A quoted CSV field can hold a line break, so a line can start inside a record. On a page
      -- with a quote, the door finds the start of each record with the rules of the reader: a
      -- quote opens a field only at its start, a doubled quote is a quote, a closing quote is
      -- never the first of a doubled quote, and the text after a closing quote stays in the field. The expression of one record is matched in C, so the
      -- page is read once for each batch.
      -- A wide table needs the record starts, to count the position of a row.
      v_quotes := NOT v_tab AND NOT v_json AND (v_wide OR strpos(v_text, '"') > 0);
      v_starts := NULL;
      v_ix := 1;
      IF v_quotes THEN
        v_starts := ARRAY(
          SELECT (sum(char_length(r.m[1])) OVER (ORDER BY r.n) - char_length(r.m[1]))::int
                 + CASE WHEN left(v_text, 1) = E'\ufeff' THEN 1 ELSE 0 END
            FROM regexp_matches(
                   regexp_replace(v_text, '^\ufeff', ''),
                   '((?:"(?:[^"]|"")*"(?!")[^,\r\n]*|[^,\r\n"][^,\r\n]*)?'
                   '(?:,(?:"(?:[^"]|"")*"(?!")[^,\r\n]*|[^,\r\n"][^,\r\n]*)?)*'
                   '(?:\r\n|\r|\n|$))', 'g') WITH ORDINALITY AS r(m, n)
           ORDER BY r.n);
      END IF;
      IF v_json THEN
        -- The page must be what the reader of the tools reads: a JSON object with a `data` list of
        -- objects, each with distinct keys that are not blank. A page that is not one is a fault
        -- of the load.
        IF NOT pg_input_is_valid(regexp_replace(v_text, '^﻿', ''), 'json')
           OR json_typeof(regexp_replace(v_text, '^﻿', '')::json) IS DISTINCT FROM 'object'
           OR json_typeof(regexp_replace(v_text, '^﻿', '')::json -> 'data')
              IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION 'page % of document % is not an answer with a data list of objects',
            v_row->>'page', v_document
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        v_data := regexp_replace(v_text, '^﻿', '')::json -> 'data';
        IF EXISTS (
          SELECT 1 FROM json_array_elements(v_data) AS a(el)
           WHERE json_typeof(a.el) <> 'object'
              OR (SELECT count(*) <> count(DISTINCT e.key) OR bool_or(btrim(e.key) = '')
                    FROM json_each_text(a.el) AS e(key, value))) THEN
          RAISE EXCEPTION 'page % of document % holds an element that is no object, or a key that is blank or twice in one element',
            v_row->>'page', v_document
            USING ERRCODE = 'invalid_parameter_value';
        END IF;
        -- The columns are the keys of the elements of the list, in the order of the first element
        -- that holds each key: the order of the reader of the tools. The type json keeps the
        -- order of the keys and the text of each element. Shortcut: the whole page is read for
        -- each batch, so upgrade this when a page of figures is slow to load.
        v_header := ARRAY(
          SELECT s.k FROM (
            SELECT e.key AS k, min(a.n::numeric * 100000000 + e.n) AS first_at
              FROM json_array_elements(v_data) WITH ORDINALITY AS a(el, n)
              CROSS JOIN LATERAL json_each_text(
                CASE WHEN json_typeof(a.el) = 'object' THEN a.el END) WITH ORDINALITY AS e(key, value, n)
             GROUP BY e.key) s
           ORDER BY s.first_at);
        -- A span of a JSON page is the text of one element of the list, and no other text.
        v_members := (SELECT coalesce(jsonb_object_agg(md5(a.el::text), true), '{}'::jsonb)
                        FROM json_array_elements(v_data) AS a(el));
      ELSE
        -- Origin of the number: decided, not calibrated. A header is far shorter.
        v_header := public.table_record(left(v_text, 100000), v_tab, false);
      END IF;
      -- The signature of the header is the one that the loader and the mapping compute: the
      -- SHA-256 of the JSON array of the trimmed names.
      IF v_header IS NULL OR '' = ANY (v_header)
         OR cardinality(v_header) = 0
         OR encode(sha256(convert_to(
              (SELECT '[' || string_agg(to_json(h)::text, ',' ORDER BY n) || ']'
                 FROM unnest(v_header) WITH ORDINALITY AS u(h, n)), 'UTF8')), 'hex')
            IS DISTINCT FROM coalesce(v_mapping->>'header_sig', '') THEN
        RAISE EXCEPTION 'the header of page % of document % is not the header of the mapping',
          v_row->>'page', v_document
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
    END IF;
    -- char_length counts code points, as the span of a citation does.
    IF v_start < 0 OR v_start >= v_end OR v_end > v_length THEN
      RAISE EXCEPTION 'row %: the span % to % lies outside the page', v_no, v_start, v_end
        USING ERRCODE = 'data_exception';
    END IF;
    -- The span starts at the start of a line and ends at the end of a line, so it never cuts a
    -- field. A page starts with a mark of byte order, which is no part of a record.
    IF v_json THEN
      v_before := '';
      v_after := '';
    ELSIF v_bytes IS NULL THEN
      v_before := CASE WHEN v_start = 0 THEN '' ELSE substr(v_text, v_start, 1) END;
      v_after := substr(v_text, v_end + 1, 1);
    ELSE
      v_before := CASE WHEN v_start = 0 THEN '' ELSE chr(get_byte(v_bytes, v_start - 1)) END;
      v_after := CASE WHEN v_end = v_length THEN '' ELSE chr(get_byte(v_bytes, v_end)) END;
    END IF;
    IF NOT (v_before IN ('', E'\r', E'\n') OR (v_start = 1 AND v_before = E'\ufeff'))
       OR v_after NOT IN ('', E'\r', E'\n') THEN
      RAISE EXCEPTION 'row %: the span % to % does not start and end at a line break', v_no,
        v_start, v_end
        USING ERRCODE = 'data_exception';
    END IF;
    IF v_quotes THEN
      -- The rows of a batch come in the order of the page, so the door walks the starts once.
      IF v_ix > cardinality(v_starts) OR v_starts[v_ix] > v_start THEN
        v_ix := 1;
      END IF;
      WHILE v_ix <= cardinality(v_starts) AND v_starts[v_ix] < v_start LOOP
        v_ix := v_ix + 1;
      END LOOP;
      IF v_ix > cardinality(v_starts) OR v_starts[v_ix] <> v_start THEN
        RAISE EXCEPTION 'row %: the span % to % starts inside a quoted field', v_no, v_start,
          v_end
          USING ERRCODE = 'data_exception';
      END IF;
    END IF;
    v_span := CASE WHEN v_bytes IS NULL THEN substr(v_text, v_start + 1, v_end - v_start)
                   ELSE convert_from(substring(v_bytes FROM v_start + 1 FOR v_end - v_start),
                                     'UTF8') END;
    IF v_json THEN
      IF NOT (v_members ? md5(v_span)) THEN
        RAISE EXCEPTION 'row %: the span is not one element of the data list', v_no
          USING ERRCODE = 'data_exception';
      END IF;
      -- A null and a missing key give an empty cell, never a zero.
      v_fields := ARRAY(
        SELECT coalesce((SELECT e.value FROM json_each_text(v_span::json) AS e(key, value)
                          WHERE e.key = h.name LIMIT 1), '')
          FROM unnest(v_header) WITH ORDINALITY AS h(name, n) ORDER BY h.n);
    ELSE
      v_fields := public.table_record(v_span, v_tab, true);
    END IF;
    IF v_fields IS NULL OR cardinality(v_fields) <> cardinality(v_header) THEN
      RAISE EXCEPTION 'row %: the span is not one record with the fields of the header', v_no
        USING ERRCODE = 'data_exception';
    END IF;

    IF v_wide THEN
      -- The position of the row is its place among the records under the header, and the measure
      -- is the one that the mapping gives to that place.
      IF v_ix - 1 <> v_pos THEN
        RAISE EXCEPTION 'row %: the record is at position %, and the row cites position %', v_no,
          v_ix - 1, v_pos USING ERRCODE = 'data_exception';
      END IF;
      SELECT r->>'measure' INTO v_measure
        FROM jsonb_array_elements(v_rows->'wide'->'rows') AS r
       WHERE (r->>'position')::int = v_pos;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'row %: the mapping reads no row at position %', v_no, v_pos
          USING ERRCODE = 'data_exception';
      END IF;
      -- Only a header cell that is a month is a period: an annual total is no figure.
      v_col := array_position(v_header, v_row->>'column');
      v_cell := coalesce(v_row->>'column', '');
      v_period := coalesce(substring(v_cell FROM '^([0-9]{4}-(0[1-9]|1[0-2]))$'),
                           regexp_replace(substring(v_cell FROM '^([0-9]{4}M?(0[1-9]|1[0-2]))$'),
                                          '^([0-9]{4})M?', '\1-'));
      IF v_col IS NULL OR v_period IS NULL THEN
        RAISE EXCEPTION 'row %: the column "%" is no month of the header', v_no, v_cell
          USING ERRCODE = 'data_exception';
      END IF;
      v_cell := v_fields[v_col];
      IF coalesce(v_cell, '') !~ '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$'
         OR NOT pg_input_is_valid(v_cell, 'numeric') THEN
        RAISE EXCEPTION 'row %: the value "%" is not a number', v_no, coalesce(v_cell, '')
          USING ERRCODE = 'data_exception';
      END IF;
      v_value := v_cell::numeric;
      -- The cited span is the cell: it lies in the row, it holds the text of the field, and the
      -- fields before it are the fields before that column.
      IF v_cstart < v_start OR v_cstart >= v_cend OR v_cend > v_end THEN
        RAISE EXCEPTION 'row %: the span of the cell lies outside the row', v_no
          USING ERRCODE = 'data_exception';
      END IF;
      -- Strict: the span is the text of the field, and only the quotes of the CSV rule are removed
      -- (a doubled quote is one quote). The white space around the field is outside the span.
      v_celltext := CASE WHEN v_bytes IS NULL THEN substr(v_text, v_cstart + 1, v_cend - v_cstart)
                         ELSE convert_from(substring(v_bytes FROM v_cstart + 1
                                                     FOR v_cend - v_cstart), 'UTF8') END;
      IF v_celltext ~ '^".*"$' AND char_length(v_celltext) >= 2 THEN
        v_celltext := replace(substr(v_celltext, 2, char_length(v_celltext) - 2), '""', '"');
      END IF;
      IF v_celltext IS DISTINCT FROM v_cell
         OR cardinality(public.table_record(
              CASE WHEN v_bytes IS NULL THEN substr(v_text, v_start + 1, v_cstart - v_start)
                   ELSE convert_from(substring(v_bytes FROM v_start + 1 FOR v_cstart - v_start),
                                     'UTF8') END || 'x', v_tab, true)) <> v_col THEN
        RAISE EXCEPTION 'row %: the span of the cell is not the cell of the column "%"', v_no,
          v_row->>'column' USING ERRCODE = 'data_exception';
      END IF;
      -- The figure cites the cell, not the row.
      v_start := v_cstart;
      v_end := v_cend;
      v_unit := v_rows->'unit'->>'constant';
      v_rep_sys := NULL;
      v_rep_code := NULL;
      v_par_sys := NULL;
      v_par_code := NULL;
      v_product := NULL;
      v_flag := NULL;
      v_subject := NULL;
    ELSE
      v_measure := v_rows->>'measure';
      v_cell := v_fields[array_position(v_header, v_rows->'value'->>'column')];
      -- The number form of the loader: digits, a point and an exponent, and no NaN or Infinity.
      IF coalesce(v_cell, '') !~ '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$'
         OR NOT pg_input_is_valid(v_cell, 'numeric') THEN
        RAISE EXCEPTION 'row %: the value "%" is not a number', v_no, coalesce(v_cell, '')
          USING ERRCODE = 'data_exception';
      END IF;
      v_value := v_cell::numeric;

      v_unit := coalesce(v_rows->'unit'->>'constant',
                         v_fields[array_position(v_header, v_rows->'unit'->>'column')]);
      IF coalesce(v_unit, '') = '' THEN
        RAISE EXCEPTION 'row %: the unit is empty', v_no USING ERRCODE = 'data_exception';
      END IF;

      v_cell := coalesce(v_fields[array_position(v_header, v_rows->'period'->>'column')], '');
      v_period := CASE v_rows->'period'->>'length'
        -- A bin of a year may be named by its first day, as the CREA tracker names it.
        WHEN 'year' THEN substring(v_cell FROM '^([0-9]{4})(?:-01-01(?:T00:00:00)?)?$')
        WHEN 'quarter' THEN substring(v_cell FROM '^([0-9]{4}-Q[1-4])$')
        WHEN 'week' THEN substring(v_cell FROM '^([0-9]{4}-W(0[1-9]|[1-4][0-9]|5[0-3]))$')
        -- A gas day of ENTSOG is named by its start: 2021-01-01 06:00.
        WHEN 'day' THEN CASE WHEN v_cell ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}( 06:00)?$'
                              AND pg_input_is_valid(left(v_cell, 10), 'date') THEN left(v_cell, 10) END
        WHEN 'month' THEN coalesce(substring(v_cell FROM '^([0-9]{4}-(0[1-9]|1[0-2]))$'),
                                   regexp_replace(substring(v_cell FROM '^([0-9]{4}M?(0[1-9]|1[0-2]))$'),
                                                  '^([0-9]{4})M?', '\1-'))
      END;
      IF v_period IS NULL THEN
        RAISE EXCEPTION 'row %: "%" is not a period of one %', v_no, v_cell,
          v_rows->'period'->>'length'
          USING ERRCODE = 'data_exception';
      END IF;

      -- A mapping with no reporter gives figures of the world: the reporter is null.
      v_rep_sys := NULL;
      v_rep_code := NULL;
      IF v_rows ? 'reporter' THEN
        v_cell := v_fields[array_position(v_header, v_rows->'reporter'->>'column')];
        SELECT a.area_system, a.area_code INTO v_rep_sys, v_rep_code
          FROM public.area_of(v_rows->'reporter'->>'codes', v_cell) a;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'row %: the reporter "%" is not a code of the area list', v_no,
            coalesce(v_cell, '')
            USING ERRCODE = 'data_exception';
        END IF;
      END IF;
      v_par_sys := NULL;
      v_par_code := NULL;
      IF v_rows ? 'partner' THEN
        v_cell := v_fields[array_position(v_header, v_rows->'partner'->>'column')];
        SELECT a.area_system, a.area_code INTO v_par_sys, v_par_code
          FROM public.area_of(v_rows->'partner'->>'codes', v_cell) a;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'row %: the partner "%" is not a code of the area list', v_no,
            coalesce(v_cell, '')
            USING ERRCODE = 'data_exception';
        END IF;
      END IF;
      v_product := NULL;
      IF v_rows ? 'product' THEN
        v_product := v_fields[array_position(v_header, v_rows->'product'->>'column')];
        IF coalesce(v_product, '') = '' THEN
          RAISE EXCEPTION 'row %: the product is empty', v_no USING ERRCODE = 'data_exception';
        END IF;
      END IF;
      v_flag := CASE WHEN v_rows ? 'flag'
                     THEN nullif(v_fields[array_position(v_header, v_rows->>'flag')], '') END;

      v_subject := NULL;
      IF v_rows ? 'subject' THEN
        IF NOT coalesce(pg_input_is_valid(v_row->>'subject_id', 'uuid'), false)
           OR NOT EXISTS (SELECT 1 FROM public.entities e WHERE e.id = (v_row->>'subject_id')::uuid) THEN
          RAISE EXCEPTION 'row %: the subject is no entity of the record', v_no
            USING ERRCODE = 'data_exception';
        END IF;
        v_subject := (v_row->>'subject_id')::uuid;
      END IF;

    END IF;

    SELECT o.value INTO v_held FROM public.observation o
     WHERE o.document_id = v_document AND o.measure = v_measure
       AND o.unit = v_unit AND o.period = v_period
       AND o.reporter_system IS NOT DISTINCT FROM v_rep_sys
       AND o.reporter IS NOT DISTINCT FROM v_rep_code
       AND o.partner_system IS NOT DISTINCT FROM v_par_sys
       AND o.partner IS NOT DISTINCT FROM v_par_code
       AND o.product_system IS NOT DISTINCT FROM v_rows->'product'->>'system'
       AND o.product IS NOT DISTINCT FROM v_product
       -- One document is one edition of one publisher, so the publisher is not compared here: a
       -- provider that a later step gave the document finds the figures of an earlier load.
       AND o.method = v_rows->>'method'
       AND o.subject_id IS NOT DISTINCT FROM v_subject;
    IF FOUND THEN
      item := v_no;
      outcome := CASE WHEN v_held = v_value THEN 'held' ELSE 'other_value' END;
      held_value := v_held;
      RETURN NEXT;
      CONTINUE;
    END IF;

    INSERT INTO public.observation
      (measure, value, unit, period, method, publisher, reporter_system, reporter,
       partner_system, partner, product_system, product, subject_id, licence, flag, document_id,
       text_extractor, page, span_start, span_end, mapping_id, job_id)
    VALUES
      (v_measure, v_value, v_unit, v_period, v_rows->>'method', v_publisher,
       v_rep_sys, v_rep_code, v_par_sys, v_par_code,
       v_rows->'product'->>'system', v_product, v_subject, v_licence, v_flag, v_document,
       v_row->>'text_extractor', (v_row->>'page')::int, v_start, v_end, v_mapping_id, p_job);
    item := v_no; outcome := 'written'; held_value := NULL;
    RETURN NEXT;
  END LOOP;
EXCEPTION WHEN check_violation OR not_null_violation THEN
  -- A unit, a product or a mark that the table refuses is a fault of one row.
  RAISE EXCEPTION 'row %: the unit, the product or the mark of the row is blank or too long',
    v_no
    USING ERRCODE = 'data_exception';
END $$;

-- THE REPORT OF A LOAD. Each load stores the rows it excluded, with the reason of each, as one
-- `report` document. The worker holds no other door that writes a report, and this one is as
-- narrow as the act: the caller holds a running load, the key is raw/ and the hash of the bytes,
-- and the day is today. The door cannot read the store, so the caller writes the bytes first. The
-- bytes name the load, so two loads never share a report, and the same bytes return the report
-- that holds them, so a load that runs again stores one report. Bytes that another kind of
-- document holds are refused.
CREATE OR REPLACE FUNCTION put_load_report(p_job uuid, p_title text, p_s3_key text,
                                           p_sha256 text, p_mime text)
RETURNS doc_id
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_kind     text;
  v_known    text;
  v_doc_kind text;
BEGIN
  SELECT j.kind INTO v_kind
    FROM public.jobs j
   WHERE j.id = p_job AND j.status = 'running' AND j.claimed_by = session_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % is not running under this role, so it stores no report', p_job
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_kind <> 'load_mapped' THEN
    RAISE EXCEPTION 'a load report belongs to a job of load_mapped, and this job is %', v_kind
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_s3_key IS DISTINCT FROM 'raw/' || p_sha256 THEN
    RAISE EXCEPTION 'the key of a load report is raw/ and the hash of its bytes'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT d.id, d.kind INTO v_known, v_doc_kind FROM public.documents d WHERE d.sha256 = p_sha256;
  IF FOUND AND v_doc_kind = 'report' THEN
    RETURN v_known;
  END IF;
  IF FOUND THEN
    RAISE EXCEPTION 'the bytes with the hash % are document % of kind %, and not a report',
      p_sha256, v_known, v_doc_kind
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  RETURN public.put_document('doc_' || left(p_sha256, 12), 'report', p_title, p_s3_key, NULL,
                             NULL, p_sha256, p_mime, current_date);
END $$;

-- THE STATUS OF THE WORK ON ONE DOCUMENT, FOR THE OPERATOR. A job names its proposals only
-- through the model calls it recorded, and the operator role holds no read of those calls. So
-- this door counts them, and returns the count and no row of a call. The `store_only` row of
-- the ingestion is no work, so it is left out. The newest job comes first.
DROP FUNCTION IF EXISTS document_jobs(text);
CREATE OR REPLACE FUNCTION document_jobs(p_document text)
RETURNS TABLE (job_id uuid, job_kind text, job_status text, job_reason text, job_refused text,
               proposal_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT j.id, j.kind, j.status, j.failure_reason,
         public.refused_parts_said(j.refused_parts, j.refusal),
         (SELECT count(*) FROM public.model_call m
            JOIN public.proposals p ON p.model_call_id = m.id
           WHERE m.job_id = j.id)
    FROM public.jobs j
   WHERE j.document_id = p_document AND j.kind <> 'store_only'
   ORDER BY j.created_at DESC, j.id
$$;

-- THE TEXT OF A DOCUMENT, WRITTEN ONCE. p_pages is a jsonb array of strings, and the door sets
-- the page number from the place of each string, counting from 1, so the caller cannot leave a
-- gap or repeat a number. An empty string is a valid page. A document with no bytes has nothing
-- that a text could come from, so it is refused.
--
-- THE PRIMARY KEY IS THE GUARD FOR A SECOND SET. A second set for the same document and
-- extractor version collides on page 1 at the insert, and the caller receives the unique
-- violation of the key. The door checks nothing else about the arguments: the CHECK of the
-- table refuses a blank extractor, and the foreign key refuses an unknown document.
CREATE OR REPLACE FUNCTION put_document_text(p_document text, p_pages jsonb, p_extractor text)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_bytes text;
  v_count int;
BEGIN
  SELECT d.s3_key INTO v_bytes FROM public.documents d WHERE d.id = p_document::doc_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF v_bytes IS NULL THEN
    RAISE EXCEPTION 'document % holds no bytes, so no text can be read from it', p_document
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.document_text (document_id, extractor, page, text)
  SELECT p_document::doc_id, p_extractor, e.n::int, e.t
    FROM jsonb_array_elements_text(p_pages) WITH ORDINALITY AS e(t, n);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- THE VECTORS OF THE PASSAGES OF A DOCUMENT (migration 0106). The door replaces all the rows of
-- one document, so a newer text set leaves no vector of an older one. The lock makes two runs of
-- the index command on one document follow each other. The foreign key refuses a page that the
-- text set does not hold.
CREATE OR REPLACE FUNCTION put_document_vectors(p_document text, p_extractor text, p_chunks jsonb)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_count int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('document_vector ' || p_document, 0));
  DELETE FROM public.document_words WHERE document_id = p_document::doc_id;
  DELETE FROM public.document_vector WHERE document_id = p_document::doc_id;
  INSERT INTO public.document_vector (document_id, extractor, page, start, embedding)
  SELECT p_document::doc_id, p_extractor, (e.c->>'page')::int, (e.c->>'start')::int,
         (e.c->>'embedding')::halfvec
    FROM jsonb_array_elements(p_chunks) AS e(c);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- THE WORDS OF THE PASSAGES OF A DOCUMENT (migration 0109). The door gives the full-text form to
-- up to p_limit windows of the document that document_vector holds and document_words does not, so
-- the two tables hold the same passages. A caller repeats it until it answers 0. A statement of a
-- very large document would otherwise pass the time limit of the role. A window is p_window
-- characters of the page from its start. The lock is the one of the vectors, and a new set of
-- vectors removes the words of the document, so no word row outlives its window.
DROP FUNCTION IF EXISTS put_document_words(text, text, int);
CREATE OR REPLACE FUNCTION put_document_words(
  p_document text, p_extractor text, p_window int, p_limit int)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_count int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('document_vector ' || p_document, 0));
  INSERT INTO public.document_words (document_id, extractor, page, start, words)
  SELECT v.document_id, v.extractor, v.page, v.start,
         to_tsvector('russian', substr(t.text, v.start + 1, p_window))
    FROM public.document_vector v
    JOIN public.document_text t
      ON t.document_id = v.document_id AND t.extractor = v.extractor AND t.page = v.page
   WHERE v.document_id = p_document::doc_id AND v.extractor = p_extractor
     AND NOT EXISTS (SELECT 1 FROM public.document_words w
                      WHERE w.document_id = v.document_id AND w.extractor = v.extractor
                        AND w.page = v.page AND w.start = v.start)
   ORDER BY v.page, v.start
   LIMIT p_limit;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- THE IMAGE OF ONE SIDE OF A STRIKE (migration 0107). The door writes the row of an image, or
-- the row of a miss when p_document is null, and replaces the row of a run before. An image needs
-- its stored document, and the event must be an event.
CREATE OR REPLACE FUNCTION put_event_image(
  p_event uuid, p_side text, p_document text, p_scene text, p_day date, p_cloud real,
  p_attribution text, p_tried text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.entities WHERE id = p_event AND type = 'event') THEN
    RAISE EXCEPTION 'put_event_image: % is not an event of the record', p_event
      USING ERRCODE = '22023';
  END IF;
  IF (p_document IS NULL) = (p_tried IS NULL) THEN
    RAISE EXCEPTION 'put_event_image: give a document or a tried text, and not both'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.event_image AS i
         (event_id, side, document_id, scene_id, scene_day, cloud, attribution, tried)
  VALUES (p_event, p_side, p_document, p_scene, p_day, p_cloud, p_attribution, p_tried)
  ON CONFLICT (event_id, side) DO UPDATE
     SET document_id = excluded.document_id, scene_id = excluded.scene_id,
         scene_day = excluded.scene_day, cloud = excluded.cloud,
         attribution = excluded.attribution, tried = excluded.tried, updated_at = now();
END $$;

-- PU1, THE ADDRESS OF A KNOWN UPLOAD. The same bytes are stored once, so a second upload of a file
-- reaches the row of the first one. An older upload can have no address, and the address makes
-- it a public document. This door gives the address to such a row, and it never changes an
-- address that a row holds. It answers what it found, so the caller can tell the operator:
--   filled       the row had no address, and it holds this one now;
--   same         the row holds this address already;
--   other        the row holds another address, and keeps it;
--   before_rule  the row held its address before the ruling of 9 October 2026 (migration 0066),
--                so the address is not public, and the row keeps it;
--   not_a_file   the row is not an upload, so its address does not come from an upload.
-- The row lock makes two uploads of the same bytes fill the address once.
CREATE OR REPLACE FUNCTION fill_document_uri(p_document text, p_uri text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_kind   text;
  v_uri    text;
  v_before boolean;
BEGIN
  IF btrim(coalesce(p_uri, ''), E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'the address is blank' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT d.kind, d.uri, d.uri_before_pu1 INTO v_kind, v_uri, v_before
    FROM public.documents d WHERE d.id = p_document::doc_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF v_kind <> 'file' THEN
    RETURN 'not_a_file';
  END IF;
  IF btrim(coalesce(v_uri, ''), E' \t\n\r\f\v') = '' THEN
    UPDATE public.documents SET uri = p_uri WHERE id = p_document::doc_id;
    RETURN 'filled';
  END IF;
  IF v_before THEN
    RETURN 'before_rule';
  END IF;
  IF v_uri = p_uri THEN
    RETURN 'same';
  END IF;
  RETURN 'other';
END $$;

-- THE TITLE OF A DOCUMENT THAT IS READ AGAIN. Before PR #416 the fetch tool read each HTML page as
-- UTF-8, so a page in another charset got a garbled title. The command that reads the stored
-- bytes again gives the title that it read before (p_from) and the corrected one (p_to). The door
-- changes the title only when the row still holds p_from, so a title that the operator or a later
-- run changed stays. It answers whether it changed the title. It changes no other column, and
-- document_title_change keeps the change.
CREATE OR REPLACE FUNCTION correct_document_title(p_document text, p_from text, p_to text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RETURN public.change_document_title(p_document, p_from, p_to,
                                      'the command that reads the stored bytes again',
                                      NULL, NULL, NULL);
END $$;

-- THE TYPE OF A DOCUMENT THAT STANDS AS `other`. A command reads the stored documents again and
-- gives each one the type that the rules of the tool decide. The door fills the type only when the
-- row holds `other`, so a type that was set stays. It answers whether it changed the row.
CREATE OR REPLACE FUNCTION fill_document_type(p_document text, p_type text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  UPDATE public.documents SET doc_type = p_type
   WHERE id = p_document::doc_id AND doc_type = 'other' AND p_type <> 'other';
  RETURN FOUND;
END $$;

-- THE METHOD OF A PLACE THAT STANDS AS `not_stated`. A command reads the sources of each stored
-- place again and gives the method that the sources state clearly (geolocation-method). The door
-- fills the method only when the row holds a place and `not_stated`, so a method that an act set
-- stays. It answers whether it changed the row, and a word outside the list raises 23514.
CREATE OR REPLACE FUNCTION fill_geolocation_method(p_entity uuid, p_method text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  UPDATE public.entities SET geom_method = p_method
   WHERE id = p_entity AND geom IS NOT NULL AND geom_method = 'not_stated'
     AND p_method <> 'not_stated';
  RETURN FOUND;
END $$;

-- THE NEWEST TEXT OF A DOCUMENT. A document can hold more than one set of text, one for each
-- extractor version, and an older set is a reading that a newer one replaced. Each reader of the
-- text and the propose tool choose the set here, so they choose the same one. The caller reads the
-- text with its own grant, so this is no door.
CREATE OR REPLACE FUNCTION newest_text_extractor(p_document text)
RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT t.extractor FROM public.document_text t
   WHERE t.document_id = p_document
   ORDER BY t.created_at DESC, t.extractor DESC
   LIMIT 1
$$;

-- THE DOOR OF A MACHINE THAT FETCHED A SOURCE. put_document takes any kind and does not demand the
-- bytes, so it is the operator's. This door is as narrow as the act it serves: an address that was
-- read (`url` or `api`), the bytes that came back, the hash of those bytes and the day they came.
-- A `file`, a `report` and a `manual` row stay with the operator.
--
-- THE HASH DECIDES THE IDENTITY, and the id is made from it: the same twelve characters that the
-- worker takes for a file, so the two paths name one document alike. A second row for a hash is
-- refused by name here, and the unique index answers for two callers at one instant. The store
-- row is written by put_document, so the one rule of "a stored document starts no work" stays in
-- one place.
--
-- THE DAY IS THE DAY OF THE READ, AND THE DATABASE STAMPS IT. The caller gives a day. The door
-- accepts the UTC day of the database clock, or the day before. The day before covers a fetch that
-- crosses UTC midnight, because the tool takes its day before the fetch. The row keeps the day of
-- the database. A caller cannot write a past day on purpose. A real past day enters only through
-- put_document, the door of the operator.
-- The clock is clock_timestamp(). It is not now(). now() stays at the start of the transaction.
-- A tool can take its day after that start, across UTC midnight. Then the day looks like a day in
-- the future. AT TIME ZONE 'UTC' is explicit, because current_date follows the session time zone.
-- shortcut: no tolerance for a tool host with a clock ahead of the database. Near UTC midnight, the
-- door refuses its day as a day in the future. Add a retry in the tool if this happens.
--
-- THE PROVIDER IS THE LAST PARAMETER, OPTIONAL, and it goes to put_document unchanged. The earlier
-- signature is dropped for the reason that put_document gives.
DROP FUNCTION IF EXISTS put_fetched_document(text,text,text,text,text,text,date,text);
DROP FUNCTION IF EXISTS put_fetched_document(text,text,text,text,text,text,date,text,text);
CREATE OR REPLACE FUNCTION put_fetched_document(
  p_kind          text,
  p_title         text,
  p_s3_key        text,
  p_uri           text,
  p_sha256        text,
  p_mime          text,
  p_retrieved_at  date,
  p_archive_uri   text DEFAULT NULL,
  p_provider_id   text DEFAULT NULL,
  p_doc_type      text DEFAULT 'other')
RETURNS doc_id
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_blank text := E' \t\n\r\f\v';
  v_known text;
  v_today date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('url','api') THEN
    RAISE EXCEPTION 'a fetched document is a url or an api, and this one is %',
      coalesce(p_kind, 'nothing')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_title IS NULL OR btrim(p_title, v_blank) = '' THEN
    RAISE EXCEPTION 'a fetched document has a title' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_s3_key IS NULL OR btrim(p_s3_key, v_blank) = '' THEN
    RAISE EXCEPTION 'a fetched document has its bytes in the store, and no object key was given'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_uri IS NULL OR btrim(p_uri, v_blank) = '' THEN
    RAISE EXCEPTION 'a fetched document has the address it came from'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_sha256 IS NULL OR btrim(p_sha256, v_blank) = '' THEN
    RAISE EXCEPTION 'a fetched document has the hash of its bytes'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_retrieved_at IS NULL THEN
    RAISE EXCEPTION 'a fetched document has the day it was retrieved'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_retrieved_at NOT IN (v_today, v_today - 1) THEN
    RAISE EXCEPTION 'the day of a fetched document is the UTC day %, or the day before. It is not %',
      v_today, p_retrieved_at
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT d.id INTO v_known FROM public.documents d WHERE d.sha256 = p_sha256;
  IF FOUND THEN
    RAISE EXCEPTION 'the bytes with the hash % are already document %', p_sha256, v_known
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN public.put_document('doc_' || left(p_sha256, 12), p_kind, p_title, p_s3_key, p_uri,
                             p_archive_uri, p_sha256, p_mime, v_today, p_provider_id, NULL,
                             p_doc_type);
END $$;

-- THE PROVIDER OF A KNOWN OFFICIAL FILE. The same bytes are stored once, so a tool that reads an
-- official file again reaches the row of the first read. A row that a tool stored before the tools
-- gave a provider has none, and so it stays internal. This door gives the provider to such a row,
-- and it never changes a provider that a row holds. Only a fetched row takes it, because only a
-- tool that reads the address of the publisher names the provider. It answers what it found:
--   filled       the row had no provider, and it holds this one now;
--   same         the row holds this provider already;
--   other        the row holds another provider, and keeps it;
--   not_fetched  the row is not a fetched document, so it keeps no provider.
-- The row lock makes two reads of the same bytes fill the provider once.
CREATE OR REPLACE FUNCTION fill_document_provider(p_document text, p_provider text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_kind     text;
  v_provider text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.document_provider p WHERE p.id = p_provider) THEN
    RAISE EXCEPTION 'provider % does not exist', coalesce(p_provider, 'nothing')
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  SELECT d.kind, d.provider_id INTO v_kind, v_provider
    FROM public.documents d WHERE d.id = p_document::doc_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF v_kind NOT IN ('url', 'api') THEN
    RETURN 'not_fetched';
  END IF;
  IF v_provider IS NULL THEN
    UPDATE public.documents SET provider_id = p_provider WHERE id = p_document::doc_id;
    RETURN 'filled';
  END IF;
  RETURN CASE WHEN v_provider = p_provider THEN 'same' ELSE 'other' END;
END $$;

-- HOW A FETCHED DOCUMENT WAS READ. A tool that reads a page names the certificate fingerprint that
-- the server showed (only for a host with a certificate that the tool accepts for that host alone)
-- and whether the stored bytes are the render of a browser. The same bytes are stored once, so a
-- read of known bytes reaches the row of the first read. The door never changes a fingerprint that
-- a row holds, and it never turns `rendered` off. Only a fetched row takes it. It answers what it
-- found:
--   filled       the row holds the new facts now;
--   same         the row held these facts already;
--   other        the row holds another fingerprint, and keeps it;
--   not_fetched  the row is no fetched document, so it takes nothing.
-- The row lock makes two reads of the same bytes write once.
CREATE OR REPLACE FUNCTION fill_document_trace(
  p_document    text,
  p_fingerprint text,
  p_rendered    boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_kind        text;
  v_fingerprint text;
  v_rendered    boolean;
BEGIN
  IF p_fingerprint IS NOT NULL AND p_fingerprint !~ '^[0-9A-F]{2}(:[0-9A-F]{2}){31}$' THEN
    RAISE EXCEPTION 'a certificate fingerprint is 32 pairs of upper-case hex digits with colons'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT d.kind, d.tls_fingerprint, d.rendered INTO v_kind, v_fingerprint, v_rendered
    FROM public.documents d WHERE d.id = p_document::doc_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF v_kind NOT IN ('url', 'api') THEN
    RETURN 'not_fetched';
  END IF;
  IF v_fingerprint IS NOT NULL AND p_fingerprint IS NOT NULL AND v_fingerprint <> p_fingerprint THEN
    RETURN 'other';
  END IF;
  IF (v_fingerprint IS NOT NULL OR p_fingerprint IS NULL) AND (v_rendered OR NOT p_rendered) THEN
    RETURN 'same';
  END IF;
  UPDATE public.documents
     SET tls_fingerprint = coalesce(v_fingerprint, p_fingerprint),
         rendered = v_rendered OR p_rendered
   WHERE id = p_document::doc_id;
  RETURN 'filled';
END $$;

-- THE ARCHIVE THAT HELD A FILE. A store tool unpacks a zip archive into one document for each
-- file, and this door links the file to the archive and to its path in it (#595). The same bytes
-- are stored once, so a file that is already a document takes the link here too. A row keeps its
-- first link, and the door never changes it. The archive is a fetched zip archive, and its text
-- (the list that the store tool writes) names the path and the hash of the file, so a caller
-- cannot link a document to an archive that does not hold it. It answers what it found:
--   filled       the row had no archive, and it holds this one now;
--   same         the row holds this archive and this path already;
--   other        the row holds another link, and keeps it;
--   not_fetched  the row is no fetched document (an upload of the operator), so it takes no link.
-- The row lock makes two stores of the same file fill the link once.
CREATE OR REPLACE FUNCTION fill_document_archive(p_document text, p_archive text, p_path text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_kind    text;
  v_archive text;
  v_path    text;
  v_sha256  text;
BEGIN
  IF p_path IS NULL OR btrim(p_path, E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a file of an archive has its path in the archive'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_document = p_archive THEN
    RAISE EXCEPTION 'document % cannot hold itself', p_document
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.documents d
                  WHERE d.id = p_archive::doc_id AND d.kind IN ('url', 'api')
                    AND lower(split_part(d.mime, ';', 1)) = 'application/zip') THEN
    RAISE EXCEPTION 'document % is no fetched zip archive', coalesce(p_archive, 'nothing')
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  SELECT d.kind, d.archive_id, d.archive_path, d.sha256 INTO v_kind, v_archive, v_path, v_sha256
    FROM public.documents d WHERE d.id = p_document::doc_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF NOT EXISTS (SELECT 1
                   FROM public.document_text t,
                        regexp_split_to_table(t.text, E'\n') AS l(line)
                  WHERE t.document_id = p_archive::doc_id
                    AND split_part(l.line, E'\t', 1) = p_path
                    AND split_part(l.line, E'\t', 3) = 'sha256 ' || v_sha256) THEN
    RAISE EXCEPTION 'the text of archive % names no file % with the hash of document %',
      p_archive, p_path, p_document
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_kind NOT IN ('url', 'api') THEN
    RETURN 'not_fetched';
  END IF;
  IF v_archive IS NULL THEN
    UPDATE public.documents SET archive_id = p_archive, archive_path = p_path
     WHERE id = p_document::doc_id;
    RETURN 'filled';
  END IF;
  RETURN CASE WHEN v_archive = p_archive AND v_path = p_path THEN 'same' ELSE 'other' END;
END $$;

-- THE END OF A JOB THAT RAN TO ITS END. Only a running row ends, so a row that nobody claimed
-- cannot be marked done by hand.
--
-- A JOB THAT READS IN PARTS GIVES ITS COUNT OF PARTS, the count that the propose door refused,
-- and the first refusal. The job keeps the count and the reason, so no lost claim is silent. A job
-- whose every part was refused proposed nothing, so it fails with the same words as its reason.
--
-- A JOB THAT ENDS WELL AT A STOP GIVES THE REASON OF THE STOP. A deepening search ends at its token
-- budget, and that is a good end. The row keeps the reason, so the operator sees that the budget
-- stopped the search and that the model did not end it. A job that ends with no stop has no reason.
-- The door returns the status that it wrote. The earlier signatures are dropped first.
DROP FUNCTION IF EXISTS complete_job(uuid);
DROP FUNCTION IF EXISTS complete_job(uuid, int, int, text);
CREATE OR REPLACE FUNCTION complete_job(p_id uuid, p_parts int DEFAULT 0, p_refused int DEFAULT 0,
                                        p_refusal text DEFAULT NULL, p_stop text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_status text;
BEGIN
  IF p_refused < 0 OR p_refused > p_parts THEN
    RAISE EXCEPTION 'a job refuses from none to all of its % parts, and not %', p_parts, p_refused
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_status := CASE WHEN p_refused > 0 AND p_refused = p_parts THEN 'failed' ELSE 'done' END;
  UPDATE public.jobs
     SET status = v_status,
         refused_parts = p_refused,
         refusal = p_refusal,
         failure_reason = CASE WHEN v_status = 'failed'
                               THEN public.refused_parts_said(p_refused, p_refusal)
                               ELSE p_stop END,
         finished_at = now(), updated_at = now()
   WHERE id = p_id AND status = 'running';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % is not running, and only a running job completes', p_id;
  END IF;
  -- As in fail_job: a rule that raises must not undo the end of the job, because the runner then
  -- fails a job whose proposals are written. The rules read the units again at the next decision.
  BEGIN
    PERFORM public.run_rules(public.units_of_job(p_id));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'the rules of the completed job % raised: %', p_id, SQLERRM;
  END;
  RETURN v_status;
END $$;


-- THE LAYOUT DOOR. A position is derived and no role writes the table it lands in, so the whole
-- set arrives here, as an array of {"id","x","y"}, and this function writes it as gabriel_owner.
--
-- ONE RUN REPLACES THE RUN BEFORE IT. A position has a meaning only beside the positions of the
-- same run: two runs mixed in one table give a picture that is correct in no frame. So the set
-- is emptied and refilled in one transaction, and an entity the run left out loses its position.
--
-- AN UNKNOWN IDENTIFIER STOPS THE WHOLE RUN, by the foreign key. A run reads the entities and
-- places them, so an identifier that no entity carries says the run and the record disagree.
CREATE OR REPLACE FUNCTION set_entity_layout(p_layout jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- Departure: a missing set is a caller fault and never a run. '[]' is the run that places none.
  IF p_layout IS NULL OR jsonb_typeof(p_layout) <> 'array' THEN
    RAISE EXCEPTION 'a layout run sends an array of positions, and this one sent %',
      coalesce(jsonb_typeof(p_layout), 'nothing')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  DELETE FROM public.entity_layout;

  INSERT INTO public.entity_layout (entity_id, x, y)
  SELECT p.id, p.x, p.y
    FROM jsonb_to_recordset(p_layout) AS p(id uuid, x double precision, y double precision);
END $$;


-- ================================================================================= THE TIER ==
-- THE TIER OF A DOCUMENT IS READ FROM THE LICENCE OF ITS PROVIDER, AND IT IS NEVER STORED. One
-- edit of a provider row moves every document of that provider, and no document row changes.
--
-- AN ALLOW-LIST, SO THE RULE FAILS CLOSED. Only the licences named below give 'cc-by'. A document
-- with no provider, an id that names no document, any other licence, and a word that a later
-- migration adds to the closed list give 'internal'. A paid filing is internal until a legal
-- read of its terms. The function never returns NULL.
--
-- THE RESERVED ROW `inherited` IS ALWAYS INTERNAL. It says that nothing here supports the value,
-- so no provider can make it public.
--
-- SECURITY DEFINER, AND THE REASON WAS MEASURED. PostgreSQL checks EXECUTE on a function that a
-- view calls against the user of the view and not against its owner. A plain SQL function is
-- inlined into the view, and its body then needs USAGE on public, which the read role does not
-- hold. A SECURITY DEFINER function is never inlined, so the reader of an export needs EXECUTE
-- on this function and nothing more.
CREATE OR REPLACE FUNCTION document_tier(p_document text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN EXISTS (
           SELECT 1
             FROM public.documents d
             JOIN public.document_provider p ON p.id = d.provider_id
            WHERE d.id = p_document
              AND d.id <> 'inherited'
              AND p.licence IN (SELECT l.licence FROM public.open_licence l))
         THEN 'cc-by' ELSE 'internal' END
$$;


-- THE LEVEL AND THE CLASS OF A DOCUMENT, for a tool (migration 0097). SECURITY DEFINER, because a
-- tool role holds no grant on the view. An id that names no document is below level A.
CREATE OR REPLACE FUNCTION document_level(p_document text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((SELECT m.level FROM public.document_mark m WHERE m.id = p_document),
                  'not_verified')
$$;

CREATE OR REPLACE FUNCTION document_restricted(p_document text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((SELECT m.restricted FROM public.document_mark m WHERE m.id = p_document), true)
$$;

-- AN ADDRESS RULE SETS THE MARK ON THE ROW. public_document stands in each read of the public role,
-- so it reads a column and no pattern. A pattern on each row of that view took each read past its
-- limit, as measured on the test stack on 6 November 2026.
CREATE OR REPLACE FUNCTION document_restricted_by_rule()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.document_level_rule r
              WHERE r.restricted AND NEW.uri ~* r.pattern) THEN
    NEW.restricted := true;
  END IF;
  RETURN NEW;
END $$;

-- THE MARK GOES ONE WAY: no function removes it.
CREATE OR REPLACE FUNCTION fill_document_restricted(p_document text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  UPDATE public.documents SET restricted = true WHERE id = p_document::doc_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN 'filled';
END $$;


-- ============================================================================== THE TRAVERSAL =
-- T4 and docs/spec.md: complex read logic lives in a SQL function and never in the client.
-- The join requires an entity at BOTH ends. Without that, the walk returns the identifier of an
-- M4 relation in a column named entity_id, and the surface draws a phantom node.
--
-- The walk reads api.relation and NOT public.relations. This function has invoker rights, and
-- gabriel_read holds nothing on public, not even USAGE. Reading the base table raised
-- `permission denied for schema public` for the only role that is granted EXECUTE. The view
-- runs with the rights of gabriel_owner, so it answers where the base table cannot, and this
-- function needs no SECURITY DEFINER to do it.
CREATE OR REPLACE FUNCTION api.neighbourhood(root uuid, depth int DEFAULT 2)
RETURNS TABLE (entity_id uuid, hop int)
LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH RECURSIVE walk(entity_id, hop) AS (
    SELECT root, 0
    UNION
    SELECT CASE WHEN r.src_id = w.entity_id THEN r.dst_id ELSE r.src_id END, w.hop + 1
      FROM walk w
      JOIN api.relation r
        ON r.src_kind = 'entity' AND r.dst_kind = 'entity'
       AND (r.src_id = w.entity_id OR r.dst_id = w.entity_id)
     -- A cap on the depth: the walk keeps no visited set, so its cost grows with the depth.
     -- The agent tool asks for 3 at most.
     WHERE w.hop < least(depth, 6)
  )
  SELECT entity_id, min(hop) FROM walk GROUP BY entity_id;
$$;

-- ===================================================================== THE LETTER OF AN AUTHOR ==
-- A letter, a name and a check are written once. The owner and the superuser ignore a grant, so a
-- trigger holds it. The sites of an author are written once too, but later than the row: an author
-- of the record before the sites existed has none, and the operator gives them once. So an update
-- that gives sites to an author with none, and changes nothing else, passes.
CREATE OR REPLACE FUNCTION author_append_only_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- The row is read as JSON, because the trigger serves tables that have no sites.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'author'
     AND to_jsonb(OLD) -> 'sites' = '[]'::jsonb
     AND jsonb_array_length(to_jsonb(NEW) -> 'sites') > 0
     AND to_jsonb(NEW) - 'sites' = to_jsonb(OLD) - 'sites' THEN
    RETURN NEW;
  END IF;
  -- The mark "own record only" narrows what a lone source counts for, so it is set
  -- once and never taken back.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'author'
     AND to_jsonb(OLD) -> 'own_record_only' = 'false'::jsonb
     AND to_jsonb(NEW) -> 'own_record_only' = 'true'::jsonb
     AND to_jsonb(NEW) - 'own_record_only' = to_jsonb(OLD) - 'own_record_only' THEN
    RETURN NEW;
  END IF;
  -- The newest check of a research act that waits replaces its old check (store_act_check). The
  -- check of a decided act is frozen.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'act_check'
     AND to_jsonb(NEW) -> 'proposal_id' = to_jsonb(OLD) -> 'proposal_id'
     AND EXISTS (SELECT 1 FROM public.proposals p
                  WHERE p.id = (to_jsonb(OLD) ->> 'proposal_id')::uuid
                    AND p.status = 'pending' AND p.author_role = 'gabriel_research') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'a row of % is never %', TG_TABLE_NAME,
    CASE TG_OP WHEN 'DELETE' THEN 'deleted' ELSE 'updated' END;
END $$;

-- THE LOCK OF ONE NAME, until the end of the transaction. The key of the name table no longer
-- keeps one live row for each name, so each door that writes a row of a name takes this lock
-- before its check. Inside the doors only.
CREATE OR REPLACE FUNCTION lock_name(p_key text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('author_name:' || p_key, 0))
$$;

-- THE LIVE ROW OF A NAME. A name that the operator refused keeps its row, and it is no name of
-- that author for any reader. The doors keep one live row for each name. `waits` is true while a
-- name that joined an author A or B has no decision of the operator. Inside the doors only.
CREATE OR REPLACE FUNCTION name_row(p_key text)
RETURNS TABLE (author_id uuid, doubt boolean, waits boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT n.author_id, n.doubt, n.doubt AND d.name_key IS NULL
    FROM public.author_name n
    LEFT JOIN public.author_name_decision d
      ON (d.name_key, d.author_id) = (n.name_key, n.author_id)
   WHERE n.name_key = p_key AND d.confirmed IS DISTINCT FROM false
   LIMIT 1
$$;

-- THE AUTHOR OF A NAME, or NULL when no worker answer has resolved the name. A reference author is
-- no author until the operator approves the reference set. Inside the doors only, so no role holds
-- EXECUTE on it.
CREATE OR REPLACE FUNCTION author_of(p_name text) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT n.author_id
    FROM public.name_row(public.name_key(p_name)) n JOIN public.author a ON a.id = n.author_id
   WHERE (NOT a.reference_set
          OR EXISTS (SELECT 1 FROM public.reference_approval r WHERE r.author_id = a.id))
$$;

-- THE AUTHOR OF A NAME, FOR THE WRITES. Unlike author_of() it sees a reference author that the
-- operator did not approve yet, because the name key of a name is unique over all authors. It gives
-- the row of the author and whether that row is in the reference set. Inside the doors only.
CREATE OR REPLACE FUNCTION held_name(p_name text, OUT held boolean, OUT in_reference_set boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT true, a.reference_set
    FROM public.name_row(public.name_key(p_name)) n JOIN public.author a ON a.id = n.author_id
  UNION ALL SELECT false, false
  LIMIT 1
$$;

-- THE WRITE OF A NEW AUTHOR, for the two doors below. It refuses a blank field, a name that has an
-- author already, and a party with no controller. The letter and the reference names are the
-- business of the door.
DROP FUNCTION IF EXISTS new_author(text,text,text,text,text[],text,boolean,boolean);
CREATE OR REPLACE FUNCTION new_author(p_name text, p_letter text, p_model text, p_reason text,
                                      p_references text[], p_controller text, p_party boolean,
                                      p_reference_set boolean, p_sites text[])
RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_id uuid;
  v_blank constant text := E' \t\n\r\f\v';
  v_key text := public.name_key(coalesce(p_name, ''));
  v_held record;
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'a letter names its author' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- One live row for each name: two writers of one name wait for each other.
  PERFORM public.lock_name(v_key);
  SELECT * INTO v_held FROM public.held_name(v_key);
  IF v_held.held THEN
    -- The reference build leaves a name that a worker rated: the rated author stands.
    IF p_reference_set AND NOT v_held.in_reference_set THEN RETURN NULL; END IF;
    RAISE EXCEPTION 'the name "%" already has an author', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF btrim(coalesce(p_model, ''), v_blank) = '' THEN
    RAISE EXCEPTION 'a letter names the model that gave it'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF btrim(coalesce(p_reason, ''), v_blank) = '' THEN
    RAISE EXCEPTION 'a letter gives its reason' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_references IS NULL OR array_position(p_references, NULL) IS NOT NULL
     OR EXISTS (SELECT 1 FROM unnest(p_references) AS r(name) WHERE btrim(r.name, v_blank) = '')
  THEN
    RAISE EXCEPTION 'a reference author is a name' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT p_reference_set AND cardinality(p_references) = 0 THEN
    RAISE EXCEPTION 'a letter names at least one reference author that the model compared with'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF coalesce(p_party, false) AND btrim(coalesce(p_controller, ''), v_blank) = '' THEN
    RAISE EXCEPTION 'a party to the conflict names its controller'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.author
    (name_key, letter, model, reason, reference_authors, controller, party, reference_set, sites)
  VALUES (v_key, p_letter, btrim(p_model, v_blank), btrim(p_reason, v_blank), p_references,
          nullif(btrim(coalesce(p_controller, ''), v_blank), ''), coalesce(p_party, false),
          p_reference_set, coalesce(p_sites, '{}'))
  RETURNING id INTO v_id;
  INSERT INTO public.author_name (name_key, author_id) VALUES (v_key, v_id);
  PERFORM public.run_rules(public.units_of_author(v_id));
  RETURN v_id;
END $$;

-- THE DOOR OF THE WORKER FOR A NEW AUTHOR. The model gives a letter from C to F, the reason, the
-- reference authors that it compared with, and the controller when the author has one. The door
-- writes an input of the rules and never a decision.
CREATE OR REPLACE FUNCTION store_author_letter(p_name text, p_letter text, p_model text,
                                               p_reason text, p_references text[],
                                               p_controller text DEFAULT NULL,
                                               p_party boolean DEFAULT false)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF coalesce(p_letter, '') NOT IN ('C','D','E','F') THEN
    RAISE EXCEPTION 'the worker stores a letter from C to F. A and B come from the reference set'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Each reference author is an approved author of the reference set. A blank name is no author.
  IF EXISTS (
    SELECT 1 FROM unnest(p_references) AS r(name)
     WHERE r.name IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.name_row(public.name_key(r.name)) n
         JOIN public.author a ON a.id = n.author_id
         JOIN public.reference_approval x ON x.author_id = a.id
        WHERE a.reference_set))
  THEN
    RAISE EXCEPTION 'a reference author is an approved author of the reference set'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN public.new_author(p_name, p_letter, p_model, p_reason, p_references, p_controller,
                           p_party, false, '{}');
END $$;

-- THE DOOR OF THE OPERATOR FOR THE REFERENCE SET. The operator reads and approves the set once.
-- Only here an author gets A or B. The sites are the hosts where the author publishes its own
-- records: a source A counts alone only on one of them.
DROP FUNCTION IF EXISTS store_reference_author(text,text,text,text,text[],text,boolean);
CREATE OR REPLACE FUNCTION store_reference_author(p_name text, p_letter text, p_model text,
                                                  p_reason text, p_references text[],
                                                  p_controller text DEFAULT NULL,
                                                  p_party boolean DEFAULT false,
                                                  p_sites text[] DEFAULT '{}')
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF coalesce(p_letter, '') NOT IN ('A','B','C','D','E','F') THEN
    RAISE EXCEPTION 'a letter is one of A to F' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN public.new_author(p_name, p_letter, p_model, p_reason, p_references, p_controller,
                           p_party, true, p_sites);
END $$;

-- THE DOOR OF THE OPERATOR FOR THE SITES OF A REFERENCE AUTHOR THAT HAS NONE. An author of the
-- reference set that the record held before the sites existed has no site, so it cannot count
-- alone. The operator gives its sites once, from the reference set file. The door never changes
-- sites that an author holds. It answers what it found, so the caller can tell the operator:
--   filled      the author had no site, and it holds these ones now;
--   same        the author holds these sites already;
--   other       the author holds other sites, and keeps them;
--   not_in_set  the name is no author of the reference set.
-- A new site can make a lone source A count, so the units of the author go through the rules.
CREATE OR REPLACE FUNCTION store_reference_sites(p_name text, p_sites text[])
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_key text := public.name_key(coalesce(p_name, ''));
  v_id uuid;
  v_sites text[];
BEGIN
  IF coalesce(cardinality(p_sites), 0) = 0 THEN
    RAISE EXCEPTION 'the author "%" gets at least one site', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.lock_name(v_key);
  SELECT a.id, a.sites INTO v_id, v_sites
    FROM public.name_row(v_key) n JOIN public.author a ON a.id = n.author_id
   WHERE a.reference_set;
  IF v_id IS NULL THEN
    RETURN 'not_in_set';
  END IF;
  IF v_sites @> p_sites AND v_sites <@ p_sites THEN
    RETURN 'same';
  END IF;
  IF cardinality(v_sites) > 0 THEN
    RETURN 'other';
  END IF;
  UPDATE public.author SET sites = p_sites WHERE id = v_id;
  PERFORM public.run_rules(public.units_of_author(v_id));
  RETURN 'filled';
END $$;

-- THE DOOR OF THE OPERATOR THAT MARKS A REFERENCE AUTHOR "OWN RECORD ONLY". A lone
-- source of such an author counts alone only for its own record (own_record_act). The mark only
-- narrows what counts alone, so it is set once and never taken back. It answers what it found:
--   set         the author holds the mark now;
--   same        the author held the mark already;
--   not_in_set  the name is no author of the reference set.
-- The mark can stop a lone source, so the units of the author go through the rules.
CREATE OR REPLACE FUNCTION store_reference_scope(p_name text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_key text := public.name_key(coalesce(p_name, ''));
  v_id uuid;
  v_held boolean;
BEGIN
  PERFORM public.lock_name(v_key);
  SELECT a.id, a.own_record_only INTO v_id, v_held
    FROM public.name_row(v_key) n JOIN public.author a ON a.id = n.author_id
   WHERE a.reference_set;
  IF v_id IS NULL THEN
    RETURN 'not_in_set';
  END IF;
  IF v_held THEN
    RETURN 'same';
  END IF;
  UPDATE public.author SET own_record_only = true WHERE id = v_id;
  PERFORM public.run_rules(public.units_of_author(v_id));
  RETURN 'set';
END $$;

-- WHY A NAME CAN JOIN NO AUTHOR, or NULL when it can. A name that holds two authors ("OFAC;
-- Reuters", "Reuters, Tass") is no name of one author. A generic name (a country, or a role with
-- no body, such as "the secretary of state") names no author that a reader can find. Such a name
-- goes to the rater as a new author. A comma is not always two authors: the official name of one
-- body can hold one ("Foreign, Commonwealth & Development Office"), and so can a parent body after
-- the name ("OFSI, HM Treasury"). So a join that is a doubt (`p_doubt`, into an author A or B)
-- passes a comma, and the operator decides it. A semicolon always holds two authors. Inside the
-- doors only.
DROP FUNCTION IF EXISTS name_joins_no_author(text);
CREATE OR REPLACE FUNCTION name_joins_no_author(p_key text, p_doubt boolean DEFAULT false)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE
    WHEN p_key ~ '[^[:space:];,][[:space:]]*;[[:space:]]*[^[:space:];,]'
      OR (NOT coalesce(p_doubt, false)
          AND p_key ~ '[^[:space:];,][[:space:]]*,[[:space:]]*[^[:space:];,]'
          -- A legal form after a comma is a part of the name of one company.
          AND regexp_replace(p_key, ',[[:space:]]*(inc|ltd|llc|plc|pjsc|pao|jsc|oao|ooo|zao|co|'
                                    'corp|ag|gmbh|sa|s\.a|nv|bv|limited)\.?(?=$|[[:space:],])',
                             '', 'g') ~ '[^[:space:];,][[:space:]]*,[[:space:]]*[^[:space:];,]')
      THEN format('the name "%s" holds two authors and joins no author', p_key)
    WHEN regexp_replace(replace(p_key, '.', ''), '^the ', '') = ANY (ARRAY[
           'uk', 'us', 'usa', 'eu', 'un', 'russia', 'russian federation', 'ukraine', 'china',
           'india', 'iran', 'united kingdom', 'united states', 'european union', 'government',
           'secretary of state', 'minister', 'ministry', 'authorities', 'officials', 'official',
           'court', 'company', 'president', 'police', 'state', 'department', 'prosecutor',
           'spokesperson', 'spokesman', 'source', 'sources', 'media', 'press', 'report',
           'reports', 'author', 'unknown'])
      THEN format('the name "%s" is generic and joins no author', p_key)
  END
$$;

-- THE DOOR OF THE WORKER FOR A NAME OF A KNOWN AUTHOR. A model words one author in more than one
-- way. A join into an author A or B is a doubt, because it raises the letter of every act of the
-- name. A name of two authors and a generic name join no author.
CREATE OR REPLACE FUNCTION join_author_name(p_name text, p_known_name text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_key text := public.name_key(coalesce(p_name, ''));
  v_author uuid := public.author_of(p_known_name);
  v_doubt boolean := coalesce(
    (SELECT a.letter IN ('A','B') FROM public.author a WHERE a.id = v_author), false);
  v_no_join text := public.name_joins_no_author(v_key, v_doubt);
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'a join names the new name' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- One live row for each name: two writers of one name wait for each other.
  PERFORM public.lock_name(v_key);
  IF v_author IS NULL THEN
    RAISE EXCEPTION 'the name "%" is the name of no known author',
      public.name_key(coalesce(p_known_name, '')) USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF (public.held_name(v_key)).held THEN
    RAISE EXCEPTION 'the name "%" already has an author', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_no_join IS NOT NULL THEN
    RAISE EXCEPTION '%', v_no_join USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.author_name_decision d
              WHERE d.name_key = v_key AND d.author_id = v_author AND NOT d.confirmed) THEN
    RAISE EXCEPTION 'the operator refused the name "%" for this author, so it joins no author',
      v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.author_name (name_key, author_id, doubt) VALUES (v_key, v_author, v_doubt);
  PERFORM public.run_rules(public.units_of_author(v_author));
END $$;

-- THE LETTER OF AN AUTHOR. No role holds this step: the rules call it. A name that no worker answer has resolved reads as
-- F. A name that joined an author A or B reads as F until the operator confirms it. A party to
-- the conflict reads as C at most on every fact, because the graph holds no side yet
-- (decisions.md S1). The digit of a fact never calls this function.
CREATE OR REPLACE FUNCTION letter_of(p_name text) RETURNS char(1)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE WHEN n.waits THEN 'F'
                 WHEN a.party AND a.letter IN ('A','B') THEN 'C' ELSE a.letter END
       FROM public.name_row(public.name_key(p_name)) n JOIN public.author a ON a.id = n.author_id
      WHERE (NOT a.reference_set
             OR EXISTS (SELECT 1 FROM public.reference_approval r WHERE r.author_id = a.id))),
    'F')::char(1)
$$;

-- THE APPROVAL OF THE REFERENCE SET, by the operator. It approves each reference author that has
-- no approval yet, and it gives their number. A set with nothing to approve is no fault: it gives 0.
CREATE OR REPLACE FUNCTION approve_reference_set() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_new uuid[];
BEGIN
  WITH approved AS (
    INSERT INTO public.reference_approval (author_id)
    SELECT a.id FROM public.author a
     WHERE a.reference_set
       AND NOT EXISTS (SELECT 1 FROM public.reference_approval r WHERE r.author_id = a.id)
    RETURNING author_id
  )
  SELECT coalesce(array_agg(author_id), '{}') INTO v_new FROM approved;
  -- An approval gives a letter to an author, so the units of these authors go through the rules.
  PERFORM public.run_rules(ARRAY(SELECT DISTINCT u FROM unnest(v_new) AS n(a),
                                 LATERAL unnest(public.units_of_author(n.a)) AS x(u)));
  RETURN cardinality(v_new);
END $$;

-- THE APPROVAL OF A REFERENCE DATASET, by the operator (decisions.md S3). One act approves one
-- edition of one named dataset. The edition is a stored document. The approval is written once:
-- a second call for the same edition with the same name changes nothing and answers false, and a
-- call with another name is refused. The rows of the edition that wait go through the rules at
-- once. The worker cannot approve, so no loaded file makes itself a reference.
CREATE OR REPLACE FUNCTION approve_reference_dataset(p_document text, p_dataset text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_held text;
BEGIN
  IF btrim(coalesce(p_dataset, ''), E' \t\n\r\f\v') = '' THEN
    RAISE EXCEPTION 'a reference dataset has a name' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.id = p_document::doc_id) THEN
    RAISE EXCEPTION 'document % does not exist', p_document
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  SELECT r.dataset INTO v_held FROM public.reference_dataset r WHERE r.document_id = p_document;
  IF FOUND THEN
    IF v_held <> btrim(p_dataset, E' \t\n\r\f\v') THEN
      RAISE EXCEPTION 'document % is approved as the reference dataset %, and an approval is '
                      'written once', p_document, v_held
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    RETURN false;
  END IF;
  INSERT INTO public.reference_dataset (document_id, dataset)
  VALUES (p_document, btrim(p_dataset, E' \t\n\r\f\v'));
  PERFORM public.run_rules(ARRAY(
    SELECT DISTINCT q.unit_id FROM public.proposals q
     WHERE q.status = 'pending' AND q.src = ARRAY[p_document]::doc_id[]));
  RETURN true;
END $$;

-- THE REFERENCE SET, for the operator to read before the approval. Each author comes with its
-- letter, its reason, its sites, the mark "own record only" and the state of its approval.
DROP FUNCTION IF EXISTS reference_set();
CREATE OR REPLACE FUNCTION reference_set()
RETURNS TABLE (name_key text, letter char(1), reason text, controller text, party boolean,
               sites text[], own_record_only boolean, approved boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT a.name_key, a.letter, a.reason, a.controller, a.party, a.sites, a.own_record_only,
         EXISTS (SELECT 1 FROM public.reference_approval r WHERE r.author_id = a.id)
    FROM public.author a
   WHERE a.reference_set
   ORDER BY a.letter, a.name_key
$$;

-- WHAT THE WORKER READS TO RATE ONE NAME. When the name has an author, the answer says so and holds
-- nothing else, because the job has nothing to do. Else it holds the known authors, with the
-- reference set once the operator approved it. The worker reads no other letter than these.
CREATE OR REPLACE FUNCTION rating_context(p_name text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN public.author_of(p_name) IS NOT NULL
              THEN jsonb_build_object('resolved', true)
              ELSE jsonb_build_object('resolved', false, 'authors', coalesce((
                SELECT jsonb_agg(jsonb_build_object(
                         'name', a.name_key, 'letter', a.letter, 'reason', a.reason,
                         'controller', a.controller, 'party', a.party,
                         'reference', a.reference_set,
                         'names', (SELECT coalesce(jsonb_agg(n.name_key ORDER BY n.name_key),
                                                   '[]'::jsonb)
                                     FROM public.author_name n
                                    WHERE n.author_id = a.id AND n.name_key <> a.name_key
                                      AND NOT EXISTS (
                                        SELECT 1 FROM public.author_name_decision d
                                         WHERE (d.name_key, d.author_id)
                                               = (n.name_key, n.author_id)
                                           AND NOT d.confirmed)))
                       ORDER BY a.reference_set DESC, a.letter, a.name_key)
                  FROM public.author a
                 -- An author whose own name the operator moved to another author is no
                 -- author that a new name can join.
                 WHERE (SELECT n.author_id FROM public.name_row(a.name_key) n) = a.id
                   AND (NOT a.reference_set
                        OR EXISTS (SELECT 1 FROM public.reference_approval r
                                    WHERE r.author_id = a.id))), '[]'::jsonb))
         END
$$;

-- THE JOB THAT RATES A NEW NAME. Each act that names an originator with no author queues one job
-- for that name, and the unique index of the jobs keeps it to one. No click of the operator.
CREATE OR REPLACE FUNCTION enqueue_author_rating() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_key text := public.name_key(coalesce(NEW.originator, ''));
BEGIN
  IF v_key <> '' AND public.author_of(v_key) IS NULL THEN
    INSERT INTO public.jobs (kind, author) VALUES ('rate_author', v_key)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

-- THE UNITS OF A NAME: each unit that waits and states a fact that an act of the name gives.
-- Inside the doors only.
CREATE OR REPLACE FUNCTION units_of_name(p_key text) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT q.unit_id), '{}')
    FROM public.proposals q
   WHERE q.status = 'pending'
     AND q.claim_key IN (SELECT a.claim_key FROM public.proposals a
                          WHERE a.originator IS NOT NULL
                            AND public.name_key(a.originator) = p_key)
$$;

-- THE NAMES THAT WAIT FOR THE OPERATOR, with the author that each one joined, the letter of that
-- author and the number of units that the name holds in doubt. The largest come first.
CREATE OR REPLACE FUNCTION author_names_waiting()
RETURNS TABLE (name_key text, author text, letter char(1), units int)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT n.name_key, a.name_key, a.letter, cardinality(public.units_of_name(n.name_key))
    FROM public.author_name n
    JOIN public.author a ON a.id = n.author_id
   WHERE n.doubt
     AND NOT EXISTS (SELECT 1 FROM public.author_name_decision d
                      WHERE (d.name_key, d.author_id) = (n.name_key, n.author_id))
   ORDER BY 4 DESC, 1
$$;

-- THE DECISION OF THE OPERATOR ON A NAME THAT WAITS. The row is written once. A confirmation gives
-- the name the letter of its author. A refusal makes the name F, and the rating job of the name
-- goes back to the queue, so the rater rates it again. In both cases the rules
-- run again on the units of the name. It gives the number of these units. The door refuses while
-- the rating job of the name runs.
CREATE OR REPLACE FUNCTION decide_author_name(p_name text, p_confirm boolean) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_key text := public.name_key(coalesce(p_name, ''));
  v_row record;
  v_units uuid[];
BEGIN
  IF p_confirm IS NULL THEN
    RAISE EXCEPTION 'a decision on a name confirms it or refuses it'
      USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'author_name_waits';
  END IF;
  PERFORM public.lock_name(v_key);
  SELECT * INTO v_row FROM public.name_row(v_key);
  IF NOT coalesce(v_row.waits, false) THEN
    RAISE EXCEPTION 'the name "%" waits for no decision', v_key
      USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'author_name_waits';
  END IF;
  -- A rating job that runs now would end on the old answer and hide the refusal.
  IF EXISTS (SELECT 1 FROM public.jobs j
              WHERE j.kind = 'rate_author' AND j.author = v_key AND j.status = 'running') THEN
    RAISE EXCEPTION 'the rating of the name "%" runs now: decide it when the job has ended', v_key
      USING ERRCODE = 'invalid_parameter_value', CONSTRAINT = 'author_name_waits';
  END IF;
  -- The units come first: after a refusal the name has no author.
  v_units := public.units_of_name(v_key);
  INSERT INTO public.author_name_decision (name_key, author_id, confirmed)
  VALUES (v_key, v_row.author_id, p_confirm);
  IF NOT p_confirm THEN
    UPDATE public.jobs j
       SET status = 'queued', failure_reason = NULL, refused_parts = 0, refusal = NULL,
           claimed_by = NULL, claimed_at = NULL, finished_at = NULL, updated_at = now()
     WHERE j.kind = 'rate_author' AND j.author = v_key
       AND (j.status = 'done' OR (j.status = 'failed' AND j.refusal IS NOT NULL));
    INSERT INTO public.jobs (kind, author) VALUES ('rate_author', v_key) ON CONFLICT DO NOTHING;
  END IF;
  PERFORM public.run_rules(v_units);
  RETURN cardinality(v_units);
END $$;

-- THE MOVE OF A NAME BY THE OPERATOR, from an author that the worker rated (C to F) to another
-- author: an approved author of the reference set, or another author that the worker rated. The
-- worker can make a wrong author, for example when it reads a comma as two authors, or join a
-- name to a wrong author, and no other door takes a name from it. Each row stays: the door writes
-- the name again for the new author, a refusal that retires the old row and a confirmation of the
-- new row. Both decisions record the operator. The door refuses a move into an author of the
-- reference set that the operator did not approve, because only the operator gives a letter A or
-- B, and a move into an author whose own name moved to another author. It refuses a name of a
-- reference author, because the operator approved that name with the set or decided it, and a
-- name that an earlier move gave to its author, because a decision is written once. It refuses
-- while the rating job of the name runs. The rules run again on the units of the name,
-- and the door gives their number.
CREATE OR REPLACE FUNCTION move_author_name(p_name text, p_author text) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_key text := public.name_key(coalesce(p_name, ''));
  v_target_key text := public.name_key(coalesce(p_author, ''));
  v_from record;
  v_to record;
  v_units uuid[];
BEGIN
  IF v_key = '' OR v_target_key = '' THEN
    RAISE EXCEPTION 'a move names the name and the author that gets it'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.lock_name(v_key);
  SELECT a.id, a.name_key, a.reference_set INTO v_from
    FROM public.name_row(v_key) n JOIN public.author a ON a.id = n.author_id;
  IF v_from.id IS NULL THEN
    RAISE EXCEPTION 'the name "%" has no author: the rater rates it first', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_from.reference_set THEN
    RAISE EXCEPTION 'the name "%" is a name of the reference author "%", and no move takes it',
      v_key, v_from.name_key USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A name that a move gave to an author holds the decision of the operator already.
  IF EXISTS (SELECT 1 FROM public.author_name_decision d
              WHERE d.name_key = v_key AND d.author_id = v_from.id) THEN
    RAISE EXCEPTION 'the operator decided the name "%" for the author "%" already, and a decision '
                    'is written once', v_key, v_from.name_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- The author of the target name, when it is an author that a new name can join: an approved
  -- reference author, or an author that the worker rated and whose own name is still its name.
  SELECT a.id, a.name_key, a.letter IN ('A','B') AS high INTO v_to
    FROM public.name_row(v_target_key) n JOIN public.author a ON a.id = n.author_id
   WHERE NOT n.waits
     AND (SELECT o.author_id FROM public.name_row(a.name_key) o) = a.id
     AND (NOT a.reference_set
          OR EXISTS (SELECT 1 FROM public.reference_approval r WHERE r.author_id = a.id));
  IF v_to.id IS NULL THEN
    RAISE EXCEPTION 'the name "%" is the name of no author that a name can move into: an '
                    'approved author of the reference set, or an author that the worker rated',
                    v_target_key USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_to.id = v_from.id THEN
    RAISE EXCEPTION 'the name "%" is a name of the author "%" already', v_key, v_to.name_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.author_name n
              WHERE n.name_key = v_key AND n.author_id = v_to.id) THEN
    RAISE EXCEPTION 'the operator refused the name "%" for the author "%" before, and a decision '
                    'is written once', v_key, v_to.name_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A rating job that runs now would end on the old answer.
  IF EXISTS (SELECT 1 FROM public.jobs j
              WHERE j.kind = 'rate_author' AND j.author = v_key AND j.status = 'running') THEN
    RAISE EXCEPTION 'the rating of the name "%" runs now: move it when the job has ended', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_units := public.units_of_name(v_key);
  INSERT INTO public.author_name_decision (name_key, author_id, confirmed)
  VALUES (v_key, v_from.id, false);
  -- A row into an author A or B is a doubt that the operator decides at once, as a join into such
  -- an author. A reference author of a lower letter, and an author that the worker rated, get a
  -- row with no doubt. The confirmation records the operator in each case.
  INSERT INTO public.author_name (name_key, author_id, doubt) VALUES (v_key, v_to.id, v_to.high);
  INSERT INTO public.author_name_decision (name_key, author_id, confirmed)
  VALUES (v_key, v_to.id, true);
  PERFORM public.run_rules(v_units);
  RETURN cardinality(v_units);
END $$;

-- THE RETURN OF A NAME TO THE RATER, BY THE OPERATOR. The operator takes a name away from a wrong
-- author that the worker rated, and the rater rates the name again. Each row stays: the door
-- writes a refusal that retires the row of the name, and that refusal records the operator. The
-- rating job of the name goes back to the queue, and the name reads as F until the rater answers.
-- The rater cannot join the name to that author again, because the refusal stands. The door
-- refuses the own name of an author, because the record holds one author for each own name, so
-- the rater could not write it as a new author: the operator moves such a name. It refuses a name of a reference author, and it refuses while the
-- rating job of the name runs. The rules run again on the units of the name, and the door gives
-- their number.
CREATE OR REPLACE FUNCTION rerate_author_name(p_name text) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_key text := public.name_key(coalesce(p_name, ''));
  v_from record;
  v_units uuid[];
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'a return to the rater names the name'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.lock_name(v_key);
  SELECT a.id, a.name_key, a.reference_set INTO v_from
    FROM public.name_row(v_key) n JOIN public.author a ON a.id = n.author_id;
  IF v_from.id IS NULL THEN
    RAISE EXCEPTION 'the name "%" has no author: the rater rates it first', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_from.reference_set THEN
    RAISE EXCEPTION 'the name "%" is a name of the reference author "%", and the rater does not '
                    'rate it again', v_key, v_from.name_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A name that a move gave to an author holds the decision of the operator already.
  IF EXISTS (SELECT 1 FROM public.author_name_decision d
              WHERE d.name_key = v_key AND d.author_id = v_from.id) THEN
    RAISE EXCEPTION 'the operator decided the name "%" for the author "%" already, and a decision '
                    'is written once', v_key, v_from.name_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- An author keeps its own name, also after a move, so the rater could not write it again.
  IF EXISTS (SELECT 1 FROM public.author a WHERE a.name_key = v_key) THEN
    RAISE EXCEPTION 'the name "%" is the own name of an author: move it to another author', v_key
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A rating job that runs now would end on the old answer and hide the refusal.
  IF EXISTS (SELECT 1 FROM public.jobs j
              WHERE j.kind = 'rate_author' AND j.author = v_key AND j.status = 'running') THEN
    RAISE EXCEPTION 'the rating of the name "%" runs now: return it when the job has ended',
      v_key USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- The units come first: after the refusal the name has no author.
  v_units := public.units_of_name(v_key);
  INSERT INTO public.author_name_decision (name_key, author_id, confirmed)
  VALUES (v_key, v_from.id, false);
  UPDATE public.jobs j
     SET status = 'queued', failure_reason = NULL, refused_parts = 0, refusal = NULL,
         claimed_by = NULL, claimed_at = NULL, finished_at = NULL, updated_at = now()
   WHERE j.kind = 'rate_author' AND j.author = v_key
     AND (j.status = 'done' OR (j.status = 'failed' AND j.refusal IS NOT NULL));
  INSERT INTO public.jobs (kind, author) VALUES ('rate_author', v_key) ON CONFLICT DO NOTHING;
  PERFORM public.run_rules(v_units);
  RETURN cardinality(v_units);
END $$;

-- THE STATE OF A UNIT, for the dry-run: "decided" when no act of it waits, else the rule that
-- matches it. A unit that leaves the doubts for the wait changes state, as a unit that a rule
-- accepts or rejects. Inside the doors only.
CREATE OR REPLACE FUNCTION unit_state(p_unit uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(public.unit_rule(p_unit), 'decided')
$$;

-- THE DRY-RUN OF THE DECISIONS ON THE NAMES. For each name that waits, the number of its units
-- whose state would change if the operator confirmed it, and if the operator refused it. Each
-- decision runs through the door of the operator inside a sub-transaction, with the rules, and is
-- undone. So the function writes nothing. A name whose rating runs now gives no count.
CREATE OR REPLACE FUNCTION author_names_dry_run()
RETURNS TABLE (name_key text, author text, letter char(1), units int, change_if_confirmed int,
               change_if_refused int)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_name record;
  v_units uuid[];
  v_before jsonb;
  v_choice boolean;
  v_changed int;
BEGIN
  FOR v_name IN SELECT * FROM public.author_names_waiting() LOOP
    v_units := public.units_of_name(v_name.name_key);
    SELECT coalesce(jsonb_object_agg(u, public.unit_state(u)), '{}') INTO v_before
      FROM unnest(v_units) AS u;
    name_key := v_name.name_key;
    author := v_name.author;
    letter := v_name.letter;
    units := cardinality(v_units);
    FOREACH v_choice IN ARRAY ARRAY[true, false] LOOP
      BEGIN
        PERFORM public.decide_author_name(v_name.name_key, v_choice);
        SELECT count(*)::int INTO v_changed FROM unnest(v_units) AS u
         WHERE public.unit_state(u) IS DISTINCT FROM v_before->>(u::text);
        RAISE EXCEPTION USING ERRCODE = 'GAB01';
      EXCEPTION
        WHEN SQLSTATE 'GAB01' THEN NULL;
        -- The door refuses while the rating of the name runs: the count of that name is NULL.
        WHEN invalid_parameter_value THEN v_changed := NULL;
      END;
      IF v_choice THEN change_if_confirmed := v_changed; ELSE change_if_refused := v_changed; END IF;
    END LOOP;
    RETURN NEXT;
  END LOOP;
END $$;

-- ========================================================================= INDEPENDENCE ==
-- THE SITE OF AN ADDRESS: the host, and for a network of channels the channel too. A channel is a
-- voice of its own, so two channels of one network are two sites. An address with no host has no
-- site. The site only joins two authors and never names one.
CREATE OR REPLACE FUNCTION site_of(p_uri text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE
    WHEN public.uri_host(p_uri) IS NULL THEN NULL
    WHEN public.uri_host(p_uri) IN ('t.me', 'telegram.me', 'vk.com', 'x.com', 'twitter.com',
                                    'facebook.com', 'instagram.com', 'tiktok.com')
    THEN public.uri_host(p_uri) || coalesce('/' || lower(
           substring(p_uri FROM '^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]+/(?:s/)?@?([^/?#]+)')), '')
    ELSE public.uri_host(p_uri)
  END
$$;

-- IS AN ADDRESS ON ONE OF THESE SITES? A site matches its own host and each host below it, so
-- "treasury.gov" matches "ofac.treasury.gov" and not "notreasury.gov". An address with no host is
-- on no site. The sites of an author tell where it publishes its own records. A browser reads an
-- address with a backslash, a space or a control character in another way than uri_host does,
-- so such an address is on no site.
CREATE OR REPLACE FUNCTION on_site_of(p_uri text, p_sites text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT p_uri !~ '[\\[:space:][:cntrl:]]' AND coalesce((
    SELECT bool_or(h.host = s.site OR right(h.host, length(s.site) + 1) = '.' || s.site)
      FROM (SELECT public.uri_host(p_uri) AS host) h,
           (SELECT lower(x) AS site FROM unnest(p_sites) AS x) s
     WHERE h.host <> '' AND s.site <> ''), false)
$$;

-- THE WORDS OF A PASSAGE, in lower case, with no mark. The offsets of a citation count code points
-- of the stored page.
CREATE OR REPLACE FUNCTION passage_words(p_doc text, p_extractor text, p_page int, p_start int,
                                         p_end int)
RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(array(
    SELECT w FROM regexp_split_to_table(
      lower(regexp_replace(substr(t.text, p_start + 1, p_end - p_start), '[^[:alnum:]]+', ' ', 'g')),
      ' ') AS w
    WHERE w <> ''), '{}'::text[])
    FROM public.document_text t
   WHERE t.document_id = p_doc AND t.extractor = p_extractor AND t.page = p_page
$$;

-- TWO PASSAGES THAT SHARE A LONG RUN OF THE SAME WORDS. The length of the run is the parameter
-- `independence_shared_run_words`. A passage shorter than the run is compared whole, and a
-- passage with no word shares everything: when code is not sure, the two are one.
CREATE OR REPLACE FUNCTION passages_share_run(p_one text[], p_two text[]) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_run int;
BEGIN
  SELECT p.value::int INTO v_run FROM public.parameter p
   WHERE p.key = 'independence_shared_run_words';
  IF v_run IS NULL THEN
    RAISE EXCEPTION 'the parameter independence_shared_run_words is absent, and no default stands';
  END IF;
  v_run := least(v_run, coalesce(cardinality(p_one), 0), coalesce(cardinality(p_two), 0));
  IF v_run = 0 THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM generate_series(1, cardinality(p_one) - v_run + 1) AS i
      JOIN generate_series(1, cardinality(p_two) - v_run + 1) AS j
        ON p_one[i:i + v_run - 1] = p_two[j:j + v_run - 1]);
END $$;

-- WHAT THE PROOF OF INDEPENDENCE READS IN A CITATION. The author is NULL when no worker answer
-- has resolved the name of the originator. The control is the controller of the author, or the
-- author itself when it has none, so an author and its controller share one control. Only an act
-- that states or enacts the fact counts as a source of it.
--
-- Departure: the words have their own function. The words of a citation of a large page cost
-- 120 ms, because a substr of the one page of the v1 import (50 million characters) must unpack the
-- page. A read that needs no words calls citation_party, and the proof of independence reads the
-- words last, when the other tests pass. Measured on 28 October 2026 on the record.
CREATE OR REPLACE FUNCTION citation_party(p_citation uuid)
RETURNS TABLE (author uuid, control text, site text, stating boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT a.id,
         coalesce(public.name_key(a.controller), a.name_key),
         public.site_of(d.uri),
         c.modality IN ('enacts', 'asserts')
    FROM public.citation c
    JOIN public.proposals p ON p.id = c.claim_id
    JOIN public.documents d ON d.id = c.doc_id
    LEFT JOIN public.author a ON a.id = public.author_of(p.originator)
   WHERE c.id = p_citation
$$;

-- The words that the AI read from an image are the passage of that citation.
CREATE OR REPLACE FUNCTION citation_words(p_citation uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN c.transcription IS NOT NULL
              THEN coalesce(array(
                     SELECT w FROM regexp_split_to_table(
                       lower(regexp_replace(c.transcription, '[^[:alnum:]]+', ' ', 'g')), ' ') AS w
                     WHERE w <> ''), '{}'::text[])
              ELSE public.passage_words(c.doc_id, c.text_extractor, c.page, c.start, c."end")
         END
    FROM public.citation c
   WHERE c.id = p_citation
$$;

CREATE OR REPLACE FUNCTION citation_source(p_citation uuid)
RETURNS TABLE (author uuid, control text, site text, words text[], stating boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT x.author, x.control, x.site, public.citation_words(p_citation), x.stating
    FROM public.citation_party(p_citation) x
$$;

-- TWO CITATIONS OF ONE FACT ARE INDEPENDENT only when each one states or enacts the fact, and
-- they have different authors, different controllers, different sites, and passages that share
-- no long run of the same words. A citation that reports what another party says never counts.
-- WHEN CODE IS NOT SURE, THE TWO COUNT AS ONE AUTHOR: an author that no worker answer resolved, an
-- address with no site, or a passage that code cannot read all make the answer false. The digit
-- of a fact reads this answer, and no letter.
CREATE OR REPLACE FUNCTION citations_independent(p_one uuid, p_two uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((
    SELECT coalesce(
             one.stating AND two.stating
             AND one.author IS NOT NULL AND two.author IS NOT NULL AND one.author <> two.author
             AND one.control <> two.control
             AND one.site IS NOT NULL AND two.site IS NOT NULL AND one.site <> two.site
             -- The last test: it reads the page. A passage that code cannot read gives no words.
             AND coalesce((SELECT NOT public.passages_share_run(w.one, w.two)
                             FROM (SELECT public.citation_words(p_one) AS one,
                                          public.citation_words(p_two) AS two) w
                            WHERE w.one IS NOT NULL AND w.two IS NOT NULL), false),
             false)
      FROM public.citation_party(p_one) one, public.citation_party(p_two) two), false)
$$;

-- ================================================================== THE CHECK AND THE DIGIT ==
-- THE DOORS FOR THE CHECK BY A SECOND MODEL FAMILY. The check proves that the passage says the
-- fact, and never that the fact is true. The row names the family of the reader and the family of
-- the checker: a check by the same family does not pass. The worker writes a check once for an
-- act: a second check of the same act changes nothing, and the first one stays. So a process that
-- writes the check again after a stop or a retry is safe. The research AI sends a pending act
-- again to check it again, so its newest check replaces the check of an act that waits. The row keeps the reason of a verdict that is
-- not `supported`, cut to the length that the table keeps.
--
-- EACH DOOR CHECKS THE ACTS OF ONE AUTHOR ROLE. The worker checks the acts of gabriel_agent, and
-- gabriel_checker checks the acts of gabriel_research. So the worker cannot check a research act,
-- and the research AI, which holds the research password, writes no check. The roles
-- give both family names, so the rules trust the processes (ADR 0012, trust boundary). The common
-- step holds no grant.
DROP FUNCTION IF EXISTS record_act_check(uuid, text, text, text, text);
CREATE OR REPLACE FUNCTION store_act_check(p_act uuid, p_author_role text, p_checker_model text,
                                           p_checker_family text, p_reader_family text,
                                           p_verdict text, p_reason text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_replace boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.proposals p
                  WHERE p.id = p_act AND p.originator IS NOT NULL
                    AND p.author_role = p_author_role) THEN
    RAISE EXCEPTION 'a check of this door belongs to an act of a machine that % wrote', p_author_role
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A RESEARCH ACT THAT WAITS IS CHECKED AGAIN when the research AI sends it again, so the newest
  -- check replaces the old one. The share lock makes a decision of the act wait for this write.
  -- The check of a decided act, and each check of the worker, stays as it was written first.
  PERFORM 1 FROM public.proposals p
    WHERE p.id = p_act AND p.status = 'pending' AND p_author_role = 'gabriel_research' FOR SHARE;
  v_replace := FOUND;
  INSERT INTO public.act_check (proposal_id, checker_model, checker_family, reader_family, verdict,
                                reason)
  VALUES (p_act, p_checker_model, p_checker_family, p_reader_family, p_verdict,
          CASE WHEN p_verdict = 'supported' OR btrim(coalesce(p_reason, '')) = '' THEN NULL
               ELSE left(p_reason, 1000) END)
  ON CONFLICT (proposal_id) DO UPDATE
    SET checker_model = EXCLUDED.checker_model, checker_family = EXCLUDED.checker_family,
        reader_family = EXCLUDED.reader_family, verdict = EXCLUDED.verdict,
        reason = EXCLUDED.reason, checked_at = now()
    WHERE v_replace;
  -- The end of the check makes the units that share the fact go through the rules again.
  PERFORM public.run_rules(ARRAY(
    SELECT DISTINCT q.unit_id FROM public.proposals q
     WHERE q.status = 'pending'
       AND q.claim_key = (SELECT a.claim_key FROM public.proposals a WHERE a.id = p_act)));
END $$;

CREATE OR REPLACE FUNCTION record_act_check(p_act uuid, p_checker_model text,
                                            p_checker_family text, p_reader_family text,
                                            p_verdict text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.store_act_check(p_act, 'gabriel_agent', p_checker_model, p_checker_family,
                                p_reader_family, p_verdict, p_reason);
$$;

CREATE OR REPLACE FUNCTION record_research_check(p_act uuid, p_checker_model text,
                                                 p_checker_family text, p_reader_family text,
                                                 p_verdict text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.store_act_check(p_act, 'gabriel_research', p_checker_model, p_checker_family,
                                p_reader_family, p_verdict, p_reason);
$$;

-- THE TARGET OF THE VALUES OF AN ACT: the claim key of the entity that a new entity or a change of
-- attributes is about. Two acts with one target and one key with two values disagree. An act of
-- another operation gives no value.
CREATE OR REPLACE FUNCTION value_target(p_op text, p_claim_key text, p_target_id uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE p_op
           WHEN 'create_entity' THEN p_claim_key
           WHEN 'update_attrs' THEN public.claim_end_key(p_target_id::text)
         END
$$;

-- THE DIGIT OF A FACT, FROM ITS CITATIONS, ON EACH READ. A fact is a claim: the acts of a machine
-- with one claim key. A rejected act is no source. THE DIGIT READS NO LETTER (decisions.md S1):
-- it comes from the citations, the independence of their authors, controllers, sites and passages,
-- the conflicts between values, and the checks of the second model family. Code tries 5, 4, 1, 2,
-- 3 and 6.
--
--   none  no act of the fact has a passed check of a second model family;
--   5     a checker disputed an act of the fact (verdict not_supported; unclear is no dispute),
--         or a party to the conflict denies it;
--   4     another pending act gives a different value for the same attribute of the same target;
--   1     two citations are independent, and no conflict stands;
--   2     two known authors or more, and no pair of citations is proved independent;
--   3     one known author, even with many citations;
--   6     no citation has a known author.
--
-- Departure from ADR 0012: the check gates the digit before the rule 5, because a fact that no
-- check passed has no digit. A fact whose only check disputes it shows no digit, and its act is
-- disputed in the review queue already. The table fact_mark stores the digit, and the refresher
-- writes it again after each change of an input. A change of this rule needs a migration that
-- writes each stored digit again (migration 0113).
CREATE OR REPLACE FUNCTION fact_digit(p_claim_key text) RETURNS smallint
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_acts uuid[];
  v_stating uuid[];
  v_known int;
BEGIN
  SELECT array_agg(p.id) INTO v_acts
    FROM public.proposals p
   WHERE p.claim_key = p_claim_key AND p.status <> 'rejected' AND p.originator IS NOT NULL;
  IF v_acts IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.act_check k WHERE k.proposal_id = ANY (v_acts) AND k.passed)
  THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.act_check k
              WHERE k.proposal_id = ANY (v_acts) AND k.verdict = 'not_supported')
     OR EXISTS (SELECT 1
                  FROM public.citation c
                  JOIN public.proposals p ON p.id = c.claim_id
                  JOIN public.author a ON a.id = public.author_of(p.originator)
                 WHERE c.claim_id = ANY (v_acts) AND c.modality = 'denies' AND a.party)
  THEN
    RETURN 5;
  END IF;

  -- The lateral part finds only the acts that can have the same value target, with an index for
  -- each kind of target (value_target, claim_end_key). The test of value_target stays as the last
  -- filter, so the answer is the same as a scan of each pending act. The stored digit is written
  -- after each write of an act, so this test runs on a hot path.
  IF EXISTS (
    SELECT 1
      FROM (SELECT a.id, a.payload, public.value_target(a.op, a.claim_key, a.target_id) AS t
              FROM public.proposals a WHERE a.id = ANY (v_acts)) a
      CROSS JOIN LATERAL (
        SELECT r.id, r.op, r.claim_key, r.target_id, r.status, r.payload
          FROM public.proposals r WHERE r.op = 'create_entity' AND r.claim_key = a.t
        UNION ALL
        SELECT r.id, r.op, r.claim_key, r.target_id, r.status, r.payload
          FROM public.proposals r
         WHERE r.op = 'update_attrs'
           AND r.target_id IN (SELECT e.id FROM public.proposals e WHERE e.claim_key = a.t)
        UNION ALL
        SELECT r.id, r.op, r.claim_key, r.target_id, r.status, r.payload
          FROM public.proposals r
         WHERE r.op = 'update_attrs'
           AND r.target_id = CASE WHEN pg_input_is_valid(a.t, 'uuid') THEN a.t::uuid END
      ) q
      CROSS JOIN LATERAL jsonb_each(coalesce(a.payload->'attrs', '{}'::jsonb)) AS av
      CROSS JOIN LATERAL jsonb_each(coalesce(q.payload->'attrs', '{}'::jsonb)) AS qv
     WHERE q.status = 'pending' AND q.id <> a.id
       AND a.t = public.value_target(q.op, q.claim_key, q.target_id)
       AND av.key = qv.key
       AND av.value->'v' IS DISTINCT FROM qv.value->'v')
  THEN
    RETURN 4;
  END IF;

  SELECT array_agg(c.id) INTO v_stating
    FROM public.citation c
   WHERE c.claim_id = ANY (v_acts) AND c.modality IN ('enacts', 'asserts');
  v_stating := coalesce(v_stating, '{}'::uuid[]);
  SELECT count(DISTINCT x.author) INTO v_known
    FROM unnest(v_stating) AS s(id)
   CROSS JOIN LATERAL public.citation_party(s.id) x
   WHERE x.author IS NOT NULL;

  IF EXISTS (SELECT 1 FROM unnest(v_stating) AS one(id), unnest(v_stating) AS two(id)
              WHERE one.id < two.id AND public.citations_independent(one.id, two.id)) THEN
    RETURN 1;
  END IF;
  IF v_known >= 2 THEN
    RETURN 2;
  END IF;
  IF v_known >= 1 THEN
    RETURN 3;
  END IF;
  RETURN 6;
END $$;

-- ============================================================================== THE NAMED RULES ==
-- THE UNITS WHOSE FACTS HAVE A SOURCE FROM ONE AUTHOR, pending ones only. A new letter of the
-- author, or a new name that joins it, makes these units go through the rules again. No role
-- holds this step.
CREATE OR REPLACE FUNCTION units_of_author(p_author uuid) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT q.unit_id), '{}')
    FROM public.proposals q
   WHERE q.status = 'pending'
     AND q.claim_key IN (SELECT a.claim_key FROM public.proposals a
                          WHERE a.originator IS NOT NULL
                            AND public.author_of(a.originator) = p_author)
$$;

-- THE SUPPORT OF A FACT: each act that the rules count as a source of it, with its author and the
-- letter of its author. Only an act with a passed check of a second model family is a source,
-- because the check proves that its passage says the fact. A source counts only when it states or
-- enacts the fact: one that denies it, or only reports what another party says, is no support. A
-- rejected act is no source. The author of a source is the issuer of the record that it cites. A
-- source A counts alone only on a site of its author, and fact_is_strong checks that. The rules
-- and the NATO pair of a claim read this one list, so they cannot disagree on what supports a
-- fact. The table fact_mark stores the best letter of the support, so a change of this list needs
-- a migration that writes each stored pair again (migration 0113). No role holds this step.
CREATE OR REPLACE FUNCTION fact_support(p_claim_key text)
RETURNS TABLE (act uuid, author uuid, letter char(1))
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT p.id, public.author_of(p.originator), public.letter_of(p.originator)
    FROM public.proposals p
   WHERE p.claim_key = p_claim_key AND p.status <> 'rejected' AND p.originator IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.act_check k WHERE k.proposal_id = p.id AND k.passed)
     AND EXISTS (SELECT 1 FROM public.citation c
                  WHERE c.claim_id = p.id AND c.modality IN ('enacts', 'asserts'))
     -- The checker reads only the words that the AI wrote from an image, and not the image. So
     -- such an act supports no fact until the operator compares the words with the image.
     AND NOT (p.status = 'pending'
              AND EXISTS (SELECT 1 FROM public.citation c
                           WHERE c.claim_id = p.id AND c.transcription IS NOT NULL))
$$;

-- THE TYPES OF A RELATION THAT A LIST STATES AS ITS OWN RECORD: the listing, the restriction,
-- the exemption and the act that issued it.
CREATE OR REPLACE FUNCTION own_record_types() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT ARRAY['designated_by', 'restricted_by', 'exempted_by', 'issued_by']
$$;

-- THE TYPE OF THE RELATION THAT AN ACT TARGETS: a relation of the record, or a new relation that
-- waits. A change of the type gives the new type. NULL when the act targets no relation.
CREATE OR REPLACE FUNCTION act_relation_type(p_act uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN p.op = 'create_relation' THEN p.payload->>'type'
              WHEN p.target_kind = 'relation'
                THEN coalesce(p.payload->>'type',
                              (SELECT r.type FROM public.relations r WHERE r.id = p.target_id),
                              (SELECT q.payload->>'type' FROM public.proposals q
                                WHERE q.id = p.target_id AND q.op = 'create_relation'))
         END
    FROM public.proposals p WHERE p.id = p_act
$$;

-- THE ENTITY OF AN END OF A RELATION, as text: the entity that stays after a join, or the text
-- of an end that is no uuid. An end that names a new entity that waits gives the act.
CREATE OR REPLACE FUNCTION end_entity(p_end text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN pg_input_is_valid(p_end, 'uuid') THEN public.joined_entity(p_end::uuid)::text
              ELSE p_end END
$$;

-- IS AN ACT A CLAIM OF THE OWN RECORD OF A LIST? A relation, or a change of a relation, of one
-- of the types of own_record_types is the listing. An entity, its name, type, place and values
-- are the identity data of a listed party or of the act that lists it: an end of a listing in
-- the record, or of a new listing in the same unit. Every other act, such as "X owns Y" in a
-- statement of reasons, or the values of a parent that the list does not name, is a claim about
-- another party. No role holds this step.
CREATE OR REPLACE FUNCTION own_record_act(p_act uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(
           public.act_relation_type(p.id) = ANY (public.own_record_types())
           OR ((p.op IN ('create_entity', 'update_entity')
                OR (p.op = 'update_attrs' AND p.target_kind = 'entity'))
               -- A join moves the relations of the record to the entity that stays.
               AND (EXISTS (SELECT 1 FROM public.relations r
                             WHERE r.type = ANY (public.own_record_types())
                               AND y.uid IN (r.src_id, r.dst_id))
                    OR EXISTS (SELECT 1 FROM public.proposals q
                                WHERE q.unit_id = p.unit_id AND q.op = 'create_relation'
                                  AND q.payload->>'type' = ANY (public.own_record_types())
                                  AND x.id IN (public.end_entity(q.payload->>'src_id'),
                                               public.end_entity(q.payload->>'dst_id'))))),
           false)
    FROM public.proposals p
    CROSS JOIN LATERAL (SELECT public.end_entity(CASE WHEN p.op = 'create_entity' THEN p.id::text
                                                      ELSE p.target_id::text END) AS id) x
    CROSS JOIN LATERAL (SELECT CASE WHEN pg_input_is_valid(x.id, 'uuid') THEN x.id::uuid END
                                 AS uid) y
   WHERE p.id = p_act
$$;

-- IS A DOCUMENT A CONSOLIDATED EU TEXT? EUR-Lex gives a consolidated text a CELEX number that
-- starts with 0, and an ELI address that ends with the date of the version. The Publications
-- Office prints the CELEX number in the title of the page that it stores. A consolidated text is
-- a copy with no legal value, so it is no lone source. External constraint: the forms of the
-- addresses and the titles of EUR-Lex and of the Publications Office on 16 December 2026.
CREATE OR REPLACE FUNCTION eu_consolidated_text(p_uri text, p_title text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(p_uri, '') || ' ' || coalesce(p_title, '')
           ~* '(celex(:|%3a|/|=| )\s*0[0-9]{4}[a-z])|(/eli/[a-z_]+/[0-9]{4}/[0-9]+/[0-9]{4}-[0-9]{2}-[0-9]{2})'
$$;

-- DOES A FACT HAVE ENOUGH SOURCE? Its sources are its support (fact_support). The fact needs one
-- source with a letter as good as "single" and a known author, on a site of that author, or two
-- citations that code proves independent (citations_independent), one with a letter as good as
-- "pair" and the other as good as "other". A letter is as good as another when it comes before it
-- in the alphabet. The independence is the proof of the digit: this function never compares two
-- authors by itself. No role holds this step.
--
-- A LONE SOURCE COUNTS ONLY ON A SITE OF ITS AUTHOR (the ruling of 11 October 2026): a copy of an
-- official record on another site needs a second source. Each citation of the act must cite a
-- document whose address is on a site of the author. One check and one modality cover the whole
-- act, so a single citation of a copy on another site makes the act no lone source. An upload
-- gives the address where the file comes from. An upload that held its address before the address
-- rule (migration 0066) can hold a purchase page, so it is on no site.
--
-- AN AUTHOR MARKED "OWN RECORD ONLY" COUNTS ALONE ONLY FOR ITS OWN RECORD, and a
-- consolidated EU text is no lone source: it is a copy with no legal value.
CREATE OR REPLACE FUNCTION fact_is_strong(p_claim_key text, p_single text, p_pair text,
                                          p_other text)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  WITH support AS (
    SELECT s.act AS id, s.author, s.letter FROM public.fact_support(p_claim_key) s
  ), cited AS (
    SELECT c.id, s.letter FROM support s JOIN public.citation c ON c.claim_id = s.id
     WHERE s.author IS NOT NULL
  )
  SELECT EXISTS (SELECT 1 FROM support s JOIN public.author a ON a.id = s.author
                  WHERE s.letter <= p_single
                    AND (NOT a.own_record_only OR public.own_record_act(s.id))
                    AND NOT EXISTS (SELECT 1 FROM public.citation c
                                      JOIN public.documents d ON d.id = c.doc_id
                                     WHERE c.claim_id = s.id
                                       AND (d.uri_before_pu1
                                            OR NOT public.on_site_of(d.uri, a.sites)
                                            OR public.eu_consolidated_text(d.uri, d.title))))
         OR EXISTS (SELECT 1 FROM cited one JOIN cited two ON one.id <> two.id
                     WHERE one.letter <= p_pair AND two.letter <= p_other
                       AND public.citations_independent(one.id, two.id))
$$;

-- ==================================================================== THE RULE SELF_REPORT ==
-- A DATED STATUTORY OR IFRS REPORT OF A COMPANY ABOUT ITSELF COUNTS ALONE. A model
-- decides none of the three tests. The company and the kind of the report are a declaration
-- that the door checks (declare_issuer_report). "About itself" is a test of the act against the
-- declared company. The age is the date of the declaration against the day of the rule.

-- IS A DOCUMENT A PRESS RELEASE OR A NEWS PAGE? Its address is under a press or news path of a
-- site, or its title says press release. The rules of the company reports read this one test.
-- External constraint: the paths of the press pages of company sites, as the document types read
-- them.
CREATE OR REPLACE FUNCTION press_page(p_uri text, p_title text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(p_uri, '') ~* '/(press|press-?releases?|presscorner|press-?cent(er|re)|media-?cent(er|re)|news|novosti)(/|$|\?)'
         OR coalesce(p_title, '') ~* '(press release|пресс-релиз)'
$$;

-- WHY A DOCUMENT CANNOT BE A REPORT OF A COMPANY, or NULL when it can. The company is an entity
-- of the record, of the type company or bank. The document is on a website of the company that
-- the record holds, so a copy on another host has no link to the issuer. A press release, a
-- press article, a news page, a post and a page of another kind are no report. A results release
-- or an investor page of the company (the kind release) can be a press release or a news page of
-- the company: the kind lifts only that refusal (ADR 0044). The door and the rules read this one
-- function. No role holds this step. External constraint: the paths of the press pages of company
-- sites (press_page).
DROP FUNCTION IF EXISTS issuer_report_fault(text, uuid);
CREATE OR REPLACE FUNCTION issuer_report_fault(p_document text, p_issuer uuid,
                                               p_kind text DEFAULT NULL) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE
    WHEN d.id IS NULL THEN 'the document is not in the record'
    WHEN e.id IS NULL THEN 'the company is no entity of the record'
    WHEN e.type NOT IN ('company', 'bank') THEN 'the entity is a ' || e.type
                                                 || ', and a report is the report of a company'
    WHEN d.doc_type NOT IN ('report', 'company_publication', 'other')
         AND NOT (p_kind = 'release' AND d.doc_type = 'press_release')
      THEN 'the document is a ' || replace(d.doc_type, '_', ' ') || ', and not a report'
    WHEN public.press_page(d.uri, d.title) AND p_kind IS DISTINCT FROM 'release'
      THEN 'the document is a press release or a news page, and not a report'
    WHEN d.uri_before_pu1 OR NOT EXISTS (
           SELECT 1
             FROM jsonb_array_elements_text(
                    CASE jsonb_typeof(e.attrs->'website'->'v')
                      WHEN 'array' THEN e.attrs->'website'->'v'
                      WHEN 'string' THEN jsonb_build_array(e.attrs->'website'->'v')
                      ELSE '[]'::jsonb END) AS w(site)
            CROSS JOIN LATERAL (SELECT CASE WHEN w.site ~* '^[a-z][a-z0-9+.-]*://' THEN w.site
                                            ELSE 'https://' || w.site END AS url) u
            -- A website with a path, such as a page of a company on a shared disclosure host,
            -- covers only the addresses under that path. A website with no path covers its host.
            WHERE CASE WHEN regexp_replace(u.url, '^[a-z][a-z0-9+.-]*://[^/?#]*/?', '', 'i') = ''
                       THEN coalesce(public.on_site_of(d.uri, ARRAY[public.uri_host(u.url)]), false)
                       -- The prefix ends at a mark, so "id=9" does not cover "id=93".
                       ELSE lower(regexp_replace(d.uri, '^[a-z][a-z0-9+.-]*://(www\.)?', '', 'i'))
                              ~ ('^' || regexp_replace(
                                   rtrim(lower(regexp_replace(u.url, '^[a-z][a-z0-9+.-]*://(www\.)?', '',
                                                              'i')), '/'),
                                   '([.^$*+?()\[\]{}|\\])', '\\\1', 'g')
                                 || '([/?&#]|$)')
                  END)
      THEN 'the document is not on a website of the company that the record holds'
  END
    FROM (SELECT 1) AS one
    LEFT JOIN public.documents d ON d.id = p_document::doc_id
    LEFT JOIN public.entities e ON e.id = public.joined_entity(p_issuer)
$$;

-- THE TYPES OF A RELATION THAT A COMPANY REPORTS ABOUT ITSELF, with the company as the target:
-- its holders (a holder owns or controls the company) and its board (a person acts for the
-- company). A stake that the company holds in another company is not in the rule: the operator
-- approved the own holders, the own board and the own amounts only.
CREATE OR REPLACE FUNCTION self_report_types() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT ARRAY['owns', 'controls', 'acts_for']
$$;

-- IS AN ACT ABOUT THE COMPANY ITSELF? A value, a name or a figure of the company; a relation of a
-- type of self_report_types to the company, or a change of such a relation; a new entity with
-- only a type and a name that a new relation of such a type in the same unit links to the
-- company, as a new holder or a new member of the board. The values of that entity are facts
-- about another party. The unit passes as a whole, so the relation must pass too.
-- No role holds this step.
CREATE OR REPLACE FUNCTION act_about_issuer(p_act uuid, p_issuer uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  WITH ends AS (
    SELECT p.payload->>'src_id' AS src, p.payload->>'dst_id' AS dst
      FROM public.proposals p WHERE p.id = p_act AND p.op = 'create_relation'
    UNION ALL
    SELECT r.src_id::text, r.dst_id::text
      FROM public.proposals p JOIN public.relations r ON r.id = p.target_id
     WHERE p.id = p_act AND p.target_kind = 'relation'
    UNION ALL
    SELECT q.payload->>'src_id', q.payload->>'dst_id'
      FROM public.proposals p JOIN public.proposals q ON q.id = p.target_id
                                                      AND q.op = 'create_relation'
     WHERE p.id = p_act AND p.target_kind = 'relation'
  ), issuer AS (
    SELECT public.joined_entity(p_issuer)::text AS id
  )
  SELECT coalesce((
    SELECT CASE
      WHEN p.op IN ('update_attrs', 'update_entity') AND p.target_kind = 'entity'
        THEN public.joined_entity(p.target_id)::text = i.id
      WHEN p.op = 'create_observation'
        THEN p.payload->>'subject_id' IS NOT NULL
             AND public.joined_entity((p.payload->>'subject_id')::uuid)::text = i.id
      WHEN p.op = 'create_entity'
        -- An empty `attrs` object or a key with a null value is no value: the propose tool sends them.
        THEN NOT EXISTS (SELECT 1 FROM jsonb_each(p.payload - 'type' - 'label' - 'sources') AS k
                          WHERE k.value NOT IN ('null'::jsonb, '{}'::jsonb))
             AND EXISTS (SELECT 1 FROM public.proposals q
                      WHERE q.status = 'pending' AND q.op = 'create_relation'
                        AND q.unit_id = p.unit_id
                        AND q.payload->>'type' = ANY (public.self_report_types())
                        AND q.payload->>'src_id' = p.id::text
                        AND public.end_entity(q.payload->>'dst_id') = i.id)
      ELSE public.act_relation_type(p.id) = ANY (public.self_report_types())
           AND EXISTS (SELECT 1 FROM ends x WHERE public.end_entity(x.dst) = i.id)
    END
      FROM public.proposals p, issuer i WHERE p.id = p_act), false)
$$;

-- THE DATE OF THE REPORT THAT MAKES ONE ACT A SELF REPORT, or NULL. Each citation of the act
-- states the fact and cites a declared statutory or IFRS report of one company, dated on or after the given day,
-- and the act is about that company. With two reports, the older date counts. No role holds this
-- step.
CREATE OR REPLACE FUNCTION act_self_report(p_act uuid, p_since date) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE
    WHEN count(*) > 0
         AND bool_and(r.document_id IS NOT NULL AND r.kind IN ('statutory', 'ifrs')
                      AND r.report_date >= p_since
                      AND c.modality IN ('enacts', 'asserts')
                      AND public.issuer_report_fault(c.doc_id, r.issuer_id, r.kind) IS NULL)
         AND count(DISTINCT public.joined_entity(r.issuer_id)) = 1
         AND public.act_about_issuer(p_act, (array_agg(r.issuer_id))[1])
    THEN min(r.report_date) END
    FROM public.citation c
    LEFT JOIN public.issuer_report r ON r.document_id = c.doc_id
   WHERE c.claim_id = p_act
$$;

-- IS A FACT REPORTED BY THE COMPANY ITSELF? The date of the report when one source of the fact
-- (fact_support) is a self report of an author with a letter as good as the setting, and the
-- report is not older than the months of the setting on the day of the rule. NULL otherwise. No
-- role holds this step.
CREATE OR REPLACE FUNCTION fact_self_report(p_claim_key text) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT max(public.act_self_report(s.act,
               (current_date - make_interval(months => (c.settings->>'months')::int))::date))
    FROM public.fact_support(p_claim_key) s
    JOIN public.rule_config c ON c.rule = 'self_report'
   WHERE s.author IS NOT NULL AND s.letter <= c.settings->>'letter'
$$;

-- =================================================================== THE RULE OWN_RELEASE ==
-- A DATED RESULTS RELEASE OR INVESTOR PAGE OF A COMPANY COUNTS ALONE FOR A SMALL SET OF FACTS
-- (ADR 0044): the direct holders of the company, and its revenue and net income as IFRS or RAS
-- line items. A reviewer declares the page with the kind release, and the door checks that the
-- passage gives the "as of" date. The board, a stake of the company in another company and any
-- other figure do not pass by this rule.

-- IS A FIGURE THE REVENUE OR THE NET INCOME OF A COMPANY AS AN IFRS OR RAS LINE ITEM? The method
-- names the standard. An adjusted, normalized, underlying, pro forma, non-IFRS or management
-- figure, a figure before a standard applies, a figure that excludes a part of a standard, and
-- EBITDA are no line item. External constraint: the words of the standards in English and
-- Russian.
CREATE OR REPLACE FUNCTION release_figure(p_payload jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(
           p_payload->>'measure' IN ('revenue', 'net_income', 'net_profit')
           AND lower(p_payload->>'method') ~ '(^|[^a-zа-яё])(ifrs|ras|мсфо|рсбу)([^a-zа-яё]|$)'
           AND lower(p_payload->>'measure' || ' ' || (p_payload->>'method'))
               !~ ('(adjust|normali[sz]|underlying|pro[^a-z]?forma|ebitda'
                   || '|non[^a-z]?(ifrs|ras|gaap)|pre[^a-z]?ifrs|management'
                   || '|(excl[a-z]*|before|без[^а-яё]+уч[её]т[а-яё]*|до[^а-яё]+применени[а-яё]*)'
                   || '[^a-zа-яё]+(ifrs|мсфо)'
                   || '|скорр|нормализ|не[^а-яё]?по[^а-яё]?(мсфо|рсбу)|управленческ)'),
           false)
$$;

-- DOES ONE ACT FIT THE RULE OWN_RELEASE for a company and a release of a date? The act is a
-- holder that owns or controls the company, or a new holder with only a type and a name that such
-- a relation in the same unit links to the company, or the revenue or the net income of the
-- company (release_figure). A declared statutory or IFRS report of the company of the same date
-- or later wins, so the release does not count. A later declared document of the company that
-- gives another value of the same figure blocks it. No role holds this step.
CREATE OR REPLACE FUNCTION release_act_fits(p_act uuid, p_issuer uuid, p_date date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((
    SELECT public.act_about_issuer(p.id, p_issuer)
           AND CASE
                 WHEN p.op = 'create_observation' THEN public.release_figure(p.payload)
                 WHEN p.op = 'create_entity'
                   THEN EXISTS (SELECT 1 FROM public.proposals q
                                 WHERE q.status = 'pending' AND q.op = 'create_relation'
                                   AND q.unit_id = p.unit_id
                                   AND q.payload->>'type' IN ('owns', 'controls')
                                   AND q.payload->>'src_id' = p.id::text
                                   AND public.end_entity(q.payload->>'dst_id')
                                       = public.joined_entity(p_issuer)::text)
                 ELSE coalesce(public.act_relation_type(p.id) IN ('owns', 'controls'), false)
               END
           AND NOT EXISTS (SELECT 1 FROM public.issuer_report a
                            WHERE public.joined_entity(a.issuer_id) = public.joined_entity(p_issuer)
                              AND a.kind IN ('statutory', 'ifrs') AND a.report_date >= p_date)
           AND NOT (p.op = 'create_observation' AND EXISTS (
                 SELECT 1 FROM public.proposals q
                   JOIN public.citation c ON c.claim_id = q.id
                   JOIN public.issuer_report a ON a.document_id = c.doc_id
                  WHERE q.op = 'create_observation' AND q.status <> 'rejected' AND q.id <> p.id
                    AND q.payload->>'measure' = p.payload->>'measure'
                    AND q.payload->>'period' = p.payload->>'period'
                    AND public.joined_entity((q.payload->>'subject_id')::uuid)
                        = public.joined_entity(p_issuer)
                    AND (q.payload->'value', q.payload->>'unit')
                        IS DISTINCT FROM (p.payload->'value', p.payload->>'unit')
                    AND public.joined_entity(a.issuer_id) = public.joined_entity(p_issuer)
                    AND a.report_date > p_date))
      FROM public.proposals p WHERE p.id = p_act), false)
$$;

-- THE DATE OF THE RELEASE THAT MAKES ONE ACT FIT THE RULE OWN_RELEASE, or NULL. Each citation of
-- the act states the fact and cites a declared release of one company, dated on or after the
-- given day, and the act fits the rule (release_act_fits). With two releases, the older date
-- counts. No role holds this step.
CREATE OR REPLACE FUNCTION act_own_release(p_act uuid, p_since date) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE
    WHEN count(*) > 0
         AND bool_and(r.document_id IS NOT NULL AND r.kind = 'release'
                      AND r.report_date >= p_since
                      AND c.modality IN ('enacts', 'asserts')
                      AND public.issuer_report_fault(c.doc_id, r.issuer_id, r.kind) IS NULL)
         AND count(DISTINCT public.joined_entity(r.issuer_id)) = 1
         AND public.release_act_fits(p_act, (array_agg(r.issuer_id))[1], min(r.report_date))
    THEN min(r.report_date) END
    FROM public.citation c
    LEFT JOIN public.issuer_report r ON r.document_id = c.doc_id
   WHERE c.claim_id = p_act
$$;

-- IS A FACT IN A RELEASE OF THE COMPANY ITSELF? The date of the release when one source of the
-- fact (fact_support) fits the rule, with an author as good as the letter of the setting, and the
-- release is not older than the months of the setting on the day of the rule. NULL otherwise. No
-- role holds this step.
CREATE OR REPLACE FUNCTION fact_own_release(p_claim_key text) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT max(public.act_own_release(s.act,
               (current_date - make_interval(months => (c.settings->>'months')::int))::date))
    FROM public.fact_support(p_claim_key) s
    JOIN public.rule_config c ON c.rule = 'own_release'
   WHERE s.author IS NOT NULL AND s.letter <= c.settings->>'letter'
$$;

-- =================================================================== THE RULE OWN_WEBSITE ==
-- THE COMPANY STATES ITS OWN WEBSITE, AND ONE INDEPENDENT AUTHOR CONFIRMS IT (ADR 0043). The rule
-- decides only the website of the company itself. A model decides none of the tests: the author
-- is a name of the company, the report is on the host, the second author is independent, and the
-- excerpt of the second author names the host. When code is not sure, the fact stays open.

-- THE HOST OF A WEBSITE VALUE, or NULL. The value is one text with a host and no path: a page of
-- a company on a shared host is no own website.
CREATE OR REPLACE FUNCTION website_host(p_value jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(p_value) = 'string'
                   AND regexp_replace(u.url, '^[a-z][a-z0-9+.-]*://[^/?#]*/?', '', 'i') = ''
              THEN nullif(public.uri_host(u.url), '') END
    FROM (SELECT CASE WHEN p_value #>> '{}' ~* '^[a-z][a-z0-9+.-]*://' THEN p_value #>> '{}'
                      ELSE 'https://' || (p_value #>> '{}') END AS url) u
$$;

-- IS A HOST A SHARED DISCLOSURE HOST? Such a host publishes the filings of many companies, so it
-- is the website of no company, and its publisher is the author of its pages. External
-- constraint: the disclosure hosts of Russia (e-disclosure.ru is a site of Interfax), on
-- 17 December 2026.
CREATE OR REPLACE FUNCTION shared_disclosure_host(p_uri text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT public.on_site_of(p_uri, ARRAY['e-disclosure.ru', 'disclosure.skrin.ru', 'disclosure.ru'])
$$;

-- IS A DOCUMENT AN ANNUAL, STATUTORY OR IFRS REPORT? Its type is a report, or it is a company
-- publication or a page of no type whose address or title names such a report. A press release
-- or a news page is no report (press_page). External constraint: the words of the titles of the
-- reports of companies in English and Russian.
CREATE OR REPLACE FUNCTION company_report_page(p_doc_type text, p_uri text, p_title text)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT NOT public.press_page(p_uri, p_title)
         AND (p_doc_type = 'report'
              OR (p_doc_type IN ('company_publication', 'other')
                  AND lower(coalesce(p_uri, '') || ' ' || coalesce(p_title, ''))
                      ~ '(annual[ _-]?(report|review)|financial[ _-]?statements|ifrs|msfo|мсфо|годово[а-яё]*[ _-]+отч[её]т|бухгалтерск[а-яё]*[ _-]+отч[её]тност|statutory)'))
$$;

-- IS AN AUTHOR A NAME OF AN ENTITY? One name of the author is the name, an alias or a former name
-- of the entity. A name that waits for the decision of the operator does not count.
CREATE OR REPLACE FUNCTION author_is_entity(p_author uuid, p_entity uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.entities e
     CROSS JOIN LATERAL (
       SELECT e.label AS name
       UNION ALL
       SELECT x FROM unnest(ARRAY['aliases', 'former_names']) AS k
        CROSS JOIN LATERAL jsonb_array_elements_text(
          CASE jsonb_typeof(e.attrs->k->'v') WHEN 'array' THEN e.attrs->k->'v'
                                             WHEN 'string' THEN jsonb_build_array(e.attrs->k->'v')
                                             ELSE '[]'::jsonb END) AS x) n
     CROSS JOIN LATERAL public.name_row(public.name_key(n.name)) r
     WHERE e.id = public.joined_entity(p_entity) AND r.author_id = p_author AND NOT r.waits)
$$;

-- DOES THE EXCERPT OF A CITATION NAME A HOST? The host, or the host after "www.", is a word of
-- the excerpt. On a press page, a web address or the target of a link does not count, because it
-- is a link and not the words of the author. A host with a path names a page, and not the
-- website, so it does not count. An issuer card or a register entry on a disclosure host or on
-- moex.com gives the website only as a link, so there a web address in the excerpt counts when
-- its host, after "www." is dropped, is the host, and its path does not matter. A press page or a
-- report on such a host is no card. A mark of the sentence at the end of the address is no part
-- of it. An excerpt that code cannot read names nothing.
CREATE OR REPLACE FUNCTION citation_names_host(p_citation uuid, p_host text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((
    SELECT regexp_replace(x.excerpt,
                          '(\]\([^)]*\)|<[^>]*>|[a-z][a-z0-9+.-]*://[^[:space:]]*)', ' ', 'g')
           ~ ('(^|[^a-z0-9.@/-])(www\.)?'
              || regexp_replace(lower(p_host), '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g')
              || '(?![a-z0-9@/?#-]|\.[a-z0-9])')
           OR ((public.shared_disclosure_host(d.uri) OR public.on_site_of(d.uri, ARRAY['moex.com']))
               AND NOT public.press_page(d.uri, d.title)
               AND NOT public.company_report_page(d.doc_type, d.uri, d.title)
               AND EXISTS (SELECT 1
                             FROM regexp_matches(x.excerpt,
                                                 '[a-z][a-z0-9+.-]*://[^[:space:]()<>"\]\[]+',
                                                 'g') AS m
                            WHERE public.uri_host(rtrim(m[1], '.,;:!?''')) = lower(p_host)))
      FROM public.citation c
      JOIN public.documents d ON d.id = c.doc_id
      LEFT JOIN public.document_text t ON t.document_id = c.doc_id
                                      AND t.extractor = c.text_extractor AND t.page = c.page
     CROSS JOIN LATERAL (SELECT lower(coalesce(c.transcription,
                                               substr(t.text, c.start + 1, c."end" - c.start)))
                                  AS excerpt) x
     WHERE c.id = p_citation AND p_host <> ''), false)
$$;

-- THE HOST OF THE WEBSITE THAT ONE ACT STATES WITH THE COMPANY AS ITS AUTHOR, or NULL. The act
-- gives the website, and only the website, of a company or a bank of the record. The author of
-- the act is a name of that company. Each citation of the act states the fact and cites an annual,
-- statutory or IFRS report on that host, and the host is no shared disclosure host. No role holds
-- this step.
CREATE OR REPLACE FUNCTION act_own_website(p_act uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT h.host
    FROM public.proposals p
    JOIN public.entities e ON e.id = public.joined_entity(p.target_id)
    CROSS JOIN LATERAL (SELECT public.website_host(p.payload->'attrs'->'website'->'v') AS host) h
   WHERE p.id = p_act AND p.op = 'update_attrs' AND p.target_kind = 'entity'
     AND e.type IN ('company', 'bank')
     AND (SELECT array_agg(k) FROM jsonb_object_keys(p.payload->'attrs') AS k) = ARRAY['website']
     AND h.host IS NOT NULL
     AND NOT public.shared_disclosure_host('https://' || h.host)
     AND public.author_is_entity(public.author_of(p.originator), e.id)
     AND EXISTS (SELECT 1 FROM public.citation c WHERE c.claim_id = p.id)
     AND NOT EXISTS (SELECT 1 FROM public.citation c
                       JOIN public.documents d ON d.id = c.doc_id
                      WHERE c.claim_id = p.id
                        AND (c.modality NOT IN ('enacts', 'asserts')
                             OR d.uri_before_pu1
                             OR NOT public.on_site_of(d.uri, ARRAY[h.host])
                             OR NOT public.company_report_page(d.doc_type, d.uri, d.title)))
$$;

-- WHO CONFIRMS THE WEBSITE THAT THE COMPANY STATES? The name of the author of the second source,
-- or NULL. One source of the fact (fact_support) is an act of the company itself
-- (act_own_website). Another source of the fact has an author with a letter as good as the
-- setting, which is no name of the company. One citation of it is independent of a citation of
-- the company (citations_independent), and its excerpt names the host (citation_names_host). With two
-- such authors, the first name in the order of the alphabet counts. The name is the name that
-- the act gives, with no mark that the origin of a decision reads. No role holds this step.
CREATE OR REPLACE FUNCTION fact_own_website(p_claim_key text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  WITH support AS (
    SELECT s.act, s.author, s.letter FROM public.fact_support(p_claim_key) s
     WHERE s.author IS NOT NULL
  ), own AS (
    SELECT s.act, s.author, h.host, public.joined_entity(p.target_id) AS entity
      FROM support s
      JOIN public.proposals p ON p.id = s.act
     CROSS JOIN LATERAL (SELECT public.act_own_website(s.act) AS host) h
     WHERE h.host IS NOT NULL
  )
  SELECT min(left(btrim(regexp_replace(q.originator, '[;()[:space:]]+', ' ', 'g')), 120))
    FROM own o
    JOIN public.citation oc ON oc.claim_id = o.act
    JOIN support t ON t.act <> o.act AND t.author <> o.author
    JOIN public.rule_config cfg ON cfg.rule = 'own_website'
    JOIN public.proposals q ON q.id = t.act
    JOIN public.citation tc ON tc.claim_id = t.act AND tc.modality IN ('enacts', 'asserts')
   WHERE t.letter <= cfg.settings->>'letter'
     AND NOT public.author_is_entity(t.author, o.entity)
     AND public.citation_names_host(tc.id, o.host)
     AND public.citations_independent(oc.id, tc.id)
$$;

-- THE DECLARATION THAT A STORED DOCUMENT IS A DATED STATUTORY OR IFRS REPORT OF ONE COMPANY.
-- The operator and the research AI hold it: a reviewer reads the report and names the
-- company, the kind, the date of the report and the passage that gives the date. The door checks
-- what code can check: the company and the document (issuer_report_fault), a date that is not in
-- the future and not after the retrieval, and a passage of the document that holds the year of
-- the date. A declaration is written once: the same declaration again changes nothing and
-- answers false, and another one is refused. The units that cite the document go through the
-- rules. A refusal names its field.
CREATE OR REPLACE FUNCTION declare_issuer_report(p_document text, p_issuer uuid, p_kind text,
                                                 p_report_date date, p_citation jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_fault text;
  v_held  public.issuer_report%ROWTYPE;
  v_got   date;
BEGIN
  PERFORM public.check_review_citation(p_citation);
  IF p_citation->>'document' IS DISTINCT FROM p_document THEN
    RAISE EXCEPTION 'the passage is a passage of the declared document'
      USING CONSTRAINT = 'review_passage', HINT = 'passage';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('statutory', 'ifrs', 'release') THEN
    RAISE EXCEPTION 'the kind of the report is statutory, ifrs or release'
      USING CONSTRAINT = 'issuer_report_kind', HINT = 'kind';
  END IF;
  v_fault := public.issuer_report_fault(p_document, p_issuer, p_kind);
  IF v_fault IS NOT NULL THEN
    RAISE EXCEPTION '%', v_fault USING CONSTRAINT = 'issuer_report_fault',
      HINT = CASE WHEN v_fault LIKE 'the document%' THEN 'documentId' ELSE 'issuerId' END;
  END IF;
  SELECT d.retrieved_at INTO v_got FROM public.documents d WHERE d.id = p_document::doc_id;
  IF p_report_date IS NULL OR p_report_date > current_date OR p_report_date > v_got
     OR p_report_date < DATE '1990-01-01' THEN
    RAISE EXCEPTION 'the date of the report is a past day, on or before the retrieval of the '
                    'document'
      USING CONSTRAINT = 'issuer_report_date', HINT = 'reportDate';
  END IF;
  IF NOT to_char(p_report_date, 'YYYY') = ANY (coalesce(public.passage_words(
           p_document, p_citation->>'text_extractor', (p_citation->>'page')::int,
           (p_citation->>'start')::int, (p_citation->>'end')::int), '{}')) THEN
    RAISE EXCEPTION 'the passage does not hold the year % of the date of the report',
                    to_char(p_report_date, 'YYYY')
      USING CONSTRAINT = 'review_passage', HINT = 'passage';
  END IF;
  -- A release gives the "as of" date in its own words, so the passage writes the whole date in
  -- one known form: 01.11.2025, 2025-11-01, 1 November 2025, November 1 2025 or 1 ноября 2025.
  -- The day of the retrieval never counts. External constraint: the names of the months in
  -- English and Russian.
  IF p_kind = 'release' AND NOT coalesce((
       SELECT lower(substr(t.text, (p_citation->>'start')::int + 1,
                           (p_citation->>'end')::int - (p_citation->>'start')::int))
              ~ ('(^|[^0-9])0?' || f.d || '[./]0?' || f.m || '[./]' || f.y || '([^0-9]|$)'
                 || '|(^|[^0-9])' || f.y || '-0?' || f.m || '-0?' || f.d || '([^0-9]|$)'
                 || '|(^|[^0-9])0?' || f.d || '(st|nd|rd|th)?[[:space:]]+(' || f.en || '|'
                 || left(f.en, 3) || '|' || f.ru || ')[^[:space:]]*[[:space:]]+' || f.y
                 || '|(' || f.en || '|' || left(f.en, 3) || ')[a-z.]*[[:space:]]+0?' || f.d
                 || '(st|nd|rd|th)?,?[[:space:]]+' || f.y)
         FROM public.document_text t,
              (SELECT to_char(p_report_date, 'FMDD') AS d, to_char(p_report_date, 'FMMM') AS m,
                      to_char(p_report_date, 'YYYY') AS y,
                      lower(to_char(p_report_date, 'FMMonth')) AS en,
                      (ARRAY['январ', 'феврал', 'март', 'апрел', 'ма[яй]', 'июн', 'июл',
                             'август', 'сентябр', 'октябр', 'ноябр', 'декабр'])
                        [extract(month FROM p_report_date)::int] AS ru) f
        WHERE t.document_id = p_document AND t.extractor = p_citation->>'text_extractor'
          AND t.page = (p_citation->>'page')::int), false) THEN
    RAISE EXCEPTION 'the passage of a release does not write its "as of" date % in a known form',
                    p_report_date
      USING CONSTRAINT = 'review_passage', HINT = 'passage';
  END IF;
  SELECT * INTO v_held FROM public.issuer_report r WHERE r.document_id = p_document FOR UPDATE;
  IF FOUND THEN
    IF (public.joined_entity(v_held.issuer_id), v_held.kind, v_held.report_date)
       IS DISTINCT FROM (public.joined_entity(p_issuer), p_kind, p_report_date) THEN
      RAISE EXCEPTION 'the document is declared already as the % report of % on %, and a '
                      'declaration is written once', v_held.kind, v_held.issuer_id,
                      v_held.report_date
        USING CONSTRAINT = 'issuer_report_once', HINT = 'documentId';
    END IF;
    RETURN false;
  END IF;
  INSERT INTO public.issuer_report (document_id, issuer_id, kind, report_date, text_extractor,
                                    page, span_start, span_end)
  VALUES (p_document, public.joined_entity(p_issuer), p_kind, p_report_date,
          p_citation->>'text_extractor', (p_citation->>'page')::int,
          (p_citation->>'start')::int, (p_citation->>'end')::int);
  PERFORM public.run_rules(ARRAY(
    SELECT DISTINCT q.unit_id FROM public.proposals q
     WHERE q.status = 'pending'
       AND q.claim_key IN (SELECT a.claim_key FROM public.proposals a
                             JOIN public.citation c ON c.claim_id = a.id
                            WHERE c.doc_id = p_document::doc_id)));
  RETURN true;
END $$;

-- THE UNITS THAT A JOB CAN FREE. The end of a deepening search, or the end of the extraction of a
-- page that a search stored, lets the rule judge the unit of that search again. The list is empty
-- for any other job. No role holds this step.
CREATE OR REPLACE FUNCTION units_of_job(p_job uuid) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT d.unit_id), '{}')
    FROM public.deepening d
   WHERE d.job_id = p_job
      OR d.job_id IN (SELECT l.job_id FROM public.lead_document l
                        JOIN public.jobs j ON j.document_id = l.document_id
                       WHERE j.id = p_job)
$$;

-- THE DEEPENING SEARCH OF A UNIT. A unit with weak sources starts at most one lead, and only when
-- the operator has set a budget: at zero, nothing runs. The unit waits until each act of a machine
-- has its check, because a source is weak or strong only after the check. The lead carries the
-- budget as it stands now, and it states the acts that wait. A unit whose sources are only pages
-- that a deepening search stored starts no search, so a search never starts a chain. A page that
-- the operator gave to a lead does not count, because the operator bounds those leads. No role
-- holds this step; the unit is locked by the caller, so two callers never start two searches.
CREATE OR REPLACE FUNCTION start_deepening(p_unit uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_tokens integer;
  v_lead   text;
  v_job    uuid;
BEGIN
  SELECT (c.settings->>'deepening_tokens')::integer INTO v_tokens
    FROM public.rule_config c WHERE c.rule = 'weak_sources';
  IF coalesce(v_tokens, 0) <= 0 OR EXISTS (SELECT 1 FROM public.deepening WHERE unit_id = p_unit)
  THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals a
              WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.originator IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM public.act_check k WHERE k.proposal_id = a.id)) THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.proposals a JOIN public.citation c ON c.claim_id = a.id
              WHERE a.unit_id = p_unit AND a.status = 'pending')
     AND NOT EXISTS (SELECT 1 FROM public.proposals a JOIN public.citation c ON c.claim_id = a.id
                      WHERE a.unit_id = p_unit AND a.status = 'pending'
                        AND NOT EXISTS (SELECT 1 FROM public.lead_document l
                                          JOIN public.deepening d ON d.job_id = l.job_id
                                         WHERE l.document_id = c.doc_id)) THEN
    RETURN;
  END IF;
  -- A search adds sources to a fact of a known author only, so a unit with an act of no author
  -- (a mapping, an act of the operator) gets no search.
  IF EXISTS (SELECT 1 FROM public.proposals a
              WHERE a.unit_id = p_unit AND a.status = 'pending'
                AND (a.originator IS NULL OR a.op = 'map_document')) THEN
    RETURN;
  END IF;
  -- The costly test last. A unit that is blocked, or that waits for another unit, is not weak:
  -- the rules read it again when it is free.
  IF EXISTS (SELECT 1 FROM public.unit_faults(ARRAY[p_unit]) AS f
                CROSS JOIN LATERAL jsonb_array_elements(f.faults) AS x
               WHERE x->>'level' IN ('blocks', 'waits')) THEN
    RETURN;
  END IF;
  SELECT left('Find a better source for these acts: ' ||
              string_agg(a.op || ' ' || a.payload::text, '; ' ORDER BY a.id), 1900)
    INTO v_lead
    FROM public.proposals a WHERE a.unit_id = p_unit AND a.status = 'pending';
  INSERT INTO public.jobs (kind, lead, lead_by, token_budget)
  VALUES ('research_lead', v_lead, 'rule weak_sources', v_tokens)
  RETURNING id INTO v_job;
  INSERT INTO public.deepening (unit_id, job_id) VALUES (p_unit, v_job);
END $$;

-- IS THE SEARCH OVER AND THE UNIT STILL WEAK? The search is over when its lead ended well (done)
-- and no extraction of a page that it stored is open. A search that stops at its budget ends well:
-- the budget is its one stop, so it counts as a search that found no new source. A lead that failed
-- for another reason did not finish its search, so it never rejects. The unit is weak when it has
-- sources, and each one has a letter D or E. A source whose check did not pass is no source here.
-- An author with no letter counts as F, so such a unit is kept, because a letter can come later. A
-- fact with no passed check is not judged, so a unit with such a fact is kept. A claim that a rule
-- rejected is not "rejected before": a later source can change a weak verdict. No role holds this
-- step.
CREATE OR REPLACE FUNCTION rejected_after_search(p_unit uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.deepening d JOIN public.jobs j ON j.id = d.job_id
                  WHERE d.unit_id = p_unit AND j.status = 'done')
     AND NOT EXISTS (SELECT 1 FROM public.deepening d
                       JOIN public.lead_document l ON l.job_id = d.job_id
                       JOIN public.jobs e ON e.document_id = l.document_id
                      WHERE d.unit_id = p_unit AND e.status IN ('queued', 'running'))
     AND NOT EXISTS (SELECT 1 FROM public.proposals a
                      WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM public.proposals f
                                          JOIN public.act_check k ON k.proposal_id = f.id AND k.passed
                                         WHERE f.claim_key = a.claim_key AND f.status <> 'rejected'
                                           AND f.originator IS NOT NULL))
     AND coalesce((
       SELECT bool_and(s.letter IN ('D', 'E'))
         FROM (SELECT DISTINCT public.letter_of(f.originator) AS letter
                 FROM public.proposals a
                 JOIN public.proposals f ON f.claim_key = a.claim_key AND f.status <> 'rejected'
                                        AND f.originator IS NOT NULL
                WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL
                  AND EXISTS (SELECT 1 FROM public.act_check k
                               WHERE k.proposal_id = f.id AND k.passed)) AS s),
       false)
$$;

-- THE DECISION OF A RULE ON ONE UNIT. The impossible rule rejects the unit, and the strong rule
-- writes it. The weak rule rejects a unit only after its deepening search, when every source is
-- D or E. Any other case leaves the unit as it is. It gives the name of the rule that
-- decided, or NULL. The origin of the decision names the rule, its version and the inputs that it
-- read: the digit of each fact. A write that the record refuses leaves the unit as it is, so a
-- rule never stops the act that called it. No role holds this step: only the doors that write an
-- act, a letter or a check call it, so no machine can decide in place of a rule.
CREATE OR REPLACE FUNCTION apply_rules(p_unit uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_rule   text;
  v_by     text;
  v_digits text;
  v_origin text;
BEGIN
  -- A decision of the operator can commit while this write waits for the lock. The unit is then
  -- decided, so the rule skips it and the rest of the write stays.
  PERFORM 1 FROM public.proposals WHERE unit_id = p_unit AND status = 'pending' ORDER BY id
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_rule := public.unit_rule(p_unit);
  -- A unit with weak sources starts its one deepening search. It is rejected only after that
  -- search, and only when every source is D or E. Any other unit waits.
  IF v_rule = 'weak_sources' AND NOT public.rejected_after_search(p_unit) THEN
    PERFORM public.start_deepening(p_unit);
    RETURN NULL;
  END IF;
  IF v_rule NOT IN ('impossible', 'reference_dataset', 'strong_sources', 'self_report',
                    'own_release', 'own_website', 'weak_sources') THEN
    RETURN NULL;
  END IF;
  SELECT 'rule ' || c.rule || ' v' || c.version INTO v_by
    FROM public.rule_config c WHERE c.rule = v_rule;
  SELECT string_agg(d.digit, ', ' ORDER BY d.digit) INTO v_digits
    FROM (SELECT DISTINCT coalesce(public.fact_digit(a.claim_key)::text, 'none') AS digit
            FROM public.proposals a
           WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL) AS d;
  v_origin := v_by || ' (fact digits: ' || coalesce(v_digits, 'no fact') || ')';
  -- S4: the public text says "reported by the company itself", with the date of the report. With
  -- two reports, the older date counts.
  IF v_rule = 'self_report' THEN
    SELECT v_by || ' (report of ' || min(public.fact_self_report(a.claim_key))::text
           || '; fact digits: ' || coalesce(v_digits, 'no fact') || ')'
      INTO v_origin
      FROM public.proposals a
     WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL;
  END IF;
  -- S4: the public text says "reported by the company itself", with the date of the release, and
  -- "direct holder named by the company" when the unit holds a holder. With two releases, the
  -- older date counts.
  IF v_rule = 'own_release' THEN
    SELECT v_by || ' (release of '
           || coalesce(min(public.fact_own_release(a.claim_key))::text, 'no date')
           || CASE WHEN bool_or(coalesce(public.act_relation_type(a.id) IN ('owns', 'controls'),
                                         false))
                   THEN '; direct holder' ELSE '' END
           || '; fact digits: ' || coalesce(v_digits, 'no fact') || ')'
      INTO v_origin
      FROM public.proposals a
     WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL;
  END IF;
  -- S4: the public text says "website stated by the company and confirmed by" the second author.
  -- With two authors, the first name in the order of the alphabet counts.
  IF v_rule = 'own_website' THEN
    SELECT v_by || ' (confirmed by '
           || coalesce(min(public.fact_own_website(a.claim_key)), 'a second author')
           || '; fact digits: ' || coalesce(v_digits, 'no fact') || ')'
      INTO v_origin
      FROM public.proposals a
     WHERE a.unit_id = p_unit AND a.status = 'pending' AND a.claim_key IS NOT NULL;
  END IF;
  -- S4: a fact of a reference dataset shows that GAB did not check it, so the origin names the
  -- dataset and the approval, and holds no digit.
  IF v_rule = 'reference_dataset' THEN
    v_origin := 'reference dataset ' || public.unit_reference_dataset(p_unit)
                || ', approved by the operator';
  END IF;
  IF v_rule IN ('impossible', 'weak_sources') THEN
    UPDATE public.proposals p
       SET status = 'rejected', decided_at = now(), decided_by = v_by, decided_as = 'rule',
           decision_origin = v_origin,
           reject_reason = CASE WHEN v_rule = 'impossible'
                                     AND public.end_was_rejected(p.op, p.payload, p.target_id)
                                THEN 'end_rejected' ELSE 'other' END,
           reject_note = CASE WHEN v_rule = 'weak_sources'
                              THEN 'weak sources: after a deepening search, every source of the '
                                   'facts is rated D or E'
                              WHEN public.end_was_rejected(p.op, p.payload, p.target_id) THEN NULL
                              ELSE 'impossible: the unit links an element to itself, or to an '
                                   'element that was rejected' END
     WHERE p.unit_id = p_unit AND p.status = 'pending';
    RETURN v_rule;
  END IF;
  BEGIN
    PERFORM public.write_unit_as(p_unit, v_by, 'rule', v_origin);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'the record refused the unit %, and it waits: %', p_unit, SQLERRM;
    RETURN NULL;
  END;
  RETURN v_rule;
END $$;

-- THE RULES ON A LIST OF UNITS. A unit that a rule decides can free a unit that waited for it, such
-- as a child that waited for its parent, so the list goes again with the pending units of the same
-- groups until a pass decides nothing. No role holds this step.
CREATE OR REPLACE FUNCTION run_rules(p_units uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_todo uuid[] := ARRAY(SELECT DISTINCT u FROM unnest(p_units) AS t(u) WHERE u IS NOT NULL);
  v_done uuid[];
  v_unit uuid;
BEGIN
  LOOP
    v_done := '{}';
    FOREACH v_unit IN ARRAY v_todo LOOP
      IF public.apply_rules(v_unit) IS NOT NULL THEN
        v_done := v_done || v_unit;
      END IF;
    END LOOP;
    EXIT WHEN cardinality(v_done) = 0;
    v_todo := ARRAY(
      SELECT x FROM unnest(v_todo) AS t(x) WHERE NOT x = ANY (v_done)
      UNION
      SELECT q.unit_id FROM public.proposals q
       WHERE q.status = 'pending'
         AND q.batch_id IN (SELECT w.batch_id FROM public.proposals w
                             WHERE w.unit_id = ANY (v_done) AND w.batch_id IS NOT NULL));
  END LOOP;
END $$;

-- A BUDGET THAT RISES FROM ZERO FREES THE UNITS THAT WAIT. At zero no search ran, so every unit with
-- weak sources waited without one. When the operator sets a budget, each pending unit goes
-- through the rules again, and a weak one starts its search. A change from one budget to another
-- starts nothing by itself: the searches that ran stay, and a new unit uses the new budget. No
-- role holds this step: the update of the setting fires it.
CREATE OR REPLACE FUNCTION rerun_on_budget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF coalesce((OLD.settings->>'deepening_tokens')::integer, 0) <= 0
     AND coalesce((NEW.settings->>'deepening_tokens')::integer, 0) > 0
  THEN
    PERFORM public.run_rules(ARRAY(
      SELECT DISTINCT q.unit_id FROM public.proposals q WHERE q.status = 'pending'));
  END IF;
  RETURN NULL;
END $$;

-- ============================================================================== THE RELEASE ==
-- A RELEASE READS THE RECORD THROUGH THESE FUNCTIONS, AND NEVER THROUGH A VIEW AS A TOOL ROLE. A
-- tool role reads every row of a view whole, and a release is public. Each function is a definer,
-- so `current_user` in the views of `api` is the owner, and the views give the public read of
-- PU1: no rejected act, no value of a person with no public source, no person with no public
-- source. The functions then add the rules of a release:
--
--   - a row stays only when one of its sources is a public document that is not restricted
--     (public.export_document, ADR 0039), and a row names only such documents (a bought file, an
--     internal document and a restricted document are never named);
--   - as an exception, an element that never was a person also stays when it has a position of its
--     own (ADR 0039). The row then names no document, and `position_source` says that the source of
--     the position is not public;
--   - a person stays only when the record holds a relation "designated by" from the person to an
--     element that is not a person, with a public source;
--   - a relation stays only when both of its ends are entities of the release.
--
-- THE RELEASE HOLDS THE RECORD ONLY. A candidate, a held act and a rejected act made no row.
--
-- A CLAIM IS A VALUE OF AN ELEMENT, OR A RELATION. A value takes the label, the citations and the
-- identifier of the act that last set it, as the label of the views does, and a relation takes
-- those of the act that made it. An end date or a type that a later act gave is a value of the relation. A passage is given for a public document of the claim only.
--
-- JIT IS OFF, AS FOR THE PUBLIC READ ROLE. The rules of the views make a large plan, and its
-- compile takes more time than the read. Measured on 10 October 2026 on the test database: the
-- claims in 14.4 s with jit and 0.28 s without it.
--
-- Only the three roles that run a tool hold these functions, and the public read role holds none.
-- External constraint: CREATE OR REPLACE cannot change the columns of a function, so each apply
-- drops it first. No view and no grant of the catalogue depends on these functions.
DROP FUNCTION IF EXISTS release_claims();
DROP FUNCTION IF EXISTS release_relations();
DROP FUNCTION IF EXISTS release_entities();
DROP FUNCTION IF EXISTS release_documents();
DROP FUNCTION IF EXISTS release_disclaimer();
DROP FUNCTION IF EXISTS release_merges();
DROP FUNCTION IF EXISTS release_observations();
DROP FUNCTION IF EXISTS nato_pair(uuid);
DROP FUNCTION IF EXISTS nato_pair(uuid[]);

-- The position is GeoJSON as RFC 7946 asks: an outer ring turns counter-clockwise and a hole
-- clockwise, and 6 decimals (about 10 cm) is the precision that RFC 7946 recommends.
--
-- `geom_sources` gives the public documents of each accepted act that gave the geometry that the
-- entity holds now: an update of the entity or the act that made it. Each act with an equal
-- geometry counts, so two acts of one promotion, which share one time, cannot hide each other. A
-- later act that changes only the name replaces the row-level sources, so these can differ from
-- `sources`. A geometry that no act gave keeps the row-level sources.
--
-- `position_source` is `public` or `not_public`, and null with no position. `position_precision` is
-- `exact` or `approximate`, and only for a position with no public source: no claim of the release
-- gives it there. Any other text of the record stays in, because it can come from a hidden document.
-- `geom_osm` says that a document of the position is an OpenStreetMap document, also a hidden one,
-- so the release can stop.
CREATE FUNCTION release_entities()
RETURNS TABLE (id uuid, type text, label text, origin_label text, sources text[], geom jsonb,
               geom_sources text[], geom_method text, position_source text,
               position_precision text, geom_osm boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  WITH shown AS (
    SELECT e.id, e.type, e.label, e.origin_label, e.geom,
           CASE WHEN e.geom IS NULL THEN NULL ELSE e.geom_method END AS geom_method,
           CASE WHEN e.attrs #>> '{position_precision,v}' IN ('exact', 'approximate')
                THEN e.attrs #>> '{position_precision,v}' END AS precision_word,
           ARRAY(SELECT s.id::text FROM unnest(e.sources) AS s(id)
                  WHERE EXISTS (SELECT 1 FROM public.export_document d WHERE d.id = s.id)
                  ORDER BY 1) AS sources,
           CASE WHEN e.geom IS NULL THEN '{}'::text[] ELSE ARRAY(
             SELECT DISTINCT s.id FROM unnest(coalesce(
               (SELECT array_agg(a.src) FROM public.entities x
                  CROSS JOIN LATERAL (
                    SELECT CASE WHEN u.op = 'create_entity' AND u.payload ? 'sources'
                                THEN ARRAY(SELECT jsonb_array_elements_text(u.payload->'sources'))
                                ELSE u.src::text[] END AS docs
                      FROM public.proposals u
                     WHERE u.status = 'accepted' AND u.payload ? 'geom'
                       AND ((u.op = 'update_entity' AND u.target_kind = 'entity'
                             AND u.target_id = x.id)
                            OR (u.op = 'create_entity' AND u.id = x.promoted_from))
                       AND public.ST_Equals(x.geom, public.ST_SetSRID(
                             public.ST_GeomFromGeoJSON(nullif(u.payload->'geom', 'null'::jsonb)), 4326))) AS g
                  CROSS JOIN LATERAL unnest(g.docs) AS a(src)
                 WHERE x.id = e.id),
               e.sources::text[])) AS s(id)) END AS geom_documents
      FROM api.entity e
  ), read AS (
    SELECT s.*,
           ARRAY(SELECT g.id FROM unnest(s.geom_documents) AS g(id)
                  WHERE EXISTS (SELECT 1 FROM public.export_document d WHERE d.id::text = g.id)
                  ORDER BY 1) AS geom_sources
      FROM shown s
  ), sourced AS (
    SELECT * FROM read WHERE cardinality(sources) > 0
  ), placed AS (
    SELECT s.*,
           CASE WHEN cardinality(s.geom_sources) > 0 THEN 'public'
                WHEN s.geom IS NOT NULL
                     AND NOT EXISTS (SELECT 1 FROM public.person_ref p WHERE p.id = s.id)
                THEN 'not_public' END AS position_source
      FROM read s
  )
  SELECT h.id, h.type, h.label, h.origin_label, h.sources,
         CASE WHEN h.position_source IS NOT NULL
              THEN public.ST_AsGeoJSON(public.ST_ForcePolygonCCW(public.ST_SetSRID(
                     public.ST_GeomFromGeoJSON(h.geom), 4326)), 6)::jsonb END,
         h.geom_sources,
         CASE WHEN h.position_source IS NOT NULL THEN h.geom_method END,
         h.position_source,
         CASE WHEN h.position_source = 'not_public' THEN h.precision_word END,
         EXISTS (SELECT 1 FROM public.documents d
                   LEFT JOIN public.document_provider v ON v.id = d.provider_id
                  WHERE d.id::text = ANY (h.geom_documents)
                    AND (v.id = 'osm' OR v.licence = 'odbl'
                         OR d.uri ~* 'openstreetmap\.org|overpass'))
    FROM placed h
   WHERE (h.type <> 'person'
          AND (cardinality(h.sources) > 0 OR h.position_source IS NOT NULL))
      OR (cardinality(h.sources) > 0
          AND EXISTS (SELECT 1 FROM api.relation r JOIN sourced t ON t.id = r.dst_id
                  WHERE r.type = 'designated_by' AND r.src_kind = 'entity'
                    AND r.dst_kind = 'entity' AND r.src_id = h.id AND t.type <> 'person'
                    AND EXISTS (SELECT 1 FROM public.export_document d
                                 WHERE d.id = ANY (r.sources))))
$$;

CREATE FUNCTION release_relations()
RETURNS TABLE (id uuid, type text, src_id uuid, dst_id uuid, valid_from date, valid_to date,
               origin_label text, sources text[])
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  WITH held AS (SELECT e.id FROM public.release_entities() e)
  SELECT r.id, r.type, r.src_id, r.dst_id, r.valid_from, r.valid_to, r.origin_label,
         ARRAY(SELECT s.id::text FROM unnest(r.sources) AS s(id)
                WHERE EXISTS (SELECT 1 FROM public.export_document d WHERE d.id = s.id)
                ORDER BY 1)
    FROM api.relation r
   WHERE r.src_kind = 'entity' AND r.dst_kind = 'entity'
     AND r.src_id IN (SELECT h.id FROM held h) AND r.dst_id IN (SELECT h.id FROM held h)
     AND EXISTS (SELECT 1 FROM public.export_document d WHERE d.id = ANY (r.sources))
$$;

-- The identifier of a value is the identifier of its element, a slash and the key, so it stays
-- the same from one release to the next while the value lives. `act_id` names the act that the
-- label and the passages come from.
--
-- A CITATION BELONGS TO AN ACT, AND NOT TO ONE VALUE OF THE ACT. So a value keeps the passages of
-- its act in a document that hold the value, compared in lower case on the letters and digits
-- alone. When no passage of that document holds it, the value keeps each passage of the act in
-- that document. A relation keeps each passage of its act, and of each accepted act that added a
-- source to it, in its documents.
CREATE FUNCTION release_claims()
RETURNS TABLE (claim_id text, subject_kind text, subject_id uuid, attribute text, value jsonb,
               origin_label text, sources text[], act_id uuid, passages jsonb)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  WITH ent AS (SELECT e.id FROM public.release_entities() e),
  rel AS (SELECT r.id FROM public.release_relations() r),
  claim AS (
    SELECT e.id::text || '/' || a.key AS claim_id, 'entity'::text AS subject_kind,
           e.id AS subject_id, a.key AS attribute, a.value->'v' AS value,
           e.attr_labels->>a.key AS origin_label, a.value->'src' AS src,
           public.value_act(e.id, a.key) AS act
      FROM api.entity e
     CROSS JOIN LATERAL jsonb_each(e.attrs) AS a(key, value)
     WHERE e.id IN (SELECT x.id FROM ent x)
    UNION ALL
    SELECT r.id::text || '/' || a.key, 'relation', r.id, a.key, a.value->'v',
           r.attr_labels->>a.key, a.value->'src',
           coalesce((SELECT u.id FROM public.proposals u
                      WHERE u.status = 'accepted' AND u.op = 'update_relation'
                        AND u.target_kind = 'relation' AND u.target_id = r.id
                        AND u.payload->'attrs' ? a.key
                      ORDER BY u.decided_at DESC, u.id DESC LIMIT 1),
                    r.promoted_from)
      FROM api.relation r
     CROSS JOIN LATERAL jsonb_each(r.attrs) AS a(key, value)
     -- The dates and the type of a relation have the rows below. A value with one of their keys
     -- would give a second claim with the same identifier, so it is not released.
     WHERE r.id IN (SELECT x.id FROM rel x) AND a.key NOT IN ('valid_from', 'valid_to', 'type')
    UNION ALL
    SELECT r.id::text, 'relation', r.id, NULL, NULL, r.origin_label, to_jsonb(r.sources),
           r.promoted_from
      FROM api.relation r
     WHERE r.id IN (SELECT x.id FROM rel x)
    UNION ALL
    -- An end date that a later act gave is a value of the relation, with the label, the documents
    -- and the passages of that act. The row keeps the label of the act that made it.
    SELECT r.id::text || '/valid_to', 'relation', r.id, 'valid_to', to_jsonb(r.valid_to::text),
           c.origin_label, to_jsonb(c.src), c.id
      FROM api.relation r
      JOIN api.proposal c ON c.target_id = r.id AND c.status = 'accepted'
                         AND c.op = 'update_relation' AND c.payload ? 'valid_to'
     WHERE r.id IN (SELECT x.id FROM rel x)
    UNION ALL
    -- A start date that a later act gave is a value of the relation in the same way, while the
    -- relation still starts on the day that the act gave.
    SELECT r.id::text || '/valid_from', 'relation', r.id, 'valid_from',
           to_jsonb(r.valid_from::text), c.origin_label, to_jsonb(c.src), c.id
      FROM api.relation r
      JOIN api.proposal c ON c.target_id = r.id AND c.status = 'accepted'
                         AND c.op = 'update_relation' AND c.payload ? 'valid_from'
                         AND (c.payload->>'valid_from')::date = r.valid_from
     WHERE r.id IN (SELECT x.id FROM rel x)
    UNION ALL
    -- A type change is a value of the relation in the same way (ADR 0023): the value is the
    -- current type, and the row keeps the label of the act that made it.
    SELECT r.id::text || '/type', 'relation', r.id, 'type', to_jsonb(r.type),
           c.origin_label, to_jsonb(c.src), c.id
      FROM api.relation r
      JOIN api.proposal c ON c.target_id = r.id AND c.status = 'accepted'
                         AND c.op = 'update_relation' AND c.payload ? 'type'
     WHERE r.id IN (SELECT x.id FROM rel x)
  ), kept AS (
    SELECT c.*,
           -- The claim of a relation also reads the accepted acts that added a source to it.
           CASE WHEN c.subject_kind = 'relation' AND c.attribute IS NULL
                THEN ARRAY[c.act] || ARRAY(SELECT u.id FROM public.proposals u
                                            WHERE u.status = 'accepted' AND u.op = 'update_relation'
                                              AND u.target_kind = 'relation'
                                              AND u.target_id = c.subject_id
                                              AND u.payload ? 'add_source')
                ELSE ARRAY[c.act] END AS acts,
           ARRAY(SELECT s.id FROM jsonb_array_elements_text(
                                    CASE jsonb_typeof(c.src) WHEN 'array' THEN c.src
                                         ELSE '[]'::jsonb END) AS s(id)
                  WHERE EXISTS (SELECT 1 FROM public.export_document d WHERE d.id = s.id)
                  ORDER BY 1) AS public_sources,
           CASE WHEN jsonb_typeof(c.value) IN ('string', 'number', 'boolean')
                THEN btrim(lower(regexp_replace(c.value #>> '{}', '[^[:alnum:]]+', ' ', 'g')))
           END AS words
      FROM claim c
  -- MATERIALIZED: if not, the planner runs cited_passages once for each claim, 25,000 times.
  ), passage AS MATERIALIZED (
    SELECT p.* FROM public.cited_passages(ARRAY(SELECT DISTINCT a FROM kept k, unnest(k.acts) AS a
                                                 WHERE cardinality(k.public_sources) > 0)) p
  ), matched AS (
    SELECT DISTINCT k.claim_id, p.doc_id, p.page, p.cited, p.modality, p.transcribed,
           coalesce(k.words <> '' AND strpos(
             ' ' || btrim(lower(regexp_replace(p.cited, '[^[:alnum:]]+', ' ', 'g'))) || ' ',
             ' ' || k.words || ' ') > 0, false) AS holds
      FROM kept k
     CROSS JOIN LATERAL unnest(k.acts) AS a(act)  -- an equal join, so the planner can hash it
      JOIN passage p ON p.claim_id = a.act AND p.doc_id = ANY (k.public_sources)
  ), chosen AS (
    SELECT m.*, bool_or(m.holds) OVER (PARTITION BY m.claim_id, m.doc_id) AS some_hold
      FROM matched m
  ), shown AS (
    SELECT p.claim_id,
           jsonb_agg(jsonb_build_object('document', p.doc_id, 'page', p.page, 'excerpt', p.cited,
                                        'modality', p.modality, 'transcribed', p.transcribed)
                     ORDER BY p.doc_id, p.page, p.cited) AS passages
      FROM chosen p
     WHERE p.holds OR NOT p.some_hold
     GROUP BY p.claim_id
  )
  SELECT k.claim_id, k.subject_kind, k.subject_id, k.attribute, k.value, k.origin_label,
         k.public_sources, k.act, coalesce(s.passages, '[]'::jsonb)
    FROM kept k
    LEFT JOIN shown s ON s.claim_id = k.claim_id
   WHERE cardinality(k.public_sources) > 0
$$;

-- Each document that a release can name, with its provider and the licence of its provider. A document with no
-- provider has none. The alignment matrix reads the regime of a designation from the provider.
CREATE FUNCTION release_documents()
RETURNS TABLE (id text, title text, uri text, retrieved_at date, licence text, provider text,
               doc_type text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  SELECT d.id::text, d.title, d.uri, d.retrieved_at, p.licence, p.id, d.doc_type
    FROM public.documents d
    LEFT JOIN public.document_provider p ON p.id = d.provider_id
   WHERE d.id IN (SELECT o.id FROM public.export_document o)
$$;

-- THE FIGURES OF A RELEASE (ADR 0030). Each figure of the newest edition for its key, with the same
-- licence filter as the public read. The function reads api.observation as its owner, and that view
-- shows the owner only the figures with an open licence, so a figure with a restricted licence is
-- not in a release. The view also hides a subject that the public read does not show.
-- A figure whose document is restricted is not in a release either.
CREATE FUNCTION release_observations()
RETURNS TABLE (id uuid, measure text, value numeric, unit text, period text, method text,
               publisher text, reporter text, partner text, product text, subject_id uuid,
               licence text, document_id text, page int, span_start int, span_end int)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  SELECT o.id, o.measure, o.value, o.unit, o.period, o.method, o.publisher, o.reporter, o.partner,
         o.product, o.subject_id, o.licence, o.document_id::text, o.page, o.span_start, o.span_end
    FROM api.observation o
   WHERE EXISTS (SELECT 1 FROM public.export_document d WHERE d.id = o.document_id)
$$;

-- THE LOG OF THE MERGES (M12): each merge and each undo, with its label, and the entity that each
-- absorbed identifier resolves to today. An undone merge resolves to nothing. A merge or an undo
-- that names a person is not in the release (PU1), and a row names only entities of the release.
CREATE FUNCTION release_merges()
RETURNS TABLE (act_id uuid, action text, decided_at timestamptz, absorbed_id uuid,
               survivor_id uuid, resolves_to uuid, origin_label text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  SELECT p.id,
         CASE p.op WHEN 'merge_entities' THEN 'merge' ELSE 'undo' END,
         p.decided_at,
         CASE p.op WHEN 'merge_entities' THEN p.names[1] ELSE p.target_id END,
         CASE p.op WHEN 'merge_entities' THEN p.target_id ELSE p.names[1] END,
         (SELECT a.survivor_id FROM public.entity_alias a WHERE a.merged_by = p.id),
         p.origin_label
    FROM api.proposal p
   WHERE p.status = 'accepted' AND p.op IN ('merge_entities', 'undo_merge')
     AND NOT EXISTS (SELECT 1 FROM public.person_ref r WHERE r.id IN (p.target_id, p.names[1]))
     -- A row names only entities of the release: the survivor of today of a merge that stands,
     -- or else both ends.
     AND CASE WHEN EXISTS (SELECT 1 FROM public.entity_alias a WHERE a.merged_by = p.id)
              THEN (SELECT a.survivor_id FROM public.entity_alias a WHERE a.merged_by = p.id)
                   IN (SELECT e.id FROM public.release_entities() e)
              ELSE p.target_id IN (SELECT e.id FROM public.release_entities() e)
                   AND p.names[1] IN (SELECT e.id FROM public.release_entities() e) END
$$;

-- THE NATO PAIR OF EACH CLAIM, from the act that a claim of a release names. The pair is the stored
-- pair of its fact (fact_mark): the digit of the fact (fact_digit) and the best letter among the
-- known authors of its support (fact_support), which is the list that the rules read. The two
-- marks are judged apart, and the table only puts them side by side. A claim with no digit, or
-- with no known author in its support, has no row. The release empties the queue of facts to
-- judge again first, and then only reads the stored value (#1609). A fact that is in the queue
-- in the snapshot of the read has a late pair, so the read stops with a serialization failure,
-- and the caller empties the queue and reads again.
CREATE FUNCTION nato_pair(p_acts uuid[])
RETURNS TABLE (act uuid, letter char(1), digit smallint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.proposals p
               JOIN public.fact_mark_stale s ON s.claim_key = p.claim_key
              WHERE p.id = ANY (p_acts)) THEN
    RAISE EXCEPTION 'a write changed a NATO pair after the queue was emptied: read again'
      USING ERRCODE = 'serialization_failure';
  END IF;
  RETURN QUERY
  SELECT p.id, m.letter, m.digit
    FROM public.proposals p JOIN public.fact_mark m ON m.claim_key = p.claim_key
   WHERE p.id = ANY (p_acts);
END $$;

-- THE STORED NATO PAIR FOLLOWS EACH CHANGE OF ITS INPUTS. After each statement that changes a
-- table that fact_digit or fact_support reads, this trigger finds the facts that the changed rows
-- touch, and adds them to the queue of facts to judge again (fact_mark_stale, migration 0113). It
-- takes no lock and judges nothing, so a write stays fast. The inputs are:
--   proposals             the acts of the fact; and a pending act gives a conflict (digit 4) to
--                         each fact with an act of the same value target;
--   act_check, citation   the acts that they name;
--   documents             the citations of a document whose address changes (its site);
--   author, reference_approval, author_name, author_name_decision
--                         the acts whose originator is a name of the author;
--   parameter             the run of shared words: each fact.
-- document_text is no input: a citation needs its page first, and no code changes a page. A
-- table of transition rows exists only for its own event, so each branch reads it only then.
-- No role holds this step.
CREATE OR REPLACE FUNCTION fact_mark_after() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_keys    text[] := '{}';
  v_targets text[] := '{}';
  v_acts    uuid[] := '{}';
  v_authors uuid[] := '{}';
  v_names   text[] := '{}';
  v_part    text[];
  v_more    text[];
  v_ids     uuid[];
BEGIN
  CASE TG_TABLE_NAME
  WHEN 'proposals' THEN
    IF TG_OP <> 'DELETE' THEN
      SELECT coalesce(array_agg(n.claim_key), '{}'),
             coalesce(array_agg(public.value_target(n.op, n.claim_key, n.target_id))
                        FILTER (WHERE n.status = 'pending'), '{}')
        INTO v_part, v_more FROM new_rows n;
      v_keys := v_keys || v_part; v_targets := v_targets || v_more;
    END IF;
    IF TG_OP <> 'INSERT' THEN
      SELECT coalesce(array_agg(o.claim_key), '{}'),
             coalesce(array_agg(public.value_target(o.op, o.claim_key, o.target_id))
                        FILTER (WHERE o.status = 'pending'), '{}')
        INTO v_part, v_more FROM old_rows o;
      v_keys := v_keys || v_part; v_targets := v_targets || v_more;
    END IF;
    v_targets := ARRAY(SELECT DISTINCT t FROM unnest(v_targets) AS t WHERE t IS NOT NULL);
    -- The facts with an act of one of these value targets (value_target): a new entity has its
    -- own claim key as target, and a change of attributes the claim key of the element it names.
    v_keys := v_keys || v_targets || ARRAY(
      SELECT a.claim_key FROM public.proposals a
       WHERE a.op = 'update_attrs'
         AND a.target_id IN (SELECT p.id FROM public.proposals p WHERE p.claim_key = ANY (v_targets))
      UNION ALL
      SELECT a.claim_key FROM public.proposals a
       WHERE a.op = 'update_attrs'
         AND a.target_id = ANY (ARRAY(SELECT t::uuid FROM unnest(v_targets) AS t
                                       WHERE pg_input_is_valid(t, 'uuid'))));
  WHEN 'act_check' THEN
    IF TG_OP <> 'DELETE' THEN
      v_acts := v_acts || ARRAY(SELECT n.proposal_id FROM new_rows n);
    END IF;
    IF TG_OP <> 'INSERT' THEN
      v_acts := v_acts || ARRAY(SELECT o.proposal_id FROM old_rows o);
    END IF;
  WHEN 'citation' THEN
    IF TG_OP <> 'DELETE' THEN
      v_acts := v_acts || ARRAY(SELECT n.claim_id FROM new_rows n);
    END IF;
    IF TG_OP <> 'INSERT' THEN
      v_acts := v_acts || ARRAY(SELECT o.claim_id FROM old_rows o);
    END IF;
  WHEN 'documents' THEN
    v_acts := ARRAY(SELECT c.claim_id FROM new_rows n JOIN old_rows o ON o.id = n.id
                      JOIN public.citation c ON c.doc_id = n.id
                     WHERE n.uri IS DISTINCT FROM o.uri);
  WHEN 'author' THEN
    -- A new author has no name yet, and its names come through author_name. An update counts only
    -- when it changes a column that the pair reads.
    IF TG_OP = 'UPDATE' THEN
      v_authors := ARRAY(SELECT n.id FROM new_rows n JOIN old_rows o ON o.id = n.id
                          WHERE (n.letter, n.party, n.controller, n.reference_set, n.name_key)
                                IS DISTINCT FROM (o.letter, o.party, o.controller, o.reference_set,
                                                  o.name_key));
    ELSIF TG_OP = 'DELETE' THEN
      v_authors := ARRAY(SELECT o.id FROM old_rows o);
    END IF;
  WHEN 'reference_approval' THEN
    IF TG_OP <> 'DELETE' THEN
      v_authors := v_authors || ARRAY(SELECT n.author_id FROM new_rows n);
    END IF;
    IF TG_OP <> 'INSERT' THEN
      v_authors := v_authors || ARRAY(SELECT o.author_id FROM old_rows o);
    END IF;
  WHEN 'author_name', 'author_name_decision' THEN
    IF TG_OP <> 'DELETE' THEN v_names := v_names || ARRAY(SELECT n.name_key FROM new_rows n); END IF;
    IF TG_OP <> 'INSERT' THEN v_names := v_names || ARRAY(SELECT o.name_key FROM old_rows o); END IF;
  WHEN 'parameter' THEN
    IF TG_OP <> 'DELETE' THEN v_part := ARRAY(SELECT n.key FROM new_rows n); END IF;
    IF TG_OP <> 'INSERT' THEN v_part := coalesce(v_part, '{}') || ARRAY(SELECT o.key FROM old_rows o); END IF;
    IF 'independence_shared_run_words' = ANY (v_part) THEN
      INSERT INTO public.fact_mark_stale (claim_key)
      SELECT DISTINCT p.claim_key FROM public.proposals p
       WHERE p.claim_key IS NOT NULL AND p.originator IS NOT NULL AND p.status <> 'rejected';
    END IF;
    RETURN NULL;
  END CASE;

  v_names := v_names || ARRAY(SELECT n.name_key FROM public.author_name n
                               WHERE n.author_id = ANY (v_authors));
  v_ids := ARRAY(SELECT DISTINCT a FROM unnest(v_acts) AS a);
  v_keys := v_keys
    || ARRAY(SELECT p.claim_key FROM public.proposals p WHERE p.id = ANY (v_ids))
    || ARRAY(SELECT p.claim_key FROM public.proposals p
              WHERE p.originator IS NOT NULL AND public.name_key(p.originator) = ANY (v_names));
  INSERT INTO public.fact_mark_stale (claim_key)
  SELECT DISTINCT k FROM unnest(v_keys) AS k WHERE k IS NOT NULL;
  RETURN NULL;
END $$;

-- The disclaimer of the dataset, which each file of a release holds (PU1).
CREATE FUNCTION release_disclaimer() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp SET jit = off AS $$
  SELECT d.disclaimer FROM api.dataset d
$$;

RESET ROLE;
