import type {Camera} from 'three'
import {Companion} from '../../entities/companion'
import {campaignLeadLooks as leadLooks} from '../../entities/leadLooks'
import type {Models} from '../../entities/models'
import {STORY_ACTS, VEHICLE_KINDS} from '../../core/crewPresets'
import type {StoryAct, StoryPose as CrewPose, StorySnapshot} from '../../online/protocol'
import {DetourPanel} from '../../ui/detour'
import type {FieldAppMessage} from '../../ui/phone'
import {DetourBarriers} from '../../world/detourBarriers'
import {FestivalDressing} from '../../world/detourFestival'
import type {DetourGame, GroundPose} from './bridge'
import {DetourCampaign} from './campaign'
import {DetourCinematics} from './cinematics'
import {DETOUR_DIALOGUE, DETOUR_INTRO, DETOUR_MEET_UP_TALK, DETOUR_NAMES, DETOUR_PHONE_CALL_STEPS, DETOUR_STORY_TEXTS} from './dialogue'
import {selectChapterHooks} from './chapterHooks'
import {decodeDetourSnapshot, encodeDetourSnapshot} from './net'
import {DETOUR_STAFF_ZONES} from './places'
import {freshDetour, missionsFor} from './save'
import type {DetourStoryId} from './storyCatalog'
import type {DetourActor, DetourDialogueView, DetourEvent, DetourState, DetourView, LeadId} from './types'
import {DetourVoices, detourVoiceCueId} from './voices'

const otherLead = (lead: LeadId): LeadId => lead === 'raul' ? 'samantha' : 'raul'
const nameOf = (lead: LeadId) => lead === 'raul' ? 'Raul' : 'Samantha'
const storyCalls = [
  {mission: 0, step: 'answer-organizer', sender: DETOUR_NAMES.organizer, text: 'Nora explains what is in the case and asks Raul to hold on to it.'},
  {mission: 1, step: 'call-raul', sender: DETOUR_NAMES.raul, text: 'Samantha checks in with Raul and shares what she learned at the desk.'},
  {mission: 7, step: 'get-eli-offer', sender: DETOUR_NAMES.eli, text: 'Eli asks for a quiet handoff before the board meeting.'},
] as const

export class DetourRuntime {
  readonly barriers: DetourBarriers
  readonly cinematics: DetourCinematics
  private readonly voices: DetourVoices
  private readonly dressing: FestivalDressing
  private readonly panel = new DetourPanel()
  private readonly companion = new Companion(leadLooks.samantha)
  private campaign: DetourCampaign | null = null
  private keptSave: unknown
  private crew: 'host' | 'guest' | null = null
  private peerLead: LeadId | null = null
  private guestRun = -1
  private guestReturn: DetourActor | null = null
  private transient = false
  private crewWheelVisible = false
  private previousDamage = 0
  private foodCooldown = 0
  private guestSendIn = 0
  private tail: GroundPose | null = null
  private tailTrail: GroundPose[] = []
  private escort: GroundPose | null = null
  private paintedLead: LeadId | null = null
  private introIndex: number | null = null
  private phonePage: 'overview' | 'messages' = 'overview'
  legacyHealth: number | undefined

  constructor(private readonly game: DetourGame) {
    this.barriers = new DetourBarriers(game.graph, game.physics, game.map, game.ground)
    this.dressing = new FestivalDressing(game.software, game.ground, game.map)
    this.cinematics = new DetourCinematics(game.ground, game.map)
    this.voices = new DetourVoices({recorded: game.recordedVoice, enabled: game.storyVoiceEnabled()})
    this.panel.onCancel = () => this.closeDialog()
    if (game.verify) Object.assign(window, {__detour: {
      state: () => this.debug(),
      fixture: (mission: number, step?: string | number, values?: Partial<DetourState>) => this.fixture(mission, step, values),
      drive: (x: number, z: number, yaw = 0, speed = 0) => game.verifyDrive(x, z, yaw, speed),
    }})
  }

  get lead(): LeadId | null {
    return this.campaign?.state.mode === 'on' ? this.campaign.controlledLead : null
  }

  get vehicleName() { return this.campaign?.state.van.kind === 'van' ? 'Maya’s van' : 'Maya’s loaner' }
  get checkpointName() { return this.lead && this.campaign?.state.running && this.crew !== 'guest' ? this.campaign.mission?.title : undefined }
  setVoiceEnabled(enabled: boolean) { this.voices.setEnabled(enabled) }

