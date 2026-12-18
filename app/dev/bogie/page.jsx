'use client';

import { useEffect, useRef, useState } from 'react';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { BogieView } from '../../../game/scenes/BogieView.js';

const modes = {idle:'ยืน', run:'วิ่ง', jump:'กระโดด', fly:'บิน', cheer:'ดีใจ', sad:'เสียใจ'};

export default function BogiePreview() {
  const canvas = useRef(null);
  const motion = useRef('idle');
  const [mode, setMode] = useState('idle');
  const [status, setStatus] = useState('กำลังโหลด…');
  useEffect(() => {
    const engine = new Engine(canvas.current, true, {}, true);
    const scene = new Scene(engine);
    scene.clearColor.set(0,0,0,0);
    const camera = new ArcRotateCamera('orbit', 1.31,1.41,6.4,new Vector3(0,1.72,0),scene);
    camera.attachControl(canvas.current, true);
    camera.lowerRadiusLimit = 4;
    camera.upperRadiusLimit = 11;
    camera.wheelDeltaPercentage = .01;
    const fill = new HemisphericLight('sky',Vector3.Up(),scene);
    fill.groundColor.set(.79,.72,.67);
    fill.intensity = .82;
    const key = new DirectionalLight('key',new Vector3(.55,-1,-.6),scene);
    key.intensity = .32;
    const bogie = new BogieView(scene);
    bogie.ready.then(ok => { if (!scene.isDisposed) setStatus(ok ? '' : 'โหลด Bogie ไม่สำเร็จ'); });
    const resize = () => {
      engine.resize();
      camera.radius = Math.max(6.4,4.5*engine.getRenderHeight()/engine.getRenderWidth());
    };
    resize();
    window.addEventListener('resize',resize);
    engine.runRenderLoop(() => {
      bogie.pose(Math.min(.05,engine.getDeltaTime()/1000),motion.current);
      scene.render();
    });
    return () => {
      window.removeEventListener('resize',resize);
      bogie.dispose();
      engine.dispose();
    };
  }, []);
  return <main className="relative h-dvh overflow-hidden text-teal-950" style={{background:'radial-gradient(ellipse at 50% 46%, #fffdf3, #cbece0)'}}>
    <header className="absolute left-6 top-6 pointer-events-none">
      <p className="text-xs tracking-[.3em] font-bold">CADDIE · 01</p>
      <h1 className="text-4xl font-black tracking-tight text-teal-800">BOGIE</h1>
    </header>
    <canvas ref={canvas} aria-label="Bogie 3D" className="w-full h-full touch-none outline-none cursor-grab active:cursor-grabbing"/>
    <div className="absolute inset-x-0 bottom-5 text-center pointer-events-none">
      <p role="status" className="mb-2 text-sm">{status || 'ลากเพื่อหมุน · เลื่อนหรือจีบเพื่อซูม'}</p>
      <div className="inline-flex bg-white/80 p-1 rounded-full shadow-md pointer-events-auto">
        {Object.entries(modes).map(([id,label]) => <button key={id} aria-pressed={mode===id}
          className="cursor-pointer rounded-full px-2 sm:px-5 py-2 text-sm font-bold aria-pressed:bg-teal-800 aria-pressed:text-white"
          onClick={() => {motion.current=id; setMode(id);}}>{label}</button>)}
      </div>
    </div>
  </main>;
}
