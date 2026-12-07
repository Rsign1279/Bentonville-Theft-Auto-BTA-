import type {InteriorDetail} from './interiorDetails'
import type {InteriorPlan} from './interiorPlan'

const oak = 0xa57b54
const pine = 0xc19b69
const walnut = 0x644838
const dark = 0x384846
const trim = 0x746451
const linen = 0xe8d7b7
const brass = 0xb0a179
const chrome = 0xa5b1ad
const teal = 0x4a746e
const rust = 0xaa5947

function counter(parts: InteriorDetail[], z: number, width: number, depth: number, body: number, top: number) {
  parts.push(
    ['box', 0, .16, z, width - .34, .27, depth - .12, dark],
    ['box', 0, .63, z, width, .89, depth, body],
    ['bevel', 0, 1.14, z, width + .17, .15, depth + .15, top],
    ['box', 0, .94, z + depth / 2 + .014, width - .18, .074, .035, oak],
  )
  for (let x = -width / 2 + .38; x < width / 2 - .1; x += .43) {
    parts.push(['box', x, .58, z + depth / 2 + .018, .072, .64, .039, body])
  }
}

function till(parts: InteriorDetail[], x: number, z: number) {
  parts.push(
    ['bevel', x, 1.25, z, .52, .091, .41, dark],
    ['box', x, 1.29, z + .10, .44, .025, .17, 0x798b83],
    ['bevel', x, 1.47, z - .07, .43, .31, .094, dark, 0, -.17],
    ['box', x, 1.48, z + .008, .37, .23, .017, 0x6d9c8d, 0, -.17],
  )
}

function cup(parts: InteriorDetail[], x: number, y: number, z: number, color: number) {
  parts.push(
    ['cylinder', x, y + .024, z, .26, .034, .24, linen],
    ['cylinder', x, y + .11, z, .16, .15, .16, color],
    ['cylinder', x, y + .186, z, .129, .014, .129, 0x745642],
    ['bevel', x + .093, y + .111, z, .082, .079, .048, color],
  )
}

function planter(parts: InteriorDetail[], x: number, z: number, size: number, color: number) {
  parts.push(
    ['cylinder', x, size * .37, z, size, size * .73, size, color],
    ['cylinder', x, size * .73, z, size * .89, .045, size * .89, 0x74604a],
    ['round', x - size * .18, size * .99, z + size * .15, size * .48, size * .66, size * .34, 0x6d805a, .2, -.28, .3],
    ['round', x + size * .19, size * 1.07, z - size * .14, size * .48, size * .86, size * .38, 0x879768, -.1, .17, -.34],
    ['round', x + size * .02, size * 1.29, z + size * .13, size * .43, size * .78, size * .43, 0x587554, .18, .14],
  )
}

function pendant(parts: InteriorDetail[], x: number, z: number, y: number, width: number, color: number) {
  parts.push(
    ['cylinder', x, (4.57 + y) / 2, z, .036, 4.57 - y, .036, dark],
    ['cylinder', x, y, z, width, .19, width, color],
    ['cylinder', x, y - .092, z, width - .045, .032, width - .045, 0xffdfab],
  )
}

