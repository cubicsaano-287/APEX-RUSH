import { getEnvironment } from '../environments'
import { formatNumber, getSave, levelInfo } from '../menu/save'
import { VEHICLE_DEFINITIONS, getVehicleDefinition } from '../vehicles/definitions'
import {
  CAREER_CHAMPIONSHIPS,
  CAREER_REWARDS,
  CAREER_TIERS,
  championshipLaps,
  CAREER_TIER_ORDER,
  TIER_NAMES,
  championshipsForTier,
  disciplineName,
  formatLapMs,
  getChampionship,
  getEvent,
  pointsForPosition,
  raceTypeLabel,
  tierIndex,
} from './catalog'
import { ordinal } from './ResultsOverlay'
import {
  nextUnlockInfo,
  roundUnlockStatus,
  tierProgress,
  vehicleMeetsChampionship,
  vehicleRequirementText,
} from './requirements'
import {
  getChampionshipBonus,
  getChampionshipStandings,
  getEventEntryStatus,
  getPositionReward,
  isObjectiveEarned,
  prepareCareerRace,
} from './store'
import { REPLAY_REWARD_MULTIPLIER } from './catalog'
import type { CareerTier, GameLaunch } from './types'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface CareerScreenCallbacks {
  /** Called after the entry checks pass. MainMenu shows the loading screen and starts the race. */
  startRace: (launch: GameLaunch) => void | Promise<void>
  /** Called when the player closes the career overlay. */
  onClose: () => void
  /** Close the overlay and open the garage (optionally previewing a vehicle). */
  onOpenGarage?: (vehicleId?: string) => void
  /** Optional UI sound cue. */
  cue?: (sound: 'confirm' | 'back' | 'click' | 'navigate') => void
}

/**
 * Career Mode overlay: tiers, championships, rounds, event requirements,
 * eligible vehicle selection, objectives, rewards and championship standings.
 * All state comes from the existing save; every entry passes through
 * getEventEntryStatus and prepareCareerRace before a race can start.
 */
export class CareerScreen {
  private readonly root: HTMLDivElement
  private readonly callbacks: CareerScreenCallbacks
  private openState = false
  private suspended = false
  private launching = false
  private viewTier: CareerTier = 'D'
  private selectedChampionshipId = ''
  private selectedEventId = ''
  private vehicleChoice: string | null = null
  private notice = ''

  constructor(parent: HTMLElement, callbacks: CareerScreenCallbacks) {
    this.callbacks = callbacks
    const root = document.createElement('div')
    root.id = 'career-screen'
    root.className = 'cr-root'
    root.hidden = true
    parent.appendChild(root)
    this.root = root
    this.root.addEventListener('click', this.onClick)
    window.addEventListener('keydown', this.onKeyDown)
  }

  get isOpen(): boolean {
    return this.openState
  }

  /** Open the career overlay at a championship/event (defaults to the saved position). */
  open(opts: { championshipId?: string; eventId?: string } = {}): void {
    const save = getSave()
    const career = save.career
    const savedChamp = getChampionship(career.lastChampionshipId)
    const savedIsOpen = !!savedChamp && !career.championships[savedChamp.id]?.completed && career.unlockedChampionships.includes(savedChamp.id)
    const openInCurrentTier = CAREER_CHAMPIONSHIPS.find(
      (c) => c.tier === career.tier && career.unlockedChampionships.includes(c.id) && !career.championships[c.id]?.completed,
    )
    const anyOpen = CAREER_CHAMPIONSHIPS.find(
      (c) => career.unlockedChampionships.includes(c.id) && !career.championships[c.id]?.completed,
    )
    // Explicit target first, then a running series. After a title (or when the
    // saved series is finished) the screen moves to the current tier so the
    // player lands on the next championship instead of an old replay.
    let champ =
      getChampionship(opts.championshipId) ??
      (savedIsOpen ? savedChamp : undefined) ??
      openInCurrentTier ??
      anyOpen ??
      savedChamp ??
      getChampionship(career.unlockedChampionships[0])
    if (!champ) champ = getChampionship('d-coastal-rookie')
    if (!champ) return
    this.selectedChampionshipId = champ.id
    this.viewTier = champ.tier
    const requestedEvent = getEvent(opts.eventId)
    if (requestedEvent && requestedEvent.championshipId === champ.id) {
      this.selectedEventId = requestedEvent.id
    } else if (!opts.championshipId && save.career.lastChampionshipId === champ.id) {
      this.selectedEventId = this.pickEventForChampionship(champ.id, save.career.lastEventId)
    } else {
      this.selectedEventId = this.pickEventForChampionship(champ.id)
    }
    this.vehicleChoice = null
    this.notice = ''
    this.launching = false
    this.suspended = false
    this.openState = true
    this.root.hidden = false
    document.body.classList.add('cr-open')
    this.render()
    this.callbacks.cue?.('confirm')
  }

