'use client';

import { useEffect, useRef, useState } from 'react';
import { ChakraProvider, defaultSystem, Box, Button, Text } from '@chakra-ui/react';
import GameHUD from './GameHUD';
import DebugOverlay from './DebugOverlay';
import { GAME_CONFIG } from '@/game/config/gameConfig';
import { GolfGame } from '@/game/core/GolfGame';
import { mountGame } from '@/game/core/mountGame';

export default function GameCanvas() {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const gaugeCursorRef = useRef(null);
  const gaugeFillRef = useRef(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [debugEnabled, setDebugEnabled] = useState(false);
  const [collisionDebugEnabled, setCollisionDebugEnabled] = useState(false);
  const debugPreference = useRef(false);
  const collisionPreference = useRef(false);
  const characterPreference = useRef('3d');
  const soundPreference = useRef(true);
  const [debugStats, setDebugStats] = useState(null);
  const [snapshot, setSnapshot] = useState(() => new GolfGame(GAME_CONFIG).snapshot());

  useEffect(() => {
    const unmount = mountGame({
      load: () => {
        setReady(false); setError('');
        return import('@/game/core/GameEngine');
      },
      create: ({ GameEngine }) => {
        engineRef.current = new GameEngine(canvasRef.current, setSnapshot, setDebugStats, undefined,
          (position, powerPosition, perfectPosition) => {
            // Drive only two styles from the existing render loop. React HUD
            // snapshots stay at 30 Hz; timing markers follow display refresh.
            if (gaugeCursorRef.current) gaugeCursorRef.current.style.left =
              `clamp(0px, calc(${position * 100}% - 2px), calc(100% - 4px))`;
            if (gaugeFillRef.current) gaugeFillRef.current.style.width =
              `${Math.max(0, powerPosition - perfectPosition) * 100}%`;
          });
        // Next Activity boundaries preserve UI state while disconnecting effects.
        // Reapply preferences to this engine, rather than retaining disposed GPU resources.
        engineRef.current.setSoundEnabled(soundPreference.current);
        engineRef.current.setDebug(debugPreference.current);
        engineRef.current.setCollisionDebug(collisionPreference.current);
        engineRef.current.setCharacterMode(characterPreference.current);
        setDebugStats(null);
        return engineRef.current;
      },
      onReady: () => { setReady(true); canvasRef.current.focus(); },
      onError: (cause) => {
        console.error(cause);
        setError('Unable to start WebGL. Enable hardware acceleration and reload the page.');
      },
    });
    return () => {
      unmount();
      engineRef.current = null;
    };
  }, []);

  return (
    <ChakraProvider value={defaultSystem}>
      <Box position="relative" width="100%" height="100dvh" minHeight="0" overflow="hidden" bg="#c0e5f5" color="#163e36" fontFamily="Arial, sans-serif">
        <canvas ref={canvasRef} tabIndex={0} aria-label="3D golf course. On touch screens use Shot to start, set power, and strike. A and D aim; Up/Down switch clubs; V switches target view. Space three times to set power, accuracy, and shoot. Drag to orbit, scroll to zoom."
          onPointerDown={() => canvasRef.current?.focus()}
          style={{ display: 'block', width: '100%', height: '100%', outline: 'none', touchAction: 'none' }} />
        <GameHUD aimControls={{ ready,
          onStart: direction => engineRef.current?.startAim(direction),
          onStop: () => engineRef.current?.stopAim(),
          onNudge: direction => engineRef.current?.nudgeAim(direction),
          onReset: () => engineRef.current?.resetAim(),
          onFocusCourse: () => engineRef.current?.focusCourse(),
          onCameraToggle: () => engineRef.current?.toggleCamera(),
          onPreview: () => engineRef.current?.previewLanding(),
          onShot: () => engineRef.current?.pressShot(),
          onClubUp: () => { engineRef.current?.cycleClub(-1); engineRef.current?.focusCourse(); },
          onClubDown: () => { engineRef.current?.cycleClub(1); engineRef.current?.focusCourse(); },
          onClubAuto: () => { engineRef.current?.setClub('auto'); engineRef.current?.focusCourse(); },
        }} snapshot={snapshot} ready={ready} onReset={() => engineRef.current?.reset()}
          soundEnabled={snapshot.soundEnabled ?? true} onSoundToggle={() => {
            soundPreference.current = !(snapshot.soundEnabled ?? true);
            engineRef.current?.setSoundEnabled(soundPreference.current);
          }}
          onCharacterMode={mode => {
            if (engineRef.current?.setCharacterMode(mode)) characterPreference.current = mode;
            engineRef.current?.focusCourse();
          }}
          gaugeCursorRef={gaugeCursorRef} gaugeFillRef={gaugeFillRef}
          onSpinChange={(axis, value) => engineRef.current?.setSpin(axis, value)}
          onWindToggle={() => engineRef.current?.setWindEnabled(!snapshot.wind.enabled)}
          collisionDebugEnabled={collisionDebugEnabled} onCollisionDebugToggle={() => {
            const enabled = !collisionDebugEnabled;
            collisionPreference.current = enabled; setCollisionDebugEnabled(enabled); engineRef.current?.setCollisionDebug(enabled);
            canvasRef.current?.focus();
          }}
          debugEnabled={debugEnabled} onDebugToggle={() => {
            const enabled = !debugEnabled;
            debugPreference.current = enabled; setDebugEnabled(enabled); engineRef.current?.setDebug(enabled);
            canvasRef.current?.focus();
          }} />
        {(debugEnabled || collisionDebugEnabled) && <DebugOverlay stats={debugStats} collisionDebugEnabled={collisionDebugEnabled} />}
        {(!ready || error) && <Box position="absolute" inset="0" display="grid" placeItems="center" bg="#d9f1ec" zIndex="3">
          <Box textAlign="center" p="8"><Text fontSize="2xl" fontWeight="bold">{error ? 'Course unavailable' : 'Preparing the fairway…'}</Text>
            <Text mt="3" role={error ? 'alert' : 'status'}>{error || 'Loading the 3D practice course'}</Text>
            {error && <Button mt="5" onClick={() => window.location.reload()}>Try again</Button>}
          </Box>
        </Box>}
      </Box>
    </ChakraProvider>
  );
}
