export type SurfaceKind = 'wood' | 'stone' | 'metal' | 'dirt';

export interface BoxCollider {
  readonly shape: 'box';
  readonly kind: SurfaceKind;
  readonly minX: number; readonly minY: number; readonly minZ: number;
  readonly maxX: number; readonly maxY: number; readonly maxZ: number;
}

export interface CylinderCollider {
  readonly shape: 'cylinder';
  readonly kind: SurfaceKind;
  readonly x: number; readonly z: number; readonly radius: number;
  readonly minY: number; readonly maxY: number;
}

export type Collider = BoxCollider | CylinderCollider;

export function boxCollider(
  kind: SurfaceKind,
  width: number, height: number, depth: number,
  x: number, y: number, z: number,
): BoxCollider {
  return {
    shape: 'box', kind,
    minX: x - width / 2, maxX: x + width / 2,
    minY: y - height / 2, maxY: y + height / 2,
    minZ: z - depth / 2, maxZ: z + depth / 2,
  };
}
