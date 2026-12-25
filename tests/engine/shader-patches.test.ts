import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { candy } from '../../src/engine/candy';
import { workshopGlass } from '../../src/engine/glass';

/** What a material hands the compiler, from three's own source. A replacement that no longer finds its text changes nothing and says nothing. */
function patched(material: THREE.Material): { vertex: string; fragment: string } {
  const shader = { ...THREE.ShaderLib.physical, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}
const MAPS = '#include <lights_fragment_maps>';

describe('shader patches still take hold in the installed three', () => {
  it('a fixed body takes the studio formula instead of the environment reads', () => {
    const { vertex, fragment } = patched(candy(new THREE.MeshStandardMaterial(), true));
    expect(THREE.ShaderLib.physical.fragmentShader).toContain(MAPS);
    expect(fragment).not.toContain(MAPS);
    for (const part of ['vec3 studioSoft(', 'vec3 studioGlow(', 'iblIrradiance += PI', 'radiance += envMapIntensity', 'candyFacing', 'candyRim']) expect(fragment).toContain(part);
    // Declared before it is used, and only where there is an environment to stand in for.
    expect(fragment.indexOf('vec3 studioGlow(')).toBeLessThan(fragment.indexOf('void main() {'));
    expect(fragment.slice(0, fragment.indexOf('iblIrradiance += PI')).trimEnd().endsWith('#ifdef USE_ENVMAP')).toBe(true);
    expect(vertex).toContain('vCandyUp = normalize');
  });
  it('a moving piece keeps the real environment', () => {
    const { fragment } = patched(candy(new THREE.MeshStandardMaterial()));
    expect(fragment).toContain(MAPS);
    expect(fragment).not.toContain('studioGlow');
  });
  it('clear plastic reads no environment and draws its edge', () => {
    const glass = workshopGlass(new THREE.MeshStandardMaterial({ transparent: true }));
    for (const pane of [glass.front, glass.back, glass.flat]) {
      const { fragment } = patched(pane);
      expect(fragment).not.toContain(MAPS);
      expect(fragment).toContain('float edge = smoothstep');
    }
  });
});
