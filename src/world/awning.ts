import * as THREE from 'three';

const COLUMNS = 14;
/** Rows of quads down the slope, then down the loose edge hanging off its front. */
const SLOPE = 4;
const HEM = 2;
const ROWS = SLOPE + HEM;

/** Slung from the general store's porch roof, over the street and just to the outlaw's side. */
const HUNG = { x: -4.62, y: 2.76, z: -14.2, width: 3.2, reach: 1.15, drop: 0.5, hem: 0.34 } as const;

const IDLE = 0.07;
const FADE = 1.9;

/** A shop awning that can be made to crack in the wind. One draw call, moved by hand on the CPU. */
export class Awning {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry>;
  private readonly position: THREE.BufferAttribute;
  /** Clock and how hard it is blowing, 0-1. */
  private readonly state = new Float32Array([0, IDLE]);

  constructor(material: THREE.Material) {
    const geometry = new THREE.PlaneGeometry(1, 1, COLUMNS, ROWS);
    this.position = geometry.getAttribute('position') as THREE.BufferAttribute;
    this.position.setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.update(0);
  }

  flap(): void {
    this.state[1] = 1;
  }

  update(dt: number): void {
    const { state, position } = this;
    state[0]! += dt;
    state[1] = IDLE + (state[1]! - IDLE) * Math.exp(-FADE * dt);
    const t = state[0]!;
    const blow = state[1]!;
    const out = position.array as Float32Array;
    let i = 0;
    for (let row = 0; row <= ROWS; row++) {
      const along = Math.min(1, row / SLOPE);
      const hang = Math.max(0, row - SLOPE) / HEM;
      for (let column = 0; column <= COLUMNS; column++) {
        const u = column / COLUMNS;
        // A wave runs down the street through the cloth, wildest at the free edge.
        const wave = Math.sin(t * 21 - u * 7) * 0.6 + Math.sin(t * 34 + u * 11) * 0.4;
        const lift = blow * along * along * (0.17 + 0.22 * wave);
        out[i++] = HUNG.x + HUNG.reach * along + hang * blow * (0.22 + 0.2 * wave);
        out[i++] = HUNG.y - HUNG.drop * along - 0.06 * Math.sin(Math.PI * along) + lift - hang * HUNG.hem * (1 - 0.3 * blow);
        out[i++] = HUNG.z + (u - 0.5) * HUNG.width;
      }
    }
    position.needsUpdate = true;
  }
}
