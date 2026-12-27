import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../shared/test-utils';
import type { Renderable } from './render/scene';
import type { GameWorld } from './sim/world';

type Listener = (e: Record<string, unknown>) => void;

/** An event target that runs its capture listeners first, as a browser does for an event passing through the window. */
class Target {
  private readonly listeners: { type: string; fn: Listener; capture: boolean }[] = [];
  addEventListener(type: string, fn: Listener, capture = false): void {
    this.listeners.push({ type, fn, capture });
  }
  send(type: string, e: Record<string, unknown> = {}): void {
    for (const capture of [true, false]) for (const l of this.listeners) if (l.type === type && l.capture === capture) l.fn(e);
  }
}

const KEY = { enter: 13, shift: 16, space: 32, w: 87 };

let win: Target & { innerWidth: number; innerHeight: number };
let canvas: Target;
let brake: Target;
let pad: { connected: boolean; buttons: { pressed: boolean }[]; axes: number[] } | null;

/** The controls on a stubbed page, with a rig at rest at the origin. */
async function attach(settings: object = {}) {
  installMemoryStorage({ 'gh-arcade:settings': JSON.stringify(settings) });
  vi.resetModules();
  const [{ attachPlayerInput }, { createRun }, { input, resetInput }] = await Promise.all([import('./player-input'), import('./sim/world'), import('./sim/input')]);
  resetInput();
  const camera = new THREE.PerspectiveCamera(52, 1, 0.5, 400);
  camera.position.set(0, 42, 0.001);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const view = { camera, playPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) } as unknown as Renderable;
  const ctx: GameWorld = createRun(1);
  const controls = attachPlayerInput(canvas as unknown as HTMLCanvasElement, brake as unknown as HTMLButtonElement, view);
  /** What the simulation is told this step. */
  const read = () => {
    controls.read(ctx);
    return { ...input };
  };
  return { controls, read, ctx };
}

const key = (type: 'keydown' | 'keyup', ...codes: number[]) => {
  for (const keyCode of codes) win.send(type, { keyCode });
};
const press = (button: number, pressed: boolean) => void (pad!.buttons[button].pressed = pressed);

beforeEach(() => {
  win = Object.assign(new Target(), { innerWidth: 1000, innerHeight: 1000, matchMedia: () => ({ matches: false }) });
  canvas = new Target();
  brake = new Target();
  pad = null;
  vi.stubGlobal('window', win);
  vi.stubGlobal('navigator', { getGamepads: () => [pad], vibrate: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

const newPad = () => ({ connected: true, buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] });

describe('the press that chooses in a panel', () => {
  it.each([KEY.space, KEY.enter])('does not brake until key %i is let go and pressed again', async (code) => {
    const { controls, read } = await attach();
    // The panel acts on the same keydown, after the capture listeners have seen it.
    win.addEventListener('keydown', () => controls.release());
    key('keydown', code);
    expect(read().braking).toBe(false);
    key('keyup', code);
    expect(read().braking).toBe(false);
    const plain = await attach();
    key('keydown', code);
    expect(plain.read().braking).toBe(true);
  });

  it('brakes with the same key on the next press', async () => {
    const { controls, read } = await attach();
    key('keydown', KEY.space);
    controls.release();
    expect(read().braking).toBe(false);
    key('keyup', KEY.space);
    key('keydown', KEY.space);
    expect(read().braking).toBe(true);
  });

  it('does the same for the gamepad button', async () => {
    const { controls, read } = await attach();
    pad = newPad();
    press(0, true);
    controls.release();
    expect(read().braking).toBe(false);
    expect(read().braking).toBe(false);
    press(0, false);
    read();
    press(0, true);
    expect(read().braking).toBe(true);
  });

  it('leaves the brake working when the choice was made with the mouse', async () => {
    const { controls, read } = await attach();
    controls.release();
    key('keydown', KEY.space);
    expect(read().braking).toBe(true);
  });
});

describe('keys held through an upgrade draft', () => {
  it('go on thrusting and firing after the pick', async () => {
    const { controls, read } = await attach();
    key('keydown', KEY.w, KEY.shift);
    expect(read()).toMatchObject({ thrustZ: -1, firing: true });
    controls.release();
    expect(read()).toMatchObject({ thrustZ: -1, firing: true });
    key('keyup', KEY.w, KEY.shift);
    expect(read()).toMatchObject({ thrustZ: 0, firing: false });
  });

  it('are let go when the window loses the focus, since their release is never seen', async () => {
    const { read } = await attach();
    key('keydown', KEY.w, KEY.shift);
    win.send('blur');
    expect(read()).toMatchObject({ thrustZ: 0, firing: false });
  });
});

describe('pickedUpgrade', () => {
  it('goes by the key, so Shift and keyboards with shifted digits do not matter', async () => {
    const { pickedUpgrade } = await import('./player-input');
    expect([49, 50, 51].map(pickedUpgrade)).toEqual([0, 1, 2]);
    expect([97, 98, 99].map(pickedUpgrade)).toEqual([0, 1, 2]);
    expect([48, 52, 96, 100, 13].map(pickedUpgrade)).toEqual([-1, -1, -1, -1, -1]);
  });
});