function fiveAndDime(): InteriorPlan {
  const parts: InteriorDetail[] = []
  counter(parts, -5.52, 5.16, 1.40, 0x40675e, 0xd0a577)
  till(parts, 1.51, -5.44)
  parts.push(
    ['box', -1.32, 1.23, -5.26, .59, .033, .37, 0xb99162],
    ['box', -1.35, 1.256, -5.26, .44, .018, .27, linen, .09],
    ['bevel', -2, 1.31, -5.54, .52, .18, .32, 0x709086],
  )
  const goods = [0xc56f51, 0xd9ad63, 0x74918a, 0xa9bb84, 0xbca787, 0x798595]
  for (const side of [-1, 1]) {
    const x = side * 6.20
    parts.push(['box', x + side * .52, 1.37, -.14, .14, 2.57, 10.62, walnut])
    for (const z of [-5.40, -2.75, 0, 2.54, 5.12]) {
      parts.push(['box', x, 1.31, z, 1.14, 2.62, .102, oak])
    }
    for (const y of [.23, .81, 1.41, 2.01, 2.60]) {
      parts.push(['box', x, y, -.14, 1.13, .095, 10.54, pine])
      parts.push(['box', x - side * .555, y - .039, -.14, .055, .092, 10.54, walnut])
    }
    for (let bay = 0; bay < 4; bay++) {
      const z0 = -4.84 + bay * 2.57
      for (let shelf = 0; shelf < 4; shelf++) {
        const surface = [.278,.858,1.458,2.058][shelf]
        for (let j = 0; j < 4; j++) {
          const color = goods[(bay + j + shelf * 2 + (side + 1)) % goods.length]
          const z = z0 + j * .48, height = .22 + .065 * ((j + shelf) % 4)
          const width = .36 + ((j + bay) % 2) * .11, depth = .27 + .035 * ((j + bay) % 3)
          parts.push(['box', x, surface + height / 2, z, width, height, depth, color])
          if (shelf > 0) parts.push(['box', x - side * (width / 2 + .002), surface + height * .58,
            z, .009, .032, depth * .72, 0xe9d9b9])
        }
      }
    }
    parts.push(['bevel', side * 5.90, .24, 6.46, .83, .47, .66, 0x705847])
    for (const k of [-1, 1]) {
      parts.push(['box', side * 5.90 + k * .26, .48, 6.46, .038, .023, .66, oak])
    }
  }
  for (const x of [-1.52, 1.52]) pendant(parts, x, -4.92, 3.61, .38, teal)
  return {
    parts,
    signs: [
      {label:'CHECKOUT', x:0, y:2.78, z:-7.92, w:1.75, h:.32, ink:'#e6c192'},
      {label:'PANTRY', x:-5.57, y:2.88, z:-2.63, w:1.55, h:.31, yaw:Math.PI/2, ink:'#e6c192'},
      {label:'PAPER GOODS', x:5.57, y:2.88, z:-2.63, w:1.60, h:.31, yaw:-Math.PI/2, ink:'#a9c6a2'},
    ],
    solids:[[-6.40,-5.39,5.90,6.94],[5.39,6.40,5.90,6.94]],
    people:[{x:.45,z:-6.91,yaw:0,action:'desk'},{x:-4.95,z:1.28,yaw:-Math.PI/2,action:'work'}],
  }
}

