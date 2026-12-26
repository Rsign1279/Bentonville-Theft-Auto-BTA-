# Replica realism pass 34 gallery

Main `76286da` and Pass 34 use the same twelve fixed cameras, times of day and Ultra settings as Passes 24-33, all in clear daylight (fresh page per camera, sun hour re-pinned, `rainSegments === 0` on all 38 captures: [weather table](../../docs/evidence/pass34/capture/weather-per-capture.tsv)). Chromium SwiftShader renders at 896 × 503 internally for the 1280 × 720 captures, with complete indexed artwork (`GALLERY_REQUIRE_BAKED=1`, `GALLERY_REQUIRE_ORTHO_DETAIL=1`).

Two independent reviewers (separate subagents, separately randomized A/B order, private hash-verified mappings) scored each pair on five equally weighted criteria. Cells show the mean of both reviewers, then reviewer 1 / reviewer 2. [Raw reviewer 1](../../docs/evidence/pass34/reviewer1-raw.tsv) · [reviewer 2](../../docs/evidence/pass34/reviewer2-raw.tsv) · [Score table](scores.tsv) · [Pass notes](../../docs/REPLICA-REALISM-PASS-34.md)

Overall, twelve cameras: **60.46 → 61.33**. Nine of twelve at or above Main.

| View | Main | Pass 34 | |
| --- | --- | --- | --- |
| Crystal Bridges aerial | 57 (59 / 55)<br>![Main Crystal Bridges aerial](before/aerial-crystal.jpg) | 55.5 (60 / 51)<br>![Pass 34 Crystal Bridges aerial](after/aerial-crystal.jpg) | **below (-1.5)** |
| 8th Street aerial | 56 (56 / 56)<br>![Main 8th Street aerial](before/aerial-eighth.jpg) | 56.5 (61 / 52)<br>![Pass 34 8th Street aerial](after/aerial-eighth.jpg) | above |
| Neighborhood aerial | 59 (63 / 55)<br>![Main Neighborhood aerial](before/aerial-neighborhood.jpg) | 58.5 (60 / 57)<br>![Pass 34 Neighborhood aerial](after/aerial-neighborhood.jpg) | **below (-0.5)** |
| Square aerial | 58 (61 / 55)<br>![Main Square aerial](before/aerial-square.jpg) | 62 (65 / 59)<br>![Pass 34 Square aerial](after/aerial-square.jpg) | above |
| XNA aerial | 55.5 (59 / 52)<br>![Main XNA aerial](before/aerial-xna.jpg) | 56.5 (61 / 52)<br>![Pass 34 XNA aerial](after/aerial-xna.jpg) | above |
| Crystal Bridges street | 60 (60 / 60)<br>![Main Crystal Bridges street](before/street-crystal.jpg) | 62 (61 / 63)<br>![Pass 34 Crystal Bridges street](after/street-crystal.jpg) | above |
| 8th Street | 63 (63 / 63)<br>![Main 8th Street](before/street-eighth.jpg) | 62 (64 / 60)<br>![Pass 34 8th Street](after/street-eighth.jpg) | **below (-1)** |
| Museum | 63.5 (65 / 62)<br>![Main Museum](before/street-museum.jpg) | 65.5 (66 / 65)<br>![Pass 34 Museum](after/street-museum.jpg) | above |
| Neighborhood street | 66 (67 / 65)<br>![Main Neighborhood street](before/street-neighborhood.jpg) | 66 (66 / 66)<br>![Pass 34 Neighborhood street](after/street-neighborhood.jpg) | tie |
| Residential driveway | 62.5 (63 / 62)<br>![Main Residential driveway](before/street-residential-driveway.jpg) | 65 (66 / 64)<br>![Pass 34 Residential driveway](after/street-residential-driveway.jpg) | above |
| Square street | 61.5 (62 / 61)<br>![Main Square street](before/street-square.jpg) | 62.5 (62 / 63)<br>![Pass 34 Square street](after/street-square.jpg) | above |
| Storefront row | 63.5 (63 / 64)<br>![Main Storefront row](before/street-storefront-row.jpg) | 64 (63 / 65)<br>![Pass 34 Storefront row](after/street-storefront-row.jpg) | above |

Fixed-resident repeats: [staged/README.md](staged/README.md).
