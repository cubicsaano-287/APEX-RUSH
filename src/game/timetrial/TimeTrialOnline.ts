import { ONLINE_DISCIPLINES, ONLINE_TIERS } from '../../online/catalog'
import { challengeFilters, getSeasonStatus, type SeasonStatus, type SeasonWeek } from '../../online/season'
import type {
  GlobalLeaderboardResponse,
  GlobalStandingEntry,
  LeaderboardEntry,
  LeaderboardResponse,
  RivalSelection,
  WorldRecordInfo,
} from '../../online/types'
import { getSave } from '../menu/save'
import { CIRCUITS, formatGapMs, formatLapMs, getCircuit } from './circuits'
import { benchmarkStripHtml, getBenchmarkLevels } from './benchmarks'
import {
  OnlineError,
  MAX_FAVOURITE_RIVALS,
  addFavouriteRival,
  clearRivalSelection,
  downloadGhost,
  ensureOnlineIdentity,
  fetchGlobalLeaderboard,
  fetchLeaderboard,
  formatRecordDate,
  getCachedGhost,
  getFavouriteRivals,
  getOnlineIdentity,
  getRivalSelection,
  isFavouriteRival,
  peekGlobalLeaderboard,
  peekLeaderboard,
  removeFavouriteRival,
  setRivalSelection,
} from './online'

export interface OnlinePanelContext {
  getCircuitId(): string
  getCircuitShortName(circuitId: string): string
  /** Called when new world records arrive or the rival ghost changes. */
  onBoardUpdated(): void
  onRivalChanged(): void
  cue?: (sound: 'click' | 'confirm' | 'back') => void
  /**
   * 'timetrial' (default): the Time Trial screen owns the circuit choice.
   * 'standalone': the panel (main menu hub) shows its own circuit picker.
   */
  mode?: 'timetrial' | 'standalone'
  /** Circuit list for the standalone picker. Defaults to all game circuits. */
  circuits?: ReadonlyArray<{ id: string; name: string; short: string }>
  /**
   * Main-menu hub layout: the screen owns the circuit tabs, so the inner
   * circuit picker, season banner, benchmark strip and long foot note hide.
   */
  compactHub?: boolean
}

