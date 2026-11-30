// The "ice look" for heroIce.ts. This code runs on the graphics chip for every
// pixel of every cube. Colors are handled as plain screen colors (sRGB) so the
// photo inside the ice matches the photo on the page.

export const vertexShader = /* glsl */ `
attribute vec3 aShape;
attribute vec2 aLook;
varying vec3 vPos;
varying vec3 vNormalObj;
varying vec3 vWorld;
varying vec3 vShape;
varying vec2 vLook;
varying mat3 vRot;

void main() {
  vec3 p = position * aShape;
  vPos = p;
  vNormalObj = normal / aShape;
  vShape = aShape;
  vLook = aLook;
  vRot = mat3(instanceMatrix) / length(instanceMatrix[0].xyz);
  vec4 world = instanceMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const fragmentShader = /* glsl */ `
precision highp float;

uniform sampler2D uPhoto;
uniform vec4 uPhotoRect;
uniform vec2 uView;
uniform float uCameraDistance;
uniform vec4 uText[TEXT_BLOCKS];
uniform int uSamples;

varying vec3 vPos;
varying vec3 vNormalObj;
varying vec3 vWorld;
varying vec3 vShape;
varying vec2 vLook;
varying mat3 vRot;

const float IOR = 1.31;
const float ROUND = 0.42; // must match makeIceGeometry in heroIce.ts
// Must match the overlay gradient in Hero.astro: ink at 70%, 45%, 85%
const vec3 INK = vec3(20.0, 35.0, 27.0) / 255.0;

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

float bumpHeight(vec3 p) {
  return noise(p * 2.6) * 0.16 + noise(p * 6.0) * 0.02;
}

vec3 addBumps(vec3 n, vec3 p, float amount) {
  vec2 e = vec2(0.04, 0.0);
  float h = bumpHeight(p);
  vec3 slope = vec3(
    bumpHeight(p + e.xyy) - h,
    bumpHeight(p + e.yxy) - h,
    bumpHeight(p + e.yyx) - h) / e.x;
  slope -= n * dot(slope, n);
  return normalize(n - slope * amount);
}

float iceDistance(vec3 p) {
  vec3 q = abs(p) - (vShape - ROUND);
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - ROUND;
}

vec3 iceNormal(vec3 p) {
  vec2 e = vec2(0.01, 0.0);
  return normalize(vec3(
    iceDistance(p + e.xyy) - iceDistance(p - e.xyy),
    iceDistance(p + e.yxy) - iceDistance(p - e.yxy),
    iceDistance(p + e.yyx) - iceDistance(p - e.yyx)));
}

float traceInside(vec3 ro, vec3 rd) {
  float t = 0.06;
  for (int i = 0; i < 14; i++) {
    float d = -iceDistance(ro + rd * t);
    if (d < 0.004) break;
    t += d;
  }
  return t;
}

// Studio-style lighting: cold sky, a window above, a side strip and a back light.
vec3 surroundings(vec3 d) {
  vec3 c = mix(vec3(0.09, 0.15, 0.19), vec3(0.27, 0.40, 0.48), smoothstep(-0.5, 1.0, d.y));
  float window = smoothstep(0.70, 0.99, dot(d, normalize(vec3(0.35, 0.8, 0.5))));
  float strip = smoothstep(0.76, 0.99, dot(d, normalize(vec3(-0.85, 0.25, 0.4))));
  float back = smoothstep(0.55, 1.0, dot(d, normalize(vec3(0.1, 0.75, -0.65))));
  c += vec3(1.0, 1.03, 1.06) * window * 1.5;
  c += vec3(0.82, 0.93, 1.0) * strip * 0.65;
  c += vec3(0.8, 0.93, 1.0) * back * 0.85;
  return c;
}

vec3 photoAt(vec2 px, float blur) {
  vec2 uv = clamp((px - uPhotoRect.xy) / uPhotoRect.zw, 0.002, 0.998);
  vec3 c = textureLod(uPhoto, uv, blur).rgb;
  float y = clamp(px.y / uView.y, 0.0, 1.0);
  float ink = y < 0.5 ? mix(0.70, 0.45, y * 2.0) : mix(0.45, 0.85, y * 2.0 - 1.0);
  return mix(c, INK, ink);
}

// What a ray sees after leaving the ice: the photo if heading back, else the lights.
vec3 lookOut(vec3 origin, vec3 dir) {
  vec3 hit = origin + dir * (110.0 / max(-dir.z, 0.3));
  float persp = uCameraDistance / (uCameraDistance - hit.z);
  vec2 px = vec2(uView.x * 0.5 + hit.x * persp, uView.y * 0.5 - hit.y * persp);
  vec3 light = surroundings(dir);
  vec3 through = photoAt(px, 0.7) * 1.12 + light * 0.12;
  return mix(light, through, smoothstep(0.05, 0.55, -dir.z));
}

