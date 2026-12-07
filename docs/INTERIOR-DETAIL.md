# Bentonville interiors

Use the existing street doors to enter the 18 indoor locations. Each keeps its original
entry, return point and saved room ID. The schools and Community Center have new
connected rooms inside their existing entrances. Their campus safe zones still stow
practice gear and keep patrol activity outside the indoor play areas.

| Enterable location | What to look for |
| --- | --- |
| Bentonville High School | Tiger-orange locker hall, science lab, art classroom, cafeteria, front office, school library, hardwood gym and sideline bleachers. |
| Bentonville West High School | Navy-and-gold halls, different classroom and cafeteria wings, media classroom, design classroom, front office, library, gym and bleachers. |
| Bentonville Community Center | Two-height reception, court markings, basketball hoops, pool deck and lane ropes, activity studio, study room and a community information board. |
| Five & Dime, Ozark Coffee, Hwy 71 Diner | Store displays and checkout, a working café counter and seating, diner booths, service supplies and original room signs. |
| Paper & Ink Loft, Trailhead Outfitters | Living and writing spaces, kitchenette and garment storage, gear shelving and a fitting area. |
| Stride House, Ozark Hotel Game Room | Exercise equipment and check-in, playable billiards, cues and spectator seating. |
| Motor Works | Service counter, workbench and tools, and a vehicle display beside the legacy sales route. |
| Crystal Bridges | Admissions and seating in the lobby. Gallery 02 retains the print exhibit and the original contract route. |
| Bentonville Public Library, Scott Family Amazeum | Reading and study spaces, book stacks and children's area. The Amazeum has distinct tinkering, water and climbing exhibits. |
| Thaden Field Terminal / Hangar Café | Café seating, runway viewing, terminal displays and a flight simulator. |
| Square Patrol Desk, Bentonville Police | Neighborhood and municipal front desks, seating, signage and everyday staff activity. |

The designs use ordinary building dimensions and existing map cues. The school and
Community Center wings are fictional arrangements of public-facing facilities.
Bentonville's actual campus positions and building context are recorded in the game's
map sources. [Art and geographic credits](../CREDITS.md#interior-detail)

## Rendering and navigation

The engine builds a room's scene group on first entry. Only the active room
draws or submits its ambient residents. Room furnishings are instanced by primitive,
wayfinding shares one atlas per room, and ambient gestures use the existing character
box batch. The software renderer culls off-camera furnishings inside each batch
and computes lighting at vertices on indoor architecture, furnishings and floor
surfaces. Floors use original procedural finishes.

Activity markers and ambient walking routes use room-local coordinates. Static
obstacles hold the visible wall and furniture footprints, and the shared navigation
test checks the original interaction positions and door approach against them.
Indoor residents read, supervise desks, browse, stretch, chat and walk on short
fixed paths. Players use existing activities at desks, courts, exhibits and related
stations.
