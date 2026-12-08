'use client';

import { useEffect, useRef, useState } from 'react';
import { CLUB_VISUALS } from '@/game/config/clubVisuals';

function PreviewCanvas({ visual }) {
  const canvas = useRef(null);
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    let cancelled = false;
    let preview;
    let observer;
    import('@/game/scenes/ClubPreview')
      .then(({ createClubPreview }) => {
        if (cancelled) return;
        preview = createClubPreview(canvas.current, visual);
        observer = new ResizeObserver(() => preview.resize());
        observer.observe(canvas.current);
        preview.ready.then(result => {
          if (!cancelled) setStatus(result);
        });
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable');
      });
    return () => {
      cancelled = true;
      observer?.disconnect();
      preview?.dispose();
    };
  }, [visual]);

  return (
    <div>
      <canvas
        ref={canvas}
        aria-label="Azure Comet club mockup preview"
        style={{
          width: '100%',
          height: '160px',
          display: status === 'unavailable' ? 'none' : 'block',
          borderRadius: '12px',
          background: 'rgba(6, 18, 34, 0.5)',
        }}
      />
      <div className="fgHud-settingsSub" role="status" aria-label="Club preview status" style={{ marginTop: 6 }}>
        {status === 'loading'
          ? 'Loading club mockup…'
          : status === 'ready'
            ? visual.name
            : 'Mockup unavailable · gameplay remains active'}
      </div>
    </div>
  );
}

export default function ClubPreview({ visualId }) {
  const [open, setOpen] = useState(false);
  const visual = CLUB_VISUALS[visualId];
  return (
    <div style={{ marginTop: 10, pointerEvents: 'auto' }}>
      <button
        type="button"
        className="fgHud-button"
        style={{ width: '100%' }}
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
      >
        {open ? 'Hide club mockup' : 'Preview club mockup'}
      </button>
      {open && (
        <div className="fgHud-clubPreviewBox">
          {visual ? (
            <PreviewCanvas visual={visual} />
          ) : (
            <div className="fgHud-settingsSub">Mockup unavailable · gameplay remains active</div>
          )}
          <div className="fgHud-settingsSub" style={{ marginTop: 4 }}>
            Shared driver placeholder for all clubs.
          </div>
        </div>
      )}
    </div>
  );
}
