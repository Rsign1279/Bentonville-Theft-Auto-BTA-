# Mapped replica furniture

The checked-in OpenStreetMap snapshot covers downtown Bentonville. The public map data describes four benches, two waste baskets and three street lamps as surveyed points. All nine positions already have matching near-model and fixed collision geometry in the pinned replica. This pass retains the geometry and applies a subtle color treatment to the native wood and metal on capable renderers. The software path uses the archived finishes. Neither path creates an extra draw batch or overlapping colliders.

| OpenStreetMap coverage | Surveyed nodes | Archived model and collision agreement |
| --- | ---: | --- |
| Benches | 4 | Steel feet about 0.592 m and outer timber about 0.900 m from the surveyed center. Fixed vertices match the steel feet. |
| Waste baskets | 2 | Model and fixed base vertices are within 0.6 mm of the projected position. |
| Street lamps | 3 | Model and fixed base vertices are within 0.6 mm of the projected position. The existing replica lighting reads the native lamp glass. |
| Hydrants and power poles | 0 | The snapshot supplies no surveyed nodes for these fixtures. |
| Stop controls | 4 | The source tags lane control nodes. The source provides no surveyed position for a roadside signpost. |

The OpenStreetMap snapshot's SHA-256 is `6523c029a59f5f50716ffd0af1c86a613e2c945ec4af2c056b126730d9de672c`. The rebuild uses EPSG 26915 with [391000, 4025000] as the grid origin and east and south as the game axes. The independently projected coordinates are kept with the code that identifies the existing geometry. The source is © OpenStreetMap contributors under the Open Database License 1.0. [OpenStreetMap attribution](https://www.openstreetmap.org/copyright)

Run `node --test tools/replica-mapped-props.test.mjs` to verify the source digest, tags, finish behavior and the match against the staged `public/replica/v1` archive. Without the staged archive the mesh comparison is skipped. To regenerate the open vectors with GDAL installed, run the following and inspect `mappedProps.json` and `sources.json` in the output directory.

```sh
python3 tools/rebuild-replica-open-layers.py --output /tmp/bta-open-map-furniture
```
