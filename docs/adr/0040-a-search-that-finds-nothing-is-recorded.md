# ADR 0040: a search that finds nothing is recorded

**Status:** Accepted, 30 November 2026.

## Decision

The completeness measure of the civil map points reads the record. A research agent can write that a
search of the held documents found nothing for one item of one node. The record keeps the day and
the documents that were read. It is not a fact of the graph: it has no proposal and no review, and
the public read does not show it.

The measure uses these rules:

- A civil node is each node that is not a military unit. A map point is a civil node with its own
  geometry. A position that a parent gives is not measured.
- The main network is the largest group over all relations between civil nodes.
- The chain of parent companies reaches the main network when it reaches the largest group of
  parties and other non-asset nodes with no sanctions relation. A shared asset or a shared sanction
  is not a chain of parent companies.
- A search for a parent is recorded on the company, so one search serves all the points of that
  company.
- A record never counts as a link. A relation that comes later has priority over it.

## A search of a register ends an ownership chain

Added on 11 December 2026.

The record also takes a search of a register for the owner of a company. Such a record states one
of two cases: the register does not publish the owner, or the register holds no record of the
company. It names the register, the day of the search and the query, and its documents hold the
stored answer of the register. The database refuses a case that has no register.

A second measure reads these records for the entities under watch of the report. It follows the
ownership relations up from each entity and gives the stop of each chain: the state, a designated
party, a party that is not designated, one of the two cases of a register, or "not searched". The
rules of this measure:

- A search of the held documents only is not a search of a register. Its chain stays at "not
  searched", and that count is never added to a count of a register.
- The list of the registers is closed, with one entry for a register that the list does not hold.
  A count by register is then exact, and a new register needs no change of the data.
- The two cases stay apart, because "no record" can be a fault of the search. The query lets a
  later reader do the search again.
- The count by entity is the main figure, and each entity under watch is in exactly one of its
  lines. A count by chain grows with the number of owners.
- A chain ends at the first party that is a state body or a designated party. The state comes
  before a designation: a designated company of which the state owns the majority ends its chain
  at the state. With a smaller state share, or with no stated share, the chain ends at that
  company as a designated party. A state body ends a chain with each share, and the measure gives
  the weakest share of each chain, so a small state share stays visible.
- The date that a document gives for a share is an attribute of the ownership relation, because
  two shares of one document can have different dates. It goes through a reviewed proposal as each
  other fact.
- The set of the entities comes from the data release of the report, and the chains come from the
  database at the time of the read, because only the database holds the searches. The measure can
  also read the chains from the release, so each person can do the count again with no database.
  That count holds no search of a register.

## A release holds what the ownership test of the report reads

Added on 12 December 2026.

Each count of the report must come again from its data release, with no database (ADR 0036). So a
release holds three more files:

- The searches of a register that end a chain. A search is a record of work and not a fact, and its
  file says so. A search about a natural person never leaves, and the text of the query never
  leaves, because it is a free text.
- The reason of each chain that stays open: if a register was searched, and why the chain is still
  open. This file comes from the research and not from the record, because the record takes a
  search only when it ends a chain. It gives its source and its date. This is a shortcut: the
  reasons move to the record when the record takes a search that leaves a chain open.
- The class of each owner that the release does not hold. A release holds a person only with a
  designation, and a relation only when it holds its two ends (ADR 0039). So an owner that is a
  natural person with no designation is absent, and a count from the release reads its chain as
  "not searched". The file gives the owned party and the class of the owner, and nothing more: no
  identifier, no name, no share and no document of the owner. It is an exception to the rule of
  the two ends, and the file says so. An expert panel agreed on this file on 12 December 2026.

A command computes each result of the ownership test from these files and the release. The report
applies its method annex. That annex reads two ends in another way than the measure above: a
designated company of the state ends at the designated party, with the mark of the state, and a
body of another state is a party that is not designated. The command applies the annex on the
chains of the measure, and the measure itself does not change.

**Cost.** The file of the hidden owners tells that the record holds an owner for a named company,
and that this owner is a natural person. For a company with one owner in a public register, a
reader can find the person there. The file also tells that the record holds an owner that is not
public for a named company, with nothing about that owner. The record of a search and the reasons
become public.

## Reason

A research agent must not do the same search again, and the later decision on external research
needs the list of the searches that found nothing. A proposal needs a passage of a source, and no
passage states an absence. A file in the repository is public and is not tied to the record.

## Cost

- No reviewer checks a negative result. A wrong record closes work until the operator removes it
  with the owner of the database. A new document does not open the work again. The day and the
  documents of the record let a later rule do this.
- The item of the parent chain does not use the same network as the groups of the report.
- No reviewer checks a search of a register. The stored answer of the register and the query are
  the only guard against a wrong "no record".
- The measure of the chains is not a count of a frozen release: a later run on a changed database
  gives a different result, so each published count states its day.
- A company never ends its chain as "a party that is not designated", because no fact of the
  record shows that a company has no controlling holder.
