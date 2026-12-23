/**
 * Height of whatever is underfoot in the venue on show. Brass, hats and guns land on it
 * without needing to know where they are; the Stage repoints it when the venue changes.
 */
export const ground = { floorAt: (_x: number, _z: number): number => 0 };
