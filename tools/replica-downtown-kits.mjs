/** Original architecture variants fitted to individual survey envelopes on
 * the Square, Main and 2nd streets. Tags bind the art to the survey volume.
 * The measured footprint, elevations, doors and collision stay authoritative.
 */
export const downtownArchitectureKits = [
  // The long elevation on the southwest corner is visible past the museum.
  {id:2561,key:'w912478085',style:'display',relief:'iron',corridor:'shops',body:'brick',bodyColor:0x8c583f,
    trim:0xc2aa86,frames:0x354746,glassTone:0x607d83,roof:'membrane',roofColor:0x6e6962,
    floor:3.46,bay:3.55,width:.72,glass:.57,plinth:.51,lintel:.29,coping:.48,inset:.30,
    groundHeight:3.78,roofTreatment:'truss lights',roofCourts:2},
  {id:2562,key:'w912478086',style:'sash',relief:'iron',body:'stone',bodyColor:0xa79e88,
    trim:0xc1ae8f,frames:0x384742,glassTone:0x67838a,roof:'standing',roofColor:0x556263,
    floor:3.08,bay:3.11,width:.57,glass:.55,plinth:.37,lintel:.19,coping:.30,inset:.23},
  {id:2748,key:'w912573732',style:'sash',relief:'stack',body:'brick',bodyColor:0x805344,
    trim:0xb3a283,frames:0x4d5347,glassTone:0x556f77,roof:'standing',roofColor:0x676f63,
    floor:3.13,bay:3.84,width:.60,glass:.53,plinth:.50,lintel:.23,coping:.40,inset:.26},
  // The L-shaped commercial volume across from the Main Street windows.
  {id:2565,key:'w912478090',style:'display',relief:'stair',body:'brick',bodyColor:0x9e674a,
    baseBody:'stone',baseBodyColor:0xab9877,trim:0xc3aa85,frames:0x514638,glassTone:0x546f75,
    roof:'membrane',roofColor:0x827a6c,
    floor:3.36,bay:3.83,width:.76,glass:.64,plinth:.45,lintel:.29,coping:.43,inset:.28,
    groundHeight:3.61,roofTreatment:'service bands',roofCourts:2},
  // Commercial and service buildings to the west of the preserved museum.
  {id:2891,key:'w1427720556',style:'sash',relief:'stack',body:'stone',bodyColor:0x998c75,
    trim:0xcab295,frames:0x3b4d49,glassTone:0x55747b,roof:'standing',roofColor:0x526770,
    floor:3.20,bay:3.30,width:.70,glass:.61,plinth:.57,lintel:.23,coping:.43,inset:.31,
    roofTreatment:'service deck',roofCourts:2},
  {id:2735,key:'w912573718',style:'display',relief:'terracotta',body:'brick',bodyColor:0x88634c,
    trim:0xb6a58e,frames:0x3b514f,glassTone:0x647f83,roof:'standing',roofColor:0x688177,
    floor:3.73,bay:3.69,width:.79,glass:.63,plinth:.41,lintel:.24,coping:.39,inset:.23},
  {id:2736,key:'w912573719',style:'clerestory',relief:'gallery',body:'steel',bodyColor:0x93988d,
    trim:0xb9b4a3,frames:0x545a56,glassTone:0x526d75,roof:'standing',roofColor:0x606b6b,
    floor:4.01,bay:4.98,width:.75,glass:.35,plinth:.62,lintel:.19,coping:.29,inset:.18,
    roofTreatment:'long lights'},
  // A sequence of narrow older volumes by NW A Street, with recessed shop
  // levels, differentiated upper sash and finishes and visible roof breaks.
  {id:2551,key:'w799259120',style:'display',relief:'iron',corridor:'studio',body:'brick',bodyColor:0x8a5140,
    trim:0xc9b08c,frames:0x46504b,glassTone:0x60797d,roof:'membrane',roofColor:0x79756b,
    floor:3.20,bay:2.99,width:.71,glass:.56,plinth:.47,lintel:.22,coping:.46,inset:.28,
    groundHeight:4.01,roofTreatment:'service deck'},
  {id:2552,key:'w799259121',style:'sash',relief:'gallery',corridor:'offices',body:'stone',bodyColor:0xa9a392,
    trim:0xcbc0a4,frames:0x4f5b56,glassTone:0x5c757a,roof:'standing',roofColor:0x677978,
    floor:3.22,bay:3.18,width:.70,glass:.58,plinth:.55,lintel:.20,coping:.51,inset:.31,
    roofTreatment:'long lights'},
  {id:2553,key:'w799259122',style:'arcade',relief:'terracotta',body:'brick',bodyColor:0x995f47,
    trim:0xd0b59a,frames:0x5e5046,glassTone:0x526b75,roof:'membrane',roofColor:0x827b70,
    floor:3.28,bay:4.11,width:.71,glass:.58,plinth:.48,lintel:.21,coping:.38,inset:.24},
  {id:2556,key:'w799496326',style:'sash',relief:'stack',body:'brick',bodyColor:0x6f5142,
    trim:0xb8aa92,frames:0x4d4741,glassTone:0x648188,roof:'standing',roofColor:0x626e72,
    floor:3.14,bay:2.83,width:.61,glass:.55,plinth:.43,lintel:.18,coping:.34,inset:.26},
  {id:2542,key:'w533179978',style:'clerestory',relief:'workbay',body:'steel',bodyColor:0x94998e,
    baseBody:'brick',baseBodyColor:0x867063,trim:0xbdb29b,frames:0x4c554e,glassTone:0x58777d,
    roof:'standing',roofColor:0x667677,
    floor:3.75,bay:4.48,width:.78,glass:.49,plinth:.61,lintel:.22,coping:.38,inset:.28,
    roofTreatment:'truss lights',roofCourts:2},
  // The south-facing cream Square elevation keeps its surveyed envelope.
  {id:2966,key:'MS023113010_124720',style:'display',relief:'gallery',corridor:'arcade',body:'stone',bodyColor:0xb4a38a,
    trim:0xd0c0a5,frames:0x514d41,glassTone:0x617979,roof:'standing',roofColor:0x72827e,
    floor:3.40,bay:3.35,width:.76,glass:.64,plinth:.53,lintel:.25,coping:.35,inset:.24,
    roofTreatment:'truss lights',roofCourts:2},
].map(kit=>({region:'Downtown blocks',authoredBlock:true,...kit}));
