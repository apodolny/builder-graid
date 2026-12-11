import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import {
  Armchair,
  Box,
  Camera,
  Compass,
  DoorClosed,
  DoorOpen,
  Download,
  Eye,
  Footprints,
  Lightbulb,
  Minus,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Tag,
} from 'lucide-react';
import { getElementFootprint } from '@shared/geometry';
import type { DesignOption, Project } from '@shared/schema';
import { formatDimension } from '@shared/units';
import {
  buildKitchenScene,
  IN_TO_FT,
  type BuiltKitchenScene,
  type DoorStateOverride3D,
  type LightingMood3D,
  type RenderStyle3D,
} from '../three/buildKitchenScene';
import {
  disposeObject3D,
  loadExternalModel,
  normalizeAndFitModel,
} from '../three/customModelLoader';
import {
  clampEyeHeightIn,
  collidesWithObstacles,
  computeElementLabelAnchor3D,
  computeJoystickVector,
  computeSeatCameraPose,
  DEFAULT_STANDING_EYE_IN,
  deriveSeatedEyeHeights,
  findSafeWalkSpot,
  MAX_EYE_HEIGHT_IN,
  MIN_EYE_HEIGHT_IN,
  type LabelAnchor3D,
  type WalkPosture,
} from '../three/walkthroughCamera';

import { PhotorealModal } from './PhotorealModal';
import type { SelectionTarget } from './PlanCanvas';

interface Kitchen3DViewProps {
  project: Project;
  option: DesignOption;
  selection?: SelectionTarget;
  onSelect?: (sel: SelectionTarget) => void;
  onOpenCustomAppliance?: () => void;
}

type CameraMode = 'orbit' | 'walk';
type ViewPreset = 'dollhouse' | 'entry' | 'island' | 'sink' | 'cooktop' | 'dining';

