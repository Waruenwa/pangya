# ROI Character Experience

เปิด `ROI_Experience.blend` ด้วย Blender 5.3 และกด Space เพื่อดูตัวอย่าง 556 เฟรมที่ 30 FPS เลือกแถบ **ROI • Review** ใน NLA Editor แล้วกด Tab บน strip ที่ต้องการแก้ไข คีย์หลักเป็น Keyframe ส่วนคีย์ช่วยระหว่างท่าเป็น Breakdown

ไฟล์นี้ใช้สำเนาโครงกระดูก v6 ที่ปิด constraint ของชุดควบคุมเดิมในไฟล์ทำงานเพื่อเล่นคีย์ FK โดยตรง มี 14 Actions สำหรับตัวละคร 6 Actions สำหรับไม้ และ 2 Actions คุมการแสดง mesh ของไม้ ส่วนหัว ตา สีหน้าและผมในเกมยังใช้โค้ดเดิม

| เฟรมรวม | Action | การใช้ในเกม |
|---|---|---|
| 1–13 | ROI_Entrance | ยืนถือไม้และผ่อนเข่า |
| 14–28 | ROI_Intro | ถ่ายน้ำหนักและขยับข้อมือ |
| 29–41 | ROI_TakeClub | ประคองไม้ด้วยมือขวา |
| 42–58 | ROI_Address | เข้าท่าตั้งต้น v6 |
| 59–179 | ROI_Ready | หายใจและถ่ายน้ำหนัก วน 4 วินาที |
| 180–213 | ROI_WatchBall | ต่อจากเฟรม 90 หลังสวิงเต็ม |
| 214–259 | ROI_Par | พอใจ |
| 260–314 | ROI_Birdie | กระโดดฉลอง |
| 315–370 | ROI_Eagle | ชูหมัด ใช้ร่วมกับ Albatross |
| 371–426 | ROI_HoleInOne | กางแขนลอยตัว |
| 427–479 | ROI_Bogey | ผลเกินพาร์ |
| 480–514 | ROI_Miss | ตีพลาด |
| 515–535 | ROI_Water | ตกน้ำ |
| 536–556 | ROI_OB | ออกนอกเขต |

เกมเชื่อมเฟรมรอยต่อของ 4 ท่าแรกที่ใช้ท่าเดียวกัน จึงใช้เวลา 1.8 วินาที หลุมถัดไปเริ่มที่ TakeClub ผู้เล่นเริ่มเกจได้ทันทีทุกช่วง

Timeline ใช้ดูท่าแยกกัน มีการตัดจาก Ready ไป WatchBall และระหว่างผลลัพธ์ ในเกมระบบเดิมเล่น Full Swing v6 คั่นกลางและเลือกฉลองทีละผล การพัตต์ใช้ rig เดิมแล้วสลับไป ROI สำหรับฉากผลคะแนน วิดีโอจาก Blender เป็นภาพท่าร่างกาย ไม่มีเสียงหรือเอฟเฟกต์ HUD

## ส่งออกหลังแก้ไข Action

รันจากรากโปรเจกต์ เก็บชื่อและช่วงเวลาใน NLA ให้ตรงกับตัวควบคุมเกม

```sh
DIR=tools/blender/characters/roi/experience
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
"$BLENDER" -b --factory-startup --disable-autoexec "$DIR/ROI_Experience.blend" --python-exit-code 1 --python "$DIR/export.py"
"$BLENDER" -b --factory-startup --disable-autoexec "$DIR/ROI_Experience.blend" --python-exit-code 1 --python "$DIR/preview.py"
node --test game/tests/roiPresentation.test.js
```

ไฟล์ `public/assets/characters/roi_experience.glb` มีเฉพาะข้อมูลเคลื่อนไหว ต้องใช้คู่กับโมเดล v6 ในเกม ตัวส่งออกอ่าน NLA ที่ประเมินผลแล้วทุกเฟรม ส่งออก rotation ของลำตัวและแขนขา พร้อม translation ของสะโพกและไม้

## สร้างต้นแบบซ้ำ

ใช้เฉพาะตอนตั้งใจสร้างไฟล์ใหม่จากสคริปต์ เพราะ build.py เขียนทับ ROI_Experience.blend รวมถึงงานแก้ด้วยมือในไฟล์นั้น ส่วน Master เปิดอ่านอย่างเดียว

```sh
node "$DIR/reference.mjs"
"$BLENDER" -b --factory-startup --disable-autoexec ../pangya_golf_rig/pangya_golf_rig.blend --python-exit-code 1 --python "$DIR/build.py"
```
