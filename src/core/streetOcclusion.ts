// Ground-truth ambient occlusion for the world composite (package E, High and
// Ultra). Imported lazily by WorldPostFX the first time a budget asks for it,
// so Low and Medium never load the GTAO and denoise shaders.
import {
  BufferAttribute, BufferGeometry, Camera, Color, DataTexture, LinearFilter, Mesh, NearestFilter, NoBlending,
  RepeatWrapping, RedFormat, RGBAFormat, Scene, ShaderMaterial, UniformsUtils, UnsignedByteType, WebGLRenderTarget,
  type DepthTexture, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import { generateMagicSquareNoise, GTAOShader } from 'three/addons/shaders/GTAOShader.js';
import { generatePdSamplePointInitializer, PoissonDenoiseShader } from 'three/addons/shaders/PoissonDenoiseShader.js';

// The street camera always uses a perspective projection. Keep the off-axis
// terms for shifted frusta, but omit the zero entries from the matrix product
// repeated for every depth tap. Unrecognized upstream shaders stay intact.
function perspectiveDepth(source: string) {
  return source.replace('cameraProjectionMatrixInverse * clipSpacePosition', `vec4(
    cameraProjectionMatrixInverse[0].x * clipSpacePosition.x + cameraProjectionMatrixInverse[3].x,
    cameraProjectionMatrixInverse[1].y * clipSpacePosition.y + cameraProjectionMatrixInverse[3].y,
    cameraProjectionMatrixInverse[3].z,
    cameraProjectionMatrixInverse[2].w * clipSpacePosition.z + cameraProjectionMatrixInverse[3].w)`);
}

/**
 * three's GTAO (horizon-based ground-truth AO) and its Poisson denoise at half
 * resolution, both rebuilding normals from the world pass's depth, so the
 * scene is not drawn a second time for a normal buffer.
 */
export class GroundTruthOcclusion {
  // GTAO writes the same visibility to R, G and B. Keep one byte per
  // pixel in both buffers. The denoiser must also use red as luminance
  // because sampling R8 returns zero in the other two channels.
  private readonly ao = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, format: RedFormat,
    minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly denoised = this.ao.clone();
  private readonly gtao = new ShaderMaterial({
    name: 'Street GTAO', defines: { ...GTAOShader.defines, NORMAL_VECTOR_TYPE: 0, SAMPLES: 16 },
    uniforms: UniformsUtils.clone(GTAOShader.uniforms),
    vertexShader: GTAOShader.vertexShader, fragmentShader: perspectiveDepth(GTAOShader.fragmentShader),
    blending: NoBlending, depthTest: false, depthWrite: false,
  });
  private readonly denoise = new ShaderMaterial({
    name: 'Street GTAO denoise', defines: { ...PoissonDenoiseShader.defines, NORMAL_VECTOR_TYPE: 0,
      SAMPLE_LUMINANCE: 'a.r', SAMPLES: 12, SAMPLE_VECTORS: generatePdSamplePointInitializer(12, 2, 1) },
    uniforms: UniformsUtils.clone(PoissonDenoiseShader.uniforms),
    vertexShader: PoissonDenoiseShader.vertexShader, fragmentShader: perspectiveDepth(PoissonDenoiseShader.fragmentShader)
      // Sky pixels are discarded. Skip the nine depth reads for their normal.
      .replace('vec3 viewNormal = getViewNormal(vUv);', 'if (depth == 1.) discard; vec3 viewNormal = getViewNormal(vUv);'),
    blending: NoBlending, depthTest: false, depthWrite: false,
  });
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly noise: DataTexture;
  private readonly denoiseNoise: DataTexture;
  private readonly clear = new Color();

  constructor(private readonly renderer: WebGLRenderer) {
    const plane = new BufferGeometry();
    plane.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    plane.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new Mesh(plane, this.gtao);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.noise = generateMagicSquareNoise();
    // A fixed hash pattern rotates the denoise disc per pixel (GTAOPass uses simplex noise).
    const size = 64, data = new Uint8Array(size * size * 4);
    for (let i = 0; i < data.length; i++) data[i] = Math.floor((Math.sin(i * 12.9898 + 78.233) * 43758.5453 % 1 + 1) % 1 * 255);
    this.denoiseNoise = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
    this.denoiseNoise.wrapS = this.denoiseNoise.wrapT = RepeatWrapping;
    this.denoiseNoise.minFilter = this.denoiseNoise.magFilter = NearestFilter;
    this.denoiseNoise.needsUpdate = true;
    const g = this.gtao.uniforms, d = this.denoise.uniforms;
    g.tNoise.value = this.noise;
    // World-scale shell: 1.1 m reach catches kerbs, wheel arches, doorways and wall feet.
    g.radius.value = 1.1; g.thickness.value = 1.2; g.distanceExponent.value = 1.6;
    g.distanceFallOff.value = 1; g.scale.value = 1.15;
    d.tNoise.value = this.denoiseNoise; d.tDiffuse.value = this.ao.texture;
    d.lumaPhi.value = 10; d.depthPhi.value = 2; d.normalPhi.value = 3; d.radius.value = 6;
  }

  render(depth: DepthTexture, camera: PerspectiveCamera, width: number, height: number, samples: number) {
    const renderer = this.renderer;
    const w = Math.max(1, Math.ceil(width / 2)), h = Math.max(1, Math.ceil(height / 2));
    if (this.ao.width !== w || this.ao.height !== h) { this.ao.setSize(w, h); this.denoised.setSize(w, h); }
    if (this.gtao.defines.SAMPLES !== samples) { this.gtao.defines.SAMPLES = samples; this.gtao.needsUpdate = true; }
    const g = this.gtao.uniforms, d = this.denoise.uniforms;
    g.tDepth.value = depth; d.tDepth.value = depth;
    g.resolution.value.set(w, h); d.resolution.value.set(w, h);
    g.cameraNear.value = camera.near; g.cameraFar.value = camera.far;
    g.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
    g.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
    d.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
    g.cameraWorldMatrix.value.copy(camera.matrixWorld);
    const previous = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    // Discarded (sky) texels read as unoccluded.
    renderer.setClearColor(0xffffff, 1);
    try {
      this.quad.material = this.gtao;
      renderer.setRenderTarget(this.ao);
      renderer.render(this.scene, this.camera);
      this.quad.material = this.denoise;
      renderer.setRenderTarget(this.denoised);
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.setClearColor(this.clear, alpha);
      renderer.setRenderTarget(previous);
    }
    return this.denoised.texture;
  }

  dispose() {
    this.ao.dispose(); this.denoised.dispose();
    this.gtao.dispose(); this.denoise.dispose();
    this.quad.geometry.dispose(); this.noise.dispose(); this.denoiseNoise.dispose();
  }
}
