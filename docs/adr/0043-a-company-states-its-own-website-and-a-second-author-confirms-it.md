# ADR 0043 — A company states its own website, and a second author confirms it

**Status** Accepted · 17 December 2026

## Context

ADR 0042 lets a dated statutory or IFRS report of a company count alone for the company itself.
A reviewer must first declare the report, and the declaration needs a website of the company in
the record, on the host of the report. A copy on another host has no link to the issuer.

The website of a company enters the record only by rule S3 (`decisions.md`): an official list for
its own record, one source A, or two independent sources with one B or better. Many companies
have no row in a reference dataset and no entry on a sanctions list. Their website never passes,
so their stored annual reports can never be declared, and their facts wait.

An expert panel read the problem on 17 December 2026. The operator approved its verdict on the
same day.

## Decision

- **A new named rule, `own_website`, comes after the rules self report and own release (ADR
  0044).** It accepts a unit when
  each fact is strong or the own website of the company.
- **The fact is the website of the company itself.** It is the website value, and only that
  value, of a company or a bank of the record. The value is one host with no path: a page of a
  company on a shared host is no own website.
- **The company states it.** One checked source of the fact has the company as its author: one
  name of the author is the name, an alias or a former name of the entity. A name that waits for
  the decision of the operator does not count. Each citation of that source states the fact and
  cites an annual, statutory or IFRS report on that host. A press release, a news page and a page
  that is no report do not count, and the rule reads the same press test as the declaration of a
  report. A shared disclosure host, such as the e-disclosure site of Interfax, is the website of
  no company. The letter of the company is not read: the second author confirms the value.
- **A second author confirms it.** Another checked source of the same fact has an author with a
  letter C or better, and this author is no name of the company. One of its citations is
  independent of a citation of the company, by the same proof as the digit: different authors,
  controllers, sites and passages. Its excerpt names the host. On an issuer card or a register
  entry of a disclosure host or of a host of the Moscow Exchange, a web address or a link in the
  excerpt counts when its host, after "www." is dropped, is the host; its path does not matter. A
  press page or a report on such a host is no card. On any other page, the excerpt names the host
  in its own words, with or without "www.": a web address or the target of a link does not count.
  A longer host that starts with the same name does not count.
- **When code is not sure, the fact stays open.** An author that no worker answer resolved, a
  passage that code cannot read, or a pair that code cannot prove independent counts as one
  author.
- **One publisher is one author.** An e-disclosure page and an Interfax article never make the
  pair. A page of the issuer on the Moscow Exchange, or an entry of a register, is the best second
  author.
- **The public text names the second author.** The origin of the decision names the rule, its
  version and the second author. The label of the claim says "website stated by the company and
  confirmed by" that author. With two such authors, the first name in the order of the alphabet
  counts.
- **The rule decides nothing else.** It never accepts another value of the company, a value of
  another entity or a relation. After the website enters the record, a reviewer can declare the
  reports on that host (ADR 0042).

## Correction, 17 December 2026

The first build read every excerpt as press and erased each link. An issuer card gives the
website only as a link, so no card could confirm a website, and the best second author of the
panel verdict never counted. The "own words" limit now applies to press only. All other limits
stay.

## A later step that this ADR does not decide

The panel also agreed a second step. First, count the priority facts that wait because their
company has no statutory or IFRS report in the record. A wider rule for the results releases of a
company comes up again only when more than 30 priority facts have no such document. This ADR does
not decide that rule.

## Cost

- The website of a company passes with one author C, when the company states it in its own
  report. A false value needs two errors: a report on the wrong host that names the company, and
  a second author that names the same host.
- The test of the name of the author is strict. A company whose report author has a name that is
  not a name of the entity waits until the name joins the entity or the operator decides.
- The test of a report reads the type, the address and the title of the document. An annual
  report with a title of no known form waits.
- A host that the second author writes in another script, or with a path, does not count.
- The test of a card reads only the host, the address and the title of the page. Another page of
  a disclosure host or of the Moscow Exchange that is no press page and no report also counts as
  a card. Its link still must give the host of the website, and its author must be independent.

## Alternatives

- **Declare the report with no website.** Refused: the host is the one link between a stored
  report and its issuer, and a declaration with no link lets a copy on another site pass.
- **Two independent C authors for any website.** Refused: the press of Russia copies one filing,
  so one author counts two times.
- **A model that reads the excerpt.** Refused: S3 lets no model decide the state of a unit.
