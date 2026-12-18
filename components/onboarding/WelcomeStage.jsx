'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

export default function WelcomeStage() {
  const canvas = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let cancelled = false;
    let stage;
    import('./welcomeScene').then(({ createWelcomeScene }) => {
      if (cancelled) return;
      stage = createWelcomeScene(canvas.current);
      stage.ready.then(() => {
        if (!cancelled) setStatus('ready');
      }).catch(error => {
        if (!cancelled) {
          console.error('Welcome scene unavailable:', error);
          setStatus('unavailable');
        }
      });
    }).catch(error => {
      if (!cancelled) {
        console.error('Welcome scene unavailable:', error);
        setStatus('unavailable');
      }
    });
    return () => {
      cancelled = true;
      stage?.dispose();
    };
  }, []);

  return (
    <div className="welcome-stage" data-scene-status={status}>
      <canvas ref={canvas} className="welcome-stage__canvas" aria-label="ROI golfer on the Crystal Lake course" />
      {status === 'loading' && <span className="welcome-stage__status" role="status">Preparing the fairway…</span>}
      {status === 'unavailable' && (
        <div className="welcome-stage__fallback">
          <Image src="/assets/characters/roi-portrait.png" alt="ROI" width={250} height={250} unoptimized />
          <span role="status">3D preview unavailable</span>
        </div>
      )}
    </div>
  );
}
