import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);

test('implements the approved freshness-race and six-stage journey content', async () => {
  const [html, app] = await Promise.all([
    readFile(projectFile('index.html'), 'utf8'),
    readFile(projectFile('app.js'), 'utf8'),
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
  ]) {
    assert.equal(html.includes(requiredCopy), true);
  }

  assert.equal((html.match(/data-journey-stage=/g) || []).length, 6);
  assert.match(
    app,
    /const journeyOrder = \['egg', 'grow', 'smolt', 'vessel', 'harvest', 'distribution'\]/,
  );
});
