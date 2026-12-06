import {
  CanvasTexture, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, type Scene,
} from 'three';

export class ContactShadows {
  private readonly shape = new Object3D();
  private readonly mesh: InstancedMesh;
  private count = 0;

  constructor(scene: Scene, capacity: number, cameraLayer: number) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(16, 16, 2, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(0,0,0,.52)');
    gradient.addColorStop(.55, 'rgba(0,0,0,.38)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 32);

    const material = new MeshBasicMaterial({
      map: new CanvasTexture(canvas), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    this.mesh = new InstancedMesh(new PlaneGeometry().rotateX(-Math.PI / 2), material, capacity);
    this.mesh.name = 'Character and vehicle contact shadows';
    this.mesh.layers.set(cameraLayer);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    scene.add(this.mesh);
  }

  begin() {
    this.count = 0;
  }

  add(x: number, y: number, z: number, yaw: number, width: number, length: number) {
    const shape = this.shape;
    shape.position.set(x, y + .014, z);
    shape.rotation.y = yaw;
    shape.scale.set(width, 1, length);
    shape.updateMatrix();
    this.mesh.setMatrixAt(this.count++, shape.matrix);
  }

  finish() {
    this.mesh.count = this.count;
    if (!this.count) return;
    const instanceMatrix = this.mesh.instanceMatrix;
    instanceMatrix.clearUpdateRanges();
    instanceMatrix.addUpdateRange(0, this.count * 16);
    instanceMatrix.needsUpdate = true;
  }
}
