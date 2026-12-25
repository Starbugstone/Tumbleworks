import type * as T from 'three';
/** A mirrored copy across z with its winding restored. */
export function reflected(g:T.BufferGeometry){const h=g.clone().scale(1,1,-1);if(h.index){const a=Array.from(h.index.array);for(let i=0;i<a.length;i+=3)[a[i+1],a[i+2]]=[a[i+2]!,a[i+1]!];h.setIndex(a);}else{for(const attr of Object.values(h.attributes))for(let i=0;i<attr.count;i+=3)for(let j=0;j<attr.itemSize;j++){const a=attr.array as Float32Array,k=(i+1)*attr.itemSize+j,l=(i+2)*attr.itemSize+j;[a[k],a[l]]=[a[l]!,a[k]!];}}h.computeVertexNormals();return h;}
