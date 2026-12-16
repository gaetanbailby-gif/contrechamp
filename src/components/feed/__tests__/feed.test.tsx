import { act, createElement, type ReactElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { buildFeed } from '@/neutrality';
import { makeCandidate, makeContent, makeTopic } from '@/neutrality/__tests__/factory';
import type { RatingValue } from '@/types/content';

import { ActionRail } from '../ActionRail';
import { CandidateDots } from '../CandidateDots';
import { EMPTY_POSITION_MESSAGE, EmptyPositionSlide } from '../EmptyPositionSlide';
import { Feed, type FeedJump } from '../Feed';
import { frenchSpacing, sourceLine } from '../SlideOverlay';

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  router: { push: jest.fn(), navigate: jest.fn() },
}));

jest.mock('@/components/player', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    ClipPlayer: (props: Record<string, unknown>) => React.createElement('ClipPlayerMock', props),
    openInBrowser: jest.fn(),
  };
});

jest.mock('@/state/RatingsProvider', () => ({
  useRatings: () => ({ ratings: [], getRating: () => undefined, rate: jest.fn(), clearAll: jest.fn() }),
}));

const mounted: ReturnType<typeof createRoot>[] = [];

async function render(el: ReactElement) {
  const root = createRoot();
  mounted.push(root);
  await act(async () => {
    root.render(el);
  });
  return root;
}

afterEach(async () => {
  while (mounted.length) {
    const root = mounted.pop()!;
    await act(async () => root.unmount());
  }
});

type Root = Awaited<ReturnType<typeof render>>;
const all = (root: Root, pred: (n: TestInstance) => boolean) => root.container.queryAll(pred);
const json = (root: Root) => JSON.stringify(root.container.toJSON());
/** Éléments pressables (hôte : `onClick`) portant ce libellé d'accessibilité. */
const byLabel = (root: Root, label: string) =>
  all(root, (n) => n.props.accessibilityLabel === label && typeof n.props.onClick === 'function');
const press = async (n: TestInstance) => act(async () => n.props.onClick({ nativeEvent: {} }));

describe('helpers', () => {
  it('frenchSpacing insère une espace insécable avant la ponctuation haute', () => {
    expect(frenchSpacing('Quel âge ?')).toBe('Quel âge ?');
    expect(frenchSpacing('« Oui »')).toBe('« Oui »');
  });

  it('sourceLine : média · date · durée · plateforme', () => {
    const content = makeContent({ candidates: [makeCandidate('a')], topics: [makeTopic('t1', 'theme-a', ['a'])] });
    const clip = content.topics[0].positions[0].clips[0];
    expect(sourceLine({ ...clip, publishedAt: '2026-12-12', durationSec: 84 })).toBe('Source · 12 déc. 2026 · 1:24 · Texte');
  });
});

