# Litter bin: a powder-coated drum with rolled rims and twelve vertical ribs,
# a dark throat band under a domed lid.
l0_drum = revolve([(0,0),(0.24,0),(0.26,0.03),(0.26,0.7),(0.275,0.72),(0.275,0.76),(0.25,0.78),(0,0.78)],segs=14) | smooth(angle=40) | mat("bin_green",color=(0.165,0.278,0.231))
l0_ribs = box(0.022,0.03,0.6) | move(0,0,0.38) | radial(12,r=0.262) | mat("bin_green_dark",color=(0.129,0.22,0.184))
l0_throat = cyl(0.235,0.1,segs=14,z0=0.78) | mat("throat",color=(0.06,0.06,0.06))
l0_lid = revolve([(0,0.88),(0.28,0.88),(0.28,0.91),(0.2,0.98),(0.07,1.01),(0,1.01)],segs=14) | smooth(angle=40) | mat("bin_green",color=(0.165,0.278,0.231))
l1_drum = cyl(0.26,0.88,segs=8,z0=0) | mat("bin_green",color=(0.165,0.278,0.231))
l1_lid = cone(0.28,0.08,0.13,segs=8,z0=0.88) | mat("bin_green",color=(0.165,0.278,0.231))
