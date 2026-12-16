import { act, createElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import type { Clip } from '@/types/content';

import { ClipPlayer } from '../ClipPlayer';
import type { ClipPlayerProps } from '../types';

jest.mock('react-native-youtube-iframe', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const Mock = React.forwardRef((props: Record<string, unknown>, ref) => {
    React.useImperativeHandle(ref, () => ({
      getCurrentTime: () => Promise.resolve(0),
      getDuration: () => Promise.resolve(100),
      seekTo: jest.fn(),
    }));
    return React.createElement('YoutubeIframeMock', props);
  });
  Mock.displayName = 'YoutubeIframeMock';
  return { __esModule: true, default: Mock };
});

jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const WebView = React.forwardRef((props: Record<string, unknown>, ref) => {
    React.useImperativeHandle(ref, () => ({ injectJavaScript: jest.fn() }));
    return React.createElement('WebViewMock', props);
  });
  WebView.displayName = 'WebViewMock';
  return { __esModule: true, WebView, default: WebView };
});

jest.mock('expo-video', () => ({
  useVideoPlayer: () => ({
    play: jest.fn(),
    pause: jest.fn(),
    currentTime: 0,
    duration: 0,
    muted: false,
    status: 'idle',
    addListener: () => ({ remove: () => {} }),
    removeListener: () => {},
  }),
  VideoView: (props: Record<string, unknown>) =>
    jest.requireActual<typeof import('react')>('react').createElement('VideoViewMock', props),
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

function baseProps(c: Clip, patch: Partial<ClipPlayerProps> = {}): ClipPlayerProps {
  return {
    clip: c,
    active: true,
    paused: false,
    muted: false,
    width: 390,
    height: 844,
    onTogglePause: jest.fn(),
    onToggleMute: jest.fn(),
    ...patch,
  };
}

async function render(props: ClipPlayerProps) {
  const root = createRoot();
  await act(async () => {
    root.render(createElement(ClipPlayer, props));
  });
  return root;
}

const byType = (root: ReturnType<typeof createRoot>, type: string) =>
  root.container.queryAll((n: TestInstance) => n.type === type);

const texts = (root: ReturnType<typeof createRoot>) =>
  JSON.stringify(root.container.toJSON());

afterEach(() => {
  jest.useRealTimers();
});

describe('ClipPlayer (natif)', () => {
  it('inactif : poster seul, aucun lecteur monté', async () => {
    for (const platform of ['youtube', 'tiktok', 'instagram', 'facebook', 'video'] as const) {
      const root = await render(
        baseProps(clip({ platform, url: 'https://www.tiktok.com/@a/video/7301234567890123456' }), {
          active: false,
        }),
      );
      expect(byType(root, 'YoutubeIframeMock')).toHaveLength(0);
      expect(byType(root, 'WebViewMock')).toHaveLength(0);
      expect(byType(root, 'VideoViewMock')).toHaveLength(0);
      await act(async () => root.unmount());
    }
  });

  it('YouTube actif : paramètres start/end, lecture, son, gestes désactivés', async () => {
    const root = await render(baseProps(clip({}), { muted: true }));
    const [yt] = byType(root, 'YoutubeIframeMock');
    expect(yt).toBeDefined();
    expect(yt.props.videoId).toBe('dQw4w9WgXcQ');
    expect(yt.props.play).toBe(true);
    expect(yt.props.mute).toBe(true);
    expect(yt.props.initialPlayerParams).toMatchObject({
      start: 30,
      end: 90,
      controls: false,
      rel: false,
      preventFullScreen: true,
      playerLang: 'fr',
    });
    expect(yt.props.webViewProps).toMatchObject({
      allowsInlineMediaPlayback: true,
      mediaPlaybackRequiresUserAction: false,
      scrollEnabled: false,
      bounces: false,
    });
    expect(yt.props.baseUrlOverride).toBeUndefined();
    expect(yt.props.useLocalHTML).toBeUndefined();
    // 16:9 en pleine largeur : 390 × 219
    expect(yt.props.width).toBe(390);
    expect(yt.props.height).toBe(219);
    await act(async () => root.unmount());
  });

  it('YouTube : en pause → play=false ; état ended → onEnded une seule fois', async () => {
    const onEnded = jest.fn();
    const root = await render(baseProps(clip({}), { paused: true, onEnded }));
    const [yt] = byType(root, 'YoutubeIframeMock');
    expect(yt.props.play).toBe(false);
    await act(async () => {
      yt.props.onChangeState('ended');
    });
    await act(async () => {
      byType(root, 'YoutubeIframeMock')[0].props.onChangeState('ended');
    });
    expect(onEnded).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it('YouTube : erreur → carte de repli', async () => {
    const onError = jest.fn();
    const root = await render(baseProps(clip({}), { onError }));
    await act(async () => {
      byType(root, 'YoutubeIframeMock')[0].props.onError('embed_not_allowed');
    });
    expect(byType(root, 'YoutubeIframeMock')).toHaveLength(0);
    expect(texts(root)).toContain('Lecture intégrée impossible');
    expect(texts(root)).toContain('Ouvrir sur YouTube');
    expect(onError).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it('YouTube Short (9:16) : lecteur 16:9 à la hauteur du slide', async () => {
    const root = await render(baseProps(clip({ aspect: '9:16' })));
    const [yt] = byType(root, 'YoutubeIframeMock');
    expect(yt.props.height).toBe(844);
    expect(yt.props.width).toBe(Math.round(844 * (16 / 9)));
    await act(async () => root.unmount());
  });

  it('TikTok actif : WebView avec page d’enveloppe et lecteur v1', async () => {
    const root = await render(
      baseProps(clip({ platform: 'tiktok', videoId: '7301234567890123456', url: 'https://www.tiktok.com/@a/video/7301234567890123456' })),
    );
    const [wv] = byType(root, 'WebViewMock');
    expect(wv).toBeDefined();
    expect(wv.props.source.html).toContain('https://www.tiktok.com/player/v1/7301234567890123456?autoplay=1');
    expect(wv.props.source.html).toContain('x-tiktok-player');
    expect(wv.props.source.baseUrl).toMatch(/^https:\/\//);
    expect(wv.props.scrollEnabled).toBe(false);
    expect(wv.props.bounces).toBe(false);
    expect(wv.props.mediaPlaybackRequiresUserAction).toBe(false);
    await act(async () => root.unmount());
  });

  it('Instagram : « Lire ici » ouvre le cadre interactif, ✕ le ferme', async () => {
    const onInteractiveChange = jest.fn();
    const root = await render(
      baseProps(clip({ platform: 'instagram', videoId: 'C1a2B3c4D5e', url: 'https://www.instagram.com/reel/C1a2B3c4D5e/' }), {
        onInteractiveChange,
      }),
    );
    expect(byType(root, 'WebViewMock')).toHaveLength(0);
    expect(texts(root)).toContain('Ouvrir dans Instagram');
    const lire = root.container.queryAll(
      (n: TestInstance) => n.props.accessibilityLabel === 'Lire ici' && typeof n.props.onClick === 'function',
    );
    const pressable =
      lire[0] ??
      root.container.queryAll((n: TestInstance) => n.props.accessibilityLabel === 'Lire ici')[0];
    expect(pressable).toBeDefined();
    await act(async () => {
      (pressable.props.onClick ?? pressable.props.onPress)?.();
    });
    const [wv] = byType(root, 'WebViewMock');
    expect(wv).toBeDefined();
    expect(wv.props.source.uri).toBe('https://www.instagram.com/reel/C1a2B3c4D5e/embed/');
    // Cadre ≤ 75 % de la hauteur
    expect(onInteractiveChange).toHaveBeenLastCalledWith(true);
    const close = root.container.queryAll((n: TestInstance) => n.props.accessibilityLabel === 'Fermer la vidéo')[0];
    await act(async () => {
      (close.props.onClick ?? close.props.onPress)?.();
    });
    expect(byType(root, 'WebViewMock')).toHaveLength(0);
    expect(onInteractiveChange).toHaveBeenLastCalledWith(false);
    await act(async () => root.unmount());
  });

  it('Texte : citation, source et minuteur qui appelle onEnded une fois', async () => {
    jest.useFakeTimers();
    const onEnded = jest.fn();
    const root = await render(
      baseProps(
        clip({ platform: 'text', text: 'Nous proposons une mesure fictive.', durationSec: 2, url: 'https://ex.org' }),
        { onEnded },
      ),
    );
    expect(texts(root)).toContain('Nous proposons une mesure fictive.');
    // La source n'est plus répétée sur la carte (l'overlay du slide l'affiche déjà).
    expect(texts(root)).not.toContain('Média');
    await act(async () => {
      jest.advanceTimersByTime(2500);
    });
    expect(onEnded).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(onEnded).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it('Texte en pause : le minuteur n’avance pas', async () => {
    jest.useFakeTimers();
    const onEnded = jest.fn();
    const root = await render(
      baseProps(clip({ platform: 'text', text: 'Citation.', durationSec: 1, url: 'https://ex.org' }), {
        paused: true,
        onEnded,
      }),
    );
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(onEnded).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
