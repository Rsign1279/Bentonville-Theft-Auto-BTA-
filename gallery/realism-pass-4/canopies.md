# Pass 2 canopy comparison

These four matched viewpoints compare the fuller pass 2 crowns, the pass 3 baseline, and the pass 4 restoration.

The scene measurement uses crop coordinates at the native 1280 × 720 screenshot size. A pixel in a crown crop counts as green where `G > 1.07 × R + 1` and `G > 1.16 × B + 1.5`. This includes shaded leaves and keeps most sky and architecture out of the count. Chroma is a coverage proxy. The geometry unit test independently rasterizes leaf coverage across four angles for all five species. Pass 4 exceeded the pass 2 floor in all 20 projections.

| View | Fixed crop `(left, top, right, bottom)` | Pass 2 pixels | Main pixels | Pass 4 pixels | Pass 4 / Pass 2 |
| --- | --- | ---: | ---: | ---: | ---: |
| Square street | `(708, 174, 1169, 380)` | 37,146 | 18,460 | 41,014 | 110.4% |
| 8th Street | `(255, 176, 522, 390)` | 28,689 | 18,193 | 32,253 | 112.4% |
| Crystal Bridges street | `(482, 246, 616, 452)` | 10,443 | 4,004 | 12,021 | 115.1% |
| Neighborhood street | `(220, 0, 565, 315)` | 69,489 | 29,880 | 76,327 | 109.8% |

| View | Pass 2 | Main | Pass 4 |
| --- | --- | --- | --- |
| Square street | ![Square street pass 2](../realism-pass-2/after/street-square.jpg) | ![Square street main](before/street-square.jpg) | ![Square street pass 4](after/street-square.jpg) |
| 8th Street | ![8th Street pass 2](../realism-pass-2/after/street-eighth.jpg) | ![8th Street main](before/street-eighth.jpg) | ![8th Street pass 4](after/street-eighth.jpg) |
| Crystal Bridges street | ![Crystal Bridges street pass 2](../realism-pass-2/after/street-crystal.jpg) | ![Crystal Bridges street main](before/street-crystal.jpg) | ![Crystal Bridges street pass 4](after/street-crystal.jpg) |
| Neighborhood street | ![Neighborhood street pass 2](../realism-pass-2/after/street-neighborhood.jpg) | ![Neighborhood street main](before/street-neighborhood.jpg) | ![Neighborhood street pass 4](after/street-neighborhood.jpg) |

[Capture settings and foliage verification](../../docs/REPLICA-REALISM-PASS-4.md)
