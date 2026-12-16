import { act, createElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { makeCandidate, makeContent, makeTopic } from '@/neutrality/__tests__/factory';

import { BlindTestScreen } from '../BlindTestScreen';

const mockRate = jest.fn();
const mockContent = makeContent({
  candidates: [makeCandidate('a', 'declared', 'Alice A'), makeCandidate('b', 'declared', 'Bruno B')],
  topics: [makeTopic('t1', 'theme-a', ['a', 'b'])],
});

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
}));

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return { ...actual, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

jest.mock('@/data/ContentProvider', () => ({
  useContent: () => ({ content: mockContent, status: 'ready' }),
}));

jest.mock('@/state/RatingsProvider', () => ({
  // Avis donné dans le fil (non aveugle) sur 'a' : ne doit jamais être pré-sélectionné ici.
  useRatings: () => ({
    ratings: [],
    getRating: (_t: string, c: string, blind?: boolean) =>
      c === 'a' && !blind ? { topicId: 't1', candidateId: 'a', value: 'agree', blind: false, at: '' } : undefined,
    rate: mockRate,
    clearAll: jest.fn(),
  }),
}));

type Root = ReturnType<typeof createRoot>;
const pressables = (root: Root, pred: (label: string) => boolean) =>
  root.container.queryAll(
    (n: TestInstance) => typeof n.props.accessibilityLabel === 'string' && pred(n.props.accessibilityLabel) && 'onClick' in n.props,
  );

describe('BlindTestScreen', () => {
  let root: Root;
  beforeEach(async () => {
    mockRate.mockClear();
    root = createRoot();
    await act(async () => root.render(createElement(BlindTestScreen)));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
  });

  it('records ratings as blind and does not pre-select the feed rating', async () => {
    const buttons = pressables(root, (l) => l.startsWith('D’accord, proposition'));
    expect(buttons).toHaveLength(2);
    expect(buttons.every((b) => b.props.accessibilityState?.selected !== true)).toBe(true);
    await act(async () => buttons[0].props.onClick({ nativeEvent: {} }));
    expect(mockRate).toHaveBeenCalledTimes(1);
    expect(mockRate.mock.calls[0][2]).toBe('agree');
    expect(mockRate.mock.calls[0][3]).toBe(true);
  });

  it('freezes ratings once the authors are revealed', async () => {
    const reveal = pressables(root, (l) => l === 'Révéler les auteurs');
    expect(reveal.length).toBeGreaterThan(0);
    await act(async () => reveal[0].props.onClick({ nativeEvent: {} }));
    expect(JSON.stringify(root.container.toJSON())).toContain('Avis figés après la révélation');
    const buttons = pressables(root, (l) => l.startsWith('Pas d’accord, proposition'));
    expect(buttons).toHaveLength(2);
    for (const b of buttons) {
      expect(b.props.accessibilityState?.disabled).toBe(true);
      await act(async () => b.props.onClick?.({ nativeEvent: {} }));
    }
    expect(mockRate).not.toHaveBeenCalled();
  });
});
