import {BufferAttribute, Mesh, MeshStandardMaterial, Vector3, type Group} from 'three';

export const replicaMappedFurnitureSource = {
  attribution: '© OpenStreetMap contributors',
  license: 'ODbL 1.0',
  url: 'https://www.openstreetmap.org/copyright',
  sourceSha256: '6523c029a59f5f50716ffd0af1c86a613e2c945ec4af2c056b126730d9de672c',
} as const;

// Verified via rebuild-replica-open-layers.py. The archived fixtures already use
// these OSM positions. Keep their geometry and colliders, and shade them in the
// existing scenery batch instead of placing a second prop.
export const replicaMappedFurniture = [
  {node:1761750245,kind:'waste_basket',x:690.980,z:-1297.338},
  {node:5570980566,kind:'waste_basket',x:684.051,z:-1355.272},
  {node:8156924775,kind:'bench',x:738.617,z:-1358.806},
  {node:8156924780,kind:'bench',x:741.840,z:-1325.981},
  {node:8812964839,kind:'bench',x:517.904,z:-390.642},
  {node:8812964860,kind:'bench',x:616.415,z:-399.162},
  {node:10723772181,kind:'street_lamp',x:546.513,z:-179.398},
  {node:10723772191,kind:'street_lamp',x:548.439,z:-295.345},
  {node:10723772195,kind:'street_lamp',x:548.939,z:-321.633},
] as const;

const finish = new Set(['Timber','Powder coat','Black housing','Galvanized steel']);
const applied = new WeakSet<Mesh>();

/** Tint the mapped fixtures' existing surfaces without adding meshes, materials, or colliders. */
export function prepareReplicaMappedProps(scene: Group, lod: 'near'|'far', enabled: boolean) {
  if (lod !== 'near' || !enabled) return;
  const point = new Vector3();
  scene.traverse(node => {
    if (node.userData.group !== 'furniture' || !(node instanceof Mesh) ||
        applied.has(node) || !(node.material instanceof MeshStandardMaterial) || !finish.has(node.material.name)) return;
    const positions = node.geometry.getAttribute('position');
    if (!positions) return;
    node.updateWorldMatrix(true,false);
    const original = node.geometry.getAttribute('color');
    let values: Float32Array | undefined;
    for (let i=0; i<positions.count; i++) {
      point.fromBufferAttribute(positions,i).applyMatrix4(node.matrixWorld);
      const target = replicaMappedFurniture.find(({x,z,kind}) =>
        (point.x-x)**2+(point.z-z)**2 < (kind === 'bench' ? 1.07 : .90)**2);
      if (!target) continue;
      if (!values) {
        values = new Float32Array(positions.count*3).fill(1);
        if (original) for (let j=0; j<positions.count; j++) {
          values[3*j]=original.getX(j); values[3*j+1]=original.getY(j); values[3*j+2]=original.getZ(j);
        }
      }
      if (node.material.name === 'Timber') {
        const weathering = .89 + .055*Math.sin(point.y*29 + point.x*2.1 + point.z*1.9);
        values[3*i] *= weathering*1.1;
        values[3*i+1] *= weathering;
        values[3*i+2] *= weathering*.92;
      } else {
        const wear = .85 + .10*Math.abs(Math.sin(point.y*2.3 + point.x*.71 + point.z*.61));
        values[3*i] *= wear;
        values[3*i+1] *= wear*1.04;
        values[3*i+2] *= wear*1.08;
      }
    }
    if (!values) return;
    applied.add(node);
    node.geometry.setAttribute('color',new BufferAttribute(values,3));
    node.material.vertexColors = true;
  });
}
