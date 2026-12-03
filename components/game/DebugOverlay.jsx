import { Box, Text } from '@chakra-ui/react';

export default function DebugOverlay({ stats, collisionDebugEnabled }) {
  return <Box position="absolute" top="110px" left="5" maxWidth="calc(100% - 40px)" maxHeight="calc(100dvh - 280px)" overflowY="auto" pointerEvents="auto" bg="#102d2ee8" color="#d4ffdd"
    borderRadius="lg" p="3" fontSize="xs" fontFamily="monospace" aria-label="Rendering performance">
    <Text fontWeight="bold">RENDER DEBUG</Text>
    {stats ? <>
      <Text>{stats.fps.toFixed(1)} FPS · {stats.frameMs.toFixed(2)} ms/frame</Text>
      <Text>CPU render: {stats.renderMs.toFixed(2)} ms</Text>
      <Text>Draw calls: {stats.drawCalls} · Active meshes: {stats.meshes}</Text>
      <Text>Active triangles: {Math.round(stats.triangles).toLocaleString('en-US')}</Text>
      <Text>Render loops: {stats.loops} · Physics: 120 Hz</Text>
      <Text>CCD: {(stats.collisionMs ?? 0).toFixed(3)} ms/frame · Colliders: {stats.colliders ?? 0}</Text>
      {stats.terrain && <>
        <Text>TERRAIN | {stats.terrain.surface} | {stats.terrain.motion}</Text>
        <Text>Height: {stats.terrain.height.toFixed(3)} m | Slope: {stats.terrain.slope.toFixed(2)} deg</Text>
        <Text>Contact: {Object.values(stats.terrain.contact.point).map(v => v.toFixed(2)).join(', ')}</Text>
        <Text>Normal: {Object.values(stats.terrain.contact.normal).map(v => v.toFixed(3)).join(', ')}</Text>
        <Text>Cyan: normal | Gold: downhill direction</Text>
      </>}
      {stats.surfacePhysics && <>
        <Text>PHYSICS v4 | Lie: {stats.surfacePhysics.lie.surface}</Text>
        <Text>Resistance: {stats.surfacePhysics.material.rolling.toFixed(2)}x | Spin decay: {stats.surfacePhysics.material.spinDecay.toFixed(2)}x</Text>
        <Text>Active spin V/H: {stats.surfacePhysics.spin.vertical.toFixed(3)} / {stats.surfacePhysics.spin.horizontal.toFixed(3)}</Text>
        <Text>Spin energy: {stats.surfacePhysics.spinEnergy.toFixed(3)} m2/s2</Text>
      </>}
      {stats.hazard && <>
        <Text>HAZARD CCD {stats.hazard.processingMs.toFixed(3)} ms | Shot {stats.hazard.shotId}</Text>
        <Text>Rule: {stats.hazard.state?.ruleId ?? 'none'} | {stats.hazard.state?.phase ?? 'READY'}</Text>
      </>}
      {stats.hole && <>
        <Text>CUP | {stats.hole.state} | {stats.hole.speed.toFixed(2)} m/s</Text>
        <Text>Radius {stats.hole.data.radius.toFixed(3)} | Depth {stats.hole.data.depth.toFixed(2)} | Lip {stats.hole.data.lipWidth.toFixed(3)} m</Text>
        <Text>Flagstick {stats.hole.data.flagstickEnabled ? 'ON' : 'OFF'} | Hole CCD {stats.hole.processingMs.toFixed(3)} ms/frame</Text>
        <Text>Last cup contact: {stats.hole.last?.type ?? 'none'} | Count {stats.hole.count}</Text>
        {stats.hole.last && <>
          <Text>Cup point: {Object.values(stats.hole.last.point).map(v => v.toFixed(3)).join(', ')}</Text>
          <Text>Cup normal: {Object.values(stats.hole.last.normal).map(v => v.toFixed(3)).join(', ')}</Text>
        </>}
      </>}
      {collisionDebugEnabled && <>
        <Text>COLLISION DEBUG · Count: {stats.collisionCount}</Text>
        <Text>Sphere: rock · Capsule: tree · Box: wall</Text>
        <Text>Last: {stats.lastCollision ? `${stats.lastCollision.id} (${stats.lastCollision.shape})` : 'none'}</Text>
        {stats.lastCollision && <>
          <Text>Point: {Object.values(stats.lastCollision.point).map(v => v.toFixed(2)).join(', ')}</Text>
          <Text>Normal: {Object.values(stats.lastCollision.normal).map(v => v.toFixed(2)).join(', ')}</Text>
        </>}
        <Text>Iteration limit hits: {stats.iterationLimitHits}</Text>
      </>}
    </> : <Text>Sampling frames…</Text>}
    <Text mt="1" opacity="0.7">250 ms samples · CPU timing, not GPU timing</Text>
  </Box>;
}
