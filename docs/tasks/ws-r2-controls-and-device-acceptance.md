# WS-R2 — Combined controls and device acceptance

- **Branch:** `feature/wave-survivor`.
- **Base revision:** `606a1ee89da5379daa9f98a83a88694d29521f67` (WS-R2.6).
- **Acceptance revision:** `49265b6`.
- **Status:** WS-R2 closed on 2026-12-03. The final automated checks
  passed, and Dimi reported a successful browser and mobile playtest.
- **Related:** [Delivery plan](../features/wave-survivor-delivery-plan.md#ws-r2-implement-weapons-dash-and-combined-controls)
  and [WS-R1.5 closure](ws-r1.5-camera-and-device-validation.md).

## Implementation evidence

| Task | Implementation on the feature line                                                        |
| ---- | ----------------------------------------------------------------------------------------- |
| R2.1 | `6d00125` defines weapon reach and captures bounded projectile travel.                    |
| R2.2 | `e1aeb6c` adds independent magazine and reload transitions and gun status.                |
| R2.3 | `38903fc` adds instantaneous knife damage and a matching visible sector.                  |
| R2.4 | `53d4d7d` adds the deterministic pellet volley and shotgun magazine.                      |
| R2.5 | `a0f9e18` exposes weapon selection and preserves paid recovery and reloads.               |
| R2.6 | `606a1ee` adds Dash, bounded movement, recharge, and landing vulnerability.               |
| R2.7 | `283b10c` adds combined controls and playtest tuning. `49265b6` adds the compact overlay. |

The Canvas and action buttons share a movement-focus scope. The first
eligible joystick contact owns the stick until that pointer releases or
loses capture. Right-side actions use the public controller, and the ammo
and Dash displays render committed status outside the live announcement.
The charger action label clears the joystick when their bounds intersect.

## Initial tuning and automated checks (2026-12-01)

| Action  | Values                                                                                                                                              |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gun     | 1 damage, 800-unit reach and travel, 320 units/s, radius 4, 1.5 s base recovery, 10 rounds, 2 s reload.                                             |
| Knife   | 1 damage per eligible enemy, 48-unit center reach, 120° sweep, 0.8 s recovery, 0.15 s cue.                                                          |
| Shotgun | Three rays at −12°, 0°, +12°, 1 damage per pellet, 160-unit reach and travel, 320 units/s, radius 4, 1.5 s base recovery, two shells, 2.5 s reload. |
| Dash    | Up to 64 world units in 0.18 s, five-second recharge from successful activation.                                                                    |

Rapid Fire changes the recovery paid by subsequent gun shots and shotgun
volleys. The world is 1,440 × 1,440, with the retained WS-R1 view and camera
rules.

### Automated evidence

The tested source diff has SHA-256
`cab5466a376c260ab5f91e2b0df6bf709210ba89a5f22b650e1d6299814cb7cf`.
The hash covers `git diff --binary --full-index HEAD -- games/wave-survivor e2e/wave-survivor frontend/features/games`
against the base revision above. The production preview uses
`assets/index-DN9l27W1.js` with SHA-256
`e0f3421369d6ca297af7d2555b6a1ad52fac32e6a3bc8655013bd9ffce19186f`.
The preview returned HTTP 200 for the HTML and bundle, and both matched the
built files byte for byte.

| Check                       | Command                                                                                                                                                                                               | Result                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Game typecheck              | `pnpm -F @funkspace/wave-survivor typecheck`                                                                                                                                                          | Passed                   |
| Full game suite             | `pnpm -F @funkspace/wave-survivor test`                                                                                                                                                               | 1,153 passed in 74 files |
| Scoped ESLint               | `pnpm exec eslint --config frontend/eslint.config.mjs games/wave-survivor/src games/wave-survivor/demo/main.js e2e/wave-survivor/demo.spec.ts frontend/features/games/GameLoader.ts --max-warnings=0` | Passed                   |
| Package build               | `pnpm -F @funkspace/wave-survivor build`                                                                                                                                                              | Passed                   |
| Standalone production build | `pnpm -F @funkspace/wave-survivor demo:build`                                                                                                                                                         | Passed                   |
| Standalone browser suite    | `pnpm exec playwright test --config playwright.ci.config.ts` with `FS_CI_SUITE=demo`, `PLAYWRIGHT_BROWSERS_PATH=0` and a fresh absolute `FS_CI_PHASE_OUTPUT`                                          | 32 passed                |
| Frontend consumer types     | `pnpm typecheck:validation`                                                                                                                                                                           | Passed                   |
| Frontend game tests         | `pnpm exec vitest run --no-cache --coverage.enabled=false frontend/features/games`                                                                                                                    | 10 passed in three files |

Headless Chromium exercised both touch orders with two simultaneous contacts,
weapon selection and Dash while steering, both release orders, rotation
during capture, keyboard and native button activation, hide and return,
Replay, and destroy and remount. A targeted pointer-cancel event checked that
the other contact stays active. The real runtime handled the commands and
movement throughout these cases. The suite also checked that ammo changes
leave the live announcement alone and that controls remain reachable at
320 × 480, 640 × 360, 390 × 844 and 390 × 600 with 200% root text.

The visual fixture rendered the charger wind-up through the real Canvas.
The earlier label position intersected the joystick in both short-screen
fixtures. The current label used 12 CSS-pixel text and cleared the joystick
by 4 CSS pixels in both 320 × 480 and 640 × 360. The lane remained visible.
Controls stayed reachable during captured rotation from 390 × 844 to
844 × 390, at 390 × 600 with 200% root text, in dark reduced motion and in
forced colors with reduced motion. The inspected modes retained targets of
at least 44 CSS pixels, readable selection and Dash states and a visible
keyboard focus indicator.

The local artifacts directory `ws-r2.7-2026-12-01.PxXUSZ` contains the
source patch and command logs. Its `visual/` directory holds measurements and
screenshots. These are software results.

## Weapon reach follow-up (2026-12-02)

The first range pass set gun acquisition to **168 world units**.
Its full reach fits within the 180-unit shortest center-to-edge distance of
the supported logical views. That pass used a **56-unit** shotgun range
and kept the knife's **48-unit** reach. Each firearm uses the same distance
for targeting reach and projectile center travel.
For acquisition, an enemy must also be active, damageable and visible.

Start, Replay and committed weapon changes showed a static translucent ring
for 1.2 seconds of simulation time. The ring follows the player and uses
the selected weapon's targeting reach. The knife still applies damage in its
120° facing sweep, which has its own cue. Re-selecting the active weapon
leaves the preview timer alone. Pause freezes the preview with the attempt.

The seed-42 first wave still defeats targets in order 1, 2, 3, 4 with one
damage each. The four launch ticks changed from 93, 184, 275, 366 to
177, 273, 444, 549 as enemies approached the shorter reach.

The deterministic full-run fixture now holds gun range and sidesteps the
charger's marked lane. Across three seeds each, moving runs won twice
with Rapid Fire, once with Swift Movement and three times with Vitality.
All nine stationary runs lost on normal wave 3 or 4.

The package typecheck, scoped ESLint, validation typecheck, package build
and production demo build passed. The full game suite passed 1,157 tests
in 74 files and the standalone Playwright suite passed 33 tests. Playwright
used the CI demo launcher on a separate loopback port to keep the ongoing
previews available. The added browser test checks the actual ring geometry
at start and after selecting each weapon, as well as expiry and pause.
The built preview was inspected at 390 × 844 and in dark reduced motion at
640 × 360.

The revised source diff SHA-256 is
`f05d3b6eba96dabbbee3ab3688438e65777bda7f3814770005de72be7a5e84ff`,
computed over the same source paths as the initial result. The demo uses
`assets/index-CN1YkM_u.js`. Logs, source fingerprint and screenshots are
in the local artifacts directory `ws-r2-range-2026-12-02.Hz6R04`.

### Persistent range ring and shotgun adjustment

Dimi asked to leave the ring visible and set the shotgun to half the gun's
range. That pass set shotgun reach and pellet travel to **84 world units**. The
selected weapon's ring follows the player throughout play at **20% opacity**.
It retains its position while paused and reflects weapon changes on the
fixed update that commits them.

The full game suite passed 1,157 tests and the standalone Playwright suite
passed 33 tests. The browser test observed actual ring strokes with all
three radii and checked persistence during movement and after hide and
return. Typechecks, scoped ESLint and the production demo build passed.
Preview screenshots at 390 × 844 in light mode and 320 × 480 in dark mode
show the ring after the previous cue would have expired.

The source diff SHA-256 is
`a61dd5b976e59e051e5cb53a144fe0e60efc56072c8d9ac1022425f335ca6f92`.
The rebuilt preview uses `assets/index-Bw0I0ssc.js`. Logs and screenshots are
in the local artifacts directory `ws-r2-persistent-range-2026-12-02.F4Dq9a`.

### Shorter gun range

Dimi accepted the visualization and asked for 20% less gun range. Gun
reach and projectile travel are **134.4 world units**. The shotgun keeps
half the gun's reach at **67.2 units**, and the knife has **48 units**.
The persistent ring uses those radii and keeps its **20% opacity**.

The seed-42 first wave still defeats the same four targets in order and
deals one damage each. The shorter reach delays the four launch ticks to
205, 301, 495 and 600.

Across three seeds per upgrade path, moving full runs won once with Rapid
Fire, once with Swift Movement and three times with Vitality. All nine
stationary runs lost in wave 3 or 4.

The full game suite passed 1,157 tests and the standalone Playwright suite
passed 33 tests. Typechecks, scoped ESLint and the production demo build
passed. The revised source diff SHA-256 is
`6fb170ef9e8c1480f199212974d87568a24d417fa9ec234a1f54f9e596727e57`.
The rebuilt demo uses `assets/index-BrCl0rP7.js`. Command logs are in
`ws-r2-gun-range-2026-12-02.6FmSx7` in the local artifacts directory.

### Projectile display sizes

The gun shot draws at a radius of **3.6 world units**, and each shotgun
pellet draws at **1.2 units**, one-third of the gun shot. The launch weapon
determines the size for the whole flight, including after a weapon switch.
Both use a 4-unit collision radius. In that pass the shotgun fired three
fixed rays at −12°, 0° and +12° relative to aim.

The full game suite passed 1,157 tests and the standalone Playwright suite
passed 33 tests. Typechecks, scoped ESLint and the production demo build
passed. The production preview drew all three pellets on their fixed rays.
Each pellet was 1.61 CSS pixels wide at 390 × 844 and 1.07 CSS pixels at
320 × 480. The three dots were distinct in both captures.

The revised source diff SHA-256 is
`0c7c8a2a1e1a31f21daccb61cd92480c6aba1f4d338a18fc9ae58fb9a864bdd0`.
The rebuilt demo uses `assets/index-FYK7-SH1.js`. Logs and screenshots are in
`ws-r2-projectile-display-2026-12-02.aDZ2OW` in the local artifacts directory.

### Six-pellet shotgun fan

Dimi accepted the pellet size and requested more pellets and a slightly
wider spread. That pass set the volley to **six pellets over 30°** at
−15°, −9°, −3°, +3°, +9° and +15° from captured aim. One volley spends one
shell and one recovery. Pellets use the 1.2-unit display radius, 4-unit collision
radius, 67.2-unit travel limit and 1 damage each.

The full game suite passed 1,157 tests and the standalone Playwright suite
passed 33 tests. Typechecks, scoped ESLint and the production demo build
passed. The production preview drew six distinct pellets at the stated
angles in a 390 × 844 Chromium capture, and ammo moved from 2/2 to 1/2.

The revised source diff SHA-256 is
`27c9133652cf935700dbaef464ae39fca8760d4ac46cc4d702bfb75e9265df23`.
The rebuilt demo uses `assets/index-Doavyhpb.js`. Logs and screenshots are
in `ws-r2-six-pellets-2026-12-02.YwEFs8` in the local artifacts directory.

### Wider fan and smaller gun shot

The gun shot draws at **2.4 world units** radius, twice the **1.2-unit**
pellet radius. The six-pellet fan is **45°** wide, 50% wider than 30°.
The angles relative to aim are −22.5°, −13.5°, −4.5°, +4.5°, +13.5°
and +22.5°. Each volley spends one shell.

The full game suite passed 1,157 tests and the standalone Playwright suite
passed 33 tests. Typechecks, scoped ESLint and the production demo build
passed. Chromium verified a 2:1 diameter ratio and all six pellet angles
at 390 × 844. The gun shot measured 3.21 CSS pixels and each pellet 1.61.
The gun shot spent one round, and the shotgun volley spent one shell.

The revised source diff SHA-256 is
`a71da137a9fb5071b87465a0ec2ef94e08856d4080a4869fbee66e3b565ea924`.
The rebuilt demo uses `assets/index-D9imzqjL.js`. Logs and screenshots are
in `ws-r2-wide-fan-2026-12-02.QIOdS0` in the local artifacts directory.

## Playfield control overlay (2026-12-03)

The first standalone overlay followed Dimi's phone sketch. The left joystick
stayed over the playfield. Knife, Gun and Shotgun formed one row in the
lower right, above a wide Dash button. Selected firearm status is above
the row, and Dash readiness appears inside its button. The buttons keep
their positions when status changes and the gaps pass touches to the
Canvas.

The layout keeps the overlay inside the fitted playfield. Short layouts
give the playfield enough height for the controls to sit below the
player. The renderer measures the overlay as it lays out the Canvas so
charger action labels and entry chevrons can clear the controls.

The game suite passed 1,160 tests in 74 files and the standalone Playwright
suite passed 33 tests. The browser suite exercised both thumb orders,
rotation during capture and focus across the native buttons. Package
typecheck, frontend validation typecheck, ten frontend game tests, scoped
ESLint, formatting, and the production demo build passed.

A separate Chromium production check passed seven profiles, including
320 × 480, 640 × 360, 390 × 844, 390 × 600 at 200% root text, and dark and
forced-colors reduced-motion modes. Button targets measured at least 44 CSS
pixels, with at least 8 CSS pixels between the controls and stick. At 200%
text, the controls fit in view and the lower status can be reached by scrolling.

The source diff SHA-256 against `283b10c` is
`3f2780b2c42d42f0c7e167f59093b027180e70d030b579a72a1a5128be0b8f05`.
The rebuilt demo uses `assets/index-CWd6N1Bk.js`. Logs and screenshots are
in `ws-r2-ui-overlay-2026-12-03.Zdb61E` in the local artifacts directory.

### Compact right-edge stack

After trying the first overlay, Dimi drew a second layout to free more of
the field. The accepted layout keeps the joystick in the lower left and
stacks Knife, Gun and Shotgun along the right edge. The narrower Dash
sits below the stack, anchored in the lower-right corner. The weapon stack
and Dash have separate bounds so touch input and charger cues can use the
open space above Dash and beside the stack.

Review the layout once weapon graphics are integrated in the standalone
demo. Check that the three weapons are distinguishable at phone size while
steering, selection and ammo remain easy to read, and the graphics fit
with the current touch targets and playfield clearance. Keep accessible
weapon names when replacing the visible text labels with artwork.

The game suite passed 1,161 tests and standalone Playwright passed 33.
Package and frontend typechecks, ten frontend game tests, scoped ESLint,
and the production build passed. A production Chromium check passed the
same seven profiles as the first overlay. At 390 × 844, Dash measures
about 136 × 48 CSS pixels. Across the profiles, the buttons measure at
least 44 CSS pixels per side, stay fixed through status changes, and
leave pointer access beside the weapon stack. At 200% root text, all
controls fit and the lower status is reachable by scrolling.

The source diff SHA-256 against `283b10c` is
`877ccbcc280f40a1ed954eaa33025230b0df37df632f0886f30f87fb86734505`.
The rebuilt demo uses `assets/index-5UbZBvpt.js`. Logs and screenshots are
in `ws-r2-ui-stack-2026-12-03.hjqsVz` in the local artifacts directory.

## Final verification

The review matched R2.1–R2.7 to the feature-branch commits above. The
standalone encounter supports all three weapons and Dash together.
The tests cover deterministic acquisition and projectile travel,
independent reloads and shared recovery, the knife sweep and shotgun fan,
Dash immunity and landing, and the touch and keyboard lifecycle.

The final checks ran on `49265b6` on 2026-12-03. Its source diff matches
the compact overlay's production evidence above.

| Check                    | Command                                                                                                                                                                                                                                                         | Result                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Game typecheck           | `pnpm -F @funkspace/wave-survivor typecheck`                                                                                                                                                                                                                    | Passed                   |
| Game tests               | `pnpm -F @funkspace/wave-survivor test`                                                                                                                                                                                                                         | 1,161 passed in 74 files |
| Scoped ESLint            | `pnpm exec eslint --config frontend/eslint.config.mjs games/wave-survivor/src games/wave-survivor/test-fixtures/chargerFightMovement.ts games/wave-survivor/demo/main.js e2e/wave-survivor/demo.spec.ts frontend/features/games/GameLoader.ts --max-warnings=0` | Passed                   |
| Package and demo builds  | `pnpm -F @funkspace/wave-survivor build` and `pnpm -F @funkspace/wave-survivor demo:build`                                                                                                                                                                      | Both passed              |
| Standalone browser suite | `pnpm exec playwright test --config playwright.ci.range-local.config.ts` with `FS_CI_SUITE=demo`, `PLAYWRIGHT_BROWSERS_PATH=0` and a fresh absolute `FS_CI_PHASE_OUTPUT`                                                                                        | 33 passed                |
| Frontend typecheck       | `pnpm typecheck:validation`                                                                                                                                                                                                                                     | Passed                   |
| Frontend game tests      | `pnpm exec vitest run --no-cache --coverage.enabled=false frontend/features/games`                                                                                                                                                                              | 10 passed                |

The temporary Playwright config extends the CI launcher and uses a separate
loopback port so the preview can stay running. The config and logs are in
`ws-r2-close-2026-12-03.X85TpT` in the local artifacts directory.

## Physical playtest

On 2026-12-02, Dimi reported that the latest weapon tuning worked fine and
asked to keep it for now. On 2026-12-03, he reported that the compact
control layout was much better and agreed to revisit it after the graphics
are added. He then reported that manual play in a browser and on a mobile
device worked well. This is his overall playtest result. Automated keyboard
and multi-touch coverage is recorded separately.

### Repeatable playtest sequence

Serve the production demo on the development Mac
with `pnpm -F @funkspace/wave-survivor demo:build`, then use
`pnpm -F @funkspace/wave-survivor demo:preview --host <Mac-LAN-IP> --port 4174 --strictPort`.
Open that local Wi-Fi address on the desktop and phone, with both connected to
the same network. Record the device, browser, orientation and text settings
used. On desktop, start with WASD or arrows, press 1, 2, and 3 while
moving, and press Space with the Canvas focused. Tab to a weapon and to Dash.
Check native Space and Enter activation and release the held movement key
while a button has focus. Tab out of the game and check that movement stops.

On a phone, start in portrait. Hold the left stick and use the right buttons
to select and Dash. Repeat with the action thumb touching first. Lift each
thumb first in separate runs, rotate while holding the joystick, then
background and return to check that steering needs a fresh touch.

In the first normal encounter, fire the gun from a distance, close for a knife
sweep, and switch to shotgun. Empty a firearm, switch away during reload,
and return to it. Check the three range rings while moving and observe that
firearms wait until an enemy center reaches the ring. Clear four waves,
choose an upgrade after each, and reach the charger. Check that the
wind-up label and marked lane remain readable
near the joystick. Steer across the marked path, try Dash again after
recharge, and observe whether contact occurs during the burst or after
landing. Replay starts with the gun, full magazines, and Dash ready.

The next checkpoint is Gate R-A after WS-R3. The control artwork review
follows integration of the weapon graphics.
