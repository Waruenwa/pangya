import { Suspense } from 'react';
import Room from '@/components/online/Room';
import OnlineShell from '@/components/online/OnlineShell';

export const metadata = { title: 'ห้องแข่งขัน | Fairway Club' };
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

async function RoomContent({ params }) {
  const { code } = await params;
  return <Room key={code} code={code.toUpperCase()} />;
}

export default function RoomPage({ params }) {
  return (
    <Suspense fallback={<OnlineShell><p role="status">กำลังเปิดห้อง…</p></OnlineShell>}>
      <RoomContent params={params} />
    </Suspense>
  );
}
