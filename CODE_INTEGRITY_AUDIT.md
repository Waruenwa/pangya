# PR 05.1 — ตรวจความครบถ้วนของซอร์ส Clover Meadow Hole 01

วันที่ 10 ธันวาคม 2569 (Asia/Bangkok) · ตรวจแบบอ่านอย่างเดียว · รออนุมัติ

## คำตอบหลัก

| คำถาม | ผลตรวจ |
| --- | --- |
| โค้ดเดิมถูกลบหรือไม่ | ไม่มีไฟล์ที่ Git ติดตามถูกลบหรือเปลี่ยนชื่อเมื่อเทียบกับ commit ที่ระบุ แต่มีตรรกะเดิมถูกแทนที่ เช่น ข้อมูลสนาม 70 ม., วิธีวางต้นไม้, วิธีคำนวณระยะพรีวิว และ markup ปุ่มมือถือ ไฟล์สนามรุ่นเดิมอ่านได้จาก commit และมี fixture สำหรับทดสอบ ส่วน UI มือถือที่ต่างจาก commit ปรากฏแล้วใน patch ก่อน PR 04 และอยู่ในรายการ dirty ก่อน PR 01 |
| มีระบบเดิมถูกแก้โดยไม่จำเป็นต่อการขยายสนามหรือไม่ | มีใน diff เทียบ commit ได้แก่ การเล็งด้วย pointer บนมือถือ การเลือกตัวละคร ROI/Aster การทำ VFX และ trail และหน้าตาแถบไม้/ปุ่มมือถือ หลักฐาน checkpoint และ patch ก่อน PR 04 ยืนยันว่าความต่างเหล่านี้มีอยู่ก่อนงาน UX รอบนั้น ส่วนการเปลี่ยนพรีวิวใน PR 04 และการซ่อนกล่อง Preview บนมือถือเป็นงานที่ได้รับอนุมัติแยก ไม่พบการเปลี่ยนกลไกฟิสิกส์ ค่าไม้ หรือการสลับกล้องจากงานขยายสนาม |
| ระบบเดิมยังอยู่ในซอร์สแต่ไม่ได้ทำงานแล้วหรือไม่ | พบ fallback ตัวละคร classic หายจากเส้นทางโหลดปกติของเกม แต่ไฟล์และ default ของ `GolferView` ยังอยู่ โหมดกล้อง `target` มีในคลาสแต่ไม่พบจุดเรียกเลือกโหมดจากหน้าเกมทั้งสองเวอร์ชัน กล้อง `landing` และ ball follow ยังเชื่อมอยู่ รายละเอียดและกรณี Preview อยู่ด้านล่าง |
| มีอะไรยืนยันไม่ได้ | ไม่มี snapshot ครบทุกไฟล์ ณ เวลาก่อนเริ่ม PR 01 พอดี มี checkpoint เก่ากว่าซึ่งเก็บ 197 ไฟล์ untracked ที่ยังอยู่ครบ ปัจจุบันตรงกัน 191 ไฟล์ อีก 6 ไฟล์ของ Hana มีคนละเวอร์ชันและระบุเวลา/ผู้เปลี่ยนจากหลักฐานนี้ไม่ได้ รวมถึงไฟล์ที่อาจไม่เคยอยู่ใน Git หรือ snapshot ใด |

## 1. ขอบเขต Git และหลักฐาน

- Legacy คือ `642367d343f20a67a0827c973410600a5e8b603a` และเป็น HEAD ของ working tree ด้วย Legacy worktree ที่ PR 05 ใช้อยู่ที่ `/Users/phanyasujaree/.codex/worktrees/clover-legacy/pangya` และตรวจแล้วว่า clean
- ก่อนเขียนรายงาน index มี **0 staged paths** เทียบ Legacy ส่วน working tree มี **41 tracked modified, 0 added/deleted/renamed tracked และ 251 untracked** จาก 1,129 paths ที่ Git ติดตาม รายการ untracked รวม assets, tests, scripts และหลักฐานรีวิว ไม่ถือว่าเพิ่มใน PR 01–04 ทั้งหมด รายงานนี้อยู่นอกตัวเลขก่อนตรวจ ไฟล์ที่ ignored แสดงเป็น `.next/` กับ `node_modules/` และไม่มี baseline ซอร์สจาก Git สำหรับสองโฟลเดอร์นี้
- SHA-256 ของ `git diff HEAD` คือ `9e9e064a8e5c4635c3640ba6b945ca58b27e11e320e1748b754326ede2854ca6` ตรงกับ PR 05 ผล `git diff --check 642367d` ผ่าน และ hash ชุดป้องกัน baseline PR 03 ตรงครบ **38/38** การตรวจครั้งนี้ใช้ผล runtime ของ PR 05 เดิม [PR 05 UAT](artifacts/clover-pr05/FULL_COURSE_UAT_REPORT.md) · [Source diff เดิม](artifacts/clover-pr05/source-audit.diff) · [ผล A/B](artifacts/clover-pr05/physics-results.json) · [Baseline PR 03](artifacts/clover-pr03/approved-baseline.sha256)
- แหล่งที่ใช้แยกงานตามเวลาได้แก่ รายการ dirty ก่อน PR 02 ที่ `/tmp/clover-pr02/preexisting-tracked-changes.txt` ซึ่งตรงกับสถานะตอนเริ่ม PR 01, patch PR 02 และสำเนาไฟล์สนามที่ `/tmp/clover-pr03/`, patch working tree ก่อน PR 04 ที่ `/tmp/clover-pr04/worktree-before.patch` และ Codex checkpoint ในหัวข้อ 5 เมื่อประกอบเนื้อหาเดิมจาก patch ก่อน PR 04 เทียบกับปัจจุบัน จากไฟล์ที่อยู่ใน patch พบความต่างหลัง snapshot ใน `GameHUD.jsx`, `GameplayHUD.css`, `MobilePresentation.css`, `GameEngine.js` และ `shotPrediction.test.js` เท่านั้น ส่วนพาธนอก patch ตรวจแยกด้วย full Git diff การอนุมัติ PR 02–04 ยืนยันขอบเขตงานสนามและระยะ [แผนและผลราย PR](COURSE_REDESIGN_PLAN.md)

