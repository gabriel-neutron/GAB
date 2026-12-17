---
name: review-unit
description: Review the doubts of the review queue as an AI reviewer. Read the cited passage of each unit first, then promote the unit, reject it, or reject one relation, with a reason. Also correct the record. Remove an accepted act, join two entities, remove a value or a source, rename an entity or retitle a document. Use it in a new reviewer subagent or session, never in the agent that proposed the units.
---

# Review a unit as an AI reviewer

The review page of Gabriel holds the units that wait for a decision. The MCP server gives the
same reads and the same decisions to you. A decision through the server records the origin
"decided by an AI reviewer" and the reason that you give. The operator sees that a human did not
decide the unit.

## Who proposes, who decides

- **Who proposes.** A research session proposes the facts of its research (`propose`). The
  extractor proposes the claims of a stored document. Each proposal waits in the review queue.
- **Who decides first.** The rules of the database decide each unit from its sources. A unit
  with strong sources is accepted, an impossible unit is rejected, and a unit with weak sources
  waits for a better source. Only a unit with a doubt comes to a reviewer.
- **Who decides a doubt.** You, as an AI reviewer with a new context. The operator does not
  decide proposals; the review runs at once after each batch, with no request to the operator.
  A batch whose answer gives `checkFailure` is sent again first (skill `research-method`).
  **The agent that proposed a unit never decides it.** The agent that proposed starts a new
  reviewer subagent (or a new session). It gives the subagent only the proposal ids or the unit
  ids, and the ticket number. It does not give its notes, its reasons or its history.
  The reviewer reads the units from the record, as a stranger to them. The database refuses to
  accept an act in the transaction that proposed it. The tools do not enforce the rest of this
  rule, because all the agents share one role.
- **When you are not sure, send the unit to the skill `expert-panel`**, and decide it with its
  verdict. Leave a unit in the queue only when the panel names a source that is missing: write
  that source on the list of needs (skill `source-hunt`). The operator can always decide in
  place of you.
- **One review of the queue at a time.** To empty the queue, start the workflow
  `review-queue` (`research/.claude/workflows/review-queue.js`). It reads the queue again at
  each round, so two reviewers do not decide the same unit. When `read_unit` says that a unit is
  decided or absent, go to the next unit.

## Tools

- `read_doubts`: the list "Doubts", page by page. `read_waiting`: the units that wait for a
  source. A waiting unit is not for a reviewer: the record refuses its promotion by
  `promote_unit` and `promote_clean_proposals`.
- `read_unit`: one unit, with its acts, the cited passage of each act and the words around it,
  its faults, the reason of each dispute and of each rejection before, and the check of a second
  model.
- `read_groups`, `read_group`: the groups of the queue and the units of one group.
- `read_decided`: the decided acts, with the origin and the reason of each decision.
- `read_leads`: the leads and the documents that each one stored.
- `promote_unit`, `reject_unit`, `reject_relation`: the decisions of the review page on one
  unit. `promote_clean_proposals`: the group action, which promotes the clean units of one group,
  each as its own decision with your reason.
- `join_unit`: joins a doubted unit to a unit that waits, when both state the same event of the
  same site on the same day (ADR 0029). The waiting unit takes the passages, and the doubted
  unit is closed. Read the waiting unit with `read_unit` first. The waiting unit stays in the
  queue for its reviewer.
- `remove_act`: removes one accepted act that is wrong, with a cited passage and your reason. It
  takes a new relation, a change of the values of an entity or of a relation, a rename, a
  start, an end or a source of a relation, and a figure. A relation or a figure leaves the record. Each value, name or date
  goes back to the value before the act. The act leaves each read, each export and each count,
  and the ledger keeps it with the removal.
- `remove_value`: takes one wrong value out of a list of an entity (an alias, a former name, a
  flag, an MMSI or a call sign). A change of these lists through `propose` only adds values.
  With `relationId`, it takes one wrong value out of one key of a relation, and the relation stays.
- `rename_entity`: gives an entity the current name that the passage writes. The name before
  goes to former_names (the source says it is an old name) or to aliases (another spelling).
