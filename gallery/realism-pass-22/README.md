# Replica realism pass 22 gallery

Main `76286da` and Pass 22 use the same twelve fixed cameras, times of day and Ultra settings. Chromium SwiftShader renders at 896 × 503 internally for the 1280 × 720 captures. Resident tile LODs and ground detail coverage match in each pair. Eleven Main images exactly match the archived captures with complete indexed artwork. The driveway was recaptured for full artwork readiness. All after images use `212a4a0`.

Independent reviewers scored randomized image pairs against a modern realistic open-world scene. The five equally weighted criteria are geometry, materials, landscape, lighting, and believable occupation of the scene. [Pass notes and verification](../../docs/REPLICA-REALISM-PASS-22.md) · [Score breakdown](scores.tsv) · [Reviewer notes](review-notes.tsv)

| Camera | Main | Pass 22 |
| --- | --- | --- |
| Square street | 47/100<br>![Main Square street](before/street-square.jpg) | 49/100<br>![Pass 22 Square street](after/street-square.jpg) |
| 8th Street | 54/100<br>![Main 8th Street](before/street-eighth.jpg) | 50/100<br>![Pass 22 8th Street](after/street-eighth.jpg) |
| Crystal Bridges street | 49/100<br>![Main Crystal Bridges street](before/street-crystal.jpg) | 53/100<br>![Pass 22 Crystal Bridges street](after/street-crystal.jpg) |
| Museum | 51/100<br>![Main Museum](before/street-museum.jpg) | 53/100<br>![Pass 22 Museum](after/street-museum.jpg) |
| Neighborhood street | 53/100<br>![Main Neighborhood street](before/street-neighborhood.jpg) | 59/100<br>![Pass 22 Neighborhood street](after/street-neighborhood.jpg) |
| Square aerial | 53/100<br>![Main Square aerial](before/aerial-square.jpg) | 58/100<br>![Pass 22 Square aerial](after/aerial-square.jpg) |
| 8th Street aerial | 44/100<br>![Main 8th Street aerial](before/aerial-eighth.jpg) | 49/100<br>![Pass 22 8th Street aerial](after/aerial-eighth.jpg) |
| Crystal Bridges aerial | 51/100<br>![Main Crystal Bridges aerial](before/aerial-crystal.jpg) | 54/100<br>![Pass 22 Crystal Bridges aerial](after/aerial-crystal.jpg) |
| Neighborhood aerial | 46/100<br>![Main Neighborhood aerial](before/aerial-neighborhood.jpg) | 49/100<br>![Pass 22 Neighborhood aerial](after/aerial-neighborhood.jpg) |
| XNA aerial | 49/100<br>![Main XNA aerial](before/aerial-xna.jpg) | 56/100<br>![Pass 22 XNA aerial](after/aerial-xna.jpg) |
| Storefront row | 54/100<br>![Main Storefront row](before/street-storefront-row.jpg) | 60/100<br>![Pass 22 Storefront row](after/street-storefront-row.jpg) |
| Residential driveway | 55/100<br>![Main Residential driveway](before/street-residential-driveway.jpg) | 63/100<br>![Pass 22 Residential driveway](after/street-residential-driveway.jpg) |
| **Overall** | **50.5** | **54.4** |

The after capture runner prefetched indexed artwork and verified the published byte counts and SHA-256 values before opening each camera. The renderer used its normal Ultra materials, native camera, streamed assets and graphics settings. The first attempt at 8th Street was discarded because the camera-reset hook had placed the avatar in front of the lens. The standard retake restores the avatar behind the same camera. The primary frames preserve their native pedestrian behavior. [Matched Auto Low driving frames](driving/README.md)

[Matched pedestrian repeats](staged/README.md)
