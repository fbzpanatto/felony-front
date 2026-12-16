import type { TownTile } from './town-pack';

export function gazeboTile(tile: TownTile) {
  return tile.i === 3 && tile.j === -3;
}

export function capivariTile(tile: TownTile) {
  return tile.i === 9 && tile.j === -10;
}

export function capivariGateMargin(x: number, z: number) {
  return Math.abs(x-4246.5) < 1 ? 1.65 - Math.abs(z+3597) : -Infinity;
}

export function chavesTile(tile: TownTile) {
  return tile.i === 4 && tile.j === -7;
}

export function domingosTile(tile: TownTile) {
  return tile.i === 2 && tile.j === -6;
}

const plazaStone = `
  float rim = min(radius-8.82,pathEdge);
  float aaPark = clamp(fwidth(rim),.015,.16);
  vec2 stoneUv = plaza * .28;
  vec2 stoneDx = dFdx(stoneUv), stoneDy = dFdy(stoneUv);
  if (rim < aaPark) {
    vec3 blocks = textureGrad(accessStone,stoneUv,stoneDx,stoneDy).rgb;
    vec2 bump = textureGrad(accessRelief,stoneUv,stoneDx,stoneDy).xy * 2. - 1.;
    float arc = atan(plaza.y,plaza.x+.0001) * .15915494;
    float course = floor(radius * 3.);
    float count = max(8.,floor((course+.5)*3.8));
    vec2 joint = abs(fract(vec2(radius*3.,arc*count+.5*mod(course,2.)))-.5);
    float mortar = smoothstep(.43-aaPark,.48+aaPark,max(joint.x,joint.y));
    float band = min(abs(radius-5.12),abs(radius-8.22));
    float border = max(1.-smoothstep(.115-aaPark,.115+aaPark,band),smoothstep(-.32-aaPark,-.32+aaPark,rim));
    float coveragePark = 1.-smoothstep(-aaPark,aaPark,rim);
    vec3 stoneColor = mix(vec3(.33,.274,.211),vec3(.094,.076,.067),border);
    stoneColor *= (.48 + blocks.g * 1.35) * (1. - .40*mortar*(1.-smoothstep(8.45,8.8,radius)));
    stoneColor *= .64 + .36*smoothstep(3.4,4.7,radius);
    diffuseColor.rgb = mix(diffuseColor.rgb,stoneColor,coveragePark);
    relief += bump * coveragePark * .32;
  }
`;

export const gazeboPaving = `
  vec2 plaza = vGround.xz - vec2(1439., -1116.);
  float radius = length(plaza);
  vec2 localPath = vec2(dot(plaza, vec2(.707107,-.707107)),dot(plaza,vec2(.707107,.707107)));
  float pathEdge = max(abs(localPath.x)-1.32, abs(localPath.y+12.)-5.);
  vec2 link = plaza - vec2(0.,7.);
  float run = clamp(dot(link,vec2(5.,5.))/50.,0.,1.);
  pathEdge = min(pathEdge,length(link-run*vec2(5.,5.))-1.48);
  pathEdge = min(pathEdge,max(abs(plaza.x+.5)-4.,abs(plaza.y-10.)-2.75));
  vec2 exitPath = plaza - vec2(5.,12.);
  float along = clamp(dot(exitPath,vec2(13.,6.))/205.,0.,1.);
  pathEdge = min(pathEdge,length(exitPath-along*vec2(13.,6.))-1.48);
${plazaStone}`;

export const chavesPaving = `
  vec2 plaza = vGround.xz - vec2(2004., -2474.);
  float radius = length(plaza);
  float across = max(abs(plaza.y)-1.5, abs(plaza.x-9.)-37.);
  float along = max(abs(plaza.x)-1.5, abs(plaza.y+.5)-15.);
  float pathEdge = min(across,along);
  pathEdge = min(pathEdge,max(abs(plaza.x-17.)-2.75,abs(plaza.y+.75)-6.25));
  pathEdge = min(pathEdge,max(abs(plaza.x-22.)-1.25,abs(plaza.y+2.)-1.65));
  pathEdge = min(pathEdge,max(abs(plaza.x-38.)-1.5,abs(plaza.y+2.)-2.));
${plazaStone}`;

export const domingosPaving = `
  vec2 plaza = (vGround.xz - vec2(1069., -2201.)) * 1.4;
  float radius = length(plaza);
  float pathEdge = 100.;
  for (int i = 0; i < 3; ++i) {
    vec2 endPoint = i == 0 ? vec2(10.,13.) : i == 1 ? vec2(-13.5,4.) : vec2(6.5,-11.);
    float t = clamp(dot(plaza,endPoint)/dot(endPoint,endPoint),0.,1.);
    pathEdge = min(pathEdge,length(plaza-t*endPoint)-1.45);
  }
${plazaStone}`;

