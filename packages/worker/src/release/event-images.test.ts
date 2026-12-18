import { expect, test } from 'vitest';

import { applyPairRule } from './event-images.ts';
import type { ReleaseClaim, ReleaseEventImage } from './release-record.ts';

const A = '0a1f0000-0000-4000-8000-0000000000a1';
const B = '0a1f0000-0000-4000-8000-0000000000b2';

const image = (event_id: string, side: 'before' | 'after', document: string, day: string) => ({
  event_id,
  side,
  document_id: document,
  s3_key: `k/${document}`,
  sha256: 'h',
  scene_id: `S2_${day}`,
  scene_day: day,
  cloud: 0,
  attribution: 'Contains modified Copernicus Sentinel data 2026',
  tried: null,
});

const day = (subject_id: string, value: unknown) =>
  ({ subject_kind: 'entity', subject_id, attribute: 'occurred_on', value }) as ReleaseClaim;

test('a strike that passes the rule keeps its rows, and a strike that fails it keeps only its status', () => {
  const rows: ReleaseEventImage[] = [
    image(A, 'before', 'doc_a1', '2026-05-12'),
    image(A, 'after', 'doc_a2', '2026-05-18'),
    image(B, 'before', 'doc_b1', '2026-05-01'),
    image(B, 'after', 'doc_b2', '2026-05-18'),
  ];
  const out = applyPairRule(rows, [day(A, ['2026-05-14', '2026-05-15']), day(B, ['2026-05-15'])]);
  expect(out.slice(0, 2)).toEqual(rows.slice(0, 2));
  const status = 'No valid pair: an image is more than 7 days from the claimed day';
  expect(out.slice(2)).toMatchObject([
    { event_id: B, side: 'before', document_id: null, s3_key: null, scene_id: null, tried: status },
    { event_id: B, side: 'after', document_id: null, s3_key: null, scene_id: null, tried: status },
  ]);
});
