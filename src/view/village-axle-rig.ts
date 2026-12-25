// Research only: the retained axle's native parts, splices and certificates for one machine.
import * as THREE from 'three';
import{axleSpliceGeometry,axleSpliceSource}from'./axle-splice';
import{AxleLand}from'./axle-ground';
import{AxleDrawBinding}from'./axle-draw';
import{axleParts}from'./axle-parts';
import{villageChannelGeometry}from'./machine-primitives';
import type{AxleStation}from'../world/axle-types';
import type{VillageRoute}from'../world/village-motion';
import{villagePort,type VillageConnector,type VillagePlan,type VillageStation}from'../world/village-plan';

export interface AxleHost{readonly plan:VillagePlan;readonly route:VillageRoute;readonly groups:readonly THREE.Group[];readonly staticSolids:readonly THREE.Group[]}
/** Watches one machine group being merged, so the axle's recorded tracks follow into the merged mesh. */
export interface AxleMerge{piece(mesh:THREE.Mesh,first:number,geometry:THREE.BufferGeometry,operator:THREE.Matrix4):void;ranges(actual:THREE.Mesh):void;fixed(actual:THREE.Mesh):void}

export class VillageAxleRig{
  private readonly land:AxleLand;
  private readonly draw=new Map<number,AxleDrawBinding>();
  private readonly neighbours=new Map<number,THREE.Mesh>();
  private readonly splices=new Map<VillageConnector,{source:THREE.Mesh;dock:'home'|'top'}>();
  private readonly trackRanges=new Map<THREE.Mesh,{mesh:THREE.Mesh;home:THREE.Group;first:number;count:number;position:Float32Array;normal:Float32Array;color:Float32Array;geometry:THREE.BufferGeometry;attributes:readonly THREE.BufferAttribute[];arrays:readonly object[];versions:readonly number[];counts:readonly number[];operator:THREE.Matrix4}>();
  private fixedSource?:{mesh:THREE.Mesh;binding:AxleDrawBinding};
  private nativeValidation?:Map<THREE.Mesh,{mesh:THREE.Mesh;geometry:THREE.BufferGeometry;first:number;count:number;toWorld:THREE.Matrix4}>;
  constructor(private readonly host:AxleHost,private readonly material:THREE.Material,nativeGround:THREE.Mesh){this.land=new AxleLand(nativeGround);}
  get size():number{return this.draw.size;}
  binding(stop:number):AxleDrawBinding|undefined{return this.draw.get(stop);}
  apply(seconds:number):void{for(const binding of this.draw.values())binding.apply(seconds);}
  dispose():void{this.draw.forEach(b=>b.dispose());this.draw.clear();}
  neighbour(stop:number,track:THREE.Mesh):void{this.neighbours.set(stop,track);}
  spliced(link:VillageConnector,source:THREE.Mesh,station:VillageStation):void{this.splices.set(link,{source,dock:link.to===station.stop?'home':'top'});}
  mover(id:string){for(const binding of this.draw.values())for(const mover of binding.physicalMovers)if(mover.id===id)return mover;return undefined;}
  inspection(stop:number){const b=this.draw.get(stop);if(!b)throw new Error('No actual axle binding');return b;}
  splice(link:VillageConnector,station:VillageStation){
    if(this.host.plan.profile!=='timber'||this.host.plan.staticSupports!==undefined)throw new Error('Selected axle splice requires the unchanged timber emitter');
    const binding=this.inspection(station.stop),motion=this.host.route.axleMotion(station.stop)!,deck=binding.parts.find(p=>p.id==='deck-channel');
    if(!deck||deck.body!=='carrier'||deck.frame!=='carrier-local')throw new Error('Actual owned deck source required');
    // Verify the canonical floor against its literal two-ring emitter before deriving the source ring.
    const expected=villageChannelGeometry([villagePort([-.8,0,0]),villagePort([.8,0,0])],'timber');
    try{for(const name of['position','normal']){const a=deck.render.getAttribute(name),b=expected.getAttribute(name);if(a.itemSize!==b.itemSize||a.count!==b.count||Array.from(a.array).some((v,i)=>!Object.is(v,b.array[i])))throw new Error('Changed actual deck emitter '+name);}if(Array.from(deck.render.index!.array).some((v,i)=>v!==expected.index!.array[i]))throw new Error('Changed actual deck index');}finally{expected.dispose();}
    const dock=link.to===station.stop?'home':'top',neighbour=this.neighbours.get(dock==='home'?station.stop+1:station.stop-1);if(!neighbour)throw new Error('Actual selected static track neighbour missing');
    const matrix=new THREE.Matrix4();motion.carrierPose(dock==='home'?motion.approach.start:motion.end,matrix);
    motion.work.phase='native-splice-source';motion.work.tick(160);return axleSpliceGeometry(link.points,{tick:n=>motion.work.tick(n),dock,deckLocal:deck.render.getAttribute('position')as THREE.BufferAttribute,deckEndRing:[0,1,2,3,4,5,6,7],matrix,neighbour,home:this.host.staticSolids[link.from]!,neighbourEnd:dock==='home'?'last':'first'});
  }
  /** Invocation-local, actual RANGE keys. Every distinct source/slice/frame is
   * deeply checked once in this synchronous gate; independent reads stay deep. */
  withNativeValidation<V>(run:()=>V):V{if(this.nativeValidation)throw Error('Nested native axle validation');this.nativeValidation=new Map();try{return run();}finally{this.nativeValidation=undefined;}}
  spliceInspection(link:VillageConnector,tick?:(n?:number)=>void){
    const actual=this.splices.get(link);if(!actual||!axleSpliceSource(actual.source.geometry,tick))throw new Error('Changed/unowned selected splice source');
    const native=(source:THREE.Mesh)=>{const checked=this.nativeValidation?.get(source);if(checked){tick?.(1);return checked;}const range=this.trackRanges.get(source);if(!range||range.mesh.parent!==range.home||range.mesh.geometry.index||range.mesh.matrixWorldNeedsUpdate)throw new Error('Changed/unbound actual axle track range');
      for(let owner:THREE.Object3D|null=range.mesh;owner;owner=owner.parent){if(!owner.visible||owner.matrixWorldNeedsUpdate)throw new Error('Hidden/dirty actual axle track ancestor');const local=owner.matrixAutoUpdate?new THREE.Matrix4().compose(owner.position,owner.quaternion,owner.scale):owner.matrix;if(local.elements.some((v,i)=>!Object.is(v,owner.matrix.elements[i])))throw new Error('Stale actual axle track manual/parent matrix');}
      const identity=new THREE.Matrix4();if(range.mesh.matrixWorld.elements.some((v,i)=>v!==identity.elements[i]))throw new Error('Selected track requires its actual fixed world frame');
      const p=range.mesh.geometry.getAttribute('position'),n=range.mesh.geometry.getAttribute('normal'),c=range.mesh.geometry.getAttribute('color');
      tick?.(3*range.count*3+range.count*3);if(range.mesh.geometry!==range.geometry||Object.keys(range.geometry.attributes).sort().join(',')!=='color,normal,position'||range.geometry.drawRange.start!==0||range.geometry.drawRange.count!==Infinity||!p||!n||!c||[p,n,c].some((a,i)=>a!==range.attributes[i]||a.array!==range.arrays[i]||a.version!==range.versions[i]||a.count!==range.counts[i])||[p,n,c].some(a=>a.itemSize!==3||a.normalized||range.first+range.count>a.count))throw new Error('Changed native axle track shape');
      for(const[a,b]of[[p,range.position],[n,range.normal],[c,range.color]]as const)for(let i=0;i<b.length;i++)if(!Object.is(a.array[range.first*3+i],b[i]))throw new Error('Changed actual native axle track stores');
      const expanded=source.geometry.index?source.geometry.toNonIndexed():source.geometry.clone();try{expanded.applyMatrix4(range.operator);for(const name of['position','normal','color']){const a=expanded.getAttribute(name),b=range.mesh.geometry.getAttribute(name);if(a.itemSize!==3||a.count!==range.count)throw new Error('Changed actual track source shape');for(let i=0;i<a.array.length;i++)if(!Object.is(a.array[i],b.array[range.first*3+i]))throw new Error('Changed actual track source/bake');}}finally{expanded.dispose();}
      const result={mesh:range.mesh,geometry:range.mesh.geometry,first:range.first,count:range.count,toWorld:range.mesh.matrixWorld.clone()};this.nativeValidation?.set(source,result);return result;};
    const neighbour=this.neighbours.get(actual.dock==='home'?link.from:link.to);if(!neighbour)throw new Error('Missing actual static neighbour');
    return{...actual,native:native(actual.source),neighbour:{source:neighbour,native:native(neighbour)}};
  }
  build(station:VillageStation):void{
    const motion=this.host.route.axleMotion(station.stop);if(!motion)throw new Error('Actual upstream prefix has not reached axle; never synthesize arrival');const connector=this.host.plan.connectors.find(l=>l.from===station.stop)!,next=this.host.plan.stations.find(s=>s.stop===station.stop-1)!,tracks=[connector.points,'points'in next.mechanism?next.mechanism.points:[]]as const,built=(()=>{motion.work.phase='native-spoke-construction';return axleParts(station as AxleStation,this.land,tracks,motion.camTemplate,(n=1)=>motion.work.tick(n),motion.journalConstruction);})(),binding=new AxleDrawBinding(station as AxleStation,built.parts,built.line,this.material,motion);this.draw.set(station.stop,binding);this.host.groups[station.stop]!.add(binding.carrier,binding.rotor,binding.weight);const fixed=new THREE.Mesh(binding.fixed,this.material);this.fixedSource={mesh:fixed,binding};this.host.staticSolids[station.stop]!.add(fixed);
  }
  merge(group:THREE.Group):AxleMerge{
    let axleBase:number|undefined;const axleTracks:{source:THREE.Mesh;first:number;piece:THREE.BufferGeometry;operator:THREE.Matrix4}[]=[];
    return{
      piece:(mesh,first,geometry,operator)=>{
        if(mesh===this.fixedSource?.mesh)axleBase=first;
        if([...this.neighbours.values()].includes(mesh)||[...this.splices.values()].some(s=>s.source===mesh))axleTracks.push({source:mesh,first,piece:geometry,operator});
      },
      ranges:actual=>{const merged=actual.geometry;
        for(const t of axleTracks)this.trackRanges.set(t.source,{mesh:actual,home:group,first:t.first,count:t.piece.getAttribute('position').count,position:new Float32Array(t.piece.getAttribute('position').array),normal:new Float32Array(t.piece.getAttribute('normal').array),color:new Float32Array(t.piece.getAttribute('color').array),geometry:merged,attributes:['position','normal','color'].map(n=>merged.getAttribute(n)as THREE.BufferAttribute),arrays:['position','normal','color'].map(n=>merged.getAttribute(n).array),versions:['position','normal','color'].map(n=>(merged.getAttribute(n)as THREE.BufferAttribute).version),counts:['position','normal','color'].map(n=>merged.getAttribute(n).count),operator:t.operator.clone()});
      },
      fixed:actual=>{if(axleBase!==undefined)this.fixedSource!.binding.rebindFixed(actual,axleBase);},
    };
  }
}
