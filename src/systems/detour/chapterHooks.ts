// Kid-friendly teasers for later chapters. They unlock when mission 9 is finished,
// and every line stays a friendly clue: no danger, no violence, original names only.
export type ChapterHook = {
  id: string
  kind: 'postcard' | 'map pin' | 'radio' | 'ledger' | 'note'
  place: string
  title: string
  text: string
}

export const CHAPTER_HOOKS: readonly ChapterHook[] = [
  { id: 'little-rock-postcard', kind: 'postcard', place: 'Little Rock', title: 'A postcard from the capital',
    text: 'The same contractor name from Nora’s records is stamped on a postcard from Little Rock. It says only: "Come see how far the paperwork goes."' },
  { id: 'hot-springs-pin', kind: 'map pin', place: 'Hot Springs', title: 'A pin by the lake',
    text: 'Samantha circles Hot Springs on the map. A festival there used the same sign-in sheets, and nobody has met the person who printed them.' },
  { id: 'fayetteville-radio', kind: 'radio', place: 'Fayetteville', title: 'Late-night radio',
    text: 'A college station in Fayetteville reads out a thank-you to "the crew with the van." Raul turns it up. Someone has been following their story.' },
  { id: 'eureka-springs-note', kind: 'note', place: 'Eureka Springs', title: 'A note in the glove box',
    text: 'Raul finds a pencil-marked route to Eureka Springs tucked in the glove box. It is not his handwriting, and it ends at a hillside gallery.' },
  { id: 'fort-smith-ledger', kind: 'ledger', place: 'Fort Smith', title: 'One more name in the ledger',
    text: 'Maya mails a page of old delivery logs. A Fort Smith shop appears three times with the same unsigned stamp. The trail across Arkansas is only starting.' },
]

export const CHAPTER_HOOK_IDS: readonly string[] = CHAPTER_HOOKS.map(hook => hook.id)

/** Keep only known ids, in catalog order, so old or tampered saves decode safely. */
export const sanitizeHookIds = (value: unknown): string[] =>
  CHAPTER_HOOK_IDS.filter(id => Array.isArray(value) && value.includes(id))

/** Hooks for a raw detour save. Finished-campaign saves from before this field unlock all of them. */
export function selectChapterHooks(raw: unknown): ChapterHook[] {
  const save = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null
  if (!save || save.version !== 1 || (save.story !== undefined && save.story !== 'detour')) return []
  const finished = typeof save.mission === 'number' && save.mission >= 9
  const ids = finished ? CHAPTER_HOOK_IDS : sanitizeHookIds(save.hooks)
  return CHAPTER_HOOKS.filter(hook => ids.includes(hook.id))
}
