import { formatNumber } from '../menu/save'
import { TIER_NAMES, formatLapMs, getChampionship, pointsForPosition, raceTypeLabel } from './catalog'
import type { CareerRoundSummary } from './store'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function ordinal(n: number): string {
  const rem100 = n % 100
  if (rem100 >= 11 && rem100 <= 13) return `${n}TH`
  switch (n % 10) {
    case 1:
      return `${n}ST`
    case 2:
      return `${n}ND`
    case 3:
      return `${n}RD`
    default:
      return `${n}TH`
  }
}

function gapText(position: number, gapMs: number, exact: boolean): string {
  if (position === 1) return 'WINNER'
  const s = (gapMs / 1000).toFixed(3)
  return `${exact ? '+' : '~+'}${s}s`
}

/**
 * Build and mount the career race-results overlay. It is appended to
 * document.body, sits above the HUD, and blocks game input. The Continue
 * button is focused so Enter works immediately.
 */
export function mountCareerResultsOverlay(
  parent: HTMLElement,
  summary: CareerRoundSummary,
  onContinue: () => void,
): { element: HTMLElement; dispose: () => void } {
  const s = summary
  const posLabel = ordinal(s.position)
  const champComplete = s.championshipComplete && s.finalPosition !== null
  const podiumClass = s.position === 1 ? 'is-win' : s.position <= 3 ? 'is-podium' : ''
  const nextRoundText = s.nextEventId
    ? `NEXT: ${s.nextEventUnlocked ? 'ROUND ' + (s.round + 1) + ' UNLOCKED' : 'COMPLETE THE CHAMPIONSHIP'}`
    : 'CHAMPIONSHIP DISTANCE COMPLETE'

  const competitorsHtml = s.competitors
    .map((c) => {
      const pts = pointsForPosition(c.position)
      return `
        <tr class="${c.isPlayer ? 'is-player' : ''}" data-competitor-id="${esc(c.id)}" data-competitor-position="${c.position}">
          <td class="cr-pos">${c.position}</td>
          <td class="cr-driver">
            <span class="cr-driver-name">${esc(c.isPlayer ? s.playerName : c.name)}</span>
            ${c.isPlayer ? '<span class="cr-you">YOU</span>' : ''}
          </td>
          <td class="cr-lap">${c.bestLapMs ? formatLapMs(c.bestLapMs) : '--:--.---'}</td>
          <td class="cr-gap">${gapText(c.position, c.gapMs, c.finishTimeMs !== null)}</td>
          <td class="cr-pts">${pts}</td>
        </tr>`
    })
    .join('')

  const objectivesHtml = s.objectives.length
    ? s.objectives
        .map((o) => {
          const state = o.newlyEarned
            ? 'earned'
            : o.met && o.alreadyEarned
              ? 'banked'
              : o.met
                ? 'earned'
                : 'missed'
          const badge = o.newlyEarned
            ? `<span class="cr-obj-bonus">+${formatNumber(o.credits)} CR · +${o.xp} XP</span>`
            : o.met
              ? '<span class="cr-obj-bonus is-banked">BONUS ALREADY BANKED</span>'
              : '<span class="cr-obj-miss">NOT COMPLETED</span>'
          return `
            <li class="cr-obj ${state}" data-objective-id="${esc(o.id)}" data-objective-met="${o.met}" data-objective-new="${o.newlyEarned}">
              <span class="cr-obj-mark">${o.met ? '✓' : '–'}</span>
              <span class="cr-obj-body">
                <span class="cr-obj-label">${esc(o.label)}</span>
                <span class="cr-obj-detail">${esc(o.detail)}</span>
              </span>
              ${badge}
            </li>`
        })
        .join('')
    : '<li class="cr-obj is-empty">No optional objectives on this event.</li>'

  const standingsHtml = s.standings
    .map(
      (row) => `
        <tr class="${row.isPlayer ? 'is-player' : ''}">
          <td class="cr-pos">${row.position}</td>
          <td class="cr-driver"><span class="cr-driver-name">${esc(row.isPlayer ? s.playerName : row.name)}</span>${row.isPlayer ? '<span class="cr-you">YOU</span>' : ''}</td>
          <td class="cr-pts">${row.points}</td>
        </tr>`,
    )
    .join('')

  const objectiveCredits = s.credits.objectives
  const objectiveXp = s.xp.objectives
  const levelUp = s.xp.levelAfter > s.xp.levelBefore
  const xpPct = Math.max(0, Math.min(100, Math.round((s.xp.into / Math.max(1, s.xp.need)) * 100)))
  const bestKeptNote =
    !s.improved && s.isReplay
      ? `<div class="cr-kept-note">Best result kept: P${s.storedPosition} · ${s.storedPoints} PTS. This race paid replay rewards only.</div>`
      : ''

  const el = document.createElement('div')
  el.id = 'career-results'
  el.className = 'cr-results'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', 'Race results')
  el.dataset.eventId = s.eventId
  el.dataset.position = String(s.position)
  el.innerHTML = `
    <div class="cr-results__backdrop"></div>
    <div class="cr-results__panel">
      <header class="cr-res-head">
        <div class="cr-res-topline">
          <span class="cr-kicker">TIER ${s.tier} · ${esc(TIER_NAMES[s.tier])} · ROUND ${s.round} / ${s.totalRounds}</span>
          <span class="cr-res-flag">${s.isReplay ? 'REPLAY COMPLETE' : 'RACE COMPLETE'}</span>
        </div>
        <div class="cr-res-title-row">
          <div class="cr-res-finish ${podiumClass}">
            <div class="cr-res-pos" data-result-position="${s.position}">P${s.position}</div>
            <div class="cr-res-pos-label">${posLabel} PLACE · ${esc(s.eventName.toUpperCase())}</div>
          </div>
          <div class="cr-res-event">
            <div class="cr-res-champ">${esc(s.championshipTitle)}</div>
            <div class="cr-res-meta">${esc(raceTypeLabel(s.raceType))} · ${s.laps} LAPS · ${esc(s.vehicleName.toUpperCase())}${s.clean ? ' · CLEAN RACE' : ''}</div>
          </div>
        </div>
        <div class="cr-res-stats">
          <div class="cr-res-stat"><span class="cr-stat-label">RACE TIME</span><span class="cr-stat-value" data-result-race-time>${formatLapMs(s.totalTimeMs)}</span></div>
          <div class="cr-res-stat"><span class="cr-stat-label">BEST LAP</span><span class="cr-stat-value" data-result-best-lap>${formatLapMs(s.bestLapMs)}</span></div>
          <div class="cr-res-stat"><span class="cr-stat-label">CHAMPIONSHIP POINTS</span><span class="cr-stat-value accent" data-result-points="${s.points}">+${s.points} PTS</span></div>
          <div class="cr-res-stat"><span class="cr-stat-label">CONTACTS</span><span class="cr-stat-value">${s.clean ? '0 · CLEAN' : 'INCIDENTS'}</span></div>
        </div>
        ${bestKeptNote}
      </header>

      <div class="cr-res-grid">
        <section class="cr-res-panel cr-res-classification" aria-label="Race classification">
          <div class="cr-panel-head"><span class="cr-panel-title">RACE CLASSIFICATION</span><span class="cr-panel-sub">5 CARS · ${esc(raceTypeLabel(s.raceType))} · ${s.laps} LAPS</span></div>
          <table class="cr-table">
            <thead><tr><th>POS</th><th>DRIVER</th><th>BEST LAP</th><th>GAP</th><th>PTS</th></tr></thead>
            <tbody>${competitorsHtml}</tbody>
          </table>
          <div class="cr-res-champ-box">
            <div class="cr-panel-head">
              <span class="cr-panel-title">${esc(s.championshipShort)} STANDINGS</span>
              <span class="cr-panel-sub">AFTER ROUND ${s.round} / ${s.totalRounds}</span>
            </div>
            <table class="cr-table cr-table--compact">
              <thead><tr><th>POS</th><th>DRIVER</th><th>PTS</th></tr></thead>
              <tbody>${standingsHtml}</tbody>
            </table>
          </div>
        </section>

        <div class="cr-res-side">
          ${
            champComplete
              ? `<section class="cr-res-banner" data-championship-complete="true" data-final-position="${s.finalPosition}">
                  <div class="cr-banner-kicker">${esc(s.championshipShort)} · ${esc(TIER_NAMES[s.tier])}</div>
                  <div class="cr-banner-title">CHAMPIONSHIP COMPLETE</div>
                  <div class="cr-banner-result">${ordinal(s.finalPosition ?? s.position)} IN THE FINAL STANDINGS</div>
                  <div class="cr-banner-note">${
                    s.championshipFirstCompletion
                      ? 'Final standings saved. Championship bonus paid.'
                      : 'Final standings saved. Championship bonus was already paid.'
                  }</div>
                </section>`
              : `<section class="cr-res-nextround">
                  <div class="cr-nextround-kicker">${esc(nextRoundText)}</div>
                  <div class="cr-nextround-text">${s.roundsCompleted} of ${s.totalRounds} rounds complete · ${s.championshipTitle} · ${s.championshipShort}</div>
                </section>`
          }

          <section class="cr-res-panel cr-res-rewards" aria-label="Rewards">
            <div class="cr-reward-col">
              <div class="cr-reward-head"><span class="cr-panel-title">CREDITS</span><span class="cr-reward-total" data-result-credits="${s.credits.total}">+${formatNumber(s.credits.total)} CR</span></div>
              <ul class="cr-breakdown">
                <li><span>Race finish · P${s.position}${s.isReplay ? ' (replay)' : ''}</span><b>+${formatNumber(s.credits.race)}</b></li>
                <li><span>Objectives</span><b data-result-objective-credits="${objectiveCredits}">+${formatNumber(objectiveCredits)}</b></li>
                <li><span>Championship bonus</span><b data-result-championship-credits="${s.credits.championshipBonus}">+${formatNumber(s.credits.championshipBonus)}</b></li>
              </ul>
            </div>
            <div class="cr-reward-col">
              <div class="cr-reward-head"><span class="cr-panel-title">XP</span><span class="cr-reward-total xp" data-result-xp="${s.xp.total}">+${formatNumber(s.xp.total)} XP</span></div>
              <ul class="cr-breakdown">
                <li><span>Race finish · P${s.position}${s.isReplay ? ' (replay)' : ''}</span><b>+${formatNumber(s.xp.race)}</b></li>
                <li><span>Objectives</span><b data-result-objective-xp="${objectiveXp}">+${formatNumber(objectiveXp)}</b></li>
                <li><span>Championship bonus</span><b data-result-championship-xp="${s.xp.championshipBonus}">+${formatNumber(s.xp.championshipBonus)}</b></li>
              </ul>
              <div class="cr-level">
                <div class="cr-level-top"><span>LEVEL ${s.xp.levelAfter}</span><span>${s.xp.into} / ${s.xp.need} XP</span></div>
                <div class="cr-bar"><div class="cr-bar-fill xp" style="width:${xpPct}%"></div></div>
                <div class="cr-level-note" data-result-level>${levelUp ? `LEVEL UP · LEVEL ${s.xp.levelBefore} → LEVEL ${s.xp.levelAfter}` : `LEVEL ${s.xp.levelAfter} PROGRESS`}</div>
              </div>
            </div>
          </section>

          <section class="cr-res-panel cr-res-objectives" aria-label="Event objectives">
            <div class="cr-panel-head"><span class="cr-panel-title">EVENT OBJECTIVES</span><span class="cr-panel-sub">OPTIONAL · BONUS REWARDS</span></div>
            <ul class="cr-obj-list">${objectivesHtml}</ul>
          </section>

          <section class="cr-res-next" data-next-tier="${s.unlockedTier ?? ''}">
            <div class="cr-panel-head">
              <span class="cr-panel-title">${s.unlockedTier ? `TIER ${s.unlockedTier} UNLOCKED` : 'NEXT UNLOCK PROGRESS'}</span>
              <span class="cr-panel-sub">${s.nextUnlock.pct}%</span>
            </div>
            <div class="cr-next-title">${esc(s.nextUnlock.title)}</div>
            <div class="cr-next-req">${esc(s.nextUnlock.requirement)}</div>
            <div class="cr-bar"><div class="cr-bar-fill" style="width:${s.nextUnlock.pct}%"></div></div>
            <div class="cr-next-detail">${esc(s.nextUnlock.detail)}</div>
            ${
              s.newlyUnlockedChampionships.length
                ? `<div class="cr-unlocked-note">NEW CHAMPIONSHIPS: ${s.newlyUnlockedChampionships
                    .map((id) => esc((getChampionship(id)?.title ?? id).toUpperCase()))
                    .join(' · ')}</div>`
                : ''
            }
          </section>
        </div>
      </div>

      <footer class="cr-res-foot">
        <span class="cr-saved-note">PROGRESS SAVED · CREDITS, XP AND STANDINGS UPDATED</span>
        <button type="button" id="career-results-continue" class="cr-btn cr-btn--primary cr-btn--continue">CONTINUE TO CAREER →</button>
      </footer>
    </div>
  `

  parent.appendChild(el)

  let disposed = false
  const btn = el.querySelector<HTMLButtonElement>('#career-results-continue')
  const go = (): void => {
    if (disposed) return
    disposed = true
    onContinue()
  }
  btn?.addEventListener('click', go)
  // Focus on the next frame so the overlay is visible before the focus ring shows.
  window.setTimeout(() => {
    if (!disposed && btn && document.body.contains(btn)) btn.focus({ preventScroll: true })
  }, 30)

  return {
    element: el,
    dispose: () => {
      disposed = true
      el.remove()
    },
  }
}
