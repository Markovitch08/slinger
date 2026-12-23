import * as THREE from 'three';

const TIME = 0.28;

/**
 * Blacks out the view while the scenery changes. A shell around the head works in both eyes,
 * unlike an overlay on the page, and spares the player a sudden jump.
 */
export class Curtain {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private closed: (() => void) | null = null;
  private level = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 12, 8),
      new THREE.MeshBasicMaterial({
        color: 0x080402, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
      }),
    );
    this.mesh.renderOrder = 100;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Something is still waiting for the dark. */
  get closing(): boolean {
    return this.closed !== null;
  }

  /** Fades out, runs `inTheDark` once nothing can be seen, then fades back in. */
  drop(inTheDark: () => void): void {
    this.closed = inTheDark;
  }

  update(dt: number): void {
    if (!this.closed && this.level === 0) return;
    this.level = Math.min(1, Math.max(0, this.level + (this.closed ? dt : -dt) / TIME));
    this.mesh.material.opacity = this.level;
    this.mesh.visible = this.level > 0;
    if (this.closed && this.level === 1) {
      const run = this.closed;
      this.closed = null;
      run();
    }
  }
}
