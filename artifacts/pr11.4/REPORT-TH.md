# PR 11.4 — Power Spin Physics & Ground VFX

สถานะ **พร้อมตรวจรับบน branch แยก** · ทดสอบวันที่ 14 ธันวาคม 2569 · [เปิดเกมพอร์ต 3000](http://127.0.0.1:3000/game)

## พฤติกรรมที่เปลี่ยน

- Power Backspin ใช้การกระดอนและการเคลื่อนที่ไปข้างหน้าก่อน เมื่อช่วงกระดอนจบจึงชะลอและเริ่มแรงย้อนหนึ่งครั้ง Power Topspin ใช้ช่วงกลิ้งตามพื้นจนเกือบหยุด จากนั้นรอช่วงสั้น ๆ ก่อนหมุนไปข้างหน้า
- Tomahawk แบบผสมยังเล่นเอฟเฟกต์จุดกระแทกเดิมเมื่อแตะพื้นครั้งแรก ช่วง Power Spin มีจังหวะแยกออกไปตามสถานะลูก ระบบถ้วย Hazard และ Collision รับตำแหน่งลูกจากวงรอบ Physics เดิม
- รอยไหม้ของ Backspin ใช้ mesh ทาบผิว Terrain และสร้างจากตำแหน่งลูกขณะหมุนจริง รอยขอบฟุ้งและค่อย ๆ จาง พื้นทรายใช้ฝุ่นสีทราย รอยไหม้จำกัด 4 แถบและอนุภาคจำกัด 36 ตัวต่อฉาก
- ลูกหมุนตามความเร็วเชิงมุมในช่วง Active เสียงสังเคราะห์เริ่มและหยุดจากสถานะเกม เกณฑ์ PERFECT, เกจ Tomahawk และจังหวะกดตีจาก PR 11.3 ใช้กติกาของโปรเจกต์เดิม

โค้ดเดิมให้ `specialLanding` รับทั้งเหตุการณ์แตะพื้นและแรง Power Spin จึงใช้แรงพิเศษทันทีใน callback แรก ตารางเปรียบเทียบและสาเหตุอยู่ในรายงานแยก จังหวะใหม่อิงลำดับจากบทความและคู่มือผู้เล่น ค่าตัวเลขเป็นค่าที่ปรับสำหรับสนามนี้ คลิปอ้างอิงที่ให้มาเปิดเล่นผ่านเครื่องมือที่ใช้ไม่ได้ จึงใช้ภาพนิ่งและคำบรรยายประกอบ และยังยืนยัน timing แบบรายเฟรมกับต้นฉบับไม่ได้ [Audit ก่อนแก้](AUDIT-TH.md) · [บทความ 4Gamer](https://www.4gamer.net/weekly/pangya/006/pangya_006.shtml) · [StrategyWiki](https://strategywiki.org/wiki/PangYa/Special_Shots)

## เวลาจากการตีจริง

ชุดเปรียบเทียบใช้ 7I แรงประมาณ 89% ใน Chrome บนสนามเดียวกัน วัดด้วยเวลา Physics แบบ fixed timestep

| ช็อต | ก่อนแก้เมื่อแตะพื้น | หลังแก้ เริ่ม Spin หลังแตะพื้น | ความเร็วตอนเริ่ม | ระยะในช่วง Spin |
| --- | --- | ---: | ---: | ---: |
| Power Backspin | ย้อนทันที | 1.442 วินาที | 0.031 ม./วินาที | 2.31 ม. |
| Power Topspin | แรงส่งไปข้างหน้าทันที | 6.425 วินาที | 0.115 ม./วินาที | 2.70 ม. |
| Tomahawk Backspin | ย้อนทันทีเมื่อปัก | 0.967 วินาที | 0.115 ม./วินาที | 2.33 ม. |
| Tomahawk Topspin | แรงส่งไปข้างหน้าทันทีเมื่อปัก | 1.050 วินาที | 0.115 ม./วินาที | 2.70 ม. |

[รายช็อต CSV](shots.csv) · [State Transition CSV](state-transitions.csv) · [ข้อมูลก่อนแก้](before.json) · [ข้อมูลหลังแก้](after.json) · [เทเลเมทรีฉบับสรุป](verification.json)

## ผลทดสอบ

| รายการ | สถานะ | ผล |
| --- | --- | --- |
| ช็อตจริงทั้ง 6 รูปแบบ | PASS | Normal, Backspin, Topspin และ Tomahawk ทั้ง 3 แบบ ผ่าน HUD ใน Chrome |
| Woods / Irons / Wedges / SW | PASS | 1W, 7I, PW และ SW 10, 20, 55 ม. ทดสอบแรงต่ำถึง 100% และตั้ง Spin ผ่าน HUD หลายระดับ |
| ผิวสนามและความลาด | PASS | พบ Spin บน Fairway, Rough, Green, Bunker และแถบ Fringe ทั้งพื้นลาดขึ้น ลง และเอียงข้าง รวมข้ามจาก Fairway เข้า Green |
| Edge cases | PASS | ลูกลงถ้วยหลังเริ่ม Spin, ลูกใกล้ต้นไม้, ลงน้ำและ OB หลังเริ่ม Spin แล้วกลับสู่สถานะพร้อมตี ทดสอบจังหวะ MISS, Tomahawk แรงต่ำ และ PT ซึ่งไม่เกิด Power Spin |
| ทรัพยากรต่อเนื่อง | PASS | Backspin 7 ช็อตต่อเนื่องโดยไม่ Reset ระหว่างช็อต แล้ว Reset ล้าง decal และอนุภาคเป็น 0 เปลี่ยนหลุมแล้ว scene และ render loop ของหลุมเดิมถูก dispose |
| Regression PR 11.3 | PASS | UAT ตัวแทน 27/27 เคส ผ่าน Mouse, Keyboard และ Touch Emulation จาก 28 ช็อตที่บันทึก เกจตอบสนองครบสามขั้น และเพิ่ม 1 สโตรกต่อ launch |
| Normal และ Tomahawk ปกติ | PASS | Replay 55 วิถี รวม 30,452 fixed ticks ตรงกับ baseline ทุกไบต์ |
| Automated Tests / Production Build | PASS | 309/309 และ Build ผ่าน |
| มือถือจริงและการยืนยันภาพเคลื่อนไหวต้นฉบับรายเฟรม | NOT TESTED | Touch ใช้ Chrome Emulation และจังหวะอ้างอิงตรวจจากภาพนิ่งกับเอกสารที่เข้าถึงได้ |

ชุดเทียบและทดสอบเฉพาะจุดผ่าน 45 ช็อตจากทั้งก่อนและหลังแก้ นับเฉพาะช็อตที่ตรงกับกรณีทดสอบ เทเลเมทรีตรวจ 1 launch และ 1 สโตรกตอนลูกออกทุกช็อต โทษน้ำและ OB บันทึกตามกติกาหลังจากนั้น ส่วนการทดสอบเดิมที่คาดให้ลูกย้อนตั้งแต่จุดสัมผัสแรกได้ปรับ assertion ให้ตรวจช่วง Active และคงข้อทดสอบการหยุดบนกรีนกับระยะช็อตปกติ

[Mouse matrix](matrix-mouse.json) · [Touch matrix](matrix-touch.json) · [ถ้วยและเปลี่ยนหลุม](cup.json) · [Replay](replay.json) · [Regression Mouse](regression/mouse-smoke.json) · [Regression Keyboard](regression/keyboard-smoke.json) · [Regression Touch](regression/touch-smoke.json) · [Automated Tests](test.log) · [Production Build](build.log)

## วิดีโอ Gameplay

- [ก่อนแก้](before.webm) · [หลังแก้](after.webm)
- [Normal, Power Backspin และ Power Topspin](normal-power-spin-comparison.webm) · [Tomahawk ทั้ง 3 แบบ](tomahawk-comparison.webm)
- [จังหวะตกพื้นและเริ่ม Spin ความเร็วครึ่งหนึ่ง](slow-motion.webm) · [ภาพใกล้รอยไหม้](close-up.webm) · [Spin ลงถ้วยและเปลี่ยนหลุม](cup.webm)

ภาพใกล้ปรับมุมในสคริปต์บันทึกเท่านั้น วิดีโอบันทึกภาพจากเกม ส่วนการเริ่มและหยุดเสียงตรวจจากเทเลเมทรีของ Web Audio ในกรณีทดสอบจริง

## Performance บน Mac Apple M2

| ฉาก/ตัววัด | ก่อน | หลัง |
| --- | ---: | ---: |
| ชุด 6 ช็อต FPS เฉลี่ย | 59.91 | 59.92 |
| ชุด 6 ช็อต Frame Time P95 | 17.40 ms | 17.40 ms |
| ชุด 6 ช็อต Draw Calls P95 / Mesh สูงสุด | 107 / 68 | 107 / 68 |
| ชุดยิง Backspin ต่อเนื่อง FPS เฉลี่ย | 59.60 | 59.55 |
| ชุดยิงต่อเนื่อง Draw Calls P95 / Mesh สูงสุด | 101 / 68 | 105 / 69 |
| ชุดยิงต่อเนื่อง Heap หลัง GC ช็อตแรก → ช็อตที่ 7 | 57.3 → 59.1 MiB | 57.7 → 59.9 MiB |
| ชุดยิงต่อเนื่อง Decal / Particle สูงสุด | 0 / 0 | 2 / 13 |

ฝั่งหลังแก้มี 63 meshes และ 57 textures คงที่หลังช็อตที่ 2 ถึง 7 ณ จุดวัดหลังลูกหยุด หลัง Reset เหลือ 61 meshes, 57 textures, decal 0 และ particle 0 การวัดครอบคลุมทดสอบต่อเนื่องระยะสั้น [Performance JSON](verification.json) · [Soak ก่อน](soak-before.json) · [Soak หลัง](soak-after.json)

## Git และ Checkpoint

- Branch `codex/pr11-4-power-spin` จาก `eb7f5c0` · Commit โค้ด `726e9c4` · Checkpoint `codex/checkpoint-before-pr11-4`
- ตรวจ stash `c4612de` แบบอ่านอย่างเดียว ผลรวม tracked และ untracked ใน scope เกมตรงกับ PR 11.1 ทุกไฟล์ สถานะ working tree ของ main และ hash ของ stash ตรงกับก่อนเริ่มงาน
- พอร์ต 3000 เสิร์ฟ Production Build จาก worktree PR 11.4 สาขา main ยังอยู่ที่ `eb7f5c0` [รายการไฟล์โค้ดและเทสต์](source-files.txt) · [Server log](server.log)
