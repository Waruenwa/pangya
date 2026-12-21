'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TRAINING_CHAPTERS, TUTORIAL_STEPS } from '@fairway/multiplayer-contracts';
import { completeLesson } from '@/lib/multiplayer/auth';
import { GOLFERS } from '@/game/config/golferVisual';
import { TEST_ROUND } from '@/game/course/testRound';
import { newSave } from '@/game/rewards/localRound';
import { HoleCanvas } from './GameCanvas';
import './Tutorial.css';

const course = TEST_ROUND[0];
const noRewards = () => {};
const label = name => `[aria-label="${name}"]`;
const chapters = ['เล็งและอ่านสนาม', 'กล้องและมุมบน', 'ไม้และแรงตี', 'สปินและ Tomahawk', 'พัตต์บนกรีน', 'เมนูและคะแนน'];
const specialShots = TRAINING_CHAPTERS[3];
const modules = [
  ['ฝึกครบทุกเมนู', TUTORIAL_STEPS],
  ...chapters.map((name, i) => [name, TRAINING_CHAPTERS[i]]),
  ['Tomahawk ทั้ง 3 แบบ', specialShots.filter(id => id.startsWith('tomahawk'))],
  ['จับจังหวะ PERFECT', ['perfect']],
];
const lessons = {
  aim: ['ปรับแนวตี', 'กดลูกศรซ้ายหรือขวาในกรอบเหลือง กดค้างเพื่อเล็งต่อเนื่อง', '.fgHud-aimCluster'],
  club: ['เลือกไม้', 'กดลูกศรซ้ายข้างชื่อไม้เพื่อเลือกระยะสั้นลง ลูกศรขวาใช้เพิ่มระยะ', label('Shorter club')],
  auto: ['ให้เกมเลือกไม้', 'กด AUTO เพื่อเลือกไม้ตามระยะถึงธง', label('Recommend club')],
  chip: ['ชิประยะสั้นด้วย SW', 'กด 10m เพื่อให้ตีเต็มเกจได้ระยะสั้น คุมลูกใกล้กรีนง่ายขึ้น', label('SW chip distance scale') + ' button:first-child'],
  range: ['เลือกระยะพัตต์', 'ลองกด 20m เพื่อขยายระยะเต็มเกจ จากนั้นเราจะใช้ 10m สำหรับพัตต์สั้น', label('Putter distance scale') + ' button:nth-child(2)'],
  pan: ['เลื่อนดูแนวตี', 'กดลูกศรขึ้นเพื่อดูทางไปธง ลูกศรลงใช้เลื่อนกลับ', label('Pan forward toward pin')],
  backspin: ['สปินลง', 'เปิด “ท่าตี” เลือก ธรรมดา → สปินลง ให้ลูกถอยหลัง'],
  topspin: ['สปินขึ้น', 'เปิด “ท่าตี” เลือก ธรรมดา → สปินขึ้น ให้ลูกกลิ้งต่อ'],
  tomahawk: ['Tomahawk', 'เปิด “ท่าตี” เลือก พลังพิเศษ → โทมาฮอว์ก ให้ลูกตกแล้วหยุด'],
  tomahawk_backspin: ['Tomahawk สปินลง', 'เปิด “ท่าตี” เลือก พลังพิเศษ → สปินลง ให้ลูกปักแล้วถอย'],
  tomahawk_topspin: ['Tomahawk สปินขึ้น', 'เปิด “ท่าตี” เลือก พลังพิเศษ → สปินขึ้น ให้ลูกปักแล้วกลิ้งต่อ'],
  drive: ['ตีลูกแรก', 'ลากเกจเพื่อเลือกแรงก่อนตี'],
  putt: ['พัตต์จาก 4 เมตร', 'ล็อกแรงที่ขีดแนะนำ แล้วกดตีตอนเข็มกลับถึงแถบขาว เกจไม่หยุดรอ'],
  perfect: ['จับจังหวะ PERFECT', 'รอบนี้เกจไม่หยุดรอ กดตี ล็อกแรง แล้วตีอีกครั้งตรงแถบขาว'],
  score: ['พร้อมเล่นกับเพื่อนแล้ว', 'ในห้องจริงเกจจะไม่หยุดรอ ต้องกดตีให้ตรงแถบขาวเพื่อให้ท่าพิเศษทำงาน', null, 'เข้า Lobby'],
  course: ['อ่านข้อมูลสนาม', 'HOLE คือหลุมที่เล่น PAR คือจำนวนครั้งมาตรฐาน SHOT นับครั้งที่ตี ตัวเลขกลางจอคือระยะถึงธง พื้นหญ้าหรือทรายมีผลต่อแรงตี', '.fgHud-topLeft', 'เข้าใจแล้ว'],
  orbit: ['สำรวจรอบตัว', 'ลากบนสนามเพื่อหมุนกล้อง ดูต้นไม้และแนวน้ำก่อนเลือกทางตี'],
  wind: ['อ่านลมก่อนตี', 'ลูกศรบอกทิศที่ลมพัด ตัวเลขบอกความเร็ว ลมข้างให้เล็งสวนเล็กน้อย หลังจากนี้จะปิดลมให้ฝึกง่ายขึ้น', label('Wind indicator'), 'เข้าใจแล้ว'],
  map: ['ดูจุดที่ลูกจะตก', 'เปิดมุมบนเพื่อดูจุดตกโดยประมาณ ลากซ้ายขวาเพื่อเล็ง ลากขึ้นลงเพื่อเลื่อนตามแนวตี', label('Top-down zoom view')],
  zoom: ['ซูมดูพื้นที่ลงลูก', 'ลองกด + เพื่อดูใกล้ขึ้น หรือ − เพื่อถอยออก', '.shotZoom'],
  green: ['หาตำแหน่งธง', 'กด “กรีน” เพื่อเลื่อนกล้องไปยังหลุม ดูแนวทรายและน้ำที่ควรหลบ', label('Focus green and pin')],
  return: ['กลับไปหานักกอล์ฟ', 'กดลูกศร “กลับมุมตี” เพื่อกลับมาเตรียมตี', label('Exit top-down view')],
  preview: ['ทดลองแรงก่อนตี', 'ลากขีดบนเกจเพื่อดูระยะ ปรับกี่ครั้งก็ได้ แล้วกดถัดไปเมื่อพร้อม', '.fgHud-previewSlider', 'ถัดไป'],
  menu: ['ตั้งค่าเกม', 'กดเฟืองเพื่อปรับเสียง ดูวิธีวางลูกใหม่ หรือเปิด Dev Tools แล้วกด × เพื่อฝึกต่อ', label('Game menu')],
};

