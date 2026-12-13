# Limestone planter: a body with rounded vertical corners and a sunk band,
# a bevelled coping rim, soil and two low-poly shrub masses.
l0_body = box(1.3,1.3,0.72) | bevel(vertical,0.06) | move(0,0,0.36) | mat("limestone",color=(0.812,0.773,0.682))
l0_band = box(1.33,1.33,0.04) | bevel(vertical,0.06) | move(0,0,0.12) | mat("limestone_dark",color=(0.72,0.68,0.6))
l0_rim = box(1.42,1.42,0.07) | bevel(all,0.018) | move(0,0,0.755) | mat("coping",color=(0.847,0.812,0.729))
l0_soil = box(1.2,1.2,0.03) | move(0,0,0.79) | mat("soil",color=(0.29,0.231,0.173))
l0_shrub = sphere(0.5,segs=10) | scale(1.0,0.95,0.72) | deform("lattice", corners=[(-0.55,-0.5,-0.4),(0.5,-0.55,-0.38),(-0.5,0.52,-0.36),(0.56,0.48,-0.4),(-0.45,-0.42,0.38),(0.5,-0.4,0.34),(-0.4,0.5,0.4),(0.42,0.44,0.36)]) | decimate(faces=170) | move(-0.08,0.05,1.02) | smooth(angle=50) | mat("shrub",color=(0.31,0.42,0.227))
l0_shrub2 = sphere(0.3,segs=8) | scale(1.0,1.0,1.0) | decimate(faces=70) | move(0.24,-0.2,1.1) | smooth(angle=50) | mat("shrub_light",color=(0.365,0.478,0.259))
l1_body = box(1.3,1.3,0.72) | move(0,0,0.36) | mat("limestone",color=(0.812,0.773,0.682))
l1_rim = box(1.42,1.42,0.07) | move(0,0,0.755) | mat("coping",color=(0.847,0.812,0.729))
l1_shrub = sphere(0.5,segs=6) | scale(1.0,1.0,0.8) | decimate(faces=40) | move(0,0,1.02) | mat("shrub",color=(0.31,0.42,0.227))
