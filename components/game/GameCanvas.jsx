'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChakraProvider, defaultSystem, Box, Button, Text } from '@chakra-ui/react';
import GolferPicker from './GolferPicker';
import GameHUD from './GameHUD';
import DebugOverlay from './DebugOverlay';
import { TEST_ROUND } from '@/game/course/testRound';
import { applyRewardAction, localTransaction, newSave, SAVE_KEY } from '@/game/rewards/localRound';
import { BEAM_MODES } from '@/game/course/holeBeamData';
import { GolfGame } from '@/game/core/GolfGame';
import { startRound } from '@/game/core/Round';
import { GUEST_GOLFER } from '@/game/online/catalog';
import { mountGame } from '@/game/core/mountGame';

const MODERN_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Sukhumvit Set", "Thonburi", "Segoe UI", system-ui, sans-serif';

const MATCH_ROUND = startRound();

export default function GameCanvas({ matchHole, roomCode, roomPanel, onMatchFinish }) {
  if (matchHole !== undefined) {
    const config = TEST_ROUND.find(hole => hole.holeNumber === matchHole);
    return <HoleCanvas key={roomCode} golfer={GUEST_GOLFER} round={MATCH_ROUND}
      config={config} holeCount={1} roomCode={roomCode} roomPanel={roomPanel} onMatchFinish={onMatchFinish} />;
  }
  return <PracticeCanvas />;
}

