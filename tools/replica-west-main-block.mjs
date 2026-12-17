// Six surveyed volumes along the west side of Main Street, from the corner
// shops to the low civic annex. Every one gets its own storefront rhythm,
// eave and parapet height, roof finish and service court. Volume IDs and
// source keys refer to the pinned survey; the walls, doors, floor support
// and collision remain the archive's. The bake budget is one near and far
// tile per volume and no new texture, draw group or runtime object.
export const westMainKits = [
  {id:2805,key:'w1002832523',style:'sash',body:'brick',bodyColor:0x8d5e4b,trim:0xc2b49a,
    frames:0x3f4a46,glassTone:0x587278,roof:'standing',roofColor:0x5f7469,bay:3.05,floor:3.18,groundHeight:3.92,
    width:.62,glass:.50,plinth:.42,lintel:.25,coping:.62,inset:.26,finish:'green',court:'service racks',bays:'office'},
  {id:2558,key:'w912478072',style:'display',body:'stone',bodyColor:0xb09e84,trim:0xcdbfa4,
    frames:0x55503f,glassTone:0x5e7775,roof:'membrane',roofColor:0x8a8576,bay:4.46,floor:3.31,groundHeight:3.55,
    width:.82,glass:.63,plinth:.34,lintel:.19,coping:.28,inset:.36,finish:'gravel',court:'cooling terrace',bays:'display'},
  {id:2880,key:'r19175162',style:'display',body:'siding',bodyColor:0x8fa093,trim:0xcfc7ae,
    frames:0x41534f,glassTone:0x55727a,roof:'standing',roofColor:0x70807f,bay:3.62,floor:2.96,groundHeight:3.12,
    width:.76,glass:.57,plinth:.30,lintel:.17,coping:.20,inset:.22,finish:'zinc',court:'workshop monitors',bays:'stalls'},
  {id:2881,key:'r19175163',style:'display',body:'brick',bodyColor:0xa56f58,trim:0xbfae92,
    frames:0x4a4b43,glassTone:0x5a7279,roof:'membrane',roofColor:0x76736a,bay:3.28,floor:2.82,groundHeight:2.96,
    width:.70,glass:.60,plinth:.36,lintel:.22,coping:.46,inset:.30,finish:'rubber',court:'cooling terrace',bays:'paired'},
  {id:2737,key:'w912573720',style:'arcade',body:'stone',bodyColor:0xa89a86,trim:0xd2c7ae,
    frames:0x4d5a52,glassTone:0x587a76,roof:'membrane',roofColor:0x9a9382,bay:2.78,floor:3.0,groundHeight:3.6,
    width:.58,glass:.66,plinth:.28,lintel:.30,coping:.34,inset:.40,finish:'limestone',court:'service racks',bays:'display'},
  {id:2656,key:'w912541365',style:'ribbon',body:'brick',bodyColor:0x7f5f4f,trim:0xb4a78f,
    frames:0x434d4c,glassTone:0x536c74,roof:'membrane',roofColor:0x6e6f68,bay:4.92,floor:3.4,groundHeight:3.5,
    width:.90,glass:.54,plinth:.46,lintel:.26,coping:.52,inset:.32,finish:'slate',court:'workshop monitors',bays:'office'},
].map(kit=>({...kit,region:'West Main',authoredBlock:true,compactFarWall:true,
  relief:kit.bays==='office'?'stair':'paired',roofCourts:2}));
