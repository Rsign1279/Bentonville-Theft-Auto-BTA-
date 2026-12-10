// Driving routes for the contract playthrough bot (tools/playthrough.mjs).
// Each point is [x, z, arrival radius = 4, top speed = the ride's limit].
// tools/heist-route.test.mjs checks that every segment between two points
// stays on a carriageway, trail or museum service road (at least 1 m inside
// its edge), so the bot never cuts a kerb corner into street furniture.

export const deliveryRoutes = {
  dispatch: [[23,36.5,2.5,6],[49,38.8,4,9],[95,38.8,4,13]],
  market: [[260,38.6,7],[366,38.6,5,7],[372.6,40.2,3,7],[372.8,50,4,7],[372.8,147,7],[372.8,260,7],[372.8,430,7],
    [372.8,545,4,7],[373,555.5,2.6,5],[382,561,5,6],[421,561,6],[446,559.5,4,6]],
}

export const raceRoutes = {
  first: [[74,41,3,8],[48,32,3,6],[46.6,-29,3,8],[75,-35,3,6],[76,-55,4]],
  second: [[119,-175,3.6],[150,-327,3.6],[169,-439,3.3],[170.5,-451,3],[177.7,-464,2.4],[178,-485,3.6]],
}

export const heistRoutes = {
  escape: [[438,-638,3,8],[478,-644,5],[510,-661,5,18],[523,-674,3,9],[526,-700,3,15],[526,-725,3,14]],
  loop: [[535,-736,3,8],[548,-736,3,8],[556,-725,3,8],[556,-705,3,12],[545,-694,3,8],[534,-693,3,8],[525,-703,3,8],[526,-725,3,11]],
  // NE J Street (x 175) to Cedar Street (z 166): run down the carriageway and
  // turn at the junction itself. The old line [173,152] -> [165,164] cut 6 m
  // across the north-west kerb corner into the signal post there. The last two legs
  // crawl at 2.5 m/s (the bot coasts up to 1.25 m/s over a target), under the game's 3.5 m/s pedestrian-contact threshold: people
  // cross at this corner, and a scare there was a contract-time star that ended the run.
  receiver: [
    [535,-736,3,8],[547,-737,3,8],[560,-728,3,9],[565,-711,4,10],[565,-673,4,14],[551,-646,4,14],[528,-631,4,14],[500,-618,4,13],
    [482,-615,4,10],[467,-620,4,9],[450,-622,4,9],[429,-615,4,9],[428,-594,4,10],[403,-568,5,11],[378,-541,4,8],
    [372.9,-522,4,8],[372.9,-414,4],[372.9,-392,5,7],[372.9,-243,4],[372.9,-219,5,7],[372.9,-94,4],[373.5,-85.5,3,7],
    [366,-85.2,3,7],[200,-85.1,3],[183,-84.8,3,7],[174.2,-83.5,3,7],[173,-72,4,7],[173,-49,4],[173,-26,4,7],[173,27,4],[173,46,5,7],
    [173,90,4],[173,113,5,7],[175,150,5],[174.5,163,3.5],[163,166.5,4,2.5],[147,169,4,2.5],
  ],
}

/** Where each route starts: the pose the bot is in when the ride begins. */
export const routeStarts = {
  'delivery.dispatch': [12,32.8], 'delivery.market': [95,38.8],
  'race.first': [75,74], 'race.second': [76,-55],
  'heist.escape': [430.5,-644], 'heist.loop': [526,-725], 'heist.receiver': [526,-725],
}

export const allRoutes = {
  ...Object.fromEntries(Object.entries(deliveryRoutes).map(([k, v]) => ['delivery.' + k, v])),
  ...Object.fromEntries(Object.entries(raceRoutes).map(([k, v]) => ['race.' + k, v])),
  ...Object.fromEntries(Object.entries(heistRoutes).map(([k, v]) => ['heist.' + k, v])),
}
