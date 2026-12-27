# APEX RUSH v1.0.0-alpha — Browser and Device Requirements

## Needed by the game

- A browser with **WebGL 2** and **WebAssembly** (Rapier physics runs as WASM).
- Support for modern ES modules and ES2023 features.
- **localStorage** and **IndexedDB/sessionStorage** available (saves and
  records). Private or blocked storage stops save and record persistence.
- **Web Audio** for sound (optional; the game runs without sound output).
- **Touch screen** for on-screen touch controls; keyboard for desktop play.
- Screen size: 1280×720 or larger is recommended on desktop. The layout also
  fits phones from 320×568 portrait, and 844×390 landscape in a race.
- An internet connection for online leaderboards and online ghosts. The game
  works offline; online boards are not available then.

## Tested in this release

All desktop browser tests were automated, headless on Windows 11. They ran on
the production build (`vite preview`) and, on 26 December 2026, on the live
site (`https://apex-rush.freebuff.site`, commit `7a6ac89`). Mobile checks used
Chromium device emulation, not a real phone.

| Platform | Version / mode | Result |
| --- | --- | --- |
| Desktop Chrome | 159.0.8154.113, headless, software GL (SwiftShader) | Tested on local preview: 20/21 (1 expected preview API 404) |
| Desktop Chrome | 159.0.8154.113, headless, hardware GL | Tested: 20/21 on local preview, 59.7 fps; live site: menu, Career, Time Trial, Garage, Endless Drive race start, keyboard controls, pause (23/23 accessibility check) |
| Desktop Edge | 159.0.4402.78, headless, software GL | Tested on local preview: 20/21 (1 expected preview API 404) |
| Mobile Chrome (Android) | Chromium emulation 390×844, touch events | Emulation tested: 18/18 locally; live site menu + touch GAS race check. Real device not tested |
| Mobile Chrome (Android) | Emulation 360×640, 320×568, 844×390 landscape | Layout tested in emulation. Real device not tested |
| Desktop Firefox | Not installed on the test machine | **Not verified** |
| Mobile Safari (iOS) | No Safari/iOS device or simulator available | **Not verified** |

Notes:
- Software GL (SwiftShader) ran the race at about 1 frame per second in the
  headless test. This is a limit of the headless software renderer, not a
  measured device frame rate. Hardware GL ran at 59.7 fps (measured on the
  local preview in the RC pass; not re-measured on the live site).
- Real-device compatibility on Android and iOS cannot be claimed from this
  test. Check on at least one real Android phone and one real iPhone before or
  during the public alpha.
- Firefox support is expected by the technology used (WebGL 2, WASM, ES
  modules) but was not tested.
