// スキャンを速く 第1段（サーバーだけ・2026-11-29）の試験: ~/.local/node/bin/node test/scanfast.test.js
// 計画 docs/superpowers/plans/2026-11-29-instant-scan-stage1.md
const harness = require('./harness');
let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('✖ ' + msg); } };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const HDR = ['状態', '地点', '上下', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '現地確認日時', '現地確認担当'];
const ROW = (pt, ud, code, st) => [st || '', pt, ud, code, '', '', '', '', '', '', '', ''];
const KENMEI = (id) => { const k = []; for (let i = 0; i < 11; i++) k.push(['']); k.push(['現場ID', id === undefined ? 'TEDC' : id]); return k; };
// 件名（B12＝現場ID）と表層土壌だけの本 SIN
const fastEnv = (rows, siteId) => harness.build({ books: { SIN: { '件名': KENMEI(siteId), '表層土壌': [HDR].concat(rows || []) } } });
const sheetOf = (h, name) => h.books.SIN.sheets.find(s => s.name === name);
const scan = (h, code, mode, reqId) => h.ctx.handleScan('SIN', 'auto', mode || '受入', code, false, '田中', false, reqId);
// そのシートの getRange が読んだ範囲 [行, 行数] を数える
const spy = (h, name) => {
  const seen = [], sh = sheetOf(h, name), orig = sh.getRange.bind(sh);
  sh.getRange = (r, c, nr, nc) => { seen.push(typeof r === 'string' ? [r, 1] : [r, nr || 1]); return orig(r, c, nr, nc); };
  return seen;
};
const BASE = () => [ROW('A1-1', '上', 'TEDC-S-0001'), ROW('A1-1', '下', 'TEDC-S-0002'), ROW('A1-2', '上', 'TEDC-S-0003'), ROW('A1-2', '下', 'TEDC-S-0004', '削除')];

// ---- Task 1：現場ID を覚える ----
test('site_id_cached', () => {
  const h = fastEnv(BASE());
  const r1 = scan(h, 'TEDC-S-0001');
  ok(r1.ok === true, '1回目は成功(' + JSON.stringify(r1) + ')');
  const seen = spy(h, '件名');
  const r2 = scan(h, 'TEDC-S-0002');
  ok(r2.ok === true, '2回目も成功(' + JSON.stringify(r2) + ')');
  ok(seen.length === 0, '2回目は件名タブを読まない(' + JSON.stringify(seen) + ')');
  h.ctx.CacheService.getScriptCache().remove('lk_site_SIN');
  scan(h, 'TEDC-S-0003');
  ok(seen.length > 0, '覚えが消えたらまた読む');
});
test('site_id_old_book_error', () => {
  const h = fastEnv(BASE(), '');
  const r = scan(h, 'TEDC-S-0001');
  ok(r.ok === false && /旧方式/.test(r.message), 'B12 が空なら今と同じ旧方式のエラー(' + JSON.stringify(r) + ')');
  ok(h.ctx.CacheService.getScriptCache().get('lk_site_SIN') == null, '空は覚えない');
});

for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