function PracticeCanvas() {
  const [golfer, setGolfer] = useState(null);
  const [round, setRound] = useState(null);
  const [saveError, setSaveError] = useState(false);
  const pending = useRef(null);
  const practice = useRef(null);
  const [practiceStart] = useState(() => {
    if (typeof window === 'undefined') return -1;
    const number = Number(new URLSearchParams(window.location.search).get('practice'));
    return TEST_ROUND.findIndex(hole => hole.holeNumber === number);
  });
  const dispatch = useCallback(async action => {
    // A direct practice link starts at the requested hole in memory, isolated from the saved round.
    if (practice.current) {
      if (action) practice.current = applyRewardAction(practice.current, action);
      setRound(practice.current);
      return;
    }
    try {
      const next = await localTransaction(action);
      setRound(next);
      setSaveError(false);
      pending.current = null;
    } catch {
      pending.current = action;
      setSaveError(true);
    }
  }, []);
  useEffect(() => {
    if (practiceStart >= 0) {
      practice.current = newSave();
      dispatch();
      return;
    }
    dispatch();
    const sync = event => { if (event.key === SAVE_KEY) dispatch(); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [dispatch, practiceStart]);
  if (saveError) return <button onClick={() => dispatch(pending.current)}>บันทึก Pang ไม่สำเร็จ · ลองอีกครั้ง</button>;
  if (!round) return null;
  if (!golfer) return <GolferPicker onSelect={setGolfer} />;
  const offset = Math.max(0, practiceStart);
  return <HoleCanvas key={round.roundId + ':' + round.generation} golfer={golfer}
    practice={practiceStart >= 0} holeCount={TEST_ROUND.length - offset}
    round={round} dispatch={dispatch} config={TEST_ROUND[offset + round.index]} />;
}

function HoleCanvas({
  golfer, round, dispatch, config, practice, holeCount, roomCode, roomPanel, onMatchFinish,
}) {
  const { roundId } = round;
  const [celebrating, setCelebrating] = useState(false);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('clover.volume') ?? .75));
  const generation = round.generation;
  // A receipt can already exist on reload or after a finish in a second tab.
  // Only advance once the result animation is done and the score was saved.
  const completed = Boolean(round.rows[round.index]);
  useEffect(() => {
    if (completed && !celebrating && round.index + 1 < holeCount) {
      dispatch({ type: 'next', roundId, generation, count: holeCount });
    }
  }, [celebrating, completed, dispatch, generation, holeCount, round.index, roundId]);
  const [timed] = useState(() => !roomCode && !practice && !round.rows[round.index]);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const gaugeCursorRef = useRef(null);
  const gaugeFillRef = useRef(null);
  const [error, setError] = useState('');
  const [audio, setAudio] = useState(null);
  const [ready, setReady] = useState(false);
  const [debugEnabled, setDebugEnabled] = useState(false);
  const [collisionDebugEnabled, setCollisionDebugEnabled] = useState(false);
  const debugPreference = useRef(false);
  const collisionPreference = useRef(false);
  const characterPreference = useRef('3d');
  const soundPreference = useRef(localStorage.getItem('clover.muted') !== 'true');
  const [debugStats, setDebugStats] = useState(null);
  const result = celebrating ? round.rows[round.index]?.tier : null;
  useEffect(() => {
    const roi = engineRef.current?.roi;
    if (roi) roi.result = result;
    return () => { if (roi) roi.result = null; };
  }, [result, ready]);

  const [snapshot, setSnapshot] = useState(() => new GolfGame(config).snapshot());

  useEffect(() => {
    const unmount = mountGame({
      load: () => {
        setReady(false);
        setError('');
        return import('@/game/core/GameEngine');
      },
      create: ({ GameEngine }) => {
        let recorded = false;
        const mode = roomCode ? undefined : new URLSearchParams(window.location.search).get('beam')?.toUpperCase();
        const activeConfig = BEAM_MODES.includes(mode) ? {
          ...config, cup: { ...config.cup, beam: { ...config.cup.beam, mode } },
        } : config;
        engineRef.current = new GameEngine(
          canvasRef.current,
          snapshot => {
            setSnapshot(snapshot);
            if (snapshot.status === 'HOLE_COMPLETE' && !recorded) {
              recorded = true;
              if (onMatchFinish) {
                onMatchFinish(snapshot.strokes);
                return;
              }
              setCelebrating(true);
              dispatch({ type: 'finish', generation, roundId, holeId: config.holeId,
                row: { number: config.holeNumber, par: config.par, strokes: snapshot.strokes,
                  beamBonus: snapshot.beamBonus ?? 0, penalty: snapshot.strokes - snapshot.shotId } });
            }
          },
          setDebugStats,
          undefined,
          (position, powerPosition, perfectPosition) => {
            // Drive only two styles from the existing render loop. React HUD
            // snapshots stay at 30 Hz; timing markers follow display refresh.
            if (gaugeCursorRef.current)
              gaugeCursorRef.current.style.left = `calc(${position * 100}% - 2px)`;
            if (gaugeFillRef.current)
              gaugeFillRef.current.style.width = `${Math.max(0, powerPosition - perfectPosition) * 100}%`;
          },
          activeConfig,
          { timed, golferId: golfer.id },
        );
        // Next Activity boundaries preserve UI state while disconnecting effects.
        // Reapply preferences to this engine, rather than retaining disposed GPU resources.
        engineRef.current.audio.setVolume(Number(localStorage.getItem('clover.volume') ?? .75));
        engineRef.current.setSoundEnabled(soundPreference.current);
        engineRef.current.setDebug(debugPreference.current);
        engineRef.current.setCollisionDebug(collisionPreference.current);
        engineRef.current.setCharacterMode(characterPreference.current);
        setDebugStats(null);
        return engineRef.current;
      },
      onReady: () => {
        setAudio(engineRef.current.audio);
        setReady(true);
        canvasRef.current.focus();
      },
      onError: cause => {
        console.error(cause);
        setError('Unable to start WebGL. Enable hardware acceleration and reload the page.');
      },
    });
    return () => {
      unmount();
      engineRef.current = null;
    };
  }, [config, dispatch, generation, roundId, timed, golfer.id, onMatchFinish, roomCode]);

  return (
    <ChakraProvider value={defaultSystem}>
      <Box
        position="relative"
        width="100%"
        height="100dvh"
        minHeight="0"
        overflow="hidden"
        bg="#74bee8"
        color="#f5fbff"
        fontFamily={MODERN_FONT}
      >
        <canvas
          ref={canvasRef}
          tabIndex={0}
          aria-label="3D golf course. Use Shot or Space to start the gauge, lock power, then strike. A and D aim; Up/Down switch clubs; V switches target view. Drag to orbit, scroll to zoom."
          onPointerDown={() => canvasRef.current?.focus()}
          style={{ display: 'block', width: '100%', height: '100%', outline: 'none', touchAction: 'none' }}
        />
        <GameHUD
          golfer={golfer}
          round={round}
          celebrating={celebrating}
          onCelebrated={() => setCelebrating(false)}
          audio={audio}
          volume={volume}
          onVolume={value => {
            localStorage.setItem('clover.volume', String(value));
            setVolume(value);
            engineRef.current?.audio.setVolume(value);
          }}
          practice={practice}
          roomCode={roomCode}
          roomPanel={roomPanel}
          holeCount={holeCount}
          onProgress={type => dispatch({ type, roundId, generation, count: holeCount })}
          aimControls={{
            ready,
            onStart: direction => engineRef.current?.startAim(direction),
            onStop: () => engineRef.current?.stopAim(),
            onNudge: direction => engineRef.current?.nudgeAim(direction),
            onReset: () => engineRef.current?.resetAim(),
            onPreviewPower: (power, applyAim) => engineRef.current?.previewPower(power, applyAim),
            onFocusCourse: () => engineRef.current?.focusCourse(),
            onPreview: () => engineRef.current?.previewLanding(),
            onShot: profile => engineRef.current?.pressShot(profile),
            onClubUp: () => {
              engineRef.current?.cycleClub(-1);
              engineRef.current?.focusCourse();
            },
            onClubDown: () => {
              engineRef.current?.cycleClub(1);
              engineRef.current?.focusCourse();
            },
            onClubAuto: () => {
              engineRef.current?.setClub('auto');
              engineRef.current?.focusCourse();
            },
          }}
          snapshot={snapshot}
          ready={ready}
          onReset={() => engineRef.current?.reset()}
          onRequestRelief={() => engineRef.current?.requestRelief()}
          onFinishRelief={(id, confirm) => engineRef.current?.finishRelief(id, confirm)}
          soundEnabled={snapshot.soundEnabled ?? true}
          onSoundToggle={() => {
            soundPreference.current = !(snapshot.soundEnabled ?? true);
            localStorage.setItem('clover.muted', String(!soundPreference.current));
            engineRef.current?.setSoundEnabled(soundPreference.current);
          }}
          onCharacterMode={mode => {
            if (engineRef.current?.setCharacterMode(mode)) characterPreference.current = mode;
            engineRef.current?.focusCourse();
          }}
          gaugeCursorRef={gaugeCursorRef}
          gaugeFillRef={gaugeFillRef}
          onSpinChange={(axis, value) => engineRef.current?.setSpin(axis, value)}
          onShotTypeChange={type => {
            engineRef.current?.setShotType(type);
            engineRef.current?.focusCourse();
          }}
          onPuttRangeChange={range => {
            engineRef.current?.setPuttRange(range);
            engineRef.current?.focusCourse();
          }}
          onChipRangeChange={range => {
            engineRef.current?.setChipRange(range);
            engineRef.current?.focusCourse();
          }}
          onZoomCamera={delta => engineRef.current?.zoomCamera(delta)}
          onZoomPanStart={dir => engineRef.current?.startZoomPan(dir)}
          onZoomPanStop={() => engineRef.current?.stopZoomPan()}
          onZoomPanStep={dir => engineRef.current?.panZoomStep(dir)}
          onFocusGreen={() => engineRef.current?.focusGreen()}
          onWindToggle={() => engineRef.current?.setWindEnabled(!snapshot.wind.enabled)}
          collisionDebugEnabled={collisionDebugEnabled}
          onCollisionDebugToggle={() => {
            const enabled = !collisionDebugEnabled;
            collisionPreference.current = enabled;
            setCollisionDebugEnabled(enabled);
            engineRef.current?.setCollisionDebug(enabled);
            canvasRef.current?.focus();
          }}
          debugEnabled={debugEnabled}
          onDebugToggle={() => {
            const enabled = !debugEnabled;
            debugPreference.current = enabled;
            setDebugEnabled(enabled);
            engineRef.current?.setDebug(enabled);
            canvasRef.current?.focus();
          }}
        />
        {(debugEnabled || collisionDebugEnabled) && (
          <DebugOverlay stats={debugStats} collisionDebugEnabled={collisionDebugEnabled} />
        )}
        {(!ready || snapshot.sceneLoading || error) && (
          <Box
            position="absolute"
            inset="0"
            display="grid"
            placeItems="center"
            bg="linear-gradient(180deg, #1b5688 0%, #2a85b8 55%, #1d645c 100%)"
            zIndex="3"
          >
            <Box
              textAlign="center"
              p="8"
              borderRadius="24px"
              bg="rgba(10, 31, 56, 0.72)"
              border="1px solid rgba(186, 232, 255, 0.35)"
              backdropFilter="blur(16px)"
              boxShadow="0 20px 50px rgba(6, 20, 40, 0.45)"
              maxWidth="320px"
              mx="4"
            >
              <Text fontSize="xs" fontWeight="bold" letterSpacing="0.18em" color="#7ae7ff" mb="2">
                FAIRWAY CLUB
              </Text>
              <Text fontSize="2xl" fontWeight="bold" color="#ffffff">
                {error ? 'Course unavailable' : 'กำลังเตรียมสนาม…'}
              </Text>
              <Text mt="2" fontSize="sm" color="#cfe9fa" role={error ? 'alert' : 'status'}>
                {error || 'Loading Clover Meadow 3D'}
              </Text>
              {error && (
                <Button
                  mt="5"
                  borderRadius="full"
                  bg="#ef2a8e"
                  color="white"
                  px="6"
                  onClick={() => window.location.reload()}
                >
                  Try again
                </Button>
              )}
            </Box>
          </Box>
        )}
      </Box>
    </ChakraProvider>
  );
}
