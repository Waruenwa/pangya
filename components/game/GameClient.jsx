'use client';

import dynamic from 'next/dynamic';
import { preload } from 'react-dom';
import { gamePerfect, samples } from '@/game/audio/AudioBank';

// The game is entirely interactive. Keep Chakra/Emotion and WebGL together on
// the client to avoid Turbopack's Emotion style-tag hydration mismatch.
const GameCanvas = dynamic(() => import('./GameCanvas'), {
  ssr: false,
  loading: () => (
    <div role="status" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#d9f1ec', color: '#163e36' }}>
      Loading the practice course…
    </div>
  ),
});

export default function GameClient(props) {
  preload(samples[gamePerfect], { as: 'fetch', crossOrigin: 'anonymous' });
  return <GameCanvas {...props} />;
}
