'use client';

import dynamic from 'next/dynamic';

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

export default function GameClient() {
  return <GameCanvas />;
}
