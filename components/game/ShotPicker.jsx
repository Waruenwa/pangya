import { useEffect, useRef, useState } from 'react';
import './ShotPicker.css';

const shots = [
  { id: 'normal', label: 'ปกติ', detail: 'ตีตรง' },
  { id: 'backspin', label: 'สปินลง', detail: 'ถอยหลัง' },
  { id: 'topspin', label: 'สปินขึ้น', detail: 'กลิ้งไกล' },
  { id: 'tomahawk', label: 'โทมาฮอว์ก', detail: 'ตกแล้วหยุด' },
  { id: 'tomahawk_backspin', label: 'สปินลง', detail: 'ปักแล้วถอย' },
  { id: 'tomahawk_topspin', label: 'สปินขึ้น', detail: 'ปักแล้วกลิ้ง' },
];

function BallArt({ type }) {
  const curve = type.endsWith('spin');
  return (
    <span className="shotArt" data-curve={curve} data-special={type.startsWith('tomahawk')} aria-hidden="true">
      <span className="shotPearl" />
      {curve && <svg viewBox="0 0 120 96" className={type.endsWith('topspin') ? 'shotRise' : ''}>
        <path d="M42 14Q89 3 103 52L116 46 106 84 76 59 90 56Q82 16 42 14Z" fill="currentColor" stroke="white" strokeWidth="1.3"/>
        <path d="M42 14Q90 3 98 55L106 84 76 59 90 56Q82 16 42 14Z" fill="#007be8" opacity=".5"/>
      </svg>}
    </span>
  );
}

function Crest() {
  return <div className="shotCrest" aria-hidden="true">
    <svg viewBox="0 0 200 60">
      <defs>
        <linearGradient id="shotFeather" x2="0" y2="1">
          <stop stopColor="#fff"/><stop offset=".45" stopColor="#f6fdff"/><stop offset="1" stopColor="#8094bb"/>
        </linearGradient>
        <linearGradient id="shotGold" x2="0" y2="1">
          <stop stopColor="#fff8be"/><stop offset=".45" stopColor="#ffbf36"/><stop offset="1" stopColor="#9c5412"/>
        </linearGradient>
        <g id="shotWing" fill="url(#shotFeather)" stroke="#99652c">
          <path d="M89 28Q62 19 21 36Q44 56 89 41Z"/>
          <path d="M90 20Q48 35 11 29Q24 49 85 37Z"/>
          <path d="M89 14C62 8 32 32 2 18Q17 44 79 30Z"/>
          <path d="M88 18 57 16 70 28 58 33 82 42Z" fill="url(#shotGold)"/>
        </g>
      </defs>
      <use href="#shotWing"/><use href="#shotWing" transform="translate(200 0) scale(-1 1)"/>
      <circle cx="100" cy="30" r="27" fill="#143970" stroke="url(#shotGold)" strokeWidth="6"/>
    </svg>
    <span className="shotPearl"/>
  </div>;
}

function Picker({ training, snapshot: s, ready, onSelect, onClose }) {
  const dialog = useRef(null);
  const active = s.shotType ?? 'normal';
  const goal = shots.find(item => item.id === training);
  const goalTab = training?.startsWith('tomahawk') ? 1 : 0;
  const [tab, setTab] = useState(active.startsWith('tomahawk') ? 1 : 0);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  function close() {
    dialog.current.close();
    onClose();
  }
  return (
    <dialog ref={dialog} className="shotDialog" aria-labelledby="shotTitle"
      onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="shotPanel">
        <Crest/>
        <button className="shotClose" aria-label="Close shot modes" onClick={close}>×</button>
        <h2 id="shotTitle">เลือกท่าตี</h2>
        <p role="status">{goal ? tab !== goalTab ? `กดแท็บ “${goalTab ? 'พลังพิเศษ' : 'ธรรมดา'}”` : `เลือก “${goal.label}” · ${goal.detail}` : tab === 0 ? 'ตีติด PangYa! เพื่อใช้สปิน' : 'ตีติด PangYa! เพื่อใช้ Tomahawk ได้ทุกระดับแรง'}</p>
        <div className="shotTabs" role="group" aria-label="ประเภทท่าตี">
          {['ธรรมดา', 'พลังพิเศษ'].map((name, i) =>
            <button key={name} data-coach={goal && tab !== goalTab && i === goalTab} aria-pressed={tab === i} onClick={() => setTab(i)}>{name}</button>)}
        </div>
        <div className="shotCards">
          {shots.slice(tab * 3, tab * 3 + 3).map(item =>
            <button type="button" key={item.id} data-shot-type={item.id} className="fgHud-shotModeOption"
              data-coach={goal?.id === item.id} disabled={!ready || s.controlsLocked || Boolean(goal && item.id !== goal.id)} aria-pressed={active === item.id}
              onClick={() => { close(); onSelect(item.id); }}>
              <BallArt type={item.id}/>
              <strong>{item.label}</strong>
              <small>{item.detail}</small>
            </button>)}
        </div>
      </div>
    </dialog>
  );
}

