# Lit bollard: turned steel post with a plinth, a glowing lens band and a
# domed cap. g_ = lit bucket (night colour supplied at run time).
l0_post = revolve([(0,0),(0.135,0),(0.135,0.04),(0.115,0.07),(0.115,0.73),(0.1,0.745),(0,0.745)],segs=16) | smooth(angle=40) | mat("steel",color=(0.204,0.224,0.227))
l0_lens = cyl(0.096,0.15,segs=16,z0=0.745) | smooth(angle=40) | mat("g_lens",color=(0.749,0.722,0.651))
l0_cap = revolve([(0,0.895),(0.14,0.895),(0.14,0.925),(0.11,0.965),(0.04,0.985),(0,0.985)],segs=16) | smooth(angle=40) | mat("steel",color=(0.204,0.224,0.227))
l1_post = cyl(0.12,0.745,segs=6,z0=0) | mat("steel",color=(0.204,0.224,0.227))
l1_lens = cyl(0.1,0.15,segs=6,z0=0.745) | mat("g_lens",color=(0.749,0.722,0.651))
l1_cap = cone(0.14,0.04,0.09,segs=6,z0=0.895) | mat("steel",color=(0.204,0.224,0.227))
