import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Moon,
  X,
} from "lucide-react";
import type { PhotoRecord } from "../types";

type LayoutMode = "ring" | "arc" | "spiral";
type LightingMode = "day" | "evening";

interface SpatialGallery3DProps {
  photos: PhotoRecord[];
  onClose: () => void;
  onOpenPhoto: (photo: PhotoRecord) => void;
}

const _targetPos = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, "rgba(15, 23, 42, 0.28)");
    grad.addColorStop(0.55, "rgba(15, 23, 42, 0.08)");
    grad.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFallbackCardTexture(photo: PhotoRecord): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = photo.dominantColor || "#334155";
    ctx.fillRect(0, 0, 512, 384);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(photo.title.slice(0, 26), 256, 180);
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "400 18px system-ui, sans-serif";
    ctx.fillText(photo.sceneCategory, 256, 222);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface FrameEntry {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  photo: PhotoRecord;
  frameMat: THREE.MeshStandardMaterial;
  photoMat: THREE.MeshBasicMaterial;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  baseY: number;
}

export function SpatialGallery3D({
  photos,
  onClose,
  onOpenPhoto,
}: SpatialGallery3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const onOpenPhotoRef = useRef(onOpenPhoto);
  onOpenPhotoRef.current = onOpenPhoto;

  const [layout, setLayout] = useState<LayoutMode>("ring");
  const [lighting, setLighting] = useState<LightingMode>("day");
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [sceneFilter, setSceneFilter] = useState<string>("all");
  const [dockOpen, setDockOpen] = useState(true);
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(photos.map((p) => p.sceneCategory))),
    [photos]
  );

  const visiblePhotos = useMemo(() => {
    const filtered =
      sceneFilter === "all"
        ? photos
        : photos.filter((p) => p.sceneCategory === sceneFilter);
    return filtered.slice(0, 18);
  }, [photos, sceneFilter]);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const lightingRef = useRef(lighting);
  lightingRef.current = lighting;
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;

  const applyLightingRef = useRef<((mode: LightingMode) => void) | null>(null);
  const applyLayoutRef = useRef<((mode: LayoutMode) => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(lightingRef.current === "day" ? 0xeceef2 : 0x151821);
    scene.fog = new THREE.Fog(
      lightingRef.current === "day" ? 0xeceef2 : 0x151821,
      14,
      36
    );

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 80);
    camera.position.set(0, 2.6, 10.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Balanced 3-point gallery lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.8);
    keyLight.position.set(6, 11, 7);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc7dcff, 0.85);
    rimLight.position.set(-7, 5, -8);
    scene.add(rimLight);

    // Sculpted gallery floor plinth + contact shadow
    const plinthGeo = new THREE.CylinderGeometry(8.6, 8.85, 0.24, 64);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0xf4f5f7,
      roughness: 0.78,
      metalness: 0.04,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -1.65;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const innerRingGeo = new THREE.RingGeometry(2.8, 2.88, 64);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.4,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = -1.52;
    scene.add(innerRing);

    const centerDiscGeo = new THREE.CylinderGeometry(1.15, 1.32, 0.56, 48);
    const centerDiscMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.55,
      metalness: 0.12,
    });
    const centerPedestal = new THREE.Mesh(centerDiscGeo, centerDiscMat);
    centerPedestal.position.y = -1.25;
    centerPedestal.castShadow = true;
    centerPedestal.receiveShadow = true;
    scene.add(centerPedestal);

    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(4.2, 4.2);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.51;
    scene.add(shadowPlane);

    // Subtle floating cobalt glass emblem atop the center pedestal
    const sculptureGeo = new THREE.OctahedronGeometry(0.42, 0);
    const sculptureMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      roughness: 0.14,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const sculpture = new THREE.Mesh(sculptureGeo, sculptureMat);
    sculpture.position.y = -0.35;
    sculpture.castShadow = true;
    scene.add(sculpture);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");

    const disposableGeos: THREE.BufferGeometry[] = [
      plinthGeo,
      innerRingGeo,
      centerDiscGeo,
      shadowPlaneGeo,
      sculptureGeo,
    ];
    const disposableMats: THREE.Material[] = [
      plinthMat,
      innerRingMat,
      centerDiscMat,
      shadowPlaneMat,
      sculptureMat,
    ];
    const disposableTextures: THREE.Texture[] = [shadowTex, envTex];

    // Shared geometries for composite framed photo prints
    const outerFrameGeo = new THREE.BoxGeometry(2.68, 2.08, 0.12);
    const matBoardGeo = new THREE.BoxGeometry(2.44, 1.84, 0.03);
    const photoPlaneGeo = new THREE.PlaneGeometry(2.18, 1.62);
    const backingGeo = new THREE.BoxGeometry(2.54, 1.94, 0.04);
    const brassClipGeo = new THREE.BoxGeometry(0.46, 0.06, 0.14);
    disposableGeos.push(outerFrameGeo, matBoardGeo, photoPlaneGeo, backingGeo, brassClipGeo);

    const matBoardMaterial = new THREE.MeshStandardMaterial({
      color: 0xfafaf9,
      roughness: 0.9,
      metalness: 0,
    });
    const backingMaterial = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      roughness: 0.75,
      metalness: 0.15,
    });
    const clipMaterial = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.25,
      metalness: 0.85,
    });
    disposableMats.push(matBoardMaterial, backingMaterial, clipMaterial);

    const entries: FrameEntry[] = [];
    const hitMeshes: THREE.Mesh[] = [];

    visiblePhotos.forEach((photo) => {
      const group = new THREE.Group();

      const frameMat = new THREE.MeshStandardMaterial({
        color: lightingRef.current === "day" ? 0x1e2024 : 0xd6d3d1,
        roughness: 0.42,
        metalness: 0.25,
      });
      const outer = new THREE.Mesh(outerFrameGeo, frameMat);
      outer.castShadow = true;
      outer.receiveShadow = true;
      group.add(outer);

      const matBoard = new THREE.Mesh(matBoardGeo, matBoardMaterial);
      matBoard.position.z = 0.056;
      group.add(matBoard);

      const fallbackTex = createFallbackCardTexture(photo);
      disposableTextures.push(fallbackTex);
      const photoMat = new THREE.MeshBasicMaterial({ map: fallbackTex });
      const photoMesh = new THREE.Mesh(photoPlaneGeo, photoMat);
      photoMesh.position.z = 0.075;
      photoMesh.userData.photoId = photo.id;
      group.add(photoMesh);

      const back = new THREE.Mesh(backingGeo, backingMaterial);
      back.position.z = -0.055;
      group.add(back);

      const clip = new THREE.Mesh(brassClipGeo, clipMaterial);
      clip.position.set(0, 1.04, 0.0);
      group.add(clip);

      // Load real photo texture asynchronously
      const source = photo.thumbSrc || photo.src;
      loader.load(
        source,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = maxAniso;
          tex.needsUpdate = true;
          disposableTextures.push(tex);
          photoMat.map = tex;
          photoMat.needsUpdate = true;
        },
        undefined,
        () => {
          // keep fallback texture
        }
      );

      disposableMats.push(frameMat, photoMat);
      scene.add(group);
      hitMeshes.push(photoMesh, outer);
      entries.push({
        group,
        hitMesh: photoMesh,
        photo,
        frameMat,
        photoMat,
        targetPos: new THREE.Vector3(),
        targetQuat: new THREE.Quaternion(),
        baseY: 0.4,
      });
    });

    const computeTargets = (mode: LayoutMode, immediate = false) => {
      const count = entries.length;
      if (count === 0) return;

      entries.forEach((entry, i) => {
        if (mode === "ring") {
          const radius = Math.max(4.6, Math.min(7.2, count * 0.78));
          const angle = (i / count) * Math.PI * 2;
          _targetPos.set(Math.sin(angle) * radius, 0.45, Math.cos(angle) * radius);
          _dummy.position.copy(_targetPos);
          _dummy.lookAt(0, 0.45, 0);
          _dummy.rotateY(Math.PI);
          _targetQuat.copy(_dummy.quaternion);
        } else if (mode === "arc") {
          const span = Math.min(Math.PI * 1.15, Math.max(0.7, (count - 1) * 0.48));
          const t = count === 1 ? 0.5 : i / (count - 1);
          const angle = -span / 2 + t * span;
          const radius = Math.max(5.5, count * 0.65);
          _targetPos.set(Math.sin(angle) * radius, 0.45, -Math.cos(angle) * radius + 2.2);
          _dummy.position.copy(_targetPos);
          _dummy.lookAt(0, 0.45, 5.5);
          _targetQuat.copy(_dummy.quaternion);
        } else {
          // spiral
          const angle = i * 0.85;
          const radius = 3.9 + (i / Math.max(1, count - 1)) * 2.6;
          const y = -0.3 + (i / Math.max(1, count - 1)) * 2.8;
          _targetPos.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
          _dummy.position.copy(_targetPos);
          _dummy.lookAt(0, y, 0);
          _dummy.rotateY(Math.PI);
          _targetQuat.copy(_dummy.quaternion);
        }

        entry.targetPos.copy(_targetPos);
        entry.targetQuat.copy(_targetQuat);
        entry.baseY = _targetPos.y;
        if (immediate) {
          entry.group.position.copy(_targetPos);
          entry.group.quaternion.copy(_targetQuat);
        }
      });
    };

    const applyLighting = (mode: LightingMode) => {
      const bg = mode === "day" ? 0xeceef2 : 0x151821;
      scene.background = new THREE.Color(bg);
      scene.fog = new THREE.Fog(bg, 14, 36);
      hemiLight.color.setHex(mode === "day" ? 0xf8fafc : 0x64748b);
      hemiLight.groundColor.setHex(mode === "day" ? 0x94a3b8 : 0x0f172a);
      hemiLight.intensity = mode === "day" ? 0.9 : 0.45;
      keyLight.color.setHex(mode === "day" ? 0xfff6e8 : 0xffd6a5);
      keyLight.intensity = mode === "day" ? 1.8 : 1.5;
      rimLight.color.setHex(mode === "day" ? 0xc7dcff : 0x60a5fa);
      rimLight.intensity = mode === "day" ? 0.85 : 0.95;
      plinthMat.color.setHex(mode === "day" ? 0xf4f5f7 : 0x1f2430);
      centerDiscMat.color.setHex(mode === "day" ? 0xe2e8f0 : 0x2a3140);
      for (const entry of entries) {
        entry.frameMat.color.setHex(mode === "day" ? 0x1e2024 : 0xd6d3d1);
      }
    };

    applyLightingRef.current = applyLighting;
    applyLayoutRef.current = (mode) => computeTargets(mode, false);

    computeTargets(layoutRef.current, true);
    applyLighting(lightingRef.current);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 16;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.target.set(0, 0.35, 0);
    controls.autoRotate = !isSoftwareGl && autoOrbitRef.current;
    controls.autoRotateSpeed = 0.7;

    resetCameraRef.current = () => {
      camera.position.set(0, 2.6, 10.6);
      controls.target.set(0, 0.35, 0);
      controls.update();
    };

    // Raycasting for tap-to-open & hover lift
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;
    let hoveredEntry: FrameEntry | null = null;
    let lastHoverTime = 0;

    const findEntry = (obj: THREE.Object3D | null): FrameEntry | null => {
      let cur = obj;
      while (cur) {
        const hit = entries.find((e) => e.group === cur);
        if (hit) return hit;
        cur = cur.parent;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 7) return; // drag, not tap
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const entry = findEntry(hits[0].object);
        if (entry) {
          onOpenPhotoRef.current(entry.photo);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTime < 45) return;
      lastHoverTime = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      const next = hits.length > 0 ? findEntry(hits[0].object) : null;
      if (next !== hoveredEntry) {
        hoveredEntry = next;
        renderer.domElement.style.cursor = next ? "pointer" : "grab";
        setHoveredTitle(next ? `${next.photo.title} · ${next.photo.sceneCategory}` : null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointermove", onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      controls.autoRotate = !isSoftwareGl && autoOrbitRef.current;
      controls.update();

      sculpture.rotation.y += delta * 0.45;
      sculpture.position.y = -0.34 + Math.sin(elapsed * 1.4) * 0.06;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const hoverBoost = hoveredEntry === entry ? 0.24 : 0;
        const floatOffset = Math.sin(elapsed * 0.9 + i * 0.7) * 0.04;
        entry.group.position.x = THREE.MathUtils.damp(
          entry.group.position.x,
          entry.targetPos.x,
          5.5,
          delta
        );
        entry.group.position.z = THREE.MathUtils.damp(
          entry.group.position.z,
          entry.targetPos.z,
          5.5,
          delta
        );
        entry.group.position.y = THREE.MathUtils.damp(
          entry.group.position.y,
          entry.baseY + hoverBoost + floatOffset,
          6,
          delta
        );
        entry.group.quaternion.slerp(entry.targetQuat, 1 - Math.exp(-5.5 * delta));
        const targetScale = hoveredEntry === entry ? 1.06 : 1;
        const nextScale = THREE.MathUtils.damp(entry.group.scale.x, targetScale, 8, delta);
        entry.group.scale.setScalar(nextScale);
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controls.dispose();
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTextures.forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [visiblePhotos]);

  useEffect(() => {
    applyLayoutRef.current?.(layout);
  }, [layout]);

  useEffect(() => {
    applyLightingRef.current?.(lighting);
  }, [lighting]);

  const isDark = lighting === "evening";

  return (
    <div
      className={`fixed inset-0 z-50 ${
        isDark ? "bg-[#151821] text-white" : "bg-[#ECEEF2] text-zinc-900"
      }`}
    >
      <div ref={mountRef} className="absolute inset-0 h-full w-full touch-none" />

      {/* Minimal top-left title & top-right close */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 flex items-start justify-between gap-4">
        <div
          className={`pointer-events-auto rounded-2xl px-4 py-2.5 border ${
            isDark
              ? "bg-[#1E222E]/92 border-white/10 text-white"
              : "bg-white/95 border-zinc-200/90 text-zinc-900"
          }`}
        >
          <p className="text-sm font-semibold tracking-tight">3D Memory Gallery</p>
          <p
            className={`text-xs tabular-nums ${
              isDark ? "text-zinc-300" : "text-zinc-500"
            }`}
          >
            {hoveredTitle ||
              `${visiblePhotos.length} framed ${
                visiblePhotos.length === 1 ? "photo" : "photos"
              } · Drag to orbit, tap to open`}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Exit 3D gallery"
          className={`pointer-events-auto min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border cursor-pointer ${
            isDark
              ? "bg-[#1E222E]/92 border-white/15 text-white hover:bg-[#2A3040]"
              : "bg-white/95 border-zinc-200 text-zinc-800 hover:bg-zinc-100"
          }`}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Collapsible bottom control dock (solid/rgba surface — no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[94vw] pb-safe">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className={`pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium border cursor-pointer ${
            isDark
              ? "bg-[#1E222E]/92 border-white/10 text-zinc-200"
              : "bg-white/95 border-zinc-200 text-zinc-700"
          }`}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Hide controls
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Controls
            </>
          )}
        </button>

        {dockOpen && (
          <div
            className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 shadow-lg ${
              isDark
                ? "bg-[#1E222E]/95 border-white/12 text-white"
                : "bg-white/96 border-zinc-200/90 text-zinc-800"
            }`}
          >
            <div
              className={`inline-flex items-center rounded-xl p-0.5 ${
                isDark ? "bg-white/10" : "bg-zinc-100"
              }`}
            >
              {(["ring", "arc", "spiral"] as LayoutMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setLayout(mode)}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium capitalize cursor-pointer whitespace-nowrap shrink-0 ${
                    layout === mode
                      ? "bg-blue-600 text-white"
                      : isDark
                      ? "text-zinc-200 hover:text-white"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {categories.length > 1 && (
              <select
                aria-label="Filter 3D gallery by scene"
                value={sceneFilter}
                onChange={(e) => setSceneFilter(e.target.value)}
                className={`min-h-[36px] rounded-xl border px-2.5 text-xs font-medium cursor-pointer focus:outline-none ${
                  isDark
                    ? "border-white/15 bg-[#151821] text-white"
                    : "border-zinc-200 bg-white text-zinc-800"
                }`}
              >
                <option value="all">All scenes</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              aria-label={autoOrbit ? "Pause orbit" : "Play orbit"}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? "border-white/15 bg-white/5 text-white hover:bg-white/10"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {autoOrbit ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {autoOrbit ? "Orbit" : "Paused"}
            </button>

            <button
              type="button"
              onClick={() => setLighting((m) => (m === "day" ? "evening" : "day"))}
              aria-label="Switch lighting mood"
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? "border-white/15 bg-white/5 text-white hover:bg-white/10"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {isDark ? "Day" : "Evening"}
            </button>

            <button
              type="button"
              onClick={() => resetCameraRef.current?.()}
              aria-label="Reset camera view"
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border cursor-pointer ${
                isDark
                  ? "border-white/15 bg-white/5 text-white hover:bg-white/10"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
