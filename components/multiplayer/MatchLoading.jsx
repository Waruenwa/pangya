'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { SOCKET_EVENTS } from '@fairway/multiplayer-contracts';
import { getMatch, markMatchLoaded, leaveRoom } from '@/lib/multiplayer/auth';
import { createMultiplayerSocket } from '@/lib/multiplayer/socket';
import { GOLFERS } from '@/game/config/golferVisual.js';
import { CLUB_VISUALS } from '@/game/config/clubVisuals.js';
import './MatchLoading.css';

async function loadMatchAssets(match, signal, onProgress) {
  const assets = new Set(['/assets/course/windmill-sky.webp']);
  for (const player of match.participants) {
    const golfer = GOLFERS.find(entry => entry.id === player.characterKey);
    if (!golfer) throw new Error('The equipped golfer is unavailable.');
    assets.add(golfer.url);
    assets.add(golfer.swing);
    if (player.clubSetId !== 'full-size-flight-v1') throw new Error('The equipped club set is unavailable.');
  }
  for (const visual of Object.values(CLUB_VISUALS)) assets.add(visual.url);
  const total = assets.size + 1;
  let done = 0;
  const advance = () => { if (!signal.aborted) onProgress(++done, total); };
  const { TEST_ROUND } = await import('@/game/course/testRound.js');
  for (const reference of match.orderedHoles) {
    const hole = TEST_ROUND.find(entry => entry.holeId === reference.holeId);
    if (!hole || hole.courseId !== reference.courseId || hole.courseVersion !== reference.courseVersion ||
        hole.physicsVersion !== reference.physicsVersion) throw new Error('Course configuration does not match the server.');
  }
  advance();
  await Promise.all([...assets].map(async url => {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Unable to load tournament assets.');
    await response.arrayBuffer();
    advance();
  }));
}

