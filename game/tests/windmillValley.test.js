import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { TEST_ROUND } from '../course/testRound.js';
import { createGolfScene } from '../scenes/GolfScene.js';

test('only the opening hole has moving valley sails, independent of the collision meshes', () => {
  const engine = new NullEngine();
  engine.getDeltaTime = () => 16;
  try {
    for (const [index, config] of TEST_ROUND.entries()) {
      const { scene } = createGolfScene(engine, config);
      try {
        assert.equal(scene.getMeshByName('valley-tee-markers'), null);
        assert.equal(scene.getMeshByName('tee-pearl'), null);
        {
          // Match the unsimulated scene baseline, before async golfer/club loads.
          const triangles = scene.meshes.reduce((sum, m) => sum + m.getTotalIndices() / 3, 0);
          assert.ok(triangles < (index === 0 ? 90000 : 95000), config.courseName + ' exceeded mobile budget: ' + triangles);
          const hills = scene.getMeshByName(config.courseId === 'azure-coast' ? 'azure-coast' : 'layered-mountain-ridges');
          assert.equal(hills.isPickable, false);
          assert.ok(hills.getVerticesData('normal').every(Number.isFinite));
        }
        const sails = scene.meshes.filter((mesh) => mesh.name === 'windmill-sails');
        assert.equal(sails.length, index === 0 ? 1 : 0);
        const leaves = scene.getMeshByName('valley-leaf-cards');
        assert.ok(leaves);
        assert.equal(leaves.isPickable, false);
        assert.ok(leaves.material.diffuseTexture.hasAlpha);
        assert.ok(leaves.getVerticesData('position').every(Number.isFinite));
        assert.equal(leaves.getVerticesData('uv').length, leaves.getTotalVertices() * 2);

        const angles = sails.map((mesh) => mesh.rotation.z);
        scene.onBeforeRenderObservable.notifyObservers(scene);
        for (const [i, mesh] of sails.entries()) {
          assert.ok(mesh.position.z > config.hazards.boundary.maxZ);
          assert.equal(mesh.isPickable, false);
          assert.ok(mesh.rotation.z < angles[i]);
          assert.ok(mesh.getVerticesData('position').every(Number.isFinite));
        }
      } finally {
        scene.dispose();
      }
    }
  } finally {
    engine.dispose();
  }
});