  /** Hide without firing onClose (used when a race launch starts). */
  suspend(): void {
    this.suspended = true
    this.root.hidden = true
  }

  /** Show again after a failed launch. */
  resume(): void {
    if (!this.openState) return
    this.suspended = false
    this.launching = false
    this.root.hidden = false
    this.render()
  }

  /** Close the overlay and return to the main menu. */
  close(): void {
    if (!this.openState) return
    this.openState = false
    this.suspended = false
    this.launching = false
    this.root.hidden = true
    document.body.classList.remove('cr-open')
    this.callbacks.cue?.('back')
    this.callbacks.onClose()
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    this.root.remove()
  }

  private pickEventForChampionship(championshipId: string, preferredEventId?: string): string {
    const save = getSave()
    const champ = getChampionship(championshipId)
    if (!champ) return ''
    const records = save.career.results
    if (preferredEventId && champ.rounds.some((r) => r.id === preferredEventId)) {
      const rec = records[preferredEventId]
      // Prefer a completed reference only while the championship is still running.
      const preferred = getEvent(preferredEventId)
      if (preferred && (!rec || !save.career.championships[champ.id]?.completed)) {
        return preferredEventId
      }
    }
    const next = champ.rounds.find((r) => !records[r.id] && roundUnlockStatus(save.career, r.id).unlocked)
    if (next) return next.id
    const firstOpen = champ.rounds.find((r) => !records[r.id])
    if (firstOpen) return firstOpen.id
    return champ.rounds[champ.rounds.length - 1]?.id ?? ''
  }

