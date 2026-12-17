# ADR 0044 — A dated release of a company names its direct holders

**Status** Accepted · 17 December 2026

## Context

ADR 0042 lets a declared statutory or IFRS report of a company count alone for the company
itself. Many companies publish their holders and their main results first, or only, in a dated
results release or on an investor page of their website. The declaration refuses such a page,
because it refuses each press release and news page. The facts of these companies wait.

The fifth report needs most the links between companies: who owns what. The figures of a company
are of less use. The operator approved a narrow rule for such pages on 17 December 2026.

## Decision

- **A new kind of declaration, release.** A reviewer, or the operator, can declare a dated results
  release or investor page of the company with the kind release. The tests of the declaration
  stay: a company or a bank of the record, a page on a website of the company that the record
  holds, a date in the past and not after the retrieval, a passage of the page that holds the
  year. The kind lifts only the refusal of a press release or a news page of the company. The
  passage gives the "as of" date in the words of the page, with its day. The day of the retrieval
  never counts. A declaration is written once, and a new reviewer agent declares it, as for a
  report.
- **A new named rule, `own_release`, comes after the rule self report and before the rule own
  website.** It accepts a unit when each fact is strong or fits the rule. A fact fits when one of
  its checked sources states it, has an author C or better, and cites only declared releases of
  one company, not more than 24 months older than the day of the rule, and the fact is one of:
  - a direct holder of the company: a holder that owns or controls the company, or a new entity
    with only a type and a name that such a relation in the same unit links to the company;
  - the revenue or the net income of the company, as an IFRS or RAS line item that the method of
    the figure names.
- **Never more.** An adjusted, normalized, underlying or pro forma figure, EBITDA, any other
  figure, the board, a stake of the company in another company and an adverse claim do not pass by
  this rule. A declared release never feeds the rule self report.
- **The audited report wins.** A declared statutory or IFRS report of the same company, of the
  same date or later, stops the release from counting. A later declared document of the company
  that gives another value of the same figure blocks the figure.
- **The public text names the rule and the date.** The label says "reported by the company
  itself" and the date of the release. For a holder it says "direct holder named by the company",
  and never "owner": a release names the direct holder, and the holder can hold the stake for
  another party.

## Cost

- A release is less sure than an audited report. The rule accepts only the facts that a company
  rarely gets wrong about itself, and the label says who said it.
- A holder that a release names can be a nominee or an offshore vehicle. The label says "direct
  holder", so a reader does not read it as the final owner.
- A later document that gives other holders does not block a holder: code cannot tell that a list
  of holders changed. A later differing figure blocks a figure.
- A unit that holds a fact of a declared report and a fact of a declared release waits: each rule
  reads only its own kind of declaration.
- The test of the standard reads the method of the figure. A figure whose method does not name
  IFRS or RAS waits.

## Alternatives

- **Accept every fact of a release, as for a report.** Refused: a release gives adjusted figures
  and forecasts, and the report needs the links first.
- **Count a release only as one author C.** That is the rule of today, and the facts wait.
