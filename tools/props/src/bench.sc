# Park bench: three timber seat slats and two back slats on bent steel tube
# end frames with armrests. Sculta is Z-up; the bench front faces -y, which
# the build turns into +z (the kit's "front"). Parts named l0_* are LOD0,
# l1_* LOD1. Material prefixes: s_ = sheen bucket, g_ = lit glow; else matte.
L = 1.85
l0_seat = box(L,0.13,0.045) | bevel(all,0.008) | array(3,(0,0.17,0)) | move(0,-0.18,0.46) | mat("timber",color=(0.478,0.353,0.243))
l0_back = box(L,0.04,0.12) | bevel(all,0.008) | rot(-12,0,0) | array(2,(0,0.036,0.17)) | move(0,0.27,0.67) | mat("timber",color=(0.478,0.353,0.243))
l0_front = tube([(0.82,-0.24,0),(0.82,-0.22,0.43),(0.82,-0.21,0.62),(0.82,0.05,0.64),(0.82,0.25,0.62)], r=0.024, segs=8) | smooth(angle=60) | mirror(x) | mat("steel",color=(0.184,0.2,0.212))
l0_rear = tube([(0.82,0.17,0),(0.82,0.22,0.43),(0.82,0.34,0.93)], r=0.024, segs=8) | smooth(angle=60) | mirror(x) | mat("steel",color=(0.184,0.2,0.212))
l0_rail = tube([(0.82,-0.22,0.43),(0.82,0.22,0.43)], r=0.02, segs=6) | smooth(angle=60) | mirror(x) | mat("steel",color=(0.184,0.2,0.212))
l1_seat = box(L,0.47,0.05) | move(0,-0.01,0.46) | mat("timber",color=(0.478,0.353,0.243))
l1_back = box(L,0.05,0.3) | rot(-12,0,0) | move(0,0.29,0.75) | mat("timber",color=(0.478,0.353,0.243))
l1_ends = box(0.05,0.46,0.62) | move(0.82,0,0.31) | mirror(x) | mat("steel",color=(0.184,0.2,0.212))