  save() {
    if (!this.campaign || this.campaign.state.story !== 'detour' || this.transient) return this.keptSave
    const state = this.campaign.save()
    return this.introIndex === null ? state : {...state, introPending: true}
  }

  open(raw: unknown, id: DetourStoryId, resume: boolean, recovery?: StorySnapshot, hosted = false, intro = false) {
    const health = this.legacyHealth ?? this.game.actor().health
    this.reset()
    this.keptSave = raw
    this.legacyHealth = health
    this.crew = hosted ? 'host' : null
    this.transient = !!recovery || id !== 'detour'
    if (recovery) {
      const current = freshDetour(id,this.game.map), progress = decodeDetourSnapshot(recovery), actor = this.game.actor()
      Object.assign(current.leads[progress.active], {x:actor.x,z:actor.z,yaw:actor.yaw??0,health:actor.health??100})
      this.campaign = new DetourCampaign({...current,...progress,mode:'on',van:{...current.van,...progress.van}},id,this.game.map)
    } else this.campaign = new DetourCampaign(resume ? raw : undefined, id, this.game.map)
    this.apply(this.campaign.start(this.actor()))
    this.restoreVehicle()
    this.refreshLead(true)
    this.syncWorld()
    const pendingIntro = resume && (raw as {introPending?: unknown} | null)?.introPending === true
    const state = this.campaign.state
    if (this.game.presentation && !hosted && !recovery && id === 'detour' && state.mission === 0 && state.step === 0 && (intro || pendingIntro)) {
      this.introIndex = 0
      this.cinematics.beginIntro()
      this.introBeat()
    }
    this.game.save()
  }

  reset() {
    this.campaign = null
    this.keptSave = undefined
    this.crew = null
    this.peerLead = null
    this.guestRun = -1
    this.guestReturn = null
    this.transient = false
    this.legacyHealth = undefined
    this.paintedLead = null
    this.introIndex = null
    this.phonePage = 'overview'
    this.tail = this.escort = null
    this.tailTrail = []
    this.foodCooldown = this.guestSendIn = 0
    this.clearPanel()
    this.game.clearVehicle()
    this.barriers.sync(null)
    this.game.appearance(null)
  }

  private actor(): DetourActor {
    const actor = this.game.actor()
    return {
      ...actor, lead: this.lead ?? undefined,
      staffZone: (this.game.map?.staffZones ?? DETOUR_STAFF_ZONES).some(zone => Math.hypot(zone.x - actor.x, zone.z - actor.z) <= zone.radius),
      tailDistance: this.tail ? Math.hypot(actor.x - this.tail.x, actor.z - this.tail.z) : undefined,
    }
  }

  private refreshLead(place = false) {
    const lead = this.lead
    if (!lead || !this.campaign) return
    const changed = lead !== this.paintedLead
    if (changed) {
      this.paintedLead = lead
      this.game.appearance(leadLooks[lead])
      this.companion.setLook(leadLooks[otherLead(lead)])
      const idle = this.campaign.state.leads[otherLead(lead)]
      this.companion.place({...idle, y: this.game.ground(idle.x, idle.z)})
    }
    if (place) this.game.place(this.campaign.state.leads[lead])
    const idle = this.campaign.state.leads[otherLead(lead)]
    if (this.game.car.active && idle.inVan && !this.peerLead && this.game.actor().vehicle !== 'van' && this.game.actor().vehicle !== 'loaner') {
      this.game.car.occupied = true
    }
  }

  private restoreVehicle() {
    const van = this.campaign?.state.van
    if (van && van.kind !== 'none' && !this.game.car.active) {
      this.previousDamage = van.kind === 'van' ? 100 - van.condition : 0
      this.game.spawnVehicle(van.kind, van, this.previousDamage)
    }
  }

  syncWorld(suspended = false) {
    const data = this.campaign?.state
    const day = data?.mode === 'on' ? data.day : null
    const running = data?.story === 'detour' && data.running
    const changed = this.barriers.sync(day, {
      suspended,
      trailClosed: !!running && data.mission === 5,
      cartClosed: !!running && data.mission === 4 && !data.flags.includes('loanVerified'),
    })
    if (changed && day && !suspended) this.game.clearRoadClosures((x,z,yaw) => this.barriers.exitPoint(x,z,yaw))
  }

