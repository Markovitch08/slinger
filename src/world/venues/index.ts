import type { VenueId } from '../../game/config.ts';
import { buildAmbush } from './ambush.ts';
import { buildDryGulch } from './dryGulch.ts';
import { buildLanternAlley } from './lanternAlley.ts';
import { buildMainStreet } from './mainStreet.ts';
import { buildRailCrossing } from './railCrossing.ts';
import { buildRange } from './range.ts';
import { buildSaloonPorch } from './saloonPorch.ts';
import type { VenueBuilder } from './types.ts';

export const VENUE_BUILDERS: Record<VenueId, VenueBuilder> = {
  mainStreet: buildMainStreet,
  dryGulch: buildDryGulch,
  railCrossing: buildRailCrossing,
  saloonPorch: buildSaloonPorch,
  lanternAlley: buildLanternAlley,
  range: buildRange,
  ambush: buildAmbush,
};
