import { Phone, phoneSaveKey } from './phone'

export interface PhoneTestResult {
  name: string
  ok: boolean
  detail?: string
}

class MemoryStorage {
  data = new Map<string, string>()
  getItem(key: string) { return this.data.get(key) ?? null }
  setItem(key: string, value: string) { this.data.set(key, value) }
  removeItem(key: string) { this.data.delete(key) }
}

const assert = (value: unknown, message: string) => {
  if (!value) throw new Error(message)
}

const tick = (phone: Phone, seconds: number, hour = 16) => {
  for (let t = 0; t < seconds; t += .25) phone.update(.25, hour)
}

const finishIntro = (phone: Phone) => {
  phone.open()
  phone.answer()
  phone.choose(0)
  phone.advance()
}

export function runPhoneSelfTest(): PhoneTestResult[] {
  const results: PhoneTestResult[] = []
  const test = (name: string, fn: () => void) => {
    try { fn(); results.push({ name, ok: true }); }
    catch (error) { results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) }); }
  }

  test('intro rings, answers, branches and persists under its own key', () => {
    const storage = new MemoryStorage()
    const phone = new Phone({ storage, introDelay: 2 })
    assert(phone.state.screen === 'closed', 'phone should start closed')
    assert(!phone.hasIncomingCall, 'the HUD should start without a ring')
    tick(phone, 2)
    assert(phone.state.screen === 'incoming', 'intro call should ring')
    assert(phone.hasIncomingCall, 'the HUD should see the ring before opening the phone')
    assert(phone.state.incoming?.contact.id === 'maren', 'intro caller should be Maren Voss')
    phone.open()
    assert(phone.state.screen === 'incoming', 'opening the phone keeps the ring screen')
    phone.answer()
    assert(!phone.hasIncomingCall, 'answering clears the ring shown on the HUD')
    assert(phone.state.screen === 'call', 'answering should open the call screen')
    assert(phone.state.call?.choices.length === 2, 'intro call should offer two replies')
    phone.choose(0)
    phone.advance()
    assert(phone.state.story.chapter === 1, 'intro should advance to chapter 1')
    assert(phone.state.story.objective === 'Check the dispatch board at the square', 'intro should set an objective')
    assert(phone.state.story.log.length === 1, 'intro summary should be written to field notes')
    assert(storage.getItem(phoneSaveKey), 'phone save should use its own key')
    assert(Boolean(JSON.parse(storage.getItem(phoneSaveKey) as string)), 'phone save should be valid JSON')
    phone.reset({ clearSave: true, ring: false })
    assert(phone.state.story.chapter === 0, 'reset should return to chapter 0')
    assert(!storage.getItem(phoneSaveKey), 'reset with clearSave should remove the phone key')
  })

  test('declining and missing convert the call into a branching thread', () => {
    const phone = new Phone({ storage: new MemoryStorage(), introDelay: 0 })
    tick(phone, .25)
    assert(phone.state.screen === 'incoming', 'call should ring')
    phone.decline()
    assert(phone.state.screen === 'closed', 'declining an unopened alert closes the phone')
    assert(phone.state.unread === 1, 'declined call should leave an unread note')
    tick(phone, 5.5)
    assert(phone.state.unread >= 2, 'fallback thread should arrive as messages')
    assert(phone.openThread('maren'), 'thread should open')
    assert(phone.state.threadChoices.length === 2, 'thread should offer the same branch')
    phone.choose(1)
    assert(phone.state.thread?.contact.id === 'maren', 'thread stays with Maren')
    assert((phone.state.story.log.length > 0), 'thread completion should write a field note')
  })

  test('mission results stage the contract story in order', () => {
    const storage = new MemoryStorage()
    const phone = new Phone({ storage, introDelay: 1 })
    tick(phone, 1)
    finishIntro(phone)
    tick(phone, 8.5)
    assert(phone.openThread('maren'), 'route thread should exist after intro')
    assert(phone.state.threadChoices.length === 2, 'route thread should ask about the market route')
    phone.choose(0)
    phone.missionResult('delivery', 'complete')
    tick(phone, 11)
    assert(phone.state.screen === 'incoming' && phone.state.incoming?.contact.id === 'tobias', 'delivery completion should ring Tobias')
    phone.answer()
    phone.choose(1)
    phone.advance()
    assert(phone.state.story.chapter === 2, 'Tobias call should advance to chapter 2')
    phone.missionResult('race', 'complete')
    tick(phone, 11)
    assert(phone.state.screen === 'incoming' && phone.state.incoming?.contact.id === 'june', 'race completion should ring June')
    phone.answer()
    phone.choose(0)
    phone.advance()
    assert(phone.state.story.chapter === 3, 'June call should advance to chapter 3')
    tick(phone, 15)
    assert(phone.openThread('unknown'), 'the withheld number should appear after June')
    assert(phone.state.threadChoices.length === 2, 'unknown thread should branch')
    phone.choose(0)
    assert(phone.state.contacts.some(c => c.name === 'Hollis Penn'), 'unknown number should reveal Hollis Penn')
    phone.missionResult('heist', 'complete')
    tick(phone, 9)
    assert(phone.state.screen === 'incoming' && phone.state.incoming?.contact.name === 'Hollis Penn', 'epilogue should call from the trusted ally')
    phone.answer()
    phone.choose(0)
    phone.advance()
    assert(phone.state.story.complete, 'epilogue should close the story')
    assert(phone.state.story.chapter === 4, 'epilogue should reach chapter 4')
    assert(phone.storyObjective === null, 'epilogue should clear the objective')
    const restored = new Phone({ storage })
    assert(restored.state.story.complete, 'save should survive a reload')
    assert(restored.state.contacts.some(c => c.name === 'Hollis Penn'), 'save should preserve the reveal')
    assert(restored.state.threads.length >= 3, 'save should preserve message threads')
  })

  test('unread counts clear when a thread opens', () => {
    const phone = new Phone({ storage: new MemoryStorage(), introDelay: 0 })
    tick(phone, .25)
    phone.answer()
    phone.choose(0)
    phone.advance()
    tick(phone, 8.5)
    assert(phone.state.unread > 0, 'staged thread should be unread while the phone is elsewhere')
    const before = phone.state.unread
    phone.openThread('maren')
    assert(phone.state.unread < before, 'opening a thread should clear its unread count')
  })

  test('outbound check-in calls connect and leave a note', () => {
    const phone = new Phone({ storage: new MemoryStorage(), introDelay: 60 })
    phone.open('contacts')
    assert(phone.callContact('rae'), 'a callable contact should connect')
    assert(phone.state.screen === 'call' && phone.state.call?.contact.id === 'rae', 'call screen should show Rae')
    assert(phone.state.call?.choices.length === 0, 'check-in call should not invent choices')
    phone.advance()
    assert(phone.state.screen === 'contacts', 'ending a check-in should return to the contact list')
    assert(phone.state.threads.some(t => t.id === 'rae'), 'check-in should leave a thread note')
  })

  test('nearby contacts are tagged and validated', () => {
    const phone = new Phone({ storage: new MemoryStorage(), introDelay: 60 })
    phone.setNearby(['maren', 'not-a-contact'])
    assert(phone.state.contacts.find(c => c.id === 'maren')?.nearby === true, 'Maren should be tagged nearby')
    assert(!phone.state.contacts.some(c => (c.id as string) === 'not-a-contact'), 'unknown ids should be dropped')
    phone.setNearby(['rae'])
    assert(phone.state.contacts.find(c => c.id === 'maren')?.nearby === false, 'stale nearby tags should clear')
    assert(phone.state.contacts.find(c => c.id === 'rae')?.nearby === true, 'Rae should be tagged')
  })

  test('a ring survives a save and reload', () => {
    const storage = new MemoryStorage()
    const phone = new Phone({ storage, introDelay: 1 })
    tick(phone, 1)
    assert(phone.state.screen === 'incoming', 'phone should be ringing before save')
    phone.persist()
    const restored = new Phone({ storage })
    assert(restored.state.screen === 'incoming', 'reload should restore the ring')
    assert(restored.state.incoming?.contact.id === 'maren', 'reload should keep the caller')
  })


  test('a saved mid-call reload stays hidden until the player opens it', () => {
    const storage = new MemoryStorage()
    const phone = new Phone({ storage, introDelay: 1 })
    tick(phone, 1)
    phone.open()
    phone.answer()
    assert(phone.state.screen === 'call', 'call should be live before save')
    const node = phone.save().call?.node
    phone.persist()
    const restored = new Phone({ storage })
    assert(restored.state.screen === 'closed', 'restored call must not steal the main screen')
    assert(restored.state.call?.contact.id === 'maren', 'restored call should be preserved internally')
    assert(restored.busy === false, 'background call must not report blocking')
    restored.open()
    assert(restored.state.screen === 'call', 'opening the phone should resume the call')
    assert(restored.save().call?.node === node, 'resuming should keep the dialogue node')
    restored.choose(0)
    restored.advance()
    assert(restored.state.story.chapter === 1, 'resumed call should still complete the story beat')
  })

  test('a saved ring reload is alert-only until opened', () => {
    const storage = new MemoryStorage()
    const phone = new Phone({ storage, introDelay: 1 })
    tick(phone, 1)
    phone.persist()
    const restored = new Phone({ storage })
    assert(restored.state.screen === 'incoming', 'restored ring should be an alert')
    assert(restored.isOpen === false, 'restored ring must not open the phone')
    assert(restored.busy === false, 'alert-only ring must not report blocking')
    assert(restored.answer(), 'a restored ring should still answer')
    assert(restored.state.screen === 'call', 'answering a restored ring should open the call')
  })


  test('a contract landing during a ring still schedules its follow-up call', () => {
    const phone = new Phone({ storage: new MemoryStorage(), introDelay: 1 })
    tick(phone, 1)
    assert(phone.state.screen === 'incoming', 'intro should be ringing')
    phone.missionResult('delivery', 'complete')
    phone.open()
    phone.answer()
    phone.choose(0)
    phone.advance()
    tick(phone, 12)
    assert(phone.state.screen === 'incoming' && phone.state.incoming?.contact.id === 'tobias', 'Tobias should still call after the intro')
  })

  test('malformed saves fall back to a clean phone', () => {
    const storage = new MemoryStorage()
    storage.setItem(phoneSaveKey, '{not json')
    const phone = new Phone({ storage, introDelay: 999 })
    assert(phone.state.screen === 'closed', 'bad save should not open the phone')
    assert(phone.state.story.chapter === 0, 'bad save should reset the story')
    assert(phone.state.contacts.length === 4, 'unlocked contacts should reset to the core four')
  })

  return results
}
