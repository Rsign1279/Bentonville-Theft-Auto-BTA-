# Replica realism pass 15

Pass 15 starts from Pass 14 `b4b1bb0` and compares against Main `76286da`. The comparison keeps the live replica archive `bta6-1c53c2cf925054341eb0`, fixed camera poses, times, and graphics settings. The source archive still owns the surveyed entrances, traffic routes, terrain and building collision. [Matched gallery](../gallery/realism-pass-15/)

## What changed at street level

| View | Main versus Pass 14 | Pass 15 treatment |
| --- | --- | --- |
| Square street | Pass 14 lost the transverse joints in the pale shop-side walk and muted the blue-gray panes across the street. | Metre-scale saw cuts return to the surveyed concrete strip. Cooler sky reflections and distinct gaskets return to the distant shop windows. |
| 8th Street | The plaza had less grain and relief. The cool commercial glazing looked more uniform. | Jointed sandstone has varied, warmer sunlit faces and clearer aggregate. Inset headers, transoms and shops mark individual addresses across the street. |
| Crystal Bridges street | Large repeated panel cuts flattened the path. The recessed glass tended toward a uniform warm tint. | Narrower relief and varied limestone bring back surface variation. Garden glass now gives a cooler reflection against the warm recess. |
| Museum | Light foreground seams and asphalt relief faded, and glazing looked more neutral. | The foreground has restored joints and wear. A nearby surveyed building gets a fitted, recessed elevation and the glass has separate reflection and interior detail. |
| Neighborhood street | Walk seams and a utility lid disappeared. Nearby canopies looked lumpier. | Visible cut joints, utility details and more modeled crown structure return close to the camera. |
| Storefront row | The sidewalk cuts faded and tinted panes obscured some stock. | The paving gains scored joints, and display glazing gives clearer separation between sky reflections and modeled interior objects. |

The downtown bake fits 13 existing surveyed building envelopes in both LODs with distinct window spacing, sill and cornice depth, roof finishes and fitted roof courts. The Museum landmark and the cream Square façade retain their existing authored geometry. The selected building shapes use the survey registry, with game collision and access still driven by the existing archive.

The SE H–J parcel bake uses survey footprints and mapped lanes to separate loading aprons, gravel yards, parking, verges and sidewalks in tile `1_0`. It also details the western deck approach and east sidepath from the same existing source data. Both LODs still use a single batch for the parcel layer. [Baked parcel source](../tools/replica_j_street_parcels.py) · [Downtown kit source](../tools/replica-downtown-kits.mjs)

Nearby detailed trees use modeled bark, tapered branches, and individually bent leaves or needles. The closest large crown per tile breaks the leaves into smaller curved shapes and tighter sprays. Existing masks and mid-distance geometry handle the larger woodland. The close pedestrian variant sculpts fabric at the existing skin weights, and the fallback and accessory meshes give clearer silhouettes for faces, caps and bags. Two visitors pause at the Terry Block corner on surveyed sidewalk 12353. New geometry and baked art are gated to the detailed presets. [Credits](../CREDITS.md#replica-realism-pass-15)

## Auto Low

The ground-height cache keeps exact x, z and ceiling keys. When one streamed terrain and road pair is active, the road mesh has a conservative grid of triangle bounds. A clear cell can avoid the road ray. Occupied cells and overlapping terrain tiles still use the published Rapier colliders. Tests compare the optimized heights against native filtered rays at road edges and through LOD swaps. Player and camera sweeps still use the published collision shapes. The renderer also reuses the local matrices of fixed archive meshes as parent transforms update.

The inherited keyboard-walk trace spent time in Rapier capsule and ground queries. Some of its longest intervals also overlapped Chromium's software presentation pipeline, where the GPU thread itself had little CPU time. The trace adds overhead and serves as a diagnostic. The matched timing runs use the unchanged benchmark routes, sample requirements and presentation intervals with tracing disabled.
