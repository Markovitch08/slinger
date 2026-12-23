import * as THREE from 'three';
import { crisp, makeCanvas } from '../engine/proceduralTexture.ts';
import { retrofy } from '../engine/retroMaterial.ts';

const WIDTH = 512;
const HEIGHT = 128;

/** Words hanging above the street, clear of the outlaw's head. Works the same in VR and on desktop. */
export class Caption {
  readonly mesh: THREE.Mesh;
  private readonly ctx = makeCanvas(WIDTH, HEIGHT);
  private readonly texture: THREE.CanvasTexture;
  private shown = '';

  constructor() {
    this.texture = crisp(new THREE.CanvasTexture(this.ctx.canvas), false) as THREE.CanvasTexture;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.85),
      retrofy(
        new THREE.MeshBasicMaterial({
          map: this.texture, transparent: true, depthWrite: false, toneMapped: false, fog: false,
        }),
      ),
    );
    this.mesh.position.set(0, 2.72, -7);
    this.mesh.renderOrder = 30;
    this.mesh.visible = false;
  }

  set(title: string, detail = ''): void {
    const key = `${title}\n${detail}`;
    if (key === this.shown) return;
    this.shown = key;
    this.mesh.visible = title !== '';
    const { ctx } = this;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#24120a';
    const line = (text: string, y: number, font: string, color: string, outline: number) => {
      ctx.font = font;
      ctx.lineWidth = outline;
      ctx.strokeText(text, WIDTH / 2, y, WIDTH - 24);
      ctx.fillStyle = color;
      ctx.fillText(text, WIDTH / 2, y, WIDTH - 24);
    };
    line(title, 44, '900 50px Rockwell, "Roboto Slab", Georgia, serif', '#ffe3a6', 10);
    if (detail) line(detail, 98, '700 25px Rockwell, "Roboto Slab", Georgia, serif', '#fff3d9', 7);
    this.texture.needsUpdate = true;
  }
}
