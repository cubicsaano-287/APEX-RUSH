import { formatLapMs, getCircuit } from './circuits'
import { benchmarkStripHtml } from './benchmarks'
import { getCachedWorldRecords } from './online'
import { invalidReasonText } from './timing'
import type { TimeTrialResultActions, TimeTrialSummary } from './types'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function lapSectorText(sectors: [number, number, number] | null): string {
  if (!sectors) return '—'
  return sectors.map((v) => (v / 1000).toFixed(2)).join(' / ')
}

/**
 * Build and mount the Time Trial results screen. It blocks game input and
 * offers Retry, Change vehicle, Change circuit and Main menu actions.
 */
export function mountTimeTrialResults(
  parent: HTMLElement,
  summary: TimeTrialSummary,
  actions: TimeTrialResultActions,
): { element: HTMLElement; dispose: () => void } {
  const s = summary
  const circuit = getCircuit(s.circuitId)
  const onlineWr = getCachedWorldRecords()[s.circuitId]
  const benchStrip = benchmarkStripHtml(s.circuitId, {
    lapMs: s.bestLapMs,
    onlineWr: onlineWr ? { lapMs: onlineWr.lapMs, playerName: onlineWr.playerName } : null,
    title: 'BENCHMARK MEDALS',
  })
  const newRecord = s.improved && s.newBestMs !== null
  const improvementText =
    s.improvementMs !== null && s.improvementMs > 0
      ? `−${(s.improvementMs / 1000).toFixed(3)} s`
      : s.previousBestMs === null
        ? 'FIRST RECORD'
        : ''

  const lapsHtml = s.laps.length
    ? s.laps
        .map((lap) => {
          const pbBadge = lap.isPersonalBest ? '<span class="tt-pill tt-pill--pb">PB</span>' : ''
          const status = lap.valid ? 'VALID' : invalidReasonText(lap.invalidReason).replace('LAP INVALID · ', '')
          return `
            <tr class="${lap.valid ? '' : 'is-invalid'} ${lap.isPersonalBest ? 'is-pb' : ''}" data-tt-lap="${lap.lap}" data-valid="${lap.valid}">
              <td class="tt-td-num">${lap.lap}</td>
              <td class="tt-td-time">${formatLapMs(lap.timeMs)}${pbBadge}</td>
              <td class="tt-td-sec">${lapSectorText(lap.sectorMs)}</td>
              <td class="tt-td-status">${esc(status)}</td>
            </tr>`
        })
        .join('')
    : '<tr class="is-empty"><td colspan="4">No laps completed in this session.</td></tr>'

  const sectorRows = [0, 1, 2]
    .map((i) => {
      const best = s.sectorBestMs[i]
      const cum = s.sectorCumMs
      const pbSplit = cum ? (i === 0 ? cum[0] : cum[i] - cum[i - 1]) : null
      return `
        <tr data-tt-sector-record="${i + 1}">
          <td class="tt-td-num">S${i + 1}</td>
          <td class="tt-td-time" data-tt-sector-best="${i + 1}">${best !== null ? formatLapMs(best) : '—'}</td>
          <td class="tt-td-sec">${pbSplit !== null ? formatLapMs(pbSplit) : '—'}</td>
        </tr>`
    })
    .join('')

  const el = document.createElement('div')
  el.id = 'tt-results'
  el.className = 'tt-results'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', 'Time Trial results')
  el.dataset.improved = String(s.improved)
  el.dataset.newBest = String(newRecord)
  el.dataset.completedLaps = String(s.completedLaps)
  el.dataset.validLaps = String(s.validLaps)
  el.innerHTML = `
    <div class="tt-results__backdrop"></div>
    <div class="tt-results__panel">
      <header class="tt-res-head">
        <div class="tt-res-topline">
          <span class="tt-kicker">TIME TRIAL · ${esc(s.layoutName)}${circuit ? ` · ${(circuit.lengthM / 1000).toFixed(2)} KM` : ''}</span>
          <span class="tt-res-flag${newRecord ? ' is-record' : ''}">${s.endedEarly ? 'SESSION ENDED' : 'SESSION COMPLETE'}</span>
        </div>
        <div class="tt-res-title-row">
          <div class="tt-res-title-block">
            <h2 class="tt-res-title">${esc(s.circuitName)}</h2>
            <div class="tt-res-meta" data-tt-vehicle="${esc(s.vehicleId)}">${esc(s.vehicleName)} · TIER ${esc(s.vehicleTier)} · ${esc(s.vehicleDiscipline)}</div>
          </div>
          ${
            newRecord
              ? `<div class="tt-res-record" data-tt-new-record="true">
                  <span class="tt-res-record-kicker">NEW PERSONAL BEST</span>
                  <b class="tt-res-record-time">${formatLapMs(s.newBestMs)}</b>
                  <em class="tt-res-record-gain">${esc(improvementText)}</em>
                </div>`
              : summary.validLaps > 0
                ? `<div class="tt-res-record is-flat">
                    <span class="tt-res-record-kicker">PERSONAL BEST KEPT</span>
                    <b class="tt-res-record-time">${formatLapMs(s.newBestMs)}</b>
                    <em class="tt-res-record-gain">NO IMPROVEMENT</em>
                  </div>`
                : ''
          }
        </div>
      </header>

      <div class="tt-res-stats">
        <div class="tt-res-stat"><span class="tt-stat-label">TOTAL SESSION TIME</span><span class="tt-stat-value" data-tt-total>${formatLapMs(s.totalSessionMs)}</span></div>
        <div class="tt-res-stat"><span class="tt-stat-label">COMPLETED LAPS</span><span class="tt-stat-value" data-tt-laps="${s.completedLaps}">${s.completedLaps}${s.totalLapsPlanned > 0 ? ` / ${s.totalLapsPlanned}` : ''}</span></div>
        <div class="tt-res-stat"><span class="tt-stat-label">BEST LAP</span><span class="tt-stat-value accent" data-tt-best="${s.bestLapMs ?? ''}">${formatLapMs(s.bestLapMs)}</span></div>
        <div class="tt-res-stat"><span class="tt-stat-label">AVERAGE LAP</span><span class="tt-stat-value" data-tt-average="${s.averageLapMs ?? ''}">${formatLapMs(s.averageLapMs)}</span></div>
        <div class="tt-res-stat"><span class="tt-stat-label">PREVIOUS PB</span><span class="tt-stat-value" data-tt-prev-pb="${s.previousBestMs ?? ''}">${formatLapMs(s.previousBestMs)}</span></div>
        <div class="tt-res-stat${newRecord ? ' is-new' : ''}"><span class="tt-stat-label">NEW PB</span><span class="tt-stat-value" data-tt-new-pb="${newRecord ? (s.newBestMs ?? '') : ''}">${newRecord ? formatLapMs(s.newBestMs) : '—'}</span></div>
      </div>

      ${benchStrip ? `<div class="tt-res-bench">${benchStrip}</div>` : ''}

      <div class="tt-res-grid">
        <section class="tt-res-panel tt-res-laps" aria-label="Session laps">
          <div class="tt-panel-head"><span class="tt-panel-title">SESSION LAPS</span><span class="tt-panel-sub">${s.validLaps} VALID OF ${s.completedLaps} COMPLETED</span></div>
          <table class="tt-table">
            <thead><tr><th>LAP</th><th>TIME</th><th>SECTORS (S)</th><th>STATUS</th></tr></thead>
            <tbody>${lapsHtml}</tbody>
          </table>
        </section>

        <div class="tt-res-side">
          <section class="tt-res-panel tt-res-sectors" aria-label="Sector records">
            <div class="tt-panel-head"><span class="tt-panel-title">SECTOR RECORDS</span><span class="tt-panel-sub">${esc(s.vehicleName)}</span></div>
            <table class="tt-table tt-table--compact">
              <thead><tr><th>SECTOR</th><th>BEST SECTOR</th><th>PB LAP SPLIT</th></tr></thead>
              <tbody>${sectorRows}</tbody>
            </table>
            <div class="tt-res-ghost-note" data-tt-ghost-saved="${s.ghostSaved}">
              ${s.ghostSaved ? 'PB ghost saved. It will appear on your next run.' : s.newBestMs !== null ? 'No new ghost was saved this session.' : 'PB ghost unchanged.'}
            </div>
          </section>

          <section class="tt-res-panel tt-res-online-panel" aria-label="Online submission">
            <div class="tt-panel-head"><span class="tt-panel-title">SEASON 1 ONLINE</span><span class="tt-panel-sub">WORLD LEADERBOARD</span></div>
            <div id="tt-res-online" class="tt-res-online" data-state="pending" aria-live="polite">
              <b class="tt-res-online-label">CHECKING LAP…</b>
              <span class="tt-res-online-detail">Sending your personal best and ghost to the online checker.</span>
            </div>
          </section>

          <section class="tt-res-panel tt-res-info" aria-label="Session details">
            <div class="tt-panel-head"><span class="tt-panel-title">SESSION DETAILS</span><span class="tt-panel-sub">SAVED LOCALLY</span></div>
            <dl class="tt-res-dl">
              <div><dt>CIRCUIT</dt><dd data-tt-circuit="${esc(s.circuitId)}">${esc(s.circuitName)}</dd></div>
              <div><dt>LAYOUT</dt><dd>${esc(s.layoutName)}${s.layoutShared ? ' (shared by all venues)' : ''}</dd></div>
              <div><dt>VEHICLE</dt><dd>${esc(s.vehicleName)}</dd></div>
              <div><dt>IMPROVEMENT</dt><dd data-tt-improvement="${s.improvementMs ?? ''}">${improvementText || '—'}</dd></div>
            </dl>
            <p class="tt-res-note">Time Trial saves personal bests, sector records and ghosts only. No XP, credits or championship points are awarded.</p>
          </section>
        </div>
      </div>

      <footer class="tt-res-actions">
        <button type="button" id="tt-res-retry" class="tt-btn tt-btn--primary">RETRY <span aria-hidden="true">↻</span></button>
        <button type="button" id="tt-res-vehicle" class="tt-btn">CHANGE VEHICLE</button>
        <button type="button" id="tt-res-circuit" class="tt-btn">CHANGE CIRCUIT</button>
        <button type="button" id="tt-res-menu" class="tt-btn tt-btn--ghost">MAIN MENU</button>
      </footer>
    </div>
  `
  parent.appendChild(el)

  let disposed = false
  const wire = (id: string, fn: () => void): void => {
    const btn = el.querySelector<HTMLButtonElement>(`#${id}`)
    btn?.addEventListener('click', () => {
      if (disposed) return
      fn()
    })
  }
  wire('tt-res-retry', actions.onRetry)
  wire('tt-res-vehicle', actions.onChangeVehicle)
  wire('tt-res-circuit', actions.onChangeCircuit)
  wire('tt-res-menu', actions.onMenu)
  const retryBtn = el.querySelector<HTMLButtonElement>('#tt-res-retry')
  window.setTimeout(() => {
    if (!disposed && retryBtn && document.body.contains(retryBtn)) retryBtn.focus({ preventScroll: true })
  }, 30)

  return {
    element: el,
    dispose: () => {
      disposed = true
      el.remove()
    },
  }
}
