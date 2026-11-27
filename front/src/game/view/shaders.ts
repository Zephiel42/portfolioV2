// Shared GLSL of the voyage view and the patch that plugs it into three's lit materials.
//
// SKY FOG. Every object fades into the sky behind it, not into a flat fog colour: the fog colour is
// the baked sky cube sampled along the view ray at a blurred mip level (uFog.w), cross-faded between
// the two sector skies like the dome, plus the nebula's lightning flash. The amount is exponential
// squared in the distance to the camera (uFog.x, from the sector palette), and a smoothstep from
// uFog.y to uFog.z makes it fully opaque before the view distance, so objects emerge out of the
// nebula and never pop in. Additive effects fade to black instead (voyageFog alone).
// The planets are far beyond the fog, so a fogged rock in front of one would show as a pale sky-
// coloured hole in it: lit materials ray-trace the visible planets (BACKDROP_PARS, a sphere test per
// planet) and fade into the planet's lit, hazed tone where the ray meets one.
//
// patchLit() injects that fog into a MeshStandardMaterial, plus optional extras driven by the
// palette: a fresnel rim in the nebula colour, emissive "flecks" from a per-vertex aFleck attribute
// (mineral veins, wreck lights, station windows), blinking flecks per instance (gl_InstanceID),
// flickering flecks per light (derelict windows), and flecks glowing in their own albedo (the set
// pieces' crystals, runes and lights, each in its colour, from one material).
// Surface DETAIL (rocks, moons): a procedural rock texture computed in object space (so it sticks to
// each tumbling instance): a ridged value-noise height with ANALYTIC derivatives (no texture, no
// tangents, and no screen-space dFdx bump: that one shaded in 2x2 pixel blocks and broke the
// silhouettes into stair-steps). It darkens the albedo in crevices (a cavity term) and bumps the
// normal through the height's object-space gradient carried to view space. Up to four finer octaves
// of cracks fade in with the rock's size on screen (the noise cells per pixel), so a rock filling the
// view is not smooth clay, and a far one does not shimmer. The albedo is tinted per sector
// (uRockTint: teal-black rocks in the pink nebula, warm ones in the belt...).
// SUN RIM: an optional warm rim on the silhouette's sun side (the chase camera mostly faces the sun,
// so the rocks are backlit: this outlines them against the sky).
// SOLID fog (hazards, far rocks): no haze in the near half of the view, then a ramp that stops at
// SOLID_FOG_MAX: a distant rock keeps a dim, low-contrast version of its own light and shape, plus a
// fresnel rim in the sky's own colour, so it reads as a rock in the haze, never as a flat sky-coloured
// cut-out. It only melts fully into the sky over the last stretch of the fog range (it emerges from
// there; the view also scales it in).
// LIFT: a floor of self-light in the surface's own colour, so a dark side never renders pure black.
// The fog is applied before three's tone mapping, so the low path (straight to the screen) and the
// high path (HDR target, tone mapped in the composite) match.

import * as THREE from "three";

/** Uniforms shared by every material of the view (one object per GameView, updated once a frame). */
export interface VoyageUniforms {
    uSkyA: THREE.IUniform<THREE.Texture | null>;
    uSkyB: THREE.IUniform<THREE.Texture | null>;
    uSkyMix: THREE.IUniform<number>;
    /** x: exp2 density (1/u), y..z: distance range of the opaque cut-off (u), w: haze mip level. */
    uFog: THREE.IUniform<THREE.Vector4>;
    uFogTint: THREE.IUniform<THREE.Vector3>;
    /** Lightning flash added to the haze (linear RGB) and its direction (dome). */
    uFlash: THREE.IUniform<THREE.Vector3>;
    uFlashDir: THREE.IUniform<THREE.Vector3>;
    uRim: THREE.IUniform<THREE.Vector3>;
    uFleck: THREE.IUniform<THREE.Vector3>;
    /** Direction towards the sun (scenery lighting). */
    uSunDir: THREE.IUniform<THREE.Vector3>;
    uSunLight: THREE.IUniform<THREE.Vector3>;
    uTime: THREE.IUniform<number>;
    /** Planets behind the fog (BACKDROPS of them): xyz centre (world), w radius (0 = not drawn). */
    uPlanetGeo: THREE.IUniform<THREE.Vector4[]>;
    /** Their mean surface colour (linear RGB) and, in w, their current haze (planet shader uHaze). */
    uPlanetSurf: THREE.IUniform<THREE.Vector4[]>;
    /** Their atmosphere rim colour (linear RGB). */
    uPlanetAtmo: THREE.IUniform<THREE.Vector3[]>;
    /** Albedo multiplier of the detailed rock surfaces in this sector (linear RGB). */
    uRockTint: THREE.IUniform<THREE.Vector3>;
}

