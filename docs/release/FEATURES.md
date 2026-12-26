# APEX RUSH v1.0.0-alpha — Feature Overview

This is what the build contains. It lists the existing game, not new features.

## Game modes

### Career Mode
- Five tiers: D (Local Racing), C (Regional Racing), B (National Racing),
  A (European Racing) and S (World Championship).
- 13 championships and 37 rounds. Tier D: 2 championships, Tier C: 2, Tier B: 3,
  Tier A: 3, Tier S: 3.
- Championships: Coastal Rookie Cup, Neon City Club Series, Regional Circuit
  Series, Regional Summer Tour, National GT Cup, National Open Wheel Series,
  National Endurance 300, European GT Masters, European Endurance Classic,
  European Open Wheel Cup, APEX GT World Championship, World Open Wheel Grand
  Prix, 24-Hour Endurance World Final.
- Each round has a lap count, a vehicle class rule, grid, rivals and bonus
  objectives (podium, lap target, clean race, beat rival, vehicle class).
- Rewards: credits and XP per round and per championship; a first pass pays
  full credits and XP. A replay pays 50% of race credits and XP, no second
  championship bonus, and objectives pay once.
- Unlocks: tiers open by completing any championship in the previous tier.
  Some cars need a championship requirement, a driver level or credits.
- Results overlay, standings and round-by-round progression, saved in the
  browser.

### Endless Drive
- Free race on any circuit with AI rivals.
- AI difficulty: Beginner, Normal, Hard, Expert.
- Start time: Auto, Day, Sunset, Night. Start weather: Clear, Rain.
- Camera modes: Chase, Far Chase, Hood. Effects quality: High, Low.

### Time Trial
- Lap timing with best and last lap, personal best records and saved ghost.
- Ghost replay and rival ghost on the circuit.
- Online leaderboards and online ghosts through the Season 1 API
  (`/api/leaderboard`, `/api/records`, `/api/ghost/<id>`, `/api/season`,
  `/api/health`), with local cache when offline.
- Leaderboard hub on the main menu (LEADERBOARDS screen) with world records,
  favourite rival ghosts and a Season 1 banner. Seasonal points and rewards are
  not built yet.

## Garage

- 11 vehicles, Tier D to Tier S:
  - D: KESTREL 07 (starter), KESTREL ENDURO
  - C: VESPER GT, VORTEX FW
  - B: TALON GT, TALON R
  - A: AURELIA RS, APEX FW
  - S: SOVEREIGN S, SOVEREIGN 24, APEX GP
- Disciplines: GT, Open Wheel and Endurance, with class rules in Career.
- Paint colours (6) and wheel finishes (5); vehicle customisation view.
- Upgrades: upgrade levels from 0 to 30 with cost per level.
- Vehicle models: 8 supplied GT/endurance models and 5 open-wheel models,
  with a generated body fallback if a model fails to load.

## Circuits and environments

- Coastal Highway, Neon City, Desert Run, Mountain Pass, Tropical Circuit.
- Each environment has its own track layout, scenery, lighting and atmosphere.
- Time of day and weather (clear or rain) change lighting, grip and visuals.

## Driving and presentation

- Three.js rendering, Rapier physics (60 Hz fixed step).
- Nitro boost, handbrake/drift, reset to track, camera change.
- AI drivers with four settings and per-championship strength in Career.
- HUD: lap, time, best, last, position, nitro, speed, RPM, gear, minimap,
  camera, environment and climate chips.
- Audio: engine, drive, ambience and UI sounds made with Web Audio; mute and
  volume settings; pause panel with audio and climate controls.
- Touch controls (GAS, BRAKE, LEFT, RIGHT, NITRO, DRIFT, PAUSE, CAM, RESET)
  when a coarse pointer or touch is detected.

## Menu, profile and settings

- Screens: Home, Play, Garage, Profile, Statistics, Leaderboards, Settings.
- Driver profile: name, level and XP, credits, statistics and records.
- Settings: graphics (effects quality, start time, start weather), audio,
  controls (keyboard layout BOTH / WASD / ARROWS), camera, driving (steering
  response, wet road grip, AI difficulty).
- Save data in browser localStorage; settings and progress survive reload.

## Online service (hosted site)

- Cloudflare Worker + D1 + R2 on the Freebuff Sites project, routes under
  `/api/*`; static game assets served for all other paths with SPA fallback.
- Guest driver identity (no sign-in). Server validates and rate-limits
  submissions; flagged records are hidden from public boards.