  blocks(x: number, z: number, toX: number, toZ: number, radius: number) {
    return this.barriers.castCircle(x,z,toX,toZ,radius) < 1 || this.barriers.resolve(toX,toZ,radius).hit
  }

  tick(dt: number, suspended: boolean) {
    const c = this.campaign
    if (!c || !this.lead || suspended) return
    const actor = this.actor(), view = c.view(actor)
    this.tickScene(dt, actor, view)
    if (this.crew === 'guest') {
      this.guestSendIn = Math.max(0, this.guestSendIn - dt)
      if (!this.guestSendIn && view.target && (view.kind === 'goto' || view.kind === 'drive' || view.kind === 'walk') &&
        Math.hypot(actor.x-view.target.x, actor.z-view.target.z) <= view.target.radius) {
        this.game.sendStoryAct('arrive', view.stepCode)
        this.guestSendIn = .38
      }
      return
    }
    const car = this.game.car
    if (car.active&&!this.peerLead) c.trackVan(car.x,car.z,car.yaw)
    if (car.active && c.state.van.kind === 'van') {
      const delta = car.damage - this.previousDamage
      this.previousDamage = car.damage
      if (delta > 0) this.apply(c.onVanDamage(delta))
    }
    this.apply(c.update(dt, this.actor()))
    this.foodCooldown = Math.max(0, this.foodCooldown - dt)
    if (!actor.vehicle && this.dressing.nearFood(actor.x, actor.z)) this.foodStop()
  }

  private tickScene(dt: number, actor: DetourActor, view: DetourView) {
    const c = this.campaign!
    if (!this.peerLead && this.crew !== 'guest') {
      const roadVehicle = actor.vehicle && actor.vehicle !== 'bike'
      this.companion.update(dt, {x:actor.x, z:actor.z, y:this.game.ground(actor.x,actor.z), yaw:actor.yaw??0}, {
        follow:c.state.companion==='follow', vehicle:roadVehicle ? {x:actor.x,z:actor.z,yaw:actor.yaw??0} : null,
        moveCircle:(x,z,toX,toZ,radius) => {
          const p=this.barriers.moveCircle(x,z,toX,toZ,radius)
          return this.game.move(x,z,p.x,p.z,radius)
        }, groundHeight:this.game.ground,
      })
      const pose=this.companion.pose
      c.trackCompanion(pose.x,pose.z,pose.yaw,this.companion.riding&&(actor.vehicle==='van'||actor.vehicle==='loaner'))
    }
    if (view.tail && actor.vehicle) {
      const yaw=actor.yaw??0
      this.tail??={x:actor.x-Math.sin(yaw)*17,z:actor.z-Math.cos(yaw)*17,yaw}
      const sample=this.tailTrail.at(-1)
      if (!sample || Math.hypot(sample.x-actor.x,sample.z-actor.z)>2.8) this.tailTrail.push({x:actor.x,z:actor.z,yaw})
      if (this.tailTrail.length>24) this.tailTrail.shift()
      this.follow('tail',this.tail,this.tailTrail[0]??actor,dt,view.tail.gap,26)
      if (this.tailTrail.length>1&&Math.hypot(this.tailTrail[0].x-this.tail.x,this.tailTrail[0].z-this.tail.z)<4) this.tailTrail.shift()
    }else{this.tail=null;this.tailTrail=[]}
    if (view.escort){
      this.escort??={x:actor.x+2,z:actor.z,yaw:actor.yaw??0}
      this.follow('escort',this.escort,actor,dt,2.4,6.4)
    }else this.escort=null
  }

  private follow(kind: 'tail' | 'escort', pose: GroundPose, target: {x: number; z: number},
    dt: number, distance: number, speed: number) {
    const x=target.x-pose.x,z=target.z-pose.z,remaining=Math.hypot(x,z)
    const travel=Math.min(remaining-distance,dt*speed)
    if (travel<=.0001) return
    const step=travel/remaining
    const proposed={x:pose.x+x*step,z:pose.z+z*step,yaw:Math.atan2(x,z)}
    const next=this.game.moveSupportingActor?.(kind,pose,proposed)??proposed
    Object.assign(pose,next)
  }

  hud() {
    if(!this.lead)return null
    const actor=this.actor(), view=this.campaign!.view(actor)
    if(view.prompt&&view.target&&(view.kind==='start'||view.kind==='talk')) {
      const {x,z,radius}=view.target
      const tooFar=Math.hypot(actor.x-x,actor.z-z)>radius
      if(tooFar||(view.kind==='talk'&&actor.vehicle))return {...view,prompt:''}
    }
    return view
  }

