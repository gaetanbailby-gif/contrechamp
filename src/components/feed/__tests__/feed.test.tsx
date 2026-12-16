import { act, createElement, type ReactElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { buildFeed } from '@/neutrality';
import { makeCandidate, makeContent, makeTopic } from '@/neutrality/__tests__/factory';
import type { RatingValue } from '@/types/content';

import { ActionRail } from '../ActionRail';
import { CandidateDots } from '../CandidateDots';
import { ABSENT_SUMMARY_TITLE, AbsentSummarySlide, EMPTY_POSITION_MESSAGE } from '../AbsentSummarySlide';
import { EndCard } from '../EndCard';
import { Feed, type FeedJump } from '../Feed';
import { SUMMARY_KEY } from '../pages';
import { CandidateLine, frenchSpacing, sourceLine } from '../SlideOverlay';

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

describe('CandidateLine', () => {
  it('signale un candidat retiré par un badge neutre, et lui seul', async () => {
    const withdrawn = await render(createElement(CandidateLine, { candidate: makeCandidate('a', 'withdrawn') }));
    expect(json(withdrawn)).toContain('Retiré(e)');
    const declared = await render(createElement(CandidateLine, { candidate: makeCandidate('b', 'declared') }));
    expect(json(declared)).not.toContain('Retiré(e)');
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

describe('AbsentSummarySlide', () => {
  const candidates = [
    makeCandidate('a', 'declared', 'Alice Martin'),
    makeCandidate('b', 'declared', 'Bruno Durand'),
    makeCandidate('c', 'declared', 'Élise Petit'),
  ];
  const base = {
    candidates,
    width: 390,
    height: 700,
    topInset: 0,
    themeLabel: 'Alpha',
    question: 'Question ?',
    names: ['Zoé', 'Sans intervention trouvée'],
    slideIndex: 1,
    onSelectCandidate: jest.fn(),
    active: true,
    paused: false,
    autoAdvance: false,
    hasNextTopic: true,
  };

  it('une seule carte : titre, formulation neutre, pastilles identiques dans l’ordre reçu, lien méthodologie', async () => {
    const onNextTopic = jest.fn();
    const root = await render(createElement(AbsentSummarySlide, { ...base, onNextTopic }));
    const text = json(root);
    expect(text).toContain(ABSENT_SUMMARY_TITLE);
    expect(text).toContain(EMPTY_POSITION_MESSAGE);
    // Aucun décompte (« 3 sur 7 ») : il classerait les questions par absence.
    expect(text).not.toMatch(/\d+ candidats?\b/);
    const chips = all(root, (n) => typeof n.props.onClick === 'function' && /, Parti /.test(String(n.props.accessibilityLabel)));
    expect(chips.map((n) => n.props.accessibilityLabel)).toEqual([
      'Alice Martin, Parti a',
      'Bruno Durand, Parti b',
      'Élise Petit, Parti c',
    ]);
    expect(byLabel(root, 'Comment les sources sont choisies')).toHaveLength(1);
    await press(byLabel(root, 'Question suivante')[0]);
    expect(onNextTopic).toHaveBeenCalledTimes(1);
  });

  it('avance automatique vers la question suivante (suspendue en pause, annulable)', async () => {
    jest.useFakeTimers();
    try {
      const onNextTopic = jest.fn();
      const root = await render(createElement(AbsentSummarySlide, { ...base, autoAdvance: true, paused: true, onNextTopic }));
      await act(async () => {
        jest.advanceTimersByTime(20000);
      });
      expect(onNextTopic).not.toHaveBeenCalled();
      await act(async () => root.render(createElement(AbsentSummarySlide, { ...base, autoAdvance: true, onNextTopic })));
      await act(async () => {
        jest.advanceTimersByTime(20000);
      });
      expect(onNextTopic).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('CandidateDots (nombreux candidats)', () => {
  const names = Array.from({ length: 31 }, (_, i) => `Candidat ${String(i + 1).padStart(2, '0')}`);

  it('31 pages : compteur « n/N » compact, pas de point par candidat, liste accessible', async () => {
    const onSelect = jest.fn();
    const root = await render(createElement(CandidateDots, { names, index: 4, onSelect, availableWidth: 358 }));
    expect(json(root)).toContain('"5","/","31"');
    expect(all(root, (n) => n.props.accessibilityRole === 'tab')).toHaveLength(0);
    expect(byLabel(root, 'Tous les candidats')).toHaveLength(1);
    const [adjustable] = all(root, (n) => n.props.accessibilityRole === 'adjustable' && n.type === 'View');
    await act(async () => adjustable.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect(onSelect).toHaveBeenLastCalledWith(5);
  });

  it('peu de pages mais trop peu de place : mode compact aussi', async () => {
    const root = await render(
      createElement(CandidateDots, { names: names.slice(0, 8), index: 0, onSelect: jest.fn(), availableWidth: 120 }),
    );
    expect(all(root, (n) => n.props.accessibilityRole === 'tab')).toHaveLength(0);
    expect(byLabel(root, 'Tous les candidats')).toHaveLength(1);
  });
});

describe('EndCard', () => {
  it('page suivante = carte récapitulative : libellé dédié, pas de nom de candidat', async () => {
    const onNextCandidate = jest.fn();
    const root = await render(
      createElement(EndCard, {
        onReplay: jest.fn(),
        onNextCandidate,
        onNextTopic: jest.fn(),
        nextCandidateName: null,
        nextIsSummary: true,
        hasNextTopic: true,
        autoAdvance: true,
        hold: false,
      }),
    );
    expect(json(root)).toContain('Suite : candidats sans extrait');
    await press(byLabel(root, 'Candidats sans extrait')[0]);
    expect(onNextCandidate).toHaveBeenCalledTimes(1);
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

  it('candidats sans extrait : une seule carte récapitulative en fin de question ; lien direct vers l’un d’eux', async () => {
    const target = feed[0];
    expect(target.missing.length).toBe(1);
    const missingId = target.missing[0].id;
    const onPositionChange = jest.fn();
    const root = await mount({ onPositionChange });
    const jump: FeedJump = { topicId: target.topic.id, candidateId: missingId, nonce: 1 };
    await act(async () => root.render(createElement(Feed, props({ jump, onPositionChange }))));
    // Carte récapitulative affichée (3e page, hors fenêtre de rendu du test) : aucun lecteur actif.
    expect(activePlayers(root)).toHaveLength(0);
    expect(onPositionChange).toHaveBeenLastCalledWith(target.topic.id, missingId);
  });

  it('position horizontale mémorisée par candidat : un nouvel ordre des slides ne change pas le candidat affiché', async () => {
    const target = feed[0];
    const second = target.slides[1];
    const root = await mount();
    const jump: FeedJump = { topicId: target.topic.id, candidateId: second.candidate.id, nonce: 1 };
    await act(async () => root.render(createElement(Feed, props({ jump }))));
    const reordered = [{ ...target, slides: target.slides.slice().reverse() }, ...feed.slice(1)];
    await act(async () => root.render(createElement(Feed, props({ jump, feed: reordered }))));
    const active = activePlayers(root);
    expect(active).toHaveLength(1);
    expect((active[0].props.clip as { id: string }).id).toBe(second.position.clips[0].id);
  });

  it('SUMMARY_KEY accepté comme position initiale', async () => {
    const root = await mount({ initialTopicId: feed[0].topic.id, initialCandidateId: SUMMARY_KEY });
    expect(activePlayers(root)).toHaveLength(0);
    expect(json(root)).toContain(ABSENT_SUMMARY_TITLE);
  });
});
