// Draws the falling ice cubes in the home page hero (loaded by FallingIce.astro).
// The canvas is see-through and holds only the cubes. Each cube bends its own copy
// of the hero photo, so the real photo, overlay and text are never changed.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearMipmapLinearFilter,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderer,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { fragmentShader, vertexShader } from "./heroIceShader";

// x = left position (%), size = rough on-screen width (px), fall = seconds to cross
// the hero, start = where in the fall it begins (0-1), drift = sideways sway (px),
// spin = turning speed, near = 0 (far and faint) to 1 (close and clear).
// Listed far to near, because closer cubes must be drawn last.
const desktopCubes = [
  { x: 8, size: 32, fall: 25, start: 0.12, drift: 14, spin: 0.22, near: 0.0 },
  { x: 48, size: 34, fall: 24, start: 0.58, drift: -16, spin: -0.26, near: 0.08 },
  { x: 29, size: 36, fall: 23, start: 0.83, drift: 12, spin: 0.2, near: 0.12 },
  { x: 95, size: 40, fall: 22, start: 0.36, drift: -14, spin: 0.28, near: 0.2 },
  { x: 59, size: 44, fall: 21, start: 0.05, drift: 18, spin: -0.24, near: 0.3 },
  { x: 73, size: 50, fall: 19, start: 0.7, drift: -20, spin: 0.3, near: 0.42 },
  { x: 3, size: 54, fall: 18, start: 0.5, drift: 14, spin: -0.22, near: 0.5 },
  { x: 86, size: 60, fall: 17, start: 0.93, drift: 22, spin: 0.26, near: 0.6 },
  { x: 65, size: 68, fall: 16, start: 0.4, drift: -22, spin: -0.32, near: 0.72 },
  { x: 92, size: 76, fall: 15, start: 0.63, drift: -20, spin: 0.24, near: 0.82 },
  { x: 78, size: 84, fall: 14, start: 0.22, drift: 26, spin: -0.28, near: 0.92 },
  { x: 69, size: 90, fall: 13, start: 0.86, drift: 24, spin: 0.22, near: 1.0 },
];
const phoneCubes = [
  { x: 30, size: 22, fall: 23, start: 0.3, drift: 8, spin: 0.24, near: 0.0 },
  { x: 62, size: 26, fall: 21, start: 0.78, drift: -8, spin: -0.26, near: 0.15 },
  { x: 93, size: 34, fall: 18, start: 0.52, drift: -8, spin: 0.28, near: 0.4 },
  { x: 6, size: 40, fall: 16, start: 0.02, drift: 6, spin: -0.24, near: 0.6 },
  { x: 88, size: 50, fall: 14, start: 0.16, drift: -12, spin: 0.26, near: 0.85 },
  { x: 78, size: 56, fall: 13, start: 0.66, drift: 12, spin: -0.22, near: 1.0 },
];

const PHONE = "(max-width: 767px)";
const CAMERA_DISTANCE = 1600;

