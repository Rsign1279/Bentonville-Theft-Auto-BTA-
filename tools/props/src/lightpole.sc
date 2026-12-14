# Park light pole, authored 7 m tall: flared cast base, tapered shaft with a
# finial, a swan-neck arm reaching toward -y (glTF +z) and a lantern whose
# glass is g_ (lit). At run time vertices above 3 m are lifted by (h - 7) so
# one model serves every pole height; nothing has a ring between 0.6 and 6.8 m.
l0_base = revolve([(0,0),(0.2,0),(0.2,0.06),(0.165,0.12),(0.15,0.46),(0.12,0.52),(0,0.52)],segs=12) | smooth(angle=40) | mat("steel",color=(0.184,0.2,0.212))
l0_shaft = cone(0.11,0.075,6.33,segs=12,z0=0.52) | smooth(angle=40) | mat("steel",color=(0.184,0.2,0.212))
l0_finial = revolve([(0,6.85),(0.09,6.85),(0.09,6.88),(0.05,6.95),(0,6.97)],segs=8) | smooth(angle=40) | mat("steel",color=(0.184,0.2,0.212))
l0_arm = tube([(0,0,6.78),(0,-0.18,6.9),(0,-0.46,6.95),(0,-0.72,6.9)], r=0.032, segs=8) | smooth(angle=60) | mat("steel",color=(0.184,0.2,0.212))
l0_hat = revolve([(0,7.0),(0.045,7.0),(0.19,6.86),(0.19,6.83),(0,6.83)],segs=8) | move(0,-0.72,0) | mat("steel",color=(0.184,0.2,0.212))
l0_glass = cone(0.15,0.17,0.17,segs=8,z0=6.66) | move(0,-0.72,0) | mat("g_glass",color=(0.604,0.58,0.533))
l0_ring = cyl(0.16,0.035,segs=8,z0=6.625) | move(0,-0.72,0) | mat("steel",color=(0.184,0.2,0.212))
l1_base = cyl(0.2,0.5,segs=6,z0=0) | mat("steel",color=(0.184,0.2,0.212))
l1_shaft = cone(0.11,0.075,6.4,segs=6,z0=0.5) | mat("steel",color=(0.184,0.2,0.212))
l1_arm = box(0.08,0.8,0.08) | move(0,-0.36,6.88) | mat("steel",color=(0.184,0.2,0.212))
l1_lantern = box(0.32,0.32,0.26) | move(0,-0.72,6.75) | mat("g_glass",color=(0.604,0.58,0.533))
