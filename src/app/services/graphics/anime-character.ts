import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { bindSceneInk } from './anime-light';
import { characterGeometry } from './character-seams';
import { characterBeam } from '../places/campos-town/town-headlights';
import { applyRailLights } from './rail-headlights';

const materials = new WeakMap<MeshStandardMaterial, MeshStandardMaterial>();
type SwitchLook = (anime: boolean) => void;
const scenes = new WeakMap<Object3D, Set<SwitchLook>>();

const characterLight = `
  if (inkActive) {
    float lightBand = smoothstep(.33, .67, inkExposure);
    float facing = saturate(dot(normal, geometryViewDir));
    float sideLight = dot(normal, mat3(viewMatrix) * inkSource.xyz);
    float rim = (1. - smoothstep(.08, .48, facing)) * smoothstep(.05, .52, sideLight);
    vec3 shadowTint = mix(vec3(.81,.87,1.), inkFill, .45);
    vec3 sunTint = mix(vec3(1.), inkKey, .34);
    outgoingLight *= mix(shadowTint, sunTint, lightBand);
    outgoingLight += diffuseColor.rgb * inkFill * (.027 + .016 * inkNight) * (1. - lightBand);
    vec3 bounce = mix(vec3(.36,.32,.27),vec3(.025,.028,.04),inkNight);
    outgoingLight += diffuseColor.rgb * bounce * (1. - lightBand);
    vec3 painted = diffuseColor.rgb * mix(shadowTint * .72, sunTint * 1.12, lightBand);
    outgoingLight = mix(outgoingLight, painted, .29 * (1. - inkNight));
    outgoingLight += inkKey * rim * inkSource.w * lightBand * .105;
  }
  #include <opaque_fragment>
`;

export function characterMaterial(original: MeshStandardMaterial, atlas: boolean): MeshStandardMaterial {
  const cached = materials.get(original);
  if (cached) return cached;
  const material = original.clone();
  material.customProgramCacheKey = () => (atlas ? 'animePassenger' : 'animeCharacter') + original.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    original.onBeforeCompile(shader, renderer);
    bindSceneInk(shader);
    if (atlas) {
      shader.vertexShader = 'attribute float cloth; varying float vCloth;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;');
      shader.fragmentShader = 'varying float vCloth;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `
          #include <map_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), .68 * vCloth);
        `);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', characterLight);
    applyRailLights(shader, characterBeam);
  };
  materials.set(original, material);
  return material;
}

export function bindCharacter(root: Object3D, model: Object3D, character: 'urban-man' | 'police-officer' | 'passengers'): void {
  const parts: SwitchLook[] = [];
  model.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const { material, geometry, receiveShadow } = mesh;
    const sewn = character === 'police-officer' ? geometry : characterGeometry(geometry, character === 'passengers');
    const ink = characterMaterial(material, sewn.hasAttribute('cloth'));
    parts.push(anime => {
      mesh.geometry = anime ? sewn : geometry;
      mesh.material = anime ? ink : material;
      mesh.receiveShadow = anime || receiveShadow;
    });
  });
  let active = false;
  const change = (anime: boolean) => {
    if (active === anime) return;
    active = anime;
    for (const part of parts) part(anime);
  };
  let members: Set<SwitchLook> | undefined;
  const attach = () => {
    if (!root.parent) return;
    members = scenes.get(root.parent) ?? new Set<SwitchLook>();
    members.add(change);
    scenes.set(root.parent, members);
  };
  root.addEventListener('added', attach);
  root.addEventListener('removed', () => {
    members?.delete(change);
    change(false);
  });
  attach();
}

export function setCharacterStyle(scene: Object3D, anime: boolean): void {
  const members = scenes.get(scene);
  if (members) for (const change of members) change(anime);
}
