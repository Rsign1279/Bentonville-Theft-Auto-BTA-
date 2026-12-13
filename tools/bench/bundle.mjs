// Bundles tools/bench/entry.ts with esbuild (vite ships it) and imports it.
// Same pattern as tools/anim-round5.test.mjs; import.meta.env.BASE_URL is '/'.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';

const root=new URL('../..',import.meta.url).pathname;
let loaded;
/** The bench module namespace, built once per process. */
export async function loadBench(){
  if(loaded)return loaded;
  const started=performance.now();
  const {outputFiles}=await build({
    stdin:{contents:readFileSync(new URL('./entry.ts',import.meta.url),'utf8'),resolveDir:new URL('.',import.meta.url).pathname,loader:'ts',sourcefile:'bench-entry.ts'},
    bundle:true,platform:'node',format:'esm',write:false,absWorkingDir:root,
    define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.DEV':'false','import.meta.env.PROD':'true','import.meta.env.MODE':'"production"'},
    logLevel:'error',
  });
  const code=outputFiles[0].text;
  const module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  loaded={module,bundleMs:performance.now()-started,bytes:code.length};
  return loaded;
}
