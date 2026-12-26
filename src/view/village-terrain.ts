import { SALTMERE_DIKE } from '../world/villages/saltworks';
import { RIDGE_SCAR, RIDGE_SLIDE } from '../world/villages/windward-ridge';
import * as THREE from 'three';
import { starwatchGround } from './starwatch-ground';
import{mergePaintedFlatLand}from'./village-painted-land';
import{mergeFlatLand,type LandFace}from'./village-flat-land';
import { cellDiagonal, compileTerrain, type TerrainPalette, type VillageTerrain, type VillageTerrainSpec } from '../world/village-terrain';
import { districtEdge } from '../world/villages/inland-districts';

const moorUrl = new URL('./textures/harbour-moor.webp', import.meta.url).href;

export type VillageTerrainDetail = 'full' | 'overview';
/** The wider-world miniature samples every landform on the same coarse grid. */
export const OVERVIEW_CELLS = [8, 8] as const;

interface Sink { positions: number[]; colors: number[] }
export const TERRAIN_SURFACE = { turf: 1, plot: 2, bank: 3, cliff: 4, basin: 5 } as const;
const scratch = new THREE.Color();
const hsl = { h: 0, s: 0, l: 0 };
/**
 * The authored land palettes are dusty. The valley is drawn as a sunny toy, so each colour keeps its hue
 * and its lightness and gains saturation; equal authored colours stay equal, which the land merging needs.
 */
export function sunny(color: number, target: THREE.Color): THREE.Color {
  target.setHex(color).getHSL(hsl);
  return target.setHSL(hsl.h, Math.min(1, hsl.s * 1.9 + 0.06), Math.min(1, hsl.l * 1.04));
}
function face(sink: Sink, color: number, ...points: readonly (readonly [number, number, number])[]): void {
  sunny(color, scratch);
  for (const point of points) { sink.positions.push(point[0], point[1], point[2]); sink.colors.push(scratch.r, scratch.g, scratch.b); }
}

/** A cell's ground colour before any rock: its paint, low shore or grass. */
function groundColor(terrain: VillageTerrain, column: number, row: number, corners: readonly number[]): number {
  const { palette, water } = terrain.spec;
  const painted = terrain.paint[row * terrain.columns + column]!;
  if (painted) return painted;
  const mean = corners.reduce((sum, value) => sum + value, 0) / corners.length;
  if (mean < water + 0.45) return palette.shore;
  return palette.grass;
}
function faceColor(terrain: VillageTerrain, column: number, row: number, corners: readonly number[]): number {
  if (terrain.paint[row * terrain.columns + column]) return groundColor(terrain, column, row, corners);
  const rise = Math.max(...corners) - Math.min(...corners);
  if (rise / Math.min(terrain.cellWidth, terrain.cellDepth) > 0.75) return terrain.spec.palette.rock;
  return groundColor(terrain, column, row, corners);
}
/** Ground at least this steep (rise over run) is drawn as rock where the contour shader runs. */
export const ROCK_GRADE = 0.75;
/** Height-field steepness at a grid vertex, by central differences (one-sided at the border). */
function grade(terrain: VillageTerrain, column: number, row: number): number {
  const { columns, rows, heights, cellWidth, cellDepth } = terrain, stride = columns + 1;
  const h = (c: number, r: number) => heights[Math.min(rows, Math.max(0, r)) * stride + Math.min(columns, Math.max(0, c))]!;
  const c0 = Math.max(0, column - 1), c1 = Math.min(columns, column + 1), r0 = Math.max(0, row - 1), r1 = Math.min(rows, row + 1);
  return Math.hypot((h(c1, row) - h(c0, row)) / ((c1 - c0) * cellWidth), (h(column, r1) - h(column, r0)) / ((r1 - r0) * cellDepth));
}

/**
 * Draw rock wherever a slope's interpolated grade reaches ROCK_GRADE, with an anti-aliased edge. The rock
 * line follows the slope's contour across the triangles instead of stepping cell by cell; geometry,
 * triangle count and the land's ownership are untouched. Meshes without a `grade` attribute read 0.
 */