export const lakePaving = `
  vec2 path = vGround.xz - vec2(4215.,-3597.);
  float edgePath = max(abs(path.y)-1.65,abs(path.x-16.)-16.3);
  edgePath = min(edgePath,max(abs(path.x-11.)-2.5,abs(path.y-8.)-2.));
  edgePath = min(edgePath,max(abs(path.x-11.5)-1.55,abs(path.y-3.5)-3.));
  edgePath = min(edgePath,max(abs(path.x-16.)-1.5,abs(path.y+2.)-1.65));
  edgePath = min(edgePath,max(abs(path.x-20.5)-1.35,abs(path.y)-2.8));
  edgePath = min(edgePath,max(abs(path.x-24.)-1.65,abs(path.y-3.)-3.));
  float widthPath = clamp(fwidth(edgePath),.015,.15);
  vec2 pathDx = dFdx(path)*.24, pathDy = dFdy(path)*.24;
  if (edgePath < widthPath) {
    vec3 cobbles = textureGrad(accessStone,path*.24,pathDx,pathDy).rgb;
    float onPath = 1.-smoothstep(-widthPath,widthPath,edgePath);
    diffuseColor.rgb = mix(diffuseColor.rgb,cobbles*vec3(.78,.71,.60)*(.58+.42*smoothstep(.0,.3,-edgePath)),onPath);
    relief += (textureGrad(accessRelief,path*.24,pathDx,pathDy).xy*2.-1.) * onPath*.3;
  }
`;

export const capivariReflection = `
  vec2 lakeOffset = waterPoint - vec2(4203.,-3597.);
  if(length(lakeOffset) < 140.) {
    vec3 eyeRay = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
    vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eyeRay, normal),viewMatrix);
    float angle = 1.-clamp(dot(eyeRay,normal),0.,1.);
    float fresnelLake = .09+.48*pow(angle,3.);
    vec2 jitter = waterSlope*8.;
    vec2 direction = ray.xz/max(.08,ray.y);
    direction += mix(vec2(-.0001),vec2(.0001),step(vec2(0.),direction));
    vec2 topHit = (vec2(7.9,8.7)-lakeOffset-jitter)/direction;
    vec2 bottomHit = (-vec2(7.9,8.7)-lakeOffset-jitter)/direction;
    vec2 enter = min(topHit,bottomHit), leave = max(topHit,bottomHit);
    float nearHit = max(enter.x,enter.y);
    float farHit = min(leave.x,leave.y);
    float roof = 8.4-.38*abs(lakeOffset.y+nearHit*direction.y);
    float stage = smoothstep(.0,.6,farHit-max(.4,nearHit))*(1.-smoothstep(roof-.5,roof+.5,nearHit));
    float shore = 1.-smoothstep(.05,.97,waterDepth);
    vec3 skyTint = vec3(.31,.48,.58);
    #ifdef USE_FOG
      skyTint *= clamp(fogColor*1.35,vec3(.06),vec3(1.));
    #endif
    vec3 reflectedLake = mix(skyTint,vec3(.034,.076,.048),shore*.82);
    vec2 face = lakeOffset + jitter + direction*nearHit;
    float timber = .5+.5*cos((face.x+face.y)*6.);
    float eave = smoothstep(roof-1.1,roof-.75,nearHit);
    vec3 building = mix(vec3(.21,.095,.038)*(.72+.28*timber),vec3(.024,.04,.055),eave);
    reflectedLake = mix(reflectedLake,building,stage*.79);
    vec3 baseLake = incidentWater/(1.+incidentWater*vec3(4.6,2.85,3.1));
    vec3 waterColor = mix(baseLake*vec3(.55,1.,1.05),reflectedLake,fresnelLake+.18*stage);
    float boat = min(length(lakeOffset-vec2(-18.,-2.)),min(length(lakeOffset-vec2(-13.,14.)),length(lakeOffset-vec2(-25.,8.))));
    float ring = boat + jitter.y*.27;
    float wake = (1.-smoothstep(.0,.1,abs(ring-1.47))) + .48*(1.-smoothstep(.0,.09,abs(ring-1.84)));
    waterColor *= .64+.36*smoothstep(.5,1.7,boat);
    waterColor += skyTint*wake*.22;
    outgoingLight = mix(waterColor,outgoingLight,smoothstep(110.,140.,length(lakeOffset)));
  }
`;
