import * as THREE from 'three';

/**
 * Clear plastic seen from both sides. Three draws a double-sided transparent material in two passes and
 * flags the material for a shader rebuild before each one, on every frame. Two fixed one-sided meshes draw
 * the same picture without that cost: the back one is created first, so at equal depth it sorts first, as
 * three's own back-then-front passes do. Flat glass shows one side at a time and needs a single pass.
 */
export class Glass<T extends THREE.Material = THREE.Material> {
  readonly back: T;
  readonly front: T;
  /** For flat pieces only: one double-sided pass is the same picture when no pixel sees both faces. */
  readonly flat: T;

  constructor(material: T) {
    this.front = material;
    this.back = material.clone() as T;
    this.flat = material.clone() as T;
    this.front.side = THREE.FrontSide;
    this.back.side = THREE.BackSide;
    this.flat.side = THREE.DoubleSide;
    this.flat.forceSinglePass = true;
  }

  mesh(geometry: THREE.BufferGeometry, renderOrder = 0): THREE.Group {
    const group = new THREE.Group();
    for (const material of [this.back, this.front]) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = renderOrder;
      group.add(mesh);
    }
    return group;
  }
}

/**
 * Clear plastic read from its edges and one narrow window reflection. The middle of a pane is left almost untouched, so a
 * marble behind it keeps its own colour: light added across a whole pane bleaches yellow and turns red pink. The
 * edge starts near the outline, because a tube seen from above meets the eye at a slant even in its middle, and the
 * reflection is measured in pixels, because one of fixed angular width covers a whole flat pane.
 */
export function workshopGlass(material: THREE.MeshStandardMaterial): Glass<THREE.MeshStandardMaterial> {
  material.name = 'clear-plastic';
  const glass = new Glass(material);
  for (const pane of [glass.front, glass.back, glass.flat]) {
    // The far wall keeps only its edge: its own reflection would cross the near one.
    pane.customProgramCacheKey = () => `clear-plastic-${pane === glass.back}`;
    pane.onBeforeCompile = shader => {
      // A pane is all but invisible away from its edge: reading the studio's reflection for it bought nothing.
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', '').replace('#include <opaque_fragment>', `
        vec3 toEye = normalize(vViewPosition);
        vec3 reflected = reflect(-toEye, normal);
        float windowX = reflected.x + reflected.y * .18;
        float texel = max(fwidth(windowX), 1e-5);
        float line = ${pane === glass.back ? '0.0' : `max(1.0 - smoothstep(.8, 1.7, abs(windowX + .46) / texel),
          .35 - .35 * smoothstep(.2, 1.0, abs(windowX + .46 - 4.0 * texel) / texel))`};
        float edge = smoothstep(.55, 1.0, 1.0 - abs(dot(toEye, normal)));
        edge *= edge;
        outgoingLight = mix(mix(outgoingLight, vec3(.42, .70, .76), edge), vec3(1.0), line);
        diffuseColor.a = max(diffuseColor.a * .05 + .5 * edge, .7 * line);
        #include <opaque_fragment>`);
    };
  }
  return glass;
}
