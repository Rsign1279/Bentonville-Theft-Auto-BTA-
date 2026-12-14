import { Mesh, MeshStandardMaterial, type Group } from 'three';

const finishes = new Map<string, readonly [roughness: number, metalness: number]>([
  ['Vehicle glazing', [.18, .16]],
  ['Vehicle silver', [.33, .50]],
  ['Vehicle cranberry', [.34, .29]],
  ['Vehicle graphite', [.37, .32]],
  ['Vehicle blue', [.36, .27]],
  ['Coupe trim', [.40, .46]],
  ['Tire rubber', [.86, .0]],
]);

/** Preserve the archive's parked draw ranges and corresponding collision triangles. */
export function applyReplicaParkedFinishes(scene: Group) {
  scene.traverse(node => {
    if (!(node instanceof Mesh) || !['parked', 'streetscape'].includes(node.userData.group)) return;
    for (const material of [node.material].flat()) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      const finish = finishes.get(material.name);
      if (finish) [material.roughness, material.metalness] = finish;
    }
  });
}
