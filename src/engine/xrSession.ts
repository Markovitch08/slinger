import type * as THREE from 'three';
import { XR } from '../game/config.ts';
import type { VisualStyle } from '../game/config.ts';

/**
 * The Enter VR button. three.js ships one, but it can't set the framebuffer scale,
 * which WebXR fixes for the life of a session and so must be chosen before requestSession.
 */
export class XrSessionButton {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly button: HTMLButtonElement;
  private readonly currentStyle: () => VisualStyle;
  private session: XRSession | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    button: HTMLButtonElement,
    currentStyle: () => VisualStyle,
  ) {
    this.renderer = renderer;
    this.button = button;
    this.currentStyle = currentStyle;
    renderer.xr.setReferenceSpaceType('local-floor');
    button.addEventListener('click', () => void this.enter());
    void this.detect();
  }

  private async detect(): Promise<void> {
    let supported = false;
    try {
      supported = (await navigator.xr?.isSessionSupported('immersive-vr')) ?? false;
    } catch {
      // Blocked by permissions policy: same outcome as unsupported.
    }
    this.button.disabled = !supported;
    this.button.textContent = supported ? 'Enter VR' : 'No VR headset found';
  }

  private async enter(): Promise<void> {
    if (this.session || !navigator.xr) return;
    this.button.disabled = true;
    try {
      this.renderer.xr.setFramebufferScaleFactor(this.currentStyle().xrScale);
      this.renderer.xr.setFoveation(XR.foveation);
      const session = await navigator.xr.requestSession('immersive-vr', {
        requiredFeatures: ['local-floor'],
      });
      this.session = session;
      session.addEventListener('end', () => {
        this.session = null;
        this.button.disabled = false;
      });
      await this.renderer.xr.setSession(session);
      this.renderer.xr.setFoveation(XR.foveation);
      if (session.supportedFrameRates?.includes(XR.targetFrameRate)) {
        await session.updateTargetFrameRate(XR.targetFrameRate);
      }
    } catch (error) {
      console.error('Could not start VR', error);
      this.button.textContent = 'VR failed to start. Try again';
      if (this.session) await this.session.end().catch(() => {});
    } finally {
      if (!this.session) this.button.disabled = false;
    }
  }
}