  interact() {
    const c = this.campaign, view = this.hud()
    if (!c || !view?.prompt) return false
    if (view.dialogue&&!this.panel.open){this.dialogue(view.dialogue);return true}
    if (this.crew === 'guest') return this.game.sendStoryAct(view.kind==='talk'?'talk':'ready',view.stepCode)
    const events = c.interact(this.actor())
    if (!events.length) return false
    this.apply(events)
    this.game.save()
    return true
  }

  switchLead() {
    const c = this.campaign, view = this.hud()
    if (!c || !view) return
    if (this.crew==='guest') {
      if (view.kind==='switch'&&view.canSwitch) this.game.sendStoryAct('ready',view.stepCode)
      else this.game.toast('Your crew partner is playing the other lead')
      return
    }
    if (this.peerLead&&!(view.kind==='switch'&&view.canSwitch)) {this.game.toast('Your crew partner is playing the other lead');return}
    this.apply(c.switchLead(this.actor()))
    this.game.save()
  }

  meetUp() {
    if (this.crew==='guest' || this.peerLead) {this.game.toast('Use quick chat to meet your crew partner');return}
    if (!this.campaign) return
    this.apply(this.campaign.meetUp())
    this.game.save()
  }

  foodStop() {
    if (!this.campaign || this.campaign.state.companion!=='follow' || this.foodCooldown > 0) return
    this.foodCooldown=35
    const index=Math.min(this.campaign.state.completed.length, DETOUR_MEET_UP_TALK.length-1)
    this.game.toast(DETOUR_MEET_UP_TALK[index])
  }

  crewWheel() {
    const view = this.hud()
    if (this.game.presentation && !view?.switchUnlocked && !view?.canSwitch) return
    const forcedSwitch = view?.kind === 'switch' && view.canSwitch
    const switchUnavailable = !view?.canSwitch || (!!this.crew && !!this.peerLead && !forcedSwitch) || (this.crew === 'guest' && !forcedSwitch)
    const meetUnavailable = !view?.switchUnlocked || !!this.campaign?.state.running || this.crew === 'guest' || !!this.peerLead
    this.crewWheelVisible=true
    this.game.modal(true)
    this.panel.show('Crew', this.lead ? `Playing as ${nameOf(this.lead)}` : '', ['Switch','Meet Up','Back'], index=>{
      this.clearPanel()
      if (index===0) this.switchLead()
      if (index===1) this.meetUp()
    }, true, this.game.presentation ? {disabled:[switchUnavailable,meetUnavailable]} : undefined)
  }
  confirmCrew() { if (this.crewWheelVisible && !this.game.presentation) this.panel.confirm() }

  private clearPanel(lock = false) {
    this.voices.stop()
    this.cinematics.end()
    if (!this.panel.open) return
    this.crewWheelVisible=false
    this.panel.hide()
    this.game.modal(false, lock)
  }

  private introBeat() {
    const index = this.introIndex!
    const line = DETOUR_INTRO[index]
    const speak = () => this.voices.speak({...line,id:`intro-${index + 1}`})
    const last = index === DETOUR_INTRO.length - 1
    if (!last) this.game.prefetchVoice?.(`intro-${index + 2}`)
    this.cinematics.setBeat(index, line.speaker, line.shot)
    this.game.modal(true)
    this.panel.show(line.speaker, line.text, [last ? 'Play Last Pickup' : 'Continue', 'Skip intro'], choice => {
      if (last || choice === 1) this.finishIntro(true)
      else {
        this.introIndex = index + 1
        this.introBeat()
      }
    }, false, {kind:'intro', kicker:'The Bentonville Detour · Friday night', meta:`${index + 1} / ${DETOUR_INTRO.length}`,
      replay:this.voices.canReplay?speak:undefined})
    speak()
  }

  private finishIntro(lock: boolean) {
    this.introIndex = null
    this.clearPanel(lock)
    this.game.save()
  }

  closeDialog() {
    if (this.introIndex !== null) this.finishIntro(false)
    else this.clearPanel()
  }
  recover() { if(this.lead&&this.crew!=='guest'){this.apply(this.campaign!.onRespawn());this.game.save()} }

