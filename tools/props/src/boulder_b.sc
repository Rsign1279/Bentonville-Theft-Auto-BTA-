# Field boulder of unit base radius (scaled by r at run time) in a neutral
# white so the place's tint can multiply in: overlapping squashed spheres,
# voxel-remeshed into one lumpy stone, cut flat at the bottom and reduced
# with decimate() for each LOD.
_rock = sphere(0.95,segs=12) | scale(1.0,0.95,0.55) | add(sphere(0.6,segs=10) | scale(0.9,1.0,0.8), at=(-0.35,0.3,0.22)) | add(sphere(0.5,segs=10) | scale(1,0.8,0.7), at=(0.5,-0.25,0.1)) | add(sphere(0.4,segs=8), at=(0.25,0.5,0.0)) | remesh(voxel_size=0.07) | bisect(normal=(0,0,-1),offset=0.08) | move(0,0,0.08)
l0_rock = _rock | decimate(faces=300) | flat() | mat("rock",color=(1,1,1))
l1_rock = _rock | decimate(faces=60) | flat() | mat("rock",color=(1,1,1))
