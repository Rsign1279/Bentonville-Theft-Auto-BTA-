# Replica realism pass 19 gallery

Main `76286da` and Pass 19 use the same twelve fixed cameras, times of day and Ultra settings. Chromium SwiftShader renders at 896 × 503 internally for the 1280 × 720 captures. Resident tile LODs and ground detail coverage match in each pair. The Main images are byte-for-byte copies of the verified captures from the preceding pass. All after images use `5cd0114`.

Independent reviewers scored randomized image pairs against a modern realistic open-world scene. The five equally weighted criteria are geometry, materials, landscape, lighting, and believable occupation of the scene. [Pass notes and verification](../../docs/REPLICA-REALISM-PASS-19.md) · [Score breakdown](scores.tsv) · [Reviewer notes](review-notes.tsv)

| Camera | Main | Pass 19 |
| --- | --- | --- |
| Square street | 50/100<br>![Main Square street](before/street-square.jpg) | 54/100<br>![Pass 19 Square street](after/street-square.jpg) |
| 8th Street | 51/100<br>![Main 8th Street](before/street-eighth.jpg) | 55/100<br>![Pass 19 8th Street](after/street-eighth.jpg) |
| Crystal Bridges street | 51/100<br>![Main Crystal Bridges street](before/street-crystal.jpg) | 56/100<br>![Pass 19 Crystal Bridges street](after/street-crystal.jpg) |
| Museum | 53/100<br>![Main Museum](before/street-museum.jpg) | 60/100<br>![Pass 19 Museum](after/street-museum.jpg) |
| Neighborhood street | 61/100<br>![Main Neighborhood street](before/street-neighborhood.jpg) | 60/100<br>![Pass 19 Neighborhood street](after/street-neighborhood.jpg) |
| Square aerial | 59/100<br>![Main Square aerial](before/aerial-square.jpg) | 65/100<br>![Pass 19 Square aerial](after/aerial-square.jpg) |
| 8th Street aerial | 53/100<br>![Main 8th Street aerial](before/aerial-eighth.jpg) | 59/100<br>![Pass 19 8th Street aerial](after/aerial-eighth.jpg) |
| Crystal Bridges aerial | 55/100<br>![Main Crystal Bridges aerial](before/aerial-crystal.jpg) | 60/100<br>![Pass 19 Crystal Bridges aerial](after/aerial-crystal.jpg) |
| Neighborhood aerial | 48/100<br>![Main Neighborhood aerial](before/aerial-neighborhood.jpg) | 51/100<br>![Pass 19 Neighborhood aerial](after/aerial-neighborhood.jpg) |
| XNA aerial | 55/100<br>![Main XNA aerial](before/aerial-xna.jpg) | 59/100<br>![Pass 19 XNA aerial](after/aerial-xna.jpg) |
| Storefront row | 52/100<br>![Main Storefront row](before/street-storefront-row.jpg) | 56/100<br>![Pass 19 Storefront row](after/street-storefront-row.jpg) |
| Residential driveway | 51/100<br>![Main Residential driveway](before/street-residential-driveway.jpg) | 58/100<br>![Pass 19 Residential driveway](after/street-residential-driveway.jpg) |
| **Overall** | **53.2** | **57.8** |

A second blinded reviewer scored both neighborhood street frames 70/100. They gave Pass 19 more credit for branching, gaps in the canopy and shadows, and Main more credit for activity because of its visible pedestrian. The table retains the standard reviewer's original scores.

## Neighborhood street repeat

Fresh sessions used the same camera, time, resolution, resident LODs and ground coverage. Both frames show nearby sidewalk activity. A third blinded reviewer scored the repeat 61 → 66, with equal activity and lighting scores. Porch and gable depth, masonry and the branching trees accounted for the increase. The standard set above stays intact. [Camera and score breakdown](iterations/neighborhood-repeat.json)

| Repeat Main | Repeat Pass 19 |
| --- | --- |
| ![Main neighborhood repeat](iterations/neighborhood-repeat-main.jpg) | ![Pass 19 neighborhood repeat](iterations/neighborhood-repeat-pass19.jpg) |

[Matched Auto Low and Ultra driving captures](driving/) · [8th Street storefronts before the glass and display refinement](iterations/earlier-eighth-storefronts.jpg)
