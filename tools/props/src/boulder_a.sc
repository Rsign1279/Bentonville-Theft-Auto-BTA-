# Field boulder of unit base radius (scaled by r at run time) in a neutral
# white so the place's tint can multiply in: overlapping squashed spheres,
# voxel-remeshed into one lumpy stone, cut flat at the bottom and reduced
# with decimate() for each LOD.
_rock = sphere(1,segs=12) | scale(1.0,0.84,0.6) | add(sphere(0.62,segs=10) | scale(1.0,0.9,0.75), at=(0.4,0.28,0.2)) | add(sphere(0.55,segs=10) | scale(1,1,0.7), at=(-0.45,-0.3,0.12)) | add(sphere(0.45,segs=8), at=(-0.2,0.42,0.05)) | remesh(voxel_size=0.07) | bisect(normal=(0,0,-1),offset=0.1) | move(0,0,0.1)
l0_rock = _rock | decimate(faces=300) | flat() | mat("rock",color=(1,1,1))
l1_rock = _rock | decimate(faces=60) | flat() | mat("rock",color=(1,1,1))
