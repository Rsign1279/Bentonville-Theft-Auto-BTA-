// Serialized by Playwright. Keep this probe independent of imports and of
// WebGL queries that would synchronize the renderer with the GPU process.
export function installDriveGraphicsProbe(){
  const gl=WebGL2RenderingContext.prototype;
  const shaders=new WeakMap(), programs=new WeakMap(), contexts=new WeakMap();
  const buffers=new WeakMap(), instanceBuffers=new WeakSet(), framebuffers=new WeakMap();
  const matrixBufferIds=new Set();
  let nextId=1, events, begin;
  const attributes=()=>({matrices:new Map(),divisors:new Set(),indices:null});

  function state(context){
    let current=contexts.get(context);
    if(!current){
      current={bindings:new Map(),defaultAttributes:attributes(),attributes:new WeakMap(),vao:null,program:null,target:0};
      contexts.set(context,current);
    }
    return current;
  }
  function lanes(current){
    if(!current.vao)return current.defaultAttributes;
    let bound=current.attributes.get(current.vao);
    if(!bound){bound=attributes();current.attributes.set(current.vao,bound);}
    return bound;
  }
  function listen(name,callback){
    const forward=gl[name];
    gl[name]=function(...args){
      const result=Reflect.apply(forward,this,args);
      callback(this,args);
      return result;
    };
  }
  const log=fields=>events?.push({at:performance.now(),...fields});
  function markMatrix(buffer){
    instanceBuffers.add(buffer);
    const id=buffers.get(buffer)?.id;
    if(id!==undefined)matrixBufferIds.add(id);
  }

  listen('shaderSource',(_,[shader,source])=>{
    const label=source.match(/^#define SHADER_NAME (.*)$/m)?.[1].trim()||'unnamed';
    let hash=2166136261;
    for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619);
    shaders.set(shader,{label,hash:(hash>>>0).toString(16)});
  });
  listen('attachShader',(_,[program,shader])=>{
    let descriptor=programs.get(program);
    if(!descriptor){descriptor={id:nextId++,stages:[]};programs.set(program,descriptor);}
    const source=shaders.get(shader);
    if(source)descriptor.stages.push(source);
  });
  listen('useProgram',(context,[program])=>{
    const current=state(context), next=program&&programs.get(program);
    if(current.program!==next){
      current.program=next;
      if(events)log({kind:'program',id:next?.id??0});
    }
  });
  listen('bindVertexArray',(context,[vao])=>{state(context).vao=vao;});
  listen('bindBuffer',(context,[target,buffer])=>{
    if(target!==context.ELEMENT_ARRAY_BUFFER){state(context).bindings.set(target,buffer);return;}
    lanes(state(context)).indices=buffer;
  });
  listen('vertexAttribPointer',(context,[location,size,type,,stride])=>{
    const current=state(context),{matrices,divisors}=lanes(current);
    // Three binds each vec4 column of an instanced mat4 with this stride.
    const buffer=size===4&&type===context.FLOAT&&stride===64&&current.bindings.get(context.ARRAY_BUFFER);
    if(buffer){
      matrices.set(location,buffer);
      if(divisors.has(location))markMatrix(buffer);
    }else matrices.delete(location);
  });
  listen('vertexAttribDivisor',(context,[location,divisor])=>{
    const {matrices,divisors}=lanes(state(context));
    if(divisor>0){
      divisors.add(location);
      const buffer=matrices.get(location);
      if(buffer)markMatrix(buffer);
    }else divisors.delete(location);
  });

  for(const name of ['bufferData','bufferSubData'])listen(name,(context,args)=>{
    const [target]=args,current=state(context);
    const buffer=target===context.ELEMENT_ARRAY_BUFFER?lanes(current).indices:current.bindings.get(target);
    if(!buffer)return;
    const isStorage=name==='bufferData',data=args[isStorage?1:2];
    const from=args[3]??0,part=args[4]??0;
    const unit=data?.BYTES_PER_ELEMENT??1;
    const bytes=typeof data==='number'?data:part>0?part*unit:Math.max(0,(data?.byteLength??0)-from*unit);
    let record=buffers.get(buffer);
    if(!record){record={id:nextId++,bytes:0};buffers.set(buffer,record);}
    if(events)log({kind:name,target,id:record.id,bytes,previousBytes:record.bytes,instanceMatrix:instanceBuffers.has(buffer)});
    if(isStorage)record.bytes=bytes;
  });
  listen('bindFramebuffer',(context,[target,framebuffer])=>{
    if(target===context.READ_FRAMEBUFFER)return;
    let id=framebuffer&&framebuffers.get(framebuffer);
    if(framebuffer&&!id){id=nextId++;framebuffers.set(framebuffer,id);}
    const current=state(context);
    current.target=id??0;
  });
  for(const name of ['renderbufferStorage','renderbufferStorageMultisample','texStorage2D','texStorage3D']){
    listen(name,(_,args)=>{if(events)log({kind:name,size:args.slice(name==='renderbufferStorage'?2:3)});});
  }
  for(const name of ['texImage2D','texSubImage2D','compressedTexImage2D','texImage3D','texSubImage3D']){
    listen(name,(_,args)=>{
      if(!events)return;
      let size;
      if(name==='texImage2D'&&args.length===6)size=[args[5]?.width,args[5]?.height];
      else if(name==='texSubImage2D'&&args.length===7)size=[args[6]?.width,args[6]?.height];
      else if(name==='texSubImage2D')size=args.slice(4,6);
      else if(name==='texSubImage3D')size=args.slice(5,8);
      else size=args.slice(3,name==='texImage3D'?6:5);
      log({kind:name,size});
    });
  }
  listen('viewport',(context,args)=>{
    const current=state(context),viewport=args.join(',');
    if(viewport===current.viewport)return;
    current.viewport=viewport;
    if(events)log({kind:'viewport',bounds:args,target:current.target});
  });
  for(const name of ['drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced']){
    listen(name,(context,args)=>{
      if(!events)return;
      const current=state(context), indexed=name.startsWith('drawElements'),instanced=name.endsWith('Instanced');
      const matrixBuffers=instanced?[...new Set([...lanes(current).matrices.values()]
        .filter(buffer=>buffer&&instanceBuffers.has(buffer)).map(buffer=>buffers.get(buffer)?.id).filter(Boolean))]:[];
      log({kind:'draw',program:current.program,target:current.target,mode:args[0],elements:args[indexed?1:2],
        instances:instanced?args[indexed?4:3]:1,matrixBuffers});
    });
  }

  window.replicaBenchStartDriveGraphics=()=>{events=[];begin=performance.now();};
  window.replicaBenchStopDriveGraphics=frames=>{
    const entries=events;
    events=undefined;
    const dictionary={},usedBy=new Map();
    const gather=calls=>{
      const draws={},targets={},resources=[];
      let switches=0;
      for(const {kind,program,target,elements,instances,mode,matrixBuffers,...activity} of calls){
        if(kind==='program'){switches++;continue;}
        if(kind!=='draw'){
          if(kind.startsWith('buffer')&&matrixBufferIds.has(activity.id))activity.instanceMatrix=true;
          resources.push({kind,...(target===undefined?{}:{target}),...activity});
          continue;
        }
        const id=program?.id??0;
        if(program)dictionary[id]=program.stages;
        for(const buffer of matrixBuffers){
          if(!usedBy.has(buffer))usedBy.set(buffer,new Set());
          usedBy.get(buffer).add(id);
        }
        const count=draws[id]??={calls:0,instances:0,triangles:0};
        count.calls++;count.instances+=instances;
        if(mode===4)count.triangles+=elements*instances/3;
        targets[target]=(targets[target]??0)+1;
      }
      return {draws,targets,switches,resources};
    };
    const cursor=frames.map(({observedAt})=>observedAt);
    let previous=0;
    const intervals=cursor.map((end,index)=>{
      let next=previous;
      while(next<entries.length&&entries[next].at<end)next++;
      const result=gather(entries.slice(previous,next));
      previous=next;
      return {index,start:cursor[index-1]??begin,end,...result};
    });
    return {programs:dictionary,instanceBufferPrograms:Object.fromEntries([...usedBy].map(([id,ids])=>[id,[...ids]])),intervals};
  };
}
