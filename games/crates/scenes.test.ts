import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeEmitter, installMemoryStorage, installWindow } from '../../shared/test-utils';

const panel = vi.hoisted(() => ({ onPlay: null as ((text: string) => string | null) | null }));
vi.mock('phaser', async () => (await import('../../shared/test-utils')).phaserMock());
vi.mock('../../shared/controls', () => ({ ArcadeControls: class {} }));
vi.mock('../../shared/menu', () => ({ OptionMenu: class {} }));
vi.mock('../../shared/pause', () => ({ PauseController: class {} }));
vi.mock('../../shared/sfx', () => ({ tone: () => undefined, playNotes: () => undefined, SUCCESS_NOTES: [] }));
vi.mock('../../shared/stamps', () => ({ bakeTexture: (_s: unknown, key: string) => key, StampLayer: class {} }));
vi.mock('../../shared/toast', () => ({ showToast: () => undefined }));
vi.mock('../../shared/touch', () => ({ isTouchDevice: () => false, onSwipe: () => undefined, VirtualButton: class {} }));
vi.mock('./custom-panel', () => ({
  openCustomPanel: (opts: { onPlay: (text: string) => string | null }) => {
    panel.onPlay = opts.onPlay;
    return { close: () => undefined };
  },
}));
vi.mock('../../shared/ui', () => ({
  NEON: {}, HUD_COLOR: '', HUD_LABEL_STYLE: {}, HUD_STYLE: {}, MUTED_COLOR: '', PIXEL_FONT: '',
  hex: () => '', reducedMotion: () => false, burstEmitter: () => undefined, drawGrid: () => undefined,
  showBanner: () => undefined, neonText: () => undefined, blinkingPrompt: () => undefined, onStart: () => undefined,
  fadeInScene: () => undefined, fadeOutScene: () => undefined,
  fadeToScene: (
    scene: { cameras: { main: { once: (e: string, fn: () => void) => void } }; scene: { start: (k: string, d?: unknown) => void } },
    key: string,
    data?: unknown,
    beforeStart?: () => void,
  ) => scene.cameras.main.once('camerafadeoutcomplete', () => {
    beforeStart?.();
    scene.scene.start(key, data);
  }),
}));

afterEach(() => {
  panel.onPlay = null;
  vi.unstubAllGlobals();
});

async function setup() {
  installMemoryStorage();
  installWindow();
  vi.resetModules();
  const frame = await import('../../shared/frame');
  const { GameScene } = await import('./scenes/GameScene');
  const { SelectScene } = await import('./scenes/SelectScene');
  const cameras = new FakeEmitter();
  const calls = { start: vi.fn(), restart: vi.fn() };
  const base = { cameras: { main: cameras }, scene: calls };
  const tiles = { begin: () => undefined, stamp: () => undefined, end: () => undefined };
  frame.markRunStart();
  frame.setGameSpeed(0.7);
  frame.notePlayedFrame(16);
  return { frame, GameScene, SelectScene, cameras, calls, base, tiles };
}

describe('Crates speed assist', () => {
  it('clears the assist mark after fade-out in next()', async () => {
    const { frame, GameScene, cameras, calls, base } = await setup();
    const game = Object.assign(new GameScene() as object, base);
    (game as unknown as { next(): void }).next();
    frame.notePlayedFrame(16);
    expect(frame.runAssisted()).toBe(true);
    frame.setGameSpeed(1);
    cameras.emit('camerafadeoutcomplete');
    expect(frame.runAssisted()).toBe(false);
    expect(calls.restart).toHaveBeenCalledWith({ level: 1 });
  });

  it('clears the assist mark after fade-out in play(i)', async () => {
    const { frame, SelectScene, cameras, calls, base, tiles } = await setup();
    const select = Object.assign(new SelectScene() as object, base, { tiles });
    (select as unknown as { play(i: number): void }).play(0);
    frame.notePlayedFrame(16);
    expect(frame.runAssisted()).toBe(true);
    frame.setGameSpeed(1);
    cameras.emit('camerafadeoutcomplete');
    expect(frame.runAssisted()).toBe(false);
    expect(calls.start).toHaveBeenCalledWith('Game', { level: 0 });
  });

  it('clears the assist mark after fade-out when playing a custom level', async () => {
    const { frame, SelectScene, cameras, calls, base, tiles } = await setup();
    const select = Object.assign(new SelectScene() as object, base, { tiles });
    (select as unknown as { openPanel(): void }).openPanel();
    expect(panel.onPlay?.('#####\n#@$.#\n#####')).toBeNull();
    frame.notePlayedFrame(16);
    expect(frame.runAssisted()).toBe(true);
    frame.setGameSpeed(1);
    cameras.emit('camerafadeoutcomplete');
    expect(frame.runAssisted()).toBe(false);
    expect(calls.start).toHaveBeenCalledWith('Game', { custom: ['#####', '#@$.#', '#####'], more: false });
  });
});