export const Kitchen3DView: React.FC<Kitchen3DViewProps> = ({
  project,
  option,
  selection,
  onSelect,
  onOpenCustomAppliance,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const ceilingHeightIn = project.room.ceilingHeight || 96;
  const maxEyeHeightIn = Math.max(
    MIN_EYE_HEIGHT_IN + 6,
    Math.min(MAX_EYE_HEIGHT_IN, ceilingHeightIn - 6)
  );

  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [renderStyle, setRenderStyle] = useState<RenderStyle3D>('ultra');
  const [lightingMood, setLightingMood] = useState<LightingMood3D>('daylight');
  const [photorealCapture, setPhotorealCapture] = useState<string | null>(null);
  const [exportingGlb, setExportingGlb] = useState(false);
  const [smartCutaway, setSmartCutaway] = useState<boolean>(true);
  const [showMepLights, setShowMepLights] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(false);
  const [doorOverride, setDoorOverride] = useState<DoorStateOverride3D>('auto');
  const [showEmptyLabelHint, setShowEmptyLabelHint] = useState<boolean>(false);
  const [joystickUi, setJoystickUi] = useState<{ active: boolean; knobX: number; knobY: number }>({
    active: false,
    knobX: 0,
    knobY: 0,
  });
  const [activePreset, setActivePreset] = useState<ViewPreset>('dollhouse');
  const [posture, setPosture] = useState<WalkPosture>('stand');
  const [eyeHeightsIn, setEyeHeightsIn] = useState<Record<WalkPosture, number>>(() => ({
    stand: DEFAULT_STANDING_EYE_IN,
    ...deriveSeatedEyeHeights(DEFAULT_STANDING_EYE_IN, ceilingHeightIn),
  }));
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hudCoords, setHudCoords] = useState<{ xIn: number; yIn: number }>({
    xIn: project.room.width / 2,
    yIn: project.room.depth / 2,
  });

  const activeEyeHeightIn = clampEyeHeightIn(eyeHeightsIn[posture], ceilingHeightIn);
  const targetEyeHeightFtRef = useRef<number>(activeEyeHeightIn * IN_TO_FT);
  targetEyeHeightFtRef.current = activeEyeHeightIn * IN_TO_FT;

  const postureRef = useRef<WalkPosture>(posture);
  postureRef.current = posture;
  const ceilingHeightInRef = useRef<number>(ceilingHeightIn);
  ceilingHeightInRef.current = ceilingHeightIn;
  const seatCycleIdxRef = useRef<number>(0);

  const seatingElements = useMemo(
    () => option.elements.filter((e) => e.category === 'seating'),
    [option.elements]
  );
  const hasDiningTable = useMemo(
    () => option.elements.some((e) => e.category === 'furniture'),
    [option.elements]
  );
  const customOpenCount = useMemo(
    () => option.elements.filter((e) => e.doorsOpen).length,
    [option.elements]
  );
  const customOpenCountRef = useRef<number>(customOpenCount);
  customOpenCountRef.current = customOpenCount;

  const cycleDoorOverride = useCallback(() => {
    setDoorOverride((prev) => {
      if (customOpenCountRef.current > 0) {
        return prev === 'auto' ? 'open' : prev === 'open' ? 'closed' : 'auto';
      }
      return prev === 'open' ? 'auto' : 'open';
    });
  }, []);
  const labeledElements = useMemo(
    () =>
      option.elements
        .filter((e) => Boolean(e.purpose && e.purpose.trim().length > 0))
        .map((el) => ({
          el,
          purpose: el.purpose!.trim(),
          anchor: computeElementLabelAnchor3D(el),
        })),
    [option.elements]
  );

  useEffect(() => {
    if (labeledElements.length > 0 && showEmptyLabelHint) {
      setShowEmptyLabelHint(false);
    }
  }, [labeledElements.length, showEmptyLabelHint]);

  // Update active posture's eye height (adjusting stand height also keeps sit/stool proportional)
  const updateEyeHeightIn = useCallback((nextIn: number, forPosture?: WalkPosture) => {
    const p = forPosture ?? postureRef.current;
    const clamped = clampEyeHeightIn(nextIn, ceilingHeightInRef.current);
    setEyeHeightsIn((prev) => {
      if (p === 'stand') {
        return {
          stand: clamped,
          ...deriveSeatedEyeHeights(clamped, ceilingHeightInRef.current),
        };
      }
      return { ...prev, [p]: clamped };
    });
  }, []);

  // Mutable refs shared with the requestAnimationFrame loop
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const smartCutawayRef = useRef<boolean>(smartCutaway);
  smartCutawayRef.current = smartCutaway;
  const showMepLightsRef = useRef<boolean>(showMepLights);
  showMepLightsRef.current = showMepLights;
  const showLabelsRef = useRef<boolean>(showLabels);
  showLabelsRef.current = showLabels;
  const labeledElementsRef = useRef<
    Array<{ el: DesignOption['elements'][number]; purpose: string; anchor: LabelAnchor3D }>
  >(labeledElements);
  labeledElementsRef.current = labeledElements;
  const labelDomRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const envTexRef = useRef<THREE.Texture | null>(null);
  const renderStyleRef = useRef<RenderStyle3D>(renderStyle);
  renderStyleRef.current = renderStyle;
  const builtRef = useRef<BuiltKitchenScene | null>(null);

  const captureViewportPng = useCallback((): string => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return '';
    if (renderStyleRef.current === 'ultra' && composerRef.current) {
      composerRef.current.render();
    } else {
      renderer.render(scene, camera);
    }
    return renderer.domElement.toDataURL('image/png');
  }, []);

  const handleOpenPhotoreal = useCallback(() => {
    const dataUrl = captureViewportPng();
    if (dataUrl) setPhotorealCapture(dataUrl);
  }, [captureViewportPng]);

  const handleExportGlb = useCallback(() => {
    const built = builtRef.current;
    if (!built || exportingGlb) return;
    setExportingGlb(true);
    try {
      const exporter = new GLTFExporter();
      exporter.parse(
        built.root,
        (result) => {
          setExportingGlb(false);
          if (!(result instanceof ArrayBuffer)) return;
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${project.id}-${option.id}.glb`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        (err) => {
          setExportingGlb(false);
          console.error('[3D] GLB export failed:', err);
        },
        { binary: true }
      );
    } catch {
      setExportingGlb(false);
    }
  }, [exportingGlb, option.id, project.id]);

  const walkPoseRef = useRef({
    pos: new THREE.Vector3(
      project.room.width * IN_TO_FT * 0.72,
      DEFAULT_STANDING_EYE_IN * IN_TO_FT,
      project.room.depth * IN_TO_FT * 0.78
    ),
    yaw: Math.PI * 0.25, // Looking toward NW corner
    pitch: -0.06,
  });
  const keysRef = useRef<Set<string>>(new Set());
  const joystickVecRef = useRef<{ strafe: number; forward: number }>({ strafe: 0, forward: 0 });
  const joystickDragRef = useRef<{
    pointerId: number | null;
    centerX: number;
    centerY: number;
  }>({ pointerId: null, centerX: 0, centerY: 0 });
  const lookDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
  }>({
    active: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  // Reset joystick if leaving walk mode
  useEffect(() => {
    if (cameraMode !== 'walk') {
      joystickVecRef.current = { strafe: 0, forward: 0 };
      joystickDragRef.current.pointerId = null;
      setJoystickUi({ active: false, knobX: 0, knobY: 0 });
    }
  }, [cameraMode]);

  const JOYSTICK_MAX_RADIUS = 34;

  const handleJoystickPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    joystickDragRef.current = { pointerId: e.pointerId, centerX, centerY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const next = computeJoystickVector(
      e.clientX - centerX,
      e.clientY - centerY,
      JOYSTICK_MAX_RADIUS
    );
    joystickVecRef.current = { strafe: next.strafe, forward: next.forward };
    setJoystickUi({ active: true, knobX: next.knobX, knobY: next.knobY });
  }, []);

  const handleJoystickPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickDragRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    const next = computeJoystickVector(
      e.clientX - joystickDragRef.current.centerX,
      e.clientY - joystickDragRef.current.centerY,
      JOYSTICK_MAX_RADIUS
    );
    joystickVecRef.current = { strafe: next.strafe, forward: next.forward };
    setJoystickUi({ active: true, knobX: next.knobX, knobY: next.knobY });
  }, []);

  const handleJoystickPointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickDragRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    joystickDragRef.current.pointerId = null;
    joystickVecRef.current = { strafe: 0, forward: 0 };
    setJoystickUi({ active: false, knobX: 0, knobY: 0 });
  }, []);

  const applyWalkCamera = useCallback(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    const { pos, yaw, pitch } = walkPoseRef.current;
    cam.position.copy(pos);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = yaw;
    cam.rotation.x = pitch;
    cam.rotation.z = 0;
  }, []);

  const jumpToPreset = useCallback(
    (preset: ViewPreset) => {
      setActivePreset(preset);
      const cam = cameraRef.current;
      const controls = controlsRef.current;
      const built = builtRef.current;
      if (!cam || !controls || !built) return;

      const { width: roomW, depth: roomD, height: roomH } = built.roomSizeFt;
      const center = built.roomCenter;

      if (preset === 'dollhouse') {
        setCameraMode('orbit');
        cam.fov = 48;
        cam.updateProjectionMatrix();
        const dist = Math.max(roomW, roomD) * 1.15;
        cam.position.set(center.x + dist * 0.72, roomH * 1.48, center.z + dist * 0.85);
        controls.target.set(center.x, 2.6, center.z);
        controls.enabled = true;
        controls.update();
        return;
      }

      // Walkthrough preset viewpoints
      let targetX = center.x;
      let targetZ = center.z;
      let lookX = center.x;
      let lookZ = center.z;
      let lookY = 3.6;

      if (preset === 'entry') {
        targetX = roomW - 1.6;
        targetZ = roomD - 1.6;
        lookX = roomW * 0.35;
        lookZ = roomD * 0.28;
        lookY = 3.8;
      } else if (preset === 'island') {
        const isl = option.elements.find((e) => e.category === 'island');
        if (isl) {
          const fp = getElementFootprint(isl);
          // Stand 3.2 ft off the seating (back) side of the island looking across it
          const backDx = -fp.frontDir.dx;
          const backDz = -fp.frontDir.dy;
          targetX = fp.cx * IN_TO_FT + backDx * (fp.h * IN_TO_FT * 0.5 + 2.8);
          targetZ = fp.cy * IN_TO_FT + backDz * (fp.h * IN_TO_FT * 0.5 + 2.8);
          lookX = fp.cx * IN_TO_FT;
          lookZ = fp.cy * IN_TO_FT - fp.frontDir.dy * 2.5;
          lookY = 3.4;
        }
      } else if (preset === 'sink') {
        const sink =
          option.elements.find((e) => e.type === 'sink') ??
          option.elements.find((e) => e.type === 'sink_base');
        if (sink) {
          const fp = getElementFootprint(sink);
          targetX = fp.cx * IN_TO_FT + fp.frontDir.dx * 3.0;
          targetZ = fp.cy * IN_TO_FT + fp.frontDir.dy * 3.0;
          lookX = fp.cx * IN_TO_FT;
          lookZ = fp.cy * IN_TO_FT;
          lookY = 4.0;
        }
      } else if (preset === 'cooktop') {
        const cook =
          option.elements.find((e) => e.type === 'range') ??
          option.elements.find((e) => e.type === 'cooktop');
        if (cook) {
          const fp = getElementFootprint(cook);
          targetX = fp.cx * IN_TO_FT + fp.frontDir.dx * 3.2;
          targetZ = fp.cy * IN_TO_FT + fp.frontDir.dy * 3.2;
          lookX = fp.cx * IN_TO_FT;
          lookZ = fp.cy * IN_TO_FT;
          lookY = 3.6;
        }
      } else if (preset === 'dining') {
        const table = option.elements.find((e) => e.category === 'furniture');
        if (table) {
          const fp = getElementFootprint(table);
          targetX = fp.cx * IN_TO_FT + (fp.w * IN_TO_FT * 0.5 + 3.2);
          targetZ = fp.cy * IN_TO_FT + (fp.h * IN_TO_FT * 0.5 + 2.4);
          lookX = fp.cx * IN_TO_FT;
          lookZ = fp.cy * IN_TO_FT;
          lookY = 2.8;
        }
      }

      const eyeFt = targetEyeHeightFtRef.current;
      const safe = findSafeWalkSpot(targetX, targetZ, built.obstacles, roomW, roomD);
      const dx = lookX - safe.x;
      const dz = lookZ - safe.z;
      const horiz = Math.hypot(dx, dz) || 1;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.max(-0.6, Math.min(0.45, Math.atan2(lookY - eyeFt, horiz)));

      walkPoseRef.current.pos.set(safe.x, eyeFt, safe.z);
      walkPoseRef.current.yaw = yaw;
      walkPoseRef.current.pitch = pitch;

      controls.enabled = false;
      cam.fov = 62;
      cam.updateProjectionMatrix();
      setCameraMode('walk');
      applyWalkCamera();
    },
    [option.elements, applyWalkCamera]
  );

  // Hop directly onto a dining chair, bench, or counter stool in Walkthrough mode
  const sitInNextSeat = useCallback(() => {
    const cam = cameraRef.current;
    const controls = controlsRef.current;
    const built = builtRef.current;
    if (!cam || !controls || !built || seatingElements.length === 0) return;

    const selectedSeat =
      selection?.kind === 'element'
        ? seatingElements.find((s) => s.id === selection.id)
        : undefined;
    const seat =
      selectedSeat ?? seatingElements[seatCycleIdxRef.current % seatingElements.length];
    seatCycleIdxRef.current = (seatCycleIdxRef.current + 1) % seatingElements.length;

    const nextPosture: 'sit' | 'stool' = seat.type === 'bar_stool' ? 'stool' : 'sit';
    const nextEyeIn = clampEyeHeightIn(eyeHeightsIn[nextPosture], ceilingHeightInRef.current);
    const { width: roomW, depth: roomD } = built.roomSizeFt;
    const pose = computeSeatCameraPose(
      seat,
      option.elements,
      built.obstacles,
      roomW,
      roomD,
      nextEyeIn
    );

    setPosture(pose.posture);
    targetEyeHeightFtRef.current = nextEyeIn * IN_TO_FT;
    walkPoseRef.current.pos.set(pose.x, nextEyeIn * IN_TO_FT, pose.z);
    walkPoseRef.current.yaw = pose.yaw;
    walkPoseRef.current.pitch = pose.pitch;

    controls.enabled = false;
    cam.fov = 62;
    cam.updateProjectionMatrix();
    setCameraMode('walk');
    setActivePreset(pose.posture === 'stool' ? 'island' : 'dining');
    applyWalkCamera();
  }, [seatingElements, selection, eyeHeightsIn, option.elements, applyWalkCamera]);

  // Switch cleanly between Orbit and Walkthrough when mode button is clicked
  const switchCameraMode = useCallback(
    (nextMode: CameraMode) => {
      if (nextMode === cameraMode) return;
      if (nextMode === 'orbit') {
        jumpToPreset('dollhouse');
      } else {
        jumpToPreset('entry');
      }
    },
    [cameraMode, jumpToPreset]
  );

  // Initialize Three.js WebGLRenderer, Camera, Controls, and Render Loop once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'WebGL could not be initialized in this browser.'
      );
      return;
    }

    const initW = container.clientWidth || 800;
    const initH = Math.max(1, container.clientHeight || 600);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(initW, initH);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141921);
    scene.environmentIntensity = 0.26;
    sceneRef.current = scene;

    // Subtle studio IBL reflections for realistic metals, stone, glass & water
    let pmrem: THREE.PMREMGenerator | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.04);
      roomEnv.dispose();
      envTexRef.current = envRT.texture;
      scene.environment = envRT.texture;
    } catch {
      envTexRef.current = null;
    }

    const camera = new THREE.PerspectiveCamera(48, initW / initH, 0.35, 320);
    cameraRef.current = camera;

    // Post-processing composer for Ultra PBR mode (4x MSAA + HiDPI GTAO contact shadows)
    let composer: EffectComposer | null = null;
    let gtaoPass: GTAOPass | null = null;
    let composerRT: THREE.WebGLRenderTarget | null = null;
    try {
      composerRT = new THREE.WebGLRenderTarget(
        Math.max(1, Math.round(initW * dpr)),
        Math.max(1, Math.round(initH * dpr)),
        {
          type: THREE.HalfFloatType,
          samples: renderer.capabilities.isWebGL2 ? 4 : 0,
        }
      );
      composer = new EffectComposer(renderer, composerRT);
      composer.addPass(new RenderPass(scene, camera));

      gtaoPass = new GTAOPass(
        scene,
        camera,
        Math.max(1, Math.round(initW * dpr)),
        Math.max(1, Math.round(initH * dpr))
      );
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = 0.42;
      gtaoPass.updateGtaoMaterial({
        radius: 0.34,
        distanceExponent: 1.7,
        thickness: 0.45,
        scale: 1.0,
        samples: 12,
      });
      composer.addPass(gtaoPass);
      composer.addPass(new OutputPass());
      composer.setPixelRatio(dpr);
      composer.setSize(initW, initH);
      composerRef.current = composer;
    } catch {
      composerRT?.dispose();
      composerRT = null;
      composer = null;
      composerRef.current = null;
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 4;
    controls.maxDistance = 75;
    controlsRef.current = controls;

    // ResizeObserver for crisp resizing
    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(w, h);
      composer?.setPixelRatio(nextDpr);
      composer?.setSize(w, h);
    });
    ro.observe(container);

    // Keyboard listeners for WASD / Arrow walkthrough + C (sit/stand) + Q/E (eye height)
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'l' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShowLabels((prev) => {
          const next = !prev;
          if (next && labeledElementsRef.current.length === 0) {
            setShowEmptyLabelHint(true);
          } else {
            setShowEmptyLabelHint(false);
          }
          return next;
        });
        return;
      }
      if (k === 'o' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        cycleDoorOverride();
        return;
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        keysRef.current.add(k);
        if (cameraModeRef.current === 'walk') {
          e.preventDefault();
        }
        return;
      }
      if (cameraModeRef.current !== 'walk') return;
      if (k === 'c' && !e.repeat) {
        e.preventDefault();
        setPosture((prev) => (prev === 'stand' ? 'sit' : 'stand'));
      } else if (k === 'e' || k === '=' || k === '+') {
        e.preventDefault();
        const curIn = Math.round(targetEyeHeightFtRef.current / IN_TO_FT);
        updateEyeHeightIn(curIn + 1);
      } else if (k === 'q' || k === '-' || k === '_') {
        e.preventDefault();
        const curIn = Math.round(targetEyeHeightFtRef.current / IN_TO_FT);
        updateEyeHeightIn(curIn - 1);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Pointer drag-look in Walkthrough mode + click-to-select Raycaster in Orbit mode
    const domEl = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const orbitClickStart = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      if (cameraModeRef.current === 'walk') {
        if (!lookDragRef.current.active) {
          lookDragRef.current = {
            active: true,
            pointerId: e.pointerId,
            lastX: e.clientX,
            lastY: e.clientY,
          };
          domEl.setPointerCapture?.(e.pointerId);
        }
      } else {
        orbitClickStart.x = e.clientX;
        orbitClickStart.y = e.clientY;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (
        cameraModeRef.current !== 'walk' ||
        !lookDragRef.current.active ||
        lookDragRef.current.pointerId !== e.pointerId
      ) {
        return;
      }
      const dx = e.clientX - lookDragRef.current.lastX;
      const dy = e.clientY - lookDragRef.current.lastY;
      lookDragRef.current.lastX = e.clientX;
      lookDragRef.current.lastY = e.clientY;
      const sens = e.pointerType === 'touch' ? 0.0052 : 0.0042;
      walkPoseRef.current.yaw -= dx * sens;
      walkPoseRef.current.pitch = Math.max(
        -1.15,
        Math.min(1.15, walkPoseRef.current.pitch - dy * sens)
      );
    };
    const onPointerUp = (e: PointerEvent) => {
      if (cameraModeRef.current === 'walk') {
        if (lookDragRef.current.pointerId === e.pointerId) {
          lookDragRef.current.active = false;
          lookDragRef.current.pointerId = null;
        }
        return;
      }
      // Click-to-select element in Orbit mode (only if user didn't drag to orbit)
      if (
        e.button === 0 &&
        onSelectRef.current &&
        builtRef.current &&
        Math.hypot(e.clientX - orbitClickStart.x, e.clientY - orbitClickStart.y) < 5
      ) {
        const rect = domEl.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(builtRef.current.selectableMeshes, true);
        const hitElId = hits.find((h) => typeof h.object.userData?.elementId === 'string')?.object
          .userData.elementId as string | undefined;
        onSelectRef.current(hitElId ? { kind: 'element', id: hitElId } : null);
      }
    };
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);

    // Animation loop
    let animId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    const projVec = new THREE.Vector3();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const built = builtRef.current;
      if (built) {
        // Toggle MEP glowing fixtures & lights
        built.mepLightingGroup.visible = showMepLightsRef.current;

        if (cameraModeRef.current === 'walk') {
          // Always show all walls & ceiling during First-Person Walkthrough
          built.ceilingGroup.visible = true;
          for (const cw of built.cutawayWalls) {
            cw.group.visible = true;
            cw.attachedGroups.forEach((g) => (g.visible = true));
          }

          // WASD / Arrow + Touch Virtual Joystick movement with sliding collision detection
          const keys = keysRef.current;
          const joy = joystickVecRef.current;
          let fwd = joy.forward;
          let strafe = joy.strafe;
          if (keys.has('w') || keys.has('arrowup')) fwd += 1;
          if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
          if (keys.has('d') || keys.has('arrowright')) strafe += 1;
          if (keys.has('a') || keys.has('arrowleft')) strafe -= 1;

          const inputMag = Math.hypot(fwd, strafe);
          if (inputMag > 0.001) {
            const clampedMag = Math.min(1, inputMag);
            const baseSpeed = postureRef.current === 'stand' ? 4.8 : 3.4;
            const speed = keys.has('shift') ? baseSpeed * 1.75 : baseSpeed; // ft/s
            const yaw = walkPoseRef.current.yaw;
            const forwardX = -Math.sin(yaw);
            const forwardZ = -Math.cos(yaw);
            const rightX = Math.cos(yaw);
            const rightZ = -Math.sin(yaw);

            let vx = forwardX * fwd + rightX * strafe;
            let vz = forwardZ * fwd + rightZ * strafe;
            const len = Math.hypot(vx, vz) || 1;
            vx = (vx / len) * speed * clampedMag * dt;
            vz = (vz / len) * speed * clampedMag * dt;

            const cur = walkPoseRef.current.pos;
            const { width: rw, depth: rd } = built.roomSizeFt;
            const nextX = cur.x + vx;
            const nextZ = cur.z + vz;

            if (!collidesWithObstacles(nextX, cur.z, built.obstacles, rw, rd)) {
              cur.x = nextX;
            }
            if (!collidesWithObstacles(cur.x, nextZ, built.obstacles, rw, rd)) {
              cur.z = nextZ;
            }
          }

          // Smoothly glide vertical eye height when changing walking height or sitting/standing
          const curY = walkPoseRef.current.pos.y;
          const targetY = targetEyeHeightFtRef.current;
          if (Math.abs(targetY - curY) > 0.002) {
            walkPoseRef.current.pos.y = curY + (targetY - curY) * Math.min(1, dt * 11);
          } else {
            walkPoseRef.current.pos.y = targetY;
          }

          applyWalkCamera();

          hudTimer += dt;
          if (hudTimer > 0.15) {
            hudTimer = 0;
            setHudCoords({
              xIn: Math.round(walkPoseRef.current.pos.x / IN_TO_FT),
              yIn: Math.round(walkPoseRef.current.pos.z / IN_TO_FT),
            });
          }
        } else {
          // Orbit / Dollhouse mode with Smart Wall & Ceiling Cutaway
          controls.update();
          const cutawayOn = smartCutawayRef.current;
          built.ceilingGroup.visible = !cutawayOn;

          if (cutawayOn) {
            const camDir = new THREE.Vector3(
              camera.position.x - built.roomCenter.x,
              0,
              camera.position.z - built.roomCenter.z
            ).normalize();
            for (const cw of built.cutawayWalls) {
              // Hide perimeter walls standing between camera and room interior
              const shouldHide =
                cw.side !== 'interior' && camDir.dot(cw.outwardNormal) > 0.18;
              cw.group.visible = !shouldHide;
              cw.attachedGroups.forEach((g) => (g.visible = !shouldHide));
            }
          } else {
            for (const cw of built.cutawayWalls) {
              cw.group.visible = true;
              cw.attachedGroups.forEach((g) => (g.visible = true));
            }
          }
        }
      }

      if (renderStyleRef.current === 'ultra' && composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Project floating 3D cabinet purpose labels into crisp 2D screen coordinates
      const labelsVisible = showLabelsRef.current;
      const items = labeledElementsRef.current;
      if (items.length > 0) {
        const viewW = container.clientWidth || 800;
        const viewH = Math.max(1, container.clientHeight || 600);
        for (const item of items) {
          const node = labelDomRefs.current.get(item.el.id);
          if (!node) continue;
          if (!labelsVisible) {
            node.style.display = 'none';
            continue;
          }
          projVec.set(item.anchor.x, item.anchor.y, item.anchor.z);
          const dist = camera.position.distanceTo(projVec);
          projVec.project(camera);

          const inView =
            projVec.z >= -1 &&
            projVec.z <= 1 &&
            projVec.x >= -1.08 &&
            projVec.x <= 1.08 &&
            projVec.y >= -1.08 &&
            projVec.y <= 1.08;

          if (!inView) {
            node.style.display = 'none';
            continue;
          }

          const sx = (projVec.x * 0.5 + 0.5) * viewW;
          const sy = (-projVec.y * 0.5 + 0.5) * viewH;
          const scale = Math.max(0.8, Math.min(1.04, 1.08 - dist * 0.013));
          const opacity = dist > 26 ? Math.max(0.35, 1 - (dist - 26) * 0.04) : 0.98;

          node.style.display = 'flex';
          node.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
          node.style.opacity = opacity.toFixed(2);
          node.style.zIndex = String(Math.max(1, Math.min(40, Math.round(40 - dist))));
        }
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      controls.dispose();
      gtaoPass?.dispose();
      composer?.dispose();
      composerRT?.dispose();
      envRT?.dispose();
      pmrem?.dispose();
      composerRef.current = null;
      rendererRef.current = null;
      envTexRef.current = null;
      renderer.dispose();
    };
  }, [applyWalkCamera, updateEyeHeightIn]);

  // Rebuild 3D kitchen geometry whenever project, active option, visual style, or lighting mood changes
  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!scene || !camera || !controls) return;

    // Clean up previous scene meshes/materials/textures
    if (builtRef.current) {
      scene.remove(builtRef.current.root);
      builtRef.current.dispose();
      builtRef.current = null;
    }

    // Update studio sky/backdrop & IBL environment for visual style, space type & mood
    const isExteriorSpace = (project.meta.spaceType ?? 'kitchen') === 'exterior';
    scene.environment = renderStyle === 'clay' ? null : envTexRef.current;
    scene.environmentIntensity =
      renderStyle === 'clay'
        ? 0
        : lightingMood === 'evening'
          ? 0.14
          : isExteriorSpace
            ? 0.34
            : 0.26;
    if (renderStyle === 'clay') {
      scene.background = new THREE.Color(lightingMood === 'evening' ? 0x1e242d : 0xdfe4ea);
    } else if (isExteriorSpace) {
      scene.background = new THREE.Color(lightingMood === 'evening' ? 0x0c1322 : 0xbad9f5);
    } else {
      scene.background = new THREE.Color(lightingMood === 'evening' ? 0x11161f : 0xdbe7f3);
    }

    const selectedElId = selection?.kind === 'element' ? selection.id : undefined;
    const built = buildKitchenScene(
      project,
      option,
      renderStyle,
      lightingMood,
      selectedElId,
      doorOverride
    );
    builtRef.current = built;
    scene.add(built.root);

    // Asynchronously load any external .glb/.gltf/.obj custom 3D models into their slots
    let cancelled = false;
    if (built.customModelSlots.length > 0) {
      for (const slot of built.customModelSlots) {
        loadExternalModel(slot.spec)
          .then((raw) => {
            if (cancelled) {
              disposeObject3D(raw);
              return;
            }
            const fitted = normalizeAndFitModel(
              raw,
              slot.widthFt,
              slot.heightFt,
              slot.depthFt,
              slot.spec.rotationY ?? 0,
              slot.spec.fit ?? 'contain'
            );
            fitted.traverse((obj) => {
              obj.userData.elementId = slot.elementId;
            });
            slot.placeholder.visible = false;
            slot.group.add(fitted);
          })
          .catch((err) => {
            // Keep procedural fallback placeholder visible if remote URL/file fails to load
            if (!cancelled) {
              console.warn(`[3D] Failed to load custom model for ${slot.elementId}:`, err);
            }
          });
      }
    }

    // Position camera nicely on initial load (preserve user's camera when toggling style/options)
    if (camera.position.lengthSq() < 0.01) {
      const { width: roomW, depth: roomD, height: roomH } = built.roomSizeFt;
      const dist = Math.max(roomW, roomD) * 1.15;
      camera.position.set(
        built.roomCenter.x + dist * 0.72,
        roomH * 1.48,
        built.roomCenter.z + dist * 0.85
      );
      controls.target.set(built.roomCenter.x, 2.6, built.roomCenter.z);
      controls.update();
    }

    return () => {
      cancelled = true;
    };
  }, [project, option, renderStyle, lightingMood, selection, doorOverride]);

  const spaceType = project.meta.spaceType ?? 'kitchen';
  const presets: Array<{ id: ViewPreset; label: string }> =
    spaceType === 'exterior'
      ? [
          { id: 'dollhouse', label: 'Aerial' },
          { id: 'entry', label: 'Yard Walk' },
          ...(hasDiningTable ? [{ id: 'dining' as const, label: 'Patio Dining' }] : []),
        ]
      : spaceType === 'closet'
        ? [
            { id: 'dollhouse', label: 'Dollhouse' },
            { id: 'entry', label: 'Walk-In' },
            ...(option.elements.some((e) => e.category === 'island' || e.type === 'closet_island')
              ? [{ id: 'island' as const, label: 'Island' }]
              : []),
          ]
        : [
            { id: 'dollhouse', label: 'Dollhouse' },
            { id: 'entry', label: 'Entry' },
            { id: 'island', label: 'Island' },
            { id: 'sink', label: 'Sink' },
            { id: 'cooktop', label: 'Cooktop' },
            ...(hasDiningTable ? [{ id: 'dining' as const, label: 'Dining' }] : []),
          ];

  return (
    <div className="relative flex-1 h-full bg-[#11161f] overflow-hidden select-none">
      {/* WebGL Canvas Mount */}
      <div
        ref={mountRef}
        className={`w-full h-full touch-none ${cameraMode === 'walk' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      />

      {/* Floating 3D Cabinet Purpose Labels Overlay */}
      <div className="no-print absolute inset-0 z-[5] pointer-events-none overflow-hidden">
        {labeledElements.map(({ el, purpose }) => {
          const isSelected = selection?.kind === 'element' && selection.id === el.id;
          return (
            <button
              key={el.id}
              type="button"
              ref={(node) => {
                if (node) labelDomRefs.current.set(el.id, node);
                else labelDomRefs.current.delete(el.id);
              }}
              onClick={(e) => {
                if (cameraMode !== 'orbit' || !onSelect) return;
                e.stopPropagation();
                onSelect({ kind: 'element', id: el.id });
              }}
              style={{ display: 'none', willChange: 'transform, opacity' }}
              title={`${el.code} — ${el.name}: ${purpose}`}
              className={`absolute top-0 left-0 flex-col items-center group ${
                cameraMode === 'orbit' && onSelect ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg backdrop-blur-md border shadow-xl transition-colors ${
                  isSelected
                    ? 'bg-amber-500/95 border-amber-200 text-slate-950'
                    : 'bg-[#101620]/88 border-amber-400/55 text-slate-50 group-hover:border-amber-300 group-hover:bg-[#161f2e]/95'
                }`}
              >
                <span
                  className={`font-mono-arch text-[9.5px] font-bold px-1 py-0.2 rounded ${
                    isSelected
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-amber-400/15 text-amber-300'
                  }`}
                >
                  {el.code}
                </span>
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap max-w-[180px] truncate">
                  {purpose}
                </span>
              </div>
              <span
                className={`w-px h-3 ${isSelected ? 'bg-amber-300' : 'bg-amber-400/75'}`}
              />
              <span
                className={`w-2 h-2 rounded-full ring-2 ring-[#101620]/85 ${
                  isSelected ? 'bg-amber-200' : 'bg-amber-400'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Helpful notice when user clicks Labels on an option with no purposes assigned yet */}
      {showLabels && showEmptyLabelHint && labeledElements.length === 0 && (
        <div className="no-print absolute top-16 right-3 z-10 max-w-xs flex items-center gap-2 bg-[#131820]/95 backdrop-blur border border-amber-500/45 rounded-lg px-3 py-2 shadow-xl text-[11px] text-slate-200">
          <Tag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            No cabinet purposes set yet. Select any cabinet and enter a{' '}
            <strong className="text-amber-300">Purpose</strong> in the Inspector to show floating 3D labels.
          </span>
          <button
            type="button"
            onClick={() => setShowEmptyLabelHint(false)}
            className="text-slate-400 hover:text-white ml-1 shrink-0"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6">
          <div className="max-w-md rounded-xl border border-rose-500/40 bg-slate-900 p-5 text-center space-y-2">
            <div className="text-sm font-bold text-rose-300">3D WebGL Unavailable</div>
            <p className="text-xs text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Top HUD Bar (wraps cleanly without overlap at any viewport width) */}
      <div className="no-print absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Navigation & Viewpoint Controls */}
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          {/* Orbit vs Walkthrough */}
          <div className="flex items-center bg-[#131820]/95 backdrop-blur border border-slate-700/80 rounded-lg p-0.5 shadow-xl text-xs">
            <button
              onClick={() => switchCameraMode('orbit')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition ${
                cameraMode === 'orbit'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Orbit</span>
            </button>
            <button
              onClick={() => switchCameraMode('walk')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition ${
                cameraMode === 'walk'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Footprints className="w-3.5 h-3.5" />
              <span>Walkthrough</span>
            </button>
          </div>

          {/* Preset Camera Viewpoints */}
          <div className="flex items-center bg-[#131820]/95 backdrop-blur border border-slate-700/80 rounded-lg p-0.5 shadow-xl text-[11px]">
            <span className="px-1.5 text-[10px] font-mono-arch uppercase text-slate-500">Views</span>
            {presets.map((p) => (
              <button
                key={p.id}
                onClick={() => jumpToPreset(p.id)}
                className={`px-2 py-1 rounded-md font-medium transition ${
                  activePreset === p.id
                    ? 'bg-slate-800 text-amber-300'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Visual Style, Lighting Mood & Smart Cutaway Toggles */}
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          {/* Photoreal AI Snapshot Studio */}
          <button
            onClick={handleOpenPhotoreal}
            title="Generate a hyperrealistic architectural photograph from this camera angle"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border shadow-xl transition bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 border-amber-300/70 text-slate-950"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Photoreal</span>
          </button>

          {/* Export 3D Scene (.GLB) for Blender / AR */}
          <button
            onClick={handleExportGlb}
            disabled={exportingGlb}
            title="Export this 3D scene as a .GLB file for Blender, Twinmotion, or AR"
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border shadow-xl transition bg-[#131820]/95 hover:bg-slate-800 border-slate-700/80 text-slate-300 hover:text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">.GLB</span>
          </button>

          {onOpenCustomAppliance && (
            <button
              onClick={onOpenCustomAppliance}
              title="Add a custom 3D appliance (.glb / .gltf / .obj or 3D preset)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border shadow-xl transition bg-indigo-500/90 hover:bg-indigo-400 border-indigo-300/60 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>3D Appliance</span>
            </button>
          )}
          {/* Ultra PBR vs Fast Materials vs Architectural Clay */}
          <div className="flex items-center bg-[#131820]/95 backdrop-blur border border-slate-700/80 rounded-lg p-0.5 shadow-xl text-[11px]">
            <button
              onClick={() => setRenderStyle('ultra')}
              title="Ultra PBR with GTAO ambient occlusion, IBL reflections, window daylight & subtle bloom"
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-medium transition ${
                renderStyle === 'ultra'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Ultra</span>
            </button>
            <button
              onClick={() => setRenderStyle('realistic')}
              title="Fast real-time PBR materials with studio reflections"
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-medium transition ${
                renderStyle === 'realistic'
                  ? 'bg-slate-200 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Palette className="w-3 h-3" />
              <span>Fast</span>
            </button>
            <button
              onClick={() => setRenderStyle('clay')}
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-medium transition ${
                renderStyle === 'clay'
                  ? 'bg-slate-200 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Box className="w-3 h-3" />
              <span>Clay</span>
            </button>
          </div>

          {/* Daylight vs Evening Glow */}
          <button
            onClick={() => setLightingMood((m) => (m === 'daylight' ? 'evening' : 'daylight'))}
            title="Toggle Daylight / Evening Interior Lighting"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border shadow-xl transition ${
              lightingMood === 'evening'
                ? 'bg-indigo-950/95 border-indigo-400/70 text-indigo-200'
                : 'bg-[#131820]/95 border-slate-700/90 text-amber-300 hover:bg-slate-800'
            }`}
          >
            {lightingMood === 'daylight' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Daylight</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-300" />
                <span>Evening</span>
              </>
            )}
          </button>

          {/* Open / Closed Cabinet Doors Toggle (O) */}
          <button
            onClick={cycleDoorOverride}
            title="Toggle cabinet doors Open / Closed (O)"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border shadow-xl transition ${
              doorOverride === 'open'
                ? 'bg-[#131820]/95 border-amber-400/80 text-amber-300'
                : doorOverride === 'auto' && customOpenCount > 0
                  ? 'bg-[#131820]/95 border-sky-400/70 text-sky-200'
                  : 'bg-[#131820]/95 border-slate-700/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            {doorOverride === 'open' || (doorOverride === 'auto' && customOpenCount > 0) ? (
              <DoorOpen className="w-3.5 h-3.5" />
            ) : (
              <DoorClosed className="w-3.5 h-3.5" />
            )}
            <span>
              {doorOverride === 'open'
                ? 'Doors: Open'
                : doorOverride === 'closed'
                  ? 'Doors: Closed'
                  : customOpenCount > 0
                    ? `Doors (${customOpenCount} open)`
                    : 'Doors: Closed'}
            </span>
          </button>

          {/* Floating 3D Cabinet Purpose Labels Toggle */}
          <button
            onClick={() => {
              setShowLabels((prev) => {
                const next = !prev;
                if (next && labeledElements.length === 0) {
                  setShowEmptyLabelHint(true);
                } else {
                  setShowEmptyLabelHint(false);
                }
                return next;
              });
            }}
            title="Toggle floating 3D cabinet purpose labels (L)"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border shadow-xl transition ${
              showLabels && labeledElements.length > 0
                ? 'bg-[#131820]/95 border-amber-400/80 text-amber-300'
                : showLabels
                  ? 'bg-[#131820]/95 border-slate-600 text-slate-200 hover:border-amber-400/60'
                  : 'bg-[#131820]/95 border-slate-700/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Labels</span>
            {labeledElements.length > 0 && (
              <span
                className={`px-1 rounded text-[10px] font-mono-arch ${
                  showLabels ? 'bg-amber-400/20 text-amber-200' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {labeledElements.length}
              </span>
            )}
          </button>

          {/* MEP Glowing Lights Toggle */}
          <button
            onClick={() => setShowMepLights((v) => !v)}
            title="Toggle Recessed Cans, Island Pendants & Under-Cabinet Lights"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border shadow-xl transition ${
              showMepLights
                ? 'bg-[#131820]/95 border-amber-400/80 text-amber-300'
                : 'bg-[#131820]/95 border-slate-700/80 text-slate-400'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>MEP Lights</span>
          </button>

          {/* Smart Wall Cutaway (Orbit mode) */}
          {cameraMode === 'orbit' && (
            <button
              onClick={() => setSmartCutaway((v) => !v)}
              title="Auto-hide front walls & ceiling facing camera in Orbit mode"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border shadow-xl transition ${
                smartCutaway
                  ? 'bg-[#131820]/95 border-sky-400/80 text-sky-300'
                  : 'bg-[#131820]/95 border-slate-700/80 text-slate-400'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Cutaway</span>
            </button>
          )}

          <button
            onClick={() => jumpToPreset('dollhouse')}
            title="Reset Camera"
            className="p-1.5 rounded-lg bg-[#131820]/95 border border-slate-700/80 text-slate-300 hover:text-white shadow-xl"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile / Touch Virtual Analog Joystick (Walk Mode) */}
      {cameraMode === 'walk' && (
        <div
          role="slider"
          aria-label="Walkthrough movement joystick"
          aria-valuetext={joystickUi.active ? 'Walking' : 'Idle'}
          onPointerDown={handleJoystickPointerDown}
          onPointerMove={handleJoystickPointerMove}
          onPointerUp={handleJoystickPointerEnd}
          onPointerCancel={handleJoystickPointerEnd}
          onLostPointerCapture={handleJoystickPointerEnd}
          className="no-print absolute bottom-28 left-4 md:bottom-24 lg:bottom-5 lg:left-5 z-20 w-28 h-28 rounded-full touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center bg-[#131820]/75 backdrop-blur-md border border-slate-600/70 shadow-2xl"
        >
          {/* Subtle inner guide ring */}
          <div className="absolute inset-3 rounded-full border border-slate-500/35 pointer-events-none" />
          {/* Cardinal directional arrows */}
          <span className="absolute top-1.5 text-[9px] text-slate-400/80 pointer-events-none leading-none">
            ▲
          </span>
          <span className="absolute bottom-1.5 text-[9px] text-slate-400/80 pointer-events-none leading-none">
            ▼
          </span>
          <span className="absolute left-2 text-[9px] text-slate-400/80 pointer-events-none leading-none">
            ◀
          </span>
          <span className="absolute right-2 text-[9px] text-slate-400/80 pointer-events-none leading-none">
            ▶
          </span>
          {/* Draggable Analog Thumb Knob */}
          <div
            style={{
              transform: `translate3d(${joystickUi.knobX.toFixed(1)}px, ${joystickUi.knobY.toFixed(1)}px, 0)`,
            }}
            className={`w-11 h-11 rounded-full pointer-events-none border-2 shadow-lg flex items-center justify-center transition-colors ${
              joystickUi.active
                ? 'bg-amber-500 border-amber-200 shadow-amber-500/40'
                : 'bg-slate-700/90 border-slate-400/80'
            }`}
          >
            <div
              className={`w-3.5 h-3.5 rounded-full ${
                joystickUi.active ? 'bg-slate-950/60' : 'bg-slate-300/70'
              }`}
            />
          </div>
        </div>
      )}

      {/* Bottom Walkthrough / Orbit HUD */}
      <div className="no-print absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[96%] flex flex-col items-center gap-1.5 bg-[#131820]/94 backdrop-blur border border-slate-700/80 rounded-xl px-3.5 py-2 shadow-2xl text-[11px]">
        {cameraMode === 'walk' ? (
          <>
            {/* Top Row: Posture Switch (Stand / Sit / Stool) + Walking Eye Height Slider + Take a Seat */}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {/* Posture Toggle */}
              <div className="flex items-center bg-slate-950/80 border border-slate-700/80 rounded-lg p-0.5">
                {(
                  [
                    { id: 'stand' as const, label: 'Stand', title: 'Standing walking eye height (C to toggle)' },
                    { id: 'sit' as const, label: 'Sit', title: 'Dining chair seated eye height (C to toggle)' },
                    { id: 'stool' as const, label: 'Stool', title: 'Counter stool seated eye height' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPosture(p.id)}
                    title={p.title}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                      posture === p.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {p.id === 'stand' ? (
                      <Footprints className="w-3 h-3" />
                    ) : (
                      <Armchair className="w-3 h-3" />
                    )}
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>

              {/* Eye Height Slider & Stepper */}
              <div className="flex items-center gap-1.5 bg-slate-950/60 border border-slate-800 rounded-lg px-2 py-0.5">
                <span className="text-[10px] font-mono-arch uppercase text-slate-400">Eye</span>
                <button
                  type="button"
                  onClick={() => updateEyeHeightIn(activeEyeHeightIn - 1)}
                  title="Lower eye height 1 inch (Q)"
                  className="p-0.5 rounded text-slate-300 hover:text-white hover:bg-slate-800"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="range"
                  aria-label="Walkthrough eye height"
                  min={MIN_EYE_HEIGHT_IN}
                  max={maxEyeHeightIn}
                  step={1}
                  value={activeEyeHeightIn}
                  onChange={(e) => updateEyeHeightIn(Number(e.target.value))}
                  className="w-24 sm:w-28 accent-amber-500 cursor-pointer h-1.5"
                />
                <button
                  type="button"
                  onClick={() => updateEyeHeightIn(activeEyeHeightIn + 1)}
                  title="Raise eye height 1 inch (E)"
                  className="p-0.5 rounded text-slate-300 hover:text-white hover:bg-slate-800"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <span className="font-mono-arch text-amber-300 font-semibold min-w-[44px] text-right">
                  {formatDimension(activeEyeHeightIn, project.meta.units)}
                </span>
              </div>

              {/* Optional Quick Seat Snap when dining chairs, benches, or stools exist */}
              {seatingElements.length > 0 && (
                <button
                  type="button"
                  onClick={sitInNextSeat}
                  title="Jump into a dining chair, bench, or counter stool (click again to cycle seats)"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-medium transition"
                >
                  <Armchair className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Take a Seat</span>
                </button>
              )}
            </div>

            {/* Bottom Row: Keyboard / Touch Hints & Live Coordinates */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-[10.5px] text-slate-400">
              <span className="hidden sm:inline text-slate-300">
                <strong className="text-white">WASD / Joystick</strong> walk ·{' '}
                <strong className="text-white">Drag</strong> look ·{' '}
                <strong className="text-white">C</strong> sit/stand ·{' '}
                <strong className="text-white">Q/E</strong> height ·{' '}
                <strong className="text-white">Shift</strong> faster
              </span>
              <span className="sm:hidden text-slate-300">
                <strong className="text-white">Joystick</strong> walk ·{' '}
                <strong className="text-white">Drag</strong> look
              </span>
              <span className="text-slate-600">|</span>
              <span className="font-mono-arch text-slate-400">
                Pos: {formatDimension(hudCoords.xIn, project.meta.units)},{' '}
                {formatDimension(hudCoords.yIn, project.meta.units)}
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <span className="font-mono-arch text-sky-300 font-semibold">ORBIT / DOLLHOUSE</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">
              <strong className="text-white">Drag</strong> to orbit ·{' '}
              <strong className="text-white">Scroll</strong> to zoom ·{' '}
              <strong className="text-white">Right-drag</strong> to pan
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-400 truncate max-w-[240px]">
              {option.finishPalette.cabinetColor}
            </span>
          </div>
        )}
      </div>
      {/* Photoreal AI Snapshot Studio Modal */}
      {photorealCapture && (
        <PhotorealModal
          project={project}
          option={option}
          lightingMood={lightingMood}
          initialCaptureDataUrl={photorealCapture}
          onRecapture={captureViewportPng}
          onClose={() => setPhotorealCapture(null)}
        />
      )}
    </div>
  );
};
