import './detourProfiles.css'
import { selectChapterHooks } from '../systems/detour/chapterHooks'
import { selectDetourProfiles } from '../systems/detour/profiles'

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

export function renderDetourProfiles(page: HTMLElement, save: unknown, selectedId: string) {
  const { completed, cast } = selectDetourProfiles(save)
  const selected = cast.find(profile => profile.id === selectedId) ?? cast[0]
  const heading = element('header', undefined, 'oz-profile-heading')
  const titles = element('div')
  titles.append(element('p', 'The Bentonville Detour', 'oz-eyebrow'), element('h2', 'Characters'))
  const back = element('button', '← Back', 'oz-link')
  back.type = 'button'
  back.dataset.action = 'home'
  heading.append(titles, back)

  const layout = element('div', undefined, 'oz-profile-layout')
  const roster = element('div', undefined, 'oz-profile-roster')
  roster.setAttribute('role', 'group')
  roster.setAttribute('aria-label', 'Available characters')
  for (const profile of cast) {
    const button = element('button')
    button.type = 'button'
    button.dataset.action = 'character-profile'
    button.dataset.profile = profile.id
    button.setAttribute('aria-pressed', String(profile.id === selected.id))
    button.setAttribute('aria-controls', 'oz-profile-details')
    button.append(element('strong', profile.name), element('span', profile.role))
    roster.append(button)
  }

  const card = element('article', undefined, 'oz-profile-card')
  card.id = 'oz-profile-details'
  card.dataset.profileDetails = selected.id
  card.setAttribute('aria-labelledby', 'oz-profile-name')
  card.tabIndex = 0
  const name = element('h3', selected.name)
  name.id = 'oz-profile-name'
  card.append(element('p', selected.role, 'oz-eyebrow'), name, element('p', selected.summary))
  if (selected.notes.length) {
    const notes = element('dl', undefined, 'oz-profile-notes')
    for (const note of selected.notes) {
      const noteGroup = element('div')
      noteGroup.append(element('dt', note.label), element('dd', note.text))
      notes.append(noteGroup)
    }
    card.append(notes)
  }

  layout.append(roster, card)
  const progress = element('p', completed < 9
    ? `${completed} of 9 missions complete. Finish missions to uncover more profiles and notes.`
    : 'All 9 missions complete.', 'oz-profile-progress')
  const previousRoster = page.querySelector('.oz-profile-roster')
  const rosterLeft = previousRoster?.scrollLeft ?? 0
  const rosterTop = previousRoster?.scrollTop ?? 0
  const hooks = selectChapterHooks(save)
  const next = element('section', undefined, 'oz-profile-card')
  next.setAttribute('aria-label', 'Next stops across Arkansas')
  if (hooks.length) {
    next.append(element('p', 'Later chapters', 'oz-eyebrow'), element('h3', 'Next stops across Arkansas'))
    const list = element('dl', undefined, 'oz-profile-notes')
    for (const hook of hooks) {
      const group = element('div')
      group.append(element('dt', `${hook.place}: ${hook.title}`), element('dd', hook.text))
      list.append(group)
    }
    next.append(list)
  }
  page.classList.add('oz-profiles-page')
  page.replaceChildren(heading, layout, ...(hooks.length ? [next] : []), progress)
  roster.scrollLeft = rosterLeft
  roster.scrollTop = rosterTop
}
