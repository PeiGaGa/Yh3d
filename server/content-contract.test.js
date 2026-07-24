import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);

test('implements the approved freshness-race and six-stage journey content', async () => {
  const [html, app, freshnessCss] = await Promise.all([
    readFile(projectFile('index.html'), 'utf8'),
    readFile(projectFile('app.js'), 'utf8'),
    readFile(projectFile('freshness-responsive.css'), 'utf8'),
    access(projectFile('image/raceWorldMapBase.png')),
    access(projectFile('image/raceWorldMapChinaLit.png')),
  ]);

  for (const obsoleteCopy of ['北京配送时效', '上海配送时效', '深圳配送时效', '96小时', '120小时']) {
    assert.equal(html.includes(obsoleteCopy), false);
  }

  for (const requiredCopy of [
    '欧洲中转模式',
    '跨洋直飞模式',
    '工船直达模式',
    '5—7+天',
    '3—5天',
    '48—72小时',
    '24小时',
    '货源地',
    '国内口岸',
    '消费市场',
    '布鲁塞尔',
    '阿姆斯特丹',
    '法罗群岛',
    '挪威',
    '智利',
    '澳大利亚',
    '加拿大',
    '「苏海1号」',
  ]) {
    assert.equal(html.includes(requiredCopy), true);
  }

  assert.match(app, /const freshnessDesignSize = Object\.freeze\(\{ width: 1920, height: 1080 \}\)/);
  assert.match(freshnessCss, /transform:\s*translate\(-50%, -50%\) scale\(var\(--freshness-scale\)\)/);
  assert.match(freshnessCss, /\.race-map-surface\s*\{[\s\S]*?background:\s*transparent;[\s\S]*?border:\s*0;/);
  assert.match(freshnessCss, /\.race-map-china-lit\.china-lit-vessel\s*\{[\s\S]*?border:\s*0;/);
  assert.equal((html.match(/class="route-flight-head"/g) || []).length, 8);
  assert.equal((html.match(/class="route-flight-motion"/g) || []).length, 8);
  assert.equal((html.match(/stop-color="#ffffff"/g) || []).length, 8);
  assert.equal(/stop-color="#(?:2aa9ff|20ec8b|ff9324)"/.test(html), false);
  assert.match(freshnessCss, /animation:\s*freshness-flight-head var\(--route-duration, 3s\) linear var\(--route-delay\) forwards/);
  assert.match(app, /function startRaceFlightMotions\(\)/);
  for (const realWorldMarkerPosition of [
    'translate(511 53)',
    'translate(573 52)',
    'translate(188 94)',
    'translate(306 341)',
    'translate(846 326)',
    'translate(840 145)',
    'translate(550 94)',
    'translate(535 110)',
  ]) {
    assert.equal(html.includes(realWorldMarkerPosition), true);
  }
  assert.equal((html.match(/data-journey-stage=/g) || []).length, 6);
  assert.match(
    app,
    /const journeyOrder = \['egg', 'grow', 'smolt', 'vessel', 'harvest', 'distribution'\]/,
  );
});