export function rockContour(material: THREE.Material, rock: THREE.Color, harbourGrass?: THREE.Color): void {
  const uniform = { value: rock.clone() };
  material.onBeforeCompile = shader => {
    shader.uniforms['uRock'] = uniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float grade;\nvarying float vGrade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrade = grade;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRock;\nvarying float vGrade;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float rockEdge = max(fwidth(vGrade), 1e-4);
      diffuseColor.rgb = mix(diffuseColor.rgb, uRock, smoothstep(${ROCK_GRADE.toFixed(4)} - rockEdge, ${ROCK_GRADE.toFixed(4)} + rockEdge, vGrade));`);
  };
  if (harbourGrass && typeof Image !== 'undefined') {
    const moor = terrainGrain(material);
    const cargo = new THREE.Vector3(0,-100,0);
    material.userData.filmCargo = cargo;
    const contour = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      contour.call(material, shader, renderer);
      shader.uniforms.uMoor = { value: moor };
      shader.uniforms.uFilmCargo = { value: cargo };
      shader.uniforms.uGrass = { value: harbourGrass };
      shader.uniforms.uStrand = { value: sunny(0xe4c899, new THREE.Color()) };
      shader.uniforms.uQuayA = { value: sunny(0xcfc4a2, new THREE.Color()) };
      shader.uniforms.uQuayB = { value: sunny(0xbfb79b, new THREE.Color()) };
      terrainCoordinates(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uMoor;
        uniform vec3 uGrass, uStrand, uQuayA, uQuayB, uFilmCargo;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          vec2 shoreXZ=vTerrainPosition.xz;
          float ground=min(min(distance(vColor.rgb,uGrass),distance(vColor.rgb,uStrand)),
                           min(distance(vColor.rgb,uQuayA),distance(vColor.rgb,uQuayB)));
          // Slate and fired-clay roofs keep their tiles at travelling-camera scale.
          bool tile = distance(vColor.rgb,vec3(.57758,.14126,.06848)) < .003 ||
                      distance(vColor.rgb,vec3(.37626,.07619,.04374)) < .007 ||
                      distance(vColor.rgb,vec3(.06663,.13563,.18782)) < .007 ||
                      distance(vColor.rgb,vec3(.42327,.06663,.03071)) < .008 ||
                      distance(vColor.rgb,vec3(.03071,.09990,.13563)) < .008 ||
                      distance(vColor.rgb,vec3(.48515,.10702,.06301)) < .016 ||
                      distance(vColor.rgb,vec3(.07036,.13287,.18116)) < .016 ||
                      distance(vColor.rgb,vec3(.07619,.07421,.09084)) < .012 ||
                      distance(vColor.rgb,vec3(.28315,.17465,.08866)) < .015;
          if (tile) {
            vec2 uv=vec2(shoreXZ.x*3.6+shoreXZ.y*.3,(vTerrainPosition.y+shoreXZ.y*.16)*6.);
            uv.x += .5*mod(floor(uv.y),2.);
            vec2 cell=fract(uv), px=max(fwidth(uv),vec2(.009));
            float joint=max(1.-smoothstep(.025,.025+px.x,min(cell.x,1.-cell.x)),1.-smoothstep(.06,.06+px.y,cell.y));
            float grain=texture2D(uMoor,shoreXZ*.29).g;
            diffuseColor.rgb *= .88+.19*cell.y+.31*grain-.32*joint;
          }
          if (distance(vColor.rgb,vec3(.065,.185,.065)) < .002) {
            float leaves=texture2D(uMoor,shoreXZ*1.9+vTerrainPosition.y*.42).g;
            diffuseColor.rgb *= .74+1.12*leaves;
          }
          if (ground < .007) {
            // Meadow and shale use their own grain directions. Vertical faces have a true elevation coordinate.
            vec2 rockUv=vec2(dot(shoreXZ,vec2(.73,.67)),vTerrainPosition.y);
            float broad=texture2D(uMoor,shoreXZ*.094+vec2(.17,.33)).g;
            float grass=texture2D(uMoor,mat2(.75,.66,-.66,.75)*shoreXZ*.83).g;
            float rockGrain=texture2D(uMoor,rockUv*vec2(.34,.69)).g;
            float beach=smoothstep(.10,.96,vTerrainPosition.y+broad*.22);
            vec3 turf=mix(vec3(.12,.224,.102),vec3(.32,.37,.15),clamp(.21+broad*.95,0.,1.));
            turf*=.81+.45*smoothstep(.035,.42,grass);
            vec3 sand=mix(vec3(.36,.313,.217),vec3(.71,.57,.35),smoothstep(-.16,.55,vTerrainPosition.y));
            sand*=.90+.18*broad;
            float phase=vTerrainPosition.y*1.53+shoreXZ.x*.18+shoreXZ.y*.11+rockGrain*1.14
                        +.51*sin(shoreXZ.y*.77+shoreXZ.x*.48+vTerrainPosition.y*.62);
            float ledge=abs(fract(phase)-.52);
            float seam=1.-smoothstep(.035,.10+fwidth(phase),ledge);
            vec3 shale=mix(vec3(.20,.244,.235),vec3(.40,.366,.263),smoothstep(.1,.54,rockGrain));
            shale*=.97+.065*fract(phase)-.15*seam*smoothstep(.07,.42,broad+.6*rockGrain);
            float scree=smoothstep(.46,1.29,vGrade+(broad-.20)*.43);
            diffuseColor.rgb=mix(mix(sand,turf,beach),shale,scree*beach);
            // The front doors of the two upper rows face one lane, which widens at the fish market.
            float bend=cos((shoreXZ.x+4.93)*.335);
            float street=max(abs(shoreXZ.y+9.88+.55*bend*bend)-.47,abs(shoreXZ.x+.44)-8.97);
            float west=max(abs(shoreXZ.x+8.74+.48*sin((shoreXZ.y+2.)*.36))-.36,abs(shoreXZ.y-.80)-11.10);
            float market=(length((shoreXZ-vec2(5.03,-8.98))/vec2(2.72,1.48))-1.)*1.25;
            float quay=(length((shoreXZ-vec2(-7.27,11.94))/vec2(1.77,2.14))-1.)*1.55;
            float walk=min(min(street,west),min(market,quay));
            vec2 pave=shoreXZ*vec2(2.55,3.3);
            pave.x+=.50*mod(floor(pave.y),2.);
            vec2 joints=abs(fract(pave)-.5),px=max(fwidth(pave),.002);
            float mortar=max(smoothstep(.44-px.x,.50,joints.x),smoothstep(.44-px.y,.50,joints.y));
            vec3 path=mix(vec3(.54,.439,.30),vec3(.35,.31,.23),mortar)*(.97+.10*broad);
            float onPath=(1.-smoothstep(-.06,.08,walk+(grass-.2)*.1))*beach*(1.-smoothstep(.33,1.,vGrade));
            diffuseColor.rgb=mix(diffuseColor.rgb,path,onPath);
          } else if (vTerrainSurface >= 2.5 && vTerrainSurface < 4.5) {
            // Continue the hand-painted stroke down the exposed cliff and over the built beach.
            vec2 faceUv=vec2(dot(shoreXZ,vec2(.73,.67)),vTerrainPosition.y);
            float grain=texture2D(uMoor,vTerrainSurface>3.5 ? faceUv*vec2(.41,1.12) : shoreXZ*.77).g;
            diffuseColor.rgb*=.88+.38*grain;
          }`)
        .replace('#include <opaque_fragment>', `
          // A rolling sphere casts a close contact shadow directly onto the moving channel.
          vec3 toRuby = vTerrainPosition - uFilmCargo;
          float contact = (1.-smoothstep(.05,.47,length(toRuby.xz+vec2(.04,-.03))))
                          *smoothstep(.08,.20,-toRuby.y)*(1.-smoothstep(.34,.54,-toRuby.y));
          outgoingLight *= 1.-.37*contact;
          // Lantern glass is self-lit even with the sun behind the tower.
          if (length(vTerrainPosition.xz-vec2(1.5,-10.)) < .57 && vTerrainPosition.y > 7.075 && vTerrainPosition.y < 7.59) {
            outgoingLight += vec3(2.7,1.34,.31) * (.35+.65*smoothstep(.05,.3,vColor.r));
          }
          #include <opaque_fragment>`);
    };
  }
  material.customProgramCacheKey = () => harbourGrass ? 'harbour-promenade' : 'rock-contour';
  material.needsUpdate = true;
}

