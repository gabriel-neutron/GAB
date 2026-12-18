import { geolocationMethod } from '@gab/proposal/geolocation-method';
import { Client } from 'pg';

import { appAddress } from './address.ts';
import type { SubCommand } from './command.ts';

const USAGE =
  'Usage: pnpm worker set-point <entity> <longitude> <latitude> <method>. The entity gets a ' +
  'point at this place, with this method of geolocation (for example osm_object). The act is ' +
  'signed by the operator and cites the hand-entered source.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** Moves the point of one entity through the door of the operator. The worker role holds no grant
 * on the door. It gives 1 when the door refuses, and 2 for a usage fault. */
export const setPointCommand: SubCommand = async (args) => {
  const [id, lonText, latText, methodText, ...rest] = args;
  const lon = Number(lonText);
  const lat = Number(latText);
  const method = geolocationMethod.safeParse(methodText);
  if (
    id === undefined ||
    !UUID.test(id) ||
    rest.length > 0 ||
    lonText === undefined ||
    latText === undefined ||
    !(Math.abs(lon) <= 180) ||
    !(Math.abs(lat) <= 90) ||
    !method.success
  ) {
    console.error(USAGE);
    return 2;
  }
  const client = new Client({ connectionString: appAddress() });
  await client.connect();
  try {
    await client.query(
      `SELECT public.sign_change('operator', 'update_entity', $2::jsonb,
         ARRAY['manual']::text[], 'entity', $1::uuid, '{}'::uuid[])`,
      [
        id,
        JSON.stringify({
          geom: { type: 'Point', coordinates: [lon, lat] },
          geom_method: method.data,
        }),
      ],
    );
    console.log(`moved ${id} to ${String(lon)},${String(lat)} (${method.data})`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The change was refused.');
    return 1;
  } finally {
    await client.end();
  }
};