function ozarkCoffee(): InteriorPlan {
  const parts: InteriorDetail[] = []
  counter(parts, -5.85, 5.58, 1.05, 0x526f67, 0xd2b994)
  till(parts, 2.18, -5.73)
  parts.push(
    ['bevel', -1.47, 1.37, -5.69, 1.78, .28, .78, 0x83745e],
    ['box', -1.47, 1.50, -5.65, 1.70, .035, .66, chrome],
    ['bevel', -1.47, 1.78, -5.94, 1.68, .53, .34, 0xb9bcac],
    ['box', -1.47, 1.84, -5.755, 1.46, .28, .036, 0x566467],
    ['box', -1.47, 2.056, -5.94, 1.53, .027, .33, chrome],
    ['bevel', .48, 1.26, -5.70, 1.20, .08, .65, 0x7c725b],
    ['box', .48, 1.63, -5.70, 1.20, .08, .65, 0x809693],
  )
  for (const x of [-1.92, -1.48, -1.03]) {
    parts.push(['cylinder', x, 1.64, -5.73, .118, .13, .118, chrome])
    parts.push(['box', x, 1.64, -5.64, .07, .04, .21, dark])
    parts.push(['cylinder', x, 2.135, -5.99, .13, .11, .13, linen])
  }
  for (const x of [-.10,1.06]) for (const z of [-5.98,-5.42]) {
    parts.push(['box', x, 1.445, z, .042, .34, .042, chrome])
  }
  for (const x of [.11,.43,.76]) for (const z of [-5.9,-5.58]) {
    parts.push(['bevel', x, 1.358, z, .23, .096, .19, 0xd6ac77])
  }
  parts.push(
    ['bevel', -6.08, .32, 1.27, 1.15, .52, 6.10, walnut],
    ['bevel', -5.99, .59, 1.27, .98, .22, 5.94, 0x87604c],
    ['bevel', -6.48, .94, 1.27, .32, .88, 6.03, 0x87604c],
  )
  for (const z of [-.74, 1.26, 3.26]) {
    parts.push(['bevel', -4.59, .79, z, 1.46, .10, 1.09, oak],
      ['cylinder', -4.59, .376, z, .13, .70, .13, dark],
      ['cylinder', -4.59, .07, z, .51, .09, .48, dark])
    cup(parts,-4.74,.846,z+.18,0x5c8a7e)
    pendant(parts,-4.59,z,3.38,.36,0x87745a)
  }
  for (const z of [-.80,2.90]) {
    parts.push(['cylinder', 4.81, .79, z, 1.41, .12, 1.41, pine],
      ['cylinder', 4.81, .38, z, .16, .72, .16, dark],
      ['cylinder', 4.81, .075, z, .52, .08, .52, dark])
    for (const side of [-1,1]) {
      const zz = z + side * 1.02
      parts.push(['bevel', 4.83, .47, zz, .67, .11, .63, 0xa07758],
        ['box', 4.83, .23, zz, .41, .45, .43, dark],
        ['bevel', 4.83, .76, zz + side * .25, .66, .61, .14, 0x779284])
    }
    cup(parts,4.64,.856,z-.13,0xd0ab72)
  }
  planter(parts,5.88,-4.90,.59,0x9a7860)
  planter(parts,-5.86,6.32,.52,0x727d66)
  return {
    parts,
    signs:[
      {label:'ESPRESSO  ·  COCOA  ·  TEA',x:-3.11,y:2.69,z:-7.92,w:3.8,h:.47,ink:'#d7bf89'},
      {label:'ORDER HERE',x:3.94,y:2.69,z:-7.92,w:1.92,h:.35,ink:'#d7bf89'},
    ],
    solids:[[-3.02,3.02,-6.54,-5.17],[-6.74,-5.44,-1.89,4.45],[-5.41,-3.76,-1.39,-.11],[-5.41,-3.76,.61,1.89],
      [-5.41,-3.76,2.61,3.89],[3.98,5.65,-2.27,.69],[3.98,5.65,1.43,4.37],
      [5.48,6.28,-5.30,-4.50],[-6.23,-5.49,5.95,6.69]],
    people:[{x:.14,z:-7.00,yaw:0,action:'work'},{x:4.83,z:1.88,yaw:0,action:'read'}],
  }
}