type MaterialShader = Parameters<THREE.Material['onBeforeCompile']>[0];
function terrainCoordinates(shader: MaterialShader): void {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    attribute float terrainSurface;
    varying float vTerrainSurface;
    varying vec3 vTerrainPosition;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    vTerrainSurface = terrainSurface;
    vTerrainPosition = (modelMatrix * vec4(position, 1.0)).xyz;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    varying float vTerrainSurface;
    varying vec3 vTerrainPosition;`);
}

function terrainGrain(material: THREE.Material): THREE.Texture {
  const texture = new THREE.TextureLoader().load(moorUrl);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  material.addEventListener('dispose', () => texture.dispose());
  return texture;
}

/** Paint profiles belong to the landform. All use the same mipmapped brush and the existing solid ground. */
const inlandFinish = [
  // Glasshouse Gardens. The two planted terraces have raised dark rows; the middle is compact pale gravel.
  `if (plot) {
    float crops = step(vColor.r, vColor.g*.96);
    float rows = terrainRows(p.x*1.7 + .12*grain);
    vec3 planted = mix(vec3(.055,.082,.022),vec3(.162,.248,.070),rows)*(.78+.47*broad);
    vec3 gravel = vec3(.43,.353,.235)*(.87+.34*grain);
    land = mix(gravel,planted,crops);
  }
  float sill = (1.-smoothstep(1.45,1.82,abs(p.x-8.1)))*smoothstep(12.5,13.0,p.y);
  land = mix(land,vec3(.36,.326,.253)*(.87+.28*grain-.13*stoneJoints(p*1.9)),sill);`,
  // Willow Mill. Broad ochre meadows flank the river; the surveyed mill and warehouse yards are worn clay.
  `float field = 1.-smoothstep(1.30,2.3,abs(p.x+8.9+.52*sin(p.y*.25)));
  field *= smoothstep(-12.,-9.5,p.y)*(1.-smoothstep(6.5,10.,p.y));
  float quay = max(abs(p.x+1.8)-2.60,abs(p.y+2.8)-5.20);
  float yard = max(abs(p.x-9.2)-1.80,abs(p.y-7.4)-2.80);
  float earth = 1.-smoothstep(-.14,.33,min(quay,yard)+(broad-.26)*.37);
  land = mix(land,vec3(.278,.233,.113)*(.87+.33*grain),max(earth*.69,field*.69));`,
  // Clockmakers' Hill. Slate around the brass spiral, warmer stone in the inhabited streets.
  `vec2 slope = vec2((p.x+.37)*.91,(p.y+3.6)*.78);
  float ring = abs(length(slope)-9.0-.42*sin(atan(slope.y,slope.x+.001)*2.+.2));
  float street = 1.-smoothstep(-.12,.21,min(${districtEdge(3,'lane')},ring-.55));
  float courtyard = ${districtEdge(3,'yard')};
  float garden = 1.-smoothstep(-.14,.23,${districtEdge(3,'garden')});
  float contour = terrainRows((y+.16*broad)*1.13+p.x*.025);
  float pockets = smoothstep(.09,.49,broad+.10*grain);
  vec3 grove = mix(vec3(.085,.125,.109),vec3(.139,.177,.138),pockets)
    *(.88+.26*grain+.10*contour);
  vec3 greyStone = vec3(.172,.184,.190)*(.88+.29*grain-.19*stoneJoints(p*1.65));
  vec3 setts = vec3(.375,.316,.247)*(.83+.38*grain-.27*stoneJoints(p*vec2(1.9,2.45)));
  float yard = 1.-smoothstep(-.11,.18,courtyard);
  float yardRim = smoothstep(-.44,-.18,courtyard);
  land = mix(land,grove,garden);
  land = mix(land,greyStone,street);
  land = mix(land,setts*(1.-.26*yardRim),yard);
  float gravel = (1.-smoothstep(1.7,3.25,length((p-vec2(.15,-5.4))*vec2(1.,.95))))*smoothstep(1.40,3.10,y);
  land = mix(land,greyStone*.61,gravel);`,
  // Cloud Bridge. Worked paddocks and stone courts distinguish the lower and upper crofts.
  `float field = 1.-smoothstep(-.22,.26,${districtEdge(4,'garden')});
  float courts = ${districtEdge(4,'yard')};
  float walk = 1.-smoothstep(-.14,.24,${districtEdge(4,'lane')});
  float rows = terrainRows((p.x+.18*p.y)*1.15+broad*.17);
  vec3 grassRows = mix(vec3(.137,.177,.100),vec3(.224,.244,.142),rows)*(.83+.36*grain);
  vec3 hardpack = vec3(.343,.294,.218)*(.86+.31*grain-.16*stoneJoints(p*1.93));
  vec3 grit = vec3(.268,.258,.209)*(.85+.34*grain);
  land = mix(land,grassRows,field);
  land = mix(land,grit,walk);
  land = mix(land,hardpack*(1.-.30*smoothstep(-.43,-.18,courts)),1.-smoothstep(-.13,.24,courts));
  land = mix(land,vec3(.192,.225,.231)*(.81+.42*grain),plot ? .84 : 0.);`,
  // High Glassworks. Kiln aprons, loading bays and the circulation across all three tiers.
  `float court = ${districtEdge(5,'yard')};
  float traffic = ${districtEdge(5,'lane')};
  float paving = stoneJoints(p*vec2(1.66,2.15));
  float cinder = terrainRows(p.x*1.25+p.y*.30+broad*.23);
  vec3 cobbles = vec3(.349,.312,.264)*(.82+.39*grain-.29*paving);
  vec3 ash = mix(vec3(.157,.157,.145),vec3(.221,.200,.176),.18*cinder+.82*broad)*(.89+.34*grain);
  land = mix(land,ash,1.-smoothstep(-.16,.25,traffic));
  land = mix(land,cobbles*(1.-.27*smoothstep(-.45,-.15,court)),1.-smoothstep(-.13,.22,court));`,
  // Crust collects in the worked pans. The dry bunds keep their limestone grain.
  `if (plot) land = vColor.rgb * (.89 + .30*grain + .09*terrainRows((p.x+p.y)*2.4));`,
  // Cut clay shows the potter's rake on flat yards and bedding in the hillsides.
  `float leftBank = length((p-vec2(-8.,-6.))*vec2(.136,.148));
   float rightBank = length((p-vec2(7.,-6.8))*vec2(.138,.132));
   float court = length((p-vec2(-2.5,6.7))*vec2(.19,.31));
   float beds = min(min(leftBank,rightBank),court);
   float edge = beds + (broad-.35)*.085;
   float westLane = abs(p.x+7.+1.45*sin(p.y*.24));
   float eastLane = abs(p.x-5.8-.95*sin(p.y*.38+.5));
   float lane = min(max(westLane,abs(p.y-.25)-7.4),max(eastLane,abs(p.y+.45)-7.1));
   float wash = min(lane,max(abs(p.y+7.1-.052*p.x*p.x),abs(p.x)-8.1));
   vec3 clay = mix(vec3(.43,.285,.17),vec3(.51,.38,.235),.50*grain+.5*broad);
   clay *= .91+.15*terrainRows(y*2.1+p.y*.25+broad*.40);
   vec3 brickYard = vec3(.342,.241,.167)*(.92+.23*grain-.36*stoneJoints(p*vec2(1.2,1.6)));
   land = mix(land,clay,1.-smoothstep(.91,1.12,edge));
   land = mix(land,brickYard,1.-smoothstep(.66,.74,edge));
   land = mix(land,clay*(.91+.21*grain),1.-smoothstep(.35,.74,wash+(broad-.35)*.24));`,
  // Windward Ridge. Lean winter turf at the foot, thinning into frost-split slate above.
  `float heath = smoothstep(1.4,6.2,y+(broad-.3)*4.2);
   vec3 moor = mix(vec3(.118,.176,.108),vec3(.225,.268,.158),smoothstep(.1,.5,broad))*(.80+.48*grain);
   vec3 talus = vec3(.205,.232,.258)*(.78+.52*grain);
   land = mix(moor,talus,heath);`,
] as const;

/** Distance from the ground point to a surveyed line. */
const lineDistance = (line: readonly (readonly number[])[]): string => line.slice(1).reduce((edge, [x, z], i) => {
  const point = (u: number, w: number) => `vec2(${u.toFixed(2)},${w.toFixed(2)})`;
  return `min(${edge},lineEdge(p,${point(line[i]![0]!, line[i]![1]!)},${point(x!, z!)}))`;
}, '100.');
const scarEdge = lineDistance(RIDGE_SCAR), slideEdge = lineDistance(RIDGE_SLIDE.lane);

/** Illustrate only geometry marked as terrain. Other pieces can share this material and its cached draw. */
export function illustrateInlandTerrain(material: THREE.Material, terrain: VillageTerrainSpec, chapter: number): void {
  rockContour(material, sunny(terrain.palette.rock, new THREE.Color()));
  const finish = chapter === 9 ? starwatchGround : inlandFinish[chapter - 1];
  if (!finish || typeof Image === 'undefined') return;
  const grain = terrainGrain(material), contour = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    contour.call(material, shader, renderer);
    shader.uniforms.uTerrainGrain = { value: grain };
    shader.uniforms.uTurf = { value: new THREE.Color(terrain.palette.grass) };
    shader.uniforms.uTurfAlt = { value: new THREE.Color(terrain.palette.grassAlt) };
    shader.uniforms.uStone = { value: new THREE.Color(terrain.palette.rock) };
    shader.uniforms.uWaterline = { value: terrain.water };
    terrainCoordinates(shader);
    // The ridge's surveyed lines are measured at the land's vertices: distance is as good as linear across one cell,
    // and measuring some forty segments at every pixel doubled the cost of a frame.
    if (chapter === 8) {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      varying vec2 vRidgeLines;
      float lineEdge(vec2 at, vec2 a, vec2 b) {
        vec2 along = b-a;
        return length(at-a-along*clamp(dot(at-a,along)/dot(along,along),0.,1.));
      }
`)
        .replace('#include <project_vertex>', `#include <project_vertex>
      vRidgeLines = vec2(100.);
      if (terrainSurface > .5) { vec2 p = vTerrainPosition.xz; vRidgeLines = vec2(${scarEdge},${slideEdge}); }`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRidgeLines;');
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uTerrainGrain;
      uniform vec3 uTurf, uTurfAlt, uStone;
      uniform float uWaterline;
      float terrainRows(float phase) {
        float ridge = smoothstep(-.48,.64,cos(phase*6.283185));
        return mix(ridge,.5,smoothstep(.14,.52,fwidth(phase)));
      }
      float stoneJoints(vec2 uv) {
        uv.x += .5*mod(floor(uv.y),2.);
        vec2 px=max(fwidth(uv),vec2(.006)), joints=abs(fract(uv)-.5);
        float mortar=max(smoothstep(.44-px.x,.50,joints.x),smoothstep(.44-px.y,.50,joints.y));
        return mortar*(1.-smoothstep(.18,.54,max(px.x,px.y)));
      }
      float yardEdge(vec2 fromCentre, vec2 halfSize) {
        vec2 d = abs(fromCentre)-halfSize;
        return max(max(d.x,d.y),(d.x+d.y+.60)*.7071);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (vTerrainSurface > .5 && vTerrainSurface < 5.5) {
          vec2 p = vTerrainPosition.xz;
          float y = vTerrainPosition.y;
          bool plot = vTerrainSurface > 1.5 && vTerrainSurface < 2.5;
          bool bank = vTerrainSurface > 2.5;
          bool cliff = vTerrainSurface > 3.5 && vTerrainSurface < 4.5;
          float broad = texture2D(uTerrainGrain,p*.105+vec2(.19,.37)).g;
          float stone = cliff ? 1. : smoothstep(.48,1.17,vGrade+(broad-.24)*.56);
          vec2 shale = vec2(dot(p,vec2(.83,.56)),y*1.66);
          vec2 grainUv = mix(mat2(.75,.66,-.66,.75)*p*.82,shale*vec2(.56,.66),stone);
          float grain = texture2D(uTerrainGrain,grainUv).g;
          vec3 land = mix(uTurf,uTurfAlt,smoothstep(.05,.42,broad))*(.78+.56*grain);
          if (!bank) { ${finish} }
          float seam = terrainRows(y*1.49 + p.x*.18 + p.y*.11 + broad*.95);
          float seamContrast = ${chapter === 2 ? '.25' : chapter === 4 ? '.57' : chapter === 8 ? '.16' : '1.'};
          vec3 rock = (cliff ? vColor.rgb*.79 : uStone)*(.86+.31*grain+.20*(seam-.5)*seamContrast);
          land = mix(land,rock,stone);
          if (bank && !cliff) {
            float strata = smoothstep(.60,1.52,y-uWaterline);
            land = vColor.rgb*(.77+.41*grain+.13*broad)*mix(1.,.91+.24*(seam-.5)*seamContrast,strata);
          }
          ${chapter === 2 ? `
          if (bank) {
            float turf = 1.-smoothstep(.012,.095,distance(vColor.rgb,uTurf));
            vec3 meadow = mix(uTurf,uTurfAlt,smoothstep(.05,.42,broad))*(.78+.56*grain);
            land = mix(land,meadow,turf);
            float damp = 1.-smoothstep(.19,.88,y-uWaterline);
            land = mix(land,vec3(.26,.239,.200)*(.86+.29*grain),damp*.40);
          }
          ` : ''}
          ${chapter === 6 ? `
          if (!bank) {
            vec2 normal = vec2(${SALTMERE_DIKE.normal.map(n => n.toFixed(5)).join(',')});
            vec2 delta = p - vec2(${SALTMERE_DIKE.origin.map(n => n.toFixed(5)).join(',')});
            float crossDike = abs(dot(delta,normal));
            float along = dot(delta,vec2(-normal.y,normal.x));
            float toe = ${SALTMERE_DIKE.toe.toFixed(2)};
            float crest = ${SALTMERE_DIKE.halfWidth.toFixed(2)};
            vec3 grass = mix(uTurf,uTurfAlt,broad)*(.86+.38*grain);
            vec3 blocks = vec3(.30,.277,.226)*(.91+.26*grain-.27*stoneJoints(vec2(along*1.7,y*3.7)));
            vec3 path = vec3(.46,.402,.312)*(.89+.29*grain-.16*stoneJoints(vec2(along*1.4,dot(delta,normal)*2.1)));
            vec3 embankment = mix(path,blocks,smoothstep(crest-.13,crest+.06,crossDike));
            embankment = mix(embankment,grass,smoothstep(toe-.45,toe-.10,crossDike));
            land = mix(embankment,land,smoothstep(toe-.04,toe+.06,crossDike));
          }
          ` : ''}
          ${chapter === 7 ? `
          float dry = smoothstep(.15,1.08,y-uWaterline+.15*(broad-.35));
          vec3 beach = vec3(.49,.397,.286)*(.92+.25*grain);
          land = mix(beach,land,dry);
          ` : ''}
          ${chapter === 8 ? `
          if (!bank) {
            // Slate splits along beds that dip with the wedge; each face takes the light as one plane.
            vec3 facet = normalize(cross(dFdx(vTerrainPosition),dFdy(vTerrainPosition)));
            float lit = smoothstep(-.35,.80,dot(facet,vec3(-.66,.42,.62)));
            float beds = terrainRows((y*.86+p.x*.52-p.y*.18+broad*1.7+grain*.35)*.62);
            float bare = smoothstep(.45,.95,vGrade);
            land *= mix(1.,mix(.50,1.42,lit)*(.90+.15*beds),bare);
            // Chalk swept bare along the run; the slide's own lane is scoured to dark slate between pale banks.
            float ragged = (broad-.32)*1.5+(grain-.3)*.5;
            float scar = 1.-smoothstep(.95,1.5,vRidgeLines.x+ragged*.8);
            float lane = vRidgeLines.y;
            float fan = smoothstep(4.6,11.,p.y);
            float banks = (1.-smoothstep(1.5+1.5*fan,2.1+2.3*fan,lane+ragged*1.2))*smoothstep(-1.9,-.3,p.y);
            float scoured = (1.-smoothstep(.85+.8*fan,1.15+1.1*fan,lane+ragged*.5))*(1.-smoothstep(10.2,11.6,p.y+ragged));
            vec3 chalk = vec3(.60,.62,.63)*(.80+.42*grain);
            vec3 snow = mix(vec3(.60,.71,.84),vec3(.90,.94,.97),smoothstep(.1,.5,grain+.3*broad));
            land = mix(land,chalk,scar*.92);
            // Snow lies deep above the working slope, clings to steep rock near the teeth and drifts on every ledge.
            float couloir = texture2D(uTerrainGrain,vec2(p.x*.23+p.y*.05,y*.021)).g;
            float hold = mix(1.0,2.3,smoothstep(10.,18.,y))+1.9*smoothstep(17.,24.,y)+3.4*(couloir-.33);
            float cover = smoothstep(11.4,14.6,y+(broad-.32)*4.+grain*.3)*(1.-smoothstep(hold-.3,hold+.35,vGrade+ragged*.7));
// Old snow lies on the slope in broad clean patches, each with a firm edge and a blue rim where it thins.
            float field = texture2D(uTerrainGrain,p*.064+vec2(.31,.77),3.9).g-.045*smoothstep(.35,.85,vGrade);
            float rim = max(fwidth(field)*.8,.0016);
            float level = .224;
            float drift = smoothstep(level-rim,level+rim,field)*(1.-smoothstep(.80,.98,vGrade))*smoothstep(2.2,4.4,y)*(1.-smoothstep(.02,.45,scar));
            snow = mix(snow,vec3(.70,.80,.90)*(.92+.2*grain),drift*(1.-cover)*(1.-smoothstep(level,level+.018,field)));
            snow *= mix(vec3(.62,.74,.92),vec3(1.05),lit);
            land = mix(land,snow,max(max(cover,drift*.92),banks*.94*(1.-smoothstep(12.2,13.2,p.y+ragged))));
            land = mix(land,vec3(.17,.215,.262)*(.80+.55*grain),scoured*.94);
          }
          ` : ''}
          ${chapter === 1 ? `
          if (vTerrainSurface > 4.5) {
            vec3 face = cross(dFdx(vTerrainPosition),dFdy(vTerrainPosition));
            float along = abs(face.x)>abs(face.z) ? p.y : p.x;
            float joints = stoneJoints(vec2(along*2.45,y*4.4));
            float coping = smoothstep(.72,.85,y-uWaterline);
            vec3 masonry = mix(vec3(.275,.240,.183),vec3(.48,.422,.322),coping);
            land = masonry*(.86+.33*grain-.27*joints);
          }
          ` : ''}
          ${chapter === 4 ? `
          if (!bank) {
            float drift = .36*sin(p.y*.32)+.65*(broad-.25);
            float hollow = 1.-smoothstep(.40,2.38,abs(p.x+.31+drift));
            float ends = smoothstep(-13.6,-8.4,p.y)*(1.-smoothstep(7.4,13.3,p.y+drift));
            float wisps = .50+.42*broad+.08*sin(p.y*.47+p.x*.73+broad*3.4);
            float mist = hollow*ends*(1.-smoothstep(-.85,.04,y))*wisps;
            land = mix(land,vec3(.282,.341,.367),mist);
          }
          ` : ''}
          float wet = 1.-smoothstep(.04,.48,y-uWaterline);
          diffuseColor.rgb = land*(1.-wet*.19);
        }`);
  };
  material.customProgramCacheKey = () => `inland-terrain-${chapter}`;
}

const inlandPalettes: readonly (readonly [number, number, number, number, number])[] = [
  [0x788551, 0x88965b, 0x9c8f73, 0xc5b693, 0x786f5e],
  [0x748653, 0x929c58, 0x8d7b62, 0xc2ae83, 0x736854],
  [0x657567, 0x7c8a6e, 0x656e6d, 0xc0b292, 0x777364],
  [0x82917a, 0xa8ae8d, 0x8e8b7d, 0xb6b39e, 0x716e63],
  [0x5f665e, 0x787770, 0x6d6661, 0xb0a292, 0x5e5550],
];

export function villageSurfacePalette(palette: TerrainPalette, chapter: number): TerrainPalette {
  if (chapter === 0) return { ...palette, grass: 0x82a397, grassAlt: 0x82a397, cliff: 0x626f74, rock: 0x869492, shore: 0xe4c899 };
  const inland = inlandPalettes[chapter - 1];
  if (!inland) return palette;
  const [grass, grassAlt, rock, shore, cliff] = inland;
  return { ...palette, grass, grassAlt, rock, shore, cliff };
}

/** The ground colour of a land cell's top, so level dressing beside it can continue the same ground. */
export function landFaceColour(terrain: VillageTerrain, column: number, row: number, target: THREE.Color): THREE.Color {
  const stride = terrain.columns + 1, h = terrain.heights;
  const corners = [h[row * stride + column]!, h[row * stride + column + 1]!, h[(row + 1) * stride + column + 1]!, h[(row + 1) * stride + column]!];
  return target.setHex(groundColor(terrain, column, row, corners));
}

/**
 * One flat-shaded geometry per landform: land triangles following `cellDiagonal`,
 * water sheets in holes, and cliff skirts wherever land or water meets the void.
 */
export function villageTerrainGeometry(source: VillageTerrain | VillageTerrainSpec, detail: VillageTerrainDetail = 'full', continuousSea = false): THREE.BufferGeometry {
  const spec = 'spec' in source ? source.spec : source;
  const terrain = detail === 'overview' ? compileTerrain(spec, OVERVIEW_CELLS) : 'spec' in source ? source : compileTerrain(spec);
  const { columns, rows, originX, originZ, cellWidth, cellDepth, heights } = terrain;
  const stride = columns + 1;
  const sink: Sink = { positions: [], colors: [] };
  const landFaces:LandFace[]=[];
  const skirtStarts = new Set<number>();
  const vertex = (column: number, row: number, y = heights[row * stride + column]!): [number, number, number] =>
    [originX + column * cellWidth, y, originZ + row * cellDepth];
  const kind = (column: number, row: number) => column < 0 || row < 0 || column >= columns || row >= rows ? 'void' : terrain.cells[row * columns + column]!;
  const skirtBottom = spec.base - spec.skirtDepth;
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const cell = kind(column, row);
    if (cell === 'void') continue;
    const corners = [heights[row * stride + column]!, heights[row * stride + column + 1]!, heights[(row + 1) * stride + column + 1]!, heights[(row + 1) * stride + column]!];
    if (cell === 'land') {
      landFaces.push({row,column,start:sink.positions.length/3});
      // With a rock contour the shader draws rock where the slope's own grade crosses ROCK_GRADE, so the
      // cell keeps its ground colour; otherwise a steep cell is rock as a whole.
      const color = spec.rockContour ? groundColor(terrain, column, row, corners) : faceColor(terrain, column, row, corners);
      const v00 = vertex(column, row), v10 = vertex(column + 1, row), v01 = vertex(column, row + 1), v11 = vertex(column + 1, row + 1);
      if (cellDiagonal(column, row) === 'main') { face(sink, color, v00, v11, v10); face(sink, color, v00, v01, v11); }
      else { face(sink, color, v00, v01, v10); face(sink, color, v10, v01, v11); }
    } else if (!continuousSea) {
      const w = spec.water;
      face(sink, spec.palette.water, vertex(column, row, w), vertex(column + 1, row + 1, w), vertex(column + 1, row, w));
      face(sink, spec.palette.water, vertex(column, row, w), vertex(column, row + 1, w), vertex(column + 1, row + 1, w));
    }
    // Skirts: each side whose neighbour is lower ground kind (land → water/void, water → void).
    const sides: readonly { neighbour: 'void' | 'land' | 'water'; a: [number, number]; b: [number, number] }[] = [
      { neighbour: kind(column, row - 1), a: [column + 1, row], b: [column, row] },
      { neighbour: kind(column + 1, row), a: [column + 1, row + 1], b: [column + 1, row] },
      { neighbour: kind(column, row + 1), a: [column, row + 1], b: [column + 1, row + 1] },
      { neighbour: kind(column - 1, row), a: [column, row], b: [column, row + 1] },
    ];
    for (const side of sides) {
      if (side.neighbour === cell || (cell === 'water' && side.neighbour === 'land')) continue;
      const top = cell === 'water' ? spec.water : undefined;
      const bottom = side.neighbour === 'void' ? skirtBottom : spec.water - 0.5;
      const a = vertex(side.a[0], side.a[1], top), b = vertex(side.b[0], side.b[1], top);
      // Straight down into the sea. A foot leaning inward opened a wedge at every outside corner, where
      // neighbouring walls lean different ways, and the backdrop showed through as a dark spike.
      const lean = 0;
      const inward = [-(b[2] - a[2]), b[0] - a[0]] as const; const length = Math.hypot(inward[0], inward[1]) || 1;
      const foot = (p: [number, number, number]): [number, number, number] => [p[0] - inward[0] / length * lean, bottom, p[2] - inward[1] / length * lean];
      const color = side.neighbour === 'void' ? spec.palette.cliff : spec.palette.rock;
      // Wound to face the lower side. The village material is single-sided: a wall facing into its own
      // land is culled from outside, and the lagoon showed through the island wherever no beach hid it.
      if (spec.rockContour) {
        const start = sink.positions.length / 3;
        skirtStarts.add(start); skirtStarts.add(start + 3);
      }
      face(sink, color, a, foot(b), b); face(sink, color, a, foot(a), foot(b));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sink.positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sink.colors, 3));
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  let result:THREE.BufferGeometry=geometry;
  try{
    if(spec.mergeFlatLand)result=mergeFlatLand(geometry,terrain,landFaces);
    if(detail==='full'&&spec.mergePaintedFlatLand){const painted=mergePaintedFlatLand(geometry,result,terrain,landFaces);if(painted!==result&&result!==geometry)result.dispose();result=painted;}
  }catch(error){if(result!==geometry)result.dispose();geometry.dispose();throw error;}
  const removed=new Set<number>(),replaced=new Map<number,number>();
  for(const run of result.userData.flatLandRuns??[]){replaced.set(run.sourceStarts[0],2);for(const at of run.sourceStarts.slice(1))removed.add(at);}
  for(const rect of result.userData.paintedLandRectangles??[]){replaced.set(rect.sourceStarts[0],rect.triangleCount);for(const at of rect.sourceStarts.slice(1))removed.add(at);}
  const landStarts = new Map<number, number>();
  for (const { row, column, start } of landFaces) {
    const surface = terrain.paint[row * columns + column] ? TERRAIN_SURFACE.plot : TERRAIN_SURFACE.turf;
    landStarts.set(start, surface); landStarts.set(start + 3, surface);
  }
  const land: number[] = [], surface = new Uint8Array(result.getAttribute('position').count);
  let output = 0;
  for (let i = 0; i < geometry.getAttribute('position').count;) {
    if (removed.has(i)) { i += 6; continue; }
    const replacement = replaced.get(i);
    const top = landStarts.get(i);
    const type = top ?? (skirtStarts.has(i) ? TERRAIN_SURFACE.cliff : 0);
    const count = replacement ?? 1;
    if (type) surface.fill(type, output * 3, (output + count) * 3);
    for (let j = 0; top && j < count; j++) land.push(output + j);
    output += count;
    i += replacement !== undefined ? 6 : 3;
  }
  if (output * 3 !== surface.length) throw new Error('Terrain ownership lineage mismatch');
  terrainOwnership.set(result, { terrain, land: Object.freeze(land), prefixVertices: output * 3 });
  if (spec.rockContour) {
    result.setAttribute('grade', new THREE.Float32BufferAttribute(slopeGrades(result, terrain, land), 1));
    result.setAttribute('terrainSurface', new THREE.BufferAttribute(surface, 1));
  }
  if (spec.beachWidth || spec.smoothLandNormals) {
    // Adjacent land triangles share the slope of the height field. Skirts retain
    // their outward normals, and the collision mesh remains the exact land surface.
    const pos = result.getAttribute('position'), normals = result.getAttribute('normal');
    const n = new THREE.Vector3();
    for (const tri of land) {
      const first = tri * 3, height = pos.getY(first);
      // A merged flat strip can run across the meadow. A bank normal at one end must not shade the entire strip.
      if (spec.smoothLandNormals && pos.getY(first + 1) === height && pos.getY(first + 2) === height) continue;
      for (let i = first; i < first + 3; i++) {
        const c = Math.round((pos.getX(i) - originX) / cellWidth), r = Math.round((pos.getZ(i) - originZ) / cellDepth);
        const left = Math.max(0,c-1), right = Math.min(columns,c+1), back = Math.max(0,r-1), front = Math.min(rows,r+1);
        const dx = (heights[r*stride+right]! - heights[r*stride+left]!) / ((right-left)*cellWidth);
        const dz = (heights[front*stride+c]! - heights[back*stride+c]!) / ((front-back)*cellDepth);
        n.set(-dx,1,-dz).normalize();
        normals.setXYZ(i,n.x,n.y,n.z);
      }
    }
  }
  if(result!==geometry)geometry.dispose();return result;
}

/**
 * Per-vertex grade for every sloped, unpainted land triangle; 0 elsewhere (level or painted land, cliffs).
 * Each triangle owns its vertices, so a level cell beside a slope stays ground right up to its rim.
 */
function slopeGrades(geometry:THREE.BufferGeometry,terrain:VillageTerrain,land:readonly number[]):Float32Array{
  const p=geometry.getAttribute('position'),out=new Float32Array(p.count);
  const column=(x:number)=>Math.round((x-terrain.originX)/terrain.cellWidth),row=(z:number)=>Math.round((z-terrain.originZ)/terrain.cellDepth);
  for(const triangle of land){
    const ids=[0,1,2].map(j=>triangle*3+j),ys=ids.map(i=>p.getY(i));
    if(ys.every(y=>y===ys[0]))continue;
    const cx=ids.reduce((sum,i)=>sum+p.getX(i),0)/3,cz=ids.reduce((sum,i)=>sum+p.getZ(i),0)/3;
    const c=Math.floor((cx-terrain.originX)/terrain.cellWidth),r=Math.floor((cz-terrain.originZ)/terrain.cellDepth);
    if(terrain.paint[r*terrain.columns+c])continue;
    for(const i of ids)out[i]=grade(terrain,column(p.getX(i)),row(p.getZ(i)));
  }
  return out;
}

/** The caller owns the returned mesh's geometry; the material is borrowed. */
export function createVillageTerrain(source: VillageTerrain | VillageTerrainSpec, material: THREE.Material, detail: VillageTerrainDetail = 'full', continuousSea = false): THREE.Mesh {
  const mesh = new THREE.Mesh(villageTerrainGeometry(source, detail, continuousSea), material);
  mesh.name = detail === 'overview' ? 'village-terrain-overview' : 'village-terrain';
  mesh.receiveShadow = false;
  return mesh;
}

/** Constructor-only producer provenance. userData/upward normals cannot issue it. */
interface TerrainOwnership{readonly terrain:VillageTerrain;readonly land:readonly number[];readonly prefixVertices:number}
const terrainOwnership=new WeakMap<THREE.BufferGeometry,TerrainOwnership>();
const bakedTerrain=new WeakMap<THREE.Mesh,TerrainOwnership&{geometry:THREE.BufferGeometry;fields:Readonly<Record<string,Float32Array>>}>();
export function bindNativeTerrain(source:THREE.BufferGeometry,actual:THREE.Mesh):void{const proof=terrainOwnership.get(source);if(!proof||source.index||actual.geometry.index)throw new Error('Actual producer-owned nonindexed terrain required');const p=actual.geometry.getAttribute('position'),q=source.getAttribute('position');if(p.count<proof.prefixVertices)throw new Error('Baked terrain prefix is missing');for(let i=0;i<proof.prefixVertices;i++)for(let k=0;k<3;k++)if(p.getComponent(i,k)!==q.getComponent(i,k))throw new Error('Baked terrain prefix changed');bakedTerrain.set(actual,{...proof,geometry:actual.geometry,fields:Object.fromEntries(['position','normal','color'].map(name=>[name,new Float32Array(actual.geometry.getAttribute(name).array.slice(0,proof.prefixVertices*3))]))});}
export function nativeTerrainOwnership(actual:THREE.Mesh){const proof=bakedTerrain.get(actual);if(!proof||actual.geometry!==proof.geometry||actual.geometry.index)throw new Error('WorldScene actual baked terrain ownership missing');for(const[name,field]of Object.entries(proof.fields)){const p=actual.geometry.getAttribute(name);if(!p||p.itemSize!==3||p.count<proof.prefixVertices)throw new Error('Trusted actual land attribute missing');for(let i=0;i<field.length;i++)if(!Object.is(p.array[i],field[i]))throw new Error('Trusted actual land buffer mutated: '+name);}return{terrain:proof.terrain,land:proof.land,prefixVertices:proof.prefixVertices};}
