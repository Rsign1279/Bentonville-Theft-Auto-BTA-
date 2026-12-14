# Two-post trail sign frame: bevelled timber posts with pyramid caps, a framed
# backing board (the place's atlas panel is drawn on its front, -y, by code)
# and a small gable roof.
l0_posts = box(0.1,0.1,2.0) | bevel(vertical,0.015) | move(0.72,0,1.0) | mirror(x) | mat("post",color=(0.353,0.259,0.192))
l0_caps = cone(0.075,0.0,0.07,segs=4,z0=2.0) | rot(0,0,45) | move(0.72,0,0) | mirror(x) | mat("post",color=(0.353,0.259,0.192))
l0_board = box(1.3,0.04,0.86) | move(0,0,1.43) | mat("board",color=(0.24,0.2,0.16))
l0_frame = box(1.42,0.07,0.07) | bevel(all,0.01) | move(0,0,1.0) | add(box(1.42,0.07,0.07) | bevel(all,0.01),at=(0,0,1.86)) | mat("timber",color=(0.478,0.353,0.243))
l0_roof = box(1.7,0.3,0.03) | bevel(all,0.006) | rot(32,0,0) | move(0,-0.12,2.0) | mirror(y) | mat("roof",color=(0.29,0.31,0.3))
l0_ridge = box(1.72,0.05,0.05) | move(0,0,2.09) | mat("roof",color=(0.29,0.31,0.3))
l1_posts = box(0.1,0.1,2.0) | move(0.72,0,1.0) | mirror(x) | mat("post",color=(0.353,0.259,0.192))
l1_board = box(1.42,0.06,0.94) | move(0,0,1.43) | mat("board",color=(0.24,0.2,0.16))
l1_roof = box(1.7,0.5,0.1) | move(0,0,2.04) | mat("roof",color=(0.29,0.31,0.3))
