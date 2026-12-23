# Slinger

A one-on-one high noon revolver duel in the browser. It runs in VR on a Meta Quest 3 and on desktop with a mouse and keyboard. Every texture, model and sound is generated in code, so there are no asset files to download.

Built with TypeScript, Vite and Three.js 0.187.

## Play

Live build: https://markovitch08.github.io/slinger/

Put your hand on your holster, wait for the church bell, then draw. Moving off early with the gun is a foul. Five outlaws wait in turn, and each gives himself away differently before the bell. A real tell holds until it rings; a feint lets go again.

| Outlaw | Real tells | Feints | Shoots |
| --- | --- | --- | --- |
| Dusty Pete, the Greenhorn | Breath, twitch, shoulder drop | None | One slow shot at a time, at the body |
| Slim Cutter, the Card Sharp | Twitch, shoulder drop | Twitch | Pairs, at your gun hand and chest |
| Deacon Crowe, the Preacher | Bowed head, breath | Breath | One careful shot at the heart |
| Mad Abel, the Fanner | Rocking, shoulder drop | Shoulder, rocking | Fans threes from the hip, low |
| Colter Kane, the Regulator | A late shoulder drop | Twitch, breath, bow | Pairs at heart and head, then ducks behind a barrel |

Beat all five and they come back quicker. Losing gives you a rematch with the same man.

A shot to the head or heart ends it. Shooting the gun out of his hand makes him surrender. Belly, arm and leg wounds stagger him, spoil his aim and bleed him out, and the same goes for you. Duck behind the barrels or lean around a porch post for cover. Holding the gun up for more than about three seconds makes your arm shake; lower it or get behind cover to steady it.

| | Quest 3 | Desktop |
| --- | --- | --- |
| Start or rematch | B / Y, or the chalkboard | Enter, or the chalkboard |
| Hand on holster | Lower your gun hand to your hip | Hold right mouse or H |
| Draw | Squeeze grip at the hip and lift | Let go of right mouse or H |
| Cock the hammer | Gun-hand thumbstick down | C or scroll wheel |
| Fire | Trigger | Left click |
| Fan the hammer | Hold the trigger and swipe your off hand back over the hammer | Hold or tap F |
| Open or snap shut the loading gate | A / X | R |
| Turn the cylinder (gate open) | Gun-hand thumbstick down | C or scroll wheel |
| Eject the case at the gate | Grab the rod under the barrel with your off hand and pull it back | X |
| Load a cartridge | Close your off hand in the belt pouch (three rounds), then touch one to the gate | V |
| Quick Reload, if switched on | A / X | R |
| Move | Off-hand thumbstick | W A S D |
| Lean | Lean for real | Q / E |
| Duck | Crouch for real | Hold Space |
| Steady your arm | Point the gun down, or take cover | Hold right mouse or H, or take cover |
| Use the chalkboard | Point and pull the trigger | Aim and left click |

After a round, putting your hand back on the holster starts the next one. Letting go of the grip returns the gun to the holster.

The chalkboard to your left sets the visual style, hammer mode (Manual or Cock & Fire), gun hand, reload (By Hand or Quick) and which rival you face. It also shows the commit and time of the build you are running, so you can check from the headset that a deploy has gone live.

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
