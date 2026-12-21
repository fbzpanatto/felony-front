import * as T from 'three';
import { mountainPass } from './pass';
import { paintedAtlas } from '../../src/app/services/game/anime-player/paint';
import { eyelidShader } from '../../src/app/services/game/anime-player/eyelids';

export const night = {value:true};

declare const PORTRAIT: string;
declare const OUTFIT: string;

export async function inkMaterial(): Promise<T.ShaderMaterial> {
  const art = await paintedAtlas(PORTRAIT,OUTFIT);
  return new T.ShaderMaterial({
    uniforms: { night, art: { value: art } },
    vertexShader: `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      attribute vec3 color;
      varying float closure;
      varying vec3 dye, facing;
      varying vec2 coord;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        facing = normalMatrix * objectNormal;
        dye = color;
        coord = uv;
        closure = morphTargetInfluences[0];
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed,1.);
      }
    `,
    fragmentShader: `
      ${eyelidShader}
      varying vec3 dye, facing;
      varying vec2 coord;
      uniform sampler2D art;
      uniform bool night;
      void main(){
        vec3 n = normalize(facing);
        vec4 texel = eyelids(art,coord);
        vec3 color = texel.rgb * sRGBTransferOETF(vec4(dye,1.)).rgb;
        float beam = dot(n,normalize(vec3(-.6,.8,.62)));
        vec3 tint = mix(vec3(.69,.7,.77),vec3(.95,.935,.94),smoothstep(-.10,-.08,beam));
        tint = mix(tint,vec3(1.04,1.02,1.),smoothstep(.28,.305,beam));
        float edge = smoothstep(.63,.69,dot(n,normalize(vec3(.8,.35,-.55))));
        if (coord.x<.25 && coord.y<.25) {
          tint = mix(vec3(.79,.7,.68),vec3(1.0),smoothstep(-.05,.04,beam));
        }
        vec3 rgb = color*tint + vec3(.012,.01,.021)*(1.-max(beam,0.));
        if (night) {
          float key = dot(n,normalize(vec3(-.75,.49,.71)));
          float lit = smoothstep(-.025,.005,key);
          float halfTone = smoothstep(-.55,-.5,key);
          vec3 shadow = color * vec3(.39,.46,.69) + vec3(.035,.05,.085);
          vec3 warm = color * vec3(1.03,.97,.92) + vec3(.045,.025,.025);
          rgb = mix(shadow,warm,.23*halfTone+.77*lit);
          float bounce = smoothstep(.51,.55,dot(n,normalize(vec3(.92,.17,-.78))));
          float lamp = smoothstep(.51,.54,dot(n,normalize(vec3(-.87,.58,-.83))));
          rgb = mix(rgb,vec3(.5,.72,.99),bounce*.56);
          rgb = mix(rgb,vec3(1.,.78,.53),lamp*.66);
        } else {
          rgb = mix(rgb,vec3(1.,.83,.64),.43*edge);
        }
        vec2 tile = floor(coord*4.);
        float u = fract(coord.x*4.);
        bool jacket = tile.y==0. && tile.x==1. && abs(u-.25)>.086;
        bool accessory = (tile.y==0. && tile.x>=2.) || (tile.y==1. && tile.x==0.);
        if (jacket || accessory) {
          float gloss = dot(n,normalize(vec3(-.63,.49,.75)));
          float rim = 1.-max(n.z,0.);
          vec3 panel = vec3(.56,.68,.84)*(.16*smoothstep(.925,.96,gloss)+.26*pow(rim,3.));
          rgb = rgb*vec3(.84,.84,.85)+panel;
        }
        gl_FragColor = vec4(rgb,1.);
      }
    `,
  });
}

export class Studio {
  private readonly target = new T.WebGLRenderTarget(1,1,{ depthTexture: new T.DepthTexture(1,1) });
  private readonly camera = new T.OrthographicCamera(-1,1,1,-1,.1,5);
  private readonly backdrop = new T.Scene();
  private readonly screen = new T.Camera();
  private readonly renderer = new T.WebGLRenderer();
  private readonly uniforms = {
    night, pass: {value:mountainPass()},
    model: {value: this.target.texture}, depth: {value: this.target.depthTexture},
    size: {value:new T.Vector2()}, frame: {value:new T.Vector2()}, stroke: {value:1},
  };

  constructor() {
    this.renderer.setClearColor(0,0);
    const material = new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 coord;
        void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }
      `,
      fragmentShader: `
        varying vec2 coord;
        uniform sampler2D model, depth, pass;
        uniform bool night;
        uniform vec2 size, frame;
        uniform float stroke;
        void main(){
          vec2 p = (coord-.5)*vec2(size.x/size.y,1.);
          vec3 bg = mix(vec3(.82,.85,.85), vec3(.99,.975,.94), smoothstep(-.7,.43,p.y));
          if (night) {
            float aspect = size.x/size.y;
            vec2 uv = vec2(.5)+p*vec2(1./max(2.,aspect),1.);
            bg = texture2D(pass,uv).rgb;
            bg *= 1.-.36*dot(coord-.5,coord-.5);
          }
          vec2 foot = vec2(p.x, p.y+frame.x/frame.y)*frame.y;
          bg *= 1.-(night?.73:.21)*exp(-dot(foot*vec2(2.1,14.),foot*vec2(2.1,14.)));
          vec4 paint = texture2D(model,coord);
          float z = texture2D(depth,coord).r;
          float nearest = z;
          for(int i=0;i<8;i++){
            float a = float(i)*.78539816;
            vec2 offset = vec2(cos(a),sin(a))*stroke/size;
            nearest=min(nearest,texture2D(depth,coord+offset).r);
          }
          float contour = smoothstep(.011,.038,z-nearest);
          vec3 rgb = mix(bg,paint.rgb,paint.a);
          rgb = mix(rgb,vec3(.048,.044,.081),contour*.96);
          if (night) {
            float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
            rgb += (grain-.5)*.029;
          }
          gl_FragColor = vec4(rgb,1.);
        }
      `,
    });
    this.backdrop.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
    document.querySelector('main')!.append(this.renderer.domElement);
  }

  resize(width: number, height: number): void {
    this.target.setSize(width,height);
    this.uniforms.size.value.set(width,height);
    this.renderer.setSize(width,height,false);
  }

  draw(scene: T.Scene, angle: number, elevation: number, height: number, center: T.Vector3): void {
    const size = this.uniforms.size.value;
    const camera = this.camera;
    camera.top = height/2;
    camera.bottom = -camera.top;
    camera.right = camera.top*size.x/size.y;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    camera.position.set(Math.sin(angle)*2.5,elevation,Math.cos(angle)*2.5).add(center);
    camera.lookAt(center);
    this.uniforms.frame.value.set(center.y,height);
    this.uniforms.stroke.value = Math.max(1.1,size.y*.00245/Math.sqrt(height));
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene,camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.backdrop,this.screen);
  }
}
