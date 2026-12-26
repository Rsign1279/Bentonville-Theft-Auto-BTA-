# Replica realism pass 21 gallery

Main `76286da` and Pass 21 use the same twelve fixed cameras, times of day and Ultra settings. Chromium SwiftShader renders at 896 × 503 internally for the 1280 × 720 captures. Resident tile LODs and ground detail coverage match in each pair. The Main images are byte-for-byte copies of the verified captures from the preceding pass. All after images use `2063ee3`.

Independent reviewers scored randomized image pairs against a modern realistic open-world scene. The five equally weighted criteria are geometry, materials, landscape, lighting, and believable occupation of the scene. [Pass notes and verification](../../docs/REPLICA-REALISM-PASS-21.md) · [Score breakdown](scores.tsv) · [Reviewer notes](review-notes.tsv)

| Camera | Main | Pass 21 |
| --- | --- | --- |
| Square street | 56/100<br>![Main Square street](before/street-square.jpg) | 60/100<br>![Pass 21 Square street](after/street-square.jpg) |
| 8th Street | 57/100<br>![Main 8th Street](before/street-eighth.jpg) | 57/100<br>![Pass 21 8th Street](after/street-eighth.jpg) |
| Crystal Bridges street | 49/100<br>![Main Crystal Bridges street](before/street-crystal.jpg) | 54/100<br>![Pass 21 Crystal Bridges street](after/street-crystal.jpg) |
| Museum | 50/100<br>![Main Museum](before/street-museum.jpg) | 53/100<br>![Pass 21 Museum](after/street-museum.jpg) |
| Neighborhood street | 50/100<br>![Main Neighborhood street](before/street-neighborhood.jpg) | 53/100<br>![Pass 21 Neighborhood street](after/street-neighborhood.jpg) |
| Square aerial | 45/100<br>![Main Square aerial](before/aerial-square.jpg) | 50/100<br>![Pass 21 Square aerial](after/aerial-square.jpg) |
| 8th Street aerial | 42/100<br>![Main 8th Street aerial](before/aerial-eighth.jpg) | 47/100<br>![Pass 21 8th Street aerial](after/aerial-eighth.jpg) |
| Crystal Bridges aerial | 48/100<br>![Main Crystal Bridges aerial](before/aerial-crystal.jpg) | 51/100<br>![Pass 21 Crystal Bridges aerial](after/aerial-crystal.jpg) |
| Neighborhood aerial | 43/100<br>![Main Neighborhood aerial](before/aerial-neighborhood.jpg) | 44/100<br>![Pass 21 Neighborhood aerial](after/aerial-neighborhood.jpg) |
| XNA aerial | 53/100<br>![Main XNA aerial](before/aerial-xna.jpg) | 56/100<br>![Pass 21 XNA aerial](after/aerial-xna.jpg) |
| Storefront row | 55/100<br>![Main Storefront row](before/street-storefront-row.jpg) | 60/100<br>![Pass 21 Storefront row](after/street-storefront-row.jpg) |
| Residential driveway | 60/100<br>![Main Residential driveway](before/street-residential-driveway.jpg) | 58/100<br>![Pass 21 Residential driveway](after/street-residential-driveway.jpg) |
| **Overall** | **50.7** | **53.6** |

## Matched repeats

Museum and driveway were captured again in fresh sessions at the same poses, time of day, Ultra settings and resident LODs. The standard camera standings above keep the original blind scores. The Museum repeat still places two people close to the camera in Pass 21, while Main's foreground sidewalk is empty. In the driveway repeat the pedestrian appears at different parts of the approach, and the two reviewers ranked the primary and repeat pairs differently.

| Repeat | Main | Pass 21 |
| --- | --- | --- |
| Museum | 51/100<br>![Main Museum repeat](museum-repeat/before.jpg) | 53/100<br>![Pass 21 Museum repeat](museum-repeat/after.jpg) |
| Residential driveway | 56/100<br>![Main driveway repeat](driveway-repeat/before.jpg) | 58/100<br>![Pass 21 driveway repeat](driveway-repeat/after.jpg) |

[Repeat Museum scores](museum-repeat/scores.tsv) · [Repeat driveway scores](driveway-repeat/scores.tsv) · [Matched chase captures](driving/)

## Changes since Pass 20

The nearer apron roofs at XNA distinguish the arched and daylight-monitor hangars. The southern 8th Street gravel yard shows broken aggregate and soil patches around one set of wheel ruts. The A Street Promenade roofs sit to the front right in the Square aerial view.

| Pass 20 | Pass 21 |
| --- | --- |
| ![Pass 20 XNA aerial](../realism-pass-20/after/aerial-xna.jpg) | ![Pass 21 XNA aerial](after/aerial-xna.jpg) |
| ![Pass 20 8th Street aerial](../realism-pass-20/after/aerial-eighth.jpg) | ![Pass 21 8th Street aerial](after/aerial-eighth.jpg) |
| ![Pass 20 A Street Promenade](promenade-close/before.jpg) | ![Pass 21 A Street Promenade](promenade-close/after.jpg) |

The closer A Street pair uses an extra fixed camera. In Pass 21 the broad roof has a darker membrane and more varied court surfaces, and the neighboring roofs use different finishes and glazing tones. Both frames load the same 20 tiles and submit 370 draws. [Pass 20 camera](promenade-close/before-camera.json) · [Pass 21 camera](promenade-close/after-camera.json)