/** How many planets the fog can see as backdrops (Scenery fills them). */
export const BACKDROPS = 3;

export function createVoyageUniforms(): VoyageUniforms {
    return {
        uSkyA: { value: null },
        uSkyB: { value: null },
        uSkyMix: { value: 0 },
        uFog: { value: new THREE.Vector4(0.007, 190, 245, 5) },
        uFogTint: { value: new THREE.Vector3(1, 1, 1) },
        uFlash: { value: new THREE.Vector3() },
        uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
        uRim: { value: new THREE.Vector3() },
        uFleck: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(0, 0, -1) },
        uSunLight: { value: new THREE.Vector3(1, 1, 1) },
        uTime: { value: 0 },
        uPlanetGeo: { value: Array.from({ length: BACKDROPS }, () => new THREE.Vector4(0, 0, 0, 0)) },
        uPlanetSurf: { value: Array.from({ length: BACKDROPS }, () => new THREE.Vector4(0, 0, 0, 1)) },
        uPlanetAtmo: { value: Array.from({ length: BACKDROPS }, () => new THREE.Vector3()) },
        uRockTint: { value: new THREE.Vector3(1, 1, 1) },
    };
}

/**
 * Most of the sky haze a solid object takes before the last stretch of the fog range: the rest of it
 * stays its own (dimmed, low-contrast) light and shape.
 */
export const SOLID_FOG_MAX = 0.74;

/** Fragment helpers: sky haze along a direction, fog amount at a distance. */
export const FOG_PARS = /* glsl */ `
uniform samplerCube uSkyA;
uniform samplerCube uSkyB;
uniform float uSkyMix;
uniform vec4 uFog;
uniform vec3 uFogTint;
uniform vec3 uFlash;
vec3 voyageHaze(vec3 dir) {
    vec3 a = textureLod(uSkyA, dir, uFog.w).rgb;
    vec3 b = textureLod(uSkyB, dir, uFog.w).rgb;
    return mix(a, b, uSkyMix) * uFogTint + uFlash;
}
float voyageFog(float d) {
    float e = uFog.x * d;
    return max(1.0 - exp(-e * e), smoothstep(uFog.y, uFog.z, d));
}
// Hazards and the rocks / wreckage around them: no haze at all up to 60 % of the cut-off distance
// (about half the view), then a ramp that holds at SOLID_FOG_MAX (a dim, hazy version of the
// object, never a flat cut-out of sky colour), and only melts into the sky over the last 12 % of the
// range, where objects emerge. Not the exponential haze: it veiled everything past mid-distance.
float voyageFogSolid(float d) {
    float k = smoothstep(uFog.y * 0.6, uFog.z * 0.88, d);
    float body = k * sqrt(k) * ${SOLID_FOG_MAX.toFixed(2)};
    return mix(body, 1.0, smoothstep(uFog.z * 0.88, uFog.z, d));
}
`;

/**
 * Fragment helper for lit materials: the fog's target along `dir` from the camera, with the planets in
 * front of the sky. Same lighting as Scenery's planet shader, from the mean surface colour (no bands
 * or clouds: a fogged object only takes on the planet's overall tone), then that planet's haze.
 */
