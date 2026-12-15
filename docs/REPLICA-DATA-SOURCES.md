# Replica data sources and published terms

Purpose: one list of every source dataset behind the Bentonville replica archive (`public/replica/v1/`), with what each source's public page says about license or terms. This is a record of what the pages state, not legal advice and not a grant of rights. Where a page states nothing, that is recorded as "nothing stated". Absence of a stated license is not permission.

Inputs for this list: `the Bentonville-3d `SOURCES.md` (copied at `public/replica/v1/SOURCES.md`)` (identical to `public/replica/v1/SOURCES.md`), its `docs/buildings.md`, `roads.md`, `elevation.md`, `forest.md`, `public/replica/v1/CREDITS.md` and `docs/REPLICA-PUBLIC-RELEASE.md`. Public pages were read on 2026-12-15 with a page fetch only. No GIS data, datasets or archives were downloaded for this review.

Related status: `docs/REPLICA-PUBLIC-RELEASE.md` says public redistribution of the exact archive has not been established. This file does not change that.

## Summary table

| # | Dataset | Publisher | Page states | Redistribution status |
|---|---|---|---|---|
| 1 | City centerlines, trails/sidewalks, trees, GPS control, city limits | City of Bentonville GIS (#COBGIS) | Nothing (blank description and copyright) | Unresolved |
| 2 | Plats, lots, sidewalk polygons, permits, Community Center site inventory | City of Bentonville GIS (#COBGIS) | Nothing at the service level; city site says "All rights reserved" | Unresolved |
| 3 | Composite building footprints (layer 54) | Arkansas GIS Office (GeoStor) | Copyright credits only, no license | Unresolved |
| 4 | DEM_HALF_METER_2026 | Arkansas GIS Office | Nothing (blank description and copyright) | Unresolved |
| 5 | ADOP 2023 imagery | Arkansas GIS Office | Free-of-restrictions statement (see below) | Permissive per item text |
| 6 | Microsoft Global ML Building Footprints | Microsoft | CDLA Permissive 2.0 | Permissive, conditions apply |
| 7 | OpenStreetMap via Geofabrik | OSM contributors / Geofabrik | ODbL 1.0 | Open, attribution and share-alike |
| 8 | USDA NAIP | USDA FPAC / USGS National Map | "Public Domain with Attribution" (AWS registry) | Open with credit (per the AWS registry page only; the usda.gov page was not readable) |
| 9 | USGS 3DEP (lidar, DEM, ridge backdrop) | USGS | Public domain; no use restrictions | Open with credit (per the AWS registry page only; the usda.gov page was not readable) requested |
| 10 | Meta and WRI Canopy Height Maps 2024 | Meta, World Resources Institute | CC BY 4.0 | Open with attribution |
| 11 | Wikimedia Commons photographs (visual reference only) | Various authors | Per-file licenses | Not redistributed |
| 12 | Software and fonts | Various | MIT, Apache-2.0, SIL OFL 1.1 | Notices must ship |

## Per-source detail

### 1. City of Bentonville GIS: centerlines, trails/sidewalks, trees, GPS control, city limits

- Publisher: City of Bentonville GIS Department (#COBGIS).
- Use: vehicle centerline widths and lane data feed the paving generator (fills missing OSM lane counts for 1,412 ways; rendered surfaces, collision and traffic routing inherit them). Trails and sidewalks, and the tree inventory (2,206 placed trees in the planting pass), are used for checks and placement. City limits polygon sets the analysis extent. GPS control layer is used for measured comparison.
- Public pages (ArcGIS REST services):
  - https://gis.bentonvillear.com/arcgis/rest/services/Transportation/NewWorldCenterlines18/MapServer/0
  - https://gis.bentonvillear.com/arcgis/rest/services/Parks/Parks_Recreation18/MapServer/158 (trails and sidewalks)
  - https://gis.bentonvillear.com/arcgis/rest/services/Parks/Parks_Recreation18/MapServer/0 (tree inventory)
  - https://gis.bentonvillear.com/arcgis/rest/services/Planning/Community_Development23/MapServer/19 (GPS control)
  - https://gis.bentonvillear.com/arcgis/rest/services/Planning/COB_City_Limits/FeatureServer/0
- What the page says: the centerlines page was fetched. Description is blank and Copyright Text is blank. It states no license, terms or disclaimer. The other four service pages were not fetched individually; the project ledger reports the same ("no explicit open redistribution license found in the layer metadata", `docs/roads.md`).
- City website (https://www.bentonville.ar.gov/): footer reads "All content © 2006-2026 Bentonville, AR and its representatives. All rights reserved." It links a "Copyright Notices" page (/site/copyright) and an ArcGIS portal link; no GIS or open-data terms appeared in the fetched text. This site-wide notice is about web content and does not clearly address the GIS services.
- Project ledger position: "Public access, no separate open license identified"; credit #COBGIS and consult the city before redistributing. Public query access is not a redistribution grant.

### 2. City of Bentonville GIS: plats, lots, sidewalk polygons, permits, Community Center site inventory

- Publisher: City of Bentonville GIS Department (#COBGIS) (permit, planning and bond records feed the 12 project summaries).
- Use: Clarendon Heights lot geometry (74 public lot records, 72 registered lots with modeled shells), sidewalk polygons, Community Center paths, apron and plantings. The ledger says the archive includes derived local-coordinate lot geometry with lot numbers.
- Public page: same city GIS catalog, https://gis.bentonvillear.com/arcgis/rest/services (layers listed in `docs/clarendon_roads.md` and `docs/bcc_site.md`). The service pages for these layers were not individually fetched in this review.
- What the page says: nothing found at the service level for the layers checked (see item 1); the city site notice is "All rights reserved". The ledger states: "No separate open redistribution license was specified" and "Check municipal reuse terms before redistributing the derived data."
- Action: written permission from the City is the item listed in `docs/REPLICA-PUBLIC-RELEASE.md` for these layers.

### 3. Arkansas composite building footprints (layer 54)

- Publisher: Arkansas GIS Office (GeoStor), compiled from Microsoft, DHS, FIMA, FEMA Response Geospatial Office, Oak Ridge National Laboratory (ORNL) and USGS.
- Use: 600 composite footprints used alongside OSM and Microsoft, de-duplicated against them.
- Public page: https://www.geostor.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Structure/FeatureServer/54. That hostname failed the TLS check in this review (certificate is for gis.arkansas.gov only). The same service path was fetched at https://gis.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Structure/FeatureServer/54.
- What the page says: no license or terms. The Copyright Text credits "Microsoft, DHS, FIMA, FEMA's Response Geospatial Office, Oak Ridge National Laboratory" and also lists USGS and the Arkansas GIS Office. The Description says the layer combines Microsoft and FEMA building footprints and that about 300,000 FEMA footprints missing from the Microsoft data were appended.
- Ledger note: it says the state hub links CC BY 4.0, but see item 4 below; individual service terms are "unspecified" and third-party conditions remain applicable.

### 4. Arkansas DEM_HALF_METER_2026

- Publisher: Arkansas GIS Office.
- Use: main terrain source, reprojected and sampled at 1 m, triangulated at 8 m and 32 m. Checked against a USGS tile.
- Public page: https://gis.arkansas.gov/arcgis/rest/services/ImageServices/DEM_HALF_METER_2026/ImageServer
- What the page says: Description blank, Copyright Text blank. Only "Service Description: ImageServices/DEM_HALF_METER_2026". No license or terms.
- Arkansas GIS Hub (https://geodata.gis.arkansas.gov/): the fetched page returned only the title "Arkansas GIS Hub" (the hub is a script-rendered page). I could not confirm from this fetch any licensing statement. The ledger says the hub links to CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); that claim is carried from the ledger and is unverified here. If it applies, it is per-dataset on the hub, not necessarily to the ImageServer.
- Mitigation noted in the release doc: derive terrain from USGS 3DEP (public domain) instead.

### 5. Arkansas ADOP 2023 statewide 9-inch photography

- Publisher: Arkansas GIS Office.
- Use: 0.32 m exported grid for historical comparison, roof traces, markings and vehicles derivation.
- Public page: https://www.arcgis.com/home/item.html?id=d6f9216a30814a9f8075a96a9c11d9ff. The rendered page returned no text; the item's JSON metadata was read instead (https://www.arcgis.com/sharing/rest/content/items/d6f9216a30814a9f8075a96a9c11d9ff?f=pjson).
- What it says: title "Arkansas Imagery - 2023", access information "Arkansas GIS Office", license info: "This work has been identified as being free of known restrictions under copyright law" "including all related and neighboring rights." "You can copy, modify, distribute and perform the work, even for commercial purposes, all without asking permission."

### 6. Microsoft Global ML Building Footprints

- Publisher: Microsoft.
- Use: footprints, estimated heights and comparison outlines from two 3 February 2026 release tiles.
- Public page: https://github.com/microsoft/GlobalMLBuildingFootprints
- What the page says: "This data is licensed by Microsoft under the CDLA Permissive 2.0." and "The data is freely available for download and use under CDLA Permissive 2.0." Also: "The licenses for this project do not grant you rights to use any Microsoft names, logos, or trademarks." The page does not itself spell out attribution wording or a warranty disclaimer; those come from the license text (https://cdla.dev/permissive-2-0/), which was not read for this review. The page does not mention ODbL.
- Note: Microsoft footprints also reach the archive through layer 54 (item 3).

### 7. OpenStreetMap (via Geofabrik Arkansas extract, 12 December 2026)

- Publisher: OpenStreetMap contributors; extract by Geofabrik GmbH.
- Use: streets, paths, structures, water and creeks, land use, landmarks, trees and street furniture, use classification, parking polygons, north addition outline of Crystal Bridges. Also bundled as `data/osm/square.json` for the open-layer rebuild.
- Public pages: https://www.openstreetmap.org/copyright and https://download.geofabrik.de/north-america/us/arkansas.html
- What the pages say: OSM: data is licensed under the Open Database License (ODbL); reuse is allowed "if they acknowledge OpenStreetMap and its contributors"; "If you alter or build upon our data, you may distribute the result only under the same license." Attribution means displaying the notice and making clear the data is available under the ODbL. Geofabrik footer: "License: ODbL 1.0", data "created by OpenStreetMap Contributors" and "processed by Geofabrik GmbH".
- Obligations: attribution, share-alike on adapted databases, and keeping the derived database available. Open question is how the ODbL applies to the combined archive; see `docs/REPLICA-PUBLIC-RELEASE.md`.

### 8. USDA NAIP

- Publisher: USDA Farm Production and Conservation Business Center, Geospatial Enterprise Operations Branch; also distributed through USGS The National Map (NAIP Plus).
- Use: July 11 and 19, 2025 mosaic via the USDA ImageServer (0.60 m RGB, 151 terrain tiles, roof textures, West High patch); September/October 2023 NAIP Plus windows for comparison and vegetation screening.
- Public pages: https://www.usda.gov/policies-and-links (returned HTTP 403 to the fetch tool in this review; its content could not be read), https://registry.opendata.aws/naip/, https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer (not fetched).
- What the pages say: the AWS Open Data registry lists the license as "Public Domain with Attribution". The ledger's statement that the USDA page "permits reuse of public material with credit" is unverified here because that page did not load.

### 9. USGS 3D Elevation Program (3DEP) and The National Map

- Publisher: U.S. Geological Survey.
- Use: Benton County 2015 and AR Western B24 (2024-25) lidar point clouds (building roofs, foundations, canopy checks, Clarendon, Community Center, West High surveys), 3DEP ImageServer for the 64.16 km distant ridge backdrop, and a federal DEM tile check. No source clouds are in Git.
- Public pages: https://www.usgs.gov/3d-elevation-program and https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits
- What the pages say: 3DEP page: "All 3DEP products are available free of charge and without use restrictions." Images labeled "Sources/Usage: Public Domain." USGS policy page: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain." Non-USGS content on USGS sites may be copyrighted. USGS asks for credit: "When using information from USGS information products, publications, or websites, we ask that proper credit be given." Sample line: "Credit: U.S. Geological Survey."

### 10. Meta and World Resources Institute High Resolution Canopy Height Maps (2024)

- Publisher: Meta and World Resources Institute (WRI); source imagery (c) 2016 Maxar.
- Use: aggregated, projected and filtered for local maxima, combined with lidar to place canopy. Maxar photography is not included.
- Public page: https://registry.opendata.aws/dataforgood-fb-forests/
- What the page says: license listed as Creative Commons Attribution 4.0 (CC BY 4.0). "How to Cite": "High Resolution Canopy Height Maps by WRI and Meta was accessed on DATE from https://registry.opendata.aws/dataforgood-fb-forests." and "Source imagery for CHM (c) 2016 Maxar." Accessed 13 Dec 2026 per the ledger. Changes (aggregation, filtering) should be indicated per CC BY.

### 11. Photographs and reference material (not embedded as game assets)

- Thirteen Wikimedia Commons photographs and eight aerial comparisons informed visual checks and small colour samples; originals are kept in an ignored cache. Individual licenses (CC BY 2.0, CC BY-SA 2.5/3.0/4.0, CC0) and authors are in `public/replica/v1/CREDITS.md`. Page text for each file was not re-read in this review; rely on CREDITS.md and re-verify on the Commons file pages before any redistribution of the photos themselves.
- Evaluated and excluded: USACE National Structure Inventory (heights traced to Bing). Not used: Google 3D Tiles, Cesium ion, Mapillary.
- Seven privately supplied views were visual references only and are not shipped.

### 12. Asset packs, software and fonts

- No external asset pack, third-party 3D model, HDRI, texture library, character or audio is included; buildings, trim, trees, vehicles, signs, rooms, sky and procedural maps are authored by the project (`CREDITS.md`).
- Software and fonts that ship with notices, as listed in CREDITS.md: Three.js (MIT), Manrope and IBM Plex Mono (SIL OFL 1.1), Rapier via @dimforge/rapier3d-compat 0.21.0 (Apache-2.0), Vite (MIT), TypeScript (Apache-2.0). Their license pages were not re-read for this review.
- Reference-only coordinate documentation: Esri geographic transformation tables (operation 108190), implemented by PROJ.

## Attribution block for credits

Contains data from the City of Bentonville GIS Department (#COBGIS) and the Arkansas GIS Office (GeoStor), including building footprints compiled from Microsoft, DHS, FIMA, FEMA, Oak Ridge National Laboratory and USGS, and elevation and 2023 ADOP imagery services. Contains information from OpenStreetMap, (c) OpenStreetMap contributors, available under the Open Database License (https://www.openstreetmap.org/copyright), extract by Geofabrik. Contains Microsoft Global ML Building Footprints (CDLA Permissive 2.0). Contains USGS 3D Elevation Program data (U.S. Geological Survey) and USDA National Agriculture Imagery Program imagery (Farm Production and Conservation Business Center). Contains High Resolution Canopy Height Maps by Meta and the World Resources Institute (CC BY 4.0; source imagery (c) 2016 Maxar); processed and combined with other data. Data is used under the terms of each publisher; publishers do not endorse this project. Three.js (MIT), Rapier (Apache-2.0), Manrope and IBM Plex Mono (SIL OFL 1.1).

## Open items

1. City of Bentonville: no stated license on any GIS service checked; permission needed for city-derived centerlines, trails/sidewalks, trees, plats/lots, Community Center inventory.
2. Arkansas GIS Office: layer 54 and DEM_HALF_METER_2026 pages state no license; hub CC BY 4.0 claim could not be confirmed from the fetched page.
3. USDA policies page did not load (403); confirm the credit wording.
4. ODbL share-alike and CDLA/CC BY notices need to travel with any redistributed derivative.
5. Pages marked "not fetched" above were not read in this review.
