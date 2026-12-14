# Bus shelter, 3.4 m wide: four bevelled steel posts, a bevelled roof slab
# with a fascia, a tinted glass back (s_ = sheen bucket), one glass end with
# a lit advertising case (g_), and a perch bench. Open side faces -y.
l0_posts = box(0.08,0.08,2.36) | bevel(vertical,0.012) | move(1.62,0.62,1.18) | mirror(x) | mirror(y) | mat("frame",color=(0.22,0.24,0.25))
l0_roof = box(3.6,1.6,0.09) | bevel(all,0.02) | rot(-2.5,0,0) | move(0,-0.02,2.42) | mat("roof",color=(0.3,0.32,0.33))
l0_fascia = box(3.66,0.05,0.16) | bevel(all,0.01) | move(0,-0.83,2.39) | mat("frame",color=(0.22,0.24,0.25))
l0_back = box(3.16,0.025,1.86) | move(0,0.62,1.17) | mat("s_glass",color=(0.55,0.64,0.66))
l0_rails = box(3.24,0.05,0.06) | move(0,0.62,0.22) | add(box(3.24,0.05,0.06),at=(0,0.62,2.12)) | mat("frame",color=(0.22,0.24,0.25))
l0_end = box(0.025,1.16,1.86) | move(1.62,0,1.17) | mat("s_glass",color=(0.55,0.64,0.66))
l0_adcase = box(0.14,1.04,1.7) | bevel(all,0.015) | move(-1.62,0,1.2) | mat("frame",color=(0.22,0.24,0.25))
l0_ad = box(0.16,0.92,1.56) | move(-1.62,0,1.2) | mat("g_ad",color=(0.86,0.85,0.8))
l0_seat = box(1.8,0.26,0.04) | bevel(all,0.01) | move(0,0.44,0.66) | mat("seat",color=(0.604,0.631,0.639))
l0_brackets = box(0.05,0.22,0.05) | move(0.7,0.5,0.62) | mirror(x) | mat("frame",color=(0.22,0.24,0.25))
l1_posts = box(0.08,0.08,2.36) | move(1.62,0.62,1.18) | mirror(x) | mirror(y) | mat("frame",color=(0.22,0.24,0.25))
l1_roof = box(3.6,1.6,0.12) | move(0,-0.02,2.42) | mat("roof",color=(0.3,0.32,0.33))
l1_back = box(3.16,0.04,1.86) | move(0,0.62,1.17) | mat("s_glass",color=(0.55,0.64,0.66))
l1_end = box(0.04,1.16,1.86) | move(1.62,0,1.17) | mat("s_glass",color=(0.55,0.64,0.66))
l1_ad = box(0.16,1.04,1.7) | move(-1.62,0,1.2) | mat("g_ad",color=(0.86,0.85,0.8))