const BACKDROP_PARS = /* glsl */ `
uniform vec4 uPlanetGeo[${BACKDROPS}];
uniform vec4 uPlanetSurf[${BACKDROPS}];
uniform vec3 uPlanetAtmo[${BACKDROPS}];
uniform vec3 uSunDir;
uniform vec3 uSunLight;
vec3 voyageBackdrop(vec3 dir, vec3 haze) {
    for (int i = 0; i < ${BACKDROPS}; i++) {
        vec4 g = uPlanetGeo[i];
        if (g.w <= 0.0) continue;
        vec3 oc = cameraPosition - g.xyz;
        float b = dot(oc, dir);
        float h = b * b - (dot(oc, oc) - g.w * g.w);
        if (h <= 0.0 || b >= 0.0) continue;
        vec3 n = (oc + dir * (-b - sqrt(h))) / g.w;
        float ndl = dot(n, uSunDir);
        float rim = pow(1.0 - max(dot(n, -dir), 0.0), 3.0);
        vec3 col = uPlanetSurf[i].rgb * (smoothstep(-0.08, 0.7, ndl) * uSunLight * 0.45 + 0.035);
        col += uPlanetAtmo[i] * rim * smoothstep(-0.35, 0.4, ndl) * 1.6;
        // h / r^2 = 1 - (miss distance / r)^2: a soft limb instead of a hard, aliased edge.
        haze = mix(haze, mix(col, haze, uPlanetSurf[i].w), smoothstep(0.0, 0.03, h / (g.w * g.w)));
    }
    return haze;
}
`;

/** Vertex: world-space ray from the camera to the vertex (instancing aware). Needs `transformed`. */
const FOG_VERT = /* glsl */ `
vec4 vsWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
vsWorld = instanceMatrix * vsWorld;
#endif
vSkyRay = (modelMatrix * vsWorld).xyz - cameraPosition;
vFleck = aFleck;
#ifdef VOYAGE_DETAIL
vObjPos = transformed;
// Object -> view transform of a gradient (the inverse transpose, like three's normals): the
// instance's columns over their squared lengths (rotation x scale), then the normal matrix.
#ifdef USE_INSTANCING
vObjScale = length((modelMatrix * instanceMatrix)[0].xyz);
mat3 vsIm = mat3(instanceMatrix);
vsIm[0] /= dot(vsIm[0], vsIm[0]);
vsIm[1] /= dot(vsIm[1], vsIm[1]);
vsIm[2] /= dot(vsIm[2], vsIm[2]);
mat3 vsG = normalMatrix * vsIm;
#else
vObjScale = length(modelMatrix[0].xyz);
mat3 vsG = normalMatrix;
#endif
vGradX = vsG[0];
vGradY = vsG[1];
vGradZ = vsG[2];
#endif
#ifdef USE_INSTANCING
vBlink = fract(float(gl_InstanceID) * 0.618034);
#else
vBlink = 0.0;
#endif
`;

/** Value noise and fbm in GLSL (returns 0..1), for the sky bake and the scenery shaders. */
export const NOISE_GLSL = /* glsl */ `
float vHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}
vec3 vHash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}
float vNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = vHash(i);
    float b = vHash(i + vec3(1.0, 0.0, 0.0));
    float c = vHash(i + vec3(0.0, 1.0, 0.0));
    float d = vHash(i + vec3(1.0, 1.0, 0.0));
    float e = vHash(i + vec3(0.0, 0.0, 1.0));
    float g = vHash(i + vec3(1.0, 0.0, 1.0));
    float h = vHash(i + vec3(0.0, 1.0, 1.0));
    float k = vHash(i + vec3(1.0, 1.0, 1.0));
    return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
float vFbm(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
        s += a * vNoise(p);
        p = p * 2.03 + vec3(17.1, 3.7, 9.3);
        a *= 0.5;
    }
    return s / 0.96875;
}
`;

/**
 * Rock height field (about 0..1) with its analytic gradient, at an object-space point already scaled
 * by the detail frequency; needs NOISE_GLSL. `fp`: noise cells per screen pixel at that frequency,
 * which fades the fine layers out before they alias. Returns vec4(height, gradient per unit of p).
 */
