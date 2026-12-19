import { Suspense } from 'react';
import MatchLoading from '@/components/multiplayer/MatchLoading';

export const metadata = { title: 'Fairway Club | Match Loading' };

export default function MatchPage() {
  return (
    <Suspense fallback={<main>Connecting to tournament…</main>}>
      <MatchLoading />
    </Suspense>
  );
}
