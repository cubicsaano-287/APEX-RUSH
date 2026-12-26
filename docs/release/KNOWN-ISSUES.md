# APEX RUSH v1.0.0-alpha — Known Issues and Limitations

Severity: Critical (game does not load or play), High (major system broken),
Medium (noticeable problem, game still playable), Low (minor visual, audio or
usability issue).

No Critical or High issue is open for this release. The items below are
Medium and Low, and limits of the tested scope.

## Open issues

### Medium

1. **Initial load is heavy (about 17.6 MB of models before the menu).** The
   menu waits for all imported car models: `apex-gp.glb` 7.55 MB, `s-tier-gt.glb`
   2.68 MB, `a-tier-gt.glb` 2.55 MB, `vortex-fw.glb` 2.50 MB, and 9 smaller
   files. On the local preview the menu was usable in about 1.6–2.5 s (wall,
   headless). On a slow mobile connection the first load can take much longer.
   Not changed in RC1: deferring the model preload changes how the menu builds
   the showroom and was judged too risky for this release.
2. **Asset caching uses revalidation only.** Hashed JS, CSS and model files
   are served with `Cache-Control: public, max-age=0, must-revalidate` and an
   ETag. A second visit gets `304 Not Modified` (checked on the live site), but
   there is no long-lived cache header. Not changed: it is hosting/worker
   configuration.
3. **Large `records-*.js` chunk (296 kB, 92 kB gzip).** It holds the career
   data and the menu code. It is split from the 3D engine, but still the
   largest app chunk.
4. **Career summary at Tier S.** The header shows "ALL TIERS UNLOCKED · 100%"
   while 2 win-gated championships (and their cars) can still be locked. The
   round screen explains the lock correctly.
5. **Traffic incidents in AI races.** Rivals sometimes get a very slow lap
   (for example one rival in Neon Normal: best 33.8 s, slow lap 45.9 s) and
   traffic mode changes often on Neon and Tropical. The difficulty order
   Beginner > Normal > Hard > Expert holds on all 5 circuits, but the gap
   Hard → Expert is small on Desert (0.9%).
6. **Wet-race AI spacing is smaller.** In rain the Normal/Hard/Expert gaps
   shrink on Coastal and Mountain. The order still holds.
Fixed in RC1: **Career ENTER RACE below the fold on desktop windows.** At more
than 1180 px width the round-card action row (ENTER RACE, GARAGE, selected car)
is pinned to the bottom of the Career scroll area. At 1180 px width or less the
bottom enter bar is shown. See `docs/PUBLIC-ALPHA-RC1-REPORT.md` section 5.

### Low

7. **A long total career.** 31 rounds need about 4.5–5.3 hours of driving
   (15 to 25 lap endurance rounds). This is by design.
8. **Collection cost.** All 11 cars cost 545,000 CR in total; one pass of the
   career pays less. Buying every car needs extra races. The 7 cars on the
   main path cost 192,000 CR and are affordable with 0 to 1 replay for the
   strong and average test profiles.
9. **Finished AI keep driving** until the player finishes. Results are
   correct; a finished rival can still be seen on track.
10. **Stat-sheet top speed** is about 10% higher than the real top speed on
    track.
11. **`?weather=rain` on the `?play=1` direct link** is overridden by the
    save's "Start weather" setting.
12. **Preview server console error.** On `vite preview` the menu calls
    `POST /api/players` and gets 404, because the preview server has no Worker.
    The browser logs this as a console error. On the hosted site the API
    answers (`/api/health` 200, `/api/leaderboard` 200, checked on the live
    site).
13. **`/favicon.ico`** is not a file. On the hosted site the SPA fallback
    answers 200 `text/html`; on `vite preview` it can be a 404 console message.
    The page icon itself (`/favicon.svg`) loads.
14. **Test and tool handles stay in the production bundle.**
    `window.__apex`, `__menu`, `__career`, `__timetrial` and the deep links
    `?play=1`, `?tt=1`, `?career=1`, `?timetrial=1` are kept on purpose for
    tools and automated tests. They need the URL flag or the browser console;
    they do not change normal play. The audio bench (`?audioDemo=1`) is now
    development-only.

## Online service limits

- **Guest identity only.** Records belong to a browser profile. Clearing site
  data or using another device loses the online identity. No sign-in, account
  recovery or cross-device profile.
- **Display names are not unique.** Identity is a hidden player id.
- **Upgrades and weather are not separated on online boards.** A tuned car
  shares a board with a stock car, and a wet lap is ranked with dry laps.
- **Validation is heuristic.** The server checks data shape, physical limits
  and path fit; it cannot replay the physics.
- **Seasonal points, rewards and per-week locked boards are not built.** The
  Season 1 banner says so.
- **Favourite rival ghosts are device-local.**

## Test scope limits

- **No human playthrough.** All career, race and UI results come from
  automated drivers and scripts. Car handling and fun were not judged by a
  person.
- **The full 31-round driving run was not repeated on the RC build.** It was
  done on the same gameplay code at commit `2c9149d` (strong and average
  profiles). RC1 changes only the version marks, the dev-only audio bench gate
  and documentation. Progression was re-checked on RC1 with `bun run
  careerSim` and `bun run selfcheck`.
- **Firefox, Safari, real Android and real iOS devices were not tested.**
- **Audible sound was not verified.** The Web Audio context starts and runs
  with no error in headless Chrome, but the headless browser has no audio
  output device.
- **Real-GPU mobile frame rate was not measured.** Mobile checks used desktop
  Chromium emulation; the headless software renderer is far below real speed.
- **Wet career rounds were not raced** in the distance test pass; only night
  dry rounds were driven.
