// Research only: turns the harbour's recorded supports into one ordered static-support proof request.
import{isVillageTrack}from'./machine-primitives';import{bearingSeatDescriptor}from'./bearing-seat';
import{nativeComponent,bindStaticGround,type NativeRange}from'./static-support-native';
import{StaticProofPlan,type SealedStaticProof}from'./static-support-graph';
import{exactNumberScope}from'./support-exact';
import{HARBOUR_STATIC_GROUND,HARBOUR_RETAINED_POSTS}from'./harbour-static-ids';
import{trackId,type HarbourStaticConstruction,type HarbourSources}from'./harbour-static-construction';

export function*sealHarbourStatic(construction:HarbourStaticConstruction,{plan,home,land,posts,tracks,seats}:HarbourSources,publish:(ranges:readonly NativeRange[])=>void):Generator<unknown,SealedStaticProof,void>{const exact=exactNumberScope();const native=exact(()=>construction.native.finish());publish(native);yield 'seal:native';const by=new Map(native.map(r=>[r.id,r])),ground=bindStaticGround(land,home),graph=new StaticProofPlan(ground,home);for(const range of native)if(!range.id.startsWith('seat:')){graph.add(range);yield 'seal:body:'+range.id;}
 const expected=HARBOUR_STATIC_GROUND;if(posts.has('automatic-5-connector-frame-12')||posts.size!==34||HARBOUR_RETAINED_POSTS.some(id=>!posts.has(id)))throw Error('Wrong actual34 retained set');
 for(const post of posts.values()){if(post.id==='automatic-7-anchor')continue;graph.ground(post.id);if(seats.some(s=>s.post===post))continue;const floor=post.owner.kind==='anchor'?`station-${post.owner.station.stop}-floor`:post.owner.owner.kind==='station'&&!isVillageTrack(post.owner.owner.station.mechanism)?`station-${post.owner.owner.station.stop}-floor`:trackId(post.owner.owner);if(post.cap){graph.bond(post.id,'cap:'+post.id);graph.bond('cap:'+post.id,floor);}else graph.bond(post.id,floor);}
 for(const seat of seats){exact(()=>{const full=by.get('seat:'+seat.post.id)!,d=bearingSeatDescriptor(seat.mesh.geometry)!;for(let i=0;i<d.pads.length;i++){const pad=d.pads[i]!,id=`seat:${seat.post.id}:pad${i}`,part=nativeComponent(full,id,pad.first,pad.count);graph.add(part);graph.bond(id,seat.post.id);graph.roof(id,pad.source.owner,pad.roof.map(t=>t-pad.first/3),pad.source.triangle);}if(seat.spec.joint){const owners=new Set(d.pads.map(p=>p.source.owner));if(!owners.has('station-4')||!owners.has('connector-5-4'))throw Error('Joint seat does not support BOTH actual floors');}});yield 'seal:seat:'+seat.post.id;}
 // Only4→3 may enroll material continuation. Each closed proxy includes BOTH
 // real material end caps. Hidden caps remain proof-only, never added to render.
 const splice=plan.connectors.find(l=>l.from===4&&l.to===3);if(!splice?.fixedEnds||splice.fixedEnds.join(',')!=='source,destination')throw Error('Missing selected fixed splice declaration');
 graph.continuation('station-4','connector-4-3','end','start');graph.continuation('connector-4-3','station-3','end','start');
 const floors=[...tracks.keys(),'station-0-floor','station-1-floor'];const result=graph.seal(expected,floors);return result;}
