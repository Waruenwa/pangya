import { Box, Button, Flex, Text } from '@chakra-ui/react';

const valueText = value => `${value > 0 ? '+' : ''}${Math.round(value * 100)}%`;

function SpinControl({ label, axis, value, disabled, onChange, max }) {
  return <Flex align="center" justify="space-between" gap="2" mt="2">
    <Text fontSize="xs" minWidth="65px">{label}</Text>
    <Button size="xs" aria-label={`Decrease ${label}`} onClick={() => onChange(axis, Math.round((value - 0.1) * 10) / 10)}
      disabled={disabled || value <= -max}>−</Button>
    <Text fontSize="xs" fontWeight="bold" width="42px" textAlign="center">{valueText(value)}</Text>
    <Button size="xs" aria-label={`Increase ${label}`} onClick={() => onChange(axis, Math.round((value + 0.1) * 10) / 10)}
      disabled={disabled || value >= max}>+</Button>
  </Flex>;
}

export default function ShotControls({ snapshot: s, ready, onSpinChange, onWindToggle, spinOnly = false }) {
  const locked = !ready || s.controlsLocked;
  const direction = ((s.wind.direction * 180 / Math.PI) % 360 + 360) % 360;
  const vertical = s.spin.vertical === 0 ? 'Neutral' : s.spin.vertical > 0 ? 'Topspin' : 'Backspin';
  const horizontal = s.spin.horizontal === 0 ? 'Straight' : s.spin.horizontal > 0 ? 'Right curve' : 'Left curve';
  return <Box pointerEvents="auto" color="#163e36" bg="#fffffff2" p="4" borderRadius="xl" width="100%">
    {!spinOnly&&<><Flex justify="space-between" align="center" gap="3">
      <Box><Text fontSize="10px" fontWeight="bold" letterSpacing="0.12em">WIND · WORLD DIRECTION</Text>
        <Text fontSize="sm" fontWeight="bold">
          <Text as="span" display="inline-block" transform={`rotate(${direction}deg)`} mr="2" aria-hidden="true">↑</Text>
          {s.wind.enabled ? s.wind.speed.toFixed(1) : '0.0'} m/s · {direction.toFixed(0)}°
        </Text>
      </Box>
      <Button size="xs" onClick={onWindToggle} disabled={locked} aria-pressed={s.wind.enabled}>Wind {s.wind.enabled ? 'ON' : 'OFF'}</Button>
    </Flex>
    <Text fontSize="10px" color="#52766d" mt="1">Blows toward: 0° +Z · 90° +X</Text>
    <Flex gap="2" mt="3" align="center" flexWrap="wrap">
      <Text fontSize="xs">Lie: <b>{s.surface.toUpperCase()}</b></Text>
      <Text fontSize="xs" color="#52766d">{s.putting ? 'Putting mode' : 'Approach mode'}</Text>
    </Flex>
    {s.lie && <Box mt="2" fontSize="xs" aria-label="Ball lie details">
      <Text>Slope: {(s.lie.slope * 180 / Math.PI).toFixed(2)}&deg; | {s.lie.settled ? 'Settled lie' : 'Surface below ball'}</Text>
      <Text fontWeight="bold" color={s.lie.powerModifier < 1 ? '#9b4e25' : '#52766d'}>
        Lie power: {Math.round(s.lie.powerModifier * 100)}% | Timing spread: {s.lie.accuracyModifier.toFixed(2)}x
      </Text>
    </Box>}
    </>}
    <SpinControl label="Top / Back" axis="vertical" value={s.spin.vertical} max={s.spinLimit} disabled={locked || s.putting} onChange={onSpinChange} />
    <SpinControl label="Sidespin" axis="horizontal" value={s.spin.horizontal} max={s.spinLimit} disabled={locked || s.putting} onChange={onSpinChange} />
    <Text mt="2" fontSize="10px" color="#52766d">{s.putting ? 'Putter uses zero spin.' : `${vertical} · ${horizontal}`}</Text>
    {locked && <Text mt="1" fontSize="10px" color="#52766d">Settings lock when the gauge starts.</Text>}
  </Box>;
}
