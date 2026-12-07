import GameClient from '@/components/game/GameClient';

export const metadata = { title: 'Fairway Club | Practice Green', description: 'A colourful one-hole 3D golf practice game.' };

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function GamePage() {
  return <GameClient />;
}