const ROCK_GLSL = /* glsl */ `
// Value noise (the same lattice as vNoise) and its gradient (Quilez): vec4(value, d/dx, d/dy, d/dz).
vec4 vNoiseD(vec3 x) {
    vec3 i = floor(x);
    vec3 w = fract(x);
    vec3 u = w * w * (3.0 - 2.0 * w);
    vec3 du = 6.0 * w * (1.0 - w);
    float a = vHash(i);
    float b = vHash(i + vec3(1.0, 0.0, 0.0));
    float c = vHash(i + vec3(0.0, 1.0, 0.0));
    float d = vHash(i + vec3(1.0, 1.0, 0.0));
    float e = vHash(i + vec3(0.0, 0.0, 1.0));
    float f = vHash(i + vec3(1.0, 0.0, 1.0));
    float g = vHash(i + vec3(0.0, 1.0, 1.0));
    float h = vHash(i + vec3(1.0, 1.0, 1.0));
    float k1 = b - a;
    float k2 = c - a;
    float k3 = e - a;
    float k4 = a - b - c + d;
    float k5 = a - c - e + g;
    float k6 = a - b - e + f;
    float k7 = -a + b + c - d + e - f - g + h;
    float v = a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
    vec3 dv = du * vec3(
        k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
        k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
        k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y);
    return vec4(v, dv);
}
vec4 voyageRock(vec3 p, float fp) {
    // Lumps.
    vec4 a = vNoiseD(p);
    // Ridges, 1 - |2n - 1| with a softened crease (a sharp one shades as a 1 pixel aliased line).
    vec4 n = vNoiseD(p * 2.13 + vec3(7.1, 1.3, 4.7));
    float t = 2.0 * n.x - 1.0;
    float st = sqrt(t * t + 0.004);
    float r = 1.0 - st;
    vec3 dr = (-2.0 * 2.13 * t / st) * n.yzw;
    // Coarse grain.
    vec4 c = vNoiseD(p * 5.3 + vec3(3.3, 8.1, 2.2));
    vec4 h = vec4(0.45 * a.x + 0.35 * r * r + 0.2 * c.x, 0.45 * a.yzw + 0.7 * r * dr + 1.06 * c.yzw);
    // Fractured detail: octaves of turbulence (|2n - 1|: V-shaped creases, the cracks and crevices of
    // broken rock) at rising frequency, each one faded out before it aliases (cells per pixel). So the
    // closer and bigger a rock is on screen, the more of them it gets: never smooth clay up close.
    float f = 4.6;
    float amp = 0.2;
    for (int i = 0; i < 4; i++) {
        float w = 1.0 - smoothstep(0.14, 0.4, fp * f);
        if (w <= 0.0) break;
        vec4 q = vNoiseD(p * f + vec3(5.5, 2.2, 6.6) * float(i + 1));
        float u = 2.0 * q.x - 1.0;
        float su = sqrt(u * u + 0.01);
        h += vec4(amp * (su - 0.45), (amp * 2.0 * f * u / su) * q.yzw) * w;
        f *= 2.21;
        amp *= 0.5;
    }
    return h;
}
`;

export interface LitPatch {
    /** Program cache key: one per distinct patch configuration. */
    key: string;
    /** Fresnel rim strength (times the palette rim colour); 0 = none. */
    rim?: number;
    /** Emissive flecks (aFleck) times the palette fleck colour, times this; 0 = none. */
    fleck?: number;
    /** Flecks blink per instance (wreck lights). */
    blink?: boolean;
    /** Flecks flicker irregularly, each light on its own (failing lights of the derelicts). */
    flicker?: boolean;
    /** Flecks glow in the surface's own colour (albedo x vertex colour) times the fleck colour. */
    fleckAlbedo?: boolean;
    /** Fixed fleck colour instead of the palette's (linear RGB). */
    fleckColor?: THREE.Vector3;
    /** Distance multiplier for the fog (< 1: visible from further away, e.g. the station). */
    fogScale?: number;
    /**
     * Procedural rock surface: [frequency (per object unit), bump height (object units)]. The albedo
     * is also tinted by the sector's uRockTint.
     */
    detail?: readonly [number, number];
    /** With `detail`: keep the vertex colours' own hue (no sector uRockTint), e.g. Ferris's rust moon. */
    ownTint?: boolean;
    /** Solid fog (voyageFogSolid): no haze in the near half of the view (hazards). */
    solid?: boolean;
    /** Self-light floor: emission = albedo times this (nothing renders pure black). */
    lift?: number;
    /** Warm rim on the silhouette's sun side (times the sector's sun light); 0 = none. */
    sunRim?: number;
}

