// Round seven harness: a WebGL2 context that does nothing on the GPU side, so
// three's real WebGLRenderer runs its whole CPU path (culling, sorting, state,
// buffer and texture management) and draw calls come from three's own logic.
// Real enum values for the limits three reads; every other call is a counted
// no-op. getActiveUniform/getActiveAttrib report nothing, so three uploads no
// uniforms and binds no attributes: renderer.render() CPU here is a lower bound.

// Enums three reads back or switches on (values from the WebGL2 spec).
const GLC={VERSION:0x1F02,SHADING_LANGUAGE_VERSION:0x8B8C,RENDERER:0x1F01,VENDOR:0x1F00,MAX_TEXTURE_SIZE:0x0D33,
  MAX_CUBE_MAP_TEXTURE_SIZE:0x851C,MAX_TEXTURE_IMAGE_UNITS:0x8872,MAX_VERTEX_TEXTURE_IMAGE_UNITS:0x8B4C,
  MAX_COMBINED_TEXTURE_IMAGE_UNITS:0x8B4D,MAX_VERTEX_ATTRIBS:0x8869,MAX_VERTEX_UNIFORM_VECTORS:0x8DFB,MAX_VARYING_VECTORS:0x8DFC,
  MAX_FRAGMENT_UNIFORM_VECTORS:0x8DFD,MAX_SAMPLES:0x8D57,MAX_RENDERBUFFER_SIZE:0x84E8,MAX_VIEWPORT_DIMS:0x0D3A,
  MAX_3D_TEXTURE_SIZE:0x8073,MAX_ARRAY_TEXTURE_LAYERS:0x88FF,MAX_DRAW_BUFFERS:0x8824,MAX_COLOR_ATTACHMENTS:0x8CDF,
  MAX_UNIFORM_BUFFER_BINDINGS:0x8A2F,MAX_TEXTURE_MAX_ANISOTROPY_EXT:0x84FF,TEXTURE_MAX_ANISOTROPY_EXT:0x84FE,
  SCISSOR_BOX:0x0C10,VIEWPORT:0x0BA2,LINK_STATUS:0x8B82,COMPILE_STATUS:0x8B81,FRAMEBUFFER_COMPLETE:0x8CD5,
  ACTIVE_UNIFORMS:0x8B86,ACTIVE_ATTRIBUTES:0x8B89,TIMEOUT_EXPIRED:0x911B,ALREADY_SIGNALED:0x911A,CONDITION_SATISFIED:0x911C,
  CURRENT_PROGRAM:0x8B8D,TEXTURE_BINDING_2D:0x8069,ARRAY_BUFFER_BINDING:0x8894,FRAMEBUFFER_BINDING:0x8CA6,
  UNSIGNED_BYTE:0x1401,FLOAT:0x1406,HALF_FLOAT:0x140B,UNSIGNED_SHORT:0x1403,UNSIGNED_INT:0x1405,
  RGBA:0x1908,RGB:0x1907,RED:0x1903,RG:0x8227,DEPTH_COMPONENT:0x1902,DEPTH_STENCIL:0x84F9,
  TEXTURE_2D:0x0DE1,TEXTURE_CUBE_MAP:0x8513,TEXTURE_3D:0x806F,TEXTURE_2D_ARRAY:0x8C1A,
  ARRAY_BUFFER:0x8892,ELEMENT_ARRAY_BUFFER:0x8893,UNIFORM_BUFFER:0x8A11,
  TRIANGLES:0x0004,LINES:0x0001,LINE_STRIP:0x0003,POINTS:0x0000,
  STATIC_DRAW:0x88E4,DYNAMIC_DRAW:0x88E8,STREAM_DRAW:0x88E0,NO_ERROR:0,
};
const LIMITS={[GLC.MAX_TEXTURE_SIZE]:8192,[GLC.MAX_CUBE_MAP_TEXTURE_SIZE]:8192,[GLC.MAX_TEXTURE_IMAGE_UNITS]:16,
  [GLC.MAX_VERTEX_TEXTURE_IMAGE_UNITS]:16,[GLC.MAX_COMBINED_TEXTURE_IMAGE_UNITS]:32,[GLC.MAX_VERTEX_ATTRIBS]:16,
  [GLC.MAX_VERTEX_UNIFORM_VECTORS]:1024,[GLC.MAX_VARYING_VECTORS]:30,[GLC.MAX_FRAGMENT_UNIFORM_VECTORS]:1024,
  [GLC.MAX_SAMPLES]:4,[GLC.MAX_RENDERBUFFER_SIZE]:8192,[GLC.MAX_3D_TEXTURE_SIZE]:2048,[GLC.MAX_ARRAY_TEXTURE_LAYERS]:2048,
  [GLC.MAX_DRAW_BUFFERS]:8,[GLC.MAX_COLOR_ATTACHMENTS]:8,[GLC.MAX_UNIFORM_BUFFER_BINDINGS]:72,[GLC.MAX_TEXTURE_MAX_ANISOTROPY_EXT]:16};
