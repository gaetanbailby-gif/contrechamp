import { act, createElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import type { Clip } from '@/types/content';

import { ClipPlayer } from '../ClipPlayer.web';
import type { ClipPlayerProps } from '../types';

// Sous le preset natif de Jest, forcer les variantes .web des modules du lecteur.
jest.mock('../EmbedFrame', () => jest.requireActual('../EmbedFrame.web'));

jest.mock('expo-video', () => ({
  useVideoPlayer: () => ({}),
  VideoView: () => null,
}));

function clip(patch: Partial<Clip>): Clip {
  return {
    id: 'c1',
    platform: 'youtube',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    videoId: 'dQw4w9WgXcQ',
    start: 30,
    end: 90,
    sourceTitle: 'Titre',
    sourceName: 'Média',
    sourceType: 'interview',
    publishedAt: '2026-12-01',
    summary: 'Résumé neutre.',
    verified: true,
    ...patch,
  };
}

function props(c: Clip, patch: Partial<ClipPlayerProps> = {}): ClipPlayerProps {
  return {
    clip: c,
    active: true,
    paused: false,
    muted: true,
    width: 390,
    height: 844,
    onTogglePause: jest.fn(),
    onToggleMute: jest.fn(),
    ...patch,
  };
}

const listeners: ((e: { source: unknown; data: unknown }) => void)[] = [];
beforeAll(() => {
  const w = globalThis as unknown as Record<string, unknown>;
  w.location = { origin: 'https://contrechamp.test' };
  w.addEventListener = (_: string, fn: (e: { source: unknown; data: unknown }) => void) => listeners.push(fn);
  w.removeEventListener = () => {};
});

describe('ClipPlayer (web)', () => {
  it('inactif : aucune iframe', async () => {
    const root = createRoot();
    await act(async () => root.render(createElement(ClipPlayer, props(clip({}), { active: false }))));
    expect(root.container.queryAll((n: TestInstance) => n.type === 'iframe')).toHaveLength(0);
    await act(async () => root.unmount());
  });

  it('YouTube : iframe youtube-nocookie muette, origin, pointer-events none, pastille son', async () => {
    const root = createRoot();
    await act(async () => root.render(createElement(ClipPlayer, props(clip({})))));
    const [frame] = root.container.queryAll((n: TestInstance) => n.type === 'iframe');
    expect(frame).toBeDefined();
    const src: string = frame.props.src;
    expect(src).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?');
    expect(src).toContain('start=30');
    expect(src).toContain('end=90');
    expect(src).toContain('mute=1');
    expect(src).toContain('enablejsapi=1');
    expect(src).toContain(`origin=${encodeURIComponent('https://contrechamp.test')}`);
    expect(frame.props.allow).toContain('autoplay');
    expect(frame.props.style.pointerEvents).toBe('none');
    expect(
      root.container.queryAll((n: TestInstance) => n.props.accessibilityLabel === 'Activer le son').length,
    ).toBeGreaterThan(0);
    await act(async () => root.unmount());
  });

  it('TikTok : iframe du lecteur v1', async () => {
    const root = createRoot();
    await act(async () =>
      root.render(
        createElement(
          ClipPlayer,
          props(clip({ platform: 'tiktok', videoId: '7301234567890123456', url: 'https://www.tiktok.com/@a/video/7301234567890123456' })),
        ),
      ),
    );
    const [frame] = root.container.queryAll((n: TestInstance) => n.type === 'iframe');
    expect(frame.props.src).toContain('https://www.tiktok.com/player/v1/7301234567890123456?autoplay=1');
    expect(frame.props.style.pointerEvents).toBe('none');
    await act(async () => root.unmount());
  });
});
