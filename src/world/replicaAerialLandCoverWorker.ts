import { bakeLandCover, landCoverSize, type Area } from './replicaAerialLandCover';

const channel=self as unknown as Pick<Worker,'postMessage' | 'addEventListener'>;
channel.addEventListener('message',(event:MessageEvent<{x:number;z:number;apron:Area}>)=>{
  const {x,z,apron}=event.data;
  const rows=new Uint8Array(landCoverSize*landCoverSize*4);
  const pixels=bakeLandCover(x,z,apron,landCoverSize,rows);
  channel.postMessage({map:pixels.buffer,rows:rows.buffer},[pixels.buffer,rows.buffer]);
});
