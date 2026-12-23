# Slinger

A one-on-one high noon revolver duel in the browser. It runs in VR on a Meta Quest 3 and on desktop with a mouse and keyboard. Every texture, model and sound is generated in code, so there are no asset files to download.

Built with TypeScript, Vite and Three.js 0.187.

## Play

Live build: https://markovitch08.github.io/slinger/

Put your hand on your holster, wait for the church bell, then draw. Moving off early with the gun is a foul. The outlaw gives himself away just before the bell: he holds a breath, his fingers twitch, then his gun shoulder drops. Sometimes the twitch is a bluff.

| | Quest 3 | Desktop |
| --- | --- | --- |
| Start or rematch | B / Y, or the chalkboard | Enter, or the chalkboard |
| Hand on holster | Lower your gun hand to your hip | Hold right mouse or H |
| Draw | Squeeze grip at the hip and lift | Let go of right mouse or H |
| Cock the hammer | Gun-hand thumbstick down | C or scroll wheel |
| Fire | Trigger | Left click |
| Reload, one step per press (hold to repeat) | A / X | R |
| Move | Off-hand thumbstick | W A S D |
| Dodge | Lean for real | Q / E |
| Use the chalkboard | Point and pull the trigger | Aim and left click |

After a round, putting your hand back on the holster starts the next one. Letting go of the grip returns the gun to the holster.

The chalkboard to your left sets the visual style, hammer mode (Manual or Cock & Fire) and gun hand. It also shows the commit and time of the build you are running, so you can check from the headset that a deploy has gone live.

## Develop

```bash
npm install
npm run dev
```

`npm run typecheck`, `npm test` and `npm run build` check the code. WebXR needs HTTPS or localhost. To try a local build on a headset, forward the port with `adb reverse tcp:5173 tcp:5173` and open `http://localhost:5173/slinger/` in Quest Browser.

Tuning values, including the shader and resolution presets, live in `src/game/config.ts`.

- `src/engine/`: renderer, retro shader, input, XR session, audio, particles
- `src/game/`: config, revolver, ballistics, duel rules, outlaw, modes registry
- `src/world/`: street, sky, props, lighting, chalkboard

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`, which typechecks, builds and publishes `dist/` to GitHub Pages.

One-time setup: in the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**. Pages needs a public repository, or a paid plan such as GitHub Pro for a private one.

If you rename the repository, change `base` in `vite.config.ts` to match.