const COUNTERS=['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','useProgram','bufferData','bufferSubData',
  'texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','compressedTexImage2D','compressedTexSubImage2D',
  'bindFramebuffer','clear','compileShader','linkProgram'];

/** Bytes of one pixel for an upload with this format/type (WebGL enums). */
function pixelBytes(format,type){
  const channels=format===GLC.RGBA?4:format===GLC.RGB?3:format===GLC.RG?2:1;
  const size=type===GLC.FLOAT?4:type===GLC.HALF_FLOAT||type===GLC.UNSIGNED_SHORT?2:type===GLC.UNSIGNED_INT?4:1;
  return channels*size;
}

/**
 * A fake WebGL2 context for canvas (width x height). counts holds running
 * totals; snapshot()/delta() give per-frame numbers.
 */
export function fakeGL(canvas){
  const counts=Object.fromEntries(COUNTERS.map(k=>[k,0]));
  counts.bufferBytes=0;counts.bufferSubBytes=0;counts.textureBytes=0;counts.draws=0;
  let id=1;
  const base={
    canvas,
    get drawingBufferWidth(){return canvas.width},get drawingBufferHeight(){return canvas.height},
    drawingBufferColorSpace:'srgb',unpackColorSpace:'srgb',
    getContextAttributes:()=>({alpha:false,antialias:false,depth:true,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'}),
    isContextLost:()=>false,
    // EXT_texture_compression_bptc: a desktop GPU's block format, so High/Ultra take the KTX2 path
    // (round seven package C); BC7 ids as WebGL defines them.
    getExtension:n=>/EXT_color_buffer_float|EXT_color_buffer_half_float|OES_texture_float_linear|EXT_texture_filter_anisotropic/.test(n)?
      {MAX_TEXTURE_MAX_ANISOTROPY_EXT:GLC.MAX_TEXTURE_MAX_ANISOTROPY_EXT,TEXTURE_MAX_ANISOTROPY_EXT:GLC.TEXTURE_MAX_ANISOTROPY_EXT}:
      n==='EXT_texture_compression_bptc'?{COMPRESSED_RGBA_BPTC_UNORM_EXT:0x8E8C,COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:0x8E8D,
        COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT:0x8E8E,COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT:0x8E8F}:null,
    getSupportedExtensions:()=>['EXT_color_buffer_float','EXT_color_buffer_half_float','OES_texture_float_linear','EXT_texture_filter_anisotropic','EXT_texture_compression_bptc'],
    getParameter(p){
      switch(p){
        case GLC.VERSION:return 'WebGL 2.0 (bench fake)';
        case GLC.SHADING_LANGUAGE_VERSION:return 'WebGL GLSL ES 3.00';
        case GLC.RENDERER:case GLC.VENDOR:return 'bench fake GL';
        case GLC.MAX_VIEWPORT_DIMS:return new Int32Array([8192,8192]);
        case GLC.SCISSOR_BOX:case GLC.VIEWPORT:return new Int32Array([0,0,canvas.width,canvas.height]);
        default:return LIMITS[p]??0;
      }
    },
    getShaderPrecisionFormat:()=>({rangeMin:127,rangeMax:127,precision:23}),
    getProgramParameter:(program,p)=>p===GLC.LINK_STATUS?true:0,
    getShaderParameter:()=>true,getProgramInfoLog:()=>'',getShaderInfoLog:()=>'',getShaderSource:()=>'',
    checkFramebufferStatus:()=>GLC.FRAMEBUFFER_COMPLETE,getError:()=>0,
    getActiveUniform:()=>null,getActiveAttrib:()=>null,getUniformLocation:()=>null,getAttribLocation:()=>-1,
    getUniformBlockIndex:()=>0xFFFFFFFF,getActiveUniformBlockParameter:()=>0,getActiveUniforms:()=>[],getUniformIndices:()=>[],
    fenceSync:()=>({}),clientWaitSync:()=>GLC.ALREADY_SIGNALED,getSyncParameter:()=>0,deleteSync(){},
    getBufferSubData(){},readPixels(){},getQueryParameter:()=>0,
    drawElements(){counts.drawElements++;counts.draws++},
    drawArrays(){counts.drawArrays++;counts.draws++},
    drawElementsInstanced(){counts.drawElementsInstanced++;counts.draws++},
    drawArraysInstanced(){counts.drawArraysInstanced++;counts.draws++},
    useProgram(){counts.useProgram++},
    bufferData(target,data){counts.bufferData++;counts.bufferBytes+=typeof data==='number'?0:data?.byteLength??0},
    // three's partial updates use the 5-argument form: (target, dstByteOffset, srcData, srcOffset, length).
    bufferSubData(target,offset,data,srcOffset,length){
      counts.bufferSubData++;
      counts.bufferSubBytes+=length!==undefined?length*(data.BYTES_PER_ELEMENT??1):
        (data?.byteLength??0)-(srcOffset??0)*(data?.BYTES_PER_ELEMENT??1);
    },
    texImage2D(...a){
      counts.texImage2D++;
      if(a.length>=9)counts.textureBytes+=(a[3]*a[4]*pixelBytes(a[6],a[7]))||0;
      else{const src=a[5];counts.textureBytes+=((src?.width??0)*(src?.height??0)*pixelBytes(a[3],a[4]))||0}
    },
    texSubImage2D(...a){
      counts.texSubImage2D++;
      if(a.length>=9)counts.textureBytes+=(a[4]*a[5]*pixelBytes(a[6],a[7]))||0;
      else{const src=a[6];counts.textureBytes+=((src?.width??0)*(src?.height??0)*pixelBytes(a[4],a[5]))||0}
    },
    texImage3D(...a){counts.texImage3D++;counts.textureBytes+=(a[3]*a[4]*a[5]*pixelBytes(a[7],a[8]))||0},
    texSubImage3D(...a){counts.texSubImage3D++;counts.textureBytes+=(a[5]*a[6]*a[7]*pixelBytes(a[8],a[9]))||0},
    texStorage2D(){counts.texStorage2D++},
    compressedTexImage2D(...a){counts.compressedTexImage2D++;counts.textureBytes+=a[6]?.byteLength??0},
    compressedTexSubImage2D(...a){counts.compressedTexSubImage2D++;counts.textureBytes+=a[7]?.byteLength??0},
    bindFramebuffer(){counts.bindFramebuffer++},clear(){counts.clear++},
    compileShader(){counts.compileShader++},linkProgram(){counts.linkProgram++},
  };
  const gl=new Proxy(base,{get(t,k){
    if(k in t)return t[k];
    if(typeof k!=='string')return undefined;
    if(/^[A-Z0-9_]+$/.test(k))return t[k]=GLC[k]??(0x10000+id++);
    if(k.startsWith('create'))return t[k]=()=>({benchId:id++});
    if(k.startsWith('is'))return t[k]=()=>true;
    return t[k]=()=>{};
  }});
  return {gl,counts,snapshot:()=>({...counts}),delta:(before)=>Object.fromEntries(Object.keys(counts).map(k=>[k,counts[k]-before[k]]))};
}

/** A canvas for the renderer, 1280x720 by default (the harness never resizes). */
export function benchCanvas(width=1280,height=720){
  return {width,height,clientWidth:width,clientHeight:height,style:{},addEventListener(){},removeEventListener(){},
    getContext:null,setAttribute(){},getBoundingClientRect:()=>({left:0,top:0,width,height})};
}