function highwayDiner(): InteriorPlan {
  const parts: InteriorDetail[] = []
  const red = 0xb8473d, pale = 0xeadbc1
  counter(parts,-6.85,5.58,1.10,rust,pale)
  parts.push(
    ['box',0,.23,-6.26,5.59,.10,.09,chrome],
    ['box',0,.98,-6.27,5.62,.07,.11,chrome],
    ['bevel',-1.55,1.52,-7.05,1.43,.64,.50,chrome],
    ['box',-1.55,1.61,-6.78,1.34,.31,.068,0x64878b],
    ['box',-1.55,1.32,-6.74,1.19,.12,.16,dark],
    ['box',0,1.098,-8.59,5.32,2.19,.65,0x6b7774],
    ['box',0,2.19,-8.54,5.40,.11,.76,chrome],
  )
  till(parts,2.14,-6.75)
  for (const x of [-2.63,-1.70,1.70,2.63]) {
    parts.push(['cylinder',x,.068,-5.37,.52,.12,.52,chrome],
      ['cylinder',x,.40,-5.37,.083,.69,.083,chrome],
      ['cylinder',x,.77,-5.37,.54,.16,.54,red],
      ['cylinder',x,.701,-5.37,.53,.048,.53,pale])
  }
  for (const side of [-1,1]) {
    const x = side * 6.35
    for (const z of [-1.07,2.85,6.50]) {
      const endX = x + side * .03
      parts.push(['bevel',x,.775,z,1.60,.087,1.20,pale],
        ['cylinder',x,.374,z,.17,.71,.17,chrome],
        ['cylinder',x,.064,z,.63,.09,.61,dark],
        ['box',x - side * .78,.768,z,.078,.058,1.19,chrome])
      for (const s of [-1,1]) {
        parts.push(
          ['box',endX,.26,z+s*.94,1.75,.47,.77,0x68524c],
          ['bevel',endX,.542,z+s*.92,1.78,.21,.70,red],
          ['bevel',endX,.92,z+s*1.172,1.79,.72,.30,red,0,s*.08],
          ['box',endX,.55,z+s*.610,1.71,.038,.03,pale],
        )
      }
      parts.push(['bevel',x + side * .44,.90,z+.20,.24,.16,.21,chrome],
        ['cylinder',x+side*.30,.916,z-.21,.088,.22,.088,0xb94d40],
        ['cylinder',x+side*.11,.905,z-.21,.083,.195,.083,0xd7ba68])
    }
    parts.push(['box',side * 7.89,1.43,1.92,.075,.15,11.84,chrome],
      ['box',side * 7.84,1.62,1.92,.045,.13,11.70,red])
    pendant(parts,side * 2.26,-6.17,3.44,.49,red)
  }
  for (let i = 0; i < 4; i++) {
    const x = -1.77 + i * .33
    parts.push(['cylinder',x,2.33,-8.53,.17,.16,.17,linen])
  }
  return {
    parts,
    signs:[
      {label:'GRIDDLE  ·  MELTS  ·  SHAKES',x:0,y:2.91,z:-8.90,w:5.24,h:.62,ink:'#eaa282'},
      {label:'ORDER AT COUNTER',x:4.72,y:2.91,z:-8.90,w:2.58,h:.41,ink:'#f1d9a6'},
    ],
    solids:[[-3.02,3.02,-7.55,-6.14],[-2.78,2.78,-8.95,-8.10],[-2.97,-1.36,-5.77,-4.96],[1.36,2.97,-5.77,-4.96],
      [-7.35,-5.33,-2.49,.35],[-7.35,-5.33,1.43,4.27],[-7.35,-5.33,5.08,7.92],
      [5.33,7.35,-2.49,.35],[5.33,7.35,1.43,4.27],[5.33,7.35,5.08,7.92]],
    people:[{x:.56,z:-7.83,yaw:0,action:'desk'},{x:6.35,z:3.81,yaw:Math.PI,action:'read'}],
  }
}

