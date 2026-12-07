import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { CustomModelSpec } from '@shared/schema';

// Cache raw downloaded model bytes/text so selecting or toggling options doesn't re-fetch
const rawAssetCache = new Map<string, Promise<ArrayBuffer | string>>();

export function detectModelFormat(spec: CustomModelSpec): 'glb' | 'gltf' | 'obj' {
  if (spec.format) return spec.format;
  const candidate = (spec.filename || spec.url || spec.dataUrl || '').toLowerCase();
  if (candidate.endsWith('.obj') || candidate.startsWith('data:text/plain') || candidate.includes('.obj?')) {
    return 'obj';
  }
  if (candidate.endsWith('.gltf') || candidate.startsWith('data:model/gltf+json') || candidate.includes('.gltf?')) {
    return 'gltf';
  }
  return 'glb';
}

/**
 * Pure, Node-safe helper that centers an arbitrary loaded 3D Object3D on X/Z,
 * places its lowest point cleanly at y = 0, applies optional Y rotation (CW degrees),
 * and scales it to fit the target element bounding box (widthFt x heightFt x depthFt).
 */
export function normalizeAndFitModel(
  rawRoot: THREE.Object3D,
  targetW: number,
  targetH: number,
  targetD: number,
  rotationYDeg = 0,
  fit: 'contain' | 'stretch' = 'contain'
): THREE.Group {
  const safeW = Math.max(0.05, targetW);
  const safeH = Math.max(0.05, targetH);
  const safeD = Math.max(0.05, targetD);

  const rotWrap = new THREE.Group();
  rotWrap.rotation.y = -(rotationYDeg * Math.PI) / 180;
  rotWrap.add(rawRoot);
  rotWrap.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rotWrap);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const fitted = new THREE.Group();
  fitted.name = 'custom-3d-model';

  if (
    !Number.isFinite(size.x) ||
    !Number.isFinite(size.y) ||
    !Number.isFinite(size.z) ||
    (size.x < 1e-6 && size.y < 1e-6 && size.z < 1e-6)
  ) {
    fitted.add(rotWrap);
    return fitted;
  }

  const sxRaw = safeW / Math.max(size.x, 1e-5);
  const syRaw = safeH / Math.max(size.y, 1e-5);
  const szRaw = safeD / Math.max(size.z, 1e-5);

  let sx: number;
  let sy: number;
  let sz: number;
  if (fit === 'stretch') {
    sx = sxRaw;
    sy = syRaw;
    sz = szRaw;
  } else {
    const uniform = Math.min(sxRaw, syRaw, szRaw);
    sx = uniform;
    sy = uniform;
    sz = uniform;
  }

  // Shift so bounding box bottom rests at y = 0 and X/Z are centered at 0
  rotWrap.position.set(-center.x, -box.min.y, -center.z);

  const scaleWrap = new THREE.Group();
  scaleWrap.scale.set(sx, sy, sz);
  scaleWrap.add(rotWrap);
  fitted.add(scaleWrap);

  fitted.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  fitted.updateMatrixWorld(true);
  return fitted;
}

function isLocalStudioOrigin(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function getCandidateSources(spec: CustomModelSpec): string[] {
  const sources: string[] = [];
  const local = isLocalStudioOrigin();
  if (local) {
    if (spec.url) sources.push(spec.url);
    if (spec.dataUrl) sources.push(spec.dataUrl);
  } else {
    // On GitHub Pages / static shares, prefer embedded dataUrl or absolute https URLs
    if (spec.dataUrl) sources.push(spec.dataUrl);
    if (spec.url && !spec.url.startsWith('/api/')) sources.push(spec.url);
  }
  return sources;
}

async function fetchRawAsset(source: string, asText: boolean): Promise<ArrayBuffer | string> {
  const key = `${asText ? 'txt' : 'bin'}:${source}`;
  let pending = rawAssetCache.get(key);
  if (!pending) {
    pending = (async () => {
      const res = await fetch(source);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching 3D model`);
      }
      return asText ? await res.text() : await res.arrayBuffer();
    })();
    rawAssetCache.set(key, pending);
    pending.catch(() => {
      rawAssetCache.delete(key);
    });
  }
  return pending;
}

async function parseModelFromSource(
  source: string,
  format: 'glb' | 'gltf' | 'obj'
): Promise<THREE.Object3D> {
  if (format === 'obj') {
    const text = (await fetchRawAsset(source, true)) as string;
    const loader = new OBJLoader();
    const obj = loader.parse(text);
    // OBJ files often lack materials; apply a clean brushed stainless/neutral material
    const fallbackMat = new THREE.MeshStandardMaterial({
      color: 0xd0d6dd,
      roughness: 0.32,
      metalness: 0.65,
    });
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const cur = child.material;
        if (!cur || (Array.isArray(cur) && cur.length === 0)) {
          child.material = fallbackMat;
        }
      }
    });
    return obj;
  }

  // GLB or GLTF
  const loader = new GLTFLoader();
  const buffer = (await fetchRawAsset(source, false)) as ArrayBuffer;
  // Pass a copy of the buffer since GLTFLoader may slice/transfer views
  const copy = buffer.slice(0);
  const resourcePath =
    source.startsWith('data:') || !source.includes('/')
      ? ''
      : source.slice(0, source.lastIndexOf('/') + 1);

  return await new Promise<THREE.Object3D>((resolve, reject) => {
    loader.parse(
      copy,
      resourcePath,
      (gltf) => resolve(gltf.scene || gltf.scenes[0] || new THREE.Group()),
      (err) => reject(err instanceof Error ? err : new Error(String(err)))
    );
  });
}

export async function loadExternalModel(spec: CustomModelSpec): Promise<THREE.Object3D> {
  const sources = getCandidateSources(spec);
  if (sources.length === 0) {
    throw new Error('No accessible 3D model URL or embedded data available');
  }
  const format = detectModelFormat(spec);
  let lastError: unknown;
  for (const source of sources) {
    try {
      return await parseModelFromSource(source, format);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to load 3D model');
}

export function disposeObject3D(root: THREE.Object3D): void {
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (seenMats.has(m)) continue;
        seenMats.add(m);
        for (const val of Object.values(m)) {
          if (val instanceof THREE.Texture && !seenTex.has(val)) {
            seenTex.add(val);
            val.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}
