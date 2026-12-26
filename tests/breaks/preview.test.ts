import { describe, expect, it } from 'vitest';
import { previewAsked, testing } from '../../src/breaks/preview';

const at = (href: string): URL => new URL(href);
const PREPROD = 'https://preprod.tumbleworks.starbugstone.com';

describe('where the pretend break may run', () => {
  it.each([
    'https://tumbleworks.starbugstone.com/?ads=preview',
    'https://breaks.preprod.tumbleworks.starbugstone.com/?ads=preview',
    'https://preprod.tumbleworks.starbugstone.com.example.org/?ads=preview',
    'https://preprod.nightshift.starbugstone.com/?ads=preview',
    'http://localhost:4173/?ads=preview',
    `${PREPROD}/`, `${PREPROD}/?ads=1`, `${PREPROD}/?ads=previews`, `${PREPROD}/?noads=preview`, `${PREPROD}/?next=?ads=preview`,
  ])('stays absent at %s', href => expect(previewAsked(at(href), false)).toBe(false));

  it.each([`${PREPROD}/?ads=preview`, `${PREPROD}/?ads=preview&ad=none&pace=every`, `${PREPROD}/?pace=every&ads=preview`])(
    'runs at %s', href => expect(previewAsked(at(href), false)).toBe(true));

  it('needs asking for in development too', () => {
    expect(previewAsked(at('http://localhost:5180/'), true)).toBe(false);
    expect(previewAsked(at('http://localhost:5180/?ads=preview'), true)).toBe(true);
  });
});

describe('where puzzles on trial may be tried', () => {
  it.each(['https://tumbleworks.starbugstone.com/', 'https://www.preprod.tumbleworks.starbugstone.com/', 'https://preprod.tumbleworks.starbugstone.com.example.org/', 'http://localhost:4173/'])(
    'never at %s', href => expect(testing(at(`${href}?workshop=switch-1`), false)).toBe(false));
  it('on preprod and in development', () => {
    expect(testing(at(PREPROD), false)).toBe(true);
    expect(testing(at('http://192.168.1.20:5180/'), true)).toBe(true);
  });
});
