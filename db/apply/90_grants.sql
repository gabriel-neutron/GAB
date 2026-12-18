-- =============================================================================================
-- 90 — the perimeter                                                              RE-RUNNABLE
--
-- INVARIANT 5 LIVES IN THIS FILE. Nothing enters entities or relations without the explicit
-- promotion of a proposal, and the tier is a privilege boundary the writing role cannot cross.
--
-- The whole perimeter is in one file so that #43 can enumerate it. A column grant does not
-- supersede a table grant, it ADDS to it, and information_schema.table_privileges cannot tell
-- the two apart — measured on #16.
-- =============================================================================================

SET ROLE gabriel_owner;

-- Schema `public` grants USAGE to PUBLIC by default, and a revoke against one role does not
-- remove a privilege held through PUBLIC.
REVOKE USAGE ON SCHEMA public FROM PUBLIC;
REVOKE ALL   ON SCHEMA public FROM gabriel_read;
GRANT  USAGE ON SCHEMA public TO gabriel_app, gabriel_agent, gabriel_research, gabriel_checker;

REVOKE ALL ON ALL TABLES    IN SCHEMA public
  FROM PUBLIC, gabriel_app, gabriel_agent, gabriel_research, gabriel_read, gabriel_checker;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public
  FROM PUBLIC, gabriel_app, gabriel_agent, gabriel_research, gabriel_read, gabriel_checker;

-- External constraint: no blanket function revoke runs here. PostGIS is in public, and as the
-- superuser the revoke stops the map read. A default privilege of gabriel_owner, set for every
-- schema, takes EXECUTE from PUBLIC on each function that gabriel_owner creates.

-- External constraint: `REVOKE ALL ON ALL TABLES` is a snapshot and reaches no later table, so
-- "no role writes a table" holds for the tables granted below and NOT for a table nobody
-- has written.
-- Audit arm 4 proves that the list is still complete after the next migration.
GRANT SELECT ON documents, document_provider, entity_type, relation_type, proposals, entities,
  relations, jobs TO gabriel_app;
GRANT SELECT ON documents, document_provider, entity_type, relation_type, entities, relations
  TO gabriel_agent;
-- THE TEXT OF A LEAD IS PRIVATE, ALSO FROM THE WORKER. The worker reads the text of the lead that it
-- claims through the claim door, so its read of the queue leaves out the text and its author. A
-- process that reads untrusted web content then cannot read the other leads of the operator.
GRANT SELECT (id, document_id, kind, status, failure_reason, claimed_by, claimed_at, created_at,
  updated_at, finished_at, text_set) ON jobs TO gabriel_agent;

-- THE RESEARCH ROLE READS WHAT THE READ TOOLS NEED, and no more. It holds no grant on the table
-- `jobs`. The status of the jobs of one document reaches it through api.job, which hides every
-- column that a tool has no use for.
GRANT SELECT ON documents, document_provider, entity_type, relation_type, entities, relations
  TO gabriel_research;

-- THE REASON AND THE NOTE OF A REJECTION, AND THE REASON OF AN AI REVIEWER, ARE PRIVATE. They can
-- name a party or quote a page, and a machine role reads untrusted text, so the two machine roles
-- read every column of an act except these three. The research AI reads them only through the
-- read of the review, as an AI reviewer. A new column of the table needs its own line here.
GRANT SELECT (id, op, target_kind, target_id, payload, src, names, prior_value, dissent,
  author_role, xact, status, created_at, decided_at, decided_by, model_call_id, act_digest,
  originator, batch_id, dissent_reason, unit_id, proposer, decided_as, claim_key,
  decision_origin, found_by) ON proposals
  TO gabriel_agent, gabriel_research;

