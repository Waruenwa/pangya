import { Suspense } from 'react';
import TournamentGame from '@/components/multiplayer/TournamentGame';

export const metadata = { title: 'Fairway Club | Tournament' };
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function TournamentPage() {
  return <Suspense fallback={<main>Connecting to tournament…</main>}><TournamentGame /></Suspense>;
}
