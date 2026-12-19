import type { CustomLayerInterface, Map as MapLibreMap } from "maplibre-gl";
import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";

export type VehicleModelKind = "flatbed" | "van" | "box";

export interface Fleet3dVehicleState {
  id: string;
  label: string;
  kind: VehicleModelKind;
  color: string;
  lng: number;
  lat: number;
  /** Bearing in radians clockwise from North (0 = North, PI/2 = East). */
  bearingRad: number;
}

export interface PathSampler {
  coords: [number, number][]; // [lng, lat]
  cumDist: number[];
  totalDist: number;
}

/** Builds a cumulative arc-length table for smooth constant-speed movement. */
export function buildPathSampler(coords: [number, number][]): PathSampler | null {
  if (coords.length < 2) return null;
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    total += Math.hypot(dx, dy);
    cumDist.push(total);
  }
  if (total <= 0) return null;
  return { coords, cumDist, totalDist: total };
}

/** Samples exact [lng, lat] and smooth forward bearing at normalized progress t ∈ [0, 1]. */
export function samplePathAt(
  sampler: PathSampler,
  t: number,
): { lng: number; lat: number; bearingRad: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const target = clamped * sampler.totalDist;

  let lo = 0;
  let hi = sampler.cumDist.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (sampler.cumDist[mid] <= target) lo = mid;
    else hi = mid;
  }

  const segStart = sampler.cumDist[lo];
  const segLen = Math.max(1e-9, sampler.cumDist[hi] - segStart);
  const f = (target - segStart) / segLen;

  const [lng1, lat1] = sampler.coords[lo];
  const [lng2, lat2] = sampler.coords[hi];
  const lng = lng1 + (lng2 - lng1) * f;
  const lat = lat1 + (lat2 - lat1) * f;

  // Approximate planar bearing (cos(lat) correction around Addis Ababa ~9°N)
  const dx = (lng2 - lng1) * Math.cos((lat * Math.PI) / 180);
  const dy = lat2 - lat1;
  const bearingRad = Math.atan2(dx, dy);
  return { lng, lat, bearingRad };
}

function addWheel(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  tireMat: THREE.Material,
  hubMat: THREE.Material,
) {
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12),
    tireMat,
  );
  tire.rotation.z = Math.PI / 2;
  tire.position.set(x, y, z);
  group.add(tire);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10),
    hubMat,
  );
  hub.rotation.z = Math.PI / 2;
  hub.position.set(x, y, z);
  group.add(hub);
}

/**
 * Procedural low-poly 3D vehicle models (local +Z = forward, +Y = up).
 * Scaled cleanly so vehicles read crisply from Addis Ababa city zoom levels.
 */
function createLowPolyVehicle(
  kind: VehicleModelKind,
  accentHex: string,
): THREE.Group {
  const group = new THREE.Group();

  const cabMat = new THREE.MeshLambertMaterial({
    color: 0xf5f5f0,
    side: THREE.DoubleSide,
  });
  const bedMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(accentHex),
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshLambertMaterial({
    color: 0x334155,
    side: THREE.DoubleSide,
  });
  const darkMat = new THREE.MeshLambertMaterial({
    color: 0x27272a,
    side: THREE.DoubleSide,
  });
  const tireMat = new THREE.MeshLambertMaterial({
    color: 0x18181b,
    side: THREE.DoubleSide,
  });
  const hubMat = new THREE.MeshLambertMaterial({
    color: 0xe4e4e7,
    side: THREE.DoubleSide,
  });
  const lightMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    side: THREE.DoubleSide,
  });

  // Chassis base
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.25, 4.6), darkMat);
  chassis.position.set(0, 0.52, 0);
  group.add(chassis);

  // Bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.28, 0.25), darkMat);
  bumper.position.set(0, 0.5, 2.38);
  group.add(bumper);

  // Headlights
  for (const sx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.08), lightMat);
    hl.position.set(sx, 0.95, 2.36);
    group.add(hl);
  }

  // Wheels
  const wheelZ = kind === "box" ? [1.35, -1.45] : [1.3, -1.3];
  for (const wz of wheelZ) {
    addWheel(group, -0.98, 0.42, wz, tireMat, hubMat);
    addWheel(group, 0.98, 0.42, wz, tireMat, hubMat);
  }

  if (kind === "flatbed") {
    // Low-poly cab-over Isuzu pickup matching user reference!
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.55, 1.75), cabMat);
    cab.position.set(0, 1.42, 1.45);
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.78, 0.08), glassMat);
    windshield.position.set(0, 1.62, 2.33);
    group.add(windshield);

    for (const sx of [-1.0, 1.0]) {
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 1.1), glassMat);
      sideWin.position.set(sx, 1.62, 1.52);
      group.add(sideWin);
    }

    // Rear headache rack
    const rackTop = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.1, 0.1), darkMat);
    rackTop.position.set(0, 2.45, 0.58);
    group.add(rackTop);
    for (const sx of [-0.94, 0.94]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.1), darkMat);
      post.position.set(sx, 1.95, 0.58);
      group.add(post);
    }

    // Open colored cargo bed
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.16, 2.85), bedMat);
    bedFloor.position.set(0, 0.74, -0.95);
    group.add(bedFloor);
    for (const sx of [-0.96, 0.96]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 2.85), bedMat);
      side.position.set(sx, 1.1, -0.95);
      group.add(side);
    }
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.62, 0.12), bedMat);
    tailgate.position.set(0, 1.1, -2.35);
    group.add(tailgate);
  } else if (kind === "van") {
    // Low-poly Hiace-style cargo van
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.72, 4.55), cabMat);
    body.position.set(0, 1.5, 0.02);
    group.add(body);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.52, 4.58), bedMat);
    stripe.position.set(0, 1.02, 0.02);
    group.add(stripe);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.72, 0.08), glassMat);
    windshield.position.set(0, 1.74, 2.3);
    group.add(windshield);

    for (const sx of [-1.0, 1.0]) {
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 1.35), glassMat);
      sideWin.position.set(sx, 1.74, 1.32);
      group.add(sideWin);
    }
  } else {
    // Heavy Screen Box Truck
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.65, 1.55), cabMat);
    cab.position.set(0, 1.48, 1.55);
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.74, 0.08), glassMat);
    windshield.position.set(0, 1.68, 2.33);
    group.add(windshield);

    const box = new THREE.Mesh(new THREE.BoxGeometry(2.16, 2.25, 3.25), bedMat);
    box.position.set(0, 1.82, -0.85);
    group.add(box);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 3.28), darkMat);
    trim.position.set(0, 2.94, -0.85);
    group.add(trim);
  }

  return group;
}