const tips = {
  aim: 'บนคอม กด Aim at hole เพื่อเล็งตรงธงอีกครั้ง ลองได้ในขั้นอ่านข้อมูลสนาม',
  course: '▲ คือหลุมอยู่สูงกว่า ▼ คือหลุมอยู่ต่ำกว่า ค่า % ใต้รูปผู้เล่นบอกแรงที่เหลือจากสภาพพื้น บนคอม ลองสลับ 3D / 2D เพื่อเปลี่ยนภาพตัวละคร หรือกด Aim at hole เพื่อเล็งตรงธง',
  map: 'เวลาเล่นจริง ลูกศรขึ้นเลื่อนดูทางข้างหน้า ลูกศรลงเลื่อนกลับมาทางลูก จุดตกอาจต่างจากจุดหยุดเพราะลูกยังกระดอนและกลิ้งต่อ',
  menu: 'ในสนามซ้อม เมนู Dev Tools มี Wind สำหรับสลับลม แผ่นลูกกอล์ฟให้ลากขึ้นลงเพื่อปรับสปินและซ้ายขวาเพื่อปรับการโค้ง FPS แสดงประสิทธิภาพ ส่วน Colliders แสดงขอบเขตการชน',
};
const keys = {
  aim: ['KeyA', 'KeyD'], club: ['ArrowDown'], map: ['KeyV'], return: ['KeyV'], preview: ['KeyZ', 'KeyX'],
  drive: ['Space'], perfect: ['Space'],
};
const shots = ['drive', 'perfect', 'putt', ...specialShots];
function prepare(engine, id, powerKey) {
  const { game, camera } = engine;
  engine.lessonKeys = specialShots.includes(id) || id === 'putt' ? null : keys[id] ?? [];
  engine.lessonBlocksShot = !shots.includes(id) || specialShots.includes(id);
  engine.lessonPower = null;
  engine.lessonPaused = false;
  if (['pan', 'zoom', 'green', 'return'].includes(id)) {
    engine.setWindEnabled(false);
    if (camera.mode !== 'landing') engine.previewLanding();
    return;
  }
  if (camera.mode !== 'behind') engine.previewLanding();
  if (['aim', 'range', 'putt', 'perfect', 'map', 'menu', ...specialShots].includes(id)) engine.reset();
  // Simulate a completed stroke so the real relief dialog can be tried.
  if (id === 'menu') game.shot.strokes = 1;
  if (id === 'auto') game.setClub('2W');
  if (id === 'chip') {
    game.setClub('SW');
    game.setChipRange(35);
  }
  if (['preview', 'drive'].includes(id)) {
    game.setClub('2W');
    engine.caliperPower = null;
    if (id === 'drive') {
      const power = Number(sessionStorage.getItem(powerKey));
      if (power >= .05 && power <= 1) engine.previewPower(power);
    }
    engine.refreshPrediction(true);
  }
  engine.setWindEnabled(id === 'wind');
  if (id === 'perfect') engine.setShotType('topspin');
  if (id === 'putt' || id === 'range') {
    // Same four-metre approach used in the course's physics regression.
    const { hole, ballRadius } = game.config;
    const x = hole.x + 4 * .26, z = hole.z - 4 * Math.sqrt(1 - .26 ** 2);
    Object.assign(game.ball.position, { x, z, y: game.terrain.heightAt(x, z) + ballRadius + .001 });
    game.resetAim();
    game.setClub('PT');
    game.setPuttRange(10);
    engine.presentation.reset(game.ball);
    camera.recover(game.ball);
    engine.refreshPrediction(true);
  }
  engine.focusCourse();
  engine.publish();
}

