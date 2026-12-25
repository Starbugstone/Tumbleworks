import { expect, it } from 'vitest';
import { Combo } from '../../src/rewards/combo';

it('links finishes inside the window, drains, and starts again once it has closed', () => {
  const combo = new Combo(3);
  expect([combo.count, combo.left(0)]).toEqual([0, 0]);
  expect(combo.finish(10)).toBe(0);
  expect(combo.left(11.5)).toBeCloseTo(0.5);
  expect(combo.finish(12.9)).toBe(1);
  expect(combo.finish(15.9)).toBe(2);
  expect(combo.alive(18.95)).toBe(false);
  expect(combo.left(18.95)).toBe(0);
  expect(combo.finish(18.95)).toBe(0);
  expect(combo.count).toBe(1);
});

it('counts the second accepted move after a finish, not the third', () => {
  const combo = new Combo(2);
  combo.finish(4);
  expect(combo.finish(6)).toBe(1);
  expect(combo.finish(9)).toBe(0);
});

it('forgets the streak when cleared', () => {
  const combo = new Combo(3);
  combo.finish(1); combo.finish(2); combo.clear();
  expect([combo.count, combo.left(2), combo.alive(2)]).toEqual([0, 0, false]);
  expect(combo.finish(2.5)).toBe(0);
});
