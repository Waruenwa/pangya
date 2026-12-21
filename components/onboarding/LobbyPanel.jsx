'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ROOM_CAPACITIES, ROOM_HOLE_COUNTS, SOCKET_EVENTS } from '@fairway/multiplayer-contracts';
import { createRoom, getLobby, joinRoom, leaveRoom, setRoomReady, updateRoomSettings, startRoomMatch } from '@/lib/multiplayer/auth';
import './LobbyPanel.css';

function CreateRoomForm({ courses, onCreate, onCancel, pending, initialRoom = null }) {
  const [name, setName] = useState(initialRoom?.name ?? '');
  const [capacity, setCapacity] = useState(initialRoom?.maxPlayers ?? 10);
  const [holeIds, setHoleIds] = useState(() => initialRoom?.orderedHoles.map(hole => hole.holeId) ?? courses.slice(0, 3).map(hole => hole.holeId));
  const [duration, setDuration] = useState(initialRoom ? initialRoom.durationSeconds / 60 : 30);
  const [visibility, setVisibility] = useState(initialRoom?.visibility ?? 'public');
  const [password, setPassword] = useState('');

  function selectCount(count) {
    setHoleIds(courses.slice(0, count).map(hole => hole.holeId));
  }

  function selectHole(index, id) {
    setHoleIds(previous => {
      const next = [...previous];
      const other = next.indexOf(id);
      if (other !== -1) next[other] = next[index];
      next[index] = id;
      return next;
    });
  }

  function submit(event) {
    event.preventDefault();
    onCreate({ name, mode: 'tournament', maxPlayers: capacity, holeIds, durationMinutes: duration,
      visibility, ...(visibility === 'private' && password ? { password } : {}) });
  }

  return (
    <form className="lobby-form" onSubmit={submit} aria-label={initialRoom ? "Room settings form" : "Create room form"}>
      <div className="lobby-form-heading"><h2>{initialRoom ? "Room Settings" : "Create Room"}</h2><button type="button" className="lobby-text-button" onClick={onCancel} disabled={pending}>Cancel</button></div>
      <label className="lobby-field">Room name
        <input required maxLength={40} value={name} onChange={event => setName(event.target.value)} placeholder="Name your tournament" />
      </label>
      <div className="lobby-form-grid">
        <label className="lobby-field">Game mode<input value="Tournament" readOnly /></label>
        <label className="lobby-field">Players<select value={capacity} onChange={event => setCapacity(Number(event.target.value))}>
          {ROOM_CAPACITIES.map(value => <option key={value} value={value} disabled={Boolean(initialRoom && value < initialRoom.playerCount)}>{value}</option>)}
        </select></label>
        <label className="lobby-field">Holes<select value={holeIds.length} onChange={event => selectCount(Number(event.target.value))}>
          {ROOM_HOLE_COUNTS.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label className="lobby-field">Time (minutes)<input type="number" min={5} max={180} required value={duration} onChange={event => setDuration(Number(event.target.value))} /></label>
      </div>
      <fieldset className="lobby-hole-order">
        <legend>Course &amp; hole order</legend>
        <div className="lobby-course-grid">
          {holeIds.map((id, index) => (
            <label className="lobby-course-select" key={index}>
              <span>{index + 1}</span>
              <select aria-label={`Hole ${index + 1}`} value={id} onChange={event => selectHole(index, event.target.value)}>
                {courses.map(hole => <option key={hole.holeId} value={hole.holeId}>{hole.holeNumber}. {hole.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="lobby-form-grid">
        <label className="lobby-field">Visibility<select value={visibility} onChange={event => setVisibility(event.target.value)}>
          <option value="public">Public</option><option value="private">Private</option>
        </select></label>
        {visibility === 'private' && <label className="lobby-field">Room password
          <input type="password" autoComplete="new-password" required={initialRoom?.visibility !== "private"} minLength={4} maxLength={64} placeholder={initialRoom?.visibility === "private" ? "Leave blank to keep password" : ""} value={password} onChange={event => setPassword(event.target.value)} />
        </label>}
      </div>
      <button className="welcome-primary lobby-primary" type="submit" disabled={pending}>{initialRoom ? "Save Settings" : "Create Room"}</button>
    </form>
  );
}

function WaitingRoom({ room, playerId, onLeave, onReady, onStart, onSettings, pending, connected }) {
  const isHost = room.ownerId === playerId;
  const self = room.members.find(member => member.userId === playerId);
  return (
    <div className="waiting-room" data-room-code={room.roomCode}>
      <div className="waiting-room-title">
        <div><h2>{room.name}</h2><p>Room {room.roomCode} · {room.visibility === 'private' ? 'Private' : 'Public'}</p></div>
        <div className="waiting-capacity"><strong className="lobby-capacity">{room.playerCount}/{room.maxPlayers}</strong><span>{room.maxPlayers - room.playerCount} seats open</span></div>
      </div>
      <div className="waiting-room-info">
        <span>Host <strong>{room.ownerName}</strong></span>
        <span>{room.holeCount} holes · {room.durationSeconds / 60} min</span>
      </div>
      <div className="waiting-course-sequence" aria-label="Course and hole order">
        {room.orderedHoles.map((hole, index) => <span key={hole.holeId}>{index + 1}. {hole.name}</span>)}
      </div>
      <ol className="waiting-member-list" aria-label="Room members">
        {room.members.map(member => (
          <li key={member.userId} data-user-id={member.userId} data-ready={member.ready}>
            {member.characterKey === 'roi' && <Image src="/assets/characters/roi-portrait.png" width={39} height={39} alt="ROI" unoptimized className="waiting-avatar" />}
            <div className="waiting-member-name">
              <strong>{member.nickname}</strong>
              <span>{member.characterKey === 'roi' ? 'ROI' : member.characterKey ?? 'Character required'} · {member.clubSetId === 'full-size-flight-v1' ? 'Lagoon' : member.clubSetId ?? 'Clubs required'}</span>
            </div>
            {member.userId === room.ownerId ? <span className="waiting-host">Host</span>
              : <span className={`waiting-ready${member.ready ? ' is-ready' : ''}`}>{member.ready ? 'Ready' : 'Not Ready'}</span>}
            <span className="waiting-member-status"><span className={`lobby-presence-dot${member.online ? ' is-online' : ''}`} aria-hidden="true" />{member.online ? 'Online' : 'Reconnecting'}</span>
          </li>
        ))}
      </ol>
      <div className="waiting-room-actions">
        {isHost ? <>
          <button className="welcome-primary lobby-primary" onClick={onStart} disabled={pending || !connected || !room.canStart} type="button">Start Game</button>
          <button className="lobby-text-button" onClick={onSettings} disabled={pending || !connected} type="button">Room Settings</button>
        </> : <button className="welcome-primary lobby-primary" onClick={() => onReady(!self?.ready)} disabled={pending || !connected} type="button">{self?.ready ? 'Cancel Ready' : 'Ready'}</button>}
        <button className="lobby-text-button waiting-leave" onClick={onLeave} disabled={pending || !connected} type="button">Leave Room</button>
      </div>
      {isHost && !room.canStart && <p className="waiting-start-hint">At least 2 online players; every member must be ready.</p>}
    </div>
  );
}

export default function LobbyPanel({ player, socket, inventory, inventoryError, onRetryInventory, onSessionExpired,
  onTutorial, onEditNickname, onLogout, busy, authError }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(null);
  const [networkError, setNetworkError] = useState('');
  const [subscribeError, setSubscribeError] = useState('');
  const [subscribedSocketId, setSubscribedSocketId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [pending, setPending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingSettings, setEditingSettings] = useState(false);
  const [privateRoom, setPrivateRoom] = useState(null);
  const [password, setPassword] = useState('');
  const [retry, setRetry] = useState(0);
  const refreshRef = useRef(null);
  const pendingRef = useRef(false);

  // Restore the durable membership independently of the realtime connection.
  // A reconnect can display the current room before the socket finishes handshaking.
  useEffect(() => {
    let active = true;
    let controller;
    function refresh() {
      controller?.abort();
      const next = new AbortController();
      controller = next;
      getLobby(next.signal).then(state => {
        if (active && !next.signal.aborted) { setSnapshot(state); setNetworkError(''); }
      }).catch(error => {
        if (active && !next.signal.aborted) {
          if (error.status === 401) onSessionExpired(null);
          else setNetworkError(error.message);
        }
      });
    }
    refreshRef.current = refresh;
    refresh();
    return () => {
      active = false;
      controller?.abort();
      refreshRef.current = null;
    };
  }, [retry, onSessionExpired]);

  useEffect(() => {
    if (!socket) return;
    let active = true;
    let timer;
    const refresh = () => refreshRef.current?.();
    function subscribe() {
      if (!active || !socket.connected) return;
      const connectionId = socket.id;
      socket.timeout(10000).emit(SOCKET_EVENTS.lobbySubscribe, (error, ack) => {
        if (!active || socket.id !== connectionId) return;
        if (error || !ack?.ok) {
          if (ack?.error?.code === 'UNAUTHENTICATED') onSessionExpired(null);
          else {
            setSubscribeError(ack?.error?.message ?? 'Reconnecting to live room updates…');
            if (ack?.error?.code !== 'ONBOARDING_REQUIRED') timer = setTimeout(subscribe, 2000);
          }
          return;
        }
        setSubscribedSocketId(connectionId);
        setSubscribeError('');
        refresh();
      });
    }
    socket.on(SOCKET_EVENTS.lobbyChanged, refresh);
    socket.on(SOCKET_EVENTS.matchStarted, refresh);
    subscribe();
    return () => {
      active = false;
      clearTimeout(timer);
      socket.off(SOCKET_EVENTS.lobbyChanged, refresh);
      socket.off(SOCKET_EVENTS.matchStarted, refresh);
    };
  }, [socket, retry, onSessionExpired]);

  async function act(action) {
    if (pendingRef.current || !socket) return;
    pendingRef.current = true;
    setPending(true);
    setActionError('');
    try {
      const state = await action();
      if (state.matchId && /^[a-f0-9]{24}$/.test(state.matchId)) router.replace(`/multiplayer/match/${state.matchId}`);
      else setSnapshot(state);
      setCreating(false);
      setEditingSettings(false);
      setPrivateRoom(null);
      setPassword('');
    } catch (error) {
      if (error.status === 401) onSessionExpired(null);
      else setActionError(error.message);
    } finally {
      pendingRef.current = false;
      setPending(false);
      refreshRef.current?.();
    }
  }

  const currentRoom = snapshot?.currentRoom;
  const matchId = currentRoom?.matchId;
  useEffect(() => {
    if (matchId && /^[a-f0-9]{24}$/.test(matchId)) router.replace(`/multiplayer/match/${matchId}`);
  }, [matchId, router]);
  const connected = Boolean(socket?.connected && socket.id === subscribedSocketId && snapshot && !networkError && !subscribeError);
  const equippedCharacter = inventory?.items.find(item => item.characterId === inventory.equipped.characterId && item.kind === 'character_unlock');
  const equippedClubs = inventory?.items.find(item => item.itemId === inventory.equipped.clubSetItemId);

  return (
    <section className="welcome-card lobby-panel" aria-labelledby="lobby-title">
      <header className="lobby-header">
        <div>
          <h1 id="lobby-title">{currentRoom ? 'Waiting Room' : 'Lobby'}</h1>
          <p className="lobby-player">Welcome, {player.nickname}!</p>
        </div>
        <div className="lobby-online" role="status">
          <span className={`lobby-presence-dot${connected ? ' is-online' : ''}`} />
          {connected ? <><strong data-online-count>{snapshot.onlinePlayers}</strong> online</> : 'Connecting…'}
        </div>
      </header>
      {equippedCharacter && equippedClubs && <p className="lobby-equipped" aria-label="Equipped items">{equippedCharacter.displayName} · {equippedClubs.displayName} equipped</p>}
      {inventoryError && <p className="lobby-error" role="alert">{inventoryError} <button type="button" onClick={() => { onRetryInventory(); setRetry(value => value + 1); }}>Try again</button></p>}
      {(networkError || subscribeError) && <p className="lobby-error" role="alert">{networkError || subscribeError} <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
      {(actionError || authError) && <p className="lobby-error" role="alert">{actionError || authError}</p>}
      {currentRoom ? (
        editingSettings && currentRoom.ownerId === player.id ? (
          <CreateRoomForm courses={snapshot.courses} initialRoom={currentRoom} pending={pending || !connected}
            onCreate={settings => act(() => updateRoomSettings(currentRoom.roomCode, settings))} onCancel={() => { setEditingSettings(false); setActionError(''); }} />
        ) : (
          <WaitingRoom room={currentRoom} playerId={player.id} pending={pending} connected={connected} onLeave={() => act(leaveRoom)}
            onReady={ready => act(() => setRoomReady(currentRoom.roomCode, ready))}
            onStart={() => act(() => startRoomMatch(currentRoom.roomCode))}
            onSettings={() => { setEditingSettings(true); setActionError(''); }} />
        )
      ) : creating && snapshot ? (
        <CreateRoomForm courses={snapshot.courses} pending={pending || !connected}
          onCreate={room => act(() => createRoom(room))} onCancel={() => { setCreating(false); setActionError(''); }} />
      ) : (
        <>
          <div className="lobby-toolbar">
            <h2>Tournament</h2>
            <button className="welcome-primary lobby-primary" type="button" disabled={!connected || pending}
              onClick={() => { setCreating(true); setActionError(''); }}>＋ Create Room</button>
          </div>
          <div className="lobby-list" aria-label="Tournament rooms">
            <div className="lobby-room-head" aria-hidden="true"><span>Room</span><span>Holes</span><span>Players</span><span>Status</span><span /></div>
            {snapshot?.rooms.length ? snapshot.rooms.map(room => {
              const full = room.playerCount >= room.maxPlayers;
              return (
                <div className="lobby-room-row" key={room.roomCode} data-room-code={room.roomCode}>
                  <div className="lobby-room-name"><strong>{room.name}</strong><span>#{room.roomCode} · {room.visibility === 'private' ? 'Private' : 'Public'}</span></div>
                  <span className="lobby-room-holes">{room.holeCount}</span>
                  <span className="lobby-room-players">{room.playerCount}/{room.maxPlayers}</span>
                  <span className="lobby-room-status" data-status={room.status}>{room.status === 'in_progress' ? 'Playing' : full ? 'Full' : 'Waiting'}</span>
                  <button className="lobby-join" type="button" disabled={!connected || pending || full || room.status !== 'waiting'}
                    onClick={() => { setActionError(''); if (room.visibility === 'private') { setPrivateRoom(room); setPassword(''); } else act(() => joinRoom(room.roomCode)); }}>Join</button>
                </div>
              );
            }) : <p className="lobby-empty">{snapshot ? 'No rooms yet. Create a room to invite your friends.' : 'Loading live rooms…'}</p>}
          </div>
          {privateRoom && (
            <form className="lobby-password-form" onSubmit={event => { event.preventDefault(); act(() => joinRoom(privateRoom.roomCode, password)); }}>
              <label className="lobby-field">Password for {privateRoom.name}<input autoFocus type="password" autoComplete="off" value={password} required maxLength={64} onChange={event => setPassword(event.target.value)} /></label>
              <button className="lobby-join" type="submit" disabled={!connected || pending}>Join Room</button>
              <button className="lobby-text-button" type="button" disabled={pending} onClick={() => { setPrivateRoom(null); setActionError(''); }}>Cancel</button>
            </form>
          )}
        </>
      )}
      {!currentRoom && <div className="lobby-actions">
        <button className="lobby-text-button" type="button" onClick={onTutorial} disabled={!inventory || busy || pending}>ฝึกซ้ำ / ทุกเมนู</button>
        <button className="lobby-text-button" type="button" onClick={onEditNickname} disabled={busy || pending}>Edit nickname</button>
        <button className="lobby-text-button" type="button" onClick={onLogout} disabled={busy || pending}>Log out</button>
      </div>}
    </section>
  );
}