vec3 shadeIce(vec3 pos, vec3 normalObj, vec3 world) {
  float seed = vLook.x;
  vec3 seedPos = pos + seed;

  vec3 viewDir = normalize(world - vec3(0.0, 0.0, uCameraDistance));
  vec3 rd = viewDir * vRot;
  vec3 smoothN = normalize(normalObj);
  vec3 n = addBumps(smoothN, seedPos, 0.55);
  if (dot(n, rd) > -0.02) n = smoothN;

  float facing = clamp(-dot(n, rd), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  vec3 reflected = surroundings(normalize(vRot * reflect(rd, n)));

  // Follow the light through the ice, allowing one bounce off an inner wall.
  vec3 start = pos;
  vec3 dir = refract(rd, n, 1.0 / IOR);
  float firstPath = traceInside(start, dir);
  vec3 exitPos = start + dir * firstPath;
  vec3 exitN = addBumps(iceNormal(exitPos), exitPos + seed, 0.4);
  vec3 outDir = refract(dir, -exitN, IOR);
  float path = firstPath;
  float bounced = 0.0;
  if (dot(outDir, outDir) < 0.01) {
    bounced = 1.0;
    vec3 inner = reflect(dir, -exitN);
    float second = traceInside(exitPos, inner);
    path += second;
    exitPos += inner * second;
    vec3 n2 = iceNormal(exitPos);
    outDir = refract(inner, -n2, IOR);
    if (dot(outDir, outDir) < 0.01) outDir = reflect(inner, -n2);
  }
  vec3 color = lookOut(world, normalize(vRot * outDir));
  color += vec3(0.05, 0.085, 0.11) * bounced;
  color *= exp(-path * vec3(0.065, 0.028, 0.014));

  // Frosty core: cloudy wisps plus small trapped bubbles, densest in the middle.
  float cloud = 0.0;
  float bubbles = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 p = start + dir * firstPath * (float(i) + 0.5) / 6.0;
    float core = 1.0 - smoothstep(0.1, 1.0, length(p / vShape));
    float wisps = noise((p + seed) * 2.4) * 0.65 + noise((p + seed) * 6.0) * 0.35;
    cloud += core * smoothstep(0.26, 0.72, wisps);
    bubbles += core * smoothstep(0.80, 0.92, noise((p + seed) * vec3(12.0, 8.0, 12.0)));
  }
  float frost = 1.0 - exp(-cloud * firstPath * 0.8);
  float lit = 0.5 + 0.3 * (vRot * pos).y;
  vec3 frostColor = mix(vec3(0.62, 0.75, 0.83), vec3(0.97, 1.0, 1.0), clamp(lit, 0.0, 1.0));
  color = mix(color, frostColor, frost * 0.8);
  color += vec3(0.75, 0.88, 0.95) * min(bubbles * 0.2, 0.4);

  // Surface shine, then the bright worn edges where two faces meet.
  color = mix(color, reflected, fresnel);
  color += max(reflected - 0.55, 0.0) * 0.5;
  vec3 a = abs(pos) / vShape;
  float middle = a.x + a.y + a.z - max(a.x, max(a.y, a.z)) - min(a.x, min(a.y, a.z));
  float edge = smoothstep(0.62, 0.88, middle);
  vec3 worldN = normalize(vRot * n);
  float edgeLight = 0.35 + 0.65 * smoothstep(-0.1, 0.8, dot(worldN, normalize(vec3(0.2, 0.9, 0.3))));
  float sparkle = 0.55 + 0.45 * smoothstep(0.35, 0.7, noise(seedPos * 6.0));
  color += vec3(0.80, 0.93, 1.0) * edge * edgeLight * sparkle * 0.55;

  return clamp(color, 0.0, 1.0);
}

void main() {
  // Average several points inside each pixel so small cubes look smooth, not jagged.
  vec3 posX = dFdx(vPos), posY = dFdy(vPos);
  vec3 norX = dFdx(vNormalObj), norY = dFdy(vNormalObj);
  vec3 worX = dFdx(vWorld), worY = dFdy(vWorld);
  vec3 color = vec3(0.0);
  for (int i = 0; i < uSamples; i++) {
    vec2 o = uSamples == 2
      ? (i == 0 ? vec2(0.25) : vec2(-0.25))
      : (i == 0 ? vec2(0.125, 0.375) : i == 1 ? vec2(-0.375, 0.125) : i == 2 ? vec2(0.375, -0.125) : vec2(-0.125, -0.375));
    color += shadeIce(
      vPos + posX * o.x + posY * o.y,
      vNormalObj + norX * o.x + norY * o.y,
      vWorld + worX * o.x + worY * o.y);
  }
  color /= float(uSamples);

  // Behind text, dim the whole cube. 0.42 keeps 90% white text at about 4.7:1 contrast on solid ice.
  float persp = uCameraDistance / (uCameraDistance - vWorld.z);
  vec2 px = vec2(uView.x * 0.5 + vWorld.x * persp, uView.y * 0.5 - vWorld.y * persp);
  float behindText = 0.0;
  for (int i = 0; i < TEXT_BLOCKS; i++) {
    vec2 gap = max(max(uText[i].xy - px, px - uText[i].zw), 0.0);
    behindText = max(behindText, 1.0 - smoothstep(4.0, 22.0, length(gap)));
  }
  color *= mix(1.0, 0.42, behindText);

  float alpha = mix(0.45, 1.0, smoothstep(0.0, 0.8, vLook.y));
  gl_FragColor = vec4(color, alpha);
}
`;
