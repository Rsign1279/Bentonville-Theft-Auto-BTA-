export const DETOUR_STORY_IDS = ['detour', 'signal-at-sundown', 'a-map-for-the-rain'] as const;
export const DETOUR_STORY_TITLES = ['The Bentonville Detour', 'Signal at Sundown', 'A Map for the Rain'] as const;
export type DetourStoryId = typeof DETOUR_STORY_IDS[number];
