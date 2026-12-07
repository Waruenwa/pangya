# Native iPhone Safari UAT — 2026-12-07

Historical failure report. See the [fix verification](../uat-fixes/results.md)
for the subsequent camera/putting fixes and native hole completion.

Environment: iPhone 17, iOS 27.0 Simulator in Device Hub on macOS, Safari at
`http://localhost:3000/game`. Tested commit `176993d` using native pointer input
and visual observation. No injected gameplay, gauge or shot state was used.
This is simulator UAT, not physical iPhone performance certification.

## Results

| Case | Observed result | Verdict |
| --- | --- | --- |
| Fresh reload | Course loads; character appears after the initial course frame | PASS, character readiness is delayed |
| Change club | 7I Auto changes to 8I Manual, 68.0 m | PASS |
| Hold aim left/right | Camera and aim guide rotate; release stops rotation | PASS |
| Preview | Landing preview shows carry 68.2 m, roll +13.3 m, total 81.5 m | PASS |
| Back from Preview | Returns to shot view; no stroke added | PASS |
| Top / Back | Top view opens and returns; shooting disabled in Top | PASS |
| Spin | Top / Back +10%, Sidespin -10%; prediction updates; panel closes | PASS |
| Auto club | Restores 7I Auto at tee | PASS |
| Shot 1 | Three activations, 49% power, GREAT, counter 1 | PASS |
| Next shot | Ball settles at 18.5 m to pin; SW Auto selected | PASS for flow; camera FAIL |
| Unattended power sweep | POWER CANCELLED, counter remains 1; can restart | PASS |
| Shot 2 | Three activations, 59% power, GREAT, counter 2 | PASS |
| Shot 3 / early strike | Three activations, 35% power, MISS, counter 3 | PASS |
| Automatic putting | Green selects PT Auto, spin controls disabled | PASS for rules/UI |
| Shot 4 / putt | Three activations, 94% power, GREAT, counter 4; ball stops 1.0 m to pin | PASS for flow; animation FAIL |
| Sound toggle | ON → OFF → ON visible in menu | PASS for setting; audible output not measured |
| Reset | Counter 4 → 0, distance 70.0 m, 7I Auto, tee, READY | PASS |

The second activation was held while waiting for the timing sweep in successful
GREAT trials. These checks establish correct input registration and grading;
they do not measure human reaction difficulty or end-to-end touch latency.

## Failed visual acceptance

1. **P1: Tree canopy obscures the shot.** Reproduced after shot 1 at 18.5 m to pin:
   the foreground canopy covers the golfer, ball and much of the guide. Reproduced
   during shot 2 and shot 3 as the camera follows the ball. Controls still work,
   but the player cannot read the scene reliably. Existing trunk/rock camera
   collision handling does not cover the enlarged decorative crowns.
2. **P2: Putting uses a full driver-style swing.** Shot 4 shows the club raised
   above the golfer's head with a full follow-through despite PT / PUTTING being
   selected. Putting needs its own short stroke and appropriate visible club.
3. Character art remains below the requested reference quality; functional
   playback validation does not pass the visual quality gate.

Overall: touch gameplay flow passes across four consecutive shots; visual UAT
fails. Keep the PR in draft. No input loss was observed during those four shots.
Hole completion, hazards, device rotation/background recovery, sustained frame
rate, audio audibility and a physical iPhone were not verified in this run.
The simulator was left reset at the tee with sound ON.
