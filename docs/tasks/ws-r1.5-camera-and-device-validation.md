# Task WS-R1.5 — Responsive playfield and camera evidence

## Task metadata

- **Status:** WS-R1.5 and WS-R1 closed on 2026-12-01 after Dimi reported that the latest build worked in the browser and on the mobile device.
- **Task group:** [WS-R1](../features/wave-survivor-delivery-plan.md#ws-r1-build-the-larger-world-and-centered-camera).
- **Owner:** Dimi and the implementer choose the final camera settings. Dimi supplies device observations and playability acceptance.
- **Last updated:** 2026-12-01.
- **Related documentation:** [R0 measurement procedure](ws-r0-baseline-and-contracts.md#repeatable-measurement-procedure), [R1.1–R1.2 camera and input](ws-r1.1-r1.2-world-camera.md) and [R1.4 encounter](ws-r1.4-charger-and-distant-survivors.md).

## Requested outcome

Play the current encounter on usable portrait and landscape mounts. Compare one candidate on repeatable viewports, then choose the world and camera settings with Dimi using browser and phone evidence.

## Files changed

- `games/wave-survivor/demo/index.html` fits the landscape mount to the available browser space with a 1,920 × 1,080 CSS-pixel ceiling and centers desktop menus over the playfield. Portrait keeps a 9:16 mount and has a useful minimum width in short windows and at enlarged text. Keyboard focus stays visible inside the Canvas.
- `games/wave-survivor/src/renderer/AspectFit.ts` replaces the 1.5× logical scale limit with the same absolute display ceiling on both axes. `AspectFit.test.ts` and `CanvasGameRenderer.test.ts` cover uniform fit, offset mounts, centered letterboxing and the maximum backing size.
- `e2e/wave-survivor/demo.spec.ts` exercises the default frame through portrait, landscape, Pause and desktop resizing at 1,920 × 1,080 and 2,560 × 1,440. The checks verify that the same Canvas and attempt survive the resize, and exercise desktop dialogs, enlarged text and keyboard focus.
- The delivery plan links to this record. Measurement scripts, raw results and device capture instructions live in private local evidence.

## Main decisions

The production standalone uses `pnpm -F @funkspace/wave-survivor demo:build` and `demo:preview`. The desktop enlargement and subsequent dialog update are based on `7fe8edfe30d4be9c76419734fe87eec888eb53e0` with pre-dialog working source diff SHA-256 `c613166829e1b61453e4d885cabf8fa76b275693b907e1b7857aa67aa342fb9a`. The built script is `assets/index-DoETvym0.js` and the production HTML SHA-256 is `e82e12a2e934bdf64f2b63e17f86b74284cf43298639982d858e9fb19c011a5d`. The port 4173 preview served that HTML and bundle byte for byte before the dialog update.

The standalone frame uses available landscape width and height with space for page controls. The renderer uniformly fits and centers the logical view in the mount and limits it to 1,920 × 1,080 CSS pixels, with backing DPR capped at 2. At 1,920 × 1,080 browser size, the fitted Canvas grew from 960 × 540 to about 1,607 × 904. At 2,560 × 1,440 it reaches the full 1,920 × 1,080 display ceiling. The 390 × 844 portrait and 640 × 360 landscape profiles retain the same fitted dimensions as the first responsive candidate.

| Parameter           | R1.4 value through R1.5       | Final decision                                                                         |
| ------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| Legal world         | 1,440 × 1,440 at (−540, −400) | Keep. The tested edge movement and encounters fit these bounds.                        |
| Reference view area | 230,400 square world units    | Keep. The matched scenarios retain the same visible area across orientations.          |
| Aspect band         | 9:16 through 16:9             | Keep. Landscape adds horizontal sightline and wider mounts retain a legible 16:9 view. |

Dimi accepted the current build after testing in a browser and on a mobile device. The final settings keep the measured values. The desktop enlargement changes how large the view appears on screen.

## Validation performed

### Software geometry and encounters

Measured the production standalone in headless Chromium 140.0.7339.186 on arm64 macOS 26.7.1 on AC power. The eight viewport profiles used emulated DPR 1, 2 and 3. Across the 24 combinations, the fixture recorded 216 fixed poses, 48 matched normal and charger encounters, and 24 joystick contacts. The default HTML was used for mount and control checks. The scripted poses and encounters used the same HTML and compiled runtime modules with private fixture setup and seed `0x5eed_c0de`. The layout trace resized the same attempt from 390 × 844 portrait to 844 × 390 landscape during play, restored portrait while paused and resumed.

| Browser fixture           | Mount in CSS pixels | Fitted Canvas in CSS pixels |
| ------------------------- | ------------------: | --------------------------: |
| 390 × 844 portrait        |        348.75 × 620 |                348.75 × 620 |
| 320 × 480 short portrait  |        160 × 284.44 |                160 × 284.44 |
| 640 × 360 landscape       |           608 × 192 |                341.33 × 192 |
| 390 × 600, 200% root text |        320 × 568.88 |                320 × 568.88 |
| 1,440 × 900 desktop       |         1,408 × 724 |              1,287.11 × 724 |
| 1,920 × 1,080 desktop     |         1,888 × 904 |              1,607.11 × 904 |
| 2,560 × 800 ultra-wide    |         1,920 × 624 |              1,109.33 × 624 |
| 2,560 × 1,440 desktop     |       1,920 × 1,080 |               1,920 × 1,080 |

All profiles retained the 230,400-unit logical area. Portrait center sightlines reach 180 units horizontally and 320 vertically. Landscape swaps those distances. About 27.67% of the view intersects the playable world at a legal corner in either orientation, with edge intersection varying by direction. Normal enemy warning lead was 0.75 seconds in landscape and 0.80 seconds in portrait. The charger entered from the top in the fixed encounter, wound up for 0.80 seconds and dealt no damage on the scripted dodge. Control activation and release passed. Some poses in the 320 × 480 and 640 × 360 fixtures still overlapped the boss action label plate and joystick bounds. At 200% root text, scrolling revealed the lower joystick. Small-screen cue and thumb overlap remains a watch item for later controls work.

### Timing and lifecycle

The instrumented build ran one cold load and three warm Replays for each timing profile. Measured real foreground animation frames in two three-second windows, at normal start and the first charger wind-up and charge. The unmeasured segments used deterministic fixed ticks. The same seed and scripted input reproduced the same logic trace across repeats within each profile. The portrait script won in 72.467 simulation seconds with score 1,290. The landscape and two desktop profiles won in 72.133 seconds with score 1,256. The 16 attempts produced 5,768 comparable foreground intervals out of 5,800 raw intervals.

| Simulated timing profile     | Comparable frames | Interval p50 | Interval p95 | Interval p99 | Worst interval |
| ---------------------------- | ----------------: | -----------: | -----------: | -----------: | -------------: |
| 390 × 844, DPR 1             |             1,443 |      16.7 ms |      17.5 ms |      17.7 ms |        17.9 ms |
| 640 × 360, DPR 3 capped at 2 |             1,443 |      16.7 ms |      17.5 ms |      17.7 ms |        18.0 ms |
| 1,920 × 1,080, DPR 2         |             1,442 |      16.7 ms |      17.0 ms |      17.5 ms |        17.7 ms |
| 2,560 × 1,440, DPR 2         |             1,440 |      16.7 ms |      17.4 ms |      17.6 ms |        17.7 ms |

Intervals are measured before clamping. The sampled windows had no clamped frames or update-cap frames. At 1,920 × 1,080 browser size, the 3,214 × 1,808 backing buffer reached 0.4 ms per frame for update work and 0.2 ms for render submission. At the display cap, the 3,840 × 2,160 buffer reached 0.4 ms and 0.3 ms. Across the profiles, the corresponding maxima were 1.5 ms and 0.8 ms. The render sample covers JavaScript work, including snapshot construction. Display and compositing are outside that measurement. This checkpoint does not set the Gate R-A budgets.

The encounter ledger separates wave-clock due times, attempt-clock acceptances, candidate rejections and cap-blocked ticks while requests remained. The scripted attempts peaked at five concurrent live enemies, two projectiles and one charger corridor. Separate peaks by phase are retained. The prototype has no separate effect objects.

Three remounts at desktop size and three at the display cap completed Start → Pause/Resume → scripted hide/return → Retry → Destroy. Mounted play had one viewport observer and one scheduled frame. Destroy left zero of the 16 known game listener registrations, zero observers and zero pending game frames. The fixture observed no callbacks after teardown. Pause and scripted visibility gaps are listed separately from the native foreground frame series.

### Desktop dialog follow-up

Dimi's desktop screenshot showed the result overlay as a narrow strip spanning the full height of the wider canvas. The standalone shell now centers a content-height card for Start, upgrades and Replay in landscape viewports at least 56rem wide and 30rem high. The playfield dims while a card is open. Upgrade choices share a row where they fit and wrap as space decreases. The status row aligns with the mount. Smaller viewports use the existing scrollable menus.

The revised production HTML SHA-256 is `f119a7331f0b34bfd9e6863bd7ef08c308ddf3367a5f78ce3e651ef6dca2ddfc`, with source diff SHA-256 `97fd1416adee5b790f5b5baa21258ada0f332c8ffae8ab9de90715fe0e186ab0`. The bundled game script is still `assets/index-DoETvym0.js`, byte-identical to the desktop timing candidate. The port 4173 preview served the revised build byte for byte. New coverage checks desktop placement, three upgrade columns, keyboard Replay and reachability at 200% root text. The existing scripted game won in 72.133 simulation seconds at score 1,256. Its result card measured 672 × 284 CSS pixels, centered over the 1,920 × 1,080 canvas in a 2,221 × 1,276 viewport. Portrait at 390 × 844 used its original layout.

### Final six checks

Reran the six epic-close checks on 2026-12-01 against the dialog-update source diff listed above, using a fresh local evidence directory and a loopback-only browser sandbox. Both isolation self-tests, Prettier and the Git diff check also passed.

| Check                       | Command                                                                                                                                                         | Result                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Game typecheck              | `pnpm -F @funkspace/wave-survivor typecheck`                                                                                                                    | Passed                              |
| Full game tests             | `pnpm -F @funkspace/wave-survivor test`                                                                                                                         | Passed, 1,042 tests across 62 files |
| Scoped ESLint               | `pnpm exec eslint --config frontend/eslint.config.mjs games/wave-survivor/src games/wave-survivor/demo/main.js e2e/wave-survivor/demo.spec.ts --max-warnings=0` | Passed                              |
| Game package build          | `pnpm -F @funkspace/wave-survivor build`                                                                                                                        | Passed                              |
| Standalone production build | `pnpm -F @funkspace/wave-survivor demo:build`                                                                                                                   | Passed                              |
| Standalone Playwright suite | `pnpm exec playwright test --config playwright.ci.config.ts` with `FS_CI_SUITE=demo`, `PLAYWRIGHT_BROWSERS_PATH=0` and a fresh `FS_CI_PHASE_OUTPUT`             | Passed, 23 tests                    |

### Physical and simulated coverage

- **Physical acceptance.** Dimi reported on 2026-12-01 that the current build worked in the browser and on the mobile device, and approved closing the epic. His earlier desktop screenshot informed the dialog correction. The acceptance report gives an overall result. Exact device/browser versions, orientation steps, text settings and timings were unreported.
- **Simulated coverage.** The fixture matrix covers wide and capped displays, three DPRs, 200% root text, rotation, visibility and the matched encounters as recorded above.
- **Unavailable coverage.** iOS results and instrumented physical-device measurements remain open for later device and performance validation.

### Private evidence index

The run directories below live in the local project’s artifacts folder. Raw measurements, screenshots, scripts and device capture instructions stay local.

| Run                                 | Evidence                                                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ws-r1.5-2026-12-01.RSELFd`         | R1.4 comparison and the first responsive candidate in `preview-baseline.json`, `preview-candidate.json` and `metrics/native-capture2/`.                                                                                                                               |
| `ws-r1.5-desktop-2026-12-01.asTFq4` | Source diff and preview snapshots. The `geometry/` directory holds layout, poses, controls and encounter records. `metrics/desktop-repeat/` and `metrics/capped-repeat/` hold raw frames, per-window statistics and tails, encounter/load ledgers and lifecycle gaps. |
| `ws-r1.5-dialog-2026-12-01.LwFgNt`  | `visual-settled/` contains the exact source patch, result screenshots and layout. `preview.json` identifies the served build. `device-playtest.md` holds the device sequence.                                                                                         |
| `ws-r1.5-close-2026-12-01.Dk26ax`   | `automated-results.jsonl` and the per-check logs record the final six runs and their exit codes.                                                                                                                                                                      |

## Remaining risks or follow-up work

### WS-R2 handoff

- Reuse the closed world and camera settings above. The view stays centered at world edges, with the player body constrained to the legal world. The standalone display caps at 1,920 × 1,080 CSS pixels and DPR 2.
- Awareness centers on the current player once per fixed update and uses the latest valid logical dimensions. New automatic attacks target the nearest damageable enemy whose body intersects the view and whose center is within the inclusive provisional 800-unit reach. Shots use 320 units/s and a 2.5-second lifetime with world-relative cleanup. Live offscreen enemies retain identity, health and cap slots.
- Keep the HUD and joystick in screen space. Joystick drawing and input share the fitted layout. Resize preserves capture and steering. Check the observed cue overlap in short simulated mounts when adding R2 action controls.
- Preserve the charger’s fair entry, harmless warning and readable 0.8-second wind-up, with a committed swept path after launch. R2 owns weapon reach and action controls. Gate R-A follows WS-R3.