function paperAndInk(): InteriorPlan {
  const parts: InteriorDetail[] = []
  counter(parts,-5.75,4.80,1.03,0x826550,0xcaa37a)
  const leather = 0xa66e57, cushion = 0xbc8669, sofaX = -3.95
  parts.push(
    ['box',sofaX,.30,.86,2.05,.45,1.24,walnut],
    ['bevel',sofaX,.61,.86,1.94,.25,1.27,cushion],
    ['bevel',sofaX,.91,.34,2.08,.79,.37,leather,0,-.11],
    ['bevel',sofaX-1.007,.76,.87,.25,.62,1.29,leather],
    ['bevel',sofaX+1.007,.76,.87,.25,.62,1.29,leather],
    ['bevel',sofaX-.57,.96,.73,.48,.39,.26,0x677d72,.08,-.20,.14],
    ['bevel',sofaX+.49,.96,.73,.48,.39,.26,0xcead7b,-.11,-.20,-.13],
    ['box',-3.69,.016,2.15,3.54,.028,3.50,0x916f59],
    ['box',-3.69,.034,2.15,3.30,.019,3.24,0xaa8968],
    ['bevel',-3.83,.49,2.72,1.18,.105,.61,oak],
    ['box',-4.24,.25,2.72,.095,.43,.47,walnut],
    ['box',-3.42,.25,2.72,.095,.43,.47,walnut],
    ['box',-4.03,.554,2.69,.33,.038,.24,0x5f766b,.11],
    ['box',-3.99,.587,2.74,.27,.030,.22,linen,-.15],
  )
  cup(parts,-3.40,.55,2.69,0x8b9b82)
  parts.push(
    ['bevel',3.91,.56,2.60,2.57,.91,1.62,0xb39777],
    ['bevel',3.91,1.011,2.60,2.58,.20,1.69,0xdcc8a5],
    ['bevel',3.34,1.16,2.61,1.48,.18,1.63,0x66817b],
    ['bevel',4.77,1.21,2.61,.51,.24,1.01,linen],
    ['bevel',5.17,1.13,2.61,.16,1.35,1.70,walnut],
    ['box',4.13,.65,-2.48,2.65,1.17,.97,walnut],
    ['bevel',4.13,1.25,-2.48,2.73,.13,1.02,oak],
    ['box',4.13,1.48,-2.70,.73,.35,.060,0x657d77],
    ['box',4.12,1.329,-2.41,.57,.035,.24,0xb7b3a3],
    ['cylinder',5.04,1.36,-2.63,.23,.11,.23,dark],
    ['cylinder',5.04,1.54,-2.63,.045,.33,.045,brass],
    ['cylinder',5.04,1.77,-2.63,.39,.26,.39,0xe8b67d],
  )
  for (let shelf=0;shelf<3;shelf++) {
    const y=1.70+shelf*.38
    parts.push(['box',4.04,y,-3.05,2.52,.078,.30,pine])
    for(let j=0;j<7;j++) {
      const height=.21+(j%3)*.048
      parts.push(['box',3.03+j*.29,y+.039+height/2,-3.00,.19,height,.22,
        [0xbc8a62,0x8e5851,0x69837c,0xb59868][(j+shelf)%4]])
    }
  }
  parts.push(
    ['box',-4.25,1.59,-6.39,1.8,3.16,.82,0x927360],
    ['box',-4.25,1.93,-5.96,.052,1.95,.053,walnut],
    ['box',-4.18,1.45,-5.946,.075,.21,.041,brass],
    ['box',-4.33,1.45,-5.946,.075,.21,.041,brass],
    ['bevel',0,1.26,-5.60,.73,.062,.47,0x758c77],
    ['box',-5.62,.10,-2.58,.69,.18,2.07,0xa7a08d],
    ['box',-5.72,.85,-2.58,.48,1.49,1.78,0x9f8d79],
    ['box',-5.474,.61,-2.58,.031,.77,1.18,0x50473b],
    ['box',-5.44,.59,-2.58,.057,.58,.96,0x3c3731],
    ['bevel',-5.61,1.57,-2.58,.68,.14,1.93,oak],
    ['box',-4.14,4.745,-4.54,1.16,.069,.94,pine],
    ['box',-4.14,4.704,-4.54,.98,.024,.75,0xa18a6d],
    ['box',-4.55,4.677,-4.62,.101,.029,.22,brass],
    ['box',.12,.64,-6.74,3.94,1.16,.43,0x7b897a],
    ['bevel',.12,1.24,-6.74,4.05,.09,.44,0xc4b695],
    ['box',.58,1.292,-6.68,.71,.025,.28,chrome],
    ['box',.58,1.308,-6.68,.53,.015,.193,0x778983],
    ['cylinder',.63,1.408,-6.86,.044,.21,.044,chrome],
    ['box',.63,1.510,-6.79,.046,.051,.172,chrome],
    ['box',.12,1.99,-6.82,3.70,.079,.26,oak],
    ['box',-1.01,2.18,-6.82,.51,.30,.26,0xa3aa91],
  )
  for (const x of [-1.51,-1.24,-.97]) parts.push(['box',x,1.25,-5.84,.22,.12,.26,0xba9e78])
  for (const x of [.18,.49,.80]) parts.push(['cylinder',x,2.105,-6.79,.168,.146,.163,linen])
  planter(parts,-4.75,4.02,.52,0x996e58)
  planter(parts,5.25,4.20,.42,0x777f68)
  pendant(parts,-3.76,2.36,3.50,.40,0x9e795a)
  return {
    parts,
    signs:[{label:'COATS',x:-4.20,y:3.39,z:-6.93,w:1.19,h:.28,ink:'#e8c8a2'}],
    solids:[[-2.64,2.64,-6.96,-5.08],[-5.96,-5.15,-3.68,-1.48],
      [-5.28,-2.63,-.04,1.66],[-4.53,-3.13,2.28,3.17],[2.51,5.41,1.61,3.61],
      [2.66,5.60,-3.13,-1.86],[-5.27,-3.22,-6.92,-5.83],[-5.11,-4.39,3.66,4.38],[4.93,5.57,3.88,4.52]],
    people:[{x:2.99,z:-5.77,yaw:-.47,action:'chat'}],
  }
}

