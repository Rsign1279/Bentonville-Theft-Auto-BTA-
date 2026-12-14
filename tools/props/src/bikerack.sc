# Inverted-U bike rack: one galvanised tube bent over an elliptical crown,
# with round base flanges. Its plane is the y-z plane (glTF z-y).
l0_hoop = tube([(0, 0.36, 0), (0, 0.36, 0.62), (0, 0.3326, 0.6889), (0, 0.2546, 0.7473), (0, 0.1378, 0.7863), (0, 0.0, 0.8), (0, -0.1378, 0.7863), (0, -0.2546, 0.7473), (0, -0.3326, 0.6889), (0, -0.36, 0.62), (0, -0.36, 0)], r=0.025, segs=8) | smooth(angle=60) | mat("s_galv",color=(0.604,0.631,0.639))
l0_feet = cyl(0.04,0.012,segs=8,z0=0) | move(0,0.36,0) | mirror(y) | mat("s_galv",color=(0.604,0.631,0.639))
l1_hoop = tube([(0,0.36,0),(0,0.36,0.62),(0,0.25,0.76),(0,-0.25,0.76),(0,-0.36,0.62),(0,-0.36,0)], r=0.025, segs=6) | mat("s_galv",color=(0.604,0.631,0.639))
