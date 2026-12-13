# Single-post wayfinding frame: a round steel post with a ball finial, a
# bracket arm toward -y and a hanging blade frame (the blade face is drawn by
# code in the place's sign bucket).
l0_post = cyl(0.045,2.7,segs=10,z0=0) | smooth(angle=40) | mat("steel",color=(0.184,0.2,0.212))
l0_foot = revolve([(0,0),(0.09,0),(0.09,0.03),(0.05,0.08),(0,0.08)],segs=10) | smooth(angle=40) | mat("steel",color=(0.184,0.2,0.212))
l0_ball = sphere(0.06,segs=8) | decimate(faces=48) | move(0,0,2.74) | smooth(angle=50) | mat("steel",color=(0.184,0.2,0.212))
l0_arm = tube([(0,0,2.5),(0,-0.66,2.5)], r=0.018, segs=6) | add(tube([(0,-0.04,2.32),(0,-0.3,2.5)], r=0.014, segs=6)) | mat("steel",color=(0.184,0.2,0.212))
l0_hangers = tube([(0,-0.14,2.5),(0,-0.14,2.42)], r=0.008, segs=6) | add(tube([(0,-0.6,2.5),(0,-0.6,2.42)], r=0.008, segs=6)) | mat("steel",color=(0.184,0.2,0.212))
l0_frame = extrude2d([(-0.27,-0.2),(0.27,-0.2),(0.27,0.2),(-0.27,0.2)],-0.02,0.02,holes=[[(-0.24,-0.17),(-0.24,0.17),(0.24,0.17),(0.24,-0.17)]]) | rot(90,0,90) | move(0,-0.37,2.21) | mat("steel",color=(0.184,0.2,0.212))
l0_blade = box(0.012,0.5,0.36) | move(0,-0.37,2.21) | mat("blade",color=(0.16,0.3,0.24))
l1_post = cyl(0.045,2.7,segs=5,z0=0) | mat("steel",color=(0.184,0.2,0.212))
l1_arm = box(0.03,0.66,0.03) | move(0,-0.33,2.5) | mat("steel",color=(0.184,0.2,0.212))
l1_blade = box(0.04,0.54,0.4) | move(0,-0.37,2.21) | mat("blade",color=(0.16,0.3,0.24))