หมวด **A** คือส่วนที่จำเป็นต่อสนาม 392 ม. และการตรวจถดถอยของสนาม, **B** คือส่วนที่อนุมัติแล้ว เช่น งานภูมิทัศน์ PR 03 และงานอ่านระยะ PR 04, **C** คือสิ่งที่อยู่นอกขอบเขตขยายสนามเมื่อเทียบ Legacy ซึ่งรวมงานเดิมที่พบอยู่ก่อนและหลักฐาน audit ภายหลัง, **D** คือส่วนที่ยังยืนยันที่มาหรือความเหมือนกับต้นฉบับไม่ได้ ไฟล์เดียวอาจมีหลายหมวด

## 2. ตรวจตามระบบและเส้นทาง Runtime

| ระบบ | ผลตรวจ |
| --- | --- |
| Camera System / Top-down / Ball Follow | ไฟล์ `CameraSystem.js` และค่ากล้องใน config ไม่มี diff จุดเรียก runtime สลับ `behind ↔ landing` เหมือนเดิมและเรียก `camera.update` ทุกเฟรม โหมด `target` ยังรับได้จาก `setMode` แต่ค้น production call sites แล้วไม่พบจุดเลือกโหมดนี้จากหน้าเกมทั้งสองเวอร์ชัน ภาพเต็มสนามจาก QA ใช้สคริปต์ งาน PR 04 เปลี่ยนพิกัดพรีวิวที่ป้อนให้กล้องไปใช้ forecast เดียวกับ marker จึงเปลี่ยนจุดที่มุม landing ใช้เล็งได้เมื่อพรีวิวต่างจากเดิม [CameraSystem.js](game/systems/CameraSystem.js#L87) · [GameEngine.js](game/core/GameEngine.js#L312) · [GameEngine.js](game/core/GameEngine.js#L563) · [สคริปต์ QA](scripts/course-layout-browser.cjs) |
| UI / HUD | PR 04 แทนข้อความ landing เดิมด้วย `ShotDistanceEstimate` แยก carry, total, hazard และ `TO PIN` ส่วนไอคอนไม้/ป้ายไทยอยู่ใน patch ก่อน PR 04 โหมดมือถือซ่อนกล่อง Preview ตามคำขอหลังอนุมัติ PR 04 ส่วนระยะถึงธงและ marker ยังอยู่ `ClubPreview` เดิมยังถูก mount จากเมนู `ShotControls` [GameHUD.jsx](components/game/GameHUD.jsx#L75) · [GameHUD.jsx](components/game/GameHUD.jsx#L245) · [GameHUD.jsx](components/game/GameHUD.jsx#L390) · [MobilePresentation.css](components/game/MobilePresentation.css#L216) |
| Power Gauge | `ShotGauge.jsx` เพิ่มเงื่อนไข `p?.power === 1` ใน `estimateTargetPower` สำหรับเส้นอ้างอิงบนเกจ เมื่อพรีวิวใช้พลังย่อยจะย้อนใช้ nominal distance ตัวควบคุมลำดับเกจและ timing ใน `ShotGauge.js`/`ShotSystem.js` ตรงกับ Legacy `pressShot` ยังส่งคำสั่งเข้าทาง `game.press()` และเพิ่ม refresh พรีวิวหลังล็อกพลัง [ShotGauge.jsx](components/game/ShotGauge.jsx#L7) · [GameEngine.js](game/core/GameEngine.js#L575) · [GolfGame.js](game/core/GolfGame.js#L57) |
| Character / VRM / Rig / Animation | Runtime ใช้ ROI เป็นหลักและ Aster เป็น fallback งานนี้อยู่ใน checkpoint เก่ากว่า PR 01 การตรวจ rig ของ ROI ยอมจำนวนกระดูกต่างได้ และต้องใช้ socket parent `J_Bip_R_Hand` แทน `hand.R` สำหรับ ROI การสร้างตัวควบคุม animation ย้ายมาก่อนจัดแนวไม้ ไฟล์ animation controller/config และ GLB ที่ Git ติดตามตรงกับ Legacy แต่ asset ที่เล่นจริงตามเส้นทาง default ต่างกัน [golferVisual.js](game/config/golferVisual.js#L3) · [GameEngine.js](game/core/GameEngine.js#L81) · [GolferView.js](game/scenes/GolferView.js#L53) · [GolferView.js](game/scenes/GolferView.js#L120) |
| Mobile Controls | markup และ CSS ของปุ่มมือถือเปลี่ยนก่อน PR 04 handler pointer/keyboard ของปุ่มตีมีอยู่ทั้งสองรุ่น ส่วนพฤติกรรมเล็งเปลี่ยนจริงใน adapter ทั้งเครื่องหมาย drag, จังหวะ hold และขนาด nudge ตอนพัตต์ ดูหลักฐาน C ด้านล่าง [MobileShotControls.jsx](components/game/MobileShotControls.jsx#L3) · [GameEngine.js](game/core/GameEngine.js#L169) · [GameEngine.js](game/core/GameEngine.js#L599) |
| Audio / Gameplay State | `ShotAudio.js`, `GolfGame.js`, `ShotSystem.js` และ `ShotCommand.js` ตรงกับ Legacy cue start/lock/perfect/miss/strike ยังคงเรียกใช้ `game.advance` ยังขับ state เดิมโดยมี input เล็งจาก adapter ตามรายการ C และ PR 04 เพิ่ม refresh forecast ที่ transition เดิม [ShotAudio.js](game/systems/ShotAudio.js#L3) · [GameEngine.js](game/core/GameEngine.js#L262) · [GameEngine.js](game/core/GameEngine.js#L575) · [GolfGame.js](game/core/GolfGame.js#L22) |
| Club Tuning / Ball Physics / Surface Physics | `clubSet.js`, `gameConfig.js`, `PhysicsSystem.js`, code ใต้ `game/physics/` และ `BallLie.js` ไม่มี diff ผล PR 05 ยืนยัน runtime speed/gravity/friction/restitution/rolling/spin/wind และผล A/B ตรงกันบน fixture เดียวกัน ข้อมูลผิวและ collider ของสนามใหม่ทำให้ตำแหน่งเปลี่ยน lie/ชนต่างได้ `entities/GolfBall.js` ที่แก้เป็น mesh/trail presentation ส่วนลูกใน simulation มาจาก `GolfGame` [clubSet.js](game/config/clubSet.js) · [gameConfig.js](game/config/gameConfig.js#L22) · [GolfGame.js](game/core/GolfGame.js#L22) · [PhysicsSystem.js](game/systems/PhysicsSystem.js#L27) · [PR 05 A/B](artifacts/clover-pr05/physics-results.json) |
| Hazard System / Water Recovery | พิกัดบ่อและกฎน้ำเดิม ขอบ OB ย้าย X `[-70,70] → [-60,90]`, Z `[-40,160] → [-24,425]` และ safety maxZ `350 → 650` เพื่อรองรับสนามใหม่ ตัว detect, recovery และ penalty +1 คงเดิม PR 05 ยืนยัน runtime น้ำ/OB และคืนตำแหน่งก่อนตี [hazardMetadata.js](game/world/hazardMetadata.js#L3) · [hazardConfig.js](game/config/hazardConfig.js#L3) · [HazardRules.js](game/rules/HazardRules.js#L14) · [BallRecovery.js](game/rules/BallRecovery.js#L24) · [PR 05 UAT](artifacts/clover-pr05/FULL_COURSE_UAT_REPORT.md#L35) |
| Putting / Score | Auto Putter, ตัวพัตต์จริง, cup radius/depth, `HOLE_COMPLETE` และการตั้งชื่อคะแนนจาก strokes ลบ par ยังใช้ logic เดิม จุด Cup จาก Z 70 → 392 และ Par 3 → 4 จึงเปลี่ยนคะแนนเทียบ par ตามเจตนา ผลต่างนอกขอบเขตคือ input nudge/drag ตอนพัตต์ ผลต่างที่อนุมัติคือการคำนวณ/วาดเส้นพรีวิวพัตต์ [courseData.js](game/course/courseData.js#L11) · [GolfGame.js](game/core/GolfGame.js#L112) · [GameHUD.jsx](components/game/GameHUD.jsx#L65) · [GameHUD.jsx](components/game/GameHUD.jsx#L828) |

## 3. ตรรกะที่ถูกแทนที่ และหลักฐานนอกขอบเขต

### A และ B — งานสนามและงานที่อนุมัติ

- **PR 02–03:** ข้อมูลหลุม 70 ม. ถูกแทนด้วย 392 ม. รูป fairway/bunker เดิมแทนด้วยแนวสนามยาวและขอบไม่สมมาตร `fairwayDistance` ยังเก็บสูตรกรณีข้อมูลไม่มี `edges` เวอร์ชันเดิมสำหรับทดสอบอยู่ใน fixture ตำแหน่งต้นไม้เดิมแบบวนสร้าง 36 ต้นถูกแทนด้วยรายชื่อกลุ่ม 38 ต้น รัศมี capsule เปลี่ยนจากค่าคงที่เป็นคูณขนาดต้น ส่วน restitution/friction และ collision-enabled ของต้นไม้เดิม การกระจายฉากไกลใช้เส้นทางเฉพาะ Clover v3 โดยยังใช้ asset builder เดิม [courseData.js](game/course/courseData.js#L11) · [surfaceMetadata.js](game/course/surfaceMetadata.js#L4) · [obstacleMetadata.js](game/world/obstacleMetadata.js#L8) · [createCourse.js](game/course/createCourse.js#L184) · [Legacy fixture](game/tests/fixtures/clover-v1.json)
- **PR 04:** `GameEngine.refreshPrediction` เลิกเก็บ `inspectionPrediction` เป็น forecast แยกและเลิกนำค่า roll เก่ามาบวกกับระยะตกใหม่ระหว่างเล็ง คีย์เดิมใน HUD snapshot ยังอยู่แต่รับ forecast เดียวในมุม landing เปลี่ยนกำลังพรีวิวให้ใช้ค่าวางแผนหรือค่าที่ล็อก และ refresh เมื่อแก้ spin/wind/aim/caliper `ShotPrediction.predict` เลิกตีความลูกที่ยังคืบเมื่อหมดเวลาเป็นการหยุด และเก็บจุดตกแรกแยกจาก hazard ระหว่าง rollout `AimTargetView` วาด marker/ระยะจากการคาดการณ์ใหม่นี้ การเดิน simulation จริงยังอยู่คนละ instance [GameEngine.js](game/core/GameEngine.js#L507) · [GameEngine.js](game/core/GameEngine.js#L516) · [ShotPrediction.js](game/systems/ShotPrediction.js#L30) · [AimTargetView.js](game/scenes/AimTargetView.js)
- **หลังอนุมัติ PR 04:** เปลี่ยน CSS ให้ซ่อนเฉพาะกล่อง `.fgHud-landingEstimate` ที่ความกว้างไม่เกิน 700px และปรับ assertion ในสคริปต์ QA ตามคำขอเอากล่องบังสนามออก ไม่มีการตัดตัวคำนวณออก [MobilePresentation.css](components/game/MobilePresentation.css#L216) · [Course browser QA](scripts/course-layout-browser.cjs)

### C — ความต่างนอกขอบเขตสนามที่มีหลักฐาน

| จุดที่เปลี่ยน | พฤติกรรมเดิมและผลปัจจุบัน | หลักฐานแยกจากงานสนาม |
| --- | --- | --- |
| `GameEngine` constructor และ `GolferView.initialize` | เดิมหน้าเกมลอง Aster แล้ว `golfer_male_01.glb` ปัจจุบันลอง ROI แล้ว Aster หากทั้งสองล้มเหลวจะขึ้น `Golfer unavailable · play continues`; classic ยังอยู่ใน config และใช้ได้เมื่อสร้าง view ด้วย default options แต่หลุดจาก fallback chain ของหน้าเกม | อยู่ใน tree `d2a0eb8` และ patch ก่อน PR 04 [GameEngine.js](game/core/GameEngine.js#L81) · [golferVisual.js](game/config/golferVisual.js#L3) · [GolferView.js](game/scenes/GolferView.js#L120) |
| `GolferView.asset` และการติดไม้ | สำหรับ ROI ผ่อนเงื่อนไข 21 bones และเปลี่ยนชื่อ parent ตาม rig จริง ยังตรวจ socket/animation groups/duration สร้าง `GolferAnimation` ก่อนจัดแนวไม้เพื่อใช้ address pose ตัวควบคุม animation เดิมยังทำงาน | อยู่ใน `d2a0eb8` และ patch ก่อน PR 04 [GolferView.js](game/scenes/GolferView.js#L49) · [GolferView.js](game/scenes/GolferView.js#L143) |
| `GameEngine` input เล็ง | เครื่องหมาย `dx` สลับจากลบเป็นบวกใน drag สองทาง เพิ่ม hold delay 0.14 วินาที ลด gain landing `0.20 → 0.18` และใช้ 0.18 กับ putting ด้วย nudge ตอน putting ใช้ 0.5° แทน step ปกติ 5° และ refresh พรีวิวเมื่อ nudge/ปล่อยใน putting | อยู่ใน `d2a0eb8` และ patch ก่อน PR 04 มีเทสต์ tap/VFX ใน `zoomGrid.test.js` มาก่อน ส่วน PR 02 ย้ายพิกัด fixture ใกล้ Green ตาม Cup ใหม่ [GameEngine.js](game/core/GameEngine.js#L169) · [GameEngine.js](game/core/GameEngine.js#L266) · [GameEngine.js](game/core/GameEngine.js#L599) · [zoomGrid.test.js](game/tests/zoomGrid.test.js#L241) |
| `PangyaHitVFX` / `GolfBall` | คลาสเดิมอยู่ใน Git แต่ไม่มี production importer และ `node --input-type=module --check` บน blob เดิมพบ `Unexpected end of input` บรรทัด 213 รุ่นปัจจุบันเปิดใช้เมื่อ non-putt ได้ PangYa, ปรับ flash/rings/particle timing, เพิ่ม text/trail และ cleanup เมื่อ reset/จบ flight/dispose ระหว่างช็อตชนิดนี้ ribbon เดิมถูกพักและใช้ trail VFX สองเส้นแทน | อยู่ใน `d2a0eb8` และ patch ก่อน PR 04 [GameEngine.js](game/core/GameEngine.js#L56) · [GolfBall.js](game/entities/GolfBall.js#L64) · [PangyaHitVFX.js](game/systems/PangyaHitVFX.js#L120) · [PangyaHitVFX.js](game/systems/PangyaHitVFX.js#L480) |
| `GameHUD` / `GameplayHUD.css` / `MobilePresentation.css` / `MobileShotControls` | ข้อความชนิดไม้เดิมแบบ `PUTT` หรือภาษาอังกฤษและจุดคั่นถูกแทนด้วย PNG และป้ายภาษาไทย เปลี่ยนขนาด/ตำแหน่งแถบไม้ เกจ และปุ่มใน portrait แถวปุ่มซ้าย–ตี–ขวาเดิมถูกแทนด้วยกลุ่มลูกศรกับปุ่มตีแบบมีลายลูกกอล์ฟ handler ตีเดิมยังถูกใช้ | ทั้งสี่ไฟล์อยู่ในรายชื่อ dirty ก่อน PR 01 และพบ hunk เหล่านี้ใน patch ก่อน PR 04 โดย HUD/CSS มี hunk ของ PR 04 ที่แยกได้เพิ่มเติม [GameHUD.jsx](components/game/GameHUD.jsx#L49) · [GameHUD.jsx](components/game/GameHUD.jsx#L699) · [GameplayHUD.css](components/game/GameplayHUD.css#L885) · [MobilePresentation.css](components/game/MobilePresentation.css#L332) · [MobileShotControls.jsx](components/game/MobileShotControls.jsx#L93) |

สถานะ C บอกว่าไม่ใช่งานที่ต้องทำเพื่อขยายสนาม หลักฐานด้านบนรองรับว่าเป็นงานที่มีอยู่แล้ว การมี diff เทียบกับ commit จึงไม่ระบุผู้แก้หรือแปลว่า PR 01–04 เป็นผู้เพิ่มความต่างเหล่านี้

### การเปลี่ยนชุดตรวจถดถอย

- เทสต์เดิมที่อิงพิกัดสนามเก่า เช่น tee-to-cup, water hazard และ recovery ถูกเปลี่ยนให้ใช้ fixture 70 ม. เดิม ส่วนเทสต์ putter/animation ที่ต้องตรวจ Green ปัจจุบันย้ายตำแหน่งทดสอบให้สัมพันธ์กับ Cup ใหม่ และมี `courseLayout.test.js` ตรวจสนามปัจจุบันแยก ไม่พบ hunk ที่เพิ่ม `skip` หรือ `only` ให้เทสต์เดิม [golf.test.js](game/tests/golf.test.js#L100) · [hazard.test.js](game/tests/hazard.test.js#L3) · [asterRuntime.test.js](game/tests/asterRuntime.test.js#L90) · [courseLayout.test.js](game/tests/courseLayout.test.js)
- เทสต์ rendering ลด threshold ของ normal แกน Y สำหรับ Rough จาก 0.95 เป็น 0.90 เพื่อรองรับเนิน PR 03 ผิวอื่นยังใช้ 0.95 และยังตรวจความสูงของแต่ละ vertex กับ sampler เหมือนเดิม ตัวเลข 257 ผ่านเป็นผลรันเดิมของ PR 05 [rendering.test.js](game/tests/rendering.test.js#L55) · [PR 05 npm test](artifacts/clover-pr05/npm-test.log)

## 4. Terrain Mesh 1.25 ม. → 2 ม.

PR 01 บันทึกข้อจำกัดเดิม **25,000 vertices / 50,000 terrain triangles / 110,000 scene triangles** พื้นที่กริดเดิม X −85 ถึง 85, Z −55 ถึง 155 มี 22,848 เซลล์ที่ 1.25 ม. หากใช้ spacing เดิมในขอบเขตใหม่ X −64 ถึง 94, Z −28 ถึง 430 จะได้ 46,609 เซลล์ หรือประมาณ 93,218 สามเหลี่ยมก่อน skirt และการตัดช่อง Cup จึงเลือก 2 ม. และแบ่งช่วงใกล้ Tee ละเอียดราว 1 ม. กริดจริงลดจาก **24,274 vertices / 47,512 triangles** เป็น **21,456 / 41,848** และ scene PR 03 วัดได้ 107,881 triangles UV ยังยึดพิกัด X/Z ของโลกคูณ .12 เท่าเดิม [แผน PR 02](COURSE_REDESIGN_PLAN.md#L81) · [courseData.js](game/course/courseData.js#L11) · [courseGeometry.js](game/course/courseGeometry.js#L62) · [courseGeometry.js](game/course/courseGeometry.js#L118)

| ผลกระทบ | Legacy → Current |
| --- | --- |
| ความละเอียดรูปทรงที่วาด | ความคลาดสูงสุดที่ centroid จาก analytic heightfield บน Fairway **1.25 → 2.69 ซม.**, Rough **1.25 → 4.47 ซม.**, Bunker **0.98 → 6.53 ซม.**, Green **0.30 → 0.42 ซม.** ตัวเลขรวมผลของทั้งกริดและเนิน/แอ่งที่เปลี่ยน จึงแยกผลของ spacing อย่างเดียวไม่ได้ |
| การชนพื้น | `TerrainContact` อ่าน sphere support จาก sampler ความสูง/normal เดิมที่รับข้อมูลสนามใหม่ ไม่ใช้สามเหลี่ยม render เป็น collider ดังนั้น spacing ไม่มีผลโดยตรงต่อการชน แต่เนินหรือแอ่งที่ย้ายจริงเปลี่ยนความสูง/ความชันที่ลูกสัมผัส และ mesh ที่หยาบขึ้นทำให้ผิวที่เห็นกับตำแหน่งสัมผัสเหลื่อมได้ |
| Surface Boundary | `createCourse` เลือก material ต่อสามเหลี่ยมจาก lie ที่ centroid จึงตรง **0/35,544 → 0/37,959 จุดคลาด** ที่ centroid ตามนิยาม ส่วนจุดภายในสามเหลี่ยมที่ material ต่างจาก lie เพิ่ม **313/106,632 (0.294%) → 847/113,877 (0.744%)** ที่ขอบเส้นโค้ง พิกัดที่ solver เปลี่ยนผิวยังมาจาก analytic sampler ทุก tick ตามขอบของสนามจริง |

หลักฐาน [TerrainContact.js](game/physics/TerrainContact.js#L12) · [TerrainSystem.js](game/systems/TerrainSystem.js#L8) · [terrainData.js](game/course/terrainData.js#L23) · [createCourse.js](game/course/createCourse.js#L83) · [ผล PR 05](artifacts/clover-pr05/physics-results.json)

## 5. Snapshot และข้อจำกัดของ Baseline

- ตรวจ git stash (ไม่มีรายการ), refs ของ Cline และ parent ที่สามของ checkpoint ที่มี รวมถึง Codex refs และ Time Machine local snapshot list (ไม่มีรายการบน volume ที่ตรวจ) Cline refs ที่เก่ากว่า Legacy ไม่มีไฟล์ ROI ในกลุ่มที่ค้น พบไฟล์สำรอง Blender `ROI_Golf.blend1` แต่ใช้ยืนยันเนื้อหาต้นฉบับของ `Address_v5.blend` ไม่ได้
- Codex tree `d2a0eb8df1c7563c371211fd905be013dfc2c576` เก็บไฟล์ untracked **197** ไฟล์ก่อนมีเอกสาร PR 01 เทียบ blob กับไฟล์ปัจจุบันแล้ว **191 ตรง, 6 ต่าง, 0 หาย** รุ่นเก่าของทั้งหกยังอ่านได้ผ่าน `git show d2a0eb8:<path>` รายการคือ `tools/blender/characters/roi/hana/Address_v5.blend` และไฟล์ `Grip_front.png`, `Grip_lead.png`, `Grip_trail.png`, `full_body.png`, `validation.json` ใต้ `tools/blender/characters/roi/hana/address_v5/` ส่วน ROI GLB ที่หน้าเกมโหลดตรงกันกับ checkpoint เก่า
- Codex tree `f757efcad0935e1e9e3375c34a5004b1a49cf15f` มี **229 untracked paths** ซึ่งตรงกับปัจจุบันครบ และ tracked source ตรงกับปัจจุบัน Codex tree `698728ba38a469e551d491348f95cd5ab06bf767` เพิ่มหลักฐาน PR 05 อีก 22 ไฟล์ รวม **251** ไฟล์ที่ตรงกันครบก่อนเขียนรายงาน ข้อสรุปนี้ตรวจทั้งรายชื่อและเนื้อหา ไม่ได้ใช้เวลาแก้ไฟล์เพื่ออนุมานผู้แก้
- รายการ dirty ก่อน PR 01 ครอบคลุมสี่ไฟล์ HUD/CSS/control ที่ยังไม่ปรากฏใน `d2a0eb8` จึงยืนยันตำแหน่งไฟล์และ hunk ที่มีอยู่ก่อน PR 04 ได้ แต่ยืนยันทุกไบต์ ณ เวลาก่อน PR 01 ไม่ได้ เช่นเดียวกับไฟล์ที่อาจถูกลบหรือเปลี่ยนชื่อก่อนถูก snapshot ครั้งแรก ไม่พบหลักฐานว่ามีไฟล์ดังกล่าว และหลักฐานที่มีใช้ตัดความเป็นไปได้นี้ไม่ได้

## ภาคผนวก — รายชื่อไฟล์ทั้งหมดก่อนเพิ่มรายงาน

สถานะ **M** คือ tracked modified เทียบ Legacy ทั้งหมดอยู่ใน unstaged ส่วน **U** คือ untracked ตัวเลขและหมวดอ้างอิงไฟล์ก่อนสร้างรายงาน

### Tracked · 41 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| M | B/C/D | `components/game/GameHUD.jsx` |
| M | B/C/D | `components/game/GameplayHUD.css` |
| M | B/C/D | `components/game/MobilePresentation.css` |
| M | C/D | `components/game/MobileShotControls.jsx` |
| M | B | `components/game/ShotGauge.jsx` |
| M | C | `game/config/golferVisual.js` |
| M | A | `game/config/hazardConfig.js` |
| M | B/C | `game/core/GameEngine.js` |
| M | A/B | `game/course/courseData.js` |
| M | A | `game/course/courseGeometry.js` |
| M | A/B | `game/course/createCourse.js` |
| M | A/B | `game/course/surfaceData.js` |
| M | A/B | `game/course/surfaceMetadata.js` |
| M | A/B | `game/course/terrainData.js` |
| M | C | `game/entities/GolfBall.js` |
| M | B | `game/scenes/AimTargetView.js` |
| M | C | `game/scenes/GolferView.js` |
| M | C | `game/systems/PangyaHitVFX.js` |
| M | B | `game/systems/ShotPrediction.js` |
| M | A | `game/tests/advancedPhysics.test.js` |
| M | A | `game/tests/aimControls.test.js` |
| M | A | `game/tests/asterRuntime.test.js` |
| M | A | `game/tests/clubs.test.js` |
| M | A | `game/tests/collision.test.js` |
| M | A | `game/tests/golf.test.js` |
| M | A | `game/tests/golfer.test.js` |
| M | A | `game/tests/hazard.test.js` |
| M | A | `game/tests/hole.test.js` |
| M | A | `game/tests/integration.test.js` |
| M | B | `game/tests/rendering.test.js` |
| M | A | `game/tests/shotGauge.test.js` |
| M | A/B | `game/tests/shotPrediction.test.js` |
| M | A | `game/tests/surfaceSpin.test.js` |
| M | B | `game/tests/targetGuidance.test.js` |
| M | A | `game/tests/terrain.test.js` |
| M | A/C | `game/tests/zoomGrid.test.js` |
| M | A | `game/world/hazardMetadata.js` |
| M | A/B | `game/world/obstacleMetadata.js` |
| M | B | `scripts/aiming-fidelity-browser.cjs` |
| M | B | `scripts/clubs-browser.cjs` |
| M | B | `scripts/target-camera-browser.cjs` |

### Untracked · 251 ไฟล์

#### เอกสารและการทดสอบ PR 01–04 · 9 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| U | B | `COURSE_REDESIGN_PLAN.md` |
| U | A | `game/tests/courseLayout.test.js` |
| U | A | `game/tests/fixtures/clover-v1.js` |
| U | A | `game/tests/fixtures/clover-v1.json` |
| U | A | `public/assets/clubs/icons/iron.png` |
| U | A | `public/assets/clubs/icons/putter.png` |
| U | A | `public/assets/clubs/icons/wedge.png` |
| U | A | `public/assets/clubs/icons/wood.png` |
| U | A/B | `scripts/course-layout-browser.cjs` |

#### clover-pr02 · 8 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| U | A | `artifacts/clover-pr02/after-landing-zone.png` |
| U | A | `artifacts/clover-pr02/after-tee-box.png` |
| U | A | `artifacts/clover-pr02/after-top-down.png` |
| U | A | `artifacts/clover-pr02/after.json` |
| U | A | `artifacts/clover-pr02/before-landing-zone.png` |
| U | A | `artifacts/clover-pr02/before-tee-box.png` |
| U | A | `artifacts/clover-pr02/before-top-down.png` |
| U | A | `artifacts/clover-pr02/before.json` |

#### clover-pr03 · 11 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| U | B | `artifacts/clover-pr03/approved-baseline.sha256` |
| U | B | `artifacts/clover-pr03/landscape-after-landing-zone.png` |
| U | B | `artifacts/clover-pr03/landscape-after-mobile-portrait.png` |
| U | B | `artifacts/clover-pr03/landscape-after-tee-box.png` |
| U | B | `artifacts/clover-pr03/landscape-after-top-down.png` |
| U | B | `artifacts/clover-pr03/landscape-after.json` |
| U | B | `artifacts/clover-pr03/landscape-before-landing-zone.png` |
| U | B | `artifacts/clover-pr03/landscape-before-mobile-portrait.png` |
| U | B | `artifacts/clover-pr03/landscape-before-tee-box.png` |
| U | B | `artifacts/clover-pr03/landscape-before-top-down.png` |
| U | B | `artifacts/clover-pr03/landscape-before.json` |

#### clover-pr04 · 4 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| U | B | `artifacts/clover-pr04/distance-ux-landing-zone.png` |
| U | B | `artifacts/clover-pr04/distance-ux-mobile-portrait.png` |
| U | B | `artifacts/clover-pr04/distance-ux-tee-box.png` |
| U | B | `artifacts/clover-pr04/distance-ux.json` |

#### clover-pr05 · 22 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/FULL_COURSE_UAT_REPORT.md` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/approach-fixed-ticks.json` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/browser-audit.cjs` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-approach-locked.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-browser.json` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-bunker-recovery.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-completed.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-green.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-mobile.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-tee.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/current-water-recovery.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/legacy-browser.json` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/legacy-tee.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/legacy-water-recovery.png` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/npm-build.log` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/npm-test.log` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/physics-audit.mjs` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/physics-results.json` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/source-audit.diff` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/telemetry.cjs` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/uat-results.json` |
| U | C · audit ภายหลัง | `artifacts/clover-pr05/verify-audit.cjs` |

#### ROI และไฟล์เดิมนอกงานสนาม · 197 ไฟล์

| สถานะ | หมวด | พาธ |
| --- | --- | --- |
| U | C | `artifacts/roi/browser-results.json` |
| U | C | `artifacts/roi/roi-Address.png` |
| U | C | `artifacts/roi/roi-Backswing.png` |
| U | C | `artifacts/roi/roi-FollowThrough.png` |
| U | C | `artifacts/roi/roi-Impact.png` |
| U | C | `artifacts/roi/roi-four-poses.png` |
| U | C | `game/tests/roiRuntime.test.js` |
| U | C | `public/assets/characters/roi_golf.glb` |
| U | C | `scripts/roi-browser.cjs` |
| U | C | `tools/blender/characters/roi/README.md` |
| U | C | `tools/blender/characters/roi/build-report.json` |
| U | C | `tools/blender/characters/roi/build_address_v2.py` |
| U | C | `tools/blender/characters/roi/build_address_v3.py` |
| U | C | `tools/blender/characters/roi/build_address_v4.py` |
| U | C | `tools/blender/characters/roi/build_address_v5.py` |
| U | C | `tools/blender/characters/roi/build_hana_normal.py` |
| U | C | `tools/blender/characters/roi/build_hand_grip_test.py` |
| U | C | `tools/blender/characters/roi/build_roi.py` |
| U | C | `tools/blender/characters/roi/hana/Address_v2.blend` |
| U | C | `tools/blender/characters/roi/hana/Address_v3.blend` |
| U | C | `tools/blender/characters/roi/hana/Address_v4.blend` |
| U | C/D | `tools/blender/characters/roi/hana/Address_v5.blend` |
| U | C | `tools/blender/characters/roi/hana/Hana_ROI_KeyPose_Comparison.png` |
| U | C | `tools/blender/characters/roi/hana/Hand_Grip_Test.blend` |
| U | C | `tools/blender/characters/roi/hana/ROI_Golf.blend` |
| U | C | `tools/blender/characters/roi/hana/ROI_Golf.blend1` |
| U | C | `tools/blender/characters/roi/hana/address_v2/after_45deg.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/after_front.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/after_rear.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/after_side.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/before_45deg.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/before_front.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/before_rear.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/before_side.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/compare_45deg.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/compare_front.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/compare_rear.png` |
| U | C | `tools/blender/characters/roi/hana/address_v2/compare_side.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/45deg.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/Grip_Closeup.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/Grip_Inspection.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/front.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/rear.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/side.png` |
| U | C | `tools/blender/characters/roi/hana/address_v3/validation.json` |
| U | C | `tools/blender/characters/roi/hana/address_v4/comparison.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/down_handle.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/face_on.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/full_body.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/inspect_down_handle.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/inspect_face_on.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/inspect_lead.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/inspect_trail.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/lead.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/pose_report.json` |
| U | C | `tools/blender/characters/roi/hana/address_v4/trail.png` |
| U | C | `tools/blender/characters/roi/hana/address_v4/v3_matched_inspection.png` |
| U | C/D | `tools/blender/characters/roi/hana/address_v5/Grip_front.png` |
| U | C/D | `tools/blender/characters/roi/hana/address_v5/Grip_lead.png` |
| U | C/D | `tools/blender/characters/roi/hana/address_v5/Grip_trail.png` |
| U | C/D | `tools/blender/characters/roi/hana/address_v5/full_body.png` |
| U | C/D | `tools/blender/characters/roi/hana/address_v5/validation.json` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Address.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Downswing.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Finish.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Follow_Through.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Full_Backswing.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Half_Backswing.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Impact.png` |
| U | C | `tools/blender/characters/roi/hana/comparisons/Takeaway.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/grip_study.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/left_only_knuckles.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/left_only_pads.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/overview.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/rig_diagnosis.json` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/right_only_knuckles.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/right_only_pads.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/two_hands_knuckles.png` |
| U | C | `tools/blender/characters/roi/hana/hand_grip_test/two_hands_pads.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Address.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Downswing.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Finish.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Follow_Through.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Full_Backswing.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Half_Backswing.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Impact.png` |
| U | C | `tools/blender/characters/roi/hana/previews/Takeaway.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Address.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Downswing.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Finish.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Follow_Through.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Full_Backswing.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Half_Backswing.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Impact.png` |
| U | C | `tools/blender/characters/roi/hana/review-iteration-2/Takeaway.png` |
| U | C | `tools/blender/characters/roi/hana/validation.json` |
| U | C | `tools/blender/characters/roi/references/golf-sequence-1.jpg` |
| U | C | `tools/blender/characters/roi/references/golf-sequence-2.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/cylinder-blender-studio.webp` |
| U | C | `tools/blender/characters/roi/references/golf_grip/golf-com-interlock.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/golf-com-placement.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/hand-test-sources.json` |
| U | C | `tools/blender/characters/roi/references/golf_grip/insider-interlock.png` |
| U | C | `tools/blender/characters/roi/references/golf_grip/interlock-gridge.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/interlock-monthly.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/monthly-interlock.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/monthly-neutral.png` |
| U | C | `tools/blender/characters/roi/references/golf_grip/monthly-trail-hand.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/overlap-golfmagic.jpg` |
| U | C | `tools/blender/characters/roi/references/golf_grip/sources.json` |
| U | C | `tools/blender/characters/roi/references/hana-classic-candidate.mp4` |
| U | C | `tools/blender/characters/roi/references/hana-classic-contact-sheet.jpg` |
| U | C | `tools/blender/characters/roi/references/hana-early-every-frame.jpg` |
| U | C | `tools/blender/characters/roi/references/hana-eight-keys.jpg` |
| U | C | `tools/blender/characters/roi/references/hana-finish-every-frame.jpg` |
| U | C | `tools/blender/characters/roi/references/hana-hio-candidate.webm` |
| U | C | `tools/blender/characters/roi/references/hana-hio-contact-sheet.jpg` |
| U | C | `tools/blender/characters/roi/references/hana-normal-detail-sheet.jpg` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0001.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0002.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0003.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0004.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0005.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0006.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0007.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0008.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0009.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0010.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0011.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0012.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0013.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0014.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0015.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0016.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0017.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0018.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0019.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0020.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0021.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0022.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0023.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0024.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0025.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0026.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0027.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0028.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0029.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0030.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0031.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0032.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0033.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0034.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0035.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0036.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0037.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0038.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0039.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0040.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0041.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0042.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0043.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0044.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0045.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0046.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0047.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0048.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0049.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0050.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0051.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0052.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0053.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0054.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0055.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0056.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0057.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0058.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0059.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0060.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0061.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0062.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0063.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0064.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0065.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0066.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0067.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0068.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0069.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0070.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0071.png` |
| U | C | `tools/blender/characters/roi/references/hana-normal-frames/frame-0072.png` |
| U | C | `tools/blender/characters/roi/references/hana-reference-analysis.json` |
| U | C | `tools/blender/characters/roi/references/hana-source-7_5.png` |
| U | C | `tools/blender/characters/roi/references/hana-strike-every-frame.jpg` |
| U | C | `tools/blender/characters/roi/references/sources.json` |
| U | C | `tools/blender/characters/roi/review_hana.py` |
| U | C | `tools/blender/characters/roi/roi-golf.blend` |
| U | C | `tools/blender/characters/roi/roi-golf.glb` |
