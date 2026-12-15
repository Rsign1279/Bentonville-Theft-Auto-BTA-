# Bentonville data and rights ledger

Primary sources retrieved 13 December 2026. Supplemental survey access on 14 December 2026. Dates below identify published products or observations. This model combines different survey years. Follow the linked terms for each component. No license for the whole scene supersedes those terms. Data and interpretations are supplied without endorsement by the publishers.

## Attribution to carry with the model and rendered views

© OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). City of Bentonville GIS Department (#COBGIS). Arkansas GIS Office, ADOP 2023 and elevation services. USGS 3DEP and The National Map. USDA National Agriculture Imagery Program. Microsoft Global ML Building Footprints. Arkansas composite building contributors including FEMA and ORNL. Meta and World Resources Institute, High Resolution Canopy Height Maps, 2024. Source imagery for CHM © 2016 Maxar. Accessed 13 December 2026.

## July 2025 imagery and project dates

**USDA National Agriculture Imagery Program (NAIP), Farm Production and Conservation Business Center (FPAC-BC), Geospatial Enterprise Operations (GEO) Branch** supplied the [July 11 and 19, 2025 mosaic](docs/refreshed_imagery.md) through the [USDA ImageServer](https://apps.geo.fpac.usda.gov/geo-imagery/rest/services/naip/conus_naip/ImageServer). The [federal rights notice](https://www.usda.gov/policies-and-links) permits reuse of public material with credit. The [derivative tile manifest](reports/imagery2025.json) gives request and output digests. We tiled and resampled the 0.60 m RGB imagery for all 151 terrain tiles and ordinary roof textures. Use for illustration only. Earlier ADOP and NAIP windows remain inputs for historical comparisons and detail tracing.

The [12 project summaries](docs/changes.md) use City of Bentonville GIS Department (#COBGIS) public permit, planning and bond records. No separate municipal open redistribution license was found. Linked pages from the city, AWSOM and Crystal Bridges retain their respective copyrights. Only location checks and short factual summaries are included. The four 2027 dates are estimates. OSM footprint and name matching follows the ODbL attribution below.

## Data used

| Source and version | Terms and application |
|---|---|
| [City limits, City of Bentonville GIS](https://gis.bentonvillear.com/arcgis/rest/services/Planning/COB_City_Limits/FeatureServer/0) | Public query service. No explicit open redistribution license found. The current returned polygon sets the analysis extent. The topology repair preserves area to within 1 m². The [request and source digest](reports/extent.json) identify the snapshot. |
| [City streets](https://gis.bentonvillear.com/arcgis/rest/services/Transportation/NewWorldCenterlines18/MapServer/0), [trails and sidewalks](https://gis.bentonvillear.com/arcgis/rest/services/Parks/Parks_Recreation18/MapServer/158), [tree inventory](https://gis.bentonvillear.com/arcgis/rest/services/Parks/Parks_Recreation18/MapServer/0), [GPS control layer](https://gis.bentonvillear.com/arcgis/rest/services/Planning/Community_Development23/MapServer/19) and survey sheets dated 2019 and 2024 | Public access, no separate open license identified. Used for [map and reference checks](docs/roads.md) and [measured comparisons](docs/controls.md). The complete inventories and sheets are excluded. |
| [Geofabrik Arkansas](https://download.geofabrik.de/north-america/us/arkansas.html), 12 December 2026 replication | © OpenStreetMap contributors, [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Structures, transport, water, land use, landmarks, trees and street furniture. [Extraction and hash](docs/roads.md). OSM-derived databases are made available under ODbL. The scripts supply the transformations to reproduce them. Preserve attribution and applicable share-alike obligations. |
| [AGIO DEM_HALF_METER_2026](https://gis.arkansas.gov/arcgis/rest/services/ImageServices/DEM_HALF_METER_2026/ImageServer) and [USGS source DEM](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/AR_Western_B24/AR_Western_1_B24/TIFF/USGS_OPR_AR_Western_B24_15SUA910250.tif) | State service has no separate product license statement. The [Arkansas GIS Hub](https://geodata.gis.arkansas.gov/) links to [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). USGS 3DEP is public domain. Reprojected and sampled the state service at 1 m, checked a federal tile, then triangulated at 8 m and 32 m. [Details](docs/elevation.md). |
| [USGS Benton County 2015](https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_AR_Benton_Co_2015_LAS_2017/ept.json) and [AR Western B24, 2024–25 campaign](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/LPC/Projects/AR_Western_B24/AR_Western_1_B24/0_file_download_links.txt) | Public-domain USGS point clouds. Filtered and gridded into local surface height, return multiplicity, terrain checks and measured profiles. [738 historical node IDs](reports/ept_nodes.json) and [2025 tile manifest with hashes](reports/dsm.json). |
| [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints), two 3 February 2026 release tiles | [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/). Footprints, estimated heights and comparison outlines. [Tile URLs and method](docs/buildings.md). |
| [Arkansas composite building layer 54](https://www.geostor.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Structure/FeatureServer/54) | Arkansas GIS Office with Microsoft, DHS, FIMA, FEMA Response Geospatial Office, ORNL and USGS. State hub links to CC BY 4.0. Individual service terms are unspecified. De-duplicated against OSM and Microsoft. Original third-party conditions remain applicable. |
| [Arkansas ADOP 2023 statewide 9-inch photography](https://www.arcgis.com/home/item.html?id=d6f9216a30814a9f8075a96a9c11d9ff) | AGIO identifies free copying, modification and redistribution, including commercial use. The exported 0.32 m grid supplies historical comparisons and roof traces. [Processing and reuse terms](docs/ortho.md). |
| [The National Map USGS NAIP Plus](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer), September and October 2023 | USDA NAIP, [public domain with attribution](https://registry.opendata.aws/naip/). Acquired 30 comparison windows, checked alignment, screened vegetation and generated annotated evidence maps. See [window URLs](reports/views.json). |
| [Meta and WRI 2024 High Resolution Canopy Height Maps](https://raw.githubusercontent.com/awslabs/open-data-registry/main/datasets/dataforgood-fb-forests.yaml) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Aggregated, projected, filtered for local maxima and combined with LiDAR. The underlying Maxar photography is excluded. [Tile links, changes and attribution](docs/forest.md). |

## Supplemental solid geometry

* The [supplemental LiDAR manifest](reports/infill.json) records 530 additional USGS Benton County 2015 EPT node identifiers and eight supplemental USGS AR Western B24 tiles acquired in January 2025, including the four site tiles listed below. They are USGS public-domain observations. [Methods](docs/infill.md) cover filtering to unresolved footprints and transforming measurements into roofs and foundations. None of the source clouds are in Git.
* [Street profiles](docs/paving.md) use the same OSM extract and city centerline survey listed above. Each route has a measured width or a width inferred from local values. The 3D thicknesses are material assumptions. [Markings and vehicles](docs/markings.md) derive from ADOP 2023, mapped crossings and 3DEP samples. [Water volumes](docs/water.md) follow OSM boundaries and the ground grid. Their thin shells have no bathymetric meaning.
* [Custom frontage relief](docs/facade_depth.md) uses 3DEP stair and awning evidence plus geometry traced from the project's own registered artwork. Near-field tree and cladding detail in the browser uses the project's procedural asset patterns. Neither adds a new photographic source.

## Reference material and exclusions

* [Landmark notes](docs/landmarks.md) identify the museum, architect, campus, park and school references, the courthouse image on Wikimedia Commons and architectural descriptions. Webpages and photos retain their respective rights. They guided proportions or identity only. No downloaded facade photograph, logo file or third-party model is embedded.
* [Esri geographic transformation tables](https://pro.arcgis.com/en/pro-app/latest/help/mapping/properties/pdf/geographic_transformations.pdf) identify operation 108190. PROJ implements the coordinate operation. Documentation is referenced only.
* The USACE National Structure Inventory was evaluated and excluded because the positive heights traced to Bing. Its third-party inputs have no additional license established here. See [source review](docs/buildings.md).
* The square profile, procedural materials, facade drawings, tree prototypes, Blender sky, lights and cameras were generated by the project scripts. Sash patterns, proxy assets, finishes and similar visual interpretations are estimates.
* Google 3D Tiles, Cesium ion and Mapillary images are absent. No paid service, API key or new account was used. No separate Benton County parcel or construction model is included. County-scale elevation comes from USGS. Free query access alone does not establish a right to redistribute any upstream database.

No original PBF, LAZ, NAIP collection, orthomosaic, canopy raster, municipal query dump or survey PDF is committed. Processed textures, figures, measurement logs and scene geometry are the derivatives in this project.

## Clarendon Heights and Bentonville Community Center

The [Clarendon house audit](reports/clarendon.json) and [community center measurement log](reports/bcc.json) give source URLs, record counts and SHA-256 digests. These four public-domain [USGS 3DEP AR Western B24, block 1](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/LPC/Projects/AR_Western_B24/AR_Western_1_B24/0_file_download_links.txt) point clouds were acquired on January 2, 2025.

| Location | USGS LAZ files |
|---|---|
| [Clarendon Heights](docs/clarendon.md) | [15SUA890190](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/AR_Western_B24/AR_Western_1_B24/LAZ/USGS_LPC_AR_Western_B24_15SUA890190.laz) and [15SUA900190](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/AR_Western_B24/AR_Western_1_B24/LAZ/USGS_LPC_AR_Western_B24_15SUA900190.laz) |
| [Bentonville Community Center](docs/bcc.md) | [15SUA890210](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/AR_Western_B24/AR_Western_1_B24/LAZ/USGS_LPC_AR_Western_B24_15SUA890210.laz) and [15SUA900210](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/AR_Western_B24/AR_Western_1_B24/LAZ/USGS_LPC_AR_Western_B24_15SUA900210.laz) |

The City of Bentonville GIS Department (#COBGIS) supplies the [plat, lots, sidewalk polygons and permits](docs/clarendon_roads.md), [site inventory](docs/bcc_site.md) and street centerlines. No separate open redistribution license was specified. This project includes derived, local-coordinate representations of the platted lots with their lot numbers, traced features and survey summaries. Raw layers, ownership information and private floor plans are excluded. Check municipal reuse terms before redistributing the derived data.

Mapped features also use © OpenStreetMap contributors under ODbL 1.0. Roof and facade interpretation combines public-domain USDA NAIP, Arkansas ADOP and public-domain USGS elevations under the terms above. [Clarendon exterior trim](docs/clarendon_trim.md) is procedural and uses these mapped walls and aprons. [Indoor mode](docs/entry.md) uses the existing geometry and illustrative display shaders. It contains no private scans or room assignments.


[Ground visits](docs/ground_visits.md) derive from the same OSM, Microsoft and AGIO building inventory. Each outline was clipped against the resolved survey polygons and transformed to local metric coordinates. A ground visit is a visualization of a mapped footprint, with no attributed roof height. The [visit data](reports/ground_visits.json) retain upstream identifiers. The ODbL terms above apply to the OSM-derived database.

## Realism pass 1

See [CREDITS.md](CREDITS.md) for the 13 photographs, 8 aerial comparisons, creators, source links, individual licenses and changes. The [West High patch](docs/west.md) adds USGS public-domain 3DEP survey 15SUA830260, USDA NAIP July 2025 and the adjoining OSM building in Centerton. [Planting](docs/plantings.md), [ground cover](docs/understory.md), [streetscape](docs/streetscape.md), [corridor](docs/corridors.md), [driving](docs/driving.md), [landmark](docs/places.md) and [facade](docs/finishes.md) notes identify geographic evidence and design estimates. The original geographic inputs retain their individual terms.

## Indoor programs and furniture

The [use classification](docs/interior_uses.md) is a derivative of the previously credited Arkansas OpenStreetMap extract, © OpenStreetMap contributors under [ODbL 1.0](https://www.openstreetmap.org/copyright), and the existing building inventory. The [interior studies](CREDITS.md) use original procedural artwork, metric furnishings, fictional positive activities and generated surface maps. No additional remote data or private floor plan was used. Palette and placement choices are illustrative. The rooms fit the horizontal extents of modeled shells, including mapped courtyard exclusions. Height, access and room connectivity are unverified.

## Pass 3 · Creek supplements and aquatic art

[Creek extraction](scripts/creeks.py) uses the same Arkansas [Geofabrik extract dated 12 December 2026](https://download.geofabrik.de/north-america/us/arkansas-261212.osm.pbf), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Source way IDs and digest](reports/creeks.json) accompany the derived data. The script excludes tagged tunnels, intermittent and seasonal ways from the additional ribbons. It clips to the existing city limits and excludes mapped buildings and existing water with a 12 cm buffer. Seven of 81 ways supplied a usable width. Display defaults are 3.2 m for streams and 10 m for rivers. The ribbons follow the previously credited ground model. They carry the same license and attribution obligations as the rest of the OSM-derived model.

The separate 8 m and 32 m terrain representations use the same Arkansas elevation and USGS comparisons documented above. New surface optics, beds, aquatic life, swimmers, animations and the pool are original illustrations. No bathymetry, water quality, stream flow, swimming access, current fish census or private pool plans were available. The [credits](CREDITS.md) list the rendering and simulation libraries.

## Landmark studies

The four [procedural layers](scripts/landmark4) reuse the project coordinate origin, elevation lattice, campus surveys, footprint and imagery sources documented above. No additional third-party photography, HDRI, model or sound file is included. The seven privately supplied views were visual references only. See [credits](CREDITS.md#landmark-studies). The comparison gallery ships exclusively with renders.

* [Crystal Bridges](docs/crystal4.md) uses the 2025 orthophoto, elevation data, historic shell and © OpenStreetMap contributors' [north addition outline](https://www.openstreetmap.org/relation/8240824) under ODbL 1.0. Both cameras show the expanded campus despite the different dates of the photographs.
* The [Community Center](docs/bcc4.md), [Bentonville High School](docs/bhs4.md) and [West High School](docs/west4.md) studies identify the site controls and judgment calls for the entrances, roof equipment, grounds and architectural materials. The photographs provide no calibrated camera or survey. These layers do not replace the dated height inventory.

## World rendering

[USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program), [3DEP elevation service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer), United States Geological Survey, public domain. The [request and digests](reports/ridge.json) describe a 64.16 km square in NAD83 / UTM 15N, sampled in metres at 160 m with bilinear interpolation. The [backdrop generator](scripts/ridge.py) keeps every other sample and depresses overlap below the existing surveyed terrain. This supports the distant horizon only. It does not extend the traversable street network. The original terrain remains the authority for elevations and collision.

The [procedural material library](scripts/ozark_maps.py) derives aggregate, sealant, joints, plaster and brushed metal from mathematical fields with a fixed seed. No image input is required. The street detail uses the previously credited city and state GIS, OpenStreetMap and ortho layers. Simulated lane occupation, walkers, signal phases, furniture and weathering are illustrative. See [credits](CREDITS.md#world-rendering).

## Pass 6 · Entrances

[Height and doorway estimation](docs/volume6.md) reuses the registered footprints, measured roof meshes, existing type assignments, portal candidates, terrain and source coordinates. Heights for unresolved sites are estimates. [Procedural rooms](docs/rooms6.md) share the earlier original assets. [Streaming tiles](docs/tiles6.md) combine those derivatives with the earlier road, path, canopy, imagery and aquatic layers. The network extractor reads the existing OSM cache under the terms above. The package preserves the georeference and credits. No private survey, 2027 citywide update or new third-party visual assets were obtained.
