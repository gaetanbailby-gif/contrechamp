/// <reference types="jest" />
import { __resetSessionForTests, getSessionMuted, initSessionMuted, setSessionMuted } from '../session';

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