function trailheadOutfitters(): InteriorPlan {
  const parts: InteriorDetail[] = []
  counter(parts,-5.85,5.58,1.05,0x63765a,0xb99770)
  till(parts,1.86,-5.62)
  parts.push(['box',-.83,1.257,-5.57,.69,.050,.48,0xcab78b,.13],
    ['box',-.78,1.288,-5.56,.60,.019,.40,0xd9ca9e,.13],
    ['box',-.67,1.301,-5.59,.45,.008,.044,0x89926e,.13])
  const colors=[0x668273,0x9b7251,0x687d8a,0x928657,0xa38271]
  for (const side of [-1,1]) {
    const x=side*6.24
    parts.push(['box',x+side*.48,1.52,.37,.17,2.87,10.30,0x715f4b])
    for (const z of [-4.73,-1.35,2.05,5.44]) parts.push(['box',x,1.52,z,.98,2.88,.13,walnut])
    for (const y of [.48,1.25,2.02,2.94]) parts.push(['box',x,y,.37,1.06,.092,10.28,pine])
    for (let i=0;i<7;i++) {
      const z=-4.16+i*1.37
      const color=colors[(i+(side+1))%colors.length]
      parts.push(['bevel',x,1.57,z,.40,.52,.43,color],
        ['bevel',x-side*.215,1.45,z,.097,.25,.32,color],
        ['box',x-side*.271,1.53,z,.016,.032,.29,linen],
        ['box',x-side*.16,1.86,z,.17,.082,.12,dark],
        ['box',x,.636,z-.08,.43,.22,.31,0x867459],
        ['box',x,.527,z-.08,.48,.064,.33,dark])
      parts.push(['cylinder',x,2.26,z,.26,.37,.25,colors[(i+3)%colors.length]],
        ['cylinder',x,2.46,z,.23,.057,.23,dark])
    }
  }
  parts.push(
    ['box',0,1.94,-7.78,4.34,1.42,.18,0x795a41],
    ['box',0,1.94,-7.667,4.14,1.22,.071,0xc4bf93],
    ['box',-.77,1.96,-7.625,1.32,.20,.028,0x8e9e74,.10,0,-.54],
    ['box',.17,2.06,-7.620,1.35,.045,.021,0x769b99,.10,0,.43],
    ['box',.77,1.77,-7.618,1.32,.048,.021,0xa78059,.10,0,-.22],
    ['box',5.72,1.28,-7.76,2.25,2.54,.16,0x81674d],
    ['box',4.67,1.28,-6.94,.17,2.54,1.71,0x81674d],
    ['box',6.77,1.28,-6.94,.17,2.54,1.71,0x81674d],
    ['box',5.72,2.57,-6.13,2.20,.16,.19,oak],
    ['box',5.70,1.44,-7.64,1.08,1.79,.058,0x685f4f],
    ['box',5.70,1.44,-7.592,.93,1.61,.037,0xa0b1a2],
    ['bevel',6.34,.51,-6.74,.58,.105,.88,oak],
    ['box',6.34,.23,-6.74,.40,.44,.77,walnut],
    ['box',4.95,1.34,-6.14,.38,2.20,.094,0x7a9574],
    ['box',5.08,1.34,-6.123,.10,2.16,.101,0x688971],
  )
  for (const side of [-1,1]) {
    const x=side*4.68
    parts.push(['box',x,.42,5.66,1.12,.80,1.20,0x8c734f],
      ['box',x,.854,5.66,1.22,.15,1.30,pine],
      ['bevel',x,.998,5.65,.81,.14,.75,colors[(side+3)%colors.length]],
      ['box',x,.977,6.038,.65,.075,.048,dark])
  }
  return {
    parts,
    signs:[
      {label:'TRAIL MAPS',x:0,y:2.89,z:-7.93,w:1.72,h:.32,ink:'#afd5a2'},
      {label:'PACKS',x:-5.63,y:3.23,z:.32,w:1.58,h:.35,yaw:Math.PI/2,ink:'#afd5a2'},
      {label:'DAY HIKE',x:5.63,y:3.23,z:.32,w:1.72,h:.35,yaw:-Math.PI/2,ink:'#afd5a2'},
      {label:'FIT CHECK',x:5.72,y:2.58,z:-6.022,w:1.47,h:.28,ink:'#afd5a2'},
    ],
    solids:[[-3.02,3.02,-6.54,-5.17],[-6.81,-5.56,-4.91,5.61],[5.56,6.81,-4.91,5.61],
      [4.61,4.79,-7.91,-5.99],[6.65,6.90,-7.91,-5.99],[4.62,6.91,-7.91,-7.56],
      [4.68,5.21,-6.25,-6.02],[5.97,6.69,-7.25,-6.22],
      [-5.38,-3.98,4.94,6.38],[3.98,5.38,4.94,6.38]],
    people:[{x:.70,z:-6.86,yaw:0,action:'desk'},{x:5.13,z:-1.38,yaw:Math.PI/2,action:'work'}],
  }
}

