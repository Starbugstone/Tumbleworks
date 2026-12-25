import * as THREE from 'three';

/** Sky colours by height on the dome, bottom to top: a dusky floor bounce up to a pale ceiling. */
const DOME: readonly (readonly [number, number])[] = [[-1, 0x8a7a70], [-0.2, 0x7f78b4], [0.3, 0x93a6f2], [1, 0xe6edff]];

/**
 * The studio every toy is lit in: a gradient dome, one large softbox overhead and two smaller cards.
 * A glossy marble shows one broad clean highlight and a warm underside, and nothing is paid per frame:
 * the scene is drawn once into the prefiltered environment and thrown away.
 */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const dome = new THREE.SphereGeometry(40, 32, 16);
  const position = dome.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const low = new THREE.Color(), high = new THREE.Color();
  for (let index = 0; index < position.count; index++) {
    const height = position.getY(index) / 40;
    const upper = Math.max(1, DOME.findIndex(([at]) => at >= height));
    const [from, fromHex] = DOME[upper - 1]!, [to, toHex] = DOME[upper]!;
    low.setHex(fromHex).lerp(high.setHex(toHex), (height - from) / (to - from)).toArray(colors, index * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const card = (width: number, height: number, color: number, power: number, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  // The softbox hangs where the key light shines from, so the lamp's glint and the box's glow are one highlight.
  card(18, 13, 0xffffff, 10, -7, 29, 9);
  card(5, 22, 0xc4d4ff, 3, 26, 9, -8);
  card(34, 5, 0xffd6ad, 1.6, 0, -7, 26);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    (object.material as THREE.Material).dispose();
  });
  return texture;
}

/** Roughness of the fused bodies: `STUDIO_LIGHT` holds for this one. */
export const BODY_ROUGHNESS = 0.43;
/**
 * The same studio as a formula, for the wide decks: two reads of the environment on every pixel of a board that fills
 * the screen cost a quarter of the frame. Soft light is a slope across the normal, never below none; a reflection is a slope with height
 * and one soft spot where the softbox hangs. Fitted to the prefiltered environment above, so a changed dome or card
 * needs a new fit: `render-hygiene.spec.ts` compares the two.
 */
export const STUDIO_LIGHT = /* glsl */`
  vec3 studioSoft( vec3 up ) {
    return max( vec3( 0.420, 0.431, 0.717 ) + up.x * vec3( -0.090, -0.084, -0.070 ) + up.y * vec3( 0.721, 0.777, 0.814 ) + up.z * vec3( 0.175, 0.160, 0.137 ), 0.0 );
  }
  vec3 studioGlow( vec3 back ) {
    return vec3( 0.274, 0.310, 0.723 ) + max( back.y, 0.0 ) * vec3( 0.567, 0.616, 0.491 )
      + pow( max( dot( back, vec3( -0.2246, 0.9307, 0.2888 ) ), 0.0 ), 13.0 ) * vec3( 3.609, 3.558, 3.390 );
  }`;
