# Fire hydrant: a turned barrel on a flanged foot, a bonnet with a pentagon
# operating nut, two hose nozzles and a front pumper nozzle with caps.
l0_body = revolve([(0,0),(0.15,0),(0.15,0.04),(0.115,0.065),(0.105,0.1),(0.105,0.52),(0.125,0.54),(0.125,0.575),(0,0.575)],segs=12) | smooth(angle=40) | mat("hydrant_red",color=(0.66,0.13,0.1))
l0_bonnet = revolve([(0,0.575),(0.115,0.575),(0.1,0.63),(0.055,0.68),(0,0.69)],segs=12) | smooth(angle=40) | mat("bonnet",color=(0.8,0.78,0.72))
l0_nut = cyl(0.032,0.05,segs=5,z0=0.68) | mat("bonnet",color=(0.8,0.78,0.72))
l0_side = cyl(0.04,0.09,segs=8,axis=x) | move(0.14,0,0.4) | mirror(x) | smooth(angle=40) | mat("hydrant_red",color=(0.66,0.13,0.1))
l0_sidecap = cyl(0.046,0.025,segs=5,axis=x) | move(0.19,0,0.4) | mirror(x) | mat("bonnet",color=(0.8,0.78,0.72))
l0_pumper = cyl(0.058,0.1,segs=10,axis=y) | move(0,-0.14,0.37) | smooth(angle=40) | mat("hydrant_red",color=(0.66,0.13,0.1))
l0_pumpcap = cyl(0.064,0.03,segs=5,axis=y) | move(0,-0.2,0.37) | mat("bonnet",color=(0.8,0.78,0.72))
l1_body = cyl(0.11,0.58,segs=6,z0=0) | mat("hydrant_red",color=(0.66,0.13,0.1))
l1_bonnet = cone(0.115,0.04,0.11,segs=6,z0=0.575) | mat("bonnet",color=(0.8,0.78,0.72))
l1_arms = box(0.4,0.08,0.08) | move(0,0,0.4) | mat("hydrant_red",color=(0.66,0.13,0.1))
l1_pumper = box(0.12,0.12,0.12) | move(0,-0.14,0.37) | mat("hydrant_red",color=(0.66,0.13,0.1))
