import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import themes from '../../src/world/village-themes.json' with { type: 'json' };
import { counterGeometry, counterOutline } from '../../src/view/board-counter';
import { ARCADE } from '../../src/view/arcade';

/** CIE Lab of an authored colour: lightness is what a colour-blind player and a grayscale screen see. */
function lab(value: string | number): { l: number; a: number; b: number; chroma: number } {
  const { r, g, b } = new THREE.Color(value);
  const f = (t: number): number => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  const out = { l: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
  return { ...out, chroma: Math.hypot(out.a, out.b) };
}

describe('the worktop under every board', () => {
  it.each(themes)('$id: a bright coloured table that the ivory rims still stand out on', ({ counter }) => {
    const table = lab(counter.stain), rim = lab(ARCADE.rim), shell = lab(ARCADE.shell);
    // The old tables were a grey-brown at half this lightness.
    expect(table.l).toBeGreaterThan(64);
    expect(table.chroma).toBeGreaterThan(14);
    expect(rim.l - table.l, 'rim over table').toBeGreaterThan(10);
    expect(shell.l - table.l, 'shell over table').toBeGreaterThan(10);
    // Ink-dark wells and the plum deck keep their distance on the other side.
    for (const dark of [ARCADE.deck, ARCADE.edge, ARCADE.track]) expect(table.l - lab(dark).l).toBeGreaterThan(28);
    expect(lab(counter.bank).l - table.l, 'the pale strand outlines the table').toBeGreaterThan(6);
  });

  it('gives neighbouring villages tables of plainly different colours', () => {
    themes.slice(1).forEach((theme, index) => {
      const a = lab(themes[index]!.counter.stain), b = lab(theme.counter.stain);
      expect(Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b), `${themes[index]!.id} → ${theme.id}`).toBeGreaterThan(18);
    });
  });

  it('stands square under the toy, with the same margin on both sides', () => {
    const geometry = counterGeometry(4, -7, 6, 0);
    const position = geometry.getAttribute('position'), table = geometry.getAttribute('countertop');
    const box = new THREE.Box3(), at = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) if (table.getX(i)) box.expandByPoint(at.fromBufferAttribute(position, i));
    const { side, rear, nose } = counterOutline(4, -7, 6);
    expect(box.max.x).toBeCloseTo(side, 4);
    expect(box.min.x).toBeCloseTo(-side, 4);
    expect(box.min.z).toBeCloseTo(rear, 4);
    expect(box.max.z).toBeCloseTo(nose, 4);
    expect(box.max.y).toBeCloseTo(0, 4);
    geometry.dispose();
  });
});
