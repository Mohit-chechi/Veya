'use client';

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { useReducedMotion } from 'motion/react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  Info,
  Layers,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  UserRound,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ANATOMY_ATTRIBUTION,
  ANATOMY_CATALOG_URL,
  ANATOMY_LAYERS,
  ANATOMY_MODEL_URLS,
  CAMERA_PRESETS,
  DEFAULT_ANATOMY_LAYERS,
  bodyAreaForStructure,
  humanizeStructureKey,
  isStructureInArea,
  type AnatomyCatalogEntry,
  type AnatomySex,
  type AnatomySystem,
  type CameraPreset,
} from './anatomy-region-map';

export interface AnatomyViewer3DProps {
  selectedTag: string;
  onSelectTag: (tag: string, structureLabel?: string) => void;
  allowedTags?: string[];
  noteCounts?: Record<string, number>;
  view: 'front' | 'back';
  onViewChange: (view: 'front' | 'back') => void;
  onFallbackTo2D: (reason?: string) => void;
  compact?: boolean;
}

interface Telemetry {
  variant: AnatomySex;
  loadMs: number;
  triangles: number;
  drawCalls: number;
  geometries: number;
  textures: number;
  meshes: number;
  jsHeapMB?: number;
}

declare global {
  interface Window {
    __VEYA_ANATOMY_METRICS__?: Telemetry;
  }
}

function disposeObjectTree(root: THREE.Object3D) {
  const disposedGeoms = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeoms.has(mesh.geometry)) {
      disposedGeoms.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.normalMap?.dispose();
      std.roughnessMap?.dispose();
      std.metalnessMap?.dispose();
      std.emissiveMap?.dispose();
      mat.dispose();
    }
  });
}

function resolveStructureName(node: THREE.Object3D): string | null {
  let curr: THREE.Object3D | null = node;
  while (curr) {
    if (curr.name && bodyAreaForStructure(curr.name)) {
      return curr.name;
    }
    curr = curr.parent;
  }
  return null;
}

const SYSTEM_NAMES: AnatomySystem[] = [
  'skin',
  'skeleton',
  'muscles',
  'organs',
  'vessels',
  'nerves',
];

const SELECT_EMISSIVE = new THREE.Color('#2563EB');
const HOVER_EMISSIVE = new THREE.Color('#0EA5E9');
const NO_EMISSIVE = new THREE.Color('#000000');

interface SceneContentProps {
  sex: AnatomySex;
  layers: Record<AnatomySystem, boolean>;
  catalog: AnatomyCatalogEntry[];
  selectedTag: string;
  selectedStructure: string | null;
  allowedTags?: string[];
  noteCounts?: Record<string, number>;
  presetRequest: { preset: CameraPreset; seq: number };
  zoomRequest: { delta: number; seq: number };
  reducedMotion: boolean;
  onLoaded: (meta: { loadMs: number; meshes: number; triangles: number }) => void;
  onLoadError: (msg: string) => void;
  onHover: (info: { key: string; label: string; tag: string } | null) => void;
  onPick: (key: string, label: string, tag: string) => void;
}