function useSpotlight(selector) {
  const ring = useRef(null);
  useLayoutEffect(() => {
    if (!selector) {
      ring.current.hidden = true;
      return;
    }
    function place() {
      const target = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      const node = ring.current;
      node.hidden = !target;
      if (!target) return;
      const { x, y, width, height } = target.getBoundingClientRect();
      Object.assign(node.style, { left: x - 5 + 'px', top: y - 5 + 'px', width: width + 10 + 'px', height: height + 10 + 'px' });
      node.dataset.above = y > innerHeight / 2;
    }
    place();
    const timer = setInterval(place, 200);
    return () => clearInterval(timer);
  }, [selector]);
  return ring;
}

function Coach({ engineRef, snapshot: s, id, powerKey, advance, retry, exit, saving, failed }) {
  const [title, description, target, button] = lessons[id];
  const [result, setResult] = useState('');
  const [miss, setMiss] = useState('');
  const [touch, setTouch] = useState(false);
  const shooting = shots.includes(id);
  const timing = ['POWER', 'ACCURACY'].includes(s.status);
  const moving = s.status === 'BALL_MOVING';
  const chapter = TRAINING_CHAPTERS.findIndex(steps => steps.includes(id));
  const section = TRAINING_CHAPTERS[chapter];
  const special = specialShots.includes(id);
  const picking = special && s.shotType !== id && !moving && !result;
  const guided = id === 'drive';
  const waiting = guided && timing && !s.lessonPaused;
  const selectingPower = guided && s.caliperPower == null;
  const free = special || id === 'putt';
  const focus = selectingPower ? '.fgHud-previewSlider' : s.cameraMode === 'landing' && free ? label('Exit top-down view') : picking ? label('Shot mode and spin selector') : shooting ? label('Shoot ball') : target;
  const ring = useSpotlight(result || miss || moving || (timing && !guided) ? null : waiting ? '.fgHud-gauge' : focus);

  // Keep the match HUD in place while protecting the current exercise.
  useLayoutEffect(() => {
    const root = engineRef.current.inputRoot;
    const allowed = id === 'menu' ? '.fgHud-utilities,.fgHud-sheetBackdrop,.fgHud-relief'
      : id === 'course' ? '.fgHud-characterModes,[title="Align aim with pin"]'
      : free ? '.fgHud-club,.fgHud-gauge,.fgHud-controls,.fgHud-touchShot,.shotRail,.shotDialog'
      : guided || id === 'preview' ? '.fgHud-gauge,' + focus : focus;
    function guard(event) {
      if (!event.target.closest('.fgHud-hud')) return;
      if (allowed && event.target.closest(allowed) && !result && !miss) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type === 'pointerdown') ring.current?.animate([{scale: '1.12'}, {scale: '1'}], 350);
    }
    root.addEventListener('pointerdown', guard, true);
    root.addEventListener('click', guard, true);
    return () => {
      root.removeEventListener('pointerdown', guard, true);
      root.removeEventListener('click', guard, true);
    };
  }, [engineRef, id, focus, free, guided, result, miss, ring]);

  useEffect(() => {
    const media = matchMedia('(max-width: 700px), (any-pointer: coarse)');
    const update = () => setTouch(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    const engine = engineRef.current;
    prepare(engine, id, powerKey);
    const { game, camera, canvas } = engine;
    const initial = { aim: game.shot.aim, club: game.shot.resolveClub(game.ball), zoom: camera.zoomRadius };
    let dragging = false, angle, opened = false, done = false, transition;
    function start() {
      dragging = true;
      angle = [camera.camera.alpha, camera.camera.beta];
    }
    function stop() { check(); dragging = false; }
    if (id === 'orbit') {
      canvas.addEventListener('pointerdown', start);
      canvas.addEventListener('pointerup', stop);
      canvas.addEventListener('pointercancel', stop);
    }
    function check() {
      if (done || engine.disposed) return;
      const { shot, ball } = game;
      const onMap = camera.mode === 'landing';
      if (!onMap && (id === 'zoom' || id === 'green')) engine.previewLanding();
      const settings = id === 'menu' && engine.inputRoot.querySelector('#shot-settings, .fgHud-relief');
      if (settings) opened = true;

      const passed = special ? ball.shotType === id && shot.feedback === 'PERFECT' : {
        auto: shot.clubId === 'auto',
        chip: shot.chipRange === 10,
        range: shot.puttRange === 20,
        pan: camera.zoomFocus === 'along',
        orbit: dragging && Math.hypot(camera.camera.alpha - angle[0], camera.camera.beta - angle[1]) > .025,
        aim: Math.abs(shot.aim - initial.aim) > .0001,
        club: shot.resolveClub(ball) !== initial.club,
        map: onMap,
        zoom: camera.zoomFocus !== 'green' && camera.zoomRadius !== initial.zoom,
        green: camera.zoomFocus === 'green',
        return: !onMap,
        menu: opened && !settings,
        drive: shot.strokes > 0,
        perfect: shot.strokes > 0 && shot.feedback === 'PERFECT',
        putt: ball.holed,
      }[id];
      if (passed) {
        done = true;
        engine.lessonBlocksShot = true;
        if (id === 'aim') engine.stopAim();
        engine.lessonKeys = [];
        const praise = {
          aim: 'เล็งได้แล้ว!', club: 'เปลี่ยนไม้สำเร็จ!', drive: 'ตีได้แล้ว! ต่อไปลองสปิน',
          putt: 'ลงหลุมแล้ว!', perfect: 'PERFECT! จังหวะยอดเยี่ยม',
        };
        setResult(special ? 'PERFECT! ดูผลตอนลูกตก แล้วกดไปต่อ' : praise[id] ?? 'ทำได้แล้ว!');
        if (special) return;
        transition = setTimeout(advance, shooting ? 1550 : 600);
      } else if (shooting && shot.strokes > 0 && (!ball.moving || special || id === 'perfect')) {
        done = true;
        engine.lessonBlocksShot = true;
        const command = shot.lastCommand;
        setMiss(id === 'putt'
          ? 'ยังไม่ลงหลุม ลองเล็งใหม่แล้วล็อกแรงใกล้ขีดแนะนำ'
          : command.accuracy < 0 ? 'เร็วไปนิด ลองรอให้เข็มกลับมาถึงขีดขาว' : 'ช้าไปนิด ลองกดก่อนหน้านี้อีกนิด');
      }
    }
    // A quick open and close can fall between two simulation samples.
    const menuWatcher = id === 'menu' ? new MutationObserver(check) : null;
    menuWatcher?.observe(engine.inputRoot.querySelector('.fgHud-hud'), {
      attributes: true, attributeFilter: ['data-shot-settings-open'], childList: true,
    });
    const timer = button || menuWatcher ? null : setInterval(check, 80);
    return () => {
      menuWatcher?.disconnect();
      clearTimeout(transition);
      clearInterval(timer);
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointerup', stop);
      canvas.removeEventListener('pointercancel', stop);
      engine.lessonBlocksShot = true;
      engine.lessonPower = null;
      engine.lessonKeys = [];
    };
  }, [advance, button, engineRef, id, shooting, special, powerKey]);

  useLayoutEffect(() => {
    const engine = engineRef.current;
    if (guided || special) engine.lessonBlocksShot = selectingPower || picking || Boolean(result || miss);
    if (guided) engine.lessonPower = s.caliperPower;
  }, [engineRef, guided, special, selectingPower, picking, s.caliperPower, result, miss]);

  const locking = s.status === 'POWER';
  const hints = touch ? { zoom: 'บีบหรือกางสองนิ้วได้ด้วย' } : {
    aim: 'หรือใช้ A / D', club: 'หรือกด ↓', map: 'หรือกด V', zoom: 'ใช้ล้อเมาส์ได้ด้วย',
  };
  let text = description + (hints[id] ? ' ' + hints[id] : '');
  if (special && !picking) text = 'เลือกไม้และเล็งได้อิสระ กดตี → ล็อกแรงเอง → ตีตรงแถบขาว เกจไม่หยุดรอ';
  if (s.cameraMode === 'landing' && free) text = 'กดกลับมุมตีเมื่อเล็งเสร็จ';
  if (guided && !selectingPower) text = 'กด “ตี” เกจจะหยุดรอที่แรงที่เลือกและแถบขาวเฉพาะครั้งนี้';
  if ((guided || special || id === 'preview') && s.caliperPower != null && !timing && !picking) {
    const distance = s.prediction?.distance;
    text = 'แรง ' + Math.round(s.caliperPower * 1000) / 10 + '%' +
      (Number.isFinite(distance) ? ' · จุดตกประมาณ ' + distance.toFixed(1) + ' ม.' : '') +
      ' — ' + (id === 'preview' ? 'ลากปรับต่อได้ หรือกดถัดไป' : text);
  }
  if (timing) {
    if (waiting) text = locking ? 'รอให้เข็มถึงขีดแนะนำ' : 'รอเข็มย้อนกลับไปที่แถบขาว';
    else if (locking) text = guided ? 'ถึงเป้าแล้ว กด “ล็อกแรง”' : 'กด “ล็อกแรง” เมื่อได้แรงที่ต้องการ';
    else text = guided ? 'ตรงแถบขาวแล้ว กด “ตี” อีกครั้ง' : 'กด “ตี” เมื่อเข็มย้อนถึงแถบขาว';
  }
  if (!timing && s.feedback?.includes('CANCELED')) text = 'เลยจังหวะแล้ว กด “ตี” เพื่อเริ่มใหม่';
  if (moving) text = 'รอให้ลูกหยุดแล้วดูผล';
  text = failed ? 'บันทึกไม่สำเร็จ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง' : result || miss || text;
  const showMeter = shooting && !picking && !result && !moving && !miss;
  const phase = timing ? (locking ? 2 : 3) : 1;
  return <>
    <div ref={ring} hidden className="lesson-ring" aria-hidden="true" />
    <section className="lesson" data-lesson={id} data-paused={Boolean(s.lessonPaused)} data-phase={s.status}
      data-success={Boolean(result && !failed)} data-center={id === 'score'} aria-label="สนามฝึกสอน">
      <header>
        <span>{section ? (exit ? '' : 'บท ' + (chapter + 1) + '/' + chapters.length + ' · ') + chapters[chapter] + ' · ' + (section.indexOf(id) + 1) + '/' + section.length : 'ฝึกอิสระ'}</span>
        {exit && <button className="lesson-exit" onClick={exit}>กลับเมนู</button>}
      </header>
      <h2>{result && !failed ? '✓ ' : ''}{title}{showMeter && <small>จังหวะ {phase}/3</small>}</h2>
      <p aria-live="polite">{text}</p>
      {id === 'score' && <>
        <div className="lesson-score">
          <strong>ตัวอย่างหลุม PAR 4 · ตีน้อยกว่าดีกว่า</strong>
          <div><span>3 ครั้ง<br/>Birdie −1</span><span>4 ครั้ง<br/>Par 0</span><span>5 ครั้ง<br/>Bogey +1</span></div>
        </div>
        <p>กด Create Room เพื่อสร้างห้อง หรือ Join เพื่อเข้าห้องเพื่อน แล้วกด Ready</p>
      </>}
      {tips[id] && !result && !failed && <details><summary>คำแนะนำเพิ่มเติม</summary>{tips[id]}</details>}
      {(saving || failed || button || miss || (special && result)) && <footer>
        {saving ? 'กำลังบันทึก…' : <button className="lesson-next" disabled={id === 'preview' && s.caliperPower == null}
          onClick={() => {
            if (id === 'preview') sessionStorage.setItem(powerKey, String(s.caliperPower));
            if (miss && !failed) retry();
            else advance();
          }}>
          {failed ? 'บันทึกอีกครั้ง' : miss ? id === 'putt' ? 'ลองใหม่จาก 4 ม.' : 'ลองใหม่' : exit && id === 'score' ? 'กลับเมนู' : button ?? 'ไปต่อ'} →
        </button>}
      </footer>}
    </section>
  </>;
}

