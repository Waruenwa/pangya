// Shared world-space dimensions for the decorative meshes and their interaction volumes.
export function treeParts(tree, terrain) {
  const { x, z } = tree.position, { size, side, shrub } = tree.visual;
  const ground = terrain.heightAt(x, z);
  const cluster = Number(tree.id.replace(/\D/g, ''));
  const branches = Array.from({ length: 3 }, (_, i) => {
    const angle = i * Math.PI * 2 / 3 + x;
    const delta = { x: Math.cos(angle) * 1.9 * size, y: 2 * size, z: Math.sin(angle) * 1.7 * size };
    const height = Math.hypot(delta.x, delta.y, delta.z);
    return {
      id: `${tree.id}/branch_${i}`, type: 'branch', shape: 'capsule', collisionEnabled: true,
      position: { x: x + delta.x / 2, y: ground + 2.3 * size + delta.y / 2, z: z + delta.z / 2 },
      axis: { x: delta.x / height, y: delta.y / height, z: delta.z / height },
      height, radius: .105 * size, taperedRadius: .14 * size, restitution: .32, friction: .48,
    };
  });
  const leaves = Array.from({ length: 7 }, (_, i) => {
    const angle = i * 2.4 + x * .2, outer = i < 5;
    const spread = (outer ? 1.32 + i % 3 * .24 : i === 5 ? .32 : .74) * size;
    const lift = outer ? 3.78 + i % 3 * .43 : i === 5 ? 5.38 : 4.96;
    const width = (outer ? 1.40 + (i + cluster) % 3 * .18 : 1.48) * size;
    const hues = cluster % 3 !== 1 ? ['#e08caa', '#f2a9bc', '#ffc9cf'] : ['#428052', '#5a9e53', '#82ad59'];
    return {
      id: `${tree.id}/leaves_${i}`, type: 'leaves', position: {
        x: x + Math.cos(angle) * spread, y: ground + lift * size, z: z + Math.sin(angle) * spread,
      },
      scale: { x: width, y: size * (outer ? 1.23 : 1.34), z: width * .91 },
      // Painted canopies are faceted and displaced. Stay inside their silhouette.
      volumeScale: .72, density: (outer ? .21 : .32) + (i + cluster) % 3 * .035,
      segments: outer ? 3 : 4, color: hues[(i + cluster) % hues.length],
    };
  });
  const shrubs = [];
  if (shrub) {
    const sx = x + side * 3, sz = z + 2, sy = terrain.heightAt(sx, sz);
    for (const [dx, dz, lift, width, color] of [
      [0, .08, .63, 1.18, '#5d9847'], [-.76, .23, .41, .88, '#477c49'],
      [.65, -.31, .49, .88, '#79a450'],
    ]) {
      shrubs.push({
        id: `${tree.id}/shrub_${shrubs.length}`, type: 'shrub',
        position: { x: sx + dx * size, y: sy + lift * size, z: sz + dz * size },
        scale: { x: width * size, y: .65 * size, z: width * size * .76 },
        volumeScale: .86, density: .60 + lift * .22, segments: 3, color,
      });
    }
  }
  return { branches, volumes: [...leaves, ...shrubs] };
}
