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

## Reason

A research agent must not do the same search again, and the later decision on external research
needs the list of the searches that found nothing. A proposal needs a passage of a source, and no
passage states an absence. A file in the repository is public and is not tied to the record.

## Cost

- No reviewer checks a negative result. A wrong record closes work until the operator removes it
  with the owner of the database. A new document does not open the work again. The day and the
  documents of the record let a later rule do this.
- The item of the parent chain does not use the same network as the groups of the report.
