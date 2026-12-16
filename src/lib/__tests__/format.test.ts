/// <reference types="jest" />
import { formatDateFr, formatDuration, initials, parseDuration } from '../format';

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [5, '0:05'],
    [84, '1:24'],
    [600, '10:00'],
    [3600, '1:00:00'],
    [3725, '1:02:05'],
    [84.6, '1:25'],
    [-3, '0:00'],
    [Number.NaN, '0:00'],
  ])('%p → %p', (input, expected) => {
    expect(formatDuration(input)).toBe(expected);
  });
});

describe('parseDuration', () => {
  it.each([
    ['1:24', 84],
    ['90', 90],
    [' 0:05 ', 5],
    ['1:02:05', 3725],
    ['12.5', 12.5],
    ['1:24.5', 84.5],
    ['00:00', 0],
  ])('%p → %p', (input, expected) => {
    expect(parseDuration(input)).toBe(expected);
  });

  it.each(['', '  ', 'abc', '1:75', '1:60:00', '-5', '1::2', '1:2:3:4', '1m30'])('%p → null', (input) => {
    expect(parseDuration(input)).toBeNull();
  });

  it('round-trips with formatDuration', () => {
    for (const s of [0, 9, 84, 3599, 3725, 7322]) expect(parseDuration(formatDuration(s))).toBe(s);
  });
});

describe('formatDateFr', () => {
  it.each([
    ['2026-12-12', '12 déc. 2026'],
    ['2027-01-01', '1er janv. 2027'],
    ['2027-02-09', '9 févr. 2027'],
    ['2027-03-15', '15 mars 2027'],
    ['2027-04-10', '10 avr. 2027'],
    ['2027-05-03', '3 mai 2027'],
    ['2027-06-30', '30 juin 2027'],
    ['2027-07-14', '14 juil. 2027'],
    ['2027-08-15', '15 août 2027'],
    ['2027-09-21', '21 sept. 2027'],
    ['2027-10-31', '31 oct. 2027'],
    ['2027-11-11', '11 nov. 2027'],
    ['2026-12-31T23:30:00-05:00', '31 déc. 2026'],
  ])('%p → %p', (input, expected) => {
    expect(formatDateFr(input)).toBe(expected);
  });

  it('does not depend on the device timezone for date-only strings', () => {
    // La date est lue telle qu'écrite : aucun passage par Date().
    const spy = jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(600);
    expect(formatDateFr('2026-12-01')).toBe('1er déc. 2026');
    spy.mockRestore();
  });

  it('returns unknown input unchanged', () => {
    expect(formatDateFr('bientôt')).toBe('bientôt');
    expect(formatDateFr('2026-13-01')).toBe('2026-13-01');
  });
});

describe('initials', () => {
  it.each([
    ['Jean-Luc Martin', 'JM'],
    ['Alice', 'A'],
    ['élodie   de la Tour', 'ÉT'],
    ['  Marc Dupont  ', 'MD'],
    ['« Zoé » Durand', 'ZD'],
    ['', '?'],
    ['   ', '?'],
  ])('%p → %p', (input, expected) => {
    expect(initials(input)).toBe(expected);
  });
});
