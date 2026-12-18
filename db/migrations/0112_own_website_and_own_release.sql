-- =============================================================================================
-- 0112 — the own website and the own release of a company                            ORDERED
--
-- THE OPERATOR ADDED TWO RULES TO S3 ON 17 DECEMBER 2026 (decisions.md S3, ADR 0043).
--
-- The rule own_website accepts the website of a company when the company states it in its own
-- report on that host, and one independent author C or better names the host in its own words.
-- The setting holds the letter of the second author, as the operator approved it.
--
-- The rule own_release accepts the direct holders, the revenue and the net income of a company
-- from a dated results release or investor page of the company. A declaration of such a page
-- has its own kind. The settings hold the age of the page and the letter of its author.
--
-- No row of the record changes: no declaration has the new kind, and the rules have no decision
-- yet.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

ALTER TABLE rule_config DROP CONSTRAINT rule_config_rule;
ALTER TABLE rule_config ADD CONSTRAINT rule_config_rule
  CHECK (rule IN ('impossible', 'doubt', 'reference_dataset', 'strong_sources', 'self_report',
                  'own_release', 'own_website', 'weak_sources'));
INSERT INTO rule_config (rule, version, settings)
VALUES ('own_website', 1, '{"letter": "C"}'),
       ('own_release', 1, '{"months": 24, "letter": "C"}');

ALTER TABLE issuer_report DROP CONSTRAINT issuer_report_kind;
ALTER TABLE issuer_report ADD CONSTRAINT issuer_report_kind
  CHECK (kind IN ('statutory', 'ifrs', 'release'));

RESET ROLE;