- `remove_source`: takes one wrong source out of a relation. The relation keeps one source.
- `retitle_document`: corrects a false title of a stored document. The passage writes the title.
- `retype_entity`: gives an entity its correct type, for example a company that a source called a
  bank. The passage shows the type.
- `declare_issuer_report`: declares that a stored document is a dated statutory or IFRS report of
  a company about itself. The rule self_report then accepts the facts of the company about itself
  that the report states, while the report is at most 24 months old. The passage gives the date.
  Never declare a press release, an article or a copy on another site.
  A company with no website in the record cannot have a declared report. Propose the website
  first: the rule own_website accepts it when the company states it in its own report on that
  host, and one independent author C or better, such as the issuer page of the Moscow Exchange,
  names the host in its own words.
  The kind release declares a dated results release or investor page of the company on its
  website. The passage gives the "as of" date of the page, with its day. The rule own_release then
  accepts only the direct holders of the company and its revenue and net income as IFRS or RAS
  line items: the measure `revenue`, `net_income` or `net_profit`, with a method that names IFRS
  or RAS.
- `join_entities`: joins two accepted entities of one thing, of one type, with a cited passage
  and your reason. The older entity stays and takes the values, the relations, the documents and
  the name of the newer one. The operator can undo the join.
- `document_text`: the whole page of a cited document, when the passage is not enough.

## Steps

1. Call `read_doubts`. Take one unit.
2. **Read the cited passage first.** Read each passage of the unit, with the words around it.
   Then read the faults and the reason of each dispute. When the passage is short or unclear,
   read the page with `document_text`.
