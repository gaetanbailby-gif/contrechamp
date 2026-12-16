import {
  __resetSessionForTests,
  getSessionMuted,
  getSessionSeed,
  initSessionMuted,
  refreshSessionSeed,
  setSessionMuted,
} from '../session';

beforeEach(() => __resetSessionForTests(false));

describe('session muted store', () => {
  it('is initialised once from settings', () => {
    initSessionMuted(true);
    expect(getSessionMuted()).toBe(true);
    initSessionMuted(false);
    expect(getSessionMuted()).toBe(true);
  });

  it('does not override an explicit user choice', () => {
    setSessionMuted(true);
    initSessionMuted(false);
    expect(getSessionMuted()).toBe(true);
    setSessionMuted(false);
    expect(getSessionMuted()).toBe(false);
  });
});

describe('session daily seed', () => {
  it('is shared and only changes when the local date changes', () => {
    let current = new Date(2026, 11, 16, 23, 50);
    __resetSessionForTests(false, () => current);
    expect(getSessionSeed()).toBe('2026-12-16');
    current = new Date(2026, 11, 16, 23, 59);
    expect(refreshSessionSeed()).toBe('2026-12-16');
    current = new Date(2026, 11, 17, 0, 10);
    expect(refreshSessionSeed()).toBe('2026-12-17');
    expect(getSessionSeed()).toBe('2026-12-17');
  });
});
