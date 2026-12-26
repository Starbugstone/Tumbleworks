import * as THREE from 'three';

interface Puff { readonly born: number; readonly life: number; readonly size: number; readonly from: THREE.Vector3; readonly drift: THREE.Vector3; readonly turn: number }

const clamp = (u: number): number => Math.max(0, Math.min(1, u));
const ease = (u: number): number => { const t = clamp(u); return t * t * (3 - 2 * t); };
const PUFFS = 30;
/** The first puffs burst over the gate as the field breaks; the rest rise from the running front. */
const BURST = 8;
/** Seconds after release, place across the lane, full radius and seconds of life for each puff. */
const cue = (i: number): readonly [after: number, across: number, size: number, life: number] => {
  const wave = (salt: number): number => { const v = Math.sin(i * 78.23 + salt * 37.7) * 9631.17; return v - Math.floor(v); };
  return [i < BURST ? .24 + .07 * i : .62 + 1.45 * (i - BURST) / (PUFFS - 1 - BURST), (i % 3 - 1) * .62 + .3 * (wave(1) - .5), .66 + .34 * wave(2), 1.1 + .45 * wave(3)];
};

const VERTEX = `
varying vec3 vFace; varying vec3 vEye; varying float vFade;
void main() {
  vec4 at = instanceMatrix * vec4(position, 1.);
  vFace = normalize(mat3(instanceMatrix) * position);
  vEye = normalize(cameraPosition - (modelMatrix * at).xyz);
  vFade = instanceColor.r;
  gl_Position = projectionMatrix * modelViewMatrix * at;
}`;
const FRAGMENT = `
varying vec3 vFace; varying vec3 vEye; varying float vFade;
void main() {
  vec3 face = normalize(vFace);
  float body = smoothstep(.02, .85, dot(face, normalize(vEye)));
  float foot = smoothstep(-.75, .05, face.y);
  vec3 snow = mix(vec3(.58, .70, .88), vec3(.86, .92, 1.), smoothstep(-.35, .75, dot(face, vec3(-.42, .80, .43))));
  gl_FragColor = vec4(snow, body * foot * vFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Snow dust thrown up by the front of the slide: soft puffs that swell, drift on and thin away. One ordinary blended
 * draw, hidden whenever no puff is alive, so a resting map and every other part of the film pay nothing for it.
 */
export class Powder {
  readonly mesh: THREE.InstancedMesh;
  private readonly puffs: readonly Puff[];
  private readonly matrix = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  constructor(opened: number, front: (seconds: number) => number, ground: (distance: number, across: number, target: THREE.Vector3) => THREE.Vector3) {
    this.puffs = Array.from({ length: PUFFS }, (_, i) => {
      const [after, across, room, life] = cue(i), born = opened + after, distance = i < BURST ? 2.3 + 2.0 * ((i * 3) % BURST) / (BURST - 1) : front(born) + .1;
      // Low where the run passes overhead, full on the open toe.
      const open = ease((distance - 8.2) / 1.8), under = ease((distance - 4.1) / .8) * (1 - open), size = room * (1 + .55 * open - .42 * under);
      const from = ground(distance, across * (1 + open), new THREE.Vector3()), ahead = ground(distance + .3 + .9 * open, across * (1 + 1.5 * open), new THREE.Vector3());
      from.y += size * .45; ahead.y += size * (.45 + .30 * open);
      return { born, life, size, from, drift: ahead.sub(from), turn: i * 2.4 };
    });
    const shape = new THREE.SphereGeometry(1, 14, 9), position = shape.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i), bulge = .90 + .10 * Math.sin(x * 5 + 1) * Math.sin(y * 4.3 + 2) * Math.sin(z * 4.7);
      position.setXYZ(i, x * bulge, y * bulge * .84, z * bulge);
    }
    const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(shape, material, PUFFS); this.mesh.name = 'village-powder'; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tint.setScalar(0));
  }
  dispose(): void { this.mesh.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
  get count(): number { return this.puffs.length; }
  /** Centre of one puff; returns its radius, 0 while it is not there. */
  puffAt(index: number, seconds: number, target: THREE.Vector3): number {
    const puff = this.puffs[index]!, age = (seconds - puff.born) / puff.life;
    if (age <= 0 || age >= 1) return 0;
    target.copy(puff.from).addScaledVector(puff.drift, 1 - (1 - age) ** 2);
    return puff.size * (.25 + .75 * ease(age / .4)) * (1 - ease((age - .55) / .45) * .55);
  }
  /** Reduced motion keeps the slide itself, which moves the story on, and leaves out the dust. */
  pose(seconds: number, reduced: boolean): void {
    let alive = 0;
    if (!reduced) for (let i = 0; i < this.puffs.length; i++) {
      const radius = this.puffAt(i, seconds, this.at); if (!radius) continue;
      const puff = this.puffs[i]!, age = (seconds - puff.born) / puff.life;
      this.matrix.compose(this.at, this.turn.setFromAxisAngle(Powder.UP, puff.turn), this.size.setScalar(radius));
      this.mesh.setMatrixAt(alive, this.matrix); this.mesh.setColorAt(alive++, this.tint.setScalar(.88 * ease(age / .12) * (1 - ease((age - .4) / .6))));
    }
    this.mesh.count = alive; this.mesh.visible = alive > 0;
    if (alive) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
  }
}
