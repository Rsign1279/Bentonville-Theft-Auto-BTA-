import { bakeLandCover, landCoverSize, type Area } from './replicaAerialLandCover';

const channel=self as unknown as Pick<Worker,'postMessage' | 'addEventListener'>;
channel.addEventListener('message',(event:MessageEvent<{x:number;z:number;apron:Area}>)=>{
  const {x,z,apron}=event.data;
  const pixels=bakeLandCover(x,z,apron,landCoverSize);
  channel.postMessage(pixels.buffer,[pixels.buffer]);
});