export default function Tutorial({ inventory, replay, onExit }) {
  const { player, equipped } = inventory;
  const [round] = useState(newSave);
  const [group, setGroup] = useState(replay ? null : 0);
  const [step, setStep] = useState(replay ? 0 : player.tutorialStep);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('');
  const busy = useRef(false);
  const courseSteps = modules[group]?.[1];
  const advance = useCallback(async () => {
    if (busy.current) return;
    if (replay) {
      if (step + 1 >= courseSteps.length) setGroup(null);
      else setStep(step + 1);
      return;
    }
    busy.current = true;
    setStatus('saving');
    try {
      const profile = await completeLesson(player.id, step);
      if (profile.tutorialStep >= TUTORIAL_STEPS.length) onExit(profile);
      else setStep(profile.tutorialStep);
      setStatus('');
    } catch (error) {
      if (error.status === 401) onExit(null);
      else setStatus('failed');
    } finally {
      busy.current = false;
    }
  }, [step, replay, courseSteps, player.id, onExit]);
  if (group === null) return <main className="training-menu">
    <section>
      <small>FAIRWAY CLUB</small>
      <h1>เลือกบทฝึก</h1>
      <p>ฝึกได้ไม่จำกัด ไม่มีผลต่อคะแนน</p>
      {modules.map(([name, steps], i) => <button key={name} onClick={() => { setStep(0); setGroup(i); }}>
        <b>{name}</b><span>{steps.length} ขั้น　›</span>
      </button>)}
      <button onClick={() => onExit(player)}>← กลับ Lobby</button>
    </section>
  </main>;
  const id = courseSteps[step];
  const golfer = GOLFERS.find(item => item.id === equipped.characterKey);
  if (!golfer || course.clubSet.id !== equipped.clubSetId) return <p>ไม่พบอุปกรณ์ฝึก กรุณาโหลดหน้าใหม่</p>;
  return <HoleCanvas golfer={{ ...golfer, playerName: player.nickname }} round={round} config={course}
    practice holeCount={1} dispatch={noRewards} tutorial={{ Coach, step, id, advance, attempt,
      powerKey: 'fairway.training.power.' + player.id, shot: specialShots.includes(id) ? id : undefined,
      retry: () => setAttempt(n => n + 1), exit: replay ? () => setGroup(null) : null,
      saving: status === 'saving', failed: status === 'failed' }} />;
}