  private dialogue(line: DetourDialogueView) {
    const choices=line.options.length?line.options:['Continue']
    const view = this.hud()
    const cinematic = this.game.presentation && this.crew === null
    const caller = view && DETOUR_PHONE_CALL_STEPS[view.stepId]
    if (cinematic) this.cinematics.beginDialogue({speaker:line.speaker, actor:this.actor(), target:caller?null:view?.target,
      shop:view?.stepId==='borrow-van'})
    this.game.modal(true)
    this.panel.show(line.speaker,line.text,choices,index=>{
      const view=this.hud()
      if (this.crew==='guest') {
        if (view) this.game.sendStoryAct('choose',view.stepCode,index)
        return
      }
      this.apply(this.campaign?.choose(index,this.actor())??[])
      this.game.save()
    }, false, this.game.presentation ? {kind:cinematic?'scene':undefined, kicker:caller ? `Call · ${caller}` : view?.missionName,
      replay:this.voices.canReplay?()=>this.voices.speak(line):undefined} : undefined)
    if (this.game.presentation) {
      this.voices.speak(line)
      const next = nextDialogueLine(line)
      if (next) this.game.prefetchVoice?.(detourVoiceCueId(next))
    }
  }

  private missionResult(event: Extract<DetourEvent, {type:'result'}>, events: readonly DetourEvent[]) {
    this.game.save()
    const state = this.campaign?.state
    if (!this.game.presentation || this.crew || state?.story !== 'detour') return
    const mission = missionsFor(state.story)[event.mission]
    const payout = events.find(item => item.type === 'cash' && item.mission === event.mission)
    if (!mission) return
    const summary = event.mission === 2 ? 'Raul and Samantha can now switch leads and meet up between missions.' :
      event.ending === 'bill' ? 'Walking distance. Maya left a repair bill by the shop door.' :
      event.ending ? 'Walking distance. Maya left the keys ready for the next run.' :
      'Check the story app or follow the marker for your next mission.'
    const places = event.mission === 8 ? selectChapterHooks(state).map(hook => hook.place).join(', ') : ''
    this.game.modal(true)
    this.panel.show(mission.title, places ? `${summary} New clues point to ${places}. Open the journal to read them.` : summary, ['Continue'], () => this.clearPanel(true), false, {
      kind:'result', kicker:'Mission complete', meta:payout?.type === 'cash' ? `+$${payout.amount.toLocaleString('en-US')}` : undefined,
    })
  }

  private apply(events: readonly DetourEvent[]) {
    if (!events.length) return
    for (const event of events) {
      switch (event.type) {
        case 'toast': this.game.toast(event.text); break
        case 'dialogue': this.dialogue(event); break
        case 'dialogueClosed': this.clearPanel(); break
        case 'cash': this.game.pay(event.amount); break
        case 'teleport':
          if(event.lead===this.lead)this.game.place(event)
          else if(!this.peerLead&&this.crew!=='guest')this.companion.place({...event,y:this.game.ground(event.x,event.z)})
          break
        case 'spawnVehicle': {
          this.previousDamage=event.vehicle==='van'?100-(this.campaign?.state.van.condition??100):0
          this.game.spawnVehicle(event.vehicle,event,this.previousDamage)
          break
        }
        case 'removeVehicle': this.game.clearVehicle(); break
        case 'hour': this.game.hour(event.hour); break
        case 'ring':
          if (this.game.presentation && !this.crew) this.game.ring()
          this.game.toast(`${event.speaker} · ${event.text}`)
          break
        case 'closures': this.syncWorld(); break
        case 'result': this.missionResult(event, events); break
        case 'lead': this.refreshLead(); break
        case 'companion': if(event.following)this.foodCooldown=0; break
      }
    }
    this.refreshLead()
  }

  private phoneMessages(state: DetourState): FieldAppMessage[] {
    const messages: FieldAppMessage[] = []
    const missions = missionsFor(state.story)
    for (const text of DETOUR_STORY_TEXTS) {
      if (text.after > state.completed.length) break
      messages.push({id:`text-${text.after}`,kind:'text',sender:text.from,text:text.text,label:`To ${text.to}`})
      const call = storyCalls.find(item => item.mission === text.after)
      const answered = call && (state.completed.includes(call.mission) || state.mission === call.mission &&
        state.step > (missions[call.mission]?.steps.findIndex(step => step.id === call.step) ?? Infinity))
      if (answered) messages.push({id:call.step,kind:'call',sender:call.sender,text:call.text,label:'Call history'})
    }
    return messages.reverse()
  }

