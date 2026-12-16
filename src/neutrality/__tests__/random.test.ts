/// <reference types="jest" />
import { dailySeed, hashString, mulberry32, seededShuffle } from '../random';

describe('hashString', () => {
  it('matches FNV-1a 32-bit reference values', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
    expect(hashString('foobar')).toBe(0xbf9cf968);
  });
  it('is unsigned and deterministic', () => {
    for (const s of ['x', 'Écologie', 'seed|topic|cand', '2026-12-16']) {
      const h = hashString(s);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(2 ** 32);
      expect(Number.isInteger(h)).toBe(true);
      expect(hashString(s)).toBe(h);
    }
  });
});

describe('mulberry32', () => {
  it('is deterministic and in [0,1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
  it('differs across seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('seededShuffle', () => {
  const items = Array.from({ length: 20 }, (_, i) => i);

  it('is deterministic for a given seed', () => {
    expect(seededShuffle(items, 'abc')).toEqual(seededShuffle(items, 'abc'));
  });
  it('returns a permutation', () => {
    const out = seededShuffle(items, 'xyz');
    expect(out).toHaveLength(items.length);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
  });
  it('does not mutate its input', () => {
    const input = Object.freeze([1, 2, 3, 4, 5]);
    const copy = [...input];
    const out = seededShuffle(input, 's');
    expect(input).toEqual(copy);
    expect(out).not.toBe(input);
  });
  it('handles empty and single-item arrays', () => {
    expect(seededShuffle([], 's')).toEqual([]);
    expect(seededShuffle(['a'], 's')).toEqual(['a']);
  });
  it('changes with the seed', () => {
    expect(seededShuffle(items, 'seed-1')).not.toEqual(seededShuffle(items, 'seed-2'));
  });
  it('is roughly uniform', () => {
    const n = 4;
    const runs = 8000;
    const counts = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const base = [0, 1, 2, 3];
    for (let r = 0; r < runs; r++) {
      seededShuffle(base, `run-${r}`).forEach((v, pos) => counts[v][pos]++);
    }
    const expected = runs / n;
    for (const row of counts) for (const c of row) expect(Math.abs(c - expected) / expected).toBeLessThan(0.1);
  });
});

describe('dailySeed', () => {
  it('formats the LOCAL date as YYYY-MM-DD', () => {
    expect(dailySeed(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
    expect(dailySeed(new Date(2026, 11, 16, 0, 1))).toBe('2026-12-16');
  });
  it('defaults to today', () => {
    expect(dailySeed()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
