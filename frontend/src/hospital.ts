import * as THREE from "three";
import { floorY, wardAt, LAB, WEST_EDGE, BASE_EDGE, LANDING } from "../../shared/map";
import type { Obstacle } from "../../shared/map";

// Bake static transforms once. Keep separate sections for frustum culling.
export function batchHospital(scene: THREE.Scene, first: number): void {
  const batches = new Map<string, THREE.Mesh<THREE.BoxGeometry | THREE.CylinderGeometry, THREE.Material>[]>();
  for (const root of scene.children.slice(first)) {
    root.updateMatrixWorld(true);
    root.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh) || !(mesh.geometry instanceof THREE.BoxGeometry || mesh.geometry instanceof THREE.CylinderGeometry)
        || mesh.material.transparent) return;
      const x=mesh.matrixWorld.elements[12], z=mesh.matrixWorld.elements[14];
      // No mezclar mobiliario de cuartos distintos en una misma llamada.
      const ward = (Math.abs(x)>2.5 && x<BASE_EDGE || x>27.3) ? wardAt(x,z) : undefined;
      const section = ward?.id ?? (x<LAB.top ? "lab" : x<WEST_EDGE ? "lower" : x>=LANDING ? "upper" : x>=BASE_EDGE ? "stairs" : "hall") + Math.floor(z/14);
      const shape = mesh.geometry instanceof THREE.BoxGeometry ? "box" : JSON.stringify(mesh.geometry.parameters);
      const key = [shape, section, mesh.material.id, mesh.castShadow, mesh.receiveShadow].join("/");
      const list = batches.get(key) ?? [];
      list.push(mesh);
      batches.set(key, list);
    });
  }
  const unit = new THREE.BoxGeometry();
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  for (const list of batches.values()) {
    if (list.length < 2) continue;
    const sample = list[0];
    const batch = new THREE.InstancedMesh(sample.geometry instanceof THREE.BoxGeometry ? unit : sample.geometry, sample.material, list.length);
    batch.castShadow = sample.castShadow;
    batch.receiveShadow = sample.receiveShadow;
    list.forEach((mesh, i) => {
      matrix.copy(mesh.matrixWorld);
      if (mesh.geometry instanceof THREE.BoxGeometry) {
        const { width, height, depth } = mesh.geometry.parameters;
        matrix.scale(scale.set(width,height,depth));
      }
      batch.setMatrixAt(i, matrix);
      mesh.removeFromParent();
      // Las primitivas pueden seguir en uso en otra planta. No liberar geometría compartida.
    });
    batch.computeBoundingSphere();
    scene.add(batch);
  }
}

export function makeDrape(w: number, d: number, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(2, 2, 28, 16);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i);
    const edge = Math.max(Math.abs(u), Math.abs(v));
    const drop = Math.max(0, (edge - 0.75) * 4);
    const fold = Math.sin(29 * u + 12 * v) * Math.cos(17 * v - 3 * u);
    const cloth = (t: number) => THREE.MathUtils.clamp(t / 0.75, -1, 1);
    const x = cloth(u) * (w / 2 - 0.065 + drop * (0.04 + fold * 0.02));
    const z = cloth(v) * (d / 2 - 0.065 + drop * (0.04 + fold * 0.02));
    const rise = 0.22 * Math.exp(-4 * (u + 0.14) ** 2 - 7 * v * v)
      + 0.13 * Math.exp(-75 * (u + 0.57) ** 2 - 14 * v * v);
    p.setXYZ(i, x, 0.97 + rise + fold * 0.012 - drop * (0.4 + 0.08 * fold), z);
  }
  geometry.computeVertexNormals();
  const sheet = new THREE.Mesh(geometry, material);
  sheet.castShadow = sheet.receiveShadow = true;
  return sheet;
}

export function monitor(o: Obstacle, shell: THREE.Material, blue: THREE.Material,
  dark: THREE.Material, steel: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.position.set(o.x, floorY(o.x), o.z);
  group.rotation.y = -Math.sign(o.x) * Math.PI / 2;
  function part(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  part(steel, 1, 0.08, 0.6, 0, 0.15, 0);
  for (const x of [-0.44, 0.44]) for (const z of [-0.23, 0.23])
    part(dark, 0.1, 0.13, 0.08, x, 0.06, z);
  part(steel, 0.12, 1.4, 0.12, -0.14, 0.87, -0.13);
  part(shell, 0.64, 0.23, 0.46, -0.14, 0.66, 0);
  part(steel, 0.25, 0.03, 0.04, -0.14, 0.68, 0.24);
  part(shell, 0.74, 0.05, 0.62, -0.14, 1, 0.03);
  part(dark, 0.46, 0.03, 0.17, -0.14, 1.04, 0.17);
  part(shell, 0.68, 0.51, 0.2, -0.14, 1.52, -0.09);
  part(dark, 0.59, 0.37, 0.02, -0.14, 1.55, 0.017);
  for (let i = 0; i < 9; i++) part(steel, 0.014, 0.045, 0.01, i * 0.03 - 0.4, 1.31, 0.014);
  for (const [radius, height, y, mat] of [
    [0.14, 1.18, 0.78, shell], [0.141, 0.33, 1.53, blue], [0.05, 0.13, 1.76, steel],
    [0.145, 0.07, 0.91, dark]
  ] as const) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 12), mat);
    tank.position.set(0.39, y, -0.08);
    group.add(tank);
  }
  return group;
}