function ozarkHotelGameRoom(): InteriorPlan {
  const parts: InteriorDetail[] = []
  counter(parts,-6.85,5.56,1.05,0x526459,0xc7a97c)
  till(parts,1.88,-6.62)
  for (const x of [-3.30,3.30]) {
    const z=1.40
    parts.push(['bevel',x,1.09,z,2.71,.39,1.37,walnut],
      ['box',x,1.368,z,2.43,.064,1.08,0x3c7968],
      ['bevel',x,.51,z,2.12,.13,.23,0x745540])
    for (const side of [-1,1]) {
      parts.push(['bevel',x,1.418,z+side*.612,2.61,.14,.173,oak],
        ['bevel',x+side*1.257,1.418,z,.171,.14,1.18,oak],
        ['box',x,1.262,z+side*.690,2.57,.047,.047,brass])
      for (const u of [-1.14,0,1.14]) {
        parts.push(['cylinder',x+u,1.488,z+side*.563,.154,.024,.154,0x2c322e])
      }
      for (const u of [-1.02,1.02]) {
        parts.push(['bevel',x+u,.54,z+side*.47,.27,1.04,.25,0x75523c,0,side*.081,Math.sign(u)*.105],
          ['cylinder',x+u,.075,z+side*.47,.25,.10,.25,0x4b4136])
      }
    }
    for (let b=0;b<6;b++) {
      const color=[0xe3bb52,0x97634b,0x577c97,0xe0b9a0,0x956c71,0xdbd4b9][b]
      parts.push(['round',x+(b<5?.33+(b%3)*.117:-.62),1.453,z+(b<5?(b<3?-.071:.060):.09),.108,.108,.108,color])
    }
    for (const dx of [-.62,.62]) pendant(parts,x+dx,z,3.23,.52,0x4d7669)
  }
  parts.push(['box',-7.72,1.60,-3.85,.18,2.47,1.69,walnut],
    ['box',-7.57,.53,-3.85,.25,.13,1.68,oak],
    ['box',-7.57,2.65,-3.85,.25,.13,1.68,oak])
  for (let i=0;i<6;i++) {
    const z=-4.42+i*.23
    parts.push(['cylinder',-7.56,1.53,z,.055,1.93,.055,i%2?pine:0xb49363],
      ['cylinder',-7.56,.66,z,.058,.20,.058,0x57473a])
  }
  for (const x of [-5.93,5.93]) {
    parts.push(['bevel',x,.50,5.22,2.31,.25,.84,0x8c765b],
      ['bevel',x,.81,5.55,2.29,.78,.24,0x8c765b],
      ['box',x,.22,5.22,1.96,.41,.65,walnut])
  }
  planter(parts,6.71,-5.35,.67,0x9e7657)
  return {
    parts,
    signs:[
      {label:'GAME DESK',x:0,y:2.72,z:-8.43,w:1.8,h:.34,ink:'#cabb88'},
      {label:'CUE RACK',x:-7.54,y:2.93,z:-3.85,w:1.48,h:.29,yaw:Math.PI/2,ink:'#cabb88'},
    ],
    solids:[[-3.02,3.02,-7.54,-6.17],[-7.20,-4.66,4.69,5.82],[4.66,7.20,4.69,5.82],[6.25,7.17,-5.81,-4.89]],
    people:[{x:0,z:-7.93,yaw:0,action:'desk'},{x:4.54,z:3.08,yaw:Math.PI,action:'chat'}],
  }
}

