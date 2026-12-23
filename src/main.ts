import { DesktopHud } from './game/desktopHud.ts';
import { Game } from './game/game.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const start = document.getElementById('start')!;
const vrButton = document.getElementById('enter-vr') as HTMLButtonElement;

try {
  const game = new Game(canvas, vrButton, new DesktopHud(document));
  start.addEventListener('click', () => {
    game.unlockAudio();
    game.input.mouse.capture();
  });
  game.input.mouse.onEngagedChange = (engaged) => start.classList.toggle('hidden', engaged);
  await game.start();
  if (import.meta.env.DEV) Object.assign(window, { game });
} catch (error) {
  console.error(error);
  start.querySelector('p')!.textContent =
    'This game needs WebGL 2, and it failed to start. Turn on hardware acceleration or try another browser.';
}