function AnatomyScene({
  sex,
  layers,
  catalog,
  selectedTag,
  selectedStructure,
  allowedTags,
  noteCounts,
  presetRequest,
  zoomRequest,
  reducedMotion,
  onLoaded,
  onLoadError,
  onHover,
  onPick,
}: SceneContentProps) {
  const { gl, camera, invalidate } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);
  const rootRef = useRef<THREE.Group | null>(null);
  const [loadedScene, setLoadedScene] = useState<THREE.Group | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const meshMetaRef = useRef<
    Map<
      THREE.Mesh,
      {
        key: string;
        system: AnatomySystem | null;
        origColor: THREE.Color;
        origOpacity: number;
        origTransparent: boolean;
        origDepthWrite: boolean;
      }
    >
  >(new Map());
  const camGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(...CAMERA_PRESETS.front.position),
    target: new THREE.Vector3(...CAMERA_PRESETS.front.target),
    active: false,
  });

  const catalogByKey = useMemo(() => {
    const map = new Map<string, AnatomyCatalogEntry>();
    for (const entry of catalog) map.set(entry.key, entry);
    return map;
  }, [catalog]);

  // Load exactly one GLB variant at a time and dispose previous GPU buffers immediately.
  useEffect(() => {
    let cancelled = false;
    let activeGroup: THREE.Group | null = null;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const startMs = performance.now();

    loader.load(
      ANATOMY_MODEL_URLS[sex],
      gltf => {
        if (cancelled) {
          disposeObjectTree(gltf.scene);
          return;
        }
        const scene = gltf.scene;
        activeGroup = scene;
        const metaMap = new Map<
          THREE.Mesh,
          {
            key: string;
            system: AnatomySystem | null;
            origColor: THREE.Color;
            origOpacity: number;
            origTransparent: boolean;
            origDepthWrite: boolean;
          }
        >();

        let meshCount = 0;
        let triCount = 0;
        const origSkinRaycasts: Array<{ mesh: THREE.Mesh; fn: THREE.Mesh['raycast'] }> = [];

        scene.traverse(obj => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshCount++;
          const geom = mesh.geometry;
          if (geom) {
            triCount += geom.index
              ? geom.index.count / 3
              : (geom.attributes.position?.count || 0) / 3;
          }

          // Clone material per mesh so highlighting one region never mutates siblings.
          const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const std = (rawMat ? rawMat.clone() : new THREE.MeshStandardMaterial()) as THREE.MeshStandardMaterial;
          mesh.material = std;

          // Determine system & catalog key by walking parents.
          let key = resolveStructureName(mesh) || mesh.name;
          let sys: AnatomySystem | null = null;
          let p: THREE.Object3D | null = mesh;
          while (p) {
            if (SYSTEM_NAMES.includes(p.name as AnatomySystem)) {
              sys = p.name as AnatomySystem;
              break;
            }
            p = p.parent;
          }
          if (sys === 'skin' || key === 'skin') {
            key = 'skin';
            sys = 'skin';
            std.color = new THREE.Color('#93C5FD');
            std.roughness = 0.78;
            std.metalness = 0.02;
            std.transparent = true;
            std.opacity = 0.19;
            std.depthWrite = false;
            std.side = THREE.FrontSide;
            // Let pointer events pass straight through translucent skin to internal organs/eyes/teeth.
            origSkinRaycasts.push({ mesh, fn: mesh.raycast.bind(mesh) });
            mesh.raycast = () => undefined;
          } else {
            std.roughness = Math.min(Math.max(std.roughness ?? 0.65, 0.35), 0.9);
            std.metalness = Math.min(std.metalness ?? 0.05, 0.15);
          }

          metaMap.set(mesh, {
            key,
            system: sys,
            origColor: std.color.clone(),
            origOpacity: std.opacity,
            origTransparent: std.transparent,
            origDepthWrite: std.depthWrite,
          });
        });

        // Gently center the body around X=0, Y=0 feet so both male & female frame identically.
        const box = new THREE.Box3().setFromObject(scene);
        const center = box.getCenter(new THREE.Vector3());
        scene.position.set(-center.x, -box.min.y, -center.z);
        scene.userData.__origSkinRaycasts = origSkinRaycasts;

        meshMetaRef.current = metaMap;
        setLoadedScene(scene);
        const loadMs = Math.round(performance.now() - startMs);
        onLoaded({ loadMs, meshes: meshCount, triangles: Math.round(triCount) });
        invalidate();
      },
      undefined,
      err => {
        if (cancelled) return;
        onLoadError(err instanceof Error ? err.message : 'Unable to load 3D anatomy model.');
      }
    );

    return () => {
      cancelled = true;
      meshMetaRef.current.clear();
      setLoadedScene(null);
      if (activeGroup) disposeObjectTree(activeGroup);
    };
  }, [sex, invalidate, onLoaded, onLoadError]);

  // Apply layer visibility and skin raycast toggle without remounting the GLB.
  useEffect(() => {
    if (!loadedScene) return;
    const onlySkinVisible =
      layers.skin &&
      !layers.skeleton &&
      !layers.muscles &&
      !layers.organs &&
      !layers.vessels &&
      !layers.nerves &&
      !layers.joints;

    for (const sys of SYSTEM_NAMES) {
      const grp = loadedScene.getObjectByName(sys);
      if (grp) grp.visible = layers[sys];
    }

    const origs = (loadedScene.userData.__origSkinRaycasts || []) as Array<{
      mesh: THREE.Mesh;
      fn: THREE.Mesh['raycast'];
    }>;
    for (const entry of origs) {
      entry.mesh.raycast = onlySkinVisible ? entry.fn : () => undefined;
    }

    // Highlight selected/hovered structure & selected body area cleanly.
    meshMetaRef.current.forEach((meta, mesh) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const isHovered = hoveredKey !== null && meta.key === hoveredKey;
      const isExact = selectedStructure !== null && meta.key === selectedStructure;
      const isInArea =
        Boolean(selectedTag) &&
        meta.key !== 'skin' &&
        isStructureInArea(meta.key, selectedTag);

      if (meta.key === 'skin') {
        const highlightSkin = selectedTag === 'Skin / hair';
        mat.color.copy(highlightSkin ? SELECT_EMISSIVE : meta.origColor);
        mat.opacity = highlightSkin ? 0.34 : 0.19;
        mat.emissive.copy(highlightSkin ? SELECT_EMISSIVE : NO_EMISSIVE);
        mat.emissiveIntensity = highlightSkin ? 0.25 : 0;
      } else if (isExact) {
        mat.emissive.copy(SELECT_EMISSIVE);
        mat.emissiveIntensity = 0.65;
      } else if (isHovered) {
        mat.emissive.copy(HOVER_EMISSIVE);
        mat.emissiveIntensity = 0.55;
      } else if (isInArea) {
        mat.emissive.copy(SELECT_EMISSIVE);
        mat.emissiveIntensity = 0.32;
      } else {
        mat.emissive.copy(NO_EMISSIVE);
        mat.emissiveIntensity = 0;
      }
      mat.needsUpdate = false;
    });

      // Expose live metrics after frame completes so drawCalls/geometries reflect the rendered frame.
      requestAnimationFrame(() => {
        window.__VEYA_ANATOMY_METRICS__ = {
          variant: sex,
          loadMs: window.__VEYA_ANATOMY_METRICS__?.loadMs ?? 0,
          triangles: window.__VEYA_ANATOMY_METRICS__?.triangles ?? 0,
          drawCalls: gl.info.render.calls,
          geometries: gl.info.memory.geometries,
          textures: gl.info.memory.textures,
          meshes: meshMetaRef.current.size,
          jsHeapMB:
            typeof performance !== 'undefined' &&
            'memory' in performance &&
            (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
              ? Math.round(
                  ((performance as unknown as { memory: { usedJSHeapSize: number } }).memory
                    .usedJSHeapSize /
                    1048576) *
                    10
                ) / 10
              : undefined,
        };
      });

    invalidate();
  }, [loadedScene, layers, selectedTag, selectedStructure, hoveredKey, sex, gl, invalidate]);

  // Camera preset transition (snaps instantly when prefers-reduced-motion is on).
  useEffect(() => {
    const preset = CAMERA_PRESETS[presetRequest.preset];
    const nextPos = new THREE.Vector3(...preset.position);
    const nextTarget = new THREE.Vector3(...preset.target);

    if (reducedMotion || presetRequest.seq === 0) {
      camera.position.copy(nextPos);
      if (controlsRef.current) {
        controlsRef.current.target.copy(nextTarget);
        controlsRef.current.update();
      } else {
        camera.lookAt(nextTarget);
      }
      camGoalRef.current.active = false;
      invalidate();
      return;
    }

    camGoalRef.current = { pos: nextPos, target: nextTarget, active: true };
    invalidate();
  }, [presetRequest, reducedMotion, camera, invalidate]);

  // Explicit +/- button zoom without hijacking regular page wheel scroll.
  useEffect(() => {
    if (zoomRequest.seq === 0 || !controlsRef.current) return;
    const ctrl = controlsRef.current;
    const offset = camera.position.clone().sub(ctrl.target);
    const nextLen = Math.min(4.2, Math.max(0.55, offset.length() + zoomRequest.delta));
    offset.setLength(nextLen);
    camera.position.copy(ctrl.target).add(offset);
    ctrl.update();
    invalidate();
  }, [zoomRequest, camera, invalidate]);

  useFrame((_, delta) => {
    const goal = camGoalRef.current;
    if (!goal.active || !controlsRef.current) return;
    const alpha = 1 - Math.exp(-8 * Math.min(delta, 0.05));
    camera.position.lerp(goal.pos, alpha);
    controlsRef.current.target.lerp(goal.target, alpha);
    controlsRef.current.update();
    if (
      camera.position.distanceTo(goal.pos) < 0.01 &&
      controlsRef.current.target.distanceTo(goal.target) < 0.01
    ) {
      camera.position.copy(goal.pos);
      controlsRef.current.target.copy(goal.target);
      controlsRef.current.update();
      goal.active = false;
    } else {
      invalidate();
    }
  });

  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      const key = resolveStructureName(e.object);
      if (!key) return;
      const tag = bodyAreaForStructure(key);
      if (!tag) return;
      if (allowedTags && !allowedTags.includes(tag)) return;
      if (hoveredKey !== key) {
        setHoveredKey(key);
        const label = catalogByKey.get(key)?.label || humanizeStructureKey(key);
        onHover({ key, label, tag });
        document.body.style.cursor = 'pointer';
      }
    },
    [allowedTags, catalogByKey, hoveredKey, onHover]
  );

  const handlePointerOut = useCallback(() => {
    if (hoveredKey !== null) {
      setHoveredKey(null);
      onHover(null);
      document.body.style.cursor = '';
    }
  }, [hoveredKey, onHover]);

  const handleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      const key = resolveStructureName(e.object);
      if (!key) return;
      const tag = bodyAreaForStructure(key);
      if (!tag) return;
      if (allowedTags && !allowedTags.includes(tag)) return;
      const label = catalogByKey.get(key)?.label || humanizeStructureKey(key);
      onPick(key, label, tag);
    },
    [allowedTags, catalogByKey, onPick]
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = '';
    };
  }, []);

  const joints = useMemo(
    () => catalog.filter(entry => entry.system === 'joints'),
    [catalog]
  );

  return (
    <>
      <hemisphereLight args={['#F8FAFC', '#DBEAFE', 1.4]} />
      <directionalLight position={[2.4, 3.2, 3.0]} intensity={1.65} color="#FFFFFF" />
      <directionalLight position={[-2.2, 1.8, -2.5]} intensity={0.85} color="#BAE6FD" />

      <group ref={rootRef}>
        {loadedScene && (
          <primitive
            object={loadedScene}
            onPointerMove={handlePointerMove}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
          />
        )}

        {loadedScene && layers.joints &&
          joints.map(joint => {
            const rawAnchor =
              sex === 'female' && joint.anchorFemale ? joint.anchorFemale : joint.anchor;
            if (!rawAnchor) return null;
            const mappedTag = bodyAreaForStructure(joint.key);
            if (!mappedTag) return null;
            if (allowedTags && !allowedTags.includes(mappedTag)) return null;
            const count = noteCounts?.[mappedTag] || 0;
            const active = selectedTag === mappedTag || selectedStructure === joint.key;
            const hovered = hoveredKey === joint.key;
            return (
              <group key={joint.key} position={rawAnchor}>
                <mesh
                  onPointerOver={e => {
                    e.stopPropagation();
                    setHoveredKey(joint.key);
                    onHover({ key: joint.key, label: joint.label, tag: mappedTag });
                    document.body.style.cursor = 'pointer';
                  }}
                  onPointerOut={handlePointerOut}
                  onClick={e => {
                    e.stopPropagation();
                    onPick(joint.key, joint.label, mappedTag);
                  }}
                >
                  <sphereGeometry args={[active || hovered ? 0.032 : 0.024, 16, 16]} />
                  <meshStandardMaterial
                    color={active ? '#2563EB' : count > 0 ? '#1D4ED8' : '#0EA5E9'}
                    emissive={active || hovered ? '#2563EB' : '#0EA5E9'}
                    emissiveIntensity={active ? 0.6 : 0.25}
                    roughness={0.35}
                  />
                </mesh>
                {count > 0 && (
                  <Html
                    position={[0, 0.045, 0]}
                    center
                    distanceFactor={2.6}
                    style={{ pointerEvents: 'none' }}
                  >
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2563EB] px-1 text-[9px] font-bold text-white shadow">
                      {count}
                    </span>
                  </Html>
                )}
              </group>
            );
          })}
      </group>

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.08}
        minDistance={0.55}
        maxDistance={4.2}
        minPolarAngle={0.25}
        maxPolarAngle={Math.PI - 0.15}
        onChange={() => invalidate()}
        onStart={() => {
          camGoalRef.current.active = false;
        }}
      />
    </>
  );
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode; onError: (msg: string) => void },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: Error, _info: ErrorInfo) {
    this.props.onError(err.message || 'WebGL renderer encountered an error.');
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export default function AnatomyViewer3D({
  selectedTag,
  onSelectTag,
  allowedTags,
  noteCounts,
  view,
  onViewChange,
  onFallbackTo2D,
  compact = false,
}: AnatomyViewer3DProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const [sex, setSex] = useState<AnatomySex>('male');
  const [layers, setLayers] = useState<Record<AnatomySystem, boolean>>(DEFAULT_ANATOMY_LAYERS);
  const [showLayers, setShowLayers] = useState(false);
  const [showCredits, setShowCredits] = useState(false);
  const [catalog, setCatalog] = useState<AnatomyCatalogEntry[]>([]);
  const [hovered, setHovered] = useState<{ key: string; label: string; tag: string } | null>(null);
  const [selectedStructure, setSelectedStructure] = useState<{ key: string; label: string } | null>(null);
  const [loadingMeta, setLoadingMeta] = useState<{ loaded: boolean; loadMs: number; triangles: number; error: string }>({
    loaded: false,
    loadMs: 0,
    triangles: 0,
    error: '',
  });
  const [presetRequest, setPresetRequest] = useState<{ preset: CameraPreset; seq: number }>({
    preset: view,
    seq: 0,
  });
  const [zoomRequest, setZoomRequest] = useState<{ delta: number; seq: number }>({
    delta: 0,
    seq: 0,
  });
  const [isMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const unmountingRef = useRef(false);
  const glCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    unmountingRef.current = false;
    return () => {
      unmountingRef.current = true;
      glCleanupRef.current?.();
      glCleanupRef.current = null;
    };
  }, []);

  // Sync external Front / Back tab changes into camera preset.
  useEffect(() => {
    setPresetRequest(prev =>
      prev.preset === view ? prev : { preset: view, seq: prev.seq + 1 }
    );
  }, [view]);

  useEffect(() => {
    let active = true;
    fetch(ANATOMY_CATALOG_URL)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('Catalog unavailable'))))
      .then((data: AnatomyCatalogEntry[]) => {
        if (active && Array.isArray(data)) setCatalog(data);
      })
      .catch(() => {
        /* Fallback humanized names remain available if catalog fetch fails */
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLoaded = useCallback(
    (meta: { loadMs: number; meshes: number; triangles: number }) => {
      setLoadingMeta({ loaded: true, loadMs: meta.loadMs, triangles: meta.triangles, error: '' });
      window.__VEYA_ANATOMY_METRICS__ = {
        ...(window.__VEYA_ANATOMY_METRICS__ || {
          drawCalls: 0,
          geometries: 0,
          textures: 0,
        }),
        variant: sex,
        loadMs: meta.loadMs,
        triangles: meta.triangles,
        meshes: meta.meshes,
      };
    },
    [sex]
  );

  const handleLoadError = useCallback(
    (msg: string) => {
      setLoadingMeta(prev => ({ ...prev, loaded: true, error: msg }));
      onFallbackTo2D(msg);
    },
    [onFallbackTo2D]
  );

  const handlePick = useCallback(
    (key: string, label: string, tag: string) => {
      setSelectedStructure({ key, label });
      onSelectTag(tag, label);
    },
    [onSelectTag]
  );

  const switchSex = (next: AnatomySex) => {
    if (next === sex) return;
    setLoadingMeta({ loaded: false, loadMs: 0, triangles: 0, error: '' });
    setSelectedStructure(null);
    setHovered(null);
    setSex(next);
  };

  return (
    <div className="relative flex flex-col gap-3">
      {/* Compact top control bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-full border border-[#CBD5E1] bg-white p-0.5"
          role="group"
          aria-label="Anatomy model variant"
        >
          {(['male', 'female'] as const).map(variant => (
            <button
              key={variant}
              type="button"
              aria-pressed={sex === variant}
              onClick={() => switchSex(variant)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold capitalize transition',
                sex === variant
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              )}
            >
              <UserRound size={12} aria-hidden="true" />
              {variant}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onViewChange('front');
              setPresetRequest(prev => ({ preset: 'head', seq: prev.seq + 1 }));
            }}
            className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] transition hover:border-[#2563EB] hover:text-[#1D4ED8]"
          >
            Focus Head
          </button>
          <button
            type="button"
            onClick={() => setShowLayers(v => !v)}
            aria-expanded={showLayers}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
              showLayers
                ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#2563EB]'
            )}
          >
            <Layers size={12} aria-hidden="true" />
            Layers
          </button>
        </div>
      </div>

      {/* Collapsible system layer pills */}
      {showLayers && (
        <div
          className="flex flex-wrap gap-1.5 rounded-2xl border border-[#DBEAFE] bg-white/90 p-2.5"
          role="group"
          aria-label="Visible anatomical systems"
        >
          {ANATOMY_LAYERS.map(layer => {
            const active = layers[layer.id];
            return (
              <button
                key={layer.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setLayers(prev => ({ ...prev, [layer.id]: !prev[layer.id] }))
                }
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                  active
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#BFDBFE]'
                )}
              >
                {layer.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive 3D Canvas */}
      <div
        className={cn(
          'relative w-full overflow-hidden rounded-2xl border border-[#DBEAFE] bg-[radial-gradient(circle_at_50%_30%,#FFFFFF_0%,#EFF6FF_58%,#EBFBF4_100%)]',
          compact ? 'h-[380px] sm:h-[430px]' : 'h-[430px] sm:h-[500px]'
        )}
        onWheel={e => {
          // Only allow wheel zoom when holding Ctrl/Cmd so normal page scrolling never jams.
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setZoomRequest(prev => ({
              delta: e.deltaY > 0 ? 0.25 : -0.25,
              seq: prev.seq + 1,
            }));
          }
        }}
      >
        {!loadingMeta.loaded && !loadingMeta.error && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/55 backdrop-blur-[2px]">
            <Loader2 size={24} className="animate-spin text-[#2563EB]" />
            <p className="text-xs font-semibold text-[#0F172A]">
              Loading {sex} 3D anatomy ({sex === 'male' ? '7.6' : '8.1'} MB)…
            </p>
            <p className="text-[11px] text-[#64748B]">
              One variant loaded at a time · use 2D view anytime
            </p>
          </div>
        )}

        {/* Hover structure chip */}
        {hovered && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 rounded-xl border border-[#BFDBFE] bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur">
            <p className="text-xs font-bold text-[#0F172A]">{hovered.label}</p>
            <p className="text-[11px] font-medium text-[#2563EB]">
              Maps to: {hovered.tag} · Click to select
            </p>
          </div>
        )}

        {/* Selected structure badge */}
        {!hovered && selectedStructure && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 rounded-xl border border-[#DBEAFE] bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
              Selected in 3D
            </p>
            <p className="text-xs font-bold text-[#0F172A]">{selectedStructure.label}</p>
          </div>
        )}

        <CanvasErrorBoundary onError={onFallbackTo2D}>
          <Canvas
            frameloop="demand"
            dpr={[1, isMobile ? 1.25 : 1.75]}
            camera={{
              position: CAMERA_PRESETS[view].position,
              fov: 38,
              near: 0.05,
              far: 20,
            }}
            gl={{
              antialias: true,
              alpha: true,
              powerPreference: 'default',
            }}
            onCreated={({ gl }) => {
              const handleLost = (evt: Event) => {
                evt.preventDefault();
                if (unmountingRef.current || !gl.domElement.isConnected) return;
                onFallbackTo2D('WebGL graphics context was interrupted.');
              };
              gl.domElement.addEventListener('webglcontextlost', handleLost);
              glCleanupRef.current = () => {
                gl.domElement.removeEventListener('webglcontextlost', handleLost);
              };
            }}
          >
            <AnatomyScene
              sex={sex}
              layers={layers}
              catalog={catalog}
              selectedTag={selectedTag}
              selectedStructure={selectedStructure?.key || null}
              allowedTags={allowedTags}
              noteCounts={noteCounts}
              presetRequest={presetRequest}
              zoomRequest={zoomRequest}
              reducedMotion={reducedMotion}
              onLoaded={handleLoaded}
              onLoadError={handleLoadError}
              onHover={setHovered}
              onPick={handlePick}
            />
          </Canvas>
        </CanvasErrorBoundary>

        {/* Bottom-right zoom & reset controls */}
        <div
          className="absolute right-3 bottom-3 z-20 inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white/95 p-1 shadow-sm backdrop-blur"
          role="group"
          aria-label="3D view controls"
        >
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() =>
              setZoomRequest(prev => ({ delta: 0.35, seq: prev.seq + 1 }))
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            aria-label="Reset camera"
            onClick={() => {
              onViewChange('front');
              setPresetRequest(prev => ({ preset: 'reset', seq: prev.seq + 1 }));
            }}
            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
          >
            <RotateCcw size={12} /> Reset
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() =>
              setZoomRequest(prev => ({ delta: -0.35, seq: prev.seq + 1 }))
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      {/* Instructions + always-visible CC BY 4.0 attribution */}
      <div className="space-y-1.5 text-[11px] text-[#64748B]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Drag to rotate · Pinch or +/− to zoom · Click a region to select</span>
          <button
            type="button"
            onClick={() => setShowCredits(v => !v)}
            className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
          >
            <Info size={12} aria-hidden="true" />
            {showCredits ? 'Hide license' : 'Full license'}
          </button>
        </div>
        <p className="text-[10px] leading-snug text-[#64748B]">
          Model: <strong>BodyParts3D</strong> © DBCLS, <strong>HuBMAP HRA</strong> &amp; <strong>MakeHuman</strong> (CC0), via <strong>open-anatomy-3d</strong> (
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#1D4ED8] underline"
          >
            CC BY 4.0
          </a>
          ). Not for diagnosis.
        </p>
      </div>

      {showCredits && (
        <div className="rounded-xl border border-[#DBEAFE] bg-white px-3.5 py-2.5 text-[11px] leading-relaxed text-[#475569]">
          <p>{ANATOMY_ATTRIBUTION}</p>
          <p className="mt-1">
            Source:{' '}
            <a
              href="https://github.com/MervinR07/open-anatomy-3d"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-[#2563EB] underline"
            >
              MervinR07/open-anatomy-3d
            </a>{' '}
            · Licence copy: <code>/models/LICENSE-MODELS.md</code> &amp; <code>/models/ATTRIBUTION.md</code>.
          </p>
        </div>
      )}
    </div>
  );
}
