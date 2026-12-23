import type { VenueId } from '../../game/config.ts';
import { buildAmbush } from './ambush.ts';
import { buildMainStreet } from './mainStreet.ts';
import { buildRange } from './range.ts';
import type { VenueBuilder } from './types.ts';

export const VENUE_BUILDERS: Record<VenueId, VenueBuilder> = {
  mainStreet: buildMainStreet,
  dryGulch: buildMainStreet,
  railCrossing: buildMainStreet,
  saloonPorch: buildMainStreet,
  lanternAlley: buildMainStreet,
  range: buildRange,
  ambush: buildAmbush,
};