  // -------------------------------------------------------------- events

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState || this.suspended) return
    if (e.key === 'Escape' && !this.launching) {
      e.preventDefault()
      this.close()
    }
  }

  private onClick = (e: MouseEvent): void => {
    if (!this.openState || this.suspended || this.launching) return
    const target = e.target instanceof Element ? e.target : null
    if (!target) return
    const actionEl = target.closest<HTMLElement>('[data-action]')
    if (!actionEl) return
    const action = actionEl.dataset.action
    if (action === 'close') {
      this.close()
      return
    }
    if (action === 'tier') {
      const tier = actionEl.dataset.tier as CareerTier | undefined
      if (tier && CAREER_TIER_ORDER.includes(tier)) {
        this.viewTier = tier
        const first = championshipsForTier(tier)[0]
        if (first) {
          this.selectChampionship(first.id)
          return
        }
      }
      return
    }
    if (action === 'select-championship') {
      const id = actionEl.dataset.championshipId
      if (id) this.selectChampionship(id)
      return
    }
    if (action === 'select-event') {
      const id = actionEl.dataset.eventId
      const event = getEvent(id)
      if (event) {
        this.selectedEventId = event.id
        this.vehicleChoice = null
        this.notice = ''
        this.callbacks.cue?.('click')
        this.render()
      }
      return
    }
    if (action === 'select-vehicle') {
      const id = actionEl.dataset.vehicleId
      if (id) {
        this.vehicleChoice = id
        this.notice = ''
        this.callbacks.cue?.('click')
        this.render()
      }
      return
    }
    if (action === 'garage') {
      const id = actionEl.dataset.vehicleId || undefined
      this.callbacks.cue?.('confirm')
      this.callbacks.onOpenGarage?.(id)
      return
    }
    if (action === 'enter') {
      this.handleEnter()
    }
  }

  private selectChampionship(id: string): void {
    const champ = getChampionship(id)
    if (!champ) return
    this.selectedChampionshipId = champ.id
    this.viewTier = champ.tier
    this.vehicleChoice = null
    this.notice = ''
    this.selectedEventId = this.pickEventForChampionship(champ.id)
    this.callbacks.cue?.('click')
    this.render()
  }

  private handleEnter(): void {
    if (this.launching) return
    const eventId = this.selectedEventId
    const status = getEventEntryStatus(getSave(), eventId, this.vehicleChoice)
    if (!status || !status.canEnter || !status.selectedVehicleId) {
      this.notice = status?.blockReason || 'This event cannot be entered yet.'
      this.callbacks.cue?.('back')
      this.render()
      return
    }
    const prepared = prepareCareerRace(eventId, status.selectedVehicleId)
    if (!prepared.ok || !prepared.config) {
      this.notice = prepared.message || 'This event cannot be entered yet.'
      this.callbacks.cue?.('back')
      this.render()
      return
    }
    this.notice = ''
    this.launching = true
    this.callbacks.cue?.('confirm')
    this.render()
    void this.callbacks.startRace({ race: prepared.config })
  }

  private suggestedVehicleId(): string | undefined {
    const save = getSave()
    const champ = getChampionship(this.selectedChampionshipId)
    if (!champ) return undefined
    const owned = new Set(save.garage.ownedVehicles)
    const candidates = VEHICLE_DEFINITIONS.filter((v) => vehicleMeetsChampionship(v, champ)).sort(
      (a, b) => a.unlock.price - b.unlock.price,
    )
    return candidates.find((v) => !owned.has(v.id))?.id ?? candidates[0]?.id
  }

  // -------------------------------------------------------------- render

  private render(): void {
    if (!this.openState) return
    const previousScroll = this.root.querySelector<HTMLElement>('#cr-scroll')?.scrollTop ?? 0
    const save = getSave()
    const career = save.career
    const lvl = levelInfo(save.profile.xp)
    const champ = getChampionship(this.selectedChampionshipId) ?? getChampionship('d-coastal-rookie')
    if (!champ) return
    const event = getEvent(this.selectedEventId) ?? champ.rounds[0]
    if (!event) return
    const env = getEnvironment(event.envId)
    const entry = getEventEntryStatus(save, event.id, this.vehicleChoice)
    if (!entry) return
    const standings = getChampionshipStandings(save, champ.id)
    const champRec = career.championships[champ.id]
    const nextUnlock = nextUnlockInfo(career)
    const tierInfo = CAREER_TIERS[this.viewTier]
    const currentTierIdx = tierIndex(career.tier)
    const viewProgress = tierProgress(career, this.viewTier)
    const tierLocked = tierIndex(this.viewTier) > currentTierIdx
    const totalRounds = champ.rounds.length
    const completed = champRec?.completed ?? false
    const finalPos = champRec?.finalPosition ?? null
    const suggestedId = this.suggestedVehicleId()
    const isReplay = entry.isReplay

    // ---- header
    const headerHtml = `
      <header class="cr-top">
        <div class="cr-brand">
          <div class="cr-brand-mark" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="cr-brand-text">
            <div class="cr-brand-line">
              <h1 class="cr-wordmark">APEX <em>RUSH</em></h1>
              <span class="cr-brand-tag">CAREER</span>
            </div>
            <div class="cr-brand-sub">TIER ${career.tier} · ${TIER_NAMES[career.tier]}</div>
          </div>
        </div>
        <div class="cr-top-stats">
          <div class="cr-top-stat cr-top-xp">
            <span class="cr-top-label">LV ${lvl.level} · ${esc(save.profile.name.toUpperCase())}</span>
            <span class="cr-top-value">${formatNumber(lvl.into)} / ${formatNumber(lvl.need)} XP</span>
            <div class="cr-bar cr-bar--slim"><div class="cr-bar-fill xp" style="width:${lvl.pct}%"></div></div>
          </div>
          <div class="cr-top-stat">
            <span class="cr-top-label">CREDITS</span>
            <span class="cr-top-value cr-credits" data-career-credits="${save.profile.credits}">${formatNumber(save.profile.credits)} <em>CR</em></span>
          </div>
          <button type="button" class="cr-btn cr-btn--ghost cr-close" data-action="close" aria-label="Back to main menu">← MAIN MENU</button>
        </div>
      </header>`

    // ---- tier rail
    const tierButtons = CAREER_TIER_ORDER.map((t) => {
      const info = CAREER_TIERS[t]
      const prog = tierProgress(career, t)
      const idx = tierIndex(t)
      const locked = idx > currentTierIdx
      const isCurrent = idx === currentTierIdx
      const stateLabel = isCurrent ? 'CURRENT TIER' : locked ? 'LOCKED' : 'OPEN'
      const isNext = idx === currentTierIdx + 1
      return `
        <button type="button" class="cr-tier ${this.viewTier === t ? 'is-active' : ''} ${isCurrent ? 'is-current' : ''} ${locked ? 'is-locked' : ''} ${isNext ? 'is-next' : ''}" data-action="tier" data-tier="${t}" style="--tier-accent:${info.accent}" aria-pressed="${this.viewTier === t}">
          <span class="cr-tier-letter">${t}</span>
          <span class="cr-tier-body">
            <span class="cr-tier-name">${esc(info.name)}</span>
            <span class="cr-tier-state">${stateLabel}</span>
            ${isNext ? `<span class="cr-tier-bar"><span style="width:${prog.pct}%"></span></span><span class="cr-tier-pct">${prog.pct}% TO UNLOCK</span>` : ''}
            ${locked && !isNext ? `<span class="cr-tier-req">${esc(prog.requirement)}</span>` : ''}
          </span>
        </button>`
    }).join('')

    const tierBanner = `
      <section class="cr-tier-banner ${tierLocked ? 'is-locked' : ''}" style="--tier-accent:${tierInfo.accent}">
        <div class="cr-tier-banner-main">
          <div class="cr-tier-banner-kicker">
            <span>TIER ${tierInfo.tier}</span>
            <span class="cr-dot">·</span>
            <span>${esc(tierInfo.tagline)}</span>
            ${tierLocked ? '<span class="cr-lock-chip">LOCKED</span>' : tierIndex(this.viewTier) === currentTierIdx ? '<span class="cr-open-chip">CURRENT</span>' : '<span class="cr-open-chip">OPEN</span>'}
          </div>
          <h2 class="cr-tier-banner-title">${esc(tierInfo.name)}</h2>
          <p class="cr-tier-banner-desc">${esc(tierInfo.description)}</p>
        </div>
        <div class="cr-tier-banner-side">
          ${
            tierLocked
              ? `<div class="cr-tier-unlock">
                  <div class="cr-tier-unlock-head"><span>UNLOCK REQUIREMENT</span><span>${viewProgress.pct}%</span></div>
                  <div class="cr-tier-unlock-req">${esc(viewProgress.requirement)}</div>
                  <div class="cr-bar"><div class="cr-bar-fill" style="width:${viewProgress.pct}%"></div></div>
                  <div class="cr-tier-unlock-detail">${esc(viewProgress.detail)}</div>
                </div>`
              : `<div class="cr-tier-next">
                  <div class="cr-tier-unlock-head"><span>${esc(nextUnlock.title)}</span><span>${nextUnlock.pct}%</span></div>
                  <div class="cr-bar"><div class="cr-bar-fill" style="width:${nextUnlock.pct}%"></div></div>
                  <div class="cr-tier-unlock-detail">${esc(nextUnlock.detail)}</div>
                </div>`
          }
          <div class="cr-career-stats">
            <span>RACES <b>${career.stats.racesFinished}</b></span>
            <span>WINS <b>${career.stats.wins}</b></span>
            <span>PODIUMS <b>${career.stats.podiums}</b></span>
            <span>TITLES <b>${career.stats.championshipsCompleted}</b></span>
          </div>
        </div>
      </section>`

    // ---- championship cards for the viewed tier
    const tierChamps = championshipsForTier(this.viewTier)
    const champCards = tierChamps
      .map((c) => {
        const rec = career.championships[c.id]
        const cLocked = tierIndex(c.tier) > currentTierIdx
        const cDone = rec?.completed ?? false
        const status = cLocked
          ? `LOCKED · ${tierProgress(career, c.tier).requirement.toUpperCase()}`
          : cDone
            ? `COMPLETE · ${rec?.finalPosition ? `P${rec.finalPosition}` : 'FINISHED'} · ${rec?.points ?? 0} PTS`
            : `${rec?.roundsCompleted ?? 0} / ${c.rounds.length} ROUNDS · ${rec?.points ?? 0} PTS`
        return `
          <button type="button" class="cr-champ-card ${c.id === champ.id ? 'is-active' : ''} ${cLocked ? 'is-locked' : ''} ${cDone ? 'is-complete' : ''}" data-action="select-championship" data-championship-id="${c.id}" aria-pressed="${c.id === champ.id}">
            <span class="cr-champ-top">
              <span class="cr-champ-disc">${esc(disciplineName(c.discipline))}</span>
              <span class="cr-champ-rounds">${c.rounds.length} ROUNDS · ${championshipLaps(c)} LAPS${cLocked ? ' · LOCKED' : cDone ? ' · COMPLETE' : ''}</span>
            </span>
            <span class="cr-champ-short">${esc(c.short)}</span>
            <span class="cr-champ-title">${esc(c.title)}</span>
            <span class="cr-champ-tagline">${esc(c.tagline)}</span>
            <span class="cr-champ-foot">${esc(status)}</span>
          </button>`
      })
      .join('')

    // ---- rounds list
    const roundsHtml = champ.rounds
      .map((r) => {
        const record = career.results[r.id] ?? null
        const unlock = roundUnlockStatus(career, r.id)
        const rEnv = getEnvironment(r.envId)
        const rStatus = record ? 'complete' : unlock.unlocked ? 'next' : 'locked'
        const rLabel = record
          ? `P${record.position} · ${record.points} PTS`
          : unlock.unlocked
            ? 'AVAILABLE'
            : 'LOCKED'
        const selected = r.id === event.id
        return `
          <button type="button" class="cr-round is-${rStatus} ${selected ? 'is-active' : ''}" data-action="select-event" data-event-id="${r.id}" data-round="${r.round}" data-round-status="${rStatus}" aria-pressed="${selected}">
            <span class="cr-round-num">${String(r.round).padStart(2, '0')}</span>
            <span class="cr-round-body">
              <span class="cr-round-name">${esc(r.name)}</span>
              <span class="cr-round-meta">${esc(rEnv.name)} · ${esc(raceTypeLabel(r.raceType))} · ${r.laps} LAPS · ${esc(r.timeMode.toUpperCase())} · ${esc(r.weatherMode.toUpperCase())}</span>
            </span>
            <span class="cr-round-status">${esc(rLabel)}</span>
          </button>`
      })
      .join('')

    // ---- standings
    const standingsRows = standings.rows
      .map(
        (row) => `
          <tr class="${row.isPlayer ? 'is-player' : ''}">
            <td class="cr-pos">${row.position}</td>
            <td class="cr-driver"><span class="cr-driver-name">${esc(row.isPlayer ? save.profile.name : row.name)}</span>${row.isPlayer ? '<span class="cr-you">YOU</span>' : ''}</td>
            <td class="cr-lap">${row.bestLapMs ? formatLapMs(row.bestLapMs) : '—'}</td>
            <td class="cr-pts">${row.points}</td>
          </tr>`,
      )
      .join('')

    const standingsTitle = completed
      ? `FINAL STANDINGS${finalPos ? ` · YOU FINISHED P${finalPos}` : ''}`
      : `CHAMPIONSHIP STANDINGS · AFTER ${standings.roundsCompleted} / ${standings.totalRounds}`

    const completeBanner = completed
      ? `<div class="cr-complete-banner" data-championship-complete="true" data-final-position="${finalPos ?? ''}">
          <div class="cr-complete-mark" aria-hidden="true">★</div>
          <div class="cr-complete-body">
            <div class="cr-complete-kicker">${esc(champ.short)} · ${esc(TIER_NAMES[champ.tier])}</div>
            <div class="cr-complete-title">CHAMPIONSHIP COMPLETE</div>
            <div class="cr-complete-sub">FINAL STANDINGS · ${finalPos ? `${ordinal(finalPos)} PLACE` : 'CLASSIFIED'} · ${champRec?.points ?? 0} PTS</div>
            <div class="cr-complete-note">The final standings are saved. Replay any round for ${Math.round(REPLAY_REWARD_MULTIPLIER * 100)}% race rewards; championship points only improve if you beat your stored best result.</div>
          </div>
        </div>`
      : ''

    // ---- event detail
    const reqRows = entry.requirements
      .map(
        (req) => `
          <li class="cr-req ${req.met ? 'is-met' : 'is-missing'}" data-requirement="${esc(req.key)}" data-met="${req.met}">
            <span class="cr-req-mark">${req.met ? '✓' : '×'}</span>
            <span class="cr-req-body"><span class="cr-req-label">${esc(req.label)}</span><span class="cr-req-detail">${esc(req.detail)}</span></span>
          </li>`,
      )
      .join('')

    const vehicleButtons = entry.eligibleVehicles
      .map((v) => {
        const selected = v.id === entry.selectedVehicleId
        return `
          <button type="button" class="cr-vehicle ${selected ? 'is-active' : ''}" data-action="select-vehicle" data-vehicle-id="${v.id}" aria-pressed="${selected}">
            <span class="cr-vehicle-radio" aria-hidden="true"></span>
            <span class="cr-vehicle-body">
              <span class="cr-vehicle-name">${esc(v.name)}</span>
              <span class="cr-vehicle-meta">TIER ${v.tier} · ${esc(v.discipline)} · OWNED</span>
            </span>
            <span class="cr-vehicle-check">${selected ? 'SELECTED' : 'SELECT'}</span>
          </button>`
      })
      .join('')

    const vehicleSection =
      entry.eligibleVehicles.length > 0
        ? `<div class="cr-vehicle-list" role="group" aria-label="Eligible owned vehicles">${vehicleButtons}</div>
           <div class="cr-vehicle-foot">
             <button type="button" class="cr-linkbtn" data-action="garage" data-vehicle-id="${entry.selectedVehicleId ?? ''}">MANAGE IN GARAGE →</button>
           </div>`
        : `<div class="cr-no-vehicle" data-no-eligible-vehicle="true">
             <div class="cr-no-vehicle-title">NO ELIGIBLE CAR IN YOUR GARAGE</div>
             <p>This championship needs: <b>${esc(vehicleRequirementText(champ))}</b>. Buy or select a matching car in the garage.</p>
             <button type="button" class="cr-btn cr-btn--accent" data-action="garage" data-vehicle-id="${suggestedId ?? ''}">OPEN GARAGE →</button>
           </div>`

    const selectedVehicleDef = entry.selectedVehicleId ? getVehicleDefinition(entry.selectedVehicleId) : undefined
    const objectiveRows = event.objectives
      .map((o) => {
        const earned = isObjectiveEarned(save, event.id, o.id)
        return `
          <li class="cr-objective ${earned ? 'is-earned' : ''}" data-objective-id="${esc(o.id)}" data-earned="${earned}">
            <span class="cr-objective-mark" aria-hidden="true">${earned ? '✓' : '+'}</span>
            <span class="cr-objective-body">
              <span class="cr-objective-label">${esc(o.label)}</span>
              <span class="cr-objective-detail">${esc(o.detail)}</span>
            </span>
            <span class="cr-objective-reward">${earned ? 'EARNED' : `+${formatNumber(o.credits)} CR · +${o.xp} XP`}</span>
          </li>`
      })
      .join('')

    const tierRewards = CAREER_REWARDS[champ.tier]
    // Race rewards scale with the race distance (laps) of this event.
    const winReward = getPositionReward(champ.tier, 1, event.laps)
    const fifthReward = getPositionReward(champ.tier, 5, event.laps)
    const bonusFirst = getChampionshipBonus(champ.tier, 1)

    const enterLabel = entry.canEnter ? (isReplay ? 'REPLAY RACE' : 'ENTER RACE') : 'ENTRY LOCKED'
    const noticeHtml = this.notice ? `<div class="cr-error" role="alert">${esc(this.notice)}</div>` : ''
    const lockBox =
      !entry.canEnter && entry.blockReason
        ? `<div class="cr-lockbox" data-entry-locked="true"><span class="cr-lockbox-title">ENTRY LOCKED</span><span>${esc(entry.blockReason)}</span></div>`
        : ''

    const eventDetail = `
      <section class="cr-event" data-event-id="${event.id}" data-can-enter="${entry.canEnter}">
        <div class="cr-event-head">
          <div>
            <div class="cr-event-kicker">ROUND ${event.round} / ${totalRounds} · ${esc(champ.short)} · ${esc(disciplineName(champ.discipline))}</div>
            <h3 class="cr-event-title">${esc(event.name)}</h3>
          </div>
          <div class="cr-event-badges">
            ${isReplay ? '<span class="cr-chip cr-chip--replay">REPLAY</span>' : entry.canEnter ? '<span class="cr-chip cr-chip--open">AVAILABLE</span>' : '<span class="cr-chip">LOCKED</span>'}
            ${entry.championshipCompleted ? '<span class="cr-chip">CHAMPIONSHIP COMPLETE</span>' : ''}
          </div>
        </div>
        <div class="cr-event-meta">
          <span class="cr-meta-item"><span>VENUE</span><b>${esc(env.name)}</b></span>
          <span class="cr-meta-item"><span>RACE TYPE</span><b>${esc(raceTypeLabel(event.raceType))}</b></span>
          <span class="cr-meta-item"><span>LAPS</span><b>${event.laps}</b></span>
          <span class="cr-meta-item"><span>TIME</span><b>${esc(event.timeMode.toUpperCase())}</b></span>
          <span class="cr-meta-item"><span>WEATHER</span><b>${esc(event.weatherMode.toUpperCase())}</b></span>
          <span class="cr-meta-item"><span>CAR</span><b>${esc(vehicleRequirementText(champ))}</b></span>
        </div>
        ${completeBanner}
        ${lockBox}
        ${noticeHtml}

        <div class="cr-event-section">
          <div class="cr-section-head"><span>ENTRY REQUIREMENTS</span><span class="cr-section-sub">${entry.canEnter ? 'ALL CLEAR' : 'NOT MET'}</span></div>
          <ul class="cr-req-list">${reqRows}</ul>
        </div>

        <div class="cr-event-section">
          <div class="cr-section-head"><span>CHOOSE YOUR CAR</span><span class="cr-section-sub">${entry.eligibleVehicles.length} ELIGIBLE OWNED</span></div>
          ${vehicleSection}
        </div>

        <div class="cr-event-section">
          <div class="cr-section-head"><span>EVENT OBJECTIVES</span><span class="cr-section-sub">OPTIONAL · BONUS REWARDS</span></div>
          <ul class="cr-objective-list">${objectiveRows}</ul>
        </div>

        <div class="cr-event-section">
          <div class="cr-section-head"><span>REWARDS</span><span class="cr-section-sub">TIER ${champ.tier} PAYOUT</span></div>
          <div class="cr-reward-grid">
            <div class="cr-reward-tile">
              <span class="cr-reward-kicker">RACE WIN · P1 · ${event.laps} LAPS</span>
              <b class="cr-reward-value">${formatNumber(winReward.credits)} CR</b>
              <span class="cr-reward-xp">+${winReward.xp} XP</span>
            </div>
            <div class="cr-reward-tile">
              <span class="cr-reward-kicker">P5 FINISH · ${event.laps} LAPS</span>
              <b class="cr-reward-value">${formatNumber(fifthReward.credits)} CR</b>
              <span class="cr-reward-xp">+${fifthReward.xp} XP</span>
            </div>
            <div class="cr-reward-tile cr-reward-tile--bonus">
              <span class="cr-reward-kicker">CHAMPIONSHIP WIN BONUS</span>
              <b class="cr-reward-value">${formatNumber(bonusFirst.credits)} CR</b>
              <span class="cr-reward-xp">+${bonusFirst.xp} XP</span>
            </div>
          </div>
          <div class="cr-points-strip">
            <span>POINTS</span>
            ${pointsForPosition(1) ? [1, 2, 3, 4, 5].map((p) => `<span class="cr-points-pill"><b>P${p}</b> ${pointsForPosition(p)}</span>`).join('') : ''}
            <span class="cr-points-note">1st to 10th: 25 · 18 · 15 · 12 · 10 · 8 · 6 · 4 · 2 · 1</span>
          </div>
          <p class="cr-reward-note">${esc(entry.rewardNote)}${tierRewards.raceCredits > 0 && !isReplay ? ' Win more than P5 for bigger race rewards. Objectives pay once.' : ''}</p>
        </div>

        <div class="cr-enter-dock">
          <div class="cr-event-actions">
            <button type="button" id="career-enter" class="cr-btn cr-btn--primary cr-btn--enter" data-action="enter" data-event-id="${event.id}" data-can-enter="${entry.canEnter}" ${entry.canEnter && !this.launching ? '' : 'disabled'}>
              ${this.launching ? 'LOADING GRID…' : esc(enterLabel)} <span aria-hidden="true">→</span>
            </button>
            <button type="button" class="cr-btn cr-btn--outline" data-action="garage" data-vehicle-id="${entry.selectedVehicleId ?? suggestedId ?? ''}">GARAGE</button>
          </div>
          <div class="cr-enter-note">${selectedVehicleDef ? `Selected car: <b>${esc(selectedVehicleDef.name)}</b> · Tier ${selectedVehicleDef.tier} ${esc(selectedVehicleDef.discipline)}` : 'Select an eligible owned car to enter.'}</div>
        </div>
      </section>`

    this.root.innerHTML = `
      <div class="cr-shell">
        ${headerHtml}
        <div class="cr-scroll" id="cr-scroll">
          <div class="cr-inner">
            <nav class="cr-tier-rail" aria-label="Career tiers">${tierButtons}</nav>
            ${tierBanner}
            <div class="cr-body">
              <div class="cr-col-left">
                <section class="cr-champs" aria-label="Championships">
                  <div class="cr-section-head"><span>TIER ${this.viewTier} CHAMPIONSHIPS</span><span class="cr-section-sub">${tierChamps.length} SERIES</span></div>
                  <div class="cr-champ-grid">${champCards}</div>
                </section>
                <section class="cr-panel cr-champ-detail">
                  <div class="cr-panel-head">
                    <div>
                      <div class="cr-panel-kicker">${esc(champ.discipline ? `${champ.discipline} · TIER ${champ.tier}` : `OPEN CLASS · TIER ${champ.tier}`)}</div>
                      <h3 class="cr-panel-title-lg">${esc(champ.title)}</h3>
                      <p class="cr-panel-tagline">${esc(champ.tagline)}</p>
                    </div>
                    <div class="cr-panel-meta">
                      <span>${champ.rounds.length} ROUNDS</span>
                      <span>${esc(vehicleRequirementText(champ))}</span>
                    </div>
                  </div>
                  <p class="cr-panel-desc">${esc(champ.description)}</p>
                  <div class="cr-panel-head cr-panel-head--sub"><span class="cr-panel-kicker">EVENT CALENDAR</span><span class="cr-panel-kicker">SELECT A ROUND</span></div>
                  <div class="cr-rounds">${roundsHtml}</div>
                </section>
                <section class="cr-panel cr-standings-panel" aria-label="Championship standings">
                  <div class="cr-panel-head">
                    <span class="cr-panel-kicker">${esc(standingsTitle)}</span>
                    <span class="cr-panel-kicker">${completed ? 'SEASON CLOSED' : 'LIVE TABLE'}</span>
                  </div>
                  <table class="cr-table cr-table--standings">
                    <thead><tr><th>POS</th><th>DRIVER</th><th>BEST LAP</th><th>PTS</th></tr></thead>
                    <tbody>${standingsRows}</tbody>
                  </table>
                  <div class="cr-standings-note">Points: 25 · 18 · 15 · 12 · 10 · 8 · 6 · 4 · 2 · 1. Standings keep each driver's best result from every round.</div>
                </section>
              </div>
              <div class="cr-col-right">
                ${eventDetail}
                <div class="cr-save-note"><span class="cr-save-dot"></span>PROGRESS SAVES AUTOMATICALLY AFTER EVERY RACE · CREDITS, XP, STANDINGS AND UNLOCKS</div>
              </div>
            </div>
          </div>
        </div>
        <div class="cr-mobile-cta">
          <div class="cr-mobile-cta-meta">
            <span class="cr-mobile-cta-kicker">ROUND ${event.round} / ${totalRounds} · ${esc(champ.short)} · ${event.laps} LAPS</span>
            <span class="cr-mobile-cta-title">${esc(event.name)}</span>
          </div>
          <button type="button" class="cr-btn cr-btn--primary cr-btn--enter cr-mobile-enter" data-action="enter" data-event-id="${event.id}" data-can-enter="${entry.canEnter}" ${entry.canEnter && !this.launching ? '' : 'disabled'}>
            ${this.launching ? 'LOADING GRID…' : esc(enterLabel)} <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>`

    const newScroll = this.root.querySelector<HTMLElement>('#cr-scroll')
    if (newScroll) newScroll.scrollTop = previousScroll
  }
}

