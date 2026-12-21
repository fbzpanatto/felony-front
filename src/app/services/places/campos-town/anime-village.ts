export const alpineFacade = `
  if (camposAnime > 0.) {
    vec3 paint = diffuseColor.rgb;
    vec3 light = max(outgoingLight - totalEmissiveRadiance,vec3(0.));
    const vec3 luma = vec3(.2126,.7152,.0722);
    float value = dot(paint,luma);
    float sun = inkExposure;
    float wall = smoothstep(.69,.95,vWall.x);
    float warm = smoothstep(.018,.12,paint.r - paint.b);
    float glass = wall * facadePane(paint) * smoothstep(.12,.68,vHouse.y);
    vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
    vec3 viewRay = transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix);
    float alignment = dot(viewRay,inkSource.xyz);
    float plaster = wall * smoothstep(.12,.42,value);
    float timber = wall * warm * (1. - plaster);
    float along = mix(vHouse.z,vHouse.x,step(.5,vWall.z));
    float footprint = max(fwidth(along),fwidth(vHouse.y));
    float closeUp = 1. - smoothstep(.11,.43,footprint);
    float joinery = 1. - smoothstep(.041,.15,footprint);
    float storey = mod(vHouse.y + .12,3.2);
    float ledge = (1. - smoothstep(.06,.38,3.2-storey)) * smoothstep(.31,.73,vHouse.y);
    float shop = vWall.y * smoothstep(.0,1.6,vHouse.z) * (1. - smoothstep(2.8,3.5,vHouse.y));
    vec3 tint = mix(inkFill,vec3(1.15,1.03,.95) * mix(vec3(1.),inkKey,.24),sun);
    vec3 body = light * tint + paint * vec3(.10,.109,.127) * (1. - sun);
    body *= mix(vec3(1.),mix(vec3(.87,1.06,1.14),vec3(1.21,1.11,.92),vHouse.w),plaster);
    body *= mix(vec3(1.),vec3(1.23,.86,.72),timber);
    float grain = fract(4.7 * along + .19 * vHouse.y + vHouse.w);
    float board = smoothstep(.08,.23,grain) - smoothstep(.82,.98,grain);
    body *= 1. + timber * joinery * (.23 * board - .16);
    body *= 1. - plaster * ledge * (.12 + .17 * sun);
    float sill = 1. - smoothstep(.46,.53,vHouse.y);
    body *= 1. - .29 * wall * sill;
    float skyY = viewRay.y;
    vec2 pane = abs(fract(vec2(along * mix(1.18,.74,shop),storey * .91) + .5) - .5);
    float frame = (1. - smoothstep(.013,.046,min(pane.x,pane.y))) * joinery;
    vec3 windowSky = mix(vec3(.006,.015,.03),vec3(.027,.060,.108),smoothstep(-.04,.25,skyY)) * inkFill;
    if (glass > .01) {
      float edge = 1. - saturate(dot(normal,eye));
      float glint = smoothstep(.982,.999,alignment) * skyVisibility * inkSource.w;
      float opening = reflectedHorizon(viewRay,.022).y;
      glint *= opening;
      float cloud = cloudInk(viewRay,inkSun,inkMoon,inkNight) * opening;
      windowSky *= .64 + .36 * opening;
      windowSky += inkKey * (.078 * cloud + .24 * glint) * (.55 + .45 * closeUp);
      windowSky *= .82 + .71 * edge * edge;
    }
    body = mix(body,body * .52 + windowSky,glass);
    body *= 1. - glass * frame * .63;
    float roof = (1. - smoothstep(.42,.68,vWall.x)) * smoothstep(1.6,2.1,vHouse.y);
    float course = vHouse.y * 3.1;
    float row = fract(course);
    float column = along * 2.46 + .5 * mod(floor(course),2.) + vHouse.w;
    float grout = 1. - smoothstep(.026,.092,abs(fract(column + .5) - .5));
    float fired = fract(.618 * floor(column) + .371 * floor(course) + vHouse.w);
    float lip = smoothstep(.14,.22,row) - smoothstep(.23,.38,row);
    float seam = 1. - smoothstep(.06,.15,row);
    float pitched = smoothstep(.012,.08,vWall.x);
    vec3 tiles = light * mix(vec3(.65,.86,1.24),vec3(1.19,.88,.72),warm);
    tiles += mix(vec3(.004,.008,.016),vec3(.028,.008,.004),warm);
    tiles *= 1. + pitched * joinery * ((.13 + .22 * sun) * lip - .35 * seam - .19 * grout + .17 * (fired - .5));
    vec3 painted = mix(body,tiles,roof);
    vec3 dusk = light * mix(vec3(.78,.95,1.27),vec3(1.1,.96,.87),warm);
    dusk *= 1. - .18 * ledge * plaster - .32 * frame * glass;
    dusk += vec3(.022,.009,.003) * shop * plaster * uRooms * smoothstep(.4,2.7,vHouse.y);
    dusk += windowSky * glass * .095 * (1. - frame);
    outgoingLight = mix(light, mix(painted,dusk,inkNight), camposAnime) + totalEmissiveRadiance;
  }
`;

export const streetPaint = `
  if (camposAnime > 0.) {
    float stroke = smoothstep(-.08,.08,mottling + .24 * grit);
    float wheel = 1. - smoothstep(.045,.14,abs(lane - .22));
    vec3 slate = base * mix(vec3(.79,.89,1.08),vec3(.94,1.04,1.21),stroke);
    slate *= 1. + .28 * grit + .39 * repair - .12 * wheel + .13 * weathering;
    diffuseColor.rgb = mix(diffuseColor.rgb,slate,camposAnime * .80);
  }
`;
