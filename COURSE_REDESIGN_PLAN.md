# Clover Meadow Hole 01 — Course redesign plan

**สถานะสุดท้าย · Course Expansion เสร็จสมบูรณ์** Clover Meadow Hole 01 ขยายจาก 70 ม. เป็น **392 ม. · Par 4** และทดสอบการเล่นหลายช็อตแล้ว **PR 04 คือ Final Approved Baseline** รวมงานที่อนุมัติใน PR 01–04 ส่วน **PR 05 และ PR 06 ยกเลิกแล้ว**

คง Camera System, Top-down Camera, Ball Follow Camera, Mobile Controls, UI / HUD, Power Gauge, Ball Physics, Club Tuning, Character / VRM, Animation, Terrain, Grass / Sand Materials, Lighting / Shadows และ Course Layout ตาม baseline นี้ เอกสารด้านล่างบันทึกแผนและผลทดสอบตามลำดับของงานที่เสร็จแล้ว

PR 01 · ตรวจจาก working tree ของ `main` ที่ HEAD `642367d` · 10 ธันวาคม 2026

## ข้อเสนอสำหรับรีวิว

เริ่ม PR 02 ที่ **Par 4 ระยะ Tee–Pin 392 ม.** วัดบนระนาบ X/Z ใช้ Fairway กว้างประมาณ **38–46 ม.** และ Green กว้าง **30 ม.** ให้ **190–220 ม. เป็นช่วงที่ลูกหยุดหลังเด้งและกลิ้ง** จาก Tee ตามระบบเดิม การจำลองด้วยข้อมูลสนามชั่วคราวใน Node ให้ 1W หยุดบน Fairway ที่ 213.32 ม. และ 1W ช็อตถัดไปหยุดบน Green ห่าง Pin 9.32 ม. ด้วยฟิสิกส์เดิมในสภาพลมสงบ

ถ้าเป้าหมาย 190–220 ม. หมายถึง **จุดสัมผัสพื้นครั้งแรก** ตัวเลขปัจจุบันรองรับเพียงประมาณ **138 ม.** สำหรับ 1W เต็มแรงบนพื้นราบลมสงบ คำตัดสินเรื่องปรับระยะลอยของไม้ควรพิจารณาแยกด้วยผลทดสอบระยะ ลม สปิน และผลต่อไม้ทั้งชุด PR 02 ใช้ช่วงลูกหยุดเป็นเกณฑ์ออกแบบ และเก็บระยะลอยเป็นข้อมูลตรวจสอบ

## ภาพอ้างอิงที่ตรวจแล้ว

