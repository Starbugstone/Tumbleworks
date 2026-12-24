import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isVillageResearch, noShippedResearch } from '../../scripts/no-shipped-research';

const root = resolve(__dirname, '../..');
/** Modules reached through value imports, as the bundler follows them. */
function reached(entry: string): Set<string> {
  const seen = new Set<string>(), queue = [join(root, entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.endsWith('.ts')) continue;
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, clause, path] of code.matchAll(/(?:^|[;\n])\s*(?:import|export)\b([^;'"]*?)(?:from\s*)?['"](\.[^'"]+)['"]/g)) {
      const names = clause!.trim();
      if (names.startsWith('type') || /^\{[^}]*\}$/.test(names) && names.slice(1, -1).split(',').every(name => !name.trim() || name.trim().startsWith('type '))) continue;
      const target = resolve(dirname(file), path!);
      queue.push(...[target, `${target}.ts`].filter(candidate => existsSync(candidate) && /\.\w+$/.test(candidate)).slice(0, 1));
    }
  }
  return seen;
}
type Hook = (this: { error(message: string): never }, options: unknown, bundle: unknown) => void;
const bundle = (id: string, renderedLength: number) => ({ 'main.js': { type: 'chunk', modules: { [id]: { renderedLength } } } });
const run = (files: unknown) => (noShippedResearch().generateBundle as unknown as Hook).call({ error: message => { throw new Error(message); } }, {}, files);

describe('village research stays out of the game', () => {
  it('is unreachable from the map, its scenes and its films', () => {
    const modules = [...reached('src/view/world.ts')];
    expect(modules).toContain(join(root, 'src/world/village-cinematic.ts'));
    expect(modules.filter(isVillageResearch)).toEqual([]);
  });
  it('is all there behind the kit', () => {
    const modules = [...reached('src/view/village-research-kit.ts')].filter(isVillageResearch).map(file => file.slice(root.length + 1));
    for (const file of ['src/world/village-program.ts', 'src/world/axle-native.ts', 'src/world/pendulum-core.ts', 'src/view/static-proof-owner.ts', 'src/view/harbour-static-seal.ts']) expect(modules).toContain(file);
  });
  it('fails a build that bundles it, and accepts one that only shares its types', () => {
    expect(() => run(bundle('/game/src/world/village-program.ts', 900))).toThrow('village-research-kit');
    expect(() => run(bundle('/game/src/world/village-program.ts', 0))).not.toThrow();
    expect(() => run(bundle('/game/src/world/village-cinematic.ts', 900))).not.toThrow();
  });
});
