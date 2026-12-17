'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import GameClient from '@/components/game/GameClient';
import { MIN_PLAYERS, ROOM_CAPACITY, ROOM_HOLES } from '@/game/online/catalog';
import OnlineShell from './OnlineShell';
import { onlineRequest, useRoomData } from './onlineClient';

function Players({ room, guest, scores }) {
  const rows = scores
    ? [...room.players].sort((a, b) => (a.strokes ?? Infinity) - (b.strokes ?? Infinity))
    : room.players;
  return (
    <ul className="online-list online-players" aria-label={scores ? 'ตารางคะแนน' : 'รายชื่อผู้เล่น'}>
      {rows.map(player => (
        <li key={player.id}>
          <span>
            <strong>{player.name}{player.id === guest.id && ' (คุณ)'}</strong>
            {player.id === room.host && <small>เจ้าของห้อง</small>}
          </span>
          {scores && <b>{player.strokes !== null ? player.strokes + ' สโตรก' : player.departed ? 'ออกจากรอบ' : 'กำลังเล่น'}</b>}
        </li>
      ))}
    </ul>
  );
}

export default function Room({ code }) {
  const router = useRouter();
  const { data, error: connectionError, status, refresh } = useRoomData(code);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [scoreError, setScoreError] = useState('');
  const [copied, setCopied] = useState(false);
  const strokesRef = useRef(null);
  const sendingScore = useRef(false);

  const sendScore = useCallback(async strokes => {
    if (sendingScore.current) return;
    sendingScore.current = true;
    strokesRef.current = strokes;
    setScoreError('');
    try {
      await onlineRequest('rooms', { body: { action: 'finish', code, strokes } });
      refresh();
    } catch (error) {
      setScoreError(error.status ? error.message : 'ส่งคะแนนไม่ได้ กรุณาลองอีกครั้ง');
    } finally {
      sendingScore.current = false;
    }
  }, [code, refresh]);

  async function act(action) {
    setPending(action);
    setError('');
    try {
      await onlineRequest('rooms', { body: { action, code } });
      if (action === 'leave') router.replace('/lobby');
      else refresh();
    } catch (error) {
      if (error.status === 401) router.replace('/login?room=' + encodeURIComponent(code));
      setError(error.status ? error.message : 'เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง');
    } finally {
      setPending('');
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setError('คัดลอกลิงก์ไม่ได้ ส่งรหัสห้อง ' + code + ' ให้เพื่อนได้');
    }
  }

  if (!data) return (
    <OnlineShell>
      <section className="online-panel">
        <h1>ห้อง {code}</h1>
        {status === 403 ? (
          <button className="online-button" disabled={Boolean(pending)} onClick={() => act('join')}>เข้าห้อง</button>
        ) : <p role="status">{connectionError || 'กำลังโหลดห้อง…'}</p>}
        {error && <p className="online-error" role="alert">{error}</p>}
        <Link className="online-back" href="/lobby">กลับล็อบบี้</Link>
      </section>
    </OnlineShell>
  );

  const { room, guest } = data;
  const hole = ROOM_HOLES.find(entry => entry.number === room.hole);
  const finished = room.status === 'finished';
  const myScore = room.players.find(player => player.id === guest.id).strokes;

  if (room.status === 'playing' && myScore === null) return (
    <>
      <GameClient matchHole={room.hole} roomCode={code} onMatchFinish={sendScore}
        roomPanel={(
          <div className="online-matchScores" lang="th">
            <Players room={room} guest={guest} scores />
            {(error || connectionError) && <p role="alert">{error || connectionError}</p>}
            <button className="online-button online-secondary" disabled={Boolean(pending)} onClick={() => act('leave')}>
              ออกจากรอบ
            </button>
          </div>
        )} />
      {scoreError && (
        <section className="online-scoreRetry" aria-label="ส่งคะแนน">
          <p role="alert">{scoreError}</p>
          <button className="online-button" onClick={() => sendScore(strokesRef.current)}>ส่งคะแนนอีกครั้ง</button>
        </section>
      )}
    </>
  );

  const waiting = room.status === 'waiting';
  return (
    <OnlineShell guest={guest}>
      <section className="online-panel">
        <p className="online-code">ห้อง <b>{code}</b></p>
        <h1>{waiting ? hole.name : finished ? 'ผลการแข่งขัน' : 'ส่งคะแนนแล้ว'}</h1>
        <p>{waiting
          ? `หลุม ${hole.number} · Par ${hole.par} · ผู้เล่น ${room.players.length}/${ROOM_CAPACITY}`
          : finished ? `${hole.name} · Par ${hole.par}` : 'รอผู้เล่นคนอื่นจบหลุม…'}</p>
        {waiting && <button className="online-button online-secondary" onClick={copyInvite}>
          {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์ชวนเพื่อน'}
        </button>}
        <Players room={room} guest={guest} scores={!waiting} />
        {(error || connectionError) && <p className="online-error" role="alert">{error || connectionError}</p>}
        {waiting && room.host === guest.id && (
          <button className="online-button" disabled={Boolean(pending) || room.players.length < MIN_PLAYERS}
            onClick={() => act('start')}>เริ่มเกม</button>
        )}
        {waiting && <small className="online-note">
          {room.players.length < MIN_PLAYERS ? 'รอผู้เล่นอย่างน้อย 2 คน' :
            room.host !== guest.id ? 'รอเจ้าของห้องเริ่มเกม' : 'ทุกคนจะเข้าสนามพร้อมกัน'}
        </small>}
        {finished ? <Link className="online-back" href="/lobby">กลับล็อบบี้</Link> :
          <button className="online-back" disabled={Boolean(pending)} onClick={() => act('leave')}>
            {waiting ? 'ออกจากห้อง' : 'กลับล็อบบี้'}
          </button>}
      </section>
    </OnlineShell>
  );
}
