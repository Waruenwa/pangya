'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export async function onlineRequest(path, { body, signal } = {}) {
  const response = await fetch('/api/' + path, {
    signal,
    cache: 'no-store',
    ...(body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(data.error), { status: response.status });
  }
  return data;
}

export function useRoomData(code) {
  const router = useRouter();
  const [state, setState] = useState({});
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    async function poll() {
      try {
        const query = code ? '?code=' + encodeURIComponent(code) : '';
        const data = await onlineRequest('rooms' + query, { signal });
        if (!signal.aborted) setState({ data });
      } catch (error) {
        if (signal.aborted) return;
        if (error.status === 401) {
          router.replace(code ? '/login?room=' + encodeURIComponent(code) : '/login');
          return;
        }
        setState(previous => ({
          data: [403, 404].includes(error.status) ? undefined : previous.data,
          error: error.status ? error.message : 'เชื่อมต่อกับห้องไม่ได้ กำลังลองใหม่…',
          status: error.status,
        }));
        if ([403, 404].includes(error.status)) return;
      }
      if (!signal.aborted) timer = setTimeout(poll, 1800);
    }
    poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [code, revision, router]);
  return { ...state, refresh };
}