describe('CandidateDots', () => {
  it('affiche « 2/3 » et un point par candidat ; toucher un point le sélectionne', async () => {
    const onSelect = jest.fn();
    const root = await render(createElement(CandidateDots, { names: ['A', 'B', 'C'], index: 1, onSelect }));
    expect(json(root)).toContain('"2","/","3"');
    const dot = byLabel(root, 'Voir C');
    expect(dot).toHaveLength(1);
    await press(dot[0]);
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});

describe('ActionRail', () => {
  const base = { onDetails: jest.fn(), onOpen: jest.fn(), muted: false };

  it('D’accord / Pas d’accord', async () => {
    const onRate = jest.fn<void, [RatingValue]>();
    const root = await render(createElement(ActionRail, { ...base, rating: undefined, onRate }));
    await press(byLabel(root, 'D’accord')[0]);
    await press(byLabel(root, 'Pas d’accord')[0]);
    expect(onRate.mock.calls).toEqual([['agree'], ['disagree']]);
    expect(byLabel(root, 'Mitigé')).toHaveLength(0);
    // Sans onToggleMute : pas de bouton Son.
    expect(byLabel(root, 'Couper le son')).toHaveLength(0);
  });

  it('état « Mitigé » visible et bouton Son présent si demandé', async () => {
    const root = await render(
      createElement(ActionRail, { ...base, rating: 'neutral', onRate: jest.fn(), onToggleMute: jest.fn() }),
    );
    expect(byLabel(root, 'Mitigé')).toHaveLength(1);
    expect(byLabel(root, 'Couper le son')).toHaveLength(1);
  });
});

describe('EmptyPositionSlide', () => {
  it('formulation neutre + lien vers la méthodologie', async () => {
    const root = await render(
      createElement(EmptyPositionSlide, {
        candidate: makeCandidate('a', 'declared', 'Alice Martin'),
        width: 390,
        height: 700,
        topInset: 0,
        themeLabel: 'Alpha',
        question: 'Question ?',
        names: ['Alice Martin', 'Bruno'],
        slideIndex: 0,
        onSelectCandidate: jest.fn(),
      }),
    );
    const text = json(root);
    expect(text).toContain(EMPTY_POSITION_MESSAGE);
    expect(text).toContain('AM');
    expect(byLabel(root, 'Comment les sources sont choisies')).toHaveLength(1);
  });
});

describe('Feed', () => {
  const content = makeContent({
    candidates: ['a', 'b', 'c'].map((id) => makeCandidate(id)),
    topics: [makeTopic('t1', 'theme-a', ['a', 'b'], '2026-12-03'), makeTopic('t2', 'theme-a', ['a', 'c'], '2026-12-02')],
  });
  const feed = buildFeed(content, { order: 'recent', seed: '2026-12-16' });

  const props = (patch: Partial<Parameters<typeof Feed>[0]> = {}) => ({
    feed,
    topInset: 0,
    autoplay: true,
    autoAdvance: false,
    showOnboarding: false,
    onOnboardingDone: jest.fn(),
    ...patch,
  });

  async function mount(patch: Partial<Parameters<typeof Feed>[0]> = {}) {
    const root = await render(createElement(Feed, props(patch)));
    const [rootView] = all(root, (n) => typeof n.props.onLayout === 'function' && n.type === 'View');
    await act(async () => rootView.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } }));
    return root;
  }

  const activePlayers = (root: Root) => all(root, (n) => n.type === 'ClipPlayerMock' && n.props.active === true);

  it('un seul lecteur actif : le candidat en tête de la première question', async () => {
    const root = await mount();
    const active = activePlayers(root);
    expect(active).toHaveLength(1);
    const lead = feed[0].slides[0].position!.clips[0].id;
    expect((active[0].props.clip as { id: string }).id).toBe(lead);
    expect(active[0].props.paused).toBe(false);
  });

  it('autoplay désactivé : le slide démarre en pause ; onboarding : pause', async () => {
    let root = await mount({ autoplay: false });
    expect(activePlayers(root)[0].props.paused).toBe(true);
    root = await mount({ showOnboarding: true });
    expect(activePlayers(root)[0].props.paused).toBe(true);
    expect(json(root)).toContain('Glissez vers le haut : idée suivante');
  });

  it('saut demandé (question + candidat) : le lecteur actif suit', async () => {
    const target = feed[1];
    const slide = target.slides.findIndex((s) => s.position !== null && s.candidate.id !== target.leadCandidateId);
    const candidateId = target.slides[slide].candidate.id;
    const onPositionChange = jest.fn();
    const root = await mount({ onPositionChange });
    const jump: FeedJump = { topicId: target.topic.id, candidateId, nonce: 1 };
    await act(async () => root.render(createElement(Feed, props({ jump, onPositionChange }))));
    const active = activePlayers(root);
    expect(active).toHaveLength(1);
    expect((active[0].props.clip as { id: string }).id).toBe(target.slides[slide].position!.clips[0].id);
    expect(onPositionChange).toHaveBeenLastCalledWith(target.topic.id, candidateId);
  });
});
