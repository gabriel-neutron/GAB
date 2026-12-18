-- =============================================================================================
-- 0108 — each check of one nullable column of event_image states its NULL guard          ORDERED
--
-- A CHECK PASSES WHEN ITS EXPRESSION YIELDS NULL. Four checks of 0107 read one nullable column and
-- did not name the NULL. They accepted a NULL by that rule, which is the intended result, but the
-- schema test requires that each such check states its guard, so a reader sees the NULL as a
-- decision. The checks now say `<column> IS NULL OR ...`.
--
-- No row of the record changes: each check accepts the same rows as before.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

ALTER TABLE event_image DROP CONSTRAINT event_image_scene_named;
ALTER TABLE event_image ADD CONSTRAINT event_image_scene_named
  CHECK (scene_id IS NULL OR btrim(scene_id) <> '');

ALTER TABLE event_image DROP CONSTRAINT event_image_cloud_share;
ALTER TABLE event_image ADD CONSTRAINT event_image_cloud_share
  CHECK (cloud IS NULL OR (cloud >= 0 AND cloud <= 1));

ALTER TABLE event_image DROP CONSTRAINT event_image_attribution_named;
ALTER TABLE event_image ADD CONSTRAINT event_image_attribution_named
  CHECK (attribution IS NULL OR btrim(attribution) <> '');

ALTER TABLE event_image DROP CONSTRAINT event_image_tried_named;
ALTER TABLE event_image ADD CONSTRAINT event_image_tried_named
  CHECK (tried IS NULL OR btrim(tried) <> '');

RESET ROLE;
