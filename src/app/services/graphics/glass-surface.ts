import { MeshStandardMaterial } from 'three';

export const CENTRAL_OFFICE_GLASS = 'centralOfficeGlass';

export function centralOfficeGlassMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0x9aa69f, roughness: 0.27, metalness: 0.12, transparent: true, opacity: 0.13,
    depthWrite: false, envMapIntensity: 0.28,
  });
}

export const GLASS = 11;

export const GLASS_GLSL = /* glsl */`vec3 glassShade( vec3 base, vec3 n ) {
  vec3 viewDir = isOrthographic ? vec3( viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z )
    : normalize( cameraPosition + uWorldOrigin.xyz - vWallPos );
  float grazing = 1.0 - clamp( dot( n, viewDir ), 0.0, 1.0 );
  float grazing2 = grazing * grazing;
  float fresnel = 0.12 + 0.68 * grazing2 * grazing2 * grazing;
  float sky = smoothstep( -0.4, 0.45, reflect( -viewDir, n ).y );
  vec3 reflection = mix( vec3( 0.12, 0.15, 0.18 ), vec3( 0.34, 0.43, 0.53 ), sky );
  return mix( base, reflection, fresnel );
}`;
