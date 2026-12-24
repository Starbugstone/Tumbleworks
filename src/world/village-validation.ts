// The authored-plan contract: ports, terrain feet, bearing seats and joins. Films and physical research share it.
import { connectorSupportFrames } from './village-plan';
import type { VillageBearingSeat, VillageConnector, VillagePlan, VillagePort, VillageVec3 } from './village-plan';
import { isVillageTrack, stationPorts, carrierContact } from '../view/machine-primitives';

const dot = (a: VillageVec3, b: VillageVec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const distance = (a: VillageVec3, b: VillageVec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function validateVillagePort(port: VillagePort): void {
  if (![...port.position, ...port.tangent, ...port.normal, port.width].every(Number.isFinite)
    || port.width < 0.8 || Math.abs(dot(port.tangent, port.tangent) - 1) > 1e-6
    || Math.abs(dot(port.normal, port.normal) - 1) > 1e-6 || Math.abs(dot(port.tangent, port.normal)) > 1e-6) {
    throw new Error('Invalid village port frame or width');
  }
}
export function assertVillagePortMatch(a: VillagePort, b: VillagePort): void {
  validateVillagePort(a); validateVillagePort(b);
  if (distance(a.position, b.position) > 1e-6 || distance(a.tangent, b.tangent) > 1e-6
    || distance(a.normal, b.normal) > 1e-6 || Math.abs(a.width - b.width) > 1e-6) {
    throw new Error('Village port position, frame or width mismatch');
  }
}
/** Structural validation precedes geometry allocation; failures never leak scene resources. */
/** Terrain feet name the owner's own explicit plank supports, strictly ascending. */
function validateFootIndices(feet: readonly number[] | undefined, allowed: readonly number[]): void {
  if (feet===undefined) return;
  if (!Array.isArray(feet)||feet.length===0) throw new Error('Invalid terrain feet');
  for(let k=0;k<feet.length;k++) if(!Object.hasOwn(feet,k)||!Number.isInteger(feet[k])||!allowed.includes(feet[k]!)||(k>0&&feet[k]!<=feet[k-1]!)) throw new Error('Invalid terrain feet');
}
function validateTerrainFeet(plan: VillagePlan, feet: readonly number[] | undefined, supports: readonly VillageVec3[] | undefined): void {
  if(feet===undefined)return;
  if(plan.profile!=='plank'||!supports)throw new Error('Invalid terrain feet');
  validateFootIndices(feet,Array.from({length:supports.length},(_,i)=>i));
  for(const i of feet){const p=supports[i];if(!Array.isArray(p)||p.length!==3||![0,1,2].every(k=>Object.hasOwn(p,k)&&Number.isFinite(p[k])))throw new Error('Invalid terrain feet support');}
}
function validateBearingSeats(plan: VillagePlan, seats: readonly VillageBearingSeat[] | undefined,
  supports: readonly VillageVec3[] | undefined, points: readonly VillagePort[] | undefined): void {
  if (seats === undefined) return;
  const bad = () => new Error('Invalid bearing seats');
  if (plan.profile !== 'plank' || !Array.isArray(supports) || !Array.isArray(points)
    || !Array.isArray(seats) || seats.length === 0) throw bad();
  for (let k = 0; k < seats.length; k++) {
    if (!Object.hasOwn(seats, k)) throw bad();
    const s = seats[k];
    if (!s || typeof s !== 'object' || Array.isArray(s)
      || !Object.hasOwn(s, 'support') || !Object.hasOwn(s, 'frame')
      || !Number.isInteger(s.support) || s.support < 0 || s.support >= supports.length
      || (k > 0 && s.support <= seats[k - 1]!.support)
      || !Number.isInteger(s.frame) || s.frame < 0 || s.frame >= points.length
      || (s.joint !== undefined && !(s.joint === 'entry' && s.frame === 0)
        && !(s.joint === 'exit' && s.frame === points.length - 1))) throw bad();
    const p = supports[s.support];
    if (!Object.hasOwn(supports, s.support) || !Array.isArray(p) || p.length !== 3
      || ![0, 1, 2].every(i => Object.hasOwn(p, i) && Number.isFinite(p[i]))) throw bad();
    if (!Object.hasOwn(points, s.frame)) throw bad();
  }
}

// Replace110's omit.some condition with this helper call at its existing site.
// Native support-graph proof is STILL required; data validation cannot prove an omitted pier redundant.
function validateOmittedAutomaticFrames(link: VillageConnector, defaults: readonly number[]): void {
  const omit = link.omitAutomaticFrames;
  if (omit === undefined) return;
  const bad = () => new Error('Invalid omitted automatic frames');
  if (link.supports !== undefined || !Array.isArray(omit) || omit.length === 0
    || omit.length >= defaults.length) throw bad();
  for (let k = 0; k < omit.length; k++) {
    if (!Object.hasOwn(omit, k)) throw bad();
    const i = omit[k]!;
    if (!Number.isInteger(i) || !defaults.includes(i)
      || (k > 0 && i <= omit[k - 1]!) || link.terrainFrameFeet?.includes(i)) throw bad();
  }
}

function validateFixedEnds(plan:VillagePlan,link:VillageConnector):void{
 const ends=link.fixedEnds;if(ends===undefined)return;
 if(plan.staticSupports!=='harbour-static-112'||plan.chapter!==0||plan.profile!=='plank'||link.from!==4||link.to!==3||!Array.isArray(ends)||ends.length!==2||!Object.hasOwn(ends,0)||!Object.hasOwn(ends,1)||ends[0]!=='source'||ends[1]!=='destination')throw Error('Invalid fixed material ends');
 for(const stop of[link.from,link.to]){const station=plan.stations.find(s=>s.stop===stop);if(!station||!isVillageTrack(station.mechanism))throw Error('Fixed material end is moving/absent');}
}
export function validateVillagePlan(plan: VillagePlan): void {
 if(plan.staticSupports!==undefined&&(plan.staticSupports!=='harbour-static-112'||plan.chapter!==0||plan.profile!=='plank'))throw Error('Invalid static support model');

  if (!['plank', 'terracotta', 'timber', 'twinrail', 'girder', 'steel', 'brine', 'stoneware'].includes(plan.profile)) throw new Error('Village requires an explicit track profile');
  if (!Number.isInteger(plan.chapter) || plan.chapter < 0) throw new Error('Invalid numeric chapter');
  if (plan.stations.length !== 10 || new Set(plan.stations.map(s => s.stop)).size !== 10) throw new Error('Village requires ten stable stops');
  const ordered = [...plan.stations].sort((a, b) => b.stop - a.stop);
  for (const [index, station] of ordered.entries()) {
    if (station.stop !== 9 - index) throw new Error('Invalid stable stop');
    validateVillagePort(station.entry); validateVillagePort(station.exit);
    validateTerrainFeet(plan, station.terrainFeet, station.supports);
    validateBearingSeats(plan,station.bearingSeats,station.supports,isVillageTrack(station.mechanism)?station.mechanism.points:undefined);
    if(station.supportIndices){
      const m=station.mechanism;
      if(!isVillageTrack(m)||station.supportIndices.length===0||new Set(station.supportIndices).size!==station.supportIndices.length
        ||station.supportIndices.some(i=>!Number.isInteger(i)||i<0||i>=m.points.length))throw new Error('Invalid explicit support frame indices');
    }
    if ('pivot' in station.mechanism) {
      const m = station.mechanism, contact = carrierContact(m);
      const delta: VillageVec3 = [contact[0] - m.pivot[0], contact[1] - m.pivot[1], contact[2] - m.pivot[2]];
      const axial = dot(delta, m.axis);
      const gap = Math.sqrt(Math.max(0, dot(delta, delta) - axial ** 2) + Math.max(0, Math.abs(axial) - 0.35) ** 2);
      if (gap < 0.39) throw new Error('Carrier shaft intersects marble contact');
    }
    const ports = stationPorts(station); assertVillagePortMatch(station.entry, ports.entry); assertVillagePortMatch(station.exit, ports.exit);
    if (!Number.isFinite(station.contact) || station.contact < station.start || station.contact > station.end) throw new Error('Invalid causal contact');
    if (!isVillageTrack(station.mechanism) && (station.contact <= station.start || station.contact >= station.end)) throw new Error('Carrier needs approach and departure dwell');
    const duration = station.end - station.start;
    if (!Number.isFinite(duration) || duration < 0.8 || duration > 4 || station.start < 0 || station.end > 23.8) throw new Error('Invalid contact window');
    const previous = ordered[index - 1];
    if (previous && (station.start < previous.end || station.start - previous.end > 2.5)) throw new Error('Invalid connector window');
    if (previous && station.start === previous.end && distance(previous.exit.position, station.entry.position) > 1e-6) throw new Error('Nonempty connector needs travel time');
  }
  if (ordered[0]!.contact > 2.5) throw new Error('First contact is late');
  if (plan.connectors.length !== 9) throw new Error('Village requires nine explicit connections');
  for (let index = 0; index < 9; index++) {
    const source = ordered[index]!, destination = ordered[index + 1]!;
    const links = plan.connectors.filter(link => link.from === source.stop && link.to === destination.stop);
    if (links.length !== 1) throw new Error('Missing or duplicate connection');
    const points = links[0]!.points;
    validateTerrainFeet(plan, links[0]!.terrainFeet, links[0]!.supports);
    validateBearingSeats(plan,links[0]!.bearingSeats,links[0]!.supports,points);
    const supportFrames=links[0]!.supportIndices??connectorSupportFrames(points);
    if(links[0]!.supportIndices!==undefined){if(links[0]!.supports!==undefined)throw new Error('Conflicting connector supports');validateFootIndices(supportFrames,points.map((_,i)=>i));}
    validateOmittedAutomaticFrames(links[0]!,supportFrames);validateFixedEnds(plan,links[0]!);
    const frameFeet=links[0]!.terrainFrameFeet;
    if(frameFeet!==undefined){if(plan.profile!=='plank'||links[0]!.supports!==undefined)throw new Error('Invalid terrain frame feet');validateFootIndices(frameFeet,supportFrames);}
    if (points.length < 2) throw new Error('Connection needs endpoint frames');
    points.forEach(validateVillagePort);
    assertVillagePortMatch(source.exit, points[0]!);
    assertVillagePortMatch(destination.entry, points[points.length - 1]!);
    for (let p = 1; p < points.length; p++) {
      if (Math.abs(points[p]!.width - points[p - 1]!.width) > 1e-6) throw new Error('Connector width mismatch');
    }
  }
}
