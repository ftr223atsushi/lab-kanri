// 3.50 B 案：工区方式で工区名の無い地点名（都立公園「-3」）を、スキャンの文で「W30 -3」と見せる試験: ~/.local/node/bin/node test/blockshown.test.js
// picker の blockShownLoc_・shast の BlockBoardName.of・アプリの pointname.js shownName と同じ決まり（12/24）
const harness = require('./harness');
let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('✖ ' + msg); } };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const pdTab = (obj) => {
  const json = JSON.stringify(obj);
  return [['__PICKER_V1__'], [JSON.stringify({ formatVersion: 1, chunks: 1, length: json.length, savedAt: '2026-12-24T00:00:00.000Z' })], [json]];
};
const KENMEI = () => { const k = [['件名', '都立公園']]; for (let i = 1; i < 11; i++) k.push(['']); k.push(['現場ID', 'YAVC']); return k; };
const S_HDR = ['状態', '地点', '上下', 'コード', '採取日時', '採取担当', '現地確認日時', '現地確認担当', '受入日時', '受入担当', '風乾日時', '風乾担当'];
const G_HDR = ['状態', '地点名', 'コード', '削孔日時', '削孔担当', '採取日時', '採取担当', '現地確認日時', '現地確認担当', '受入日時', '受入担当'];
const srow = (st, pt, ud, code) => [st, pt, ud, code, '2026/12/24 13:00', '田中', '', '', '', '', '', ''];
const grow = (st, pt, code) => [st, pt, code, '', '', '2026/12/24 11:00', '田中', '', '', '', ''];
const GRID = { freeMode: true, useSubGrid: false, blocks: [{ id: 'b1', name: 'W30', cols: 4, rows: 2 }, { id: 'b2', name: 'X', cols: 3, rows: 1 }],
  cellNames: { A1: '-3', B1: '-4', A3: '30-1' }, pointNames: { A1: '-3', B1: '-4', A3: '30-1', D3: 'XD1' } };
const book = (grid) => ({ SIN: {
  '件名': KENMEI(),
  '表層土壌': [S_HDR, srow('追加', '-3', '上', 'YAVC-S-0021'), srow('', '30-1', '上', 'YAVC-S-0015'), srow('', 'XD1', '上', 'YAVC-S-0040')],
  '土壌ガス': [G_HDR, grow('追加', '-3', 'YAVC-G-0011')],
  '_picker_data': pdTab({ site: { grid: grid } })
} });
const scan = (h, code, mode) => h.ctx.handleScan('SIN', 'auto', mode || '受入', code, false, '田中', false);

test('shownPointName_：picker と同じ決まり', () => {
  const h = harness.build({});
  const f = (n, g) => h.ctx.shownPointName_(n, g);
  ok(f('-3', GRID) === 'W30 -3' && f('30-1', GRID) === 'X 30-1' && f('-3①', GRID) === 'W30 -3①', '工区名を足す');
  ok(f('XD1', GRID) === 'XD1' && f('W30-3', GRID) === 'W30-3' && f('自由', GRID) === '自由', 'そのまま');
  ok(f('-3', null) === '-3' && f('-3', { freeMode: false, blocks: GRID.blocks, cellNames: GRID.cellNames }) === '-3', '工区方式でない');
  const LONG = { freeMode: true, blocks: [{ name: '1,2工区', rows: 1 }], cellNames: { A1: '1' } };
  ok(f('1,2工区A1', LONG) === '1,2工区A1' && f('1-5', LONG) === '1,2工区 1-5', '長い工区名で始まる＝そのまま／直した名前で始まる＝足す');
});
test('scan_message_shows_block_name', () => {
  const h = harness.build({ books: book(GRID) });
  const a = scan(h, 'YAVC-S-0021');
  ok(a.ok === true && /受入 記録完了: W30 -3\(上\)/.test(a.message), '受入の文に工区名(' + a.message + ')');
  ok(a.point === '-3' && a.pointShown === 'W30 -3', '中の point はそのまま・見せ方は pointShown(' + JSON.stringify(a) + ')');
  const b = scan(h, 'YAVC-S-0021');
  ok(b.ok === false && /^W30 -3\(上\) は受入記録済み/.test(b.message), '記録済みの文も(' + b.message + ')');
  const c = scan(h, 'YAVC-S-0015');
  ok(/X 30-1\(上\)/.test(c.message), '3段目は X(' + c.message + ')');
  const d = scan(h, 'YAVC-S-0040');
  ok(/記録完了: XD1\(上\)/.test(d.message) && !('pointShown' in d), '既定の名前はそのまま・pointShown なし(' + JSON.stringify(d) + ')');
  const g = scan(h, 'YAVC-G-0011');
  ok(/W30 -3/.test(g.message), 'ガスも(' + g.message + ')');
  ok(h.books.SIN.sheets.find(s => s.name === '表層土壌').rows[1][1] === '-3', 'スプレッドシートの地点名は変えない');
});
test('scan_message_unchanged_without_blocks', () => {
  const h = harness.build({ books: book({ pointNames: { A1: '-3' } }) });
  const a = scan(h, 'YAVC-S-0021');
  ok(a.ok === true && /記録完了: -3\(上\)/.test(a.message) && !('pointShown' in a), '工区方式でない現場は今のまま(' + JSON.stringify(a) + ')');
});
test('display_grid_cached_10min', () => {
  const h = harness.build({ books: book(GRID) });
  scan(h, 'YAVC-S-0021');
  const sh = h.books.SIN.sheets.find(s => s.name === '_picker_data');
  let reads = 0; const orig = sh.getRange.bind(sh); sh.getRange = (...a) => { reads++; return orig(...a); };
  scan(h, 'YAVC-S-0015');
  ok(reads === 0, '10分のうちは _picker_data を読まない(' + reads + ')');
  h.clock.advance(600 * 1000 + 1);
  scan(h, 'YAVC-S-0040');
  ok(reads > 0, '10分たったら読み直す');
});
for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