export interface Fleet3dLayerController {
  layer: CustomLayerInterface;
  updateVehicles: (vehicles: Fleet3dVehicleState[]) => void;
  setScaleMultiplier: (multiplier: number) => void;
}

export function createFleet3dLayer(map: MapLibreMap): Fleet3dLayerController {
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = false;
  let renderer: THREE.WebGLRenderer | null = null;
  let vehiclesState: Fleet3dVehicleState[] = [];
  let scaleMultiplier = 1.0;
  const meshes = new Map<string, { group: THREE.Group; color: string; kind: VehicleModelKind }>();

  // Soft studio lighting so low-poly bevels pop cleanly on dark & light maps
  const ambient = new THREE.AmbientLight(0xffffff, 1.1);
  scene.add(ambient);

  const dir = new THREE.DirectionalLight(0xffffff, 1.2);
  dir.position.set(30, 80, 50);
  scene.add(dir);

  const rim = new THREE.DirectionalLight(0xfde047, 0.45);
  rim.position.set(-40, 20, -40);
  scene.add(rim);

  const layer: CustomLayerInterface = {
    id: "vortex-fleet-3d",
    type: "custom",
    renderingMode: "3d",

    onAdd(_map, gl) {
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      });
      renderer.autoClear = false;
    },

    render(_gl, matrix) {
      if (!renderer || vehiclesState.length === 0) return;

      const mapZoom = map.getZoom();
      // Keep low-poly trucks bold & unmistakable from neighborhood to city zoom
      const visualScaleFactor =
        Math.max(30, Math.min(360, 115 * Math.pow(2, 12.2 - mapZoom))) *
        scaleMultiplier;

      const activeIds = new Set(vehiclesState.map((v) => v.id));
      for (const [id, entry] of meshes.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(entry.group);
          meshes.delete(id);
        }
      }

      const viewProj = new THREE.Matrix4().fromArray(matrix);

      for (const v of vehiclesState) {
        let entry = meshes.get(v.id);
        if (!entry || entry.color !== v.color || entry.kind !== v.kind) {
          if (entry) scene.remove(entry.group);
          const group = createLowPolyVehicle(v.kind, v.color);
          entry = { group, color: v.color, kind: v.kind };
          meshes.set(v.id, entry);
        }

        for (const other of meshes.values()) {
          other.group.visible = other === entry;
          if (!other.group.parent) scene.add(other.group);
        }

        const merc = MercatorCoordinate.fromLngLat([v.lng, v.lat], 0);
        const s = merc.meterInMercatorCoordinateUnits() * visualScaleFactor;

        const rotX = new THREE.Matrix4().makeRotationAxis(
          new THREE.Vector3(1, 0, 0),
          Math.PI / 2,
        );
        const rotY = new THREE.Matrix4().makeRotationAxis(
          new THREE.Vector3(0, 1, 0),
          Math.PI - v.bearingRad,
        );

        const model = new THREE.Matrix4()
          .makeTranslation(merc.x, merc.y, merc.z)
          .scale(new THREE.Vector3(s, -s, s))
          .multiply(rotX)
          .multiply(rotY);

        camera.projectionMatrix.copy(viewProj).multiply(model);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.resetState();
        renderer.render(scene, camera);
      }
    },
  };

  return {
    layer,
    updateVehicles(next: Fleet3dVehicleState[]) {
      vehiclesState = next;
      map.triggerRepaint();
    },
    setScaleMultiplier(multiplier: number) {
      scaleMultiplier = Math.max(0.3, Math.min(2.5, multiplier));
      map.triggerRepaint();
    },
  };
}