type Tab = 'circuit' | 'global'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (s < 60) return 'JUST NOW'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} MIN AGO`
  const h = Math.round(m / 60)
  return `${h} H AGO`
}

/**
 * Season 1 online leaderboard panel inside the Time Trial screen.
 *
 * It owns its own loading state and updates only its host element, so a
 * leaderboard request never re-renders the circuit, vehicle or settings
 * controls. Every failure mode is shown clearly and local Time Trial keeps
 * working without the online service.
 */
export class OnlinePanel {
  private host: HTMLElement | null = null
  private ctx: OnlinePanelContext | null = null
  private tab: Tab = 'circuit'
  private discipline = ''
  private tier = ''
  private loading = false
  private error = ''
  private stale = false
  private fetchedAt = 0
  private circuitData: LeaderboardResponse | null = null
  private globalData: GlobalLeaderboardResponse | null = null
  private notice = ''
  private noticeTone = 'info'
  private busyRecordId: number | null = null
  private seq = 0
  /** Circuit chosen inside the standalone hub picker, or null for the default. */
  private standaloneCircuitId: string | null = null

  /** Mount the panel into a fresh host element and start loading. */
  mount(host: HTMLElement, ctx: OnlinePanelContext): void {
    if (this.host && this.host !== host) this.host.removeEventListener('click', this.onClick)
    this.host = host
    this.ctx = ctx
    this.notice = ''
    this.noticeTone = 'info'
    this.busyRecordId = null
    this.error = ''
    this.stale = false
    this.standaloneCircuitId = null
    host.addEventListener('click', this.onClick)
    this.showCached()
    this.render()
    void this.load(false)
  }

  /** Show a circuit from outside the panel (main-menu hub circuit tabs). */
  setStandaloneCircuit(circuitId: string): void {
    if (!this.ctx || !this.isStandalone()) return
    const list = this.ctx.circuits && this.ctx.circuits.length > 0 ? this.ctx.circuits : CIRCUITS
    if (!list.some((c) => c.id === circuitId)) return
    if (this.standaloneCircuitId === circuitId) return
    this.standaloneCircuitId = circuitId
    this.notice = ''
    this.noticeTone = 'info'
    this.showCached()
    this.render()
    void this.load(false)
  }

  /** Detach the panel (host hides or closes). The next mount loads again. */
  unmount(): void {
    if (this.host) {
      this.host.removeEventListener('click', this.onClick)
      this.host.innerHTML = ''
    }
    this.host = null
    this.ctx = null
    this.seq += 1
    this.loading = false
  }

  /** Circuit shown by the panel: Time Trial selection or the hub picker. */
  private activeCircuitId(): string {
    const ctx = this.ctx
    if (!ctx) return ''
    if (ctx.mode === 'standalone') {
      const list = ctx.circuits && ctx.circuits.length > 0 ? ctx.circuits : CIRCUITS
      if (this.standaloneCircuitId && list.some((c) => c.id === this.standaloneCircuitId)) return this.standaloneCircuitId
      return list[0]?.id ?? ctx.getCircuitId()
    }
    return ctx.getCircuitId()
  }

  /** True when the panel owns the circuit picker (main menu hub). */
  private isStandalone(): boolean {
    return this.ctx?.mode === 'standalone'
  }

  /** Show fresh cached data immediately, then refresh from the network. */
  private showCached(): void {
    const ctx = this.ctx
    if (!ctx) return
    const playerId = getOnlineIdentity()?.playerId ?? null
    if (this.tab === 'circuit') {
      const hit = peekLeaderboard(this.query(), playerId)
      if (hit) {
        this.circuitData = hit.data
        this.fetchedAt = hit.cachedAt
        this.stale = hit.stale
        ctx.onBoardUpdated()
      }
    } else {
      const hit = peekGlobalLeaderboard(playerId)
      if (hit) {
        this.globalData = hit.data
        this.fetchedAt = hit.cachedAt
        this.stale = hit.stale
        ctx.onBoardUpdated()
      }
    }
  }

  private query(): { circuitId: string; discipline: string; tier: string } {
    return { circuitId: this.activeCircuitId(), discipline: this.discipline, tier: this.tier }
  }

  /** Load the active tab. Keeps cached data and marks it stale when offline. */
  private async load(force: boolean): Promise<void> {
    const ctx = this.ctx
    if (!ctx) return
    const seq = ++this.seq
    this.loading = true
    this.error = ''
    this.render()
    const name = getSave().profile.name
    // Register the guest identity in the background; browsing never waits for it.
    if (!getOnlineIdentity()) {
      void ensureOnlineIdentity(name).catch(() => undefined)
    }
    try {
      if (this.tab === 'circuit') {
        const playerId = getOnlineIdentity()?.playerId ?? null
        const res = await fetchLeaderboard(this.query(), playerId, { force })
        if (seq !== this.seq) return
        this.circuitData = res.data
        this.fetchedAt = res.cachedAt
        this.stale = res.stale
      } else {
        const playerId = getOnlineIdentity()?.playerId ?? null
        const res = await fetchGlobalLeaderboard(playerId, { force })
        if (seq !== this.seq) return
        this.globalData = res.data
        this.fetchedAt = res.cachedAt
        this.stale = res.stale
      }
      ctx.onBoardUpdated()
    } catch (err) {
      if (seq !== this.seq) return
      this.stale = false
      this.error = err instanceof OnlineError ? err.message : 'Online rankings are not available right now.'
      if (this.tab === 'circuit') this.circuitData = null
      else this.globalData = null
    } finally {
      if (seq === this.seq) {
        this.loading = false
        this.render()
      }
    }
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-online-action]') : null
    if (!target || !this.ctx) return
    const action = target.dataset.onlineAction
    if (action === 'tab') {
      const tab = target.dataset.tab === 'global' ? 'global' : 'circuit'
      if (tab === this.tab) return
      this.tab = tab
      this.notice = ''
      this.ctx.cue?.('click')
      this.showCached()
      this.render()
      void this.load(false)
      return
    }
    if (action === 'class') {
      const v = target.dataset.value ?? ''
      this.discipline = (ONLINE_DISCIPLINES as readonly string[]).includes(v) ? v : ''
      this.ctx.cue?.('click')
      this.showCached()
      this.render()
      void this.load(false)
      return
    }
    if (action === 'tier') {
      const v = target.dataset.value ?? ''
      this.tier = (ONLINE_TIERS as readonly string[]).includes(v) ? v : ''
      this.ctx.cue?.('click')
      this.showCached()
      this.render()
      void this.load(false)
      return
    }
    if (action === 'refresh') {
      this.ctx.cue?.('click')
      void this.load(true)
      return
    }
    if (action === 'challenge') {
      const id = Number(target.dataset.recordId)
      if (Number.isFinite(id)) void this.challenge(id)
      return
    }
    if (action === 'circuit') {
      if (!this.isStandalone()) return
      const v = target.dataset.value ?? ''
      const list = this.ctx.circuits && this.ctx.circuits.length > 0 ? this.ctx.circuits : CIRCUITS
      if (!list.some((c) => c.id === v)) return
      this.standaloneCircuitId = v
      this.notice = ''
      this.ctx.cue?.('click')
      this.showCached()
      this.render()
      void this.load(false)
      return
    }
    if (action === 'featured') {
      if (!this.isStandalone()) return
      const week = this.featuredWeek()
      if (!week) return
      const f = challengeFilters(week.challenge)
      this.standaloneCircuitId = week.circuitId
      this.tab = 'circuit'
      this.discipline = f.discipline
      this.tier = f.tier
      this.notice = `FEATURED BOARD · ${week.title} · WEEK ${week.week}`
      this.noticeTone = 'info'
      this.ctx.cue?.('click')
      this.showCached()
      this.render()
      void this.load(false)
      return
    }
    if (action === 'clear-rival') {
      clearRivalSelection(this.activeCircuitId())
      this.notice = 'RIVAL GHOST CLEARED · YOUR PB GHOST WILL BE USED'
      this.noticeTone = 'info'
      this.ctx.cue?.('back')
      this.ctx.onRivalChanged()
      this.render()
      return
    }
    if (action === 'favourite') {
      const id = Number(target.dataset.recordId)
      if (Number.isFinite(id)) void this.toggleFavourite(id)
      return
    }
    if (action === 'remove-fav') {
      const id = Number(target.dataset.recordId)
      if (!Number.isFinite(id)) return
      const circuitId = this.activeCircuitId()
      removeFavouriteRival(circuitId, id)
      this.notice = 'FAVOURITE REMOVED'
      this.noticeTone = 'info'
      this.ctx.cue?.('back')
      this.render()
      return
    }
    if (action === 'race-fav') {
      const id = Number(target.dataset.recordId)
      if (Number.isFinite(id)) void this.raceFavourite(id)
      return
    }
  }

  /** The season week shown in the banner: the active week, else the next one. */
  private featuredWeek(): SeasonWeek | null {
    const status: SeasonStatus = getSeasonStatus(Date.now())
    return status.current ?? status.next
  }

  private seasonBanner(): string {
    if (this.isStandalone() && this.ctx?.compactHub) return ''
    const status = getSeasonStatus(Date.now())
    const week = status.current ?? status.next
    const circuit = week ? getCircuit(week.circuitId) : undefined
    let flag = 'SEASON 1'
    let text = ''
    if (status.phase === 'upcoming' && status.next) {
      flag = `SEASON 1 · STARTS ${formatRecordDate(status.startsAt)}`
      text = `WEEK 1 PREVIEW · ${circuit?.name ?? status.next.circuitId.toUpperCase()} · ${status.next.title} · ${status.next.challenge.label}`
    } else if (status.phase === 'active' && status.current) {
      flag = `SEASON 1 · WEEK ${status.current.week}/${status.totalWeeks} · FEATURED CIRCUIT`
      text = `${circuit?.name ?? status.current.circuitId.toUpperCase()} · ${status.current.title} · ${status.current.challenge.label}`
    } else {
      flag = 'SEASON 1 · COMPLETE'
      text = 'The opening season has finished. All circuit boards stay open.'
    }
    const open =
      this.isStandalone() && week
        ? `<button type="button" class="tt-online-season-btn" data-online-action="featured">OPEN FEATURED BOARD</button>`
        : ''
    return `
      <div class="tt-online-season" data-online-season="${esc(status.phase)}">
        <div class="tt-online-season-body">
          <span class="tt-online-season-flag">${esc(flag)}</span>
          <b>${esc(text)}</b>
          <em>${esc(status.rewardsNote)}</em>
        </div>
        ${open}
      </div>`
  }

  private circuitPicker(): string {
    if (!this.isStandalone() || this.ctx?.compactHub) return ''
    const ctx = this.ctx
    if (!ctx) return ''
    const list = ctx.circuits && ctx.circuits.length > 0 ? ctx.circuits : CIRCUITS
    const active = this.activeCircuitId()
    const pills = list
      .map(
        (c) =>
          `<button type="button" class="tt-pill${c.id === active ? ' is-on' : ''}" aria-pressed="${c.id === active}" data-online-action="circuit" data-value="${esc(c.id)}">${esc(c.short || c.name)}</button>`,
      )
      .join('')
    return `<div class="tt-online-filter tt-online-circuitpick" role="group" aria-label="Circuit"><span class="tt-online-filter-label">CIRCUIT</span><div class="tt-pills">${pills}</div></div>`
  }

  private favouritesStrip(circuitId: string): string {
    const favs = getFavouriteRivals(circuitId)
    if (favs.length === 0) return ''
    const rivalId = getRivalSelection(circuitId)?.recordId ?? null
    const rows = favs
      .map((r) => {
        const isRival = rivalId === r.recordId
        const busy = this.busyRecordId === r.recordId
        const cached = !!getCachedGhost(r.recordId)
        return `
          <div class="tt-online-fav${isRival ? ' is-rival' : ''}" data-favourite="${r.recordId}">
            <span class="tt-online-fav-star" aria-hidden="true">★</span>
            <b>${esc(r.playerName)}</b>
            <span class="tt-online-fav-time">${formatLapMs(r.lapMs)}</span>
            <span class="tt-online-fav-car">${esc(r.vehicleName)} · ${esc(formatRecordDate(r.date))}${cached ? '' : ' · NEEDS DOWNLOAD'}</span>
            <button type="button" class="tt-online-challenge${isRival ? ' is-rival' : ''}" data-online-action="race-fav" data-record-id="${r.recordId}" ${busy ? 'disabled' : ''}>${busy ? 'LOADING…' : isRival ? 'RACING ✓' : 'RACE THIS GHOST'}</button>
            <button type="button" class="tt-online-clear" data-online-action="remove-fav" data-record-id="${r.recordId}" ${busy ? 'disabled' : ''}>REMOVE</button>
          </div>`
      })
      .join('')
    return `
      <div class="tt-online-favs" data-online-favourites="${favs.length}">
        <div class="tt-online-favs-head"><span>SAVED RIVAL GHOSTS</span><em>${favs.length}/${MAX_FAVOURITE_RIVALS} · KEPT FOR OFFLINE RACING</em></div>
        ${rows}
      </div>`
  }

  /** Download one rival ghost, cache it, and store it as this circuit's rival. */
  private async challenge(recordId: number): Promise<void> {
    const ctx = this.ctx
    if (!ctx || this.busyRecordId !== null) return
    const data = this.circuitData
    const circuitId = this.activeCircuitId()
    if (!data || data.circuitId !== circuitId) return
    const entry = data.entries.find((e) => e.recordId === recordId)
    if (!entry) return
    this.busyRecordId = recordId
    this.notice = ''
    ctx.cue?.('click')
    this.render()
    try {
      await downloadGhost(recordId)
      const rival: RivalSelection = {
        recordId: entry.recordId,
        circuitId: data.circuitId,
        vehicleId: entry.vehicleId,
        vehicleName: entry.vehicleName,
        playerName: entry.playerName,
        lapMs: entry.lapMs,
        sectors: entry.sectors,
        date: entry.date,
      }
      setRivalSelection(rival)
      this.notice = `RIVAL GHOST READY · ${entry.playerName.toUpperCase()} · ${formatLapMs(entry.lapMs)}`
      this.noticeTone = 'ok'
      ctx.cue?.('confirm')
      ctx.onRivalChanged()
    } catch (err) {
      const e = err instanceof OnlineError ? err : null
      this.notice = `GHOST DOWNLOAD FAILED · ${(e?.message ?? 'Try again later.').toUpperCase()}`
      this.noticeTone = 'warn'
      ctx.cue?.('back')
    } finally {
      this.busyRecordId = null
      this.render()
    }
  }

  /** Save or remove one leaderboard ghost in the favourites list. */
  private async toggleFavourite(recordId: number): Promise<void> {
    const ctx = this.ctx
    if (!ctx || this.busyRecordId !== null) return
    const circuitId = this.activeCircuitId()
    if (isFavouriteRival(circuitId, recordId)) {
      removeFavouriteRival(circuitId, recordId)
      this.notice = 'FAVOURITE REMOVED'
      this.noticeTone = 'info'
      ctx.cue?.('back')
      this.render()
      return
    }
    const data = this.circuitData
    if (!data || data.circuitId !== circuitId) return
    const entry = data.entries.find((e) => e.recordId === recordId)
    if (!entry) return
    if (getFavouriteRivals(circuitId).length >= MAX_FAVOURITE_RIVALS) {
      this.notice = `FAVOURITES FULL · REMOVE ONE OF YOUR ${MAX_FAVOURITE_RIVALS} SAVED GHOSTS FIRST`
      this.noticeTone = 'warn'
      ctx.cue?.('back')
      this.render()
      return
    }
    this.busyRecordId = recordId
    this.notice = ''
    ctx.cue?.('click')
    this.render()
    try {
      await downloadGhost(recordId)
      const rival: RivalSelection = {
        recordId: entry.recordId,
        circuitId,
        vehicleId: entry.vehicleId,
        vehicleName: entry.vehicleName,
        playerName: entry.playerName,
        lapMs: entry.lapMs,
        sectors: entry.sectors,
        date: entry.date,
      }
      if (addFavouriteRival(rival)) {
        this.notice = `FAVOURITE SAVED · ${entry.playerName.toUpperCase()} · ${formatLapMs(entry.lapMs)} · READY OFFLINE`
        this.noticeTone = 'ok'
        ctx.cue?.('confirm')
        ctx.onRivalChanged()
      } else {
        this.notice = 'FAVOURITE NOT SAVED · LIST FULL'
        this.noticeTone = 'warn'
      }
    } catch (err) {
      const e = err instanceof OnlineError ? err : null
      this.notice = `GHOST DOWNLOAD FAILED · ${(e?.message ?? 'Try again later.').toUpperCase()}`
      this.noticeTone = 'warn'
      ctx.cue?.('back')
    } finally {
      this.busyRecordId = null
      this.render()
    }
  }

  /** Make a saved favourite the active rival for this circuit. */
  private async raceFavourite(recordId: number): Promise<void> {
    const ctx = this.ctx
    if (!ctx || this.busyRecordId !== null) return
    const circuitId = this.activeCircuitId()
    const fav = getFavouriteRivals(circuitId).find((r) => r.recordId === recordId)
    if (!fav) return
    this.busyRecordId = recordId
    this.notice = ''
    ctx.cue?.('click')
    this.render()
    try {
      // Favourites keep their ghost in the local cache; download again if it was evicted.
      await downloadGhost(recordId)
      setRivalSelection(fav)
      this.notice = `RIVAL GHOST READY · ${fav.playerName.toUpperCase()} · ${formatLapMs(fav.lapMs)}`
      this.noticeTone = 'ok'
      ctx.cue?.('confirm')
      ctx.onRivalChanged()
    } catch (err) {
      const e = err instanceof OnlineError ? err : null
      this.notice = `GHOST DOWNLOAD FAILED · ${(e?.message ?? 'Try again later.').toUpperCase()}`
      this.noticeTone = 'warn'
      ctx.cue?.('back')
    } finally {
      this.busyRecordId = null
      this.render()
    }
  }

  // -------------------------------------------------------------- rendering

  private banner(): string {
    const parts: string[] = []
    if (this.error) {
      parts.push(
        `<div class="tt-online-banner is-offline" role="status" data-online-banner="offline"><b>ONLINE RANKINGS UNAVAILABLE</b><span>${esc(this.error)} Local records and ghosts still work.</span></div>`,
      )
    } else if (this.stale && this.fetchedAt > 0) {
      parts.push(
        `<div class="tt-online-banner is-stale" role="status" data-online-banner="stale"><b>OFFLINE · SHOWING CACHED RANKINGS</b><span>Saved ${esc(timeAgo(this.fetchedAt))}. Racing and local ghosts are not affected.</span></div>`,
      )
    }
    if (this.notice) {
      parts.push(
        `<div class="tt-online-banner is-${this.noticeTone}" role="status" data-online-banner="note"><span>${esc(this.notice)}</span></div>`,
      )
    }
    return parts.join('')
  }

  private filterPills(label: string, action: string, current: string, options: ReadonlyArray<readonly [string, string]>): string {
    const pills = options
      .map(
        ([v, text]) =>
          `<button type="button" class="tt-pill${v === current ? ' is-on' : ''}" aria-pressed="${v === current}" data-online-action="${action}" data-value="${esc(v)}">${esc(text)}</button>`,
      )
      .join('')
    return `<div class="tt-online-filter" role="group" aria-label="${esc(label)} filter"><span class="tt-online-filter-label">${esc(label)}</span><div class="tt-pills">${pills}</div></div>`
  }

  private rivalStrip(circuitId: string): string {
    const rival = getRivalSelection(circuitId)
    if (!rival) return ''
    return `
      <div class="tt-online-rival" data-online-rival="${rival.recordId}">
        <span class="tt-online-rival-flag">RIVAL GHOST SELECTED</span>
        <b>${esc(rival.playerName)}</b>
        <span>${formatLapMs(rival.lapMs)} · ${esc(rival.vehicleName)} · ${esc(formatRecordDate(rival.date))}</span>
        <button type="button" class="tt-online-clear" data-online-action="clear-rival">CLEAR RIVAL</button>
      </div>`
  }

  private circuitRow(e: LeaderboardEntry, rivalId: number | null, circuitId: string): string {
    const mine = !!this.circuitData?.personal && this.circuitData.personal.entry.recordId === e.recordId
    const isRival = rivalId === e.recordId
    const busy = this.busyRecordId === e.recordId
    const isFav = isFavouriteRival(circuitId, e.recordId)
    return `
      <tr class="tt-online-row${mine ? ' is-me' : ''}${isRival ? ' is-rival' : ''}" data-online-row="${e.recordId}" data-rank="${e.rank}">
        <td class="tt-td-num tt-online-rank">${e.rank}</td>
        <td class="tt-online-driver">${esc(e.playerName)}${mine ? ' <em>YOU</em>' : ''}</td>
        <td class="tt-td-time">${formatLapMs(e.lapMs)}</td>
        <td class="tt-online-car">${esc(e.vehicleName)}<small>TIER ${esc(e.vehicleTier)} · ${esc(e.vehicleDiscipline)}${e.tune > 0 ? ` · TUNE ${e.tune}` : ''}</small></td>
        <td class="tt-online-date">${esc(formatRecordDate(e.date))}</td>
        <td class="tt-online-act">
          <button type="button" class="tt-online-fav-btn${isFav ? ' is-on' : ''}" data-online-action="favourite" data-record-id="${e.recordId}" aria-pressed="${isFav}" title="${isFav ? 'Remove from favourite rival ghosts' : 'Save as favourite rival ghost'}">${isFav ? '★' : '☆'}</button>
          <button type="button" class="tt-online-challenge${isRival ? ' is-rival' : ''}" data-online-action="challenge" data-record-id="${e.recordId}" ${busy ? 'disabled' : ''}>
            ${busy ? 'LOADING…' : isRival ? 'RIVAL ✓' : 'CHALLENGE'}
          </button>
        </td>
      </tr>`
  }

  private renderCircuit(circuitId: string): string {
    const data = this.circuitData && this.circuitData.circuitId === circuitId ? this.circuitData : null
    const rival = getRivalSelection(circuitId)
    const rivalId = rival?.recordId ?? null
    const wr = data?.worldRecord ?? null
    const onlineWr = wr ? { lapMs: wr.lapMs, playerName: wr.playerName } : null
    const benchWr = getBenchmarkLevels(circuitId)?.find((l) => l.id === 'wr') ?? null
    const wrHtml = wr
      ? `<div class="tt-online-wr" data-online-wr="${wr.recordId}">
          <span class="tt-online-wr-flag">WORLD RECORD</span>
          <b class="tt-online-wr-time">${formatLapMs(wr.lapMs)}</b>
          <span class="tt-online-wr-holder">${esc(wr.playerName)} · ${esc(wr.vehicleName)} · ${esc(formatRecordDate(wr.date))}</span>
        </div>`
      : benchWr
        ? `<div class="tt-online-wr is-benchmark" data-online-wr="benchmark">
            <span class="tt-online-wr-flag">BENCHMARK WR · APEX AI</span>
            <b class="tt-online-wr-time">${formatLapMs(benchWr.timeMs)}</b>
            <span class="tt-online-wr-holder">BENCHMARK LAP BY THE GAME AI · NOT A PLAYER RECORD</span>
          </div>`
        : `<div class="tt-online-wr is-empty"><span class="tt-online-wr-flag">WORLD RECORD</span><b class="tt-online-wr-time">—</b><span class="tt-online-wr-holder">NO VERIFIED LAP YET · SET THE FIRST RECORD</span></div>`
    const benchStrip = this.isStandalone() && this.ctx?.compactHub ? '' : benchmarkStripHtml(circuitId, { onlineWr })

    const filters = `
      <div class="tt-online-filters">
        ${this.filterPills('CLASS', 'class', this.discipline, [['', 'ALL'], ...ONLINE_DISCIPLINES.map((d) => [d, d] as const)])}
        ${this.filterPills('TIER', 'tier', this.tier, [['', 'ALL'], ...ONLINE_TIERS.map((t) => [t, t] as const)])}
      </div>`

    let body: string
    if (this.loading && !data) {
      body = `<div class="tt-online-empty" data-online-state="loading">LOADING RANKINGS…</div>`
    } else if (!data) {
      body = ''
    } else if (data.entries.length === 0) {
      body = `<div class="tt-online-empty" data-online-state="empty">NO VERIFIED PLAYER RECORDS IN THIS CATEGORY YET.<br/><span>Race the benchmark targets above. Set a valid lap with the ghost on and upload it to open the board.</span></div>`
    } else {
      const rows = data.entries.map((e) => this.circuitRow(e, rivalId, circuitId)).join('')
      body = `
        <div class="tt-online-tablewrap">
          <table class="tt-table tt-online-table" data-online-table="circuit">
            <thead><tr><th>#</th><th>DRIVER</th><th>LAP TIME</th><th>CAR</th><th>DATE</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`
    }

    let personal: string
    if (data?.personal) {
      const p = data.personal
      const e = p.entry
      personal = `<div class="tt-online-me" data-online-personal="${p.rank}">
          <span class="tt-online-me-flag">YOUR POSITION</span>
          <b>#${p.rank}</b>
          <span>${formatLapMs(e.lapMs)} · ${esc(e.vehicleName)} · ${esc(formatRecordDate(e.date))}</span>
          <em>of ${data.total} ranked in this category</em>
        </div>`
    } else if (data?.personalBest) {
      const pb = data.personalBest
      const flagged = pb.status === 'flagged'
      personal = `<div class="tt-online-me is-unranked" data-online-personal="unranked">
          <span class="tt-online-me-flag">${flagged ? 'FLAGGED FOR REVIEW' : 'NO RANK YET'}</span>
          <b>${formatLapMs(pb.lapMs)}</b>
          <span>${esc(pb.vehicleName)} · ${esc(formatRecordDate(pb.date))}</span>
          <em>${flagged ? `Hidden from public boards (${esc(pb.flags.join(', ') || 'under review')})` : 'Outside this filter'}</em>
        </div>`
    } else {
      const id = getOnlineIdentity()
      const who = id ? id.name.toUpperCase() : getSave().profile.name.toUpperCase()
      personal = `<div class="tt-online-me is-empty" data-online-personal="none">
          <span class="tt-online-me-flag">NOT ON THE BOARD YET</span>
          <span>Driver: <b>${esc(who)}</b> · finish a valid lap with the ghost on to upload your personal best.</span>
        </div>`
    }

    return `
      ${this.banner()}
      ${this.circuitPicker()}
      ${filters}
      ${this.seasonBanner()}
      ${this.rivalStrip(circuitId)}
      ${this.favouritesStrip(circuitId)}
      ${wrHtml}
      ${benchStrip}
      <div class="tt-online-meta" data-online-state="${data ? 'ready' : this.error ? 'offline' : 'loading'}">
        ${data ? `${data.total} RANKED LAP${data.total === 1 ? '' : 'S'} · ${esc(this.filterLabel())} · ${this.loading ? 'UPDATING…' : 'UPDATED ' + esc(timeAgo(data.updatedAt))}` : this.error ? 'NO CACHED RANKINGS FOR THIS BOARD' : 'CONNECTING TO THE ONLINE SERVICE…'}
      </div>
      ${body}
      ${personal}
      <p class="tt-online-foot">${this.isStandalone() && this.ctx?.compactHub ? 'Verified laps only. Every upload is checked on the server; suspicious laps are flagged and hidden. Guest identity: no password or email needed.' : 'Rankings list verified laps only. Every upload is checked on the server: circuit and car must exist, the ghost must complete the lap at a possible speed, and suspicious laps are flagged and hidden from public boards. Guest identity: no password or email needed.'}</p>`
  }

  private filterLabel(): string {
    const parts: string[] = []
    parts.push(this.discipline || 'ALL CLASSES')
    parts.push(this.tier ? `TIER ${this.tier}` : 'ALL TIERS')
    return parts.join(' · ')
  }

  private renderGlobal(): string {
    const data = this.globalData
    const wrList = CIRCUITS.map((c) => {
      const short = esc(this.ctx?.getCircuitShortName(c.id) ?? getCircuit(c.id)?.short ?? c.id.toUpperCase())
      const wr = data?.worldRecords[c.id]
      if (wr) return `<span class="tt-online-wr-chip"><em>${short}</em> ${formatLapMs(wr.lapMs)} · ${esc(wr.playerName)}</span>`
      const benchWr = getBenchmarkLevels(c.id)?.find((l) => l.id === 'wr')
      return benchWr
        ? `<span class="tt-online-wr-chip is-benchmark"><em>${short}</em> ${formatLapMs(benchWr.timeMs)} · APEX AI (BENCHMARK)</span>`
        : ''
    }).join('')
    let body: string
    if (this.loading && !data) {
      body = `<div class="tt-online-empty" data-online-state="loading">LOADING GLOBAL STANDINGS…</div>`
    } else if (!data) {
      body = ''
    } else if (data.entries.length === 0) {
      body = `<div class="tt-online-empty" data-online-state="empty">NO GLOBAL STANDINGS YET.<br/><span>Every verified lap on any circuit adds points to a driver.</span></div>`
    } else {
      const row = (e: GlobalStandingEntry, mine: boolean): string => {
        const laps = e.circuits
          .map(
            (c) =>
              `<span class="tt-online-gaplap"><em>${esc(this.ctx?.getCircuitShortName(c.circuitId) ?? c.circuitId.toUpperCase())}</em> ${formatLapMs(c.lapMs)}</span>`,
          )
          .join('')
        return `
          <tr class="tt-online-row${mine ? ' is-me' : ''}" data-global-rank="${e.rank}">
            <td class="tt-td-num tt-online-rank">${e.rank}</td>
            <td class="tt-online-driver">${esc(e.playerName)}${mine ? ' <em>YOU</em>' : ''}</td>
            <td class="tt-td-time">${e.score.toLocaleString('en-US')}</td>
            <td class="tt-online-date">${e.circuitsDone}/5</td>
            <td class="tt-online-laps">${laps}</td>
          </tr>`
      }
      const rows = data.entries.map((e) => row(e, data.personal?.rank === e.rank && data.personal?.playerName === e.playerName)).join('')
      body = `
        <div class="tt-online-tablewrap">
          <table class="tt-table tt-online-table" data-online-table="global">
            <thead><tr><th>#</th><th>DRIVER</th><th>POINTS</th><th>LAPS</th><th>BEST LAPS BY CIRCUIT</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`
    }
    const p = data?.personal
    const personal = p
      ? `<div class="tt-online-me" data-online-personal="${p.rank}">
          <span class="tt-online-me-flag">YOUR GLOBAL POSITION</span>
          <b>#${p.rank}</b>
          <span>${p.score.toLocaleString('en-US')} pts · ${p.circuitsDone}/5 circuits · best ${formatLapMs(p.bestLapMs)}</span>
          <em>of ${data?.total ?? 0} drivers</em>
        </div>`
      : `<div class="tt-online-me is-empty" data-online-personal="none">
          <span class="tt-online-me-flag">NOT RANKED YET</span>
          <span>Upload a verified lap to enter the global standings.</span>
        </div>`
    return `
      ${this.banner()}
      <div class="tt-online-wr is-global">
        <span class="tt-online-wr-flag">CIRCUIT WORLD RECORDS</span>
        <div class="tt-online-wr-list">${wrList || '<span class="tt-online-wr-holder">NO VERIFIED RECORDS YET</span>'}</div>
      </div>
      <div class="tt-online-meta" data-online-state="${data ? 'ready' : this.error ? 'offline' : 'loading'}">
        ${data ? `${data.total} RANKED DRIVER${data.total === 1 ? '' : 'S'} · ${this.loading ? 'UPDATING…' : 'UPDATED ' + esc(timeAgo(data.updatedAt))}` : this.error ? 'NO CACHED STANDINGS' : 'CONNECTING TO THE ONLINE SERVICE…'}
      </div>
      ${body}
      ${personal}
      <p class="tt-online-foot">Points: each circuit's world-record pace is worth 1,000 points, and slower verified laps score less. A driver's total is the sum of their best verified lap on every circuit. No points for flagged or unverified laps.</p>`
  }

  private render(): void {
    const host = this.host
    const ctx = this.ctx
    if (!host || !ctx) return
    if (!host.isConnected) return
    const circuitId = this.activeCircuitId()
    const isCircuit = this.tab === 'circuit'
    const compact = isCircuit && this.isStandalone() && !!this.ctx?.compactHub
    host.innerHTML = `
      <div class="tt-online-head">
        <div>
          <div class="tt-section-kicker">${compact ? 'ONLINE RANKINGS' : `04 · ${isCircuit ? 'ONLINE RANKINGS' : 'GLOBAL STANDINGS'}`}</div>
          <h2 class="tt-section-title">${isCircuit ? 'WORLD LEADERBOARD' : 'GLOBAL DRIVERS'}</h2>
        </div>
        <div class="tt-online-tabs" role="tablist" aria-label="Leaderboard view">
          <button type="button" class="tt-online-tab${isCircuit ? ' is-on' : ''}" role="tab" aria-selected="${isCircuit}" data-online-action="tab" data-tab="circuit">CIRCUIT RANKINGS</button>
          <button type="button" class="tt-online-tab${!isCircuit ? ' is-on' : ''}" role="tab" aria-selected="${!isCircuit}" data-online-action="tab" data-tab="global">GLOBAL DRIVERS · SEASON 1</button>
          <button type="button" class="tt-online-refresh" data-online-action="refresh" ${this.loading ? 'disabled' : ''}>${this.loading ? 'LOADING…' : '↻ REFRESH'}</button>
        </div>
      </div>
      ${isCircuit ? this.renderCircuit(circuitId) : this.renderGlobal()}`
  }
}

/** Small helper for other modules: WR text for one circuit, from cache. */
export function worldRecordText(wr: WorldRecordInfo | null | undefined): string {
  if (!wr) return '—'
  return `${formatLapMs(wr.lapMs)} · ${wr.playerName}`
}

/** Gap text (seconds) used for "compare your results" lines. */
export function resultGapText(lapMs: number, referenceMs: number | null | undefined): string {
  if (referenceMs === null || referenceMs === undefined) return '—'
  return formatGapMs(lapMs - referenceMs)
}
