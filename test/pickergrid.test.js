// _picker_data の対応表（pickerGrid・v3.41 名前の見出し）の試験: ~/.local/node/bin/node test/pickergrid.test.js
const harness = require('./harness');
let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('✖ ' + msg); } };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const GRID = { pointNames: { A901: 'A北1', A1: 'A1' }, axisOrder: { cols: ['A'], rows: ['901', '1'] }, rowNames: { '901': '北1' }, colNames: {} };
// picker の書き方：A1＝印、A2＝meta、A3〜＝JSON を分けた文字列
const pdTab = (obj, opts) => {
  opts = opts || {};
  const json = JSON.stringify(obj);
  const n = opts.parts || 3, size = Math.ceil(json.length / n), parts = [];
  for (let i = 0; i < json.length; i += size) parts.push(json.slice(i, i + size));
  const meta = { formatVersion: 1, chunks: opts.metaChunks != null ? opts.metaChunks : parts.length,
                 length: opts.metaLength != null ? opts.metaLength : json.length, savedAt: opts.savedAt || '2026-11-21T11:41:31.984Z' };
  return [[opts.mark || '__PICKER_V1__'], [JSON.stringify(meta)]].concat(parts.map(p => [p]));
};
const build = (tabs) => harness.build({ books: { S1: tabs } });
const book = (h) => h.books.S1;
// その本の getRange が読んだ行の範囲を数える
const spyRanges = (h) => {
  const seen = [];
  const sh = book(h).getSheetByName('_picker_data');
  const orig = sh.getRange.bind(sh);
  sh.getRange = (r, c, nr, nc) => { seen.push([r, nr || 1]); return orig(r, c, nr, nc); };
  return seen;
};

