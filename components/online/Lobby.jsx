'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ROOM_CAPACITY, ROOM_CODE_LENGTH, ROOM_HOLES } from '@/game/online/catalog';
import OnlineShell from './OnlineShell';
import { onlineRequest, useRoomData } from './onlineClient';

export default function Lobby() {
  const router = useRouter();
  const { data, error: connectionError } = useRoomData();
  const [hole, setHole] = useState(ROOM_HOLES[0].number);
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function enter(body) {
    setPending(true);
    setError('');
    try {
      const { code } = await onlineRequest('rooms', { body });
      router.push('/room/' + code);
    } catch (error) {
      if (error.status === 401) router.replace('/login');
      setError(error.status ? error.message : 'เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง');
      setPending(false);
    }
  }

  return (
    <OnlineShell guest={data?.guest} wide>
      <div className="online-intro">
        <h1>ล็อบบี้</h1>
        <p>สร้างห้องหรือจอยเพื่อนเพื่อแข่งกอล์ฟหนึ่งหลุม รองรับ 2–{ROOM_CAPACITY} คน</p>
      </div>
      {(error || connectionError) && <p className="online-error" role="alert">{error || connectionError}</p>}
      {!data && !connectionError && <p role="status">กำลังโหลดห้อง…</p>}
      {data?.activeCode && (
        <section className="online-panel">
          <h2>ห้องปัจจุบัน</h2>
          <Link className="online-button" href={'/room/' + data.activeCode}>กลับเข้าห้อง {data.activeCode}</Link>
        </section>
      )}
      {data && !data.activeCode && (
        <>
          <div className="online-grid">
            <form className="online-panel" onSubmit={event => { event.preventDefault(); enter({ action: 'create', hole }); }}>
              <h2>สร้างห้อง</h2>
              <label htmlFor="lobby-hole">เลือกหลุม</label>
              <select id="lobby-hole" value={hole} onChange={event => setHole(Number(event.target.value))}>
                {ROOM_HOLES.map(hole => (
                  <option key={hole.number} value={hole.number}>{hole.number} · {hole.name} · Par {hole.par}</option>
                ))}
              </select>
              <button className="online-button" disabled={pending}>สร้างห้อง</button>
            </form>
            <form className="online-panel" onSubmit={event => { event.preventDefault(); enter({ action: 'join', code }); }}>
              <h2>เข้าห้องของเพื่อน</h2>
              <label htmlFor="lobby-code">รหัสห้อง</label>
              <input id="lobby-code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                minLength={ROOM_CODE_LENGTH} maxLength={ROOM_CODE_LENGTH} required placeholder="รหัส 6 ตัว"
                value={code} onChange={event => setCode(event.target.value.trim().toUpperCase())} />
              <button className="online-button online-secondary" disabled={pending || code.length !== ROOM_CODE_LENGTH}>เข้าห้อง</button>
            </form>
          </div>
          <section className="online-panel online-openRooms">
            <h2>ห้องที่เปิดรับผู้เล่น</h2>
            {data.rooms.length === 0 ? <p>ยังไม่มีห้องที่เปิดรับผู้เล่น</p> :
              <ul className="online-list">
                {data.rooms.map(room => {
                  const selected = ROOM_HOLES.find(hole => hole.number === room.hole);
                  return (
                    <li key={room.code}>
                      <span><strong>{selected.name}</strong><small>{room.hostName} · {room.code}</small></span>
                      <span>{room.playerCount}/{ROOM_CAPACITY}</span>
                      <button className="online-button online-secondary" disabled={pending}
                        onClick={() => enter({ action: 'join', code: room.code })}
                        aria-label={'เข้าห้อง ' + room.code}>จอย</button>
                    </li>
                  );
                })}
              </ul>}
          </section>
        </>
      )}
    </OnlineShell>
  );
}
