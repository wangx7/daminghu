import assert from 'node:assert/strict';
import test from 'node:test';
import { FIREWORK_TOOLS, FIREWORK_TOOL_MAP, ROOFTOP_VIEWPOINTS } from '../packages/shared/src/index.ts';
import { ChaoranFireworksShow } from '../packages/engine-core/src/chaoranFireworks.ts';
import { HandheldFireworksSystem, createFireworkToolMesh } from '../packages/engine-core/src/handheldFireworks.ts';
import { OverheadChatBubble } from '../packages/engine-core/src/overheadChatBubble.ts';
import * as THREE from 'three';

test('Phase 1 social & fireworks: 4 handheld tools, shared GPU burst pipeline, rooftop viewpoints, and 3D overhead chat bubble stack', () => {
  assert.equal(FIREWORK_TOOLS.length, 4);
  for (const fw of FIREWORK_TOOLS) {
    assert.equal(FIREWORK_TOOL_MAP[fw.id].name, fw.name);
    const mesh = createFireworkToolMesh(fw.id);
    assert.ok(mesh.getObjectByName('tipAnchor'), `Firework tool ${fw.id} should provide tipAnchor`);
  }
  assert.ok(ROOFTOP_VIEWPOINTS.length >= 4);

  const scene = new THREE.Scene();
  const show = new ChaoranFireworksShow(scene, null);
  const handheld = new HandheldFireworksSystem(scene, show);
  assert.equal(show.hasActiveFx(), false);

  handheld.cast('gatling', 0, 12, 0, 0, 0.4, 1, 1, false);
  handheld.cast('mortar', 0, 12, 0, 0, 0.8, 1, 2, false);
  handheld.cast('sparkler', 0, 12, 0, 0, 1, 0, 3, false);
  handheld.cast('fountain', 0, 12, 0, 0, 1, 0, 4, false);
  assert.equal(show.hasActiveFx(), true, 'Handheld fireworks must activate shared particle pipeline even when Chaoran show is off');
  assert.equal(handheld.getActiveFountainCount(), 1);

  for (let i = 0; i < 20; i++) {
    handheld.emitSparklerTrail(0, 13, 0, 0.04, false);
    handheld.update(0.05, 0, 0);
    show.update(0.05);
  }
  handheld.dispose();
  show.dispose();

  // 头顶 3D 冒泡聊天气泡：支持 2 条堆叠、36 字截断、弹出上浮与超时自动消散
  const bubble = new OverheadChatBubble();
  bubble.push('  在超然楼顶看大明湖夜景放加特林烟花太爽啦！  ', 5.0);
  bubble.push('第二句冒泡测试', 5.0);
  bubble.push('第三句覆盖最旧', 5.0);
  assert.equal(bubble.getActiveMessages().length, 2);
  assert.equal(bubble.getActiveMessages()[0], '第三句覆盖最旧');
  bubble.update(0.1);
  assert.equal(bubble.sprite.visible, true);
  for (let i = 0; i < 110; i++) bubble.update(0.05);
  assert.equal(bubble.getActiveMessages().length, 0);
  assert.equal(bubble.sprite.visible, false);
  bubble.dispose();
});
