-- =============================================================================================
-- 0107 — a claimed strike has a Sentinel-2 image before and after it                     ORDERED
--
-- NOTHING LINKED A STRIKE TO ITS IMAGES. The worker stores each image as a document, and the site
-- must show the image before and the image after the claimed day. One row holds one side of one
-- strike: the stored image with its scene, its day, its cloud share and its credit, or the text of
-- a miss that names the scenes that were tried.
--
-- THE LINK IS NOT A RELATION AND NOT A CITATION. A citation makes the document a source that
-- asserts the claim, and an image states no damage, so it must not support the strike. One image
-- can be the "after" of one strike and the "before" of the next one, so the side is on the link.
--
-- THE KEY IS THE STRIKE AND THE SIDE, so a second run of the worker replaces the row. One door
-- writes the rows. The release reads only this table: it never matches an image by box or day.
--
-- A DELETE OF THE IMAGE KEEPS THE ROW. The row of an image keeps its scene, and the release
-- leaves out a side whose document is gone. A row is an image (a scene) or a miss (a tried text),
-- never both and never neither.
-- =============================================================================================

SET LOCAL ROLE gabriel_owner;

CREATE TABLE event_image (
  event_id     uuid NOT NULL
               CONSTRAINT event_image_event_fkey REFERENCES entities(id)
               ON UPDATE RESTRICT ON DELETE CASCADE,
  side         text NOT NULL CONSTRAINT event_image_side CHECK (side IN ('before', 'after')),
  -- Plain text and not doc_id: the domain refuses a NULL, and a miss has no document. The foreign
  -- key is the check, and it holds the same rule.
  document_id  text
               CONSTRAINT event_image_document_fkey REFERENCES documents(id)
               ON UPDATE RESTRICT ON DELETE SET NULL,
  scene_id     text CONSTRAINT event_image_scene_named CHECK (btrim(scene_id) <> ''),
  scene_day    date,
  cloud        real CONSTRAINT event_image_cloud_share CHECK (cloud >= 0 AND cloud <= 1),
  attribution  text CONSTRAINT event_image_attribution_named CHECK (btrim(attribution) <> ''),
  tried        text CONSTRAINT event_image_tried_named CHECK (btrim(tried) <> ''),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, side),
  CONSTRAINT event_image_image_or_miss CHECK (
    (tried IS NULL AND scene_id IS NOT NULL AND scene_day IS NOT NULL AND cloud IS NOT NULL
       AND attribution IS NOT NULL)
    OR (tried IS NOT NULL AND document_id IS NULL AND scene_id IS NULL AND scene_day IS NULL
       AND cloud IS NULL AND attribution IS NULL))
);

-- The foreign key to documents needs an index on this side for the delete of a document.
CREATE INDEX event_image_document ON event_image (document_id) WHERE document_id IS NOT NULL;

RESET ROLE;
