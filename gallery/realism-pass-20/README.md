# Replica realism pass 20 gallery

Main `76286da` and Pass 20 use the same twelve fixed cameras, times of day and Ultra settings. Chromium SwiftShader renders at 896 × 503 internally for the 1280 × 720 captures. Resident tile LODs and ground detail coverage match in each pair. The Main images are byte-for-byte copies of the verified captures from the preceding pass. All after images use `d826524`.

Independent reviewers scored randomized image pairs against a modern realistic open-world scene. The five equally weighted criteria are geometry, materials, landscape, lighting, and believable occupation of the scene. [Pass notes and verification](../../docs/REPLICA-REALISM-PASS-20.md) · [Score breakdown](scores.tsv) · [Reviewer notes](review-notes.tsv)

| Camera | Main | Pass 20 |
| --- | --- | --- |
| Square street | 54/100<br>![Main Square street](before/street-square.jpg) | 57/100<br>![Pass 20 Square street](after/street-square.jpg) |
| 8th Street | 52/100<br>![Main 8th Street](before/street-eighth.jpg) | 54/100<br>![Pass 20 8th Street](after/street-eighth.jpg) |
| Crystal Bridges street | 53/100<br>![Main Crystal Bridges street](before/street-crystal.jpg) | 60/100<br>![Pass 20 Crystal Bridges street](after/street-crystal.jpg) |
| Museum | 54/100<br>![Main Museum](before/street-museum.jpg) | 59/100<br>![Pass 20 Museum](after/street-museum.jpg) |
| Neighborhood street | 51/100<br>![Main Neighborhood street](before/street-neighborhood.jpg) | 58/100<br>![Pass 20 Neighborhood street](after/street-neighborhood.jpg) |
| Square aerial | 52/100<br>![Main Square aerial](before/aerial-square.jpg) | 58/100<br>![Pass 20 Square aerial](after/aerial-square.jpg) |
| 8th Street aerial | 54/100<br>![Main 8th Street aerial](before/aerial-eighth.jpg) | 65/100<br>![Pass 20 8th Street aerial](after/aerial-eighth.jpg) |
| Crystal Bridges aerial | 61/100<br>![Main Crystal Bridges aerial](before/aerial-crystal.jpg) | 65/100<br>![Pass 20 Crystal Bridges aerial](after/aerial-crystal.jpg) |
| Neighborhood aerial | 57/100<br>![Main Neighborhood aerial](before/aerial-neighborhood.jpg) | 65/100<br>![Pass 20 Neighborhood aerial](after/aerial-neighborhood.jpg) |
| XNA aerial | 57/100<br>![Main XNA aerial](before/aerial-xna.jpg) | 57/100<br>![Pass 20 XNA aerial](after/aerial-xna.jpg) |
| Storefront row | 57/100<br>![Main Storefront row](before/street-storefront-row.jpg) | 62/100<br>![Pass 20 Storefront row](after/street-storefront-row.jpg) |
| Residential driveway | 60/100<br>![Main Residential driveway](before/street-residential-driveway.jpg) | 63/100<br>![Pass 20 Residential driveway](after/street-residential-driveway.jpg) |
| **Overall** | **55.2** | **60.2** |

Eleven views improved and XNA aerial tied. [Matched Auto Low chase views](driving/)

## Museum repeat

The standard Main frame placed pedestrians farther down the block or behind the tree. A fresh pair used the same camera, time of day, internal resolution, and tile levels. The independent repeat scored Main 59 and Pass 20 61. Pass 20’s warm café interior and visible foreground conversation scored higher. The reviewer found Main’s left block had sharper masonry and framing. The standard table keeps its original pair and scores. [Repeat camera receipt](iterations/museum-camera.json)

| Repeat Main | Repeat Pass 20 |
| --- | --- |
| ![Main Museum repeat](iterations/museum-before.jpg) | ![Pass 20 Museum repeat](iterations/museum-after.jpg) |
