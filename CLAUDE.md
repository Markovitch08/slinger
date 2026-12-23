# Project Rules: VR Wild West Gunslinger (WebXR)
- Stack: TypeScript, Vite, Three.js (`three@0.187.0`), `WebGLRenderer`, Web Audio API (procedural Foley), zero external binary assets required at boot (all textures, geometry, and audio procedural).
- Target: Real-time 72-90 fps Meta Quest 3 (WebXR `immersive-vr` via Quest Browser) + desktop mouse/keyboard fallback using a shared `InputFrame` abstraction.
- Art Direction ("Realistic Retro + Subtle Pixel Shader"): Grounded 1880s proportions, PBR roughness/metalness, and dramatic golden-hour sunlight layered with:
  1. Crisp low-res procedural canvas textures (`128x128` world props/boards/dirt/adobe, `256x256` hero revolver/outlaw) using `magFilter = THREE.NearestFilter` and `minFilter = THREE.LinearMipmapLinearFilter` (mipmaps enabled to prevent distant shimmer).
  2. Material-level 4x4 Bayer ordered dithering + soft RGB quantization via `onBeforeCompile` at `#include <dithering_fragment>` (post-tonemap and post-colorspace so shadows stay warm).
  3. Stereo-safe pixel scaling (`Clean` / `Subtle Retro [default]` / `Heavy Retro`) saved in `localStorage`. On desktop: CSS `image-rendering: pixelated` + internal resolution scale factor. On Quest WebXR: `renderer.xr.setFramebufferScaleFactor(...)` strictly BEFORE `requestSession`.
- Hard Visual Bans: NO naive fullscreen `EffectComposer` pixelation in WebXR stereo mode, NO affine UV warping, NO aggressive head-bobbing. Keep iron sights, rim highlights, brass glints, and enemy pre-draw tells crisp and readable at 15-25m.
- Performance Budget: Lean draw calls via instancing/merging, zero per-frame object allocations inside the render loop, sensible dynamic shadow resolution.
- Verification: On routine edits, run `npm run typecheck && npm run build` once. Do not skip build checks before committing.
- Deployment: Pushes to `main` build and deploy `dist/` to GitHub Pages. Display `VITE_BUILD_SHA` and build timestamp unobtrusively on the floating saloon menu board.
- Scope Discipline: Complete the requested milestone cleanly. List optional refactors or extra ideas at the end instead of making unrequested edits.
