# APEX RUSH

**The race is yours.**

APEX RUSH is an independently developed 3D browser racing game about accessible racing, vehicle progression and a growing range of circuits and environments.

> **Public alpha (v1.0.0-alpha).** APEX RUSH is in public alpha. The main game modes are playable, but the game is still being refined: bugs, balance changes and unfinished areas are expected. Save data can change between alpha builds.
>
> **Play the public alpha:** https://apex-rush.freebuff.site
>
> Please read the [Public Alpha Notes](docs/PUBLIC-ALPHA.md) and the [Known Issues and Limitations](docs/release/KNOWN-ISSUES.md) before you play. If you would like to help test, start with the [External Tester Guide](docs/EXTERNAL-TESTING-GUIDE.md).

## Play the public alpha

- **Link:** https://apex-rush.freebuff.site
- **No install or account is needed.** Open the link in a modern browser with WebGL 2. Desktop Chrome or Edge with a keyboard, or a touch phone, is recommended.
- **Save data stays in this browser.** Clearing site data, using a private window or switching devices loses your save and your online guest identity. There is no sign-in or cloud save.
- **Online boards show your driver name.** The default name is `DRIVER 07`. Do not use personal details in the driver name.

New here? These pages cover the main questions:

- [Public Alpha Notes](docs/PUBLIC-ALPHA.md) — what the alpha is, what is playable and what to expect.
- [External Tester Guide](docs/EXTERNAL-TESTING-GUIDE.md) — a short set of activities for new testers.
- [External Testing Feedback Form](docs/EXTERNAL-TESTING-FEEDBACK.md) — a template for your feedback.
- [Controls Guide](docs/release/CONTROLS.md) — keyboard, touch and menu controls.
- [Known Issues and Limitations](docs/release/KNOWN-ISSUES.md) — current known problems and the limits of the tested scope.

## What is in this alpha

- **Career Mode:** five tiers from D (Local Racing) to S (World Championship), 13 championships and 37 rounds, with unlocks, objectives, credits, XP and driver levels.
- **Endless Drive:** free lapping on any circuit with AI rivals, four AI difficulty levels, time-of-day and weather options.
- **Time Trial:** solo laps with sector times, saved personal bests and ghosts, online leaderboards and rival ghosts.
- **Garage:** 11 vehicles from Tier D to Tier S, paint and wheel options, and six upgrade categories (engine, transmission, suspension, brakes, tyres, nitro).
- **Five circuits:** Coastal Highway, Neon City, Desert Run, Mountain Pass and Tropical Circuit, each with its own scenery and atmosphere, plus day, sunset, night and rain options.
- **Keyboard controls on desktop and touch controls on phones and tablets.**

See the [Feature Overview](docs/release/FEATURES.md) for the detailed list, and [Release Notes v1.0.0-alpha](docs/release/RELEASE-NOTES-v1.0.0-alpha.md) for the changes in this build.

## Screenshots

The screenshots below show the development build captured for this README. They should not be taken as a guarantee that every detail is final.

### Main menu and racing

| Main menu | On-track gameplay |
|---|---|
| ![APEX RUSH main menu](docs/screenshots/main-menu.png) | ![APEX RUSH gameplay](docs/screenshots/gameplay.png) |

| AI racing | Time Trial |
|---|---|
| ![AI racing](docs/screenshots/ai-racing.png) | ![Time Trial](docs/screenshots/time-trial.png) |

### Vehicles and progression

| Garage | Vehicle selection |
|---|---|
| ![Garage](docs/screenshots/garage.png) | ![Vehicle selection](docs/screenshots/vehicle-selection.png) |

| Vehicle customisation | Vehicle upgrades |
|---|---|
| ![Vehicle customisation](docs/screenshots/vehicle-customisation.png) | ![Vehicle upgrades](docs/screenshots/vehicle-upgrades.png) |

![Career screen](docs/screenshots/career.png)

### Racing environments

| Coastal Highway | Neon City |
|---|---|
| ![Coastal Highway](docs/screenshots/coastal-highway.png) | ![Neon City](docs/screenshots/neon-city.png) |

| Desert Run | Mountain Pass |
|---|---|
| ![Desert Run](docs/screenshots/desert-run.png) | ![Mountain Pass](docs/screenshots/mountain-pass.png) |

![Tropical Circuit](docs/screenshots/tropical-circuit.png)

![Atmosphere and lighting](docs/screenshots/weather-lighting.png)

## External testing

APEX RUSH is ready for external testers. The [External Tester Guide](docs/EXTERNAL-TESTING-GUIDE.md) gives a manageable set of activities (about 30 to 45 minutes) and does not ask you to finish the game. The [Feedback Form](docs/EXTERNAL-TESTING-FEEDBACK.md) covers device, mode, vehicle, track, bugs, performance, controls and suggestions.

Testers have not yet submitted results. This is the preparation stage for external testing.

## Technology

- [Three.js](https://threejs.org/) — 3D rendering.
- [Rapier](https://rapier.rs/) — physics simulation.
- [TypeScript](https://www.typescriptlang.org/) — application logic.
- [Vite](https://vite.dev/) — development server and build tooling.

## Run locally (for developers)

You do not need this section to play the public alpha. Use it to run the latest source code on your own machine. You will need a recent version of [Node.js](https://nodejs.org/).

```bash
git clone https://github.com/cubicsaano-287/APEX-RUSH.git
cd APEX-RUSH
npm install
npm run dev
```

Open the local address printed by Vite in your browser.

Notes for contributors:

- The development server unlocks every vehicle, so it cannot test vehicle requirements. Use the production build or the public site for that.
- `npm run preview` serves the static game only; the online API (`/api/*`) needs the Worker build (`npm run build:site`) on the hosted site or `wrangler dev` locally.
- To create a production build: `npm run build`. For the CrazyGames package (relative paths, no online API calls, output in `dist-cg/`): `npm run build:cg`.
- Checks: `npm run typecheck`, `npm run selfcheck`, `npm run careerSim`. See [Version Information](docs/release/VERSION.md) for the full command list.
- Local runs may contain unreleased changes that are not yet on the public alpha site.

## Development and feedback

APEX RUSH is being developed iteratively. Bug reports, gameplay feedback and constructive suggestions are welcome through the repository's GitHub Issues:

https://github.com/cubicsaano-287/APEX-RUSH/issues

If you would like to contribute code or 3D assets, please open an issue or discussion first so the scope and asset permissions can be agreed before work is integrated. Do not submit assets unless you have the rights to share them and permit the intended use.

## Project ownership and third-party licences

APEX RUSH is an independently developed project. Original project code, branding and creative work remain the property of their respective rights holders. Third-party libraries and any separately sourced assets remain subject to their own licences. See the relevant project files and dependency notices for details.

---

**Repository:** https://github.com/cubicsaano-287/APEX-RUSH
