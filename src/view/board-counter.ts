import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLOOR_SHADE } from '../engine/candy';
import type { BoardBackdrop } from './yard-backdrop';

export type CounterStock = 'timber' | 'slate' | 'tile';
/** A village's worktop, and the sunlit ground beyond its edge: `bank` is the pale strand the table stands on. */
export interface CounterFinish { stock: CounterStock; stain: string; land: string; patch: string; water: string; bank: string }

/** Board units one repeat of the worktop covers. */
const REPEAT = 7.5;
/** How far the surround lies below the worktop. */
const DROP = .62;

/** Broad planks or slabs in the village's own colour: joints are a deeper and a lighter shade of it, never grey. */
function counterMap(finish: CounterFinish): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const stain = new THREE.Color(finish.stain);
  const shade = (light: number, alpha: number): string => {
    const color = stain.clone().offsetHSL(0, light < 0 ? .06 : 0, light);
    return `rgba(${color.getStyle().slice(4, -1)},${alpha})`;
  };
  let seed = 92527;
  const sample = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const wood = finish.stock === 'timber', courses = wood ? 6 : 4;
  const pitch = size / courses;
  for (let row = 0; row < courses; row++) {
    const y = row * pitch, first = wood ? size * (.12 + .76 * sample()) : (row % 2 ? .1 : .35) * size;
    const joints = wood ? [first] : [first, first + size / 2];
    ctx.fillStyle = finish.stain;
    ctx.fillRect(0, y, size, pitch);
    for (const from of joints) {
      const length = size / joints.length;
      ctx.fillStyle = shade((sample() - .5) * .07, 1);
      // The last piece of a course runs off the repeat and comes back in at its start.
      for (const x of [from, from - size]) ctx.fillRect(x, y, length, pitch);
    }
    if (wood) for (let i = 0; i < 7; i++) {
      const v = y + pitch * (.14 + .72 * sample()), swing = 2 + sample() * 3, phase = sample() * 6.3;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) ctx.lineTo(x, v + Math.sin(x * 2 * Math.PI / size + phase) * swing);
      ctx.strokeStyle = i % 2 ? shade(.09, .5) : shade(-.1, .3);
      ctx.lineWidth = 1 + sample() * 1.5;
      ctx.stroke();
    }
    for (const [offset, width, style] of [[0, 3, shade(-.2, .75)], [3, 3, shade(.13, .85)]] as const) {
      ctx.fillStyle = style;
      ctx.fillRect(0, y + offset, size, width);
      for (const x of joints) ctx.fillRect(x % size + offset, y + offset, width, pitch - offset);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** The worktop's outline: centred on the toy, with broad round corners at the back and its near edge below the controls. */
export function counterOutline(halfWidth: number, back: number, front: number): { side: number; rear: number; nose: number; corner: number } {
  return { side: halfWidth + .4, rear: back - .75, nose: front + 3.2, corner: 1.5 };
}

export function counterGeometry(halfWidth: number, back: number, front: number, top: number): THREE.BufferGeometry {
  const { side, rear, nose, corner } = counterOutline(halfWidth, back, front);
  const center = (rear + nose) / 2, depth = (nose - rear) / 2;
  const outline = new THREE.Shape();
  outline.moveTo(side, -depth + corner);
  for (const [x, y, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) {
    outline.absarc(x * (side - corner), y * (depth - corner), corner, from * Math.PI / 2, (from + 1) * Math.PI / 2, false);
  }
  const worktop = new THREE.ExtrudeGeometry(outline, { depth: .34, bevelThickness: .08, bevelSize: .08, bevelOffset: -.08, bevelSegments: 3, curveSegments: 10 });
  worktop.rotateX(-Math.PI / 2).translate(0, top - .42, center);
  const outside = new THREE.PlaneGeometry(72, 72).rotateX(-Math.PI / 2).translate(0, top - DROP, center).toNonIndexed();
  for (const geometry of [worktop, outside]) geometry.clearGroups();
  const combined = mergeGeometries([worktop, outside])!;
  const tableVertices = worktop.getAttribute('position').count;
  worktop.dispose(); outside.dispose();
  const positions = combined.getAttribute('position'), normals = combined.getAttribute('normal'), uv = combined.getAttribute('uv');
  const surface = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const isTable = i < tableVertices;
    surface[i] = isTable ? 1 : 0;
    if (!isTable) uv.setXY(i, x / 72 + .5, .5 - (z - center) / 72);
    else if (normals.getY(i) > .5) uv.setXY(i, x / REPEAT, z / REPEAT);
    else uv.setXY(i, (x + z) / REPEAT, y / REPEAT);
  }
  combined.setAttribute('countertop', new THREE.BufferAttribute(surface, 1));
  return combined;
}

/** One lit countertop and its distant unshadowed surround share a single draw. */
export function boardCounter(halfWidth: number, back: number, front: number, top: number, backdrop: BoardBackdrop,
  time: { value: number }): { mesh: THREE.Mesh; surround: THREE.Texture } {
  const image = document.createElement('canvas');
  image.width = image.height = backdrop.paint ? 512 : 8;
  const ctx = image.getContext('2d')!;
  if (backdrop.paint) backdrop.paint(ctx, image.width, 72);
  else { ctx.fillStyle = backdrop.finish.water; ctx.fillRect(0, 0, 8, 8); }
  const surround = new THREE.CanvasTexture(image);
  surround.colorSpace = THREE.SRGBColorSpace;
  const { side, rear, nose, corner } = counterOutline(halfWidth, back, front);
  // The matte stock needs diffuse lighting and contact shadows across its bevels.
  const material = new THREE.MeshLambertMaterial({ map: counterMap(backdrop.finish) });
  material.defines = backdrop.kind === 'water' ? { COASTAL_SURROUND: 1 } : {};
  // `shore` is the distance from the worktop's edge, negative on the table. The one outline draws the light lip, the strand,
  // the line of surf and the table's shade on the ground, deeper on the side away from the light; the toy's own baked
  // floor shade falls on the table round its feet.
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, FLOOR_SHADE);
    shader.uniforms['outsideMap'] = { value: surround };
    shader.uniforms['counterTime'] = time;
    shader.uniforms['tableBox'] = { value: new THREE.Vector4(side - corner, (nose - rear) / 2 - corner, (rear + nose) / 2, corner) };
    shader.uniforms['bank'] = { value: new THREE.Color(backdrop.finish.bank) };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float countertop; varying float onCounter; varying vec2 counterAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nonCounter=countertop; counterAt=position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying float onCounter; varying vec2 counterAt; uniform sampler2D outsideMap; uniform float counterTime; uniform vec4 tableBox; uniform vec3 bank;
      uniform sampler2D uCandyOcclusion; uniform vec4 uCandyArea;`)
      .replace('#include <map_fragment>', `
      vec2 fromBox = abs(counterAt - vec2(0., tableBox.z)) - tableBox.xy;
      float shore = length(max(fromBox, 0.)) + min(max(fromBox.x, fromBox.y), 0.) - tableBox.w;
      if (onCounter > .5) {
        diffuseColor *= texture2D(map, vMapUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .97, .9), .55 * smoothstep(-.3, -.26, shore));
        vec2 floorAt = (counterAt - uCandyArea.xy) * uCandyArea.zw;
        vec2 within = smoothstep(vec2(0.), vec2(.04), floorAt) * smoothstep(vec2(0.), vec2(.04), 1. - floorAt);
        diffuseColor.rgb *= mix(1., min(1., .5 + texture2D(uCandyOcclusion, floorAt).r), within.x * within.y);
      } else {
        vec2 p = counterAt;
        float strand = shore + .16 * sin(p.x * 1.7 + p.y * .6) + .13 * sin(p.y * 2.3 - p.x * .9);
        diffuseColor.rgb = texture2D(outsideMap, vMapUv).rgb;
        #ifdef COASTAL_SURROUND
        float swell = sin(p.y * 3.1 + p.x * 1.5 + sin(p.x * 1.2 + counterTime * .28) + counterTime * .51);
        diffuseColor.rgb += vec3(.10, .12, .10) * smoothstep(.9, .98, swell) * smoothstep(.2, .8, sin(p.x * 2.3 - p.y + counterTime * .25));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33, .80, .80), .75 * (1. - smoothstep(.9, 2.4, strand)));
        float surf = strand - 1.35 - .09 * sin(counterTime * .8 + p.x * .5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, 1., .98), .8 * (1. - smoothstep(.05, .11, abs(surf))));
        #endif
        diffuseColor.rgb = mix(bank, diffuseColor.rgb, smoothstep(.88, 1.02, strand));
        float under = shore - .22 * smoothstep(-.4, .4, p.x / tableBox.x);
        diffuseColor.rgb *= mix(vec3(.50, .53, .57), vec3(1.), smoothstep(.05, .42, under));
      }`)
      .replace('#include <opaque_fragment>', 'if (onCounter < .5) outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>');
  };
  const mesh = new THREE.Mesh(counterGeometry(halfWidth, back, front, top), material);
  mesh.name = 'island-work-surface';
  // It fills the screen behind the toy: drawn after every solid piece, only what still shows is painted.
  mesh.renderOrder = 3;
  mesh.receiveShadow = true;
  mesh.userData['top'] = top;
  return { mesh, surround };
}