export default function ShotRail({ training, snapshot: s, ready, inspecting, onPreview, onFocusGreen, holdZoomPan,
  onZoomCamera, open, onOpen, onClose, onSelect }) {
  const type = s.shotType ?? 'normal';
  const disabled = !ready || s.controlsLocked;
  return <>
    <nav className="shotRail" onKeyDown={e => { if (e.code === "Space") e.stopPropagation(); }} aria-label="Camera and zoom controls" data-map={inspecting}>
      <button className="shotOrb" disabled={disabled} onClick={onPreview} data-return={inspecting}
        aria-label={inspecting ? 'Exit top-down view' : 'Top-down zoom view'} title="สลับมุมกล้อง (V)">
        <svg viewBox="0 0 40 30" aria-hidden="true" fill="currentColor">
          {inspecting ? <path d="M18 2 2 15l16 13v-8q12-1 19 8Q37 9 18 10Z"/> :
            <path fillRule="evenodd" d="M4 3h9l2-3h10l2 3h9v17H4ZM20 5a6 6 0 1 0 .01 12A6 6 0 0 0 20 5M18 21h4v3h5l-7 6-7-6h5ZM4 24h6l4 4H0Zm26 0h6l4 4H26Z"/>}
        </svg>
        <small>{inspecting ? 'กลับมุมตี' : 'มุมบน'}</small>
      </button>
      {inspecting && [1, -1].map(dir =>
        <button key={dir} className="shotOrb shotPan" aria-label={dir === 1 ? 'Pan forward toward pin' : 'Pan backward toward ball'}
          {...holdZoomPan(dir)}><svg viewBox="0 0 30 20" aria-hidden="true"><path d={dir === 1 ? 'M15 2 28 18H2Z' : 'M15 18 28 2H2Z'} fill="currentColor"/></svg></button>)}
      {inspecting && <button className="shotOrb shotGreen" aria-label="Focus green and pin" disabled={disabled}
        onClick={onFocusGreen}>
        <svg viewBox="0 0 40 30" aria-hidden="true">
          <ellipse cx="20" cy="24" rx="19" ry="5" fill="#a9fc2d"/><ellipse cx="19" cy="24" rx="6" ry="2" fill="#174223"/>
          <path d="M19 25V1" stroke="white" strokeWidth="2"/><path d="M20 1Q26 6 34 3L31 8 34 12Q28 15 20 11Z" fill="#ffcd28"/>
        </svg>
        <small>กรีน</small>
      </button>}
      {!s.putting && <button className="shotOrb shotChoose" disabled={disabled} onClick={onOpen}
        aria-expanded={open} aria-label="Shot mode and spin selector" data-shot-type={type} data-chosen={type !== 'normal'}>
        <BallArt type={type}/>
        <small>{type === 'normal' ? 'ท่าตี' : shots.find(item => item.id === type)?.label}</small>
      </button>}
      {inspecting && <div className="shotZoom">
        <button aria-label="Zoom in" onClick={() => onZoomCamera(-5)}>+</button>
        <button aria-label="Zoom out" onClick={() => onZoomCamera(5)}>−</button>
      </div>}
    </nav>
    {open && !s.putting && <Picker training={training} snapshot={s} ready={ready} onSelect={onSelect} onClose={onClose}/>}
  </>;
}