  phoneView() {
    const c=this.campaign, view=this.hud()
    if (!c || !view) return {headline:'The Bentonville Detour',lines:['Return to the festival weekend.'],choices:[{id:'continue',label:'Open story'}]}
    const {companion,trust,recognition,van,day}=c.state
    const inbox = this.game.presentation && c.state.story === 'detour' && !this.crew
    if (inbox && this.phonePage === 'messages') return {page:'messages',headline:'Calls & texts',lines:[],messages:this.phoneMessages(c.state),choices:[{id:'overview',label:'Back to story'}]}
    return {page:inbox?'overview':undefined,headline:view.missionName||'The Bentonville Detour',lines:[view.objective,`${nameOf(this.lead!)} · Maya’s trust ${Math.round(trust)} · Recognition ${Math.round(recognition)}`,`Van condition ${Math.round(van.condition)}%`],choices:[
      ...(inbox?[{id:'messages',label:'Calls & texts'}]:[]),
      ...(view.kind==='start'&&this.crew!=='guest'?[{id:'next',label:'Start next mission'}]:[]),
      ...(view.target?[{id:'map',label:'Mark objective'}]:[]),
      {id:'switch',label:'Switch',disabled:!view.canSwitch||!!this.peerLead||this.crew==='guest'},
      {id:'meet',label:companion==='follow'?'Split up':'Meet Up',disabled:!view.switchUnlocked||!!this.peerLead||this.crew==='guest'},
      ...(day!=='fri'&&this.crew!=='guest'?[{id:'check-in',label:'Check in with Maya'}]:[]),
      ...(this.crew===null?[{id:'leave',label:'Return to free play'}]:[]),
    ]}
  }

  phoneAct(id: string) {
    const c=this.campaign, view=this.hud()
    if (!c||!view) return
    if (id==='messages'||id==='overview') {this.phonePage=id;return}
    if (id==='map'&&view.target) this.game.waypoint(view.target.x,view.target.z,view.missionName)
    if (id==='next'&&this.crew!=='guest') this.apply(c.startMission(this.actor()))
    if (id==='switch') this.switchLead()
    if (id==='meet') this.meetUp()
    if (id==='check-in'&&this.crew!=='guest') this.apply(c.checkIn())
    if (id==='leave'&&this.crew===null) {
      c.stop()
      this.keptSave=c.save()
      this.game.clearVehicle()
      this.barriers.sync(null)
      this.game.appearance(null)
      const actor=this.game.actor()
      this.game.place({x:actor.x,z:actor.z,yaw:actor.yaw??0,health:this.legacyHealth})
      this.legacyHealth=undefined
    }
    this.game.save()
  }

  draw(models: Models, camera: Camera, visible: (x:number,z:number)=>boolean, elapsed: number, alpha: number, framed: boolean) {
    const c=this.campaign, lead=this.lead
    if (!c||!lead) return
    const view=this.hud()
    const staged=framed&&this.cinematics.stagesCast
    this.dressing.draw(models,camera,c.state.day,{
      elapsed,barriers:this.barriers.boxes,tail:this.tail??undefined,escort:this.escort??undefined,
      objective:view?.npc&&view.target&&(!this.game.presentation||!DETOUR_PHONE_CALL_STEPS[view.stepId])&&!staged?
        {x:view.target.x+.6,z:view.target.z-.65,name:view.npc}:undefined,
    })
    if (staged) {this.cinematics.draw(models,this.game.companionShadow);return}
    const idle=c.state.leads[otherLead(lead)], pose=this.companion.pose
    if(!this.peerLead&&this.crew!=='guest'&&!idle.inVan&&!this.companion.riding&&visible(pose.x,pose.z)){
      this.companion.draw(models,alpha)
      this.game.companionShadow(pose.x,pose.y,pose.z,pose.yaw)
    }
  }

  crewSnapshot() {
    return this.crew==='host'&&this.lead ? encodeDetourSnapshot(this.campaign!.snapshot()) : null
  }

