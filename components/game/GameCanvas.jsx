'use client';

import { useEffect, useRef, useState } from 'react';
import { ChakraProvider, defaultSystem, Box, Button, Text } from '@chakra-ui/react';
import GameHUD from './GameHUD';
import DebugOverlay from './DebugOverlay';
import { GAME_CONFIG } from '@/game/config/gameConfig';
import { BEAM_MODES } from '@/game/course/holeBeamData';
import { GolfGame } from '@/game/core/GolfGame';
import { mountGame } from '@/game/core/mountGame';

const MODERN_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Sukhumvit Set", "Thonburi", "Segoe UI", system-ui, sans-serif';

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
        setReady(false);
        setError('');
        return import('@/game/core/GameEngine');
      },
      create: ({ GameEngine }) => {
        const mode = new URLSearchParams(window.location.search).get('beam')?.toUpperCase();
        const config = BEAM_MODES.includes(mode) ? {
          ...GAME_CONFIG, cup: { ...GAME_CONFIG.cup, beam: { ...GAME_CONFIG.cup.beam, mode } },
        } : GAME_CONFIG;
        engineRef.current = new GameEngine(
          canvasRef.current,
          setSnapshot,
          setDebugStats,
          undefined,
          (position, powerPosition, perfectPosition) => {
            // Drive only two styles from the existing render loop. React HUD
            // snapshots stay at 30 Hz; timing markers follow display refresh.
            if (gaugeCursorRef.current)
              gaugeCursorRef.current.style.left = `clamp(0px, calc(${position * 100}% - 2px), calc(100% - 4px))`;
            if (gaugeFillRef.current)
              gaugeFillRef.current.style.width = `${Math.max(0, powerPosition - perfectPosition) * 100}%`;
          },
          config,
        );
        // Next Activity boundaries preserve UI state while disconnecting effects.
        // Reapply preferences to this engine, rather than retaining disposed GPU resources.
        engineRef.current.setSoundEnabled(soundPreference.current);
        engineRef.current.setDebug(debugPreference.current);
        engineRef.current.setCollisionDebug(collisionPreference.current);
        engineRef.current.setCharacterMode(characterPreference.current);
        setDebugStats(null);
        return engineRef.current;
      },
      onReady: () => {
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
  }, []);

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
          aria-label="3D golf course. On touch screens use Shot to start, set power, and strike. A and D aim; Up/Down switch clubs; V switches target view. Space three times to set power, accuracy, and shoot. Drag to orbit, scroll to zoom."
          onPointerDown={() => canvasRef.current?.focus()}
          style={{ display: 'block', width: '100%', height: '100%', outline: 'none', touchAction: 'none' }}
        />
        <GameHUD
          aimControls={{
            ready,
            onStart: direction => engineRef.current?.startAim(direction),
            onStop: () => engineRef.current?.stopAim(),
            onNudge: direction => engineRef.current?.nudgeAim(direction),
            onReset: () => engineRef.current?.resetAim(),
            onFocusCourse: () => engineRef.current?.focusCourse(),
            onCameraToggle: () => engineRef.current?.toggleCamera(),
            onPreview: () => engineRef.current?.previewLanding(),
            onShot: () => {
              if (engineRef.current?.camera?.mode === 'landing') {
                engineRef.current.previewLanding();
                return;
              }
              engineRef.current?.pressShot();
            },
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
          soundEnabled={snapshot.soundEnabled ?? true}
          onSoundToggle={() => {
            soundPreference.current = !(snapshot.soundEnabled ?? true);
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
