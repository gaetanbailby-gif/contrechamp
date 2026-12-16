/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getJSON, removeJSON, setJSON, STORAGE_PREFIX, storageKey } from '../storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('storage', () => {
  it('prefixes keys', () => {
    expect(STORAGE_PREFIX).toBe('contrechamp:v1:');
    expect(storageKey('settings')).toBe('contrechamp:v1:settings');
  });

  it('round-trips JSON values', async () => {
    expect(await setJSON('settings', { a: 1, b: [true] })).toBe(true);
    expect(await AsyncStorage.getItem('contrechamp:v1:settings')).toBe('{"a":1,"b":[true]}');
    expect(await getJSON('settings', null)).toEqual({ a: 1, b: [true] });
    expect(await removeJSON('settings')).toBe(true);
    expect(await getJSON('settings', 'fallback')).toBe('fallback');
  });

  it('returns the fallback on invalid JSON', async () => {
    await AsyncStorage.setItem('contrechamp:v1:ratings', '{oops');
    expect(await getJSON('ratings', [])).toEqual([]);
  });

  it('never throws when AsyncStorage fails', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    (AsyncStorage.removeItem as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    await expect(getJSON('x', 42)).resolves.toBe(42);
    await expect(setJSON('x', 1)).resolves.toBe(false);
    await expect(removeJSON('x')).resolves.toBe(false);
  });

  it('refuses unserialisable values without throwing', async () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expect(setJSON('x', cyclic)).resolves.toBe(false);
    await expect(setJSON('x', undefined)).resolves.toBe(false);
  });
});
