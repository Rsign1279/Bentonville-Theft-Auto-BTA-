/** Vehicle presentation indices, with 0 reserved for players on foot. */
export const VEHICLE_KINDS = ['', 'Courier', 'Wagon', 'Sprint', 'GT', 'Bike', 'Patrol'] as const

/** Authored crew interactions shared by the game and its online transport. */
export const STORY_ACTS = ['arrive', 'talk', 'choose', 'ready', 'seat', 'release'] as const
