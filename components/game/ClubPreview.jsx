'use client';
import { useEffect, useRef, useState } from 'react';
import { Box, Button, Text } from '@chakra-ui/react';
import { CLUB_VISUALS } from '@/game/config/clubVisuals';

function PreviewCanvas({ visual }) {
  const canvas = useRef(null), [status, setStatus] = useState('loading');
  useEffect(() => {
    let cancelled = false, preview, observer;
    import('@/game/scenes/ClubPreview').then(({ createClubPreview }) => {
      if (cancelled) return;
      preview = createClubPreview(canvas.current, visual);
      observer = new ResizeObserver(() => preview.resize()); observer.observe(canvas.current);
      preview.ready.then(result => { if (!cancelled) setStatus(result); });
    }).catch(() => { if (!cancelled) setStatus('unavailable'); });
    return () => { cancelled = true; observer?.disconnect(); preview?.dispose(); };
  }, [visual]);
  return <Box>
    <canvas ref={canvas} aria-label="Azure Comet club mockup preview" style={{ width: '100%', height: '180px', display: status === 'unavailable' ? 'none' : 'block', borderRadius: '8px' }} />
    <Text fontSize="xs" role="status" aria-label="Club preview status">
      {status === 'loading' ? 'Loading club mockup…' : status === 'ready' ? visual.name : 'Mockup unavailable · gameplay remains active'}
    </Text>
  </Box>;
}
export default function ClubPreview({ visualId }) {
  const [open, setOpen] = useState(false), visual = CLUB_VISUALS[visualId];
  return <Box mt="2" pointerEvents="auto">
    <Button size="xs" onClick={() => setOpen(value => !value)} aria-expanded={open}>Preview club mockup</Button>
    {open && <Box mt="2" maxWidth="265px" p="3" bg="#e9f2ee" borderRadius="xl">
      {visual ? <PreviewCanvas visual={visual} /> : <Text fontSize="xs">Mockup unavailable · gameplay remains active</Text>}
      <Text fontSize="10px" mt="1">Shared driver placeholder for all clubs.</Text>
    </Box>}
  </Box>;
}