test('grid_reads_chunked', () => {
  const h = build({ '_picker_data': pdTab({ site: { grid: Object.assign({ xSpec: 'A', other: 1 }, GRID) } }) });
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && JSON.stringify(g.pointNames) === JSON.stringify(GRID.pointNames), 'pointNames(' + JSON.stringify(g) + ')');
  ok(JSON.stringify(g.axisOrder) === JSON.stringify(GRID.axisOrder) && g.rowNames['901'] === '北1' && JSON.stringify(g.colNames) === '{}', '並びと名前');
  ok(Object.keys(g).sort().join() === 'axisOrder,colNames,pointNames,rowNames', '返すのは4項目だけ(' + Object.keys(g) + ')');
});
test('grid_cached_by_savedAt', () => {
  const h = build({ '_picker_data': pdTab({ site: { grid: GRID } }) });
  h.ctx.readPickerGrid_(book(h));
  const seen = spyRanges(h);
  const g2 = h.ctx.readPickerGrid_(book(h));
  ok(g2 && g2.pointNames.A901 === 'A北1', '2回目も同じ答え');
  ok(seen.every(([r]) => r <= 2), '2回目は A1〜A2 だけ読む(' + JSON.stringify(seen) + ')');
  // picker が保存し直した（savedAt が変わった・中身も変わった）
  const sh = book(h).getSheetByName('_picker_data');
  const fresh = pdTab({ site: { grid: Object.assign({}, GRID, { pointNames: { A901: 'A北1', A1: 'A1', A2: 'A2' } }) } }, { savedAt: '2026-11-22T00:00:00.000Z' });
  sh.rows = fresh.map(r => r.slice());
  const g3 = h.ctx.readPickerGrid_(book(h));
  ok(g3 && g3.pointNames.A2 === 'A2', 'savedAt が変われば読み直す(' + JSON.stringify(g3) + ')');
});
test('grid_null_cases', () => {
  ok(build({ '件名': [['件名', 'x']] }).ctx.readPickerGrid_(book(build({ '件名': [['件名', 'x']] }))) === null, 'タブ無しは null');
  const h = build({ '_picker_data': pdTab({ site: { grid: { xSpec: 'A-H', ySpec: '1-6' } } }) });
  ok(h.ctx.readPickerGrid_(book(h)) === null, 'pointNames が無ければ null');
  const h2 = build({ '_picker_data': pdTab({ site: {} }) });
  ok(h2.ctx.readPickerGrid_(book(h2)) === null, 'grid が無ければ null');
  const h3 = build({ '_picker_data': pdTab({ site: { grid: GRID } }, { mark: 'OTHER' }) });
  ok(h3.ctx.readPickerGrid_(book(h3)) === null, 'A1 が印でなければ null');
});
test('grid_error_cases', () => {
  const broken = pdTab({ site: { grid: GRID } });
  broken[3][0] = broken[3][0].slice(0, -3);   // 途中が欠けた
  const h = build({ '_picker_data': broken.concat() });
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && typeof g.error === 'string' && g.error, '長さが合わなければ {error}(' + JSON.stringify(g) + ')');
  const h2 = build({ '_picker_data': pdTab({ site: { grid: GRID } }, { metaChunks: 9 }) });
  const g2 = h2.ctx.readPickerGrid_(book(h2));
  ok(g2 && g2.error, 'chunks が足りなければ {error}(' + JSON.stringify(g2) + ')');
  const bad = [['__PICKER_V1__'], [JSON.stringify({ chunks: 1, length: 5, savedAt: 'x' })], ['{abc}']];
  const h3 = build({ '_picker_data': bad });
  const g3 = h3.ctx.readPickerGrid_(book(h3));
  ok(g3 && g3.error, 'JSON が壊れていれば {error}(' + JSON.stringify(g3) + ')');
  const h4 = build({ '_picker_data': [['__PICKER_V1__'], ['meta が壊れている']] });
  const g4 = h4.ctx.readPickerGrid_(book(h4));
  ok(g4 && g4.error, 'meta が読めなければ {error}(' + JSON.stringify(g4) + ')');
});
test('grid_too_big_not_cached', () => {
  const big = {}; for (let i = 0; i < 6000; i++) big['A' + i] = 'ながい地点名の見本' + i;
  const h = build({ '_picker_data': pdTab({ site: { grid: Object.assign({}, GRID, { pointNames: big }) } }, { parts: 8 }) });
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && g.pointNames.A5999, '大きくても返す');
  ok(![...h.cache.keys()].some(k => k.indexOf('lk_grid') === 0), '100KB を超えたら控えない');
});
test('answers_carry_pickerGrid', () => {
  const h = build({ '_picker_data': pdTab({ site: { grid: GRID } }), '分析検体': [['地点', '1', '2']] });
  const a = h.ctx.getSaishuAll('S1');
  ok(a.ok && a.pickerGrid && a.pickerGrid.pointNames.A901 === 'A北1', 'getSaishuAll(' + JSON.stringify(a.pickerGrid) + ')');
  const k = h.ctx.getKentaiData('S1');
  ok(k.ok && k.pickerGrid && k.pickerGrid.pointNames.A901 === 'A北1', 'getKentaiData(' + JSON.stringify(k).slice(0, 200) + ')');
  const d = h.ctx.getDailyReportData('S1', '');
  ok(d.ok && d.pickerGrid && d.pickerGrid.pointNames.A901 === 'A北1', 'getDailyReportData(' + JSON.stringify(d).slice(0, 200) + ')');
  const h2 = build({ '分析検体': [['地点', '1', '2']] });
  ok(h2.ctx.getSaishuAll('S1').pickerGrid === null && h2.ctx.getKentaiData('S1').pickerGrid === null && h2.ctx.getDailyReportData('S1', '').pickerGrid === null, '表の無い本は null');
});

test('grid_table_then_unreadable_is_error', () => {
  const h = build({ '_picker_data': pdTab({ site: { grid: GRID } }) });
  ok(h.ctx.readPickerGrid_(book(h)).pointNames, '1回目は表');
  const sh = book(h).getSheetByName('_picker_data');
  sh.rows = [[''], ['']];   // picker が消してから書き直す途中
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && g.error, 'さっきまで表があったのに読めない＝{error}（null にしない）(' + JSON.stringify(g) + ')');
  book(h).sheets = book(h).sheets.filter(x => x.name !== '_picker_data');
  const g2 = h.ctx.readPickerGrid_(book(h));
  ok(g2 && g2.error, 'タブが消えても、表を覚えている間は {error}(' + JSON.stringify(g2) + ')');
  const h2 = build({ '_picker_data': pdTab({ site: { grid: { xSpec: 'A' } } }) });
  ok(h2.ctx.readPickerGrid_(book(h2)) === null, '表を覚えていなければ null のまま');
});
test('grid_exception_does_not_break_answers', () => {
  const h = build({ '_picker_data': pdTab({ site: { grid: GRID } }), '分析検体': [['地点', '1', '2']] });
  h.ctx.CacheService.getScriptCache = () => { throw new Error('cache down'); };
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && (g.error || g.pointNames), '控えが壊れていても例外にしない(' + JSON.stringify(g) + ')');
  const a = h.ctx.getSaishuAll('S1');
  ok(a.ok === true, 'getSaishuAll は ok のまま(' + JSON.stringify(a).slice(0, 150) + ')');
});

