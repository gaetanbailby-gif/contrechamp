import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';

import { useContent } from '../../data/ContentProvider';
import { getDemoContent } from '../../data/content-loader';
import { AppProviders } from '../AppProviders';
import { useRatings } from '../RatingsProvider';
import { __resetSessionForTests, getSessionMuted } from '../session';
import { DEFAULT_SETTINGS, readSettings, sanitizeSettings, useSettings } from '../SettingsProvider';
import { useUserClips } from '../UserClipsProvider';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Captured = {
  settings: ReturnType<typeof useSettings>;
  content: ReturnType<typeof useContent>;
  ratings: ReturnType<typeof useRatings>;
  userClips: ReturnType<typeof useUserClips>;
};

let captured: Captured | null = null;

function Probe() {
  const value = { settings: useSettings(), content: useContent(), ratings: useRatings(), userClips: useUserClips() };
  // Copié après chaque rendu validé (le rendu lui-même reste pur).
  useEffect(() => {
    captured = value;
  });
  return null;
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount() {
  const root = createRoot();
  await act(async () => {
    root.render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    );
  });
  await flush();
  return root;
}

async function stored(key: string) {
  const raw = await AsyncStorage.getItem(`contrechamp:v1:${key}`);
  return raw === null ? null : JSON.parse(raw);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  captured = null;
  __resetSessionForTests(false);
});

describe('settings helpers', () => {
  it('sanitizes stored settings', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ topicOrder: 'popular', themeFilter: ['a', 1, 'a'], autoplay: 'yes', contentUrl: '  ' })).toEqual({
      ...DEFAULT_SETTINGS,
      themeFilter: ['a'],
    });
  });

  it('forces startMuted on web only', () => {
    expect(readSettings(DEFAULT_SETTINGS, 'web').startMuted).toBe(true);
    expect(readSettings(DEFAULT_SETTINGS, 'ios').startMuted).toBe(false);
  });
});

describe('AppProviders', () => {
  it('loads defaults and the demo content, then persists updates', async () => {
    const root = await mount();
    expect(captured!.settings.ready).toBe(true);
    expect(captured!.settings.settings).toEqual(DEFAULT_SETTINGS);
    expect(captured!.content.status).toBe('ready');
    expect(captured!.content.source).toBe('demo');
    expect(captured!.content.baseContent).toBe(getDemoContent());
    expect(getSessionMuted()).toBe(false);

    await act(async () => captured!.settings.update({ topicOrder: 'shuffle', onboardingDone: true }));
    await flush();
    expect(captured!.settings.settings.topicOrder).toBe('shuffle');
    expect(await stored('settings')).toMatchObject({ topicOrder: 'shuffle', onboardingDone: true });

    await act(async () => captured!.settings.reset());
    await flush();
    expect(captured!.settings.settings).toEqual(DEFAULT_SETTINGS);
    await act(async () => root.unmount());
  });

  it('restores stored settings and initialises the session mute', async () => {
    await AsyncStorage.setItem('contrechamp:v1:settings', JSON.stringify({ startMuted: true, dataMode: 'demo' }));
    const root = await mount();
    expect(captured!.settings.settings.startMuted).toBe(true);
    expect(captured!.settings.settings.dataMode).toBe('demo');
    expect(getSessionMuted()).toBe(true);
    await act(async () => root.unmount());
  });

  it('stores, replaces and clears ratings; feed and blind ratings are independent', async () => {
    const root = await mount();
    await act(async () => captured!.ratings.rate('t1', 'a', 'agree'));
    await act(async () => captured!.ratings.rate('t1', 'a', 'disagree', true));
    await flush();
    // L'avis à l'aveugle ne remplace pas l'avis du fil (et inversement).
    expect(captured!.ratings.ratings).toHaveLength(2);
    expect(captured!.ratings.getRating('t1', 'a')).toMatchObject({ value: 'agree', blind: false });
    expect(captured!.ratings.getRating('t1', 'a', true)).toMatchObject({ value: 'disagree', blind: true });
    expect(await stored('ratings')).toHaveLength(2);

    await act(async () => captured!.ratings.rate('t1', 'a', 'neutral'));
    expect(captured!.ratings.getRating('t1', 'a')).toMatchObject({ value: 'neutral', blind: false });
    expect(captured!.ratings.ratings).toHaveLength(2);

    await act(async () => captured!.ratings.rate('t1', 'a', null));
    expect(captured!.ratings.getRating('t1', 'a')).toBeUndefined();
    expect(captured!.ratings.getRating('t1', 'a', true)).toMatchObject({ value: 'disagree' });
    await act(async () => captured!.ratings.rate('t1', 'a', null, true));
    expect(captured!.ratings.getRating('t1', 'a', true)).toBeUndefined();
    await act(async () => captured!.ratings.rate('t2', 'b', 'neutral'));
    await act(async () => captured!.ratings.clearAll());
    await flush();
    expect(await stored('ratings')).toEqual([]);
    await act(async () => root.unmount());
  });

  it('adds user clips, merges them into the content and removes them', async () => {
    const root = await mount();
    const demo = getDemoContent();
    const topic = demo.topics[0];
    const candidateId = topic.positions[0].candidateId;

    let created: ReturnType<Captured['userClips']['add']> | undefined;
    await act(async () => {
      created = captured!.userClips.add({
        candidateId,
        topicId: topic.id,
        clip: {
          id: 'tmp',
          platform: 'youtube',
          videoId: 'dQw4w9WgXcQ',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          sourceTitle: 'Titre',
          sourceName: 'Chaîne',
          sourceType: 'interview',
          publishedAt: '2026-12-15',
          summary: 'Résumé personnel.',
          verified: false,
        },
      });
    });
    await flush();
    expect(created!.id).toMatch(/^user-/);
    expect(created!.clip.id).toBe(created!.id);
    const merged = captured!.content.content.topics.find((t) => t.id === topic.id)!;
    expect(merged.positions.find((p) => p.candidateId === candidateId)!.clips[0].id).toBe(created!.id);
    expect(captured!.content.baseContent).toBe(demo);
    expect(await stored('userClips')).toHaveLength(1);

    await act(async () => captured!.userClips.remove(created!.id));
    await flush();
    expect(captured!.userClips.userClips).toEqual([]);
    expect(captured!.content.content).toBe(demo);
    await act(async () => root.unmount());
  });

  it('throws a clear error outside the providers', () => {
    function Bare() {
      useContent();
      return null;
    }
    const root = createRoot();
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      act(() => {
        root.render(<Bare />);
      }),
    ).toThrow(/ContentProvider/);
    spy.mockRestore();
  });
});