// One rounded, slightly lumpy block shared by every cube.
function makeIceGeometry(): BufferGeometry {
  const round = 0.42; // must match ROUND in heroIceShader.ts
  const box = new BoxGeometry(2, 2, 2, 20, 20, 20);
  box.deleteAttribute("uv");
  box.deleteAttribute("normal");
  const geometry = mergeVertices(box, 1e-4);
  box.dispose();

  const pos = geometry.attributes.position;
  const core = 1 - round;
  const clamp = (v: number) => Math.max(-core, Math.min(core, v));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const cx = clamp(x), cy = clamp(y), cz = clamp(z);
    const len = Math.hypot(x - cx, y - cy, z - cz);
    const lump =
      1 +
      0.03 * Math.sin(2.3 * x + 1.1) * Math.sin(2.0 * y + 0.4) +
      0.025 * Math.sin(2.7 * z + 1.7 * x) +
      0.015 * Math.sin(4.1 * y - 2.9 * z);
    pos.setXYZ(
      i,
      (cx + ((x - cx) / len) * round) * lump,
      (cy + ((y - cy) / len) * round) * lump,
      (cz + ((z - cz) / len) * round) * lump,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Copying through a 2D canvas avoids size mismatches with responsive (srcset) images.
function makePhotoTexture(photo: HTMLImageElement): CanvasTexture {
  const copy = document.createElement("canvas");
  copy.width = 1024;
  copy.height = Math.round((1024 * photo.naturalHeight) / photo.naturalWidth);
  const ctx = copy.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.drawImage(photo, 0, 0, copy.width, copy.height);
  const texture = new CanvasTexture(copy);
  texture.flipY = false;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

export async function startHeroIce(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  photo: HTMLImageElement,
  textBlocks: HTMLElement[],
  onFail: () => void,
): Promise<() => void> {
  await Promise.all([photo.decode(), document.fonts.ready]);

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 100, 4000);
  camera.position.z = CAMERA_DISTANCE;

  const texture = makePhotoTexture(photo);
  const uniforms = {
    uPhoto: { value: texture },
    uPhotoRect: { value: new Vector4() },
    uView: { value: new Vector2() },
    uCameraDistance: { value: CAMERA_DISTANCE },
    uText: { value: textBlocks.map(() => new Vector4()) },
    uSamples: { value: 4 },
  };
  const material = new ShaderMaterial({
    uniforms,
    defines: { TEXT_BLOCKS: textBlocks.length },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });

  const geometry = makeIceGeometry();
  const max = desktopCubes.length;
  const shape = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
  const look = new InstancedBufferAttribute(new Float32Array(max * 2), 2);
  geometry.setAttribute("aShape", shape);
  geometry.setAttribute("aLook", look);
  const mesh = new InstancedMesh(geometry, material, max);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const phoneQuery = window.matchMedia(PHONE);
  const dummy = new Object3D();
  let cubes = desktopCubes;
  let width = 1;
  let height = 1;
  let time = 0;
  let last = 0;
  let onScreen = true;
  let stopped = false;

  function resize() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    const isPhone = phoneQuery.matches;
    const pixelRatio = Math.min(window.devicePixelRatio, isPhone ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio);
    uniforms.uSamples.value = pixelRatio < 2 ? 4 : 2;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = (2 * Math.atan(height / 2 / CAMERA_DISTANCE) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    uniforms.uView.value.set(width, height);

    const hostRect = host.getBoundingClientRect();
    textBlocks.forEach((block, i) => {
      const range = document.createRange();
      range.selectNodeContents(block);
      const r = range.getBoundingClientRect();
      uniforms.uText.value[i].set(r.left - hostRect.left, r.top - hostRect.top, r.right - hostRect.left, r.bottom - hostRect.top);
    });

    cubes = isPhone ? phoneCubes : desktopCubes;
    mesh.count = cubes.length;
    cubes.forEach((cube, i) => {
      shape.setXYZ(i, 1 + 0.1 * Math.sin(i * 2.1), 0.94 + 0.1 * Math.sin(i * 3.7 + 1), 1 + 0.08 * Math.cos(i * 1.3));
      look.setXY(i, i * 7.31 + 1.7, cube.near);
    });
    shape.needsUpdate = true;
    look.needsUpdate = true;
  }

  function draw() {
    // Follow the photo's live position so its scroll parallax matches inside the ice.
    const hostRect = host.getBoundingClientRect();
    const box = photo.getBoundingClientRect();
    const cover = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight);
    const w = photo.naturalWidth * cover;
    const h = photo.naturalHeight * cover;
    uniforms.uPhotoRect.value.set(
      box.left - hostRect.left + (box.width - w) / 2,
      box.top - hostRect.top + (box.height - h) / 2,
      w,
      h,
    );

    cubes.forEach((cube, i) => {
      const progress = (time / cube.fall + cube.start) % 1;
      const sway = Math.sin(progress * Math.PI * 2 + i) * cube.drift;
      dummy.position.set(
        (cube.x / 100 - 0.5) * width + sway,
        height / 2 + cube.size - progress * (height + cube.size * 2),
        0,
      );
      dummy.rotation.set(0.6 + i * 1.3 + time * cube.spin, i * 2.1 + time * cube.spin * 0.7, 0.3 + i * 0.8 + time * cube.spin * 0.45);
      dummy.scale.setScalar(cube.size / 2.5);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
  }

  function frame(now: number) {
    // Capping the step stops cubes from jumping after a pause.
    time += Math.min((now - last) / 1000, 0.05);
    last = now;
    draw();
  }

  function updateLoop() {
    const run = onScreen && !document.hidden && !stopped;
    last = performance.now();
    renderer.setAnimationLoop(run ? frame : null);
  }

  const sizeWatcher = new ResizeObserver(resize);
  const screenWatcher = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    updateLoop();
  });

  function stop() {
    if (stopped) return;
    stopped = true;
    renderer.setAnimationLoop(null);
    sizeWatcher.disconnect();
    screenWatcher.disconnect();
    document.removeEventListener("visibilitychange", updateLoop);
    canvas.removeEventListener("webglcontextlost", fail);
    mesh.dispose();
    geometry.dispose();
    material.dispose();
    texture.dispose();
    renderer.dispose();
  }

  function fail() {
    stop();
    onFail();
  }

  let shaderFailed = false;
  renderer.debug.onShaderError = () => {
    shaderFailed = true;
  };

  try {
    resize();
    await renderer.compileAsync(scene, camera);
    draw();
    if (shaderFailed || context.isContextLost()) throw new Error("Ice could not be drawn");
  } catch (error) {
    stop();
    throw error;
  }

  canvas.addEventListener("webglcontextlost", fail);
  document.addEventListener("visibilitychange", updateLoop);
  sizeWatcher.observe(host);
  screenWatcher.observe(host);
  updateLoop();
  return stop;
}