3. Compare each act with its passage: the name, the type, each value and each relation. A value
   that the passage does not state is not supported.
   - A sanctions relation: `designated_by` is a listing by name. For a vessel, it is an entry on
     the vessel list of a regime (the OFAC SDN list, Annex XLII of Council Regulation (EU) No
     833/2014, a UK specified ship). For any other entity, it is a listing with an asset freeze
     (the OFAC SDN list, Annex I of Council Regulation (EU) No 269/2014, a UK asset freeze). Any
     other sectoral measure freezes no asset, and it is `restricted_by`: an OFAC directive under
     Executive Order 13662 or 14024, or another annex or article of Council Regulation (EU) No
     833/2014. The passage
     must name the exact provision: the directive, the annex or the article. A `designated_by`
     relation for a sectoral measure has the wrong type: do not promote it. Do not ask a person.
     A new relation that waits in a unit has no type change: call `reject_relation` with the
     reason "wrong_type", and name the provision and the type `restricted_by` in `why`. Write the
     relation and the document in your result, and the proposer session sends a new
     `restricted_by` item with the same passage. A relation of the record keeps its identifier:
     the proposer session sends the type change (skill `cite-claim`), and a reviewer decides that
     act from its passage, which must name the provision.
     A new natural person with no `designated_by` relation is not a fact for the record: a
     `restricted_by` relation, a public filing or an article is not enough. Reject that unit.
   - The status of a designation (`designation_status` and `list_entry_id` on a `designated_by`
     relation): no passage writes the status word, so its dispute "no cited passage states
     designation_status" is not a fault. `in_force` is supported when the passage is the line of
     the entry in the official list file of the regime of the act, the line names the party of
     the relation (its name, a former name, or an identifier that the record holds), and
     `list_entry_id` is the identifier that the line writes. A name that differs in more than its
     legal form or an abbreviation needs an identifier: read the party with `read_entity`. A line
     of another regime or of another party does not support it. `removed` needs the act or the
     notice of the authority that ends the listing. `annulled` needs the final decision of the
     court. The absence of an entry from a list file supports no status.
   - A supply, agency or payment relation (`supplies_items_to`, `acts_for`, `transfers_funds_to`,
     `pays_for`, `settles_through`): the passage must state the act itself. These words give no
     such relation, and the fact stays `associated_with` or `designated_by`: "materially
     assisted", "provided goods or services to or in support of", "supports the military-industrial
     complex", "customers include", "attempted to supply", "would facilitate", "scheme to",
     "involved in procurement", "transshipment" ("procured" gives a relation only in the reverse
     direction), a FinCEN typology that names no party, and a bare entry of a sanctions list. Do
     not promote a unit with such a relation: reject the relation with `reject_relation`.
     The one exception is `pays_for` for a plan or a scheme ("would facilitate ... on behalf
     of"): promote it only with the attribute `status: planned`.
     One fact gets one type only. Test `pays_for` against `settles_through`: when the far end is
     a principal that the bank pays for, it is `pays_for`. When the far end is a channel that
     the party uses, it is `settles_through`. An EU ban on transactions with a bank is
     `restricted_by`.
   - A start or an end of a relation of the record (the card reads "Start of a relation" or "End
     of a relation"): the passage must state that day for that relation. The date of a designation is never the start
     of a supply, an agency or a payment: the date comes from the activity that the source gives.
     An end that the source does not give stays empty. A date of publication,
     a date of a later change, or a day of another entry does not support it.
4. Decide:
   - A unit of a batch whose answer gave `checkFailure` has no check of a second model yet: do not
     call `promote_unit` or `promote_clean_proposals` on it. Write its id in your result. A row of
     a reference dataset never has this check, so this line does not apply to it.
   - The passages state each act, and no fault blocks the unit: call `promote_unit`.
   - The unit is wrong as a whole: call `reject_unit` with the reason and, if necessary, a note.
   - Only one relation is wrong: call `reject_relation` with the id of its act. The rest of the
     unit stays in the queue: decide it with the same rules.
   - Each clean unit of one group is correct: call `promote_clean_proposals` with the group and
     the units that you read. Give only the units whose passages you read. The database refuses
     each unit that is not clean, and writes the others.
   - The unit is an event that a unit in the lane of the waiting units states already, from
     another source: call `join_unit` with the doubted unit, the waiting unit and your reason.
     Do not reject the doubted unit: a rejection loses its source.
   - You are not sure: send the unit to the skill `expert-panel`, and decide it with its verdict.
5. Give `why` for each decision: one or two sentences that name the passage and say how it
   supports the decision. The operator reads it beside the origin.
6. To correct the record, read the accepted act or the two entities and the cited passage of
   each first (`read_decided`, `list_proposals`, `read_entity`).
   - An accepted act is wrong, and a passage shows it: call `remove_act` with the act, the
     passage (document, page, excerpt) and your reason. When the record says that a later act set
     the value, remove that later act first.
   - Two accepted entities are one thing, and a passage identifies both, such as one identifier:
     call `join_entities` with the two entities, the passage and your reason. Two entities with
     no common identifier stay apart.
   - One value of a list is wrong, for example a former name that a join added and that is not a
     name of the entity: call `remove_value`. Never send a shorter list through `propose`: it adds.
   - A value of a relation is true for the party, but the source does not give it for this
     relation (the items of all the deliveries of a supplier, on the relation to one recipient):
     call `remove_value` with `relationId`. Do not remove the relation.
   - An official list or a register gives the current name of an entity: call `rename_entity` with
     that passage. The old name is kept. A wrong rename needs two removals: the acts `rename` and
     `kept` of its answer.
   - One source of a relation does not state the relation: call `remove_source`. When it is the
     one source, remove the relation with `remove_act`.
   - A stored document has a false title: call `retitle_document` with the passage that writes the
     title.
   - An end of a relation is wrong: remove its act with `remove_act`, and the proposer session
     sends the right end. An end with `endRule` "day_before_entry_into_force" is stated when one
     passage gives the entry into force of the EU act that ends the relation: code computed the
     day from that passage.
   - You are not sure: send the act or the pair to the skill `expert-panel`.
7. When the record refuses a decision, read the reason and the field. A blocked unit, such as a
   unit with an impossible link, cannot be promoted by anyone: reject it or leave it.

## Never

- Never decide a unit that you proposed, or that an agent proposed when you share its context.
- Never decide a unit that a spec or a ticket holds in the queue: the spec or the ticket names the
  unit, its group or its kind of act, and says that it waits. Leave it for the session that the
  spec or the ticket names.
- Never decide before you read the cited passage.
- Never remove an act or join two entities that you proposed: a new reviewer agent does it.
- Never promote a unit to make the queue shorter. A wrong promotion goes into the record.
- Never copy a value of the passage into `why` as a new fact. `why` explains a decision, and it
  proposes nothing.
