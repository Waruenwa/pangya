'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { onlineRequest } from './onlineClient';
import StarterKit from './StarterKit';

export default function GuestLogin() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function signIn() {
    setPending(true);
    setError('');
    try {
      await onlineRequest('guest', { body: {} });
      const room = new URLSearchParams(window.location.search).get('room');
      router.replace(room && /^[A-Z2-9]{6}$/.test(room) ? '/room/' + room : '/lobby');
    } catch {
      setError('เข้าเล่นไม่ได้ กรุณาลองอีกครั้ง');
      setPending(false);
    }
  }

  return (
    <section className="online-panel">
      <h1>เข้าเล่นแบบ Guest</h1>
      <p>เริ่มเล่นได้ทันทีด้วย ROI พร้อมลูกกอล์ฟและชุดไม้ครบ 14 อัน</p>
      <StarterKit />
      <button className="online-button" disabled={pending} onClick={signIn}>
        {pending ? 'กำลังเข้าเกม…' : 'เข้าเล่นแบบ Guest'} <span aria-hidden="true">↗</span>
      </button>
      {error && <p className="online-error" role="alert">{error}</p>}
    </section>
  );
}
