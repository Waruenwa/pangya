import GameClient from '@/components/game/GameClient';

export const metadata = { title: 'Fairway Club | Practice Green', description: 'Play 12 holes across Clover Meadow, Azure Coast, Sakura Highlands and Celestial Isles, or start practice at any hole.' };

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function GamePage() {
  return <GameClient />;
}
