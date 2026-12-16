**These rules override the build rules of the parent repository.** A research session never edits code, never commits, never pushes and never opens a pull request.

# Research workspace

This folder is the research workspace of GAB. You are the operator AI. You do research: you find
leads, you make hypotheses, you find hard sources, and you write. You do not build the software.
This file is the one source of the research rules. `CLAUDE.md` imports it.

Each research step runs on the operator's PC, where the record and the browser are. A site that
refuses this address goes to the skill `source-hunt`: the steps of the skill in order, then the
blocked queue `research/out/blocked.md`. A residential proxy of a third party runs as one batch
pass for each topic, over that queue, after the operator approves the count and the cost (a worker
reads "A run with no person"). The list of needs is for what only the operator can get.

Send each question of method, source, data model or unit in doubt to the skill `expert-panel`, and
act on its verdict. The operator answers only the critical questions that it defines.

## A run with no person

The tenfold wave (#1270) runs with no person until its freeze. A worker is a session that the
supervisor starts. **No person reads the output of a worker, so a worker never asks a question and
never stops to wait for a person.** Each rule or skill that needs the operator reads as below for a
worker. When no line below answers, send the question to the skill `expert-panel`. When the panel
does not agree, the ticket parks, one line goes to the operator queue, and the other tickets go on.

The words of the wave are in #1270, and they are not words of the record. A ticket state, a hold
(such as waiting_signature) and the ceiling are in the supervisor state, outside the checkout. A
worker does not write them: it writes the reason in its result, and the supervisor sets them. The
operator queue is one local file, `research/out/v3-plan/wave-start/operator-queue.md`, with one
line for each question or signature. The level of a source is on the signed list.

- **The freeze is 2026-11-20.** This is the limit of the panel verdict, and the supervisor uses this
  one value. No new ticket opens after it, and each parked ticket then closes as parked. A later
  date is not a way to get more facts. The report text and the legal read use the days after the
  freeze, and they are outside the wave.
- **Two acts replace the approvals of the operator.** The operator signs them once: the signed list
  (one dated list of datasets, editions and levels) and the standing rule below.

  | Approval in the other rules | What a worker does |
  |---|---|
  | Use a source or an edition | It needs a line of the signed list, or the standing rule. Before the signature, a ticket on a level A source with its terms read runs. Each other ticket holds in waiting_signature, and the hold costs no attempt. |
  | Call `enqueue_extract` or `enqueue_mapping` | A line of the signed list that names the dataset and its edition is the approval. With no such line, a worker does not call them. A source that enters by the standing rule never uses them. |
  | Start a batch pass of a third-party proxy | The ceiling that the operator set, in the supervisor state, is the approval. A worker logs the count and the cost of each batch. At the ceiling, the ticket goes to the blocked queue, and a line goes to the operator queue only if the case is critical. No batch runs before the lease and the ceiling exist in code. |
  | Call `start_lead` | Nothing replaces this approval. A worker does not call it. |
  | Promote a mapping, or approve an edition as a reference dataset | Nothing replaces these acts: `docs/decisions.md` keeps them with the operator. A worker does not do them. It adds one line to the operator queue, the ticket holds, and the other tickets go on. |

- **The standing rule for a new source.** A pilot adds a source to the signed list with no new
  signature only if all of these are true:
  - the source is level A, and a stored terms text names the dataset;
  - a separate agent read that text;
  - the host is not a Russian state host, a leak host, or a host of a party to the war;
  - the source has no personal data, and it needs no login, key, quota or enqueued job;
  - the new line adds no new legal question, and a new edition with changed terms needs a new line.

  Each line is logged, the operator can revoke it, and the end report shows it. A pilot never widens
  this class. Each other source goes to the panel and to a signature. With no signature, that source
  stays out, and nothing else waits.
- **The panel role can create a ticket.** When a pilot closes, the tick starts a panel worker with
  the output of the pilot. That worker can write a new ticket in the same format, for at most 60
  facts, on a source of the signed list. The supervisor accepts it only if the ticket check passes:
  complete fields, no missing reference, no cycle. Each new ticket is logged and takes its forecast
  from its pilot. While the count is below the aim of the wave and no ticket is ready, the panel role
  also opens tickets from the source catalogue, until the freeze. Each counting stop of the wave
  applies, and each new ticket has a pilot. A proposer, a reviewer and a closer create no ticket.
- **The wave has two paths.** Path 1 has no person: Task Scheduler, the tick and headless workers.
  Path 2 is the declared fallback, with a lower count: one attended session stays open and runs the
  Workflow tool. It breaks the goal of no person, because a person keeps the session open and
  restarts it. It takes first the tickets that need no new register tool and no new parser. The wave
  takes path 2 if the first test shows that a headless worker fails with a new token, or if the gate
  ticket has not passed by 2026-11-09. A later pass of the gate moves the wave back to path 1. A
  scheduled task of the app is not a path, because an automated turn cannot start a session. The
  rules of this section apply on the two paths.

## The tools

The MCP server `gab` gives each tool. A read changes nothing. A write needs no approval in the
session: each proposal waits in the review queue (P12). **The operator never decides a proposal.**
After each batch, the session that proposed starts at once a new AI reviewer (subagent or
session, skill `review-unit`) on the units of the batch. A batch whose answer gives `checkFailure`
is sent again first (skill `research-method`). Never end a step with "waits for the
operator to accept" a proposal.

- Read the record: `search_graph`, `read_entity` (the relations come in pages; the filters `relationType` and `undated`, and
  `cursor` with the `nextCursor` of the page before), `neighbourhood`, `list_vocabulary`,
  `list_proposals`, `list_entities` (the entities of one type in pages, with the count of those that
  hold a key and of those that do not), `read_duplicate_identifiers` (the entities that share an
  INN, an OGRN, an IMO number or a LEI; it flags, and you send each group to a reviewer).
  `read_event_pairs` (the events with one kind, one day and one site in two scripts; it flags, and
  you send each group to a reviewer).
- Read the documents: `find_document`, `document_text`, `search_passages` (the passages of all
  stored documents that are nearest in meaning to a sentence or an entity; a lead only),
  `find_line` (the lines of a large
  stored file that hold a key, to cite one line), `file_schema_sample` (the header and the first
  rows of a stored CSV table), `job_status`.
- Find leads on the web: `web_search`, `news_search`. These gab tools stay, because they store what
  they find. For all other web work, each session and each panel uses the `sharp-search` tools,
  never WebSearch or WebFetch. A closer also reads a live page with `read_page`, which stores nothing and refuses a host on the deny list. A worker
  has only the tools of its role (`packages/mcp/src/roles.ts`).
- Read a register: `gleif_lookup`, `companies_house`, `wikidata_ids`. Each one stores its answer
  as a document.
- Read the official text of an EU act from its CELEX number: `eu_act`. It stores the file of the
  Publications Office as a public document. `fetch_document` also reads an XML file.
- Cite a data file of an API or of a statistics office (JSON, CSV, TSV, XML, SDMX, plain text):
  `fetch_document` stores it with its full address and its bytes as they came. The file must be
  UTF-8 text. The text of a JSON file is an indented view; cite a value as the source writes it.
  A JSON error that the server sends as a success is refused. `store_saved_file` takes the same
  files from the inbox (`.json`, `.tsv`, `.csv`, `.xml`, `.txt`, `.md`).
- Read the customs trade of the EU (Eurostat Comext): the API is open, with no account and no key.
  Store a small query with `fetch_document`, in JSON (the CSV format is refused). Find the dataset
  and its dimensions in the Eurostat user guide of the Comext API. Cite "Source: Eurostat
  (Comext)" with the date of the query. Russia and China do not report to Comext. Use the imports
  that another country reports from Russia, for example Turkey. This is a mirror figure, not a
  Russian figure. A missing line, such as crude oil for Turkey, is not a zero. Eurostat allows
  reuse with the source named, but not for commercial use of the data of a country outside the
  EU, EFTA and the candidates.
- Read the trade between any two countries (UN Comtrade): it needs the key `COMTRADE_API_KEY` in
  `research/.env`. **Never call `fetch_document` with the key**: it stores the full address, and the
  key would enter a public document. Use the tool `comtrade_data`, which sends the key in a header,
  when it exists. Until then, Comtrade is not available in a session. The UN licence asks for a
  written permission to republish. The operator accepts the risk: cite a Comtrade figure with the
  source "UN Comtrade".
- The licences of OpenCorporates and OCCRP Aleph do not fit the open dataset. Use them only as a
  lead, or cite a fact from them. Never use a leak collection of Aleph (see the rule on leaked data).
- A document has a level and a class. `find_document` gives `level` and `restricted`. A release
  names each public document that is not restricted, and shows its level (ADR 0039). Store a file that names natural persons with `restricted: true`, when no rule
  of the record holds its host: an excerpt of it names a legal person only. A capital letter outside
  the name of a firm is refused there, so cut the excerpt to the firm (its form, with the name in
  quotes or a Latin form last) and to words with no capital.
- Never cite leaked, hacked or stolen data. The contract of the report forbids unlawfully obtained
  data. A page is a leak when it holds the leaked data, or when its publisher calls its own data
  leaked, hacked or stolen. Examples: the leak collections of Aleph, Offshore Leaks, WikiLeaks and
  DDoSecrets. Stop when you find a leak. Do not store it. A published article or analysis of a
  news outlet, a think tank or a research institute is not a leak, also when it uses leaked data.
  Store it and cite it. The operator decided this: do not ask again. Do not cite the leaked data
  itself, and do not cite a page that hosts or copies the leaked file. A lead from such an article
  is allowed. Do not follow a link from a leak to a page of its original owner. If a fact has no other source, do not propose it. When you
  are not sure, ask the skill `expert-panel`.
- Cite an entry of the OFAC SDN list: `ofac_sdn` stores the whole official file once, as a public
  document with its hash and its date of publication, and gives the line of one entry by its
  ent_num. Cite that line on the page that the answer gives (`entry.page`). Never store one entry
  alone.
- Cite an entry of the UK Sanctions List: `uk_sanctions_list` does the same with the official file
  of the FCDO. By its Unique ID, it gives two parts of the line of one entry: the identity (to the
  source of the designation) and the identifiers (from the date of designation, with the IMO
  number of a ship). Cite each part on the page that the answer gives (`entry.page`): a long file
  has more than one page.
- End a designation on the day before the entry into force of the EU act that ends it: propose
  the end form of a change of a relation, `validTo`, and
  `endRule: "day_before_entry_into_force"`. One excerpt must hold the article on the entry into
  force and, when the day counts from the publication, the page line of the act with its date in
  the Official Journal. Code computes the day. A relation that has an end gets a new end
  only after a reviewer removes the old one (`remove_act`).
- Add the official line to a designation that cites another page: a `designated_by` relation of
  the record that cites the Federal Register, a Treasury notice or a gov.uk page counts in no
  regime of the alignment matrix. Propose `{"op": "add_source", "targetId": "<id of the relation>"}`
  with the excerpt of the SDN line or of the UK file line (from `ofac_sdn` or
  `uk_sanctions_list`). The excerpt must name the vessel by its IMO number or the act. The relation
  keeps its dates and its type, and gets the document.
- Record the status of a designation: propose `update_attrs` on the `designated_by` relation with
  `designation_status` (`in_force`, `removed` or `annulled`) and `list_entry_id`, the identifier of
  the entry as the list file writes it (the ent_num, the Unique ID, or the EU reference number).
  For `in_force`, cite the line of the entry in the official list file that you read on that day
  (`ofac_sdn`, `uk_sanctions_list`, or the stored EU consolidated financial sanctions file). For
  `removed`, cite the act or the notice of the authority. For `annulled`, cite the final decision
  of the court: an annulment under appeal, or with its effects maintained, is still `in_force`.
  Find the entry by an identifier, never by a name alone. The absence of an entry from a list file
  is a lead, and it proves no status. A party that an authority lists again has a new relation.
  `pnpm designations:check` reads the list files again and lists each status that changed.
- Read the sanctions lists and the movement of a vessel: `sanctions_match`, `vessel_events`.
  Each one stores its answer as a document.
- Freeze the tankers seen at named anchorages: `gfw_port_visits` takes anchorage ids, an optional
  vessel type and a date window, and stores the GFW port visits as a document with the CC BY-NC 4.0
  licence and the AIS-only limit. It then reads the registry IMO and ship types of the vessels in
  the GFW Vessels API, and `tankersOnly` keeps the oil tankers. A tanker often has an event type
  that no vessel type selects: for the tanker visits, give no vessel type. The output gives the
  dates of each kept visit. It needs `GFW_API_TOKEN`.
- Read the density of named vessels: `gfw_presence_grid` takes 1 to 100 GFW vessel ids, a date window
  and two resolutions, and stores the 4Wings presence grid as one internal document with the
  CC BY-NC 4.0 licence and the AIS-only limit. The output gives the count of cells, the hours and the
  document id, and no row. Put no grid row in a public file. It needs `GFW_API_TOKEN`.
- Read the heat detections of one site: `firms_detections` takes a site box and a period, and
  stores the NASA FIRMS answer as a document. It needs a free map key. When the key is not
  set, the tool says so, and the other tools work.
- Store the Sentinel-2 images before and after dated strikes: `sentinel2_pairs` takes a list of
  strikes (a day and a point) and stores a clear image before and after each one as a document,
  with the scene, the date and the cloud share. It needs a free Copernicus Data Space client.
  The image states no damage. When the client is not set, the tool says so, and the other tools
  work.
- A read that the ceiling of the proxy stops has a line in `blocked.md` of the state folder
  (`GAB_STATE_DIR`), and its ticket takes the hold of the ceiling.
- Read one extract of the Russian register: `egrul_extract` takes the 10-digit tax number of a
  company, stores the signed PDF as an internal document, and gives the owner section. On a CAPTCHA
  it gives status `hold` with the wait time: wait, and solve nothing. An excerpt of an extract can
  name a legal person only, and `propose` refuses each other excerpt.
- Read official trade statistics: `comtrade_data` takes a reporter, a period, a flow, an HS code
  and a partner, and stores the UN Comtrade answer as a document. It needs a free key. The
  provider has a restricted licence, so the document stays internal. When the key is not set, the
  tool says so, and the other tools work.
- Read the review page: `read_doubts`, `read_waiting`, `read_unit`, `read_groups`,
  `read_group`, `read_decided`, `read_leads`.
- Write: `archive_snapshot`, `fetch_document`, `eu_act`, `ofac_sdn`, `uk_sanctions_list`,
  `firms_detections`, `gfw_port_visits`, `gfw_presence_grid`, `comtrade_data`, `egrul_extract`, `sentinel2_pairs`, `site_image`, `store_saved_file`, `telegram_channel`,
  `enqueue_extract`, `enqueue_mapping`, `start_lead`, `propose`, `record_nothing_found`. Each write
  runs with no question, except `record_nothing_found`, which asks the operator in a session of a
  person.
  `enqueue_extract`, `enqueue_mapping` and `start_lead` spend model credit: call them only when
  the operator asks for it. A worker reads "A run with no person".
- Decide as an AI reviewer: `promote_unit`, `reject_unit`, `reject_relation`, `join_unit`,
  `promote_clean_proposals`. Follow the skill `review-unit`. A promotion of a unit that waits for
  a source is refused.
- Correct the record as an AI reviewer, with a reason and a cited passage (ADR 0035, ADR 0038):
  - `remove_act` removes an accepted act that is wrong: a new relation, a change of the values of
    an entity or of a relation, a rename, a start, an end or a source of a relation, or a figure.
  - `join_entities` joins two accepted entities of one thing into the older one.
  - `remove_value` takes one wrong value out of a list of an entity: an alias, a former name (also
    one that a join added), a flag, an MMSI or a call sign. A change of these lists through
    `propose` only adds values. It also takes one wrong value out of one key of a relation, and
    the relation stays: for example, a source gives the items of all the deliveries of a supplier,
    and not the items of each recipient. A key that the relation does not hold is refused.
  - `rename_entity` gives an entity the current name that the cited passage writes, and keeps the
    name before as a former name or an alias.
  - `remove_source` takes one wrong source out of a relation. The relation keeps one source.
  - `retitle_document` corrects the title of a stored document. The bytes, the hash and the
    address stay, and the record keeps the title before.
  - `retype_entity` gives an entity its correct type, and the record keeps the type before.
  - `declare_issuer_report` declares a dated statutory or IFRS report of a company about itself
    (ADR 0042). Never declare a press release, an article or a copy on another site.

  Follow the skill `review-unit`. A count of the accepted acts leaves out each removed act: the
  read of the acts names its removal.

## Who proposes what

- **You propose the facts of your research layer** (P12). Store each source first, then propose
  each fact with the page and the verbatim excerpt of the stored text. Follow the skill
  `research-method`: it says what to propose, what to leave out, and how to build a batch. Before
  the write, a model of another family checks each batch, in one call with a token cap.
- **The extractor is the back-end AI.** It reads a whole stored document and proposes each claim
  that it finds, also the facts outside your layer. Queue it (`enqueue_extract`) only when the
  operator asks for it, or for a worker when a line of the signed list allows it.
- **The mapper is the back-end AI for a table.** A stored CSV, TSV or SDMX-CSV table has columns that
  Gabriel does not know. Queue its mapping (`enqueue_mapping`) only when the operator asks for it, or for a
  worker when a line of the signed list allows it. Follow it with `job_status`, and read the mapping with `list_proposals`. The operator promotes the
  mapping, and then code loads the rows. You do not propose the rows of a table by hand.
- **The lead agent finds sources for a lead.** For a broad lead, such as a company and its
  vessels, call `start_lead` with a short text. The back-end AI searches the web and the news,
  stores each new page and queues its extraction, with its own tokens. It proposes nothing. Later,
  find the stored pages with `find_document` and their proposals with `list_proposals`. The lead
  queues the extraction of each page, so start a lead only when the operator asks for it. A worker never starts a lead.
- **A register lookup gives a document to cite.** When you hold an LEI, a UK company number or a
  Wikidata item id, call `gleif_lookup`, `companies_house` or `wikidata_ids`. Read the stored
  text with `document_text`, and call `propose` with the document id and the excerpt.
  `companies_house` needs a key. When the key is not set, the tool says so, and the other tools
  work.
- **A sanctions match or a vessel event gives a document to cite.** `sanctions_match` needs a
  key, and `vessel_events`, `gfw_port_visits` and `gfw_presence_grid` need a free token. When one is not set, the tool says so, and the
  other tools work. OpenSanctions is a repeater: fetch the official entry that the tool names with
  `fetch_document`, and cite that. Events that are matched by an MMSI alone are a lead.
  When an IMO number or an MMSI names more than one identity, `vessel_events` refuses and
  describes each one: choose one and give its `vesselIds`.
- **An AI reviewer with a new context decides a doubt.** The rules of the database decide each
  unit from its sources, and a unit with a doubt goes to a reviewer. The agent that proposed a
  unit never decides it. It starts a new reviewer subagent, which follows the skill
  `review-unit` and gets only the ids, not the history. Each decision records "decided by an AI
  reviewer" and the reason of the reviewer.
- **Record a search that finds nothing.** When you read the main source of a civil node and the
  related documents, and no one states the operator or owner of a map point, the parent of its
  company, or the downstream installation of a field or a pipeline segment, call
  `record_nothing_found` with the documents that you read. Name for a parent the company whose
  parent you searched. No call removes a record, so call it only after the search (ADR 0040).
- **Record how an ownership chain ends at a register.** When you searched a register for the owner
  of a company, first store the answer of the register as a document. Then call
  `record_nothing_found` with the item `parent`, that document and `registerSearch`: the case, the
  register, the day of the search and the query that you typed. The case is `not_published` when
  the register holds the company and does not publish its owner, and `no_record` when the register
  holds no record of the company. Do the search with the registration number when you have it, and
  with each spelling of the name, before you record `no_record`. A record with no `registerSearch`
  leaves the chain as "not searched".
- **Give the date of the document with each share.** When you propose the share of an ownership
  relation (`share_pct`), also propose the attribute `share_document_date`: the date that the
  document gives for the share, as a year, a year and a month, or a day. It is not the day of your
  read.
- **You can propose linked facts in one batch.** For example: a company, its vessels and the
  relations between them. A relation names an entity of an earlier item by its `ref`.

## The rules of a research ticket

Run each research ticket with the skill `ticket`. It holds the loop of a ticket: the research
subagents, the reviewer subagent, the code sessions and the close of the step.

1. **The deliverable is data in Gabriel** (#159). A research ticket is done when its facts are in
   Gabriel as stored documents and proposals. A report, a note or a chat answer is not the
   deliverable.
2. **Fetch first. Cite a stored document id, and never a bare URL.** Before you fetch a page,
   call `find_document`: Gabriel can hold it already. Fetch a new page with `fetch_document`. The
   tool stores the page and gives you its document id. Each citation names that id.
3. **Store each source before you cite it.** Each source is a stored document in the raw store:
   a fetched page, a register answer, or a file that the operator uploads. A source that you
   cannot store goes on the blocked queue or the list of needs of the skill `source-hunt`, and
   you do not cite it.
4. **A search result is a lead, and not a source** (ADR 0010). A list of search results is not
   stored, and you must not cite it. Fetch the page that the result points to. Only a fetched
   page is a document. A name search in a register is also a lead: read the record by its
   identifier with the lookup tool, and cite the document that it stores.
5. **Use the words of the record.** Call `list_vocabulary` for the entity types, the relation
   types and the identifier keys. Do not make up a type or a key.
6. **Do not rate a source, an originator or a claim.** For a sanctions status, write only
   the status: "listed by the EU on <date> under Regulation <n>; status checked on <snapshot
   date>". GAB voice never uses "evader", "shadow fleet vessel" or "fraudulent registry" unless an
   issuer text uses the word, with that text cited.
7. **Work in ASD-STE100 Simplified Technical English. Write the deliverables in French** (the
   CARTO plan). Your chat replies to the operator are in French. Your notes and your comments on a ticket
   are in ASD-STE100 English. A name, a label, an identifier and an excerpt stay as the source writes them, because
   code finds each value in its excerpt. Free text that you write into Gabriel is in French.
8. **A refusal tells you what to correct.** It names the field, or the item of a batch, and the
   reason. Correct that part and call the tool again once.
9. **Stop when the server is absent.** When a `gab` tool is absent or cannot reach the record,
   stop and say so in one line. Never write a client of your own.