test('grid_block_mode_tori_koen', () => {
  // 3.50：都立公園（その2）と同じ形。工区 W30（4×2）・X（3×1）・直したマスの名前に工区名が無い（12/24）
  const pn = { A1: '-3', B1: '-4', A2: '-7', A3: '30-1', D3: 'XD1' };
  const grid = { freeMode: true, useSubGrid: false, blocks: [{ id: 'b1', name: 'W30', cols: 4, rows: 2 }, { id: 'b2', name: 'X', cols: 3, rows: 1 }],
                 cellNames: { A1: '-3', B1: '-4', A2: '-7', A3: '30-1' }, pointNames: pn, planSoil: { big: 'x' } };
  const h = build({ '_picker_data': pdTab({ site: { grid: grid } }) });
  const g = h.ctx.readPickerGrid_(book(h));
  ok(JSON.stringify(g.blocks) === JSON.stringify([{ name: 'W30', rows: 2 }, { name: 'X', rows: 1 }]), '工区は名前と段の数だけ(' + JSON.stringify(g.blocks) + ')');
  ok(JSON.stringify(g.cellNames) === JSON.stringify(grid.cellNames) && g.freeMode === true && !('planSoil' in g), '直したマスの名前・図面の情報は渡さない');
});
test('grid_old_cache_without_blocks_ignored', () => {
  // 3.49 までが覚えた答え（工区の情報なし）は使わない
  const grid = { freeMode: true, blocks: [{ name: 'W30', rows: 2 }], cellNames: { A1: '-3' }, pointNames: { A1: '-3' } };
  const h = build({ '_picker_data': pdTab({ site: { grid: grid } }, { savedAt: '2026-12-24T00:00:00.000Z' }) });
  h.cache.set('lk_grid_S1', JSON.stringify({ savedAt: '2026-12-24T00:00:00.000Z', grid: { pointNames: { A1: '-3' }, axisOrder: { cols: [], rows: [] }, rowNames: {}, colNames: {} } }));
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && Array.isArray(g.blocks) && g.blocks[0].name === 'W30', '前の版の控えは使わず読み直す(' + JSON.stringify(g) + ')');
});
test('grid_block_mode_passes_pointNames', () => {
  // v3.42: picker v3.96 のブロック方式（freeMode・blocks・axisOrder なし）でも pointNames を渡し、axisOrder は空にする
  const pn = { A1: '南A1', B1: '南B1', A3: '北A1', A4: '東' };
  const h = build({ '_picker_data': pdTab({ site: { grid: { freeMode: true, blocks: [{ name: '南' }], pointNames: pn } } }) });
  const g = h.ctx.readPickerGrid_(book(h));
  ok(g && JSON.stringify(g.pointNames) === JSON.stringify(pn), 'ブロック方式の pointNames(' + JSON.stringify(g) + ')');
  ok(g && JSON.stringify(g.axisOrder) === JSON.stringify({ cols: [], rows: [] }), 'axisOrder は空');
  // 3.50：工区方式は表示用に工区（名前と段の数）・直したマスの名前・freeMode も渡す（picker の blockShownLoc_ と同じ表示のため）
  ok(g && Object.keys(g).sort().join() === 'axisOrder,blocks,cellNames,colNames,freeMode,pointNames,rowNames', '工区方式は工区の情報も渡す(' + Object.keys(g) + ')');
  ok(g.freeMode === true && JSON.stringify(g.blocks) === JSON.stringify([{ name: '南', rows: 0 }]) && JSON.stringify(g.cellNames) === '{}', '名前と段の数だけ・cellNames が無ければ {}(' + JSON.stringify(g) + ')');
});
for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