/**
 * Plug the sky fog (and the optional rim / fleck / blink extras) into a lit material. The uniforms are
 * shared objects, so the view updates them once per frame for every material. Returns the material.
 */
export function patchLit<T extends THREE.MeshStandardMaterial>(mat: T, U: VoyageUniforms, opts: LitPatch): T {
    const rim = opts.rim ?? 0;
    const fleck = opts.fleck ?? 0;
    const fleckU: THREE.IUniform<THREE.Vector3> = opts.fleckColor ? { value: opts.fleckColor } : U.uFleck;
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uSkyA = U.uSkyA;
        shader.uniforms.uSkyB = U.uSkyB;
        shader.uniforms.uSkyMix = U.uSkyMix;
        shader.uniforms.uFog = U.uFog;
        shader.uniforms.uFogTint = U.uFogTint;
        shader.uniforms.uFlash = U.uFlash;
        shader.uniforms.uRim = U.uRim;
        shader.uniforms.uFleckC = fleckU;
        shader.uniforms.uTime = U.uTime;
        shader.uniforms.uPlanetGeo = U.uPlanetGeo;
        shader.uniforms.uPlanetSurf = U.uPlanetSurf;
        shader.uniforms.uPlanetAtmo = U.uPlanetAtmo;
        shader.uniforms.uSunDir = U.uSunDir;
        shader.uniforms.uSunLight = U.uSunLight;
        shader.uniforms.uFogScale = { value: opts.fogScale ?? 1 };
        shader.uniforms.uRimK = { value: rim };
        shader.uniforms.uFleckK = { value: fleck };
        shader.uniforms.uDetail = { value: new THREE.Vector2(opts.detail?.[0] ?? 0, opts.detail?.[1] ?? 0) };
        shader.uniforms.uRockTint = U.uRockTint;
        shader.uniforms.uLift = { value: opts.lift ?? 0 };
        shader.uniforms.uSunRimK = { value: opts.sunRim ?? 0 };
        const detailVaryings = "#ifdef VOYAGE_DETAIL\nvarying vec3 vObjPos;\nvarying float vObjScale;\nvarying vec3 vGradX;\nvarying vec3 vGradY;\nvarying vec3 vGradZ;\n#endif";
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>\nattribute float aFleck;\nvarying vec3 vSkyRay;\nvarying float vFleck;\nvarying float vBlink;\n${detailVaryings}`)
            .replace("#include <project_vertex>", `#include <project_vertex>\n${FOG_VERT}`);
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>\n${FOG_PARS}\n${BACKDROP_PARS}\nvarying vec3 vSkyRay;\nvarying float vFleck;\nvarying float vBlink;\nuniform vec3 uRim;\nuniform vec3 uFleckC;\nuniform float uTime;\nuniform float uFogScale;\nuniform float uRimK;\nuniform float uFleckK;\nuniform float uLift;\nuniform float uSunRimK;\n${detailVaryings}\n#ifdef VOYAGE_DETAIL\nuniform vec2 uDetail;\nuniform vec3 uRockTint;\n${NOISE_GLSL}\n${ROCK_GLSL}\n#endif`,
            )
            .replace(
                "#include <color_fragment>",
                /* glsl */ `#include <color_fragment>
                #ifdef VOYAGE_DETAIL
                // Height and gradient; the fine layers fade with the noise cells per pixel.
                vec4 vfH = voyageRock(vObjPos * uDetail.x, length(fwidth(vObjPos)) * uDetail.x);
                // Albedo: darker in the crevices and pits (cavity), lighter on the ridges.
                float vfAlb = (0.55 + 0.85 * vfH.x) * mix(0.42, 1.0, smoothstep(0.08, 0.5, vfH.x));
                #ifdef VOYAGE_OWN_TINT
                diffuseColor.rgb *= vfAlb;
                #else
                diffuseColor.rgb *= uRockTint * vfAlb;
                #endif
                #endif`,
            )
            .replace(
                "#include <normal_fragment_maps>",
                /* glsl */ `#include <normal_fragment_maps>
                #ifdef VOYAGE_DETAIL
                {
                    // Bump from the height's analytic gradient, carried to view space; in view units
                    // the displacement is the object-space height times the instance's scale.
                    vec3 vfG = mat3(vGradX, vGradY, vGradZ) * vfH.yzw * (uDetail.x * uDetail.y * vObjScale);
                    normal = normalize(normal - (vfG - dot(vfG, normal) * normal));
                }
                #endif`,
            )
            .replace(
                "#include <emissivemap_fragment>",
                /* glsl */ `#include <emissivemap_fragment>
                float vfFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
                totalEmissiveRadiance += uRim * (uRimK * pow(1.0 - vfFacing, 3.0));
                totalEmissiveRadiance += diffuseColor.rgb * uLift;
                if (uSunRimK > 0.0) {
                    vec3 vfSun = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
                    totalEmissiveRadiance += uSunLight * (uSunRimK * pow(1.0 - vfFacing, 4.0) * smoothstep(0.0, 0.8, dot(normal, vfSun)));
                }
                float vfLight = vFleck;
                #ifdef VOYAGE_BLINK
                vfLight *= 0.15 + 1.85 * step(0.78, fract(uTime * 0.55 + vBlink + vFleck * 0.37));
                #endif
                #ifdef VOYAGE_FLICKER
                // Per light (its fleck value is its id): steady, or (a third of them) faulty, with
                // stutters and dropouts.
                float vfSeed = floor(vFleck * 997.0);
                float vfFaulty = step(0.62, fract(sin(vfSeed * 3.71) * 4375.85));
                float vfTick = floor(mod(uTime, 600.0) * 9.0 + vfSeed * 0.131);
                float vfOn = step(0.3, fract(sin(vfTick * 12.9898 + vfSeed * 78.233) * 43758.5453));
                vfLight = step(0.001, vFleck) * mix(1.0, mix(0.06, 1.0, vfOn), vfFaulty);
                #endif
                #ifdef VOYAGE_FLECK_ALBEDO
                totalEmissiveRadiance += uFleckC * diffuseColor.rgb * (uFleckK * vfLight);
                #else
                totalEmissiveRadiance += uFleckC * (uFleckK * vfLight);
                #endif`,
            )
            .replace(
                "#include <tonemapping_fragment>",
                /* glsl */ `vec3 vfDir = normalize(vSkyRay);
                vec3 vfHaze = voyageBackdrop(vfDir, voyageHaze(vfDir));
                #ifdef VOYAGE_SOLID
                float vfFog = voyageFogSolid(length(vSkyRay) * uFogScale);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, vfHaze, vfFog);
                // Volume in the haze: a fresnel rim in the sky's own colour, strongest mid-fog (none
                // up close, none where the object melts into the sky).
                gl_FragColor.rgb += vfHaze * (1.6 * pow(1.0 - vfFacing, 2.0) * vfFog * (1.0 - vfFog));
                #else
                float vfFog = voyageFog(length(vSkyRay) * uFogScale);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, vfHaze, vfFog);
                #endif
                #include <tonemapping_fragment>`,
            );
    };
    if (opts.blink) mat.defines = { ...(mat.defines ?? {}), VOYAGE_BLINK: "" };
    if (opts.flicker) mat.defines = { ...(mat.defines ?? {}), VOYAGE_FLICKER: "" };
    if (opts.fleckAlbedo) mat.defines = { ...(mat.defines ?? {}), VOYAGE_FLECK_ALBEDO: "" };
    if (opts.detail) mat.defines = { ...(mat.defines ?? {}), VOYAGE_DETAIL: "" };
    if (opts.detail && opts.ownTint) mat.defines = { ...(mat.defines ?? {}), VOYAGE_OWN_TINT: "" };
    if (opts.solid) mat.defines = { ...(mat.defines ?? {}), VOYAGE_SOLID: "" };
    mat.customProgramCacheKey = () => `voyage-lit-${opts.key}`;
    return mat;
}

/** Vertex shader of a full-screen triangle (post passes, overlay). */
export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** A single triangle covering the screen (positions in clip space). */
export function fullscreenTriangle(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    return g;
}
