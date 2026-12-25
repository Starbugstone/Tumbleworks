import { Matrix4, Vector3 } from 'three';
import type { VillageStation } from './village-plan';
import { VillageCapture, type CaptureState } from './village-capture';
import { TerminalGuideBrake } from './village-terminal-guide';
import { VillageAdmissibilityError,VILLAGE_CONTACT,VILLAGE_HEAD,type VillageLedgerEntry,type VillageContactWitness } from './village-contact';
import { VillageTerminalPath } from './village-terminal-path';
export { VillageTerminalPath, type TerminalPad } from './village-terminal-path';
/** A straight, unbanked head and floor use exactly the retained capture law.
 * There is no no-slip impact, restored incoming energy or curved-path fallback.
 */
export class VillageTerminal {
  readonly path:VillageTerminalPath;
  readonly capture:VillageCapture;
  readonly guide:TerminalGuideBrake;
  readonly end:number;
  readonly length:number;
  readonly impulseLoss:number;
  readonly brakeWork:number;
  readonly physicalLedger:readonly VillageLedgerEntry[];
  private readonly state:CaptureState={distance:0,speed:0,spin:0,angle:0};
  distance=0;
  constructor(readonly station:VillageStation,readonly start:number,incomingSpeed:number,inertia:number) {
    this.path=new VillageTerminalPath(station);const pad=this.path.requirePad(),spec=station.terminalCapture!;
    const frame=new Matrix4();this.path.headPose(this.path.startDistance,frame);
    this.guide=TerminalGuideBrake.enrol(station.stop,frame,spec.availableStroke,spec.brakeForce);
    if(inertia!==1.4)throw new VillageAdmissibilityError(station.stop,'terminal-pad','unsupported-contact-geometry',inertia,1.4,'Planar capture needs a single flat floor');
    this.capture=new VillageCapture({incomingSpeed,headMass:spec.headMass,brakeForce:spec.brakeForce,
      downhillAcceleration:-9.81*pad.tangent[1],normalAcceleration:9.81*pad.normal[1],availableStroke:spec.availableStroke},
      {mass:spec.marbleMass,radius:.3,centralInertia:.4*spec.marbleMass*.3**2},VILLAGE_CONTACT,VILLAGE_HEAD,station.stop);
    this.end=start+this.capture.settledAt;this.length=this.capture.stroke;
    this.impulseLoss=this.capture.work.impact;this.brakeWork=this.capture.work.brake;
    const events=this.capture.events,w=this.capture.work;
    this.physicalLedger=Object.freeze([Object.freeze({stop:station.stop,phase:'terminal-capture',start,end:this.end,
      minimumNormal:Math.min(...events.map(e=>e.floorNormal)),maximumFrictionRatio:Math.max(...events.map(e=>Math.abs(e.floorFriction)/e.floorNormal)),
      minimumHeadReaction:Math.min(...events.map(e=>e.headReaction)),maximumBrake:Math.max(...events.map(e=>Math.abs(e.brake))),
      work:Object.freeze({gravity:w.gravity,brake:w.brake,slip:w.slip,impact:w.impact,drive:0})})]);
  }
  private seek(seconds:number):number {
    if(!Number.isFinite(seconds))throw new Error('Village time must be finite');
    this.capture.sample(Math.max(0,seconds-this.start),this.state);this.distance=this.state.distance;
    return this.path.startDistance+this.distance;
  }
  sample(seconds:number,target:Vector3,normal?:Vector3):void {this.path.at(this.seek(seconds),target,undefined,normal);}
  relativeAngle(seconds:number):number {this.seek(seconds);return this.state.angle;}
  contactWitness(seconds:number,target:VillageContactWitness):void {
    const event=this.capture.eventAt(Math.max(0,seconds-this.start));
    target.phase=event.kind;target.floorNormal=event.floorNormal;target.floorFriction=event.floorFriction;
    target.leadingReaction=event.headReaction;target.trailingReaction=0;target.brake=event.brake;
  }
  headPose(seconds:number,target:Matrix4):void {this.path.headPose(this.seek(seconds),target);}
}