function strideHouse(): InteriorPlan {
  const parts: InteriorDetail[] = []
  counter(parts,-6.65,5.57,1.05,0x586e66,0xc9b497)
  till(parts,1.70,-6.48)
  for (const z of [-2.45,1.35,5.18]) {
    const x=-5.75
    parts.push(['bevel',x,.13,z,1.79,.096,2.69,0x516663],
      ['bevel',x,.25,z,1.09,.28,2.31,0x596a69],
      ['box',x,.401,z,.865,.043,2.09,0x323e3e])
    for (const side of [-1,1]) {
      parts.push(['box',x+side*.437,.405,z,.083,.048,2.10,chrome],
        ['box',x+side*.432,.78,z-1.006,.109,.93,.143,0x7b8986],
        ['bevel',x+side*.421,1.16,z-.73,.13,.096,.67,0x59716c])
    }
    parts.push(['bevel',x,1.286,z-1.03,.69,.13,.31,dark,0,-.23],
      ['box',x,1.351,z-1.05,.53,.018,.205,0x659391,0,-.23])
  }
  for (const z of [-3.43,0,3.43]) {
    parts.push(['box',-8.36,2.14,z,.161,2.24,3.11,0x627770],
      ['box',-8.265,2.14,z,.032,2.06,2.94,0xa3bcb7],
      ['box',-8.240,2.60,z,.022,.031,2.77,0xc0cfc7])
  }
  for (const z of [-1.75,1.46,4.68]) {
    parts.push(['box',5.06,.018,z,2.11,.030,2.53,0x6f9084],
      ['box',5.06,.035,z,1.87,.009,2.23,0x789b8d],
      ['cylinder',6.62,.18,z+.75,.27,.36,.27,0x8fada0])
  }
  parts.push(['box',7.21,.29,-5.20,1.28,.50,3.45,0x485955],
    ['bevel',7.21,.60,-5.20,1.24,.12,3.40,0x62766f],
    ['bevel',7.21,.93,-5.20,1.05,.098,3.22,0x718181])
  for (let i=0;i<6;i++) {
    const z=-6.55+i*.54
    for (const y of [.73,1.06]) {
      parts.push(['cylinder',7.20,y,z,.11,.46,.11,chrome,0,0,Math.PI/2],
        ['cylinder',7.02,y,z,.23,.11,.23,0x485e59,0,0,Math.PI/2],
        ['cylinder',7.38,y,z,.23,.11,.23,0x485e59,0,0,Math.PI/2])
    }
  }
  parts.push(['box',7.46,.95,4.90,1.26,1.78,5.66,0x62786c])
  for (let i=0;i<7;i++) {
    const z=2.52+i*.78
    parts.push(['box',6.80,.95,z,.10,1.61,.70,i%2?0x82958a:0x778f84],
      ['box',6.733,.91,z+.23,.038,.18,.05,chrome])
  }
  planter(parts,7.50,7.98,.51,0x697e70)
  return {
    parts,
    signs:[
      {label:'WORKOUT CHECK-IN',x:0,y:2.80,z:-8.91,w:3.3,h:.39,ink:'#b5d5b8'},
      {label:'CARDIO',x:-8.21,y:3.59,z:-2.40,w:1.48,h:.31,yaw:Math.PI/2,ink:'#b5d5b8'},
      {label:'MOBILITY',x:8.41,y:2.65,z:4.60,w:1.74,h:.31,yaw:-Math.PI/2,ink:'#b5d5b8'},
    ],
    solids:[[-3.02,3.02,-7.34,-5.97],[-6.48,-5.02,-3.81,-1.09],[-6.48,-5.02,-.01,2.71],[-6.48,-5.02,3.82,6.54],
      [6.45,7.98,-7.03,-3.37],[6.68,8.20,1.97,7.83],[7.14,7.86,7.62,8.34]],
    people:[{x:.33,z:-7.82,yaw:0,action:'desk'},{x:4.82,z:1.28,yaw:-Math.PI/2,action:'stretch'}],
  }
}

const builders = {
  shop:fiveAndDime, diner:ozarkCoffee, roadhouse:highwayDiner, home:paperAndInk,
  outfitter:trailheadOutfitters, pool:ozarkHotelGameRoom, gym:strideHouse,
}

export function shopInteriorPlan(room: keyof typeof builders): InteriorPlan {
  return builders[room]()
}