export default function MatchLoading() {
  const { matchId } = useParams();
  const router = useRouter();
  const [match, setMatch] = useState(null);
  const [assetMatch, setAssetMatch] = useState(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [assetTotal, setAssetTotal] = useState(1);
  const [connection, setConnection] = useState('connecting');
  const [networkError, setNetworkError] = useState('');
  const [assetError, setAssetError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);

  const apply = useCallback(data => {
    setMatch(data);
    if (data.status === "loading") setAssetMatch(previous => previous?.matchId === data.matchId ? previous : data);
    setNetworkError('');
  }, []);

  useEffect(() => {
    if (typeof matchId !== 'string' || !/^[a-f0-9]{24}$/.test(matchId)) return;
    let active = true;
    let controller;
    let retryTimer;
    const socket = createMultiplayerSocket();
    function refresh() {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      getMatch(matchId, signal).then(data => {
        if (active && !signal.aborted) apply(data);
      }).catch(error => {
        if (active && !signal.aborted) setNetworkError(error.message);
      });
    }
    function subscribe() {
      if (!active || !socket.connected) return;
      socket.timeout(10000).emit(SOCKET_EVENTS.lobbySubscribe, (error, ack) => {
        if (!active) return;
        if (error || !ack?.ok) {
          setConnection('reconnecting');
          if (ack?.error?.code === 'UNAUTHENTICATED') setNetworkError(ack.error.message);
          else retryTimer = setTimeout(subscribe, 2000);
          return;
        }
        setConnection('connected');
        refresh();
      });
    }
    socket.on(SOCKET_EVENTS.welcome, subscribe);
    socket.on(SOCKET_EVENTS.lobbyChanged, refresh);
    socket.on('disconnect', () => { if (active) setConnection('reconnecting'); clearTimeout(retryTimer); });
    socket.on('connect_error', error => {
      if (!active) return;
      setConnection('reconnecting');
      if (error.data?.code === 'UNAUTHENTICATED') setNetworkError(error.message);
    });
    refresh();
    socket.connect();
    return () => { active = false; clearTimeout(retryTimer); controller?.abort(); socket.removeAllListeners(); socket.disconnect(); };
  }, [matchId, apply, attempt]);

  useEffect(() => {
    if (match?.status === 'in_progress' || match?.status === 'completed') {
      router.replace(`/multiplayer/play/${matchId}`);
    }
    if (match?.status !== 'ready') return;
    const timer = setInterval(() => getMatch(matchId).then(apply).catch(() => {}), 750);
    return () => clearInterval(timer);
  }, [match?.status, matchId, router, apply]);

  useEffect(() => {
    if (!assetMatch || assetMatch.status === 'cancelled') return;
    const controller = new AbortController();
    loadMatchAssets(assetMatch, controller.signal, (done, total) => { setLoadedCount(done); setAssetTotal(total); })
      .then(() => markMatchLoaded(assetMatch.matchId, controller.signal))
      .then(data => { if (!controller.signal.aborted) { setAssetError(''); apply(data); } })
      .catch(error => { if (!controller.signal.aborted) setAssetError(error.message); });
    return () => controller.abort();
  }, [assetMatch, attempt, apply]);

  async function leave() {
    setLeaving(true);
    try { await leaveRoom(); router.replace('/'); }
    catch (error) { setNetworkError(error.message); setLeaving(false); }
  }
  const readyCount = match?.participants.filter(player => player.loaded).length ?? 0;
  const percentage = Math.min(100, Math.round(100 * loadedCount / assetTotal));
  const ready = match?.status === 'ready';
  const cancelled = match?.status === 'cancelled';
  return (
    <main className="match-loading-shell" data-match-id={match?.matchId} data-match-status={match?.status ?? 'connecting'}>
      <section className="match-loading-panel" aria-labelledby="match-loading-title">
        <header className="match-loading-header">
          <div><span className="match-loading-brand">FAIRWAY CLUB</span><h1 id="match-loading-title">Tournament Loading</h1></div>
          <span className="match-connection" data-connection={connection}>{connection === 'connected' ? 'Connected' : 'Connecting…'}</span>
        </header>
        {match ? (
          <>
            <h2>{match.roomName}</h2>
            <p className="match-id">Match ID <code>{match.matchId}</code></p>
            <div className="match-meta"><span>Room {match.roomCode}</span><span>{match.orderedHoles.length} holes</span><span>{match.durationSeconds / 60} min</span></div>
            <div className="match-loading-content">
              <div>
                <h3>Course order</h3>
                <ol className="match-courses">{match.orderedHoles.map(hole => <li key={hole.holeId}>{hole.name}</li>)}</ol>
                <h3>Loading progress</h3>
                <progress aria-label="Asset loading progress" value={percentage} max={100} />
                <div className="match-progress-line"><span>{percentage}% assets loaded</span><strong data-loaded-count>{readyCount}/{match.participants.length} players loaded</strong></div>
                <p className="match-state" role="status">{cancelled ? (match.cancelReason === 'loading_timeout' ? 'Loading timed out. The room has reopened.' : 'Match cancelled. Return to the lobby.')
                  : ready ? 'All players loaded. Tournament starts in a few seconds.' : 'Waiting for all players to load.'}</p>
              </div>
              <div>
                <h3>Players</h3>
                <ul className="match-participants" aria-label="Match participants">
                  {match.participants.map(player => (
                    <li key={player.userId} data-loaded={player.loaded}>
                      {player.characterKey === 'roi' && <Image src="/assets/characters/roi-portrait.png" width={42} height={42} alt="ROI" unoptimized />}
                      <div><strong>{player.nickname}</strong><span>{player.characterKey === 'roi' ? 'ROI' : player.characterKey} · {player.clubSetId === 'full-size-flight-v1' ? 'Lagoon' : player.clubSetId}</span></div>
                      <span className={player.loaded ? 'match-player-loaded' : 'match-player-waiting'}>{!player.online ? 'Reconnecting' : player.loaded ? 'Loaded' : 'Loading'}</span>
                    </li>
                  ))}
                </ul>
                <dl className="match-timing">
                  <div><dt>Scheduled start</dt><dd>{new Date(match.scheduledStartAt).toLocaleTimeString()}</dd></div>
                  <div><dt>Tournament deadline</dt><dd>{new Date(match.deadlineAt).toLocaleTimeString()}</dd></div>
                </dl>
              </div>
            </div>
            {(networkError || assetError) && <p className="match-error" role="alert">{networkError || assetError}<button type="button" onClick={() => { setAssetError(''); setNetworkError(''); setAttempt(value => value + 1); }}>Retry</button></p>}
            {cancelled ? <Link href="/" className="match-primary">Return to Lobby</Link>
              : <button className="match-leave" type="button" disabled={leaving} onClick={leave}>Leave Room</button>}
          </>
        ) : (
          <div className="match-loading-placeholder">
            <p role="status">{networkError || 'Retrieving the shared Match Configuration…'}</p>
            {networkError && <Link href="/" className="match-primary">Return to Lobby</Link>}
          </div>
        )}
      </section>
    </main>
  );
}