-- THE TEXT OF A DOCUMENT IS PRIVATE. Both roles that read a document read its text, and
-- gabriel_read holds no grant and no view of it, because the licence of a source may be unknown.
GRANT SELECT ON document_text TO gabriel_app, gabriel_agent, gabriel_research;
REVOKE ALL ON FUNCTION newest_text_extractor(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION newest_text_extractor(text) TO gabriel_app, gabriel_agent, gabriel_research;
-- The vectors of the passages are derived from this private text, so the same three roles read
-- them. One door writes them, and the worker holds it.
GRANT SELECT ON document_vector TO gabriel_app, gabriel_agent, gabriel_research;
REVOKE ALL ON FUNCTION put_document_vectors(text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION put_document_vectors(text,text,jsonb) TO gabriel_agent;
-- The words of the passages are derived from the same private text, so the same rules apply.
GRANT SELECT ON document_words TO gabriel_app, gabriel_agent, gabriel_research;
REVOKE ALL ON FUNCTION put_document_words(text,text,int,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION put_document_words(text,text,int,int) TO gabriel_agent;
-- The images of a strike: one door writes them, and the worker holds it. The release reads them
-- as gabriel_app, and the worker reads them back in its tests.
GRANT SELECT ON event_image TO gabriel_app, gabriel_agent;
REVOKE ALL ON FUNCTION put_event_image(uuid,text,text,text,date,real,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION put_event_image(uuid,text,text,text,date,real,text,text) TO gabriel_agent;
-- The dry join of a mapping reads the text set that the mapping job read.
GRANT EXECUTE ON FUNCTION mapping_text_set(uuid) TO gabriel_agent;
-- The load finds an entity by the name rule of the record, and the index on name_key serves it.
GRANT EXECUTE ON FUNCTION name_key(text) TO gabriel_agent;

-- THE CITED PASSAGE IS PRIVATE FOR THE SAME REASON. The writer reads it for the review card as
-- gabriel_app. No view of the read API shows it.
GRANT SELECT ON citation TO gabriel_app;

-- THE HISTORY OF THE TITLE OF A DOCUMENT. The title is public, and the reason of an AI reviewer
-- is not: the research AI reads its own reasons in the read of the review, so only the operator
-- reads the whole row. No role writes the table: the title doors write it.
GRANT SELECT ON document_title_change TO gabriel_app;
GRANT SELECT (id, document_id, before, after, decided_by, origin, decided_at)
  ON document_title_change TO gabriel_research;

-- THE REASON OF A DISPUTE (proposals.dissent_reason) IS A COLUMN OF A TABLE THAT THE MACHINE ROLES
-- READ. It holds only the values of the act and the words of the checker on a passage, and both
-- machine roles already read the text of that passage. gabriel_read holds no grant on the table,
-- and no view of the read API shows the column.

-- The doors, and nothing else.
REVOKE ALL ON FUNCTION put_document(text,text,text,text,text,text,text,text,date,text,numeric,text)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION propose_change(text,jsonb,text[],text,uuid,uuid[],boolean,uuid)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION propose_batch(jsonb)        FROM PUBLIC;
REVOKE ALL ON FUNCTION record_model_call(text,text,text,text,text,int,text,uuid,text,int,int)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_proposal(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_proposal_as(uuid,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION pending_unit(uuid)          FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_needs(uuid)            FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_waits_for(uuid)        FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_faults(uuid[])        FROM PUBLIC;
REVOKE ALL ON FUNCTION place_gap_said(geometry,geometry,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION parent_link(uuid,boolean)   FROM PUBLIC;
REVOKE ALL ON FUNCTION parent_of(uuid)             FROM PUBLIC;
REVOKE ALL ON FUNCTION dispute_said(text)          FROM PUBLIC;
REVOKE ALL ON FUNCTION end_was_rejected(text,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION joined_unit(public.proposals,public.proposals,uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION group_subject(uuid)         FROM PUBLIC;
REVOKE ALL ON FUNCTION queue_groups()              FROM PUBLIC;
REVOKE ALL ON FUNCTION rejection_note(text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION write_unit_as(uuid,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION promote_unit(uuid,text)     FROM PUBLIC;
REVOKE ALL ON FUNCTION promote_unit_as(uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION decision_said(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_unit(uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION merge_waiting_act(uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_unit_as(uuid,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_relation(uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_relation_as(uuid,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_decision(text,uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_promote_unit(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_reject_unit(uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_reject_relation(uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION join_unit_as(uuid,uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_join_unit(uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION waiting_lane_said() FROM PUBLIC;
REVOKE ALL ON FUNCTION refuse_waiting_lane(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION remove_accepted_act(uuid,uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION put_review_citation(uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION check_review_citation(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION joined_entity(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION review_why(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_remove_act(uuid,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_join_entities(uuid,uuid,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_remove_value(uuid,text,jsonb,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_rename_entity(uuid,text,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_retype_entity(uuid,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_remove_source(uuid,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_retitle_document(text,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION change_document_title(text,text,text,text,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION list_without(jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION relation_value_act(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION relation_doc_cited(uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION promote_group(uuid,uuid[],text) FROM PUBLIC;
REVOKE ALL ON FUNCTION promote_group_as(uuid,uuid[],text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ai_promote_group(uuid,uuid[],text) FROM PUBLIC;
REVOKE ALL ON FUNCTION sign_change(text,text,jsonb,text[],text,uuid,uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION merge_entities(text,uuid,uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION undo_merge(text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION merge_entity(uuid,uuid,uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION restore_entity(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION value_act(uuid,text)      FROM PUBLIC;
REVOKE ALL ON FUNCTION claim_job()                 FROM PUBLIC;
REVOKE ALL ON FUNCTION propose_mapping(text,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION enqueue_mapped_load(text,text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION put_load_report(uuid,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION put_observations(uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION area_of(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION table_record(text,boolean,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION uri_host(text)              FROM PUBLIC;
REVOKE ALL ON FUNCTION requeue_running_jobs()      FROM PUBLIC;
REVOKE ALL ON FUNCTION requeue_failed_ratings()    FROM PUBLIC;
REVOKE ALL ON FUNCTION fail_job(uuid,text)         FROM PUBLIC;
REVOKE ALL ON FUNCTION enqueue_job(text,text,text)  FROM PUBLIC;
REVOKE ALL ON FUNCTION complete_job(uuid,int,int,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION refused_parts_said(int,text)   FROM PUBLIC;
REVOKE ALL ON FUNCTION start_lead(text)            FROM PUBLIC;
REVOKE ALL ON FUNCTION record_lead_document(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION record_nothing_found(uuid,text,text[],text,text,text,date,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION lead_jobs()                 FROM PUBLIC;
REVOKE ALL ON FUNCTION runner_settings()           FROM PUBLIC;
REVOKE ALL ON FUNCTION set_entity_layout(jsonb)    FROM PUBLIC;
REVOKE ALL ON FUNCTION author_append_only_fn()     FROM PUBLIC;
REVOKE ALL ON FUNCTION author_of(text)             FROM PUBLIC;
REVOKE ALL ON FUNCTION held_name(text)               FROM PUBLIC;
REVOKE ALL ON FUNCTION new_author(text,text,text,text,text[],text,boolean,boolean,text[])
  FROM PUBLIC;
REVOKE ALL ON FUNCTION store_author_letter(text,text,text,text,text[],text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_reference_author(text,text,text,text,text[],text,boolean,text[])
  FROM PUBLIC;
REVOKE ALL ON FUNCTION store_reference_sites(text,text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_reference_scope(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION join_author_name(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION name_joins_no_author(text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION name_row(text)              FROM PUBLIC;
REVOKE ALL ON FUNCTION lock_name(text)             FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_state(uuid)            FROM PUBLIC;
REVOKE ALL ON FUNCTION units_of_name(text)         FROM PUBLIC;
REVOKE ALL ON FUNCTION author_names_waiting()      FROM PUBLIC;
REVOKE ALL ON FUNCTION imo_duplicate_pairs()       FROM PUBLIC;
REVOKE ALL ON FUNCTION entity_today(uuid)          FROM PUBLIC;
REVOKE ALL ON FUNCTION name_candidates_today()     FROM PUBLIC;
REVOKE ALL ON FUNCTION name_candidates()           FROM PUBLIC;
REVOKE ALL ON FUNCTION store_name_candidates(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION name_candidate_rows(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirm_name_candidate(text,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION refuse_name_candidate(text,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION name_candidate_counts()     FROM PUBLIC;
REVOKE ALL ON FUNCTION decide_author_name(text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION move_author_name(text,text)  FROM PUBLIC;
REVOKE ALL ON FUNCTION rerate_author_name(text)    FROM PUBLIC;
REVOKE ALL ON FUNCTION author_names_dry_run()      FROM PUBLIC;
REVOKE ALL ON FUNCTION letter_of(text)             FROM PUBLIC, gabriel_app;
REVOKE ALL ON FUNCTION approve_reference_set()     FROM PUBLIC;
REVOKE ALL ON FUNCTION approve_reference_dataset(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION act_reference_dataset(uuid)  FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_reference_dataset(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION mapping_text_set(uuid)      FROM PUBLIC;
REVOKE ALL ON FUNCTION earlier_editions(uuid)      FROM PUBLIC;
REVOKE ALL ON FUNCTION text_set_shape(text)        FROM PUBLIC;
REVOKE ALL ON FUNCTION reference_set()             FROM PUBLIC;
REVOKE ALL ON FUNCTION rating_context(text)        FROM PUBLIC;
REVOKE ALL ON FUNCTION enqueue_author_rating()     FROM PUBLIC;
REVOKE ALL ON FUNCTION site_of(text)               FROM PUBLIC;
REVOKE ALL ON FUNCTION on_site_of(text,text[])     FROM PUBLIC;
REVOKE ALL ON FUNCTION passage_words(text,text,int,int,int) FROM PUBLIC;
REVOKE ALL ON FUNCTION passages_share_run(text[],text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION citation_source(uuid)       FROM PUBLIC;
REVOKE ALL ON FUNCTION citation_party(uuid)        FROM PUBLIC;
REVOKE ALL ON FUNCTION citation_words(uuid)        FROM PUBLIC;
REVOKE ALL ON FUNCTION citations_independent(uuid,uuid) FROM PUBLIC, gabriel_app;
REVOKE ALL ON FUNCTION record_act_check(uuid,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION record_research_check(uuid,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_act_check(uuid,text,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION value_target(text,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION fact_digit(text)            FROM PUBLIC, gabriel_app;
REVOKE ALL ON FUNCTION fact_support(text)          FROM PUBLIC;
REVOKE ALL ON FUNCTION own_record_types()          FROM PUBLIC;
REVOKE ALL ON FUNCTION act_relation_type(uuid)      FROM PUBLIC;
REVOKE ALL ON FUNCTION own_record_act(uuid)         FROM PUBLIC;
REVOKE ALL ON FUNCTION eu_consolidated_text(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION issuer_report_fault(text,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION self_report_types()          FROM PUBLIC;
REVOKE ALL ON FUNCTION end_entity(text)             FROM PUBLIC;
REVOKE ALL ON FUNCTION act_about_issuer(uuid,uuid)  FROM PUBLIC;
REVOKE ALL ON FUNCTION act_self_report(uuid,date)   FROM PUBLIC;
REVOKE ALL ON FUNCTION fact_self_report(text)       FROM PUBLIC;
REVOKE ALL ON FUNCTION press_page(text,text)        FROM PUBLIC;
REVOKE ALL ON FUNCTION release_figure(jsonb)        FROM PUBLIC;
REVOKE ALL ON FUNCTION release_act_fits(uuid,uuid,date) FROM PUBLIC;
REVOKE ALL ON FUNCTION act_own_release(uuid,date)   FROM PUBLIC;
REVOKE ALL ON FUNCTION fact_own_release(text)       FROM PUBLIC;
REVOKE ALL ON FUNCTION website_host(jsonb)          FROM PUBLIC;
REVOKE ALL ON FUNCTION shared_disclosure_host(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION company_report_page(text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION author_is_entity(uuid,uuid)  FROM PUBLIC;
REVOKE ALL ON FUNCTION citation_names_host(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION act_own_website(uuid)        FROM PUBLIC;
REVOKE ALL ON FUNCTION fact_own_website(text)       FROM PUBLIC;
REVOKE ALL ON FUNCTION declare_issuer_report(text,uuid,text,date,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION fact_is_strong(text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION units_of_author(uuid)       FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_rule(uuid)             FROM PUBLIC, gabriel_app;
REVOKE ALL ON FUNCTION unit_doubt_cause(uuid)      FROM PUBLIC;
REVOKE ALL ON FUNCTION rule_before_sources(uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION rule_of_faults(uuid,jsonb)  FROM PUBLIC;
REVOKE ALL ON FUNCTION unit_said(uuid,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_rules(uuid)           FROM PUBLIC;
REVOKE ALL ON FUNCTION run_rules(uuid[])           FROM PUBLIC;
REVOKE ALL ON FUNCTION units_of_job(uuid)          FROM PUBLIC;
REVOKE ALL ON FUNCTION start_deepening(uuid)       FROM PUBLIC;
REVOKE ALL ON FUNCTION rejected_after_search(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION rerun_on_budget()           FROM PUBLIC;

REVOKE ALL ON FUNCTION release_entities()       FROM PUBLIC;
REVOKE ALL ON FUNCTION release_relations()      FROM PUBLIC;
REVOKE ALL ON FUNCTION release_claims()         FROM PUBLIC;
REVOKE ALL ON FUNCTION release_documents()      FROM PUBLIC;
REVOKE ALL ON FUNCTION release_disclaimer()     FROM PUBLIC;
REVOKE ALL ON FUNCTION release_merges()         FROM PUBLIC;
REVOKE ALL ON FUNCTION release_observations()   FROM PUBLIC;
REVOKE ALL ON FUNCTION nato_pair(uuid[])        FROM PUBLIC;
REVOKE ALL ON FUNCTION fact_mark_after()        FROM PUBLIC;
REVOKE ALL ON FUNCTION refresh_fact_mark(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION refresh_stale_fact_marks(int) FROM PUBLIC;

REVOKE ALL ON FUNCTION put_document_text(text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_document_uri(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION correct_document_title(text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_document_type(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_geolocation_method(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION put_fetched_document(text,text,text,text,text,text,date,text,text,text)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_document_provider(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_document_archive(text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_document_trace(text,text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION fill_document_restricted(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION document_level(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION document_restricted(text) FROM PUBLIC;

-- THE TIER IS HELD BY NO ROLE. The owner of a view does not lend EXECUTE on a function that the
-- view calls, so the reader role of an export gets the grant together with that export.
REVOKE ALL ON FUNCTION document_tier(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION put_document_text(text,jsonb,text)
  TO gabriel_app, gabriel_agent, gabriel_research;

-- THE FETCHED-DOCUMENT DOOR IS HELD BY THE TWO MACHINE ROLES, AND NOT BY THE OPERATOR, who holds
-- the wider put_document. It writes `url` and `api` rows with their bytes and nothing else.
GRANT EXECUTE ON FUNCTION put_fetched_document(text,text,text,text,text,text,date,text,text,text)
  TO gabriel_agent, gabriel_research;
-- THE PROVIDER OF A KNOWN OFFICIAL FILE goes with the fetched-document door.
GRANT EXECUTE ON FUNCTION fill_document_provider(text,text) TO gabriel_agent, gabriel_research;
-- THE LEVEL AND THE CLASS OF A DOCUMENT go with the fetched-document door.
GRANT EXECUTE ON FUNCTION fill_document_restricted(text) TO gabriel_agent, gabriel_research;
GRANT EXECUTE ON FUNCTION document_level(text) TO gabriel_agent, gabriel_research;
-- The node audit reads the level of each cited document as the operator role, on the PC. The
-- operator role reads each column of the document and of its text already, so the level is no
-- new read.
GRANT EXECUTE ON FUNCTION document_level(text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION document_restricted(text) TO gabriel_agent, gabriel_research;
-- THE ARCHIVE THAT HELD A FILE goes with the fetched-document door too.
GRANT EXECUTE ON FUNCTION fill_document_archive(text,text,text) TO gabriel_agent, gabriel_research;
-- HOW A FETCHED DOCUMENT WAS READ goes with the fetched-document door too.
GRANT EXECUTE ON FUNCTION fill_document_trace(text,text,boolean) TO gabriel_agent, gabriel_research;
GRANT EXECUTE ON FUNCTION put_document(text,text,text,text,text,text,text,text,date,text,numeric,text)
  TO gabriel_app;
-- THE ADDRESS OF A KNOWN UPLOAD goes with the upload door, so only the operator holds it.
GRANT EXECUTE ON FUNCTION fill_document_uri(text,text) TO gabriel_app;
-- THE CORRECTED TITLE OF A DOCUMENT THAT IS READ AGAIN is the operator's: the command runs as
-- gabriel_app, on the local record.
GRANT EXECUTE ON FUNCTION correct_document_title(text,text,text) TO gabriel_app;
-- THE TYPE OF A STORED DOCUMENT is filled by the same command, so it is the operator's too.
GRANT EXECUTE ON FUNCTION fill_document_type(text,text) TO gabriel_app;
-- THE METHOD OF A STORED PLACE is filled by a command of the operator too.
GRANT EXECUTE ON FUNCTION fill_geolocation_method(uuid,text) TO gabriel_app;
-- ONE PROPOSE DOOR FOR EACH SIDE. The operator proposes through the writer. A machine proposes a
-- batch with a citation for each act, and it has no door that writes an act with no citation.
GRANT EXECUTE ON FUNCTION propose_change(text,jsonb,text[],text,uuid,uuid[],boolean,uuid)
  TO gabriel_app;
GRANT EXECUTE ON FUNCTION propose_batch(jsonb) TO gabriel_agent, gabriel_research;
-- THE DECISION ON A UNIT, OR ON ONE RELATION OF IT. Only the operator holds it: that grant is
-- the rule "a machine proposes, only the operator promotes".
GRANT EXECUTE ON FUNCTION promote_unit(uuid,text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION decision_said(uuid,uuid) TO gabriel_app;
GRANT EXECUTE ON FUNCTION reject_unit(uuid,text,text,text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION merge_waiting_act(uuid,uuid,text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION reject_relation(uuid,text,text,text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION promote_group(uuid,uuid[],text) TO gabriel_app;
-- THE DECISIONS OF AN AI REVIEWER. The research role holds doors of its own, and no door of
-- the operator. Each one records the origin "decided by an AI reviewer" and the reason that the AI
-- gives, so a decision of the AI never reads as a rule or as a decision of the operator. The
-- research role holds no step of the rules, so it cannot decide in place of a rule.
GRANT EXECUTE ON FUNCTION ai_promote_unit(uuid,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_reject_unit(uuid,text,text,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_reject_relation(uuid,text,text,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_join_unit(uuid,uuid,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_promote_group(uuid,uuid[],text) TO gabriel_research;
-- An AI reviewer removes an accepted act and joins two entities of one thing, each with a reason
-- and a cited passage (ADR 0035). An undo of a join stays with the operator.
GRANT EXECUTE ON FUNCTION ai_remove_act(uuid,jsonb,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_join_entities(uuid,uuid,jsonb,text) TO gabriel_research;
-- THE CORRECTIONS OF AN AI REVIEWER (ADR 0038): a value of a list, a name, a source, a title.
GRANT EXECUTE ON FUNCTION ai_remove_value(uuid,text,jsonb,jsonb,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_rename_entity(uuid,text,text,jsonb,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_retype_entity(uuid,text,jsonb,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION declare_issuer_report(text,uuid,text,date,jsonb)
  TO gabriel_research, gabriel_app;
GRANT EXECUTE ON FUNCTION ai_remove_source(uuid,text,jsonb,text) TO gabriel_research;
GRANT EXECUTE ON FUNCTION ai_retitle_document(text,text,jsonb,text) TO gabriel_research;
-- The act of the operator, proposed and promoted in one transaction. A machine role holds no
-- grant on it, as it holds none on the promotion.
GRANT EXECUTE ON FUNCTION sign_change(text,text,jsonb,text[],text,uuid,uuid[]) TO gabriel_app;
-- A merge and its undo are judgements of the operator on identity (M12). A machine role holds
-- neither door.
GRANT EXECUTE ON FUNCTION merge_entities(text,uuid,uuid,boolean) TO gabriel_app;
GRANT EXECUTE ON FUNCTION undo_merge(text,uuid) TO gabriel_app;
-- The pairs of vessels to merge are a list of the review page, which only the operator opens.
GRANT EXECUTE ON FUNCTION imo_duplicate_pairs()    TO gabriel_app;
-- THE MERGE CANDIDATES ACROSS TWO SCRIPTS ARE A JUDGEMENT OF THE OPERATOR ON IDENTITY. The command
-- that finds them runs as the operator role, and the review page confirms or refuses each pair. No
-- machine role reads or writes a pair. The release reads the three counts as the operator role.
GRANT EXECUTE ON FUNCTION name_candidates(), store_name_candidates(jsonb),
  confirm_name_candidate(text,uuid,uuid), refuse_name_candidate(text,uuid,uuid),
  name_candidate_counts()
  TO gabriel_app;

-- THE LAYOUT DOOR IS HELD BY THE WORKER, AND THE WORKER HOLDS THE NARROWER SECRET. The layout
-- run reads the graph and writes a drawing of it; it signs nothing and it proposes nothing. The
-- process that runs it is the worker, and the worker's secret is gabriel_agent: the one that
-- cannot sign as the operator. This door reaches entity_layout alone, which carries no evidence,
-- so it opens nothing of the evidentiary layer.
GRANT EXECUTE ON FUNCTION set_entity_layout(jsonb) TO gabriel_agent;

-- THE CALL RECORD IS gabriel_agent AND gabriel_checker. Only the process that asked the model
-- knows what it asked: the worker, or the MCP server that asks the checker of a research batch.
-- The server writes the record through the checker role, whose password the research AI does not
-- hold. The door writes model_call and nothing else.
GRANT EXECUTE ON FUNCTION record_model_call(text,text,text,text,text,int,text,uuid,text,int,int)
  TO gabriel_agent, gabriel_checker;

GRANT EXECUTE ON FUNCTION claim_job()              TO gabriel_agent;

-- THE THREE DOORS OF A MAPPED FILE ARE gabriel_agent ALONE. The mapper proposes the mapping of a
-- table, or queues the load of a file under a mapping that the operator already promoted. The
-- loader stores the report of the rows it excluded. None of them writes the graph.
GRANT EXECUTE ON FUNCTION propose_mapping(text,jsonb,uuid) TO gabriel_agent;
GRANT EXECUTE ON FUNCTION enqueue_mapped_load(text,text,boolean)   TO gabriel_agent;
GRANT EXECUTE ON FUNCTION put_load_report(uuid,text,text,text,text) TO gabriel_agent;
-- The loader writes the figures of a promoted observation mapping (ADR 0030).
GRANT EXECUTE ON FUNCTION put_observations(uuid,jsonb) TO gabriel_agent;
GRANT EXECUTE ON FUNCTION area_of(text,text) TO gabriel_agent;
-- The loader reads the earlier editions of its table, to report each link that the new edition no
-- longer gives.
GRANT EXECUTE ON FUNCTION earlier_editions(uuid)   TO gabriel_agent;
GRANT EXECUTE ON FUNCTION requeue_running_jobs()   TO gabriel_agent;
GRANT EXECUTE ON FUNCTION fail_job(uuid,text)      TO gabriel_agent;
GRANT EXECUTE ON FUNCTION enqueue_job(text,text,text)
  TO gabriel_app, gabriel_agent, gabriel_research;
GRANT EXECUTE ON FUNCTION complete_job(uuid,int,int,text,text) TO gabriel_agent;

-- A LEAD IS STARTED BY THE OPERATOR OR BY THE RESEARCH AI, AND NEVER BY THE WORKER. The agent that
-- runs a lead starts no lead of its own, so the worker role holds no grant on the start. It
-- records the documents of the lead that it runs. The operator and the research AI read the
-- leads, and the worker does not.
GRANT EXECUTE ON FUNCTION start_lead(text)         TO gabriel_app, gabriel_research;
GRANT EXECUTE ON FUNCTION record_lead_document(uuid,text) TO gabriel_agent;
GRANT EXECUTE ON FUNCTION lead_jobs()              TO gabriel_app, gabriel_research;

-- A SEARCH THAT FOUND NOTHING IS RECORDED BY THE RESEARCH AI OR THE OPERATOR (ADR 0040).
GRANT EXECUTE ON FUNCTION record_nothing_found(uuid,text,text[],text,text,text,date,text)
  TO gabriel_app, gabriel_research;

-- THE QUEUE OF THE REVIEW IS gabriel_app AND gabriel_research. It holds the cited passages, the
-- reason of each dispute and the reason and the note of each rejection. The operator reads them in
-- the review page, and the research AI reads them as an AI reviewer. The worker does not, because
-- it runs a model over untrusted text with no person to ask.
REVOKE ALL ON FUNCTION review_units(text[],int,uuid,text,text,text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_units(text[],int,uuid,text,text,text,text,uuid,text)
  TO gabriel_app, gabriel_research;
REVOKE ALL ON FUNCTION review_groups()             FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_groups() TO gabriel_app, gabriel_research;
REVOKE ALL ON FUNCTION review_group(uuid)          FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_group(uuid) TO gabriel_app, gabriel_research;
REVOKE ALL ON FUNCTION review_decided(timestamptz,uuid,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_decided(timestamptz,uuid,int) TO gabriel_app, gabriel_research;

-- THE STATUS READ IS gabriel_app AND gabriel_research. The writer shows the operator the work on
-- a document, and the research AI follows the extraction that it queued. The door returns a count
-- of proposals and no row of a model call. The public read holds no door of the queue.
REVOKE ALL ON FUNCTION document_jobs(text)         FROM PUBLIC;
GRANT EXECUTE ON FUNCTION document_jobs(text)      TO gabriel_app, gabriel_research;
GRANT EXECUTE ON FUNCTION runner_settings()        TO gabriel_agent;

-- THE LETTER OF AN AUTHOR IS AN INPUT. The worker writes it through two doors: a new author with a
-- letter from C to F, and a new name of a known author. The operator writes the reference set
-- through a third door. No role reads a letter. The public read role
-- holds no grant on a letter, and no view of the api schema shows one.
GRANT EXECUTE ON FUNCTION store_author_letter(text,text,text,text,text[],text,boolean)
  TO gabriel_agent;
GRANT EXECUTE ON FUNCTION join_author_name(text,text) TO gabriel_agent;
GRANT EXECUTE ON FUNCTION store_reference_author(text,text,text,text,text[],text,boolean,text[])
  TO gabriel_app;
GRANT EXECUTE ON FUNCTION store_reference_sites(text,text[]) TO gabriel_app;
GRANT EXECUTE ON FUNCTION store_reference_scope(text) TO gabriel_app;
-- THE OPERATOR APPROVES THE REFERENCE SET, AND THE WORKER CANNOT. The worker reads the context of
-- one name (the known authors and the approved set) and gives C to F through the door above. No
-- grant here lets the worker role give a letter A or B, or approve a set.
GRANT EXECUTE ON FUNCTION approve_reference_set()  TO gabriel_app;
-- THE OPERATOR APPROVES A REFERENCE DATASET, AND NO MACHINE ROLE CAN. The rule that reads the approval
-- is inside the database, so a loaded file never makes itself a reference.
GRANT EXECUTE ON FUNCTION approve_reference_dataset(text,text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION reference_set()          TO gabriel_app;
-- The operator tries a failed rating again. The worker role never queues a failed job again.
GRANT EXECUTE ON FUNCTION requeue_failed_ratings()  TO gabriel_app;
-- THE OPERATOR DECIDES A NAME THAT JOINED AN AUTHOR A OR B, AND NO MACHINE ROLE CAN. The decision
-- raises a letter, so the worker, the research AI, the checker and the AI reviewer hold no grant.
GRANT EXECUTE ON FUNCTION author_names_waiting()   TO gabriel_app;
GRANT EXECUTE ON FUNCTION decide_author_name(text,boolean) TO gabriel_app;
-- The operator moves a name from an author that the worker rated to a reference author.
GRANT EXECUTE ON FUNCTION move_author_name(text,text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION rerate_author_name(text) TO gabriel_app;
GRANT EXECUTE ON FUNCTION author_names_dry_run()   TO gabriel_app;
GRANT EXECUTE ON FUNCTION rating_context(text)     TO gabriel_agent;

-- THE READ OF A RELEASE IS HELD BY THE THREE ROLES THAT RUN A TOOL. These roles read every row
-- whole through the views already, so the grant shows them nothing new. The public read role holds
-- none: a release is a set of files, and no public reader calls the database for it.
GRANT EXECUTE ON FUNCTION release_entities(), release_relations(), release_claims(),
  release_documents(), release_disclaimer(), release_merges(), release_observations()
  TO gabriel_app, gabriel_agent, gabriel_research;
-- THE NATO PAIR IS HELD BY THE OPERATOR ROLE ONLY. A machine role
-- that read the pair would read the letters and the digits that the rules decide from, and the
-- public does not see them.
GRANT EXECUTE ON FUNCTION nato_pair(uuid[]) TO gabriel_app;
-- The release and the worker empty the queue of the stored NATO pairs. The function gives only a
-- count, so the worker reads no pair.
GRANT EXECUTE ON FUNCTION refresh_stale_fact_marks(int) TO gabriel_app, gabriel_agent;

-- THE RULES DECIDE, AND NO ROLE CALLS THEM. The doors that write an act, a letter, a name or a
-- check call the function of the rules inside the database, so it holds no grant. The same holds
-- for the letter, the digit and the independence of two citations: a revoke removes the grant that
-- an old database still holds.
-- The extractor checks the acts of gabriel_agent through its door. The MCP server checks the acts
-- of gabriel_research through the other door, as gabriel_checker, so the research AI writes no
-- check. Neither role reads a check or a digit.
GRANT EXECUTE ON FUNCTION record_act_check(uuid,text,text,text,text,text) TO gabriel_agent;
GRANT EXECUTE ON FUNCTION record_research_check(uuid,text,text,text,text,text) TO gabriel_checker;

-- THE FOUR ENDS OF THE QUEUE, AND THEY ARE HELD BY DIFFERENT ROLES.
--
-- ENQUEUE IS gabriel_app, gabriel_agent AND gabriel_research, THROUGH enqueue_job. put_document writes a
-- `store_only` row that is born done and queues nothing, so asking for work is its own grant. The
-- operator asks for the one document that needs work, and a worker that finds a second step of
-- work for a document asks for it too. No role holds INSERT on jobs, so nothing queues work for
-- a document that did not enter through the door, and enqueue_job refuses a document with no
-- bytes.
--
-- ONE PROCESS HOLDS ONE SECRET, and that is what carries the claim. A worker that held the
-- gabriel_app secret to claim would also hold put_document and the doors that decide a unit,
-- which is the whole operator surface, inside the one process that runs a model over untrusted
-- text. So the claim goes to the narrower secret, which is the one that cannot sign as the
-- operator. The claim door itself signs nothing; a trigger stamps the taker from session_user.
--
-- THE REQUEUE IS gabriel_agent, BESIDE THE CLAIM. A claim has a way back: at its start the runner
-- returns each row that its role left `running`, and no superuser session is needed to free it.
-- No role holds UPDATE on jobs, so nothing moves a row into a state a door did not produce.
--
-- THE FAILURE IS gabriel_agent, BESIDE THE CLAIM. Only the worker that ran the job knows why it
-- failed, and the door ends a running row alone, so it opens nothing of the operator surface.
--
-- THE COMPLETION IS gabriel_agent FOR THE SAME REASON. Only the worker that ran the job knows that
-- it succeeded, and the door ends a running row alone.

-- THE SETTINGS READ IS gabriel_agent ALONE, FOR THE SAME REASON AS THE CLAIM. It returns the wait
-- of the runner and no other row of the parameter table, which no role can read.

-- THE RESIDUAL LIMIT, STATED SO IT IS NOT DISCOVERED. proposals.xact makes propose-and-accept
-- inside one transaction unrepresentable. A backend that holds the gabriel_app secret can still
-- author on one transaction and decide on a second, and only created_at and decided_at show it.
-- session_user cannot separate the operator from the backend, because ADR 0003 gives both
-- the name gabriel_app. #42 owns whether a decision needs a second party.
-- NO SCREEN MAY PRESENT decided_by AS PROOF OF A HUMAN DECISION.

-- ------------------------------------------------------------------------------ the read ---
-- gabriel_read holds nothing on public, not even USAGE.
--
-- THE PUBLIC READ IS A LIST OF VIEWS, AND NOT ALL TABLES (PU1). The queue of jobs is the work of
-- the operator and not part of the record, so api.job is not in the list. A view added later
-- opens to nobody until a person writes it here.
GRANT USAGE   ON SCHEMA api TO gabriel_read;
REVOKE ALL    ON ALL TABLES IN SCHEMA api FROM gabriel_read;
-- api.dataset holds the disclaimer of the dataset, which the public data carries (PU1).
GRANT SELECT  ON api.area_code, api.dataset, api.document, api.document_provider, api.entity,
  api.entity_alias, api.entity_type, api.full_map, api.layout, api.observation, api.proposal,
  api.relation, api.relation_type
  TO gabriel_read;
GRANT EXECUTE ON FUNCTION api.neighbourhood(uuid,int) TO gabriel_read;

-- THE THREE ROLES THAT RUN A TOOL READ THROUGH api TOO, AND THROUGH TEN VIEWS ONLY. A tool asks
-- for an entity, the survivor of a merged entity, a relation, a proposal, a document, a job, a
-- word of the two vocabularies, a figure or an area code, and for the neighbourhood of one entity. The list is written by
-- name and never as ALL TABLES. A view added later opens to nobody by default.
GRANT USAGE  ON SCHEMA api TO gabriel_app, gabriel_agent, gabriel_research;
GRANT SELECT ON api.entity, api.entity_alias, api.relation, api.proposal, api.document, api.job,
  api.entity_type, api.relation_type, api.area_code, api.observation
  TO gabriel_app, gabriel_agent, gabriel_research;
GRANT EXECUTE ON FUNCTION api.neighbourhood(uuid,int)
  TO gabriel_app, gabriel_agent, gabriel_research;
-- The records of a search that found nothing (ADR 0040).
GRANT SELECT ON api.search_record TO gabriel_app, gabriel_research;

-- An api view is auto-updatable and runs with the rights of ITS OWNER. Measured: a role holding
-- nothing on public.entities inserted a row through an ordinary api view. A probe built on a
-- `serial` key passes for an unrelated reason, so that probe proves nothing. These two lines
-- are the guard, and they cover every view including the ones nobody has written yet.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA api
  FROM gabriel_read, gabriel_app, gabriel_agent, gabriel_research, PUBLIC;

-- ------------------------------------------------------------------------ the node audit ---
-- gabriel_audit READS TWO VIEWS OF THE SCHEMA audit, AND NOTHING ELSE (migration 0099). It holds no
-- USAGE on public or api, so it can call no function there and read no table there. The views
-- run with the rights of their owner, and they show only the export documents.
REVOKE ALL ON SCHEMA public, api FROM gabriel_audit;
REVOKE ALL ON ALL TABLES IN SCHEMA public, api FROM gabriel_audit;
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM gabriel_audit, PUBLIC;
GRANT USAGE  ON SCHEMA audit TO gabriel_audit;
GRANT SELECT ON audit.document, audit.document_text TO gabriel_audit;

RESET ROLE;

-- =============================================================================================
-- THE AUDIT ARMS. Each one must return no row.
--
--   1. a SECURITY DEFINER function with no search_path entry. proconfig holds every SET of a
--      function, so a test for NULL passes a definer that sets only another parameter.
--      SELECT p.proname FROM pg_proc p
--       WHERE p.prosecdef
--         AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}'::text[])) AS s(setting)
--                          WHERE s.setting LIKE 'search\_path=%');
--
--   2. a SECURITY DEFINER function owned by anything but gabriel_owner
--      SELECT proname FROM pg_proc
--       WHERE pronamespace IN ('public'::regnamespace,'api'::regnamespace)
--         AND prosecdef AND proowner <> 'gabriel_owner'::regrole;
--
--   3. any member of gabriel_owner, any membership of a login role, and any elevated attribute of
--      one. A GRANT of a role gives the SET option by default, so a member can SET ROLE to it.
--      SELECT r.rolname, g.rolname FROM pg_auth_members m
--        JOIN pg_roles r ON r.oid = m.member JOIN pg_roles g ON g.oid = m.roleid
--       WHERE m.roleid = 'gabriel_owner'::regrole
--          OR r.rolname IN ('gabriel_app','gabriel_agent','gabriel_research','gabriel_read',
--                         'gabriel_checker');
--      SELECT rolname FROM pg_roles
--       WHERE rolname IN ('gabriel_app','gabriel_agent','gabriel_research','gabriel_read',
--                         'gabriel_checker')
--         AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication);
--
--   4. a write grant on any table — this one catches a later migration that adds a table and
--      forgets that the GRANT list above is an enumeration and not a rule.
--      MEASURED, 20 August 2026: without the extension clause this arm returns twelve rows for
--      spatial_ref_sys, geometry_columns and geography_columns, which PostGIS owns and grants.
--      An arm that always returns rows is an arm nobody reads. role_table_grants reads the table
--      ACL alone, so a grant on one column is read from column_privileges too.
--      SELECT g.table_schema, g.table_name, g.grantee, g.privilege_type
--        FROM (SELECT table_schema, table_name, grantee, privilege_type
--                FROM information_schema.role_table_grants
--              UNION
--              SELECT table_schema, table_name, grantee, privilege_type
--                FROM information_schema.column_privileges) AS g
--       WHERE g.table_schema IN ('public','api')
--         AND g.privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE')
--         AND g.grantee <> 'gabriel_owner'
--         AND NOT EXISTS (
--               SELECT 1 FROM pg_depend d
--                 JOIN pg_class c ON c.oid = d.objid
--                 JOIN pg_namespace n ON n.oid = c.relnamespace
--                WHERE d.deptype = 'e' AND n.nspname = g.table_schema
--                  AND c.relname = g.table_name);
--
--   5. an api function with invoker rights whose body names public, or names a relation of
--      public with no schema, which a search_path that holds public resolves there. Arms 1 and 2
--      both filter on prosecdef, so neither one looks at a function that is NOT a definer.
--      gabriel_read holds nothing on public, so each call of such a function raises, and its
--      GRANT reads as a working door. The api views are the way out, and they run as their owner.
--      The lookbehind passes a name after a dot, so api.entity_type is not the table entity_type.
--      SELECT p.proname FROM pg_proc p
--       WHERE p.pronamespace = 'api'::regnamespace
--         AND NOT p.prosecdef
--         AND (p.prosrc ~* '\mpublic\.'
--              OR EXISTS (SELECT 1 FROM pg_class c
--                          WHERE c.relnamespace = 'public'::regnamespace
--                            AND c.relkind IN ('r','p','v','m','f')
--                            AND p.prosrc ~* ('(?<![.\w"])"?' || c.relname || '\M')));
--
--   6. THE DOOR SET. Arms 1 to 5 read a table grant, and a SECURITY DEFINER door holds none: a
--      door writes as gabriel_owner, so EXECUTE on one is the right to write a table that every
--      other arm says the caller cannot touch. This arm returns the whole door set, and a test
--      holds the list by hand, so a door granted to a role later fails until a person writes it
--      in. THE CLAIM DOOR AND THE RELEASE DOOR ARE BOTH IN THE LIST, and they belong to
--      different roles: one takes a row from the queue, and the other gives it back.
--      SELECT n.nspname || '.' || p.proname || ' to '
--             || CASE WHEN a.grantee = 0 THEN 'PUBLIC'
--                     ELSE pg_get_userbyid(a.grantee) END
--        FROM pg_proc p
--        JOIN pg_namespace n ON n.oid = p.pronamespace
--        CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
--       WHERE n.nspname IN ('public','api') AND p.prosecdef
--         AND a.privilege_type = 'EXECUTE'
--         AND (a.grantee = 0 OR pg_get_userbyid(a.grantee) <> 'gabriel_owner');
-- =============================================================================================
