'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { SOCKET_EVENTS } from '@fairway/multiplayer-contracts';
import { GOLFERS } from '@/game/config/golferVisual.js';
import { tournamentHoleConfig } from '@/game/core/TournamentSimulation.js';
import { getTournament, submitTournamentAction, leaveRoom } from '@/lib/multiplayer/auth';
import { createMultiplayerSocket } from '@/lib/multiplayer/socket';
import './TournamentGame.css';

const HoleCanvas = dynamic(() => import('@/components/game/GameCanvas').then(module => module.HoleCanvas), { ssr: false });
const noLocalProgress = () => {};

function sameBall(engine, checkpoint) {
  const game = engine.game;
  const a = game.ball.position, b = checkpoint.ball.position;
  return !game.ball.moving && !game.hazardRules.pending && !game.hazardRules.relief &&
    game.ball.holed === checkpoint.ball.holed && game.shot.strokes === checkpoint.shot.strokes &&
    game.hazardRules.shotId === checkpoint.hazard.shotId && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .001;
}

export default function TournamentGame() {
  const { matchId } = useParams();
  const router = useRouter();
  const [state, setState] = useState(null);
  const [courseMatch, setCourseMatch] = useState(null);
  const [connection, setConnection] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(false);
  const [now, setNow] = useState(0);
  const [scoresOpen, setScoresOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const stateRef = useRef(null);
  const engineRef = useRef(null);
  const pendingRef = useRef(null);
  const connectedRef = useRef(false);
  const offsetRef = useRef(0);
  const alive = useRef(true);

  const completeAction = useCallback(() => {
    pendingRef.current = null;
    setPending(false);
    setRetry(false);
  }, []);

  const reconcile = useCallback((engine) => {
    const current = stateRef.current;
    const action = pendingRef.current;
    if (!current || !engine || engine.disposed || engine.config.holeId !== current.self.checkpoint.holeId) return;
    if (action) {
      if (!action.acknowledged || engine.game.ball.moving || engine.game.hazardRules.pending) return;
      completeAction();
    }
    if (!sameBall(engine, current.self.checkpoint)) engine.applyOnlineCheckpoint(current.self.checkpoint);
  }, [completeAction]);

  const apply = useCallback(data => {
    if (!alive.current) return;
    const previous = stateRef.current;
    if (previous && (data.self.revision < previous.self.revision ||
      Date.parse(data.serverTime) < Date.parse(previous.serverTime))) return;
    offsetRef.current = Date.parse(data.serverTime) - Date.now();
    stateRef.current = data;
    setState(data);
    setCourseMatch(previousMatch => previousMatch?.matchId === data.match.matchId ? previousMatch : data.match);
    setNow(Date.now() + offsetRef.current);
    const action = pendingRef.current;
    if (!action && previous && previous.self.revision !== data.self.revision) reconcile(engineRef.current);
    if (action && data.self.revision > action.payload.revision && data.self.status !== 'playing' && !action.sending) {
      action.acknowledged = true;
      reconcile(engineRef.current);
    }
  }, [reconcile]);

  const refresh = useCallback(async () => {
    try { apply(await getTournament(matchId)); }
    catch (cause) { if (alive.current) setError(cause.message); }
  }, [apply, matchId]);

  useEffect(() => {
    alive.current = true;
    const socket = createMultiplayerSocket();
    let subscribeTimer;
    const connect = value => { connectedRef.current = value; setConnection(value); };
    function subscribe() {
      if (!socket.connected || !alive.current) return;
      socket.timeout(10000).emit(SOCKET_EVENTS.lobbySubscribe, (cause, ack) => {
        if (!alive.current) return;
        if (cause || !ack?.ok) { subscribeTimer = setTimeout(subscribe, 2000); return; }
        connect(true); refresh();
      });
    }
    socket.on(SOCKET_EVENTS.welcome, subscribe);
    socket.on(SOCKET_EVENTS.lobbyChanged, refresh);
    socket.on('disconnect', () => { connect(false); clearTimeout(subscribeTimer); });
    socket.on('connect_error', () => connect(false));
    socket.connect();
    refresh();
    const clock = setInterval(() => setNow(Date.now() + offsetRef.current), 500);
    const poll = setInterval(refresh, 5000);
    return () => {
      alive.current = false;
      clearInterval(clock); clearInterval(poll); clearTimeout(subscribeTimer);
      socket.removeAllListeners(); socket.disconnect();
    };
  }, [refresh]);

  const send = useCallback(async action => {
    if (action.sending) return;
    action.sending = true;
    setError(''); setRetry(false);
    try {
      const data = await submitTournamentAction(matchId, action.payload);
      if (!alive.current || pendingRef.current !== action) return;
      apply(data);
      action.acknowledged = true;
      if (action.payload.type === 'next') completeAction();
      else reconcile(engineRef.current);
    } catch (cause) {
      if (!alive.current || pendingRef.current !== action) return;
      setError(cause.message);
      if (cause.status === 0 || cause.status >= 500 || cause.status === 429) setRetry(true);
      else {
        try {
          const fresh = await getTournament(matchId);
          apply(fresh);
          completeAction();
          const engine = engineRef.current;
          if (engine && !engine.disposed && engine.config.holeId === fresh.self.checkpoint.holeId)
            engine.applyOnlineCheckpoint(fresh.self.checkpoint);
        } catch { setRetry(true); }
      }
    } finally { action.sending = false; }
  }, [apply, completeAction, matchId, reconcile]);

  const act = useCallback((type, command) => {
    const current = stateRef.current;
    if (!current || pendingRef.current) return;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const requestId = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    const action = { payload: { requestId, revision: current.self.revision, type, ...(command ? { command } : {}) } };
    pendingRef.current = action;
    setPending(true);
    void send(action);
  }, [send]);

  const tournament = useMemo(() => ({
    actions: {
      canAct: () => {
        const current = stateRef.current;
        return !!current && connectedRef.current && !pendingRef.current && current.match.status === 'in_progress' &&
          current.self.status === 'playing' && !current.self.checkpoint.ball.holed &&
          Date.now() + offsetRef.current < Date.parse(current.match.deadlineAt);
      },
      onShot: command => act('shot', command),
      onRelief: () => act('relief'),
    },
    onEngine: engine => {
      engineRef.current = engine;
      const checkpoint = stateRef.current?.self.checkpoint;
      if (checkpoint && checkpoint.holeId === engine.config.holeId) engine.applyOnlineCheckpoint(checkpoint);
    },
    onSnapshot: (_snapshot, engine) => {
      if (pendingRef.current?.acknowledged) reconcile(engine);
    },
  }), [act, reconcile]);

  const holeIndex = state?.self.currentHoleIndex;
  const config = useMemo(() => {
    return courseMatch && holeIndex !== undefined ? tournamentHoleConfig(courseMatch.orderedHoles[holeIndex], courseMatch.winds[holeIndex]) : null;
  }, [courseMatch, holeIndex]);

  async function leave() {
    setLeaving(true);
    try { await leaveRoom(); router.replace('/'); }
    catch (cause) { setError(cause.message); setLeaving(false); }
  }
  if (!state || !config) return <main className="tournament-placeholder"><p role="status">{error || 'Loading tournament…'}</p><Link href="/">Back to lobby</Link></main>;
  const { match, self, leaderboard } = state;
  const participant = match.participants.find(player => player.userId === self.userId);
  const golfer = { ...GOLFERS.find(entry => entry.id === participant.characterKey), playerName: participant.nickname };
  const round = { roundId: matchId, generation: holeIndex, index: holeIndex, balance: 0,
    rows: self.holes.map(row => ({ number: match.orderedHoles[row.holeIndex].holeNumber, par: match.orderedHoles[row.holeIndex].par, strokes: row.strokes, penalty: row.penalties, pang: 0 })) };
  const seconds = Math.max(0, Math.ceil((Date.parse(match.deadlineAt) - now) / 1000));
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const finished = self.status !== 'playing' && !pending;
  const next = self.checkpoint.ball.holed && !pending && !finished;
  const results = match.status === 'completed' && !pending;
  const open = scoresOpen || finished || results;
  return <main className="tournament-game" data-match-id={matchId} data-match-status={match.status} data-hole-index={holeIndex} data-revision={self.revision}>
    <HoleCanvas key={`${matchId}:${holeIndex}`} golfer={golfer} round={round} dispatch={noLocalProgress} config={config}
      practice={false} holeCount={match.orderedHoles.length} tournament={tournament} />
    <div className="tournament-top">
      <button type="button" onClick={() => setScoresOpen(value => !value)} aria-expanded={open}>Leaderboard · {holeIndex + 1}/{match.orderedHoles.length}</button>
      <span aria-label="Tournament time remaining">{time}</span>
      <span data-connected={connection}>{connection ? 'Online' : 'Reconnecting…'}</span>
    </div>
    {(pending || error) && <div className="tournament-notice" role="status">{error || 'Confirming shot…'} {retry && <button onClick={() => send(pendingRef.current)}>Retry</button>}</div>}
    {next && <div className="tournament-next"><strong>Hole complete · {self.checkpoint.shot.strokes} strokes</strong><button disabled={!connection} onClick={() => act('next')}>Next hole</button></div>}
    {open && <section className={`tournament-scoreboard ${finished || results ? 'tournament-finals' : ''}`} aria-label="Tournament leaderboard">
      <header><h2>{results ? 'Tournament results' : finished ? 'Your round is complete' : 'Tournament leaderboard'}</h2>{!finished && !results && <button onClick={() => setScoresOpen(false)} aria-label="Close leaderboard">×</button>}</header>
      <p>{match.roomName} · {match.orderedHoles.length} holes {finished && !results ? ' · Waiting for other players' : ''}</p>
      <div className="tournament-table"><table><thead><tr><th>#</th><th>Player</th><th>Hole</th><th>Done</th><th>Score</th><th>Status</th></tr></thead>
        <tbody>{leaderboard.map(player => <tr key={player.userId} data-player-id={player.userId}><td>{player.rank}</td><td>{player.nickname}</td><td>{player.currentHoleIndex + 1}</td><td>{player.holesCompleted}</td><td>{player.totalScore > 0 ? '+' : ''}{player.totalScore}</td><td>{player.status === 'playing' && !player.online ? 'Reconnecting' : player.status}</td></tr>)}</tbody>
      </table></div>
      {results ? <Link href="/">Back to lobby</Link> : !finished && <button className="tournament-leave" disabled={leaving || pending} onClick={leave}>Leave tournament</button>}
    </section>}
  </main>;
}
