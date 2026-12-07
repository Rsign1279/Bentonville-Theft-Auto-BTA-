import {Models} from './models';
export function drawBike(m: Models, turn: number, spin: number, paint: number | null = null) {
  for (const side of [-1, 1]) {
    const yaw = side === 1 ? turn : 0;
    const z = side * .65;
    m.part('ring', 0, .368, z, .34, .34, .34, 0x262b2a, 0, yaw + Math.PI / 2);
    m.part('ring', 0, .368, z, .275, .275, .275, 0x899590, 0, yaw + Math.PI / 2);
    m.part('wheel', 0, .368, z, .072, .079, .079, 0x394b4b, spin, yaw);
    for (let spoke = 0; spoke < 3; spoke++) {
      m.part('box', 0, .368, z, .024, .50, .012, 0x7a8581, spin + spoke * Math.PI / 3, yaw);
    }
  }
  drawBikeFrame(m, turn, paint);
}

/** Distant riders still get a frame and tires when the detailed spoke rings are full. */
export function drawBikeSilhouette(m: Models, paint: number | null = null) {
  if (m.remaining('wheel') >= 2) {
    for (const side of [-1,1]) m.part('wheel',0,.368,side*.65,.072,.34,.34,0x262b2a);
  }
  drawBikeFrame(m, 0, paint);
}

function drawBikeFrame(m: Models, turn: number, paint: number | null) {
  m.part('box',0,.56,0,.085,.085,1.32,paint??0xe9a43d,-.13);
  m.part('box',0,.76,-.19,.085,.7,.1,paint??0xce7d31,-.34);
  m.part('box',0,.81,.11,.085,.075,.9,paint??0xffb34c,.14);
  m.part('box',0,.69,.56,.1,.79,.1,0x344744,-.19);
  m.part('box',0,1.06,-.29,.22,.07,.31,0x292e2c);
  m.part('box',0,1.13,.52,.65,.055,.07,0x475451,0,turn);
}
