import { STAR } from '../world/starwatch-star';

const [x, z] = STAR.centre;
/**
 * Starwatch Terrace's ground, for the inland terrain shader. The pool floor is a chart: rings, bearings
 * and stars inlaid in dark stone. A pale promenade follows its ten sides and the garden begins behind the track.
 */
export const starwatchGround = `vec2 q = p-vec2(${x},${z});
   float bearing = atan(-q.y,q.x), r = length(q);
   float sector = mod(bearing-1.5707963+12.5663706,.62831853)-.31415927;
   float side = r*cos(sector)/.95105652, run = r*sin(sector);
   if (plot) {
     float px = length(fwidth(p));
     vec3 pool = mix(vec3(.040,.076,.128),vec3(.020,.040,.078),smoothstep(1.5,7.8,r))*(.92+.22*broad);
     float ring = 1.-smoothstep(.026,.026+px,min(abs(r-5.55),min(abs(r-7.02),abs(r-3.45))));
     float mark = abs(mod(bearing+12.5663706,.15707963)-.07853982)*r;
     ring = max(ring,(1.-smoothstep(.022,.022+px,mark))*step(6.80,r)*step(r,7.02));
     vec2 cell = floor(p*1.18), spark = fract(sin(vec2(dot(cell,vec2(12.99,78.23)),dot(cell,vec2(39.35,11.14))))*vec2(4375.85,2358.57));
     vec2 star = abs(fract(p*1.18)-.22-.56*spark);
     float size = .06+.12*spark.x*spark.x*spark.x;
     float shine = step(.42,spark.y)*(1.-smoothstep(size*.3,size+px*1.2,star.x+star.y+1.6*min(star.x,star.y)));
     pool = mix(pool,vec3(.44,.31,.13),.62*ring);
     land = mix(pool,vec3(.78,.80,.80),.9*shine);
   } else {
     float edge = side-${(STAR.pool+1).toFixed(2)};
     vec3 flags = vec3(.455,.420,.345)*(.88+.28*grain-.22*stoneJoints(vec2(run*.72,side*1.35)));
     float course = min(abs(side-9.72),abs(side-12.05));
     flags = mix(flags,vec3(.225,.245,.285)*(.92+.2*grain),1.-smoothstep(.09,.14,course));
     float meridian = max(abs(q.x)-.07,q.y+8.8);
     flags = mix(flags,vec3(.50,.34,.12),1.-smoothstep(-.01,.05,meridian));
     land *= .92+.18*terrainRows(side*.62);
     land = mix(land,flags,1.-smoothstep(12.14,12.24,side));
   }`;
