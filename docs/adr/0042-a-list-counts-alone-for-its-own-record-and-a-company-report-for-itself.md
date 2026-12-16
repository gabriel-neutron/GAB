# ADR 0042 — A list counts alone for its own record, and a company report for itself

**Status** Accepted · 16 December 2026

## Context

Rule S3 (`decisions.md`) accepts a fact with one source A on a site of its author, or with two
independent sources. Many facts of the report wait with one source C. An expert panel read the
waiting facts on 15 December 2026 and found two faults:

- An EU act or an OFAC entry counted alone for every fact that it states. A sentence of a
  statement of reasons, such as "X owns Y", is a claim of the author about another party, and
  it passed alone like the designation itself.
- A dated statutory or IFRS report of a company about its own holders, board and amounts is the
  first-hand record of these facts, but the company is a C author. Such a fact never passed
  alone.

The panel also found that the sites of the EU and OFAC authors were in the reference set already.
The facts of these authors waited because a unit that holds a strong act and a weak act waits as
a whole, and not because of the sites.

The operator approved two changes of S3 on 16 December 2026.

## Decision

- **A list counts alone only for its own record.** The operator marks a reference author "own
  record only" from the reference set file. A lone source of such an author counts alone only for
  a listing (a designation, a restriction, an exemption, the act that issued it) and for the
  identity data of the listed party or of the act. Each other claim, also the values of a parent
  that the list does not name, of the author needs a second independent source, as
  any other claim. The mark only narrows what counts alone, so it needs no approval and it is
  never taken back. The Official Journal of the EU and OFAC hold the mark.
- **A consolidated EU text is no lone source.** EUR-Lex marks a consolidated text in its CELEX
  number and its address. It is a copy with no legal value, so it counts as a copy on another
  site.
- **A dated report of a company about itself passes alone.** A new named rule, `self_report`,
  comes after the rule of strong sources. It accepts a unit when each fact is strong or reported
  by the company itself. A fact is reported by the company itself when one of its checked sources:
  - states the fact (no reported claim, no denial) and cites only a declared report of one
    company;
  - is about that company: its own values or figures, a holder that owns or controls the company,
    a person who acts for the company, or a new entity with only a type and a name that such a
    relation in the same unit links to the company. The values of that new entity are facts
    about another party. A stake of the company in another company is not in the rule: the operator approved
    the own holders, the own board and the own amounts only;
  - has an author C or better;
  - has a report date not more than 24 months before the day of the rule.
- **A declaration names the report, and code checks it.** No model decides that a document is a
  statutory report. A reviewer, or the operator, declares the document, the company, the kind
  (statutory or IFRS), the date of the report and the passage that gives the date. The database
  refuses the declaration when the company is not a company or a bank, when the document is not
  on a website of the company that the record holds (a copy has no link to the issuer; a website
  with a path, such as a page on a shared disclosure host, covers only the addresses under that
  path), when the document is a press release, an article, a news page or a post, when the date is in the future or after the
  retrieval, and when the passage does not hold the year of the date. A declaration is written
  once. The same tests run again when the rule reads the declaration.
- **The public text names the rule.** The origin of the decision gives the date of the report,
  and the label of the claim says "reported by the company itself, in its report of" that date.
- An adverse claim stays a doubt (S6) before any rule of sources, so this rule never accepts it.

## Cost

- A fact of a list about another party now waits for a second source. Some facts that passed
  before would wait now. A decided act does not change.
- A company with no website in the record cannot have a declared report. The website must first
  enter the record as a reviewed fact.
- A company report can hide a holder behind an offshore holder, or give an adjusted figure. The
  rule accepts what the company says about itself, and the label says so.
- The age counts on the day of the rule. A fact that passed stays accepted when its report grows
  old, and the label keeps the date of the report.

## Alternatives

- **Two independent C authors.** The panel refused it: the press of Russia rewrites one filing,
  so one author counts two times.
- **A model that reads the kind and the date of a report.** Refused: S3 lets no model decide the
  state of a unit.
- **A list of sites with paths for the Official Journal.** A site of the reference set is a host
  name. The test of a consolidated text does the same work with no new form of a site.