| Reference | สิ่งที่เห็นและนำมาใช้กับ Clover Meadow |
| --- | --- |
| A | ภาพ Tee Box ของ Blue Lagoon หลุม 1 แสดงตัวละครและลูกด้านหน้า แนว Fairway เปิดไปถึงขอบฟ้า มีต้นไม้ประกบและจุดอ้างอิงไกล ภาพแยก Pin 417 หลาออกจากตัวบอกระยะไม้ 230 หลา เหมาะกับการสื่อให้เห็นว่า Pin และพื้นที่เล่นช็อตแรกอยู่คนละระยะ [ภาพ A](https://cdn-ak.f.st-hatena.com/images/fotolife/p/partygame/20251012/20251012102953.jpg) |
| B | มุม Aerial เห็นขอบ Fairway ตัดกับ Rough และลายตัดหญ้า โค้งเลียบขอบสนาม มีบังเกอร์แทรกด้านข้างและเส้นเล็งตัดผ่านบริเวณด้านในของโค้ง ภาพแสดงช่วงหนึ่งของหลุม ใช้เป็นแนวทางจัดชั้นพื้นผิวและให้แนวตีตรงมีผลต่างจากแนวเดินลูกตาม Fairway [ภาพ B](https://gamefabrique.com/storage/screenshots/wii/super-swing-golf-15.png) |
| C | แผนที่หลุม 3 เห็น Fairway เป็นปื้นกว้างขอบอิสระ บังเกอร์ขนาบขอบและ Green แยกเป็นเป้าปลายทาง พื้นที่นอกเส้นเล่นใช้ต้นไม้ ทางเดิน และชายหาดกำหนดขอบสนาม นำหลักการวางความเสี่ยงไว้ด้านข้างและเปิดช่องเข้า Green มาใช้กับภูมิทัศน์ทุ่งหญ้าของเรา [ภาพ C](https://pangya.wiki/w/images/b/ba/Blue_lagoon_hole_3.jpg) |
| D | ตรวจตารางและภาพเต็มหลุม 1 เห็นแท่นทีทางขวา Fairway โค้งผ่านกลางภาพ และ Green พร้อมบังเกอร์ทางซ้าย หลุม 1 เป็น Par 4 ระยะ 416–425 หลา หรือประมาณ 380.4–388.6 ม. หลุม 8 ยาวถึง 430 หลา หรือ 393.2 ม. ระยะ 392 ม. จึงอยู่ในช่วงเทียบเคียงของ Par 4 ในชุดนี้ [ตารางระยะ](https://pangya.wiki/wiki/Blue_Lagoon_Front_9) · [ภาพเต็มหลุม 1](https://pangya.wiki/w/images/a/a6/Blue_lagoon_hole_1.jpg) |
| E | เปิดหน้าเว็บและตรวจภาพในเกมที่หน้าเว็บเผยแพร่ ตัวละคร ลูก และหน้าหญ้าอยู่ด้านหน้า ขณะที่แฟร์เวย์ ลำดับต้นไม้ และ Pin อ่านได้ไกลในเฟรมแนวนอน ใช้หลักการจัดเฟรมและความลึก ส่วนภาพนี้ไม่ได้ยืนยันการจัดเฟรมแนวตั้งของเกมอ้างอิง [หน้าเว็บ](https://pangyaxlab.com/) · [ภาพ Tee Box](https://pangyaxlab.com/game-assets/converted/site/shot-tee.webp) |

ใช้รูปขอบสนาม ทางเลือกในการตี และองค์ประกอบภาพเป็นแนวทางออกแบบหลุมใหม่ของ Clover Meadow ภาพอ้างอิงเปิดอ่านจากไฟล์ชั่วคราวนอก repo และใช้เพื่อการตรวจภาพเท่านั้น

## สถาปัตยกรรมปัจจุบันและผลกระทบ

| ระบบ | เส้นทางในโค้ดและสิ่งที่ต้องระวัง |
| --- | --- |
| จุดเข้าเกมและ config | [app/game/page.jsx](app/game/page.jsx) → [GameClient.jsx](components/game/GameClient.jsx) → [GameCanvas.jsx](components/game/GameCanvas.jsx) → [GameEngine.js](game/core/GameEngine.js) สร้าง `GolfGame` และฉาก Babylon จาก config เดียวกัน [courseData.js](game/course/courseData.js) เก็บข้อมูล JSON แบบ immutable มี `courseHoleConfig()` สำหรับเลือกหลุมและแปลงเป็น config แบบแบน ส่วน [gameConfig.js](game/config/gameConfig.js) ใช้หลุมแรกของ `CLOVER_COURSE` โดยตรงในเส้นทางหลัก HUD อ่านชื่อหลุมและ Par จาก snapshot อยู่แล้ว |
| หน่วยและพิกัด | world unit ในข้อมูลสนามเป็น **1 ม.** แกน Y ขึ้น และ `aimAngle: 0` ยิงไป +Z ปัจจุบัน Tee อยู่ (0,0) และ Cup อยู่ (0,70) บน X/Z ระยะ HUD ใช้ `Math.hypot(dx,dz)` ลูกใช้รัศมีเกมอาร์เคด 0.22 ม. และ Cup 0.55 ม. จุดเริ่มลูก ฝาปากหลุม ธง และ Cup physics อ้างอิงความสูงจากข้อมูลสนามร่วมกันผ่าน [holeData.js](game/course/holeData.js) |
| รูปสนามและผิว | [surfaceData.js](game/course/surfaceData.js) และ [surfaceMetadata.js](game/course/surfaceMetadata.js) ใช้ centerline แบบ sine ที่เบี่ยงได้ 2.3 ม. และความกว้างครึ่งหนึ่งประมาณ 8.5 ม. Green เป็นวงรีกว้าง 23 ม. มีบังเกอร์สองจุดและ Rough เป็นผิวพื้นฐาน [terrainData.js](game/course/terrainData.js) สุ่มตัวอย่างความสูงและ normal แบบ analytic จากเนิน compact สามลูกและแอ่งน้ำ พื้นนอกขอบเนินกลับไปราบ พื้นทรายปัจจุบันเปลี่ยน lie และสีผ่านขอบเขตผิว การจำแนก bunker ไม่มีสูตรยุบพื้นเฉพาะของตน |
| Mesh และ collision | [courseGeometry.js](game/course/courseGeometry.js) สร้างกริดผืนเดียวพร้อม skirt, UV แนว world-space และ cutout สำหรับ Cup/น้ำ [createCourse.js](game/course/createCourse.js) จัด submesh ตามผิวที่ centroid ของสามเหลี่ยม ส่วน [TerrainSystem.js](game/systems/TerrainSystem.js), [TerrainContact.js](game/physics/TerrainContact.js) และ [CollisionSystem.js](game/physics/CollisionSystem.js) ใช้ height/normal และ swept contact จากฟังก์ชันจริง การขยาย collision จึงทำผ่านข้อมูล terrain/surface และขอบเขต hazard ขณะที่ตาข่ายต้องปูทับพื้นที่เดียวกันและตรวจความคลาดเคลื่อนระหว่างหน้า mesh กับผิวจริง |
| ขอบเขตและสิ่งกีดขวาง | ขอบ OB เดิม X ±70 / Z −40 ถึง 160 และ safety maxZ 350 ทำให้ Pin ที่ 392 ม. อยู่นอกขอบทั้งสอง [HazardRegistry.js](game/world/HazardRegistry.js) กำหนดให้ safety box ครอบ playable bounds แบบเคร่งครัด น้ำใช้ข้อมูลชุดเดียวกับแอ่ง terrain และมีระบบคืนลูกแบบ stroke-and-distance ก้อนหินที่ (4,14), (−7,39), (7,65) และกำแพงใกล้ (−10,24) เป็น collider จริง [obstacleMetadata.js](game/world/obstacleMetadata.js) คำนวณ Y จาก terrain จึงต้องอัปเดตตำแหน่งและความสูงเมื่อย้ายจุดวาง |
| ไม้และฟิสิกส์ | [clubSet.js](game/config/clubSet.js) เก็บไม้ 14 ชนิดและ nominal distance ที่ Auto ใช้เลือกไม้ v2 [ShotSystem.js](game/systems/ShotSystem.js) แปลง power เป็นความเร็วต้นด้วยการ interpolate แล้วคูณ lie modifier หนึ่งครั้ง รวม loft, aim, accuracy, spin และผล slope ของ lie เข้าไป [PhysicsSystem.js](game/systems/PhysicsSystem.js) ใช้ 120 Hz, gravity 9.81 ม./วินาที², wind/spin, CCD, bounce และแรงต้านการกลิ้ง โดย rolling friction ของ Fairway เท่ากับ 1.6 และ Green เท่ากับ 0.608 ม./วินาที² ก่อนรวม slope เงื่อนไขหยุดใช้ stopSpeed 0.08 ม./วินาทีและ static hold |
| ตีต่อและตัวช่วยเล็ง | [GolfGame.js](game/core/GolfGame.js) เก็บลูกตัวเดิมและคำนวณระยะ Pin/ส่วนต่างความสูงจากตำแหน่งปัจจุบัน `ShotSystem.settle()` กลับเข้า IDLE, รีเซ็ตการเลือกเป็น Auto และเล็ง Pin จากตำแหน่งที่หยุด PT ถูกเลือกบน Green ส่วนไม้มือและการเปลี่ยนทิศใช้เส้นทางเดิม [GameEngine.js](game/core/GameEngine.js) ส่งตำแหน่งลูกให้ camera และ golfer ทุกเฟรม [ShotPrediction.js](game/systems/ShotPrediction.js) ใช้ simulation แยกจากลูกจริง มีทั้ง first contact และ full rollout ตัวช่วยเล็ง [AimTargetView.js](game/scenes/AimTargetView.js) ใช้ผล prediction จึงต้องตรวจว่า marker สื่อจุดตกกับจุดหยุดได้เมื่อทั้งสองห่างกันมาก |
| กล้องและฉาก | [CameraSystem.js](game/systems/CameraSystem.js) ใช้ ArcRotateCamera มี behind, target และ landing พร้อมตามลูกและกลับมุมหลังลูกเมื่อหยุด landing เป็นมุมใกล้จุดตกพร้อม pan/zoom โหมด target บนมือถือจำกัดรัศมีที่ 110 ม. และ overview limit 115 ม. ส่วน desktop ใช้รัศมี 48 ม. สำหรับระยะไกล จึงยังจัดเฟรมหลุม 392 ม. ไม่ได้ [GolfScene.js](game/scenes/GolfScene.js) ใช้ fog 130–480 ม., clip ไกล 650 ม., shadow map 1024 และ shadow extent 125 ม. มีเนินฉากหลังจัดรอบ Z 65 และฉากต้นไม้เดิมใช้ mesh ที่รวมตามวัสดุอยู่แล้ว |

## ผลวัดระยะด้วยฟิสิกส์ที่ใช้อยู่

รัน `node scripts/club-calibration.mjs /tmp/clover-audit-refs/club-calibration.json` ด้วย Node 24.23.0 และ launch v2 เต็มแรง ลมสงบ สปินศูนย์ accuracy 0 บนพื้นราบชนิด Tee ตลอดแนวสำหรับไม้ตี และ Green สำหรับ PT ย้าย Cup ออกจากเส้นทดสอบ ตำแหน่งหยุดรวมทั้งเด้งและกลิ้ง

| ไม้ | ความเร็วเต็ม / Loft | Nominal (ม.) | สัมผัสพื้นครั้งแรก (ม.) | หยุด (ม.) |
| --- | ---: | ---: | ---: | ---: |
| 1W | 46 ม./วินาที / 20° | 140 | 138.29 | 712.24 |
| 2W | 43 ม./วินาที / 22° | 132 | 130.60 | 627.24 |
| 3W | 40 ม./วินาที / 25° | 125 | 124.64 | 544.45 |
| 7I | 30 ม./วินาที / 36° | 88 | 87.05 | 292.99 |
| 8I | 26 ม./วินาที / 40° | 68 | 67.70 | 210.83 |
| SW | 19 ม./วินาที / 55° | 35 | 34.49 | 85.45 |
| PT | 6 ม./วินาที / 0° | 30 | — | 29.58 |

Nominal ของไม้ตีในชุดนี้ใกล้ระยะสัมผัสพื้นครั้งแรก ส่วน [ClubRange.js](game/systems/ClubRange.js) ใช้จุดหยุดบนผิวทดสอบราบทั้งแนวเป็นค่าอ้างอิง `clubMaxDistance` ระยะ 712 ม. จึงบอกความยาว rollout ภายใต้เงื่อนไขทดสอบ สำหรับสนามเดิมจริง 1W เต็มแรงเล็ง Pin ในสภาพลมสงบถูก OB และคืนลูกที่ Tee ควรใช้ผล shot trace ของแต่ละ layout ตัดสินความเล่นได้

### ทดลองเลย์เอาต์ 392 ม. ในหน่วยความจำ

สร้างข้อมูลชั่วคราวผ่าน `courseHoleConfig()` แล้วรัน `GolfGame.executeShot()` และ `advance(1/120)` จนลูกหยุด ใช้ command v2 แบบ normal, accuracy 0, spin 0 และวัด first contact ผ่าน callback ที่ยังเรียก `resolveGround()` ตามเดิม ใช้ตำแหน่งที่หยุดจริงต่อช็อต 2 ชุดทดลองคงบ่อน้ำเดิมและใช้พื้นที่ทดสอบโล่งที่ตัดบังเกอร์และ collider ตกแต่งออก

| ลม / ช็อต | ไม้และพลัง | จุดตกแรกจากลูก | จุดหยุด (X, Z) และ lie | ระยะเหลือถึง Pin |
| --- | --- | ---: | --- | ---: |
| สงบ / ออกจาก Tee | 1W, 57%, เล็งไปทาง (36,205) | 46.33 ม. | (29.13, 196.78) · Fairway · 198.92 ม. จาก Tee | 197.38 ม. |
| สงบ / ออกจาก Tee | 1W, 59%, เล็งไปทาง (36,205) | 49.52 ม. | (28.92, 211.35) · Fairway · 213.32 ม. จาก Tee | 182.95 ม. |
| สงบ / ต่อจาก 59% | 1W จาก Auto, 52%, เล็ง Pin | 40.25 ม. | (−1.29, 382.77) · Green · หยุดที่ 174.06 ม. จาก lie | 9.32 ม. · Auto PT |
| สงบ / ต่อจาก 59% | 1W จาก Auto, 53%, เล็ง Pin | 41.70 ม. | (−5.50, 397.60) · Green | 7.85 ม. · Auto PT |
| ลมเริ่มต้น / ออกจาก Tee | 1W, 55%, เล็งไปทาง (36,205) | 44.25 ม. | (48.50, 199.71) · Fairway · 205.52 ม. จาก Tee | 198.31 ม. |
| ลมเริ่มต้น / ต่อจาก 55% | 1W จาก Auto, 54%, เล็ง Pin | 44.44 ม. | (17.99, 394.15) · Fairway | 18.11 ม. · Auto SW |

ช็อตสองลมสงบมีช่วงพลังที่ติด Green แคบในตัวอย่างนี้ ที่ 51% หยุดก่อน Green และที่ 54% หยุดใน Rough หลัง Green ลมเริ่มต้นทำให้แนวเล็งตรง Pin คลาดไปขวา จึงต้องทดลองชดเชยลมและวัดช่วงพลังที่ผู้เล่นทำได้ผ่านเกจจริง ก่อนสรุปว่าเลย์เอาต์เล่นได้ดี การกวาด 1W จาก Tee ในสภาพลมสงบที่พลัง 50–100% ทุก 2 จุดเปอร์เซ็นต์ และมุม −0.03 ถึง 0.27 rad ทุก 0.03 rad ไม่พบลูกหยุดบน Green ใน 286 ตัวอย่าง ผลนี้ครอบคลุมเฉพาะมุม พลัง และไม้ที่ทดสอบ

## PR 02 — Course Scale & Layout

### 1. ใช้ข้อมูลสนามชุดทดลองเป็นจุดตั้งต้น

- คง `courseId: clover-meadow` และ `holeId: hole_01` เพิ่ม course data version เป็น 2 แยกจาก schema version 1 คง Tee (0,0), วาง Cup (0,392), ตั้ง Par 4 และคงขนาด Tee เดิม 9.2 × 6.2 ม. เป็นจุดตั้งต้น
- ใช้ generator เดิม ให้ช่วง centerline เป็น Z 19–378 ม. โดยวัดจากแกน +Z ใช้ `originZ: 0`, `centerOffset: 0`, `centerAmplitude: 36`, `centerPeriod: 392`, `width: 21`, `waveAmplitude: 1.5`, `waveFrequency: 0.018`, `rippleAmplitude: 0.5`, `rippleFrequency: 0.055`, `endScale: 0.85` ค่า width เป็นครึ่งความกว้าง ให้ Rough ด้านในโค้งรับลูกที่เล็งตัดตรงและมีเส้น Fairway กว้างสำหรับไดรฟ์แล้วต่อเข้า Green
- ใช้ Green วงรีรัศมี X/Z 15/16 ม. และทางเข้า Green เปิดจาก Fairway ให้ตรวจ Green บริเวณ Cup และรอบหลุมว่าพัตต์และหยุดได้บน slope จริง
- เนินเบื้องต้นจากชุดทดสอบอยู่ที่ X/Z −31/91, 45/200, −32/319 และ 0/392 โดยมีรัศมี X/Z ตามลำดับ 40/64, 35/75, 32/64 และ 39/28 ม. และความสูง 2.1, 1.2, 2.2 และ 0.9 ม. ใช้เนินเหล่านี้เป็นตัวตั้งเพื่อให้ทำซ้ำผลวัดได้ งานปั้น Fairway รายละเอียด ปรับบังเกอร์ ให้พืชพรรณและภูเขาสอดคล้องกับสนามอยู่ใน PR 03
- ย้ายบังเกอร์เดิมออกจากเส้นทดสอบไปเป็นตำแหน่งเบื้องต้นด้านข้างพื้นที่ไดรฟ์และข้าง Green แล้ววัดซ้ำเมื่อมี lie จริง หรือเก็บตำแหน่งตกแต่งขั้นสุดท้ายไว้ PR 03 ให้ย้ายหรือนำ collider หิน/กำแพงที่ทับแนวเล่นออกจากข้อมูลหลุมใหม่โดยคงการทดสอบชนด้วย fixture โดยเฉพาะ ถ้าคงต้นไม้เดิมไว้ให้ย้ายไป Rough และคำนวณ Y ใหม่จาก terrain

### 2. ขยายพื้นที่เล่นและตรวจ render/collision ร่วมกัน

- จุดเริ่มสำหรับ playable bounds คือ X −60 ถึง 90, Z −24 ถึง 425 ม. ให้ safety maxZ เป็น 650 ม. โดยคงกรอบเดิมด้านอื่น ตรวจ Tee, Cup, รอบ Green, น้ำ, OB และจุดคืนลูกด้วยข้อมูลชุดเดียวกัน รวมทั้งกรณีลอยออกนอก OB แล้วกลับเข้ามา
- จุดเริ่มสำหรับกริดคือ X −64 ถึง 94, Z −28 ถึง 430 ม. ที่ spacing 2.0 ม. คง horizon 1800 กริดและ cutout ที่สร้างจริงวัดได้ **19,508 vertices / 37,993 triangles** สำหรับ fixture ที่ยังไม่มีบังเกอร์ และ mesh เดิมวัดได้ **24,274 / 47,512** ให้ตรวจ seam, Cup opening, สันเนิน, ขอบน้ำ และความเหลื่อมระหว่างขอบผิวที่วาดกับ lie หากต้องเพิ่มความละเอียด ให้ทดสอบเฉพาะจุดพร้อมตรวจเพดานเดิมของเทสต์ที่ 25,000 vertices, 50,000 terrain triangles และ 110,000 scene triangles
- เก็บ scope กล้องไว้ที่การใช้งานหลุมใหม่และการจับภาพ QA งานกล้องที่เคยเสนอสำหรับ PR 05 ถูกยกเลิกแล้ว ส่วนการสื่อ carry/roll ส่งมอบใน PR 04

### 3. พิสูจน์ช็อต 1–2 ก่อนส่งรีวิว

1. รัน trace ด้วยเลย์เอาต์จริง ผ่าน `GolfGame` ที่ 120 Hz บันทึก club, aim, power, accuracy, ลม, lie, ตำแหน่ง first contact, ตำแหน่งหยุด, carry, total, ระยะ Pin ที่เหลือ และ penalty ไล่พลังและมุมเป็นช่วงเพื่อวัดผลของความผิดพลาด ลองอย่างน้อยลมสงบและลมเริ่มต้น รวมช็อตสั้น ตีเลย เข้าบังเกอร์/ขอบ Rough และแนวตัดตรง
2. ให้ช็อตแรกที่เล็งโซนและใช้พลังเหมาะสมหยุดบน Fairway ในระยะ 190–220 ม. และช็อตสองเริ่มจาก lie ที่หยุดจริงแล้วไปจบใน Green ด้วยช็อตปกติ ตรวจหลายค่าพลังที่ติดกันและการชดเชยลมจริง หากช่วงติด Green แคบ ให้ลองปรับรูปทางเข้าและ slope หรือเลือกตำแหน่ง Pin ในช่วงระยะที่อนุญาต ก่อนเสนอแก้ไม้หรือสมการลูก
3. ทวนผ่าน `/game` ด้วยเกจและเมนูไม้เดิม ตรวจว่าตัวแสดง Par และระยะตรงกับ simulation ตัวละคร/กล้องย้ายตามลูก และ Auto คำนวณจากตำแหน่งใหม่ ใช้ aim/club manual ได้
4. เก็บ **Screenshot จากเกมจริง 3 มุม** ใน PR ที่แก้สนามทุกครั้ง ได้แก่ **Tee Box View**, **Full Course Top-down View** ที่เห็น Tee ถึง Green ในภาพเดียว และ **Landing Zone to Green View** จากตำแหน่งที่ลูกหยุดจริง สำหรับ PR 02 ให้จัดกล้อง overhead ชั่วคราวด้วย browser harness บน scene ที่กำลังเรนเดอร์และระบุในคำอธิบายภาพว่าเป็นมุม QA ส่วน Tee และ Landing ให้ใช้ภาพหลังผู้เล่นเข้าเฟรมและลูกหยุด
5. ใช้ [terrain-browser-integration.cjs](scripts/terrain-browser-integration.cjs), [target-camera-browser.cjs](scripts/target-camera-browser.cjs) และ [final-gameplay-qa.cjs](scripts/final-gameplay-qa.cjs) เป็นจุดต่อยอด สคริปต์ browser ใช้ `GOLF_PLAYWRIGHT_MODULE` และ `GOLF_BROWSER_EXECUTABLE` ตั้ง output ไปยังโฟลเดอร์ผลของ PR แยกจาก artifact เก่า บันทึก viewport, browser, config และ shot trace ไว้กับภาพ

### ไฟล์สำหรับ PR 02

| ไฟล์ | ขอบเขต |
| --- | --- |
| [game/course/courseData.js](game/course/courseData.js) | เปลี่ยน Par, Cup, course data version, render bounds และ spacing ตรวจว่า data adapter ส่ง config เดียวกันให้ทุกระบบ |
| [game/course/surfaceData.js](game/course/surfaceData.js), [game/course/terrainData.js](game/course/terrainData.js) | กำหนดแนว Fairway, Tee/Green, Rough, ตำแหน่งบังเกอร์พื้นฐาน และเนินตั้งต้น โดยใช้สูตรเดิมร่วมกับ render/physics |
| [game/world/hazardMetadata.js](game/world/hazardMetadata.js), [game/config/hazardConfig.js](game/config/hazardConfig.js), [game/world/obstacleMetadata.js](game/world/obstacleMetadata.js) | ขยาย OB/safety เก็บ basin และน้ำให้ตรงกัน ย้ายสิ่งกีดขวางเดิมออกจากแนว Fairway/Green และให้ visual transform ตรงกับ collision |
| [game/course/courseGeometry.js](game/course/courseGeometry.js), [game/course/createCourse.js](game/course/createCourse.js), [game/scenes/GolfScene.js](game/scenes/GolfScene.js) | ตรวจผลจากข้อมูลใหม่ แก้เฉพาะเมื่อพบขอบผิว/mesh คลาดหรือ fog บังแนวเล่น การจัดวางฉากหลังและต้นไม้ขั้นสุดท้ายอยู่ใน PR 03 |
| [game/tests/terrain.test.js](game/tests/terrain.test.js), [game/tests/rendering.test.js](game/tests/rendering.test.js), [game/tests/integration.test.js](game/tests/integration.test.js), [game/tests/shotPrediction.test.js](game/tests/shotPrediction.test.js) | ทวนการสุ่มตัวอย่างผิว ตำแหน่ง Cup และ prediction เทียบ physics จริง เพิ่ม trace เฉพาะเส้นทางสองช็อตของเลย์เอาต์ใหม่ |
| [game/tests/hole.test.js](game/tests/hole.test.js), [game/tests/hazard.test.js](game/tests/hazard.test.js), [game/tests/collision.test.js](game/tests/collision.test.js), [game/tests/advancedPhysics.test.js](game/tests/advancedPhysics.test.js), [game/tests/surfaceSpin.test.js](game/tests/surfaceSpin.test.js), [game/tests/clubs.test.js](game/tests/clubs.test.js) | ตรวจ fixture ที่ผูกกับ Cup Z 70, OB X 70, ความสูงเดิม หรือ collider ID เดิม ใช้ค่าจาก config เมื่อเจตนาเป็นการทดสอบสนามปัจจุบัน และใช้ fixture หลุมสั้นเมื่อเจตนาเป็นการล็อกพฤติกรรม simulation เดิม |

## ขอบเขตหลัง PR 02 และสถานะสุดท้าย

- **PR 03** ปั้นขอบสนามและกรีนให้มีรูปทรงเป็นธรรมชาติ วางบังเกอร์ข้างแนวลงลูกและข้าง Green เพิ่มต้นไม้ หญ้า ดอกไม้ และภูเขาด้วยระบบและวัสดุของโปรเจกต์ ตรวจผลต่อทั้งช็อตและมุมมองไกลอีกครั้ง
- **PR 04 · อนุมัติแล้ว** ปรับการอ่านระยะและจุดตก พร้อมทวนผลช็อตเดิมจาก PR 03
- **PR 05 · ยกเลิก** งานปรับกล้องและมุมมองสนาม
- **PR 06 · ยกเลิก** งานปรับประสิทธิภาพเพิ่มเติม

## สถานะ PR 01

- `npm test` ผ่าน **252/252** บน working tree ที่ใช้ตรวจ รวมไฟล์ที่กำลังแก้และไฟล์ใหม่ที่มีอยู่ก่อนเริ่มงาน
- การทดลองเลย์เอาต์ 392 ม. รันใน Node เท่านั้น ผลจาก browser, เล่นจบหลุม และภาพเกมทั้งสามมุมเป็นรายการตรวจของ PR ที่แก้สนาม
- งานรอบนี้ส่งมอบเอกสาร audit เท่านั้น เพื่อรอรีวิวแนวทางก่อนเริ่ม PR 02

## ผล Implementation และการตรวจ PR 02

### Course Expansion

Clover Meadow Hole 01 เวอร์ชันข้อมูล 2 เป็น **Par 4 ระยะ 392.00 ม.** จาก Tee (0,0) ถึง Pin (0,392) บนระนาบ X/Z Fairway ต่อเนื่องเข้า Green และเบี่ยงจากแนวตรงได้สูงสุด 36 ม. วัดหน้าตัด X ตลอดช่วง centerline ได้ **38.21–45.74 ม.** Green คงรูปวงรีเดิมและขยายเป็น **30 × 32 ม.** Tee ยังคง **9.2 × 6.2 ม.** จุดลงเล่นช็อตแรกอยู่ช่วง **190–220 ม. หลังลูกหยุด** บริเวณโค้งกลางสนามด้านในของแนวต้นไม้และถัดจากบังเกอร์ด้านข้าง

กริดเดิมสร้างจาก X −64 ถึง 94 และ Z −28 ถึง 430 ม. ระยะกริด 2 ม. และละเอียด 1 ม. บริเวณ Tee เพื่อรักษาเส้นขอบ ใช้ฟังก์ชันความสูงและ normal ร่วมกับ collision เดิม Mesh มี **21,456 vertices / 41,848 triangles** คลาดสูงสุด **2.37 ซม.** ที่ centroid ของสามเหลี่ยมใน playable bounds เมื่อเทียบกับ heightfield ขอบ OB อยู่ที่ X −60 ถึง 90 และ Z −24 ถึง 425 ม. ส่วน safety maxZ อยู่ที่ 650 ม.

UV ยังเป็น X/Z × 0.12 จึงคงความถี่ของลายหญ้าและทรายตามระยะโลก ใช้สี ลายตัดหญ้า วัสดุ เท็กซ์เจอร์ shader แสง เงา และฉากฟ้าเดิม คงบ่อน้ำเดิมที่หลัง Tee ย้ายบังเกอร์เดิมสองจุดไปข้าง Landing Zone และ Green และจัดวางต้นไม้ หิน กำแพง และเนินฉากหลังเดิมตามขนาดสนาม ต้นไม้ หิน และกำแพงทั้ง 40 collider ยังใช้ข้อมูลเดียวกับตำแหน่งที่วาด

### ผลผ่าน Power Gauge ในเกม

Chrome 158 ที่ `/game` ขนาด 1440 × 900 ใช้คีย์บอร์ด A/D และกด Space จริงทั้งสามช่วง Power Gauge ผ่าน Playwright controlled clock ลูกและฟิสิกส์ทำงานตามเส้นทางปกติ ใช้ตำแหน่งที่ลูกหยุดจริงเริ่มช็อตสอง ตารางแสดงพลังที่เกจ commit สำเร็จ ทุกแถวใช้ 1W ไม่มี hazard และเคสที่ขึ้น Green เลือก PT อัตโนมัติ

| ลม / การทดสอบ | พลังที่กดได้ | First contact (ม.) | ระยะลูกหยุดจากจุดตี (ม.) | พื้นที่หยุด / ระยะเหลือถึง Pin |
| --- | ---: | ---: | ---: | --- |
| สงบ · ช็อตแรก (เล็ง +10.31°) | 58.33% | 48.44 | 207.87 | Fairway / 189.44 ม. |
| สงบ · ช็อตสอง เล็ง Pin | 52.08% | 40.89 | 173.84 | Green / 15.89 ม. · Auto PT |
| สงบ · ช็อตสองจาก lie เดิม ลองพลังต่ำ | 49.31% | 36.90 | 158.29 | Fairway ก่อน Green / 31.31 ม. |
| สงบ · ช็อตสองจาก lie เดิม ลองพลังสูง | 54.86% | 45.05 | 206.06 | Rough หลัง Green / 17.87 ม. |
| ลมเริ่มต้น 3.0 ม./วินาที · ช็อตแรก (เล็ง +5.73°) | 54.86% | 43.95 | 204.83 | Fairway / 191.30 ม. |
| ลมเริ่มต้น · ช็อตสอง เล็ง Pin ที่ −8.57° | 52.08% | 40.92 | 182.91 | Fairway / 15.98 ม. |
| ลมเริ่มต้น · ช็อตสอง เล็งซ้ายเพิ่ม 4.20° เป็น −12.77° | 52.08% | 40.87 | 186.33 | Green / 4.97 ม. · Auto PT |

คู่ทดสอบลมเริ่มต้นใช้ตำแหน่งหยุดของช็อตแรกตรงกัน และช็อตสองมีพลังและ accuracy เท่ากัน การเล็งซ้ายเพิ่มทำให้เหลือระยะพัตต์น้อยลง 11.01 ม. สำหรับช็อตสงบที่พลังต่ำและสูงมีผล timing ตามค่าที่บันทึกในรายงาน จึงเป็นตัวอย่างของการตีจริงผ่านเกจ ไม่ได้ใช้กำหนดขอบเขตพลังที่รับประกันว่าจะขึ้น Green

การรันเงื่อนไขเทียบ PR 01 ให้ **138.29 ม.** สำหรับ first contact ของ 1W เต็มแรงบนพื้นราบลมสงบ และเมื่อใช้เกจใน Node ที่พลัง 59% / 52% กับ impact ตรงกลางที่สนามจริง ได้ **213.32 ม.** หลังไดรฟ์และ **9.32 ม.** เหลือถึง Pin หลังช็อตสอง ตามลำดับ ตัวเลขในตารางเบราว์เซอร์สะท้อนพลังและมุมที่ผู้ทดสอบกดได้จริง ไม้และสมการฟิสิกส์ใช้ชุดเดิม

หลักฐานคำสั่งตี ตำแหน่งลูก ลม และสโตรกอยู่ใน [before.json](artifacts/clover-pr02/before.json) และ [after.json](artifacts/clover-pr02/after.json) รันซ้ำด้วย `node scripts/course-layout-browser.cjs after` โดยตั้ง `GOLF_PLAYWRIGHT_MODULE` และ `GOLF_BROWSER_EXECUTABLE` ใช้ `GOLF_TEST_ORIGIN` ถ้า dev server อยู่คนละพอร์ต

### ภาพ Before / After จากเกม

| มุม | Before · 70 ม. | After · 392 ม. |
| --- | --- | --- |
| Tee Box | [before-tee-box.png](artifacts/clover-pr02/before-tee-box.png) | [after-tee-box.png](artifacts/clover-pr02/after-tee-box.png) |
| Full Course Top-down | [before-top-down.png](artifacts/clover-pr02/before-top-down.png) | [after-top-down.png](artifacts/clover-pr02/after-top-down.png) |
| หลังช็อตแรก มองไป Green | [before-landing-zone.png](artifacts/clover-pr02/before-landing-zone.png) | [after-landing-zone.png](artifacts/clover-pr02/after-landing-zone.png) |

ภาพมุมสูงใช้กล้อง QA จัดเต็มหลุมตามความยาวแต่ละเวอร์ชัน ในภาพสนาม 392 ม. ปรับ fog และซ่อน mesh เมฆชั่วคราวเฉพาะตอนจับภาพ ภาพ Tee และหลังช็อตแรกใช้กล้องหลังลูกของเกม จุดหลังช็อตแรก Before เป็นจุดที่ลูกหยุดจริงบนหลุมเดิมซึ่งยังไม่มี Landing Zone สำหรับ Par 4

### ไฟล์ที่แก้และผล Regression

- ข้อมูลหลุมและผิวสนาม [courseData.js](game/course/courseData.js), [surfaceData.js](game/course/surfaceData.js), [surfaceMetadata.js](game/course/surfaceMetadata.js), [terrainData.js](game/course/terrainData.js)
- ความละเอียดกริดและตำแหน่งเนินฉากหลัง [courseGeometry.js](game/course/courseGeometry.js), [createCourse.js](game/course/createCourse.js)
- ขอบเขต hazard และตำแหน่งสิ่งกีดขวาง [hazardConfig.js](game/config/hazardConfig.js), [hazardMetadata.js](game/world/hazardMetadata.js), [obstacleMetadata.js](game/world/obstacleMetadata.js)
- ทดสอบเลย์เอาต์ใหม่ [courseLayout.test.js](game/tests/courseLayout.test.js) และเก็บ baseline หลุมเดิมก่อนแก้ที่ commit `642367d343f20a67a0827c973410600a5e8b603a` พร้อม [clover-v1.json](game/tests/fixtures/clover-v1.json) และ [clover-v1.js](game/tests/fixtures/clover-v1.js) การทดสอบที่ต้องอ้างผลคาลิเบรตเดิมเลือก fixture นี้อย่างชัดเจน ส่วนการทดสอบที่เช็กพฤติกรรมทั่วไปอ้างพิกัด Pin ของ config ปัจจุบัน
- ทวนเทสต์เดิม [advancedPhysics](game/tests/advancedPhysics.test.js), [aimControls](game/tests/aimControls.test.js), [asterRuntime](game/tests/asterRuntime.test.js), [clubs](game/tests/clubs.test.js), [collision](game/tests/collision.test.js), [golf](game/tests/golf.test.js), [golfer](game/tests/golfer.test.js), [hazard](game/tests/hazard.test.js), [hole](game/tests/hole.test.js), [integration](game/tests/integration.test.js), [shotGauge](game/tests/shotGauge.test.js), [shotPrediction](game/tests/shotPrediction.test.js), [surfaceSpin](game/tests/surfaceSpin.test.js), [terrain](game/tests/terrain.test.js), [zoomGrid](game/tests/zoomGrid.test.js)
- หลักฐานภาพและการกดเกจ [course-layout-browser.cjs](scripts/course-layout-browser.cjs), [artifacts/clover-pr02](artifacts/clover-pr02)
- `npm test` ผ่าน **255/255** เทียบกับ baseline **252/252** เทสต์เดิมผ่านครบและเพิ่ม 3 เทสต์สำหรับเลย์เอาต์ใหม่ `npm run build` ผ่านด้วย Next.js 16.4.6 และสร้าง `/game` สำเร็จ `git diff --check` ผ่าน งานที่ค้างอยู่ใน working tree ก่อน PR 02 ยังคงอยู่

### รายการสำหรับ PR 03 และรอ Visual Review

- ทางเข้า Green ยังไวต่อพลังและมุมของ 1W เพราะระยะหลังเด้งและกลิ้งมากกว่าระยะลอยในช็อตพลังกลาง ให้ทวนความชันทางเข้าและพื้นที่หยุดข้าง Green เมื่อจัดรายละเอียดพื้นสนามและบังเกอร์ โดยใช้จุดพักและพลังจากรายงานนี้เปรียบเทียบก่อน/หลัง
- คงเอกลักษณ์สนามตามภาพ After และตรวจตำแหน่งกลุ่มต้นไม้กับแอสเซ็ตเดิมบริเวณโค้งและหลัง Green เพื่อให้อ่านแนวเล่นที่ระยะไกล รวมถึงทวนว่า collider อยู่ด้านข้างของแนวเล่น
- ภาพเต็มหลุมสำหรับ Visual Review ใช้กล้อง QA ส่วนตัวบอกความแตกต่างระหว่างจุดตกแรกกับจุดหยุดส่งมอบใน PR 04

## ผล Implementation และการตรวจ PR 03

### รูปร่างสนามและภูมิทัศน์

- ทวนภาพ Before ของ PR 02 และเปิดภาพ A–E อีกครั้ง ใช้แนวด้านข้างที่มีช่องเปิดจากภาพ Tee Box และการจัดกลุ่มต้นไม้กับบังเกอร์ด้านข้างจากภาพเหนือสนามเป็นแนวทางให้มองเห็นระยะเป็นช่วง ๆ [ภาพ A](https://cdn-ak.f.st-hatena.com/images/fotolife/p/partygame/20251012/20251012102953.jpg) · [ภาพ B](https://gamefabrique.com/storage/screenshots/wii/super-swing-golf-15.png) · [ภาพ C](https://pangya.wiki/w/images/b/ba/Blue_lagoon_hole_3.jpg) · [ภาพ D](https://pangya.wiki/w/images/a/a6/Blue_lagoon_hole_1.jpg) · [ภาพ E](https://pangyaxlab.com/game-assets/converted/site/shot-tee.webp)
- Clover Meadow Hole 01 เวอร์ชันข้อมูล 3 ยังคง **Par 4 / 392.00 ม.** และ Green วงรี **30 × 32 ม.** ปรับขอบ Fairway ซ้ายและขวาแยกกันตามจุดควบคุม 14 จุด ความกว้างหน้าตัดอยู่ที่ **35.72–49.48 ม.** ช่วง Z 184–223 ม. ใช้ขอบเดิมของ PR 02 ครอบคลุมพื้นที่ที่ลูกหยุดหลังช็อตแรกในชุดทดสอบ
- เพิ่มเนิน Rough 9 จุด รวมเนินสองข้างทางออกจาก Tee และแนวหลัง Green ใช้ height sampler และ terrain mesh เดิม บังเกอร์ 4 จุดวางด้านข้าง Fairway และ Green หมุนแนวแต่ละบ่อและทำแอ่งตื้นด้วยข้อมูลความสูงเดิม ช่องตีเข้า Green ระหว่างบังเกอร์ยังเปิดอยู่
- จัดต้นไม้ **38 ต้นเป็น 11 กลุ่ม** สลับขนาดและช่องเปิด ใช้ทรงต้นไม้และพุ่มเดิมทุกกลุ่ม ฐานต้นและ collider อ้างความสูงเดียวกัน เทสต์ยืนยันว่าจุดวางสิ่งกีดขวางทั้งหมดอยู่ใน Rough เพิ่มเนินฉากหลังด้วยทรงและวัสดุเดิมอีก 6 จุดเพื่อให้เห็นแนวด้านข้างและหลัง Green ที่ต่างระยะกัน
- Terrain mesh มี **21,456 vertices / 41,848 triangles** เท่า PR 02 ฉากสนามจาก NullEngine วัดได้ **107,881 triangles** และเทสต์ฉากรวมผ่านเพดานเดิม 110,000 triangles ความคลาดที่ centroid ระหว่าง mesh กับ heightfield สูงสุด **2.69 ซม.** บน Fairway, **4.47 ซม.** ใน Rough และ **6.53 ซม.** ในบังเกอร์ใกล้รอยแอ่ง
- ตรวจ Git diff เทียบ worktree ก่อนเริ่ม PR 03 แล้ว ไฟล์งานหลักคือ [surfaceData.js](game/course/surfaceData.js), [surfaceMetadata.js](game/course/surfaceMetadata.js), [terrainData.js](game/course/terrainData.js), [courseData.js](game/course/courseData.js), [obstacleMetadata.js](game/world/obstacleMetadata.js) และ [createCourse.js](game/course/createCourse.js) ใช้ Grass/Sand Material, Texture, Shader, Lighting, Shadows, กล้องและ UI เดิม รวมถึง Character, Animation, Club Distance และ Ball Physics เดิม

### Gameplay Regression เทียบ PR 02

เล่นผ่านเกจจริงที่ `/game` ด้วยขั้นตอนและพลังเดียวกับ PR 02 ใน Chrome ผ่าน Playwright controlled clock และใช้ตำแหน่งหยุดจริงสำหรับช็อตสอง ทวนซ้ำโดย replay ทั้งห้าคู่คำสั่งจากรายงาน PR 02 ผ่าน `GolfGame` ที่ 120 Hz ได้ตำแหน่งก่อนตีและจุดหยุด, lie, ระยะ Pin และ Auto Club ตรงกับ PR 02 ทุกคู่

| เงื่อนไข | ช็อต 1 | ผลช็อต 2 |
| --- | --- | --- |
| ลมสงบ | Fairway ที่ **207.87 ม.** จาก Tee | Green เหลือ **15.89 ม.** · Auto PT |
| ลมเริ่มต้น 3 ม./วินาที เล็งตรง Pin | Fairway ที่ **204.83 ม.** จาก Tee | Fairway เหลือ **15.98 ม.** |
| ลมเริ่มต้น 3 ม./วินาที เล็งซ้ายเพิ่ม 4.20° | Fairway ที่ **204.83 ม.** จาก Tee | Green เหลือ **4.97 ม.** · Auto PT |

ช็อตสองลมสงบที่พลังต่ำ 49.31% และสูง 54.86% ให้ผล Fairway ก่อน Green และ Rough หลัง Green ตามลำดับเหมือน PR 02 ช่วงพลังของ approach ยังไวต่อจังหวะกดและลม [ผล PR 02](artifacts/clover-pr02/after.json) · [ผล PR 03](artifacts/clover-pr03/landscape-after.json)

### Visual Review

| มุม | ก่อน PR 03 | หลัง PR 03 |
| --- | --- | --- |
| Tee Box | [Before](artifacts/clover-pr03/landscape-before-tee-box.png) | [After](artifacts/clover-pr03/landscape-after-tee-box.png) |
| Full Course Top-down | [Before](artifacts/clover-pr03/landscape-before-top-down.png) | [After](artifacts/clover-pr03/landscape-after-top-down.png) |
| Landing Zone to Green | [Before](artifacts/clover-pr03/landscape-before-landing-zone.png) | [After](artifacts/clover-pr03/landscape-after-landing-zone.png) |
| Mobile Portrait 430 × 932 | [Before](artifacts/clover-pr03/landscape-before-mobile-portrait.png) | [After](artifacts/clover-pr03/landscape-after-mobile-portrait.png) |

ทุกภาพมาจากการเรนเดอร์ในเกม มุมบนใช้กล้อง QA พร้อมพักหมอกและเมฆชั่วคราวทั้งสองฝั่ง ภาพ Portrait ใช้ Chrome ที่จำลองจอและการสัมผัสบนมือถือ ส่วนภาพจาก Landing Zone ใช้กล้องหลังลูกหลังจากลูกหยุดจริง คำสั่งสำหรับรันซ้ำคือ `node scripts/course-layout-browser.cjs landscape-after` โดยตั้ง path ของ Playwright และ Chrome ตาม PR 02 [สคริปต์ทดสอบ](scripts/course-layout-browser.cjs)

`npm test` ผ่าน **255/255** เท่ากับ baseline PR 02, `npm run build` ผ่านและสร้าง `/game` สำเร็จ, `git diff --check` ผ่าน รอ Visual Review ก่อนเริ่ม PR 04

## Baseline ที่อนุมัติและผล PR 04

### Baseline สนาม

PR 03 ที่อนุมัติแล้วคือ baseline ของ Clover Meadow Hole 01 เวอร์ชันข้อมูล 3, **Par 4 / 392 ม.** ใช้ภาพ After ทั้งสี่มุมในหัวข้อ PR 03 เป็นภาพเทียบ คงรูป Fairway, terrain sculpt, วัสดุหญ้าและทราย, ตำแหน่งกลุ่มต้นไม้, แสง เงา และ environment art หากพบ gameplay bug ที่จำเป็นต้องแก้สนาม ให้ระบุสิ่งที่เปลี่ยนและทวนช็อตกับภาพเทียบ baseline ใช้ `shasum -a 256 -c artifacts/clover-pr03/approved-baseline.sha256` จาก root เพื่อตรวจไฟล์สนาม ภาพ แสง กล้อง และฟิสิกส์ที่ถูกล็อก [ลายนิ้วมือไฟล์ baseline](artifacts/clover-pr03/approved-baseline.sha256)

### ความหมายของระยะบน HUD

| ข้อความ | แหล่งข้อมูลและความหมาย |
| --- | --- |
| `1W Ref 140 m` | ระยะอ้างอิง nominal ของไม้จาก club set ในสภาพลมสงบ ใช้ช่วยเลือกไม้ Auto ตัวเลขนี้แยกจากพรีวิวบน lie จริง |
| `Carry / first landing` | ระยะราบจากลูกถึงจุดสัมผัสพื้นครั้งแรก ตรงกับตัวเลข `Land` ที่จุดตกในโลก 3D เส้นตรงยังแสดงทิศเล็ง |
| `Est. total` | ระยะราบจากจุดตีถึงจุดที่ลูกหยุดตาม simulation รวมช่วงเด้งและกลิ้ง แสดงขีดเมื่อยังไม่มีจุดหยุดที่ยืนยันได้ เช่น พรีวิวขณะเล็งต่อเนื่องหรือคาดว่าจะเข้า hazard |
| `TO PIN` | ระยะราบจากลูกปัจจุบันถึง Pin ค่าความสูงแสดงข้าง ๆ เมื่อจบช็อต ระยะเริ่มต้นของช็อตถัดไปอ้างจากลูกที่หยุดจริง |
| `Scale` และ `Est. roll` | ระยะสเกลของเกจพัตต์หรือชิปช่วงสั้น แยกจากระยะกลิ้งที่คาดของพัตต์ ใช้ power ที่แปลงจากเกจตาม launch จริง |

ระหว่างวางแผน หน้าจอแสดงกำลังที่ใช้ในพรีวิว ค่าเริ่มต้นสำหรับช็อตลอยคือ 100% และใช้ Z/X เดิมเพื่อขยับ caliper บนเดสก์ท็อป ระหว่างกวาดเกจใช้กำลังพรีวิวเดิมเพื่อลดการกระพริบ ตัวเลขและจุดตกจะคำนวณจากแรงที่ล็อกทันทีเมื่อเข้าเฟส Impact พรีวิวสมมติว่า impact อยู่ตรงกลาง เมื่อคาดว่าจะเข้า OB หรือน้ำหลังแตะพื้น พรีวิวยังเก็บตำแหน่งตกแรกและแสดง hazard แยกจากระยะหยุด

### ผลทดสอบและภาพ PR 04

ทดสอบเกจจริงทั้งห้าคู่จาก PR 03 ผลช็อตและ telemetry ตรงกับ baseline รวมกรณีลมสงบ ตีสั้น ตีเลย ลมเริ่มต้นเล็งตรง และชดเชยลม ตัวอย่างช็อตสองลมสงบจาก Landing Zone เมื่อแรงล็อก **52.08%** แสดง **189.4 ม. ถึง Pin**, **40.9 ม. ถึงจุดตกแรก**, และ **173.8 ม. ถึงจุดหยุดที่คาด** ตำแหน่ง marker ตรงกับ first contact และจุดหยุดของลูกตรงกับพรีวิวในช็อตที่ impact อยู่ตรงกลาง [ผลทดสอบ Playwright](artifacts/clover-pr04/distance-ux.json)

- [Tee Box UI](artifacts/clover-pr04/distance-ux-tee-box.png)
- [Landing Zone UI ขณะล็อกแรงช็อตสอง](artifacts/clover-pr04/distance-ux-landing-zone.png)
- [Mobile Portrait UI 430 × 932](artifacts/clover-pr04/distance-ux-mobile-portrait.png)

ไฟล์หลักของ PR 04 ได้แก่ [GameHUD.jsx](components/game/GameHUD.jsx), [GameplayHUD.css](components/game/GameplayHUD.css), [MobilePresentation.css](components/game/MobilePresentation.css), [ShotGauge.jsx](components/game/ShotGauge.jsx), [GameEngine.js](game/core/GameEngine.js), [AimTargetView.js](game/scenes/AimTargetView.js) และ [ShotPrediction.js](game/systems/ShotPrediction.js) ซึ่งใช้ simulation เฉพาะการแสดงผล เพิ่ม regression สำหรับพัตต์ที่ล็อกแรงและกรณี OB หลังลูกแตะพื้นใน [shotPrediction.test.js](game/tests/shotPrediction.test.js) และทดสอบตำแหน่งป้ายใน [targetGuidance.test.js](game/tests/targetGuidance.test.js)

ผลตรวจของ PR 04 คือ `npm test` ผ่าน **257/257**, `npm run build` ผ่านและสร้าง `/game` สำเร็จ, `git diff --check` ผ่าน และ checksum ของไฟล์สนามที่ล็อกก่อน PR 04 ตรงครบ **38/38** PR 04 ได้รับอนุมัติเป็น Final Approved Baseline และปิดงาน Course Expansion แล้ว
