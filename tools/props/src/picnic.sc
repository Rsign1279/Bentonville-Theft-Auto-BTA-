# Picnic table: five bevelled top planks, two seat planks a side, splayed
# A-frame legs and a seat brace at each end. Front/back symmetric.
W = 1.9
l0_top = box(W,0.145,0.05) | bevel(all,0.008) | array(5,(0,0.152,0)) | move(0,-0.304,0.745) | mat("timber",color=(0.478,0.353,0.243))
l0_seats = box(W,0.14,0.045) | bevel(all,0.008) | array(2,(0,0.15,0)) | move(0,0.585,0.44) | mirror(y) | mat("timber",color=(0.478,0.353,0.243))
l0_legs = box(0.07,0.09,1.0) | bevel(vertical,0.012) | rot(46.2,0,0) | move(0.7,0.36,0.36) | mirror(y) | mirror(x) | mat("dark_timber",color=(0.353,0.259,0.192))
l0_brace = box(0.06,1.76,0.09) | move(0.7,0,0.372) | mirror(x) | mat("dark_timber",color=(0.353,0.259,0.192))
l1_top = box(W,0.78,0.06) | move(0,0,0.74) | mat("timber",color=(0.478,0.353,0.243))
l1_seats = box(W,0.3,0.05) | move(0,0.66,0.44) | mirror(y) | mat("timber",color=(0.478,0.353,0.243))
l1_legs = box(0.07,1.5,0.06) | move(0.7,0,0.38) | mirror(x) | mat("dark_timber",color=(0.353,0.259,0.192))
l1_posts = box(0.07,0.08,0.72) | move(0.7,0,0.36) | mirror(x) | mat("dark_timber",color=(0.353,0.259,0.192))