  mirror(s: StorySnapshot, lead: LeadId, raw?: unknown) {
    const payload=decodeDetourSnapshot(s)
    const entering=this.crew!=='guest'||this.guestRun!==s.run
    const prev=entering?null:this.campaign?.state.mission
    if(entering){
      const prior=this.save()??raw, actor=this.guestReturn??this.game.actor(), health=this.legacyHealth??actor.health
      this.reset(); this.keptSave=prior; this.legacyHealth=health; this.guestReturn=actor
      this.campaign=new DetourCampaign(undefined,payload.story,this.game.map)
      this.crew='guest'; this.guestRun=s.run; this.transient=true
    }
    const c=this.campaign!
    this.apply(c.fromSnapshot(payload,this.actor(),lead))
    this.restoreVehicle()
    this.refreshLead(entering)
    this.syncWorld()
    if (prev!==null&&prev!==undefined&&s.mi===prev+1) this.guestReward(payload.story,prev)
  }

  private guestReward(story: DetourStoryId, mission: number) {
    const key=`bta6ix.crew-reward.${story}.${mission}`
    const reward=missionsFor(story)[mission]?.reward
    if(!reward)return
    try {
      if(localStorage.getItem(key))return
      localStorage.setItem(key,'1')
      this.game.pay(reward)
      this.game.save()
    } catch { /* A transient guest run still works if browser storage is unavailable. */ }
  }

  peer(lead: LeadId | null, pose?: CrewPose) {
    if (this.crew!=='host'||!this.campaign) return
    const released=this.peerLead
    this.peerLead=lead
    if (!lead&&pose&&released) {
      const idle=this.campaign.state.leads[released]
      Object.assign(idle,{x:pose.x,z:pose.z,inVan:false})
      this.companion.place({...idle,y:this.game.ground(idle.x,idle.z)})
    }
    this.apply(this.campaign.setGuestLead(lead,this.actor()))
  }

  remoteAct(lead: LeadId, act: StoryAct, pose: CrewPose | null) {
    const c=this.campaign
    if (this.crew!=='host'||!c||lead!==this.peerLead) return
    const kind=STORY_ACTS[act.a]
    if (kind==='seat'||kind==='release') return
    const local=c.state.leads[lead], vehicle=pose?VEHICLE_KINDS[pose.k]:''
    const actor:DetourActor&{lead:LeadId}={lead,x:pose?.x??local.x,z:pose?.z??local.z,
      vehicle:vehicle==='Wagon'?'van':vehicle==='Courier'&&c.state.van.kind==='loaner'?'loaner':vehicle==='Bike'?'bike':vehicle?'other':null}
    if (act.mi!==c.state.mission||act.st!==c.view(actor).stepCode||(!pose&&(kind==='arrive'||kind==='talk'))) return
    this.apply(c.applyIntent(actor,{kind,choice:act.c}))
    this.game.save()
  }

  endCrew() {
    if (this.crew==='host'&&this.campaign?.state.story==='detour') { this.peer(null);this.crew=null;return }
    if (!this.crew) return
    const raw=this.keptSave, returnTo=this.guestReturn, health=this.legacyHealth
    const active=(raw as Partial<DetourState>|null|undefined)?.mode==='on'
    this.reset()
    this.keptSave=raw
    if(active){this.legacyHealth=health;this.open(raw,'detour',true)}
    else if(returnTo)this.game.place({x:returnTo.x,z:returnTo.z,yaw:returnTo.yaw??0,health:returnTo.health})
  }

  private debug() {
    const c=this.campaign
    return c ? {...c.save(),view:this.hud(),closures:this.barriers.boxes,draws:this.game.drawCount(),peerLead:this.peerLead} : null
  }

  private fixture(mission: number, step?: string | number, values?: Partial<DetourState>) {
    if(this.campaign?.state.story!=='detour')this.open(freshDetour('detour',this.game.map),'detour',true)
    if (this.introIndex !== null) this.finishIntro(false)
    const c=this.campaign!, stepId=typeof step==='number'?missionsFor('detour')[mission]?.steps[step]?.id:step
    this.previousDamage=0
    this.game.clearVehicle()
    this.apply(c.fixture(mission,stepId,{completed:Array.from({length:mission},(_,i)=>i),...values}))
    this.restoreVehicle()
    this.refreshLead(true)
    this.syncWorld()
    this.game.save()
  }
}

export function createDetour(game: DetourGame) { return new DetourRuntime(game) }

/** The authored line after this one in its conversation, if any (to load its recording early). */
function nextDialogueLine(line: {speaker: string; text: string}) {
  for (const nodes of Object.values(DETOUR_DIALOGUE)) {
    const index = nodes.findIndex(node => node.speaker === line.speaker && node.text === line.text)
    if (index >= 0) return nodes[index + 1]
  }
  return undefined
}
