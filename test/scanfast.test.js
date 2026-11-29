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

// ---- Task 2：コード→何行目かを覚え、1行だけ読む ----
const UK = 7, UKW = 8;   // 受入日時・受入担当の列（1始まり）
const cellOf = (h, row, col) => sheetOf(h, '表層土壌').rows[row - 1][col - 1];
const BIG = (n) => { const r = []; for (let i = 1; i <= n; i++) r.push(ROW('A' + i + '-1', '上', 'TEDC-S-' + String(i).padStart(4, '0'))); return r; };
test('rows_single_row_read', () => {
  const h = fastEnv(BIG(30));
  ok(scan(h, 'TEDC-S-0001').ok === true, '1回目（表を作る）');
  const seen = spy(h, '表層土壌');
  const r = scan(h, 'TEDC-S-0020');
  ok(r.ok === true && r.point === 'A20-1', '2回目も正しい行(' + JSON.stringify(r) + ')');
  const multi = seen.filter(x => x[0] !== 1 && x[1] > 1);
  ok(multi.length === 0, '2回目は見出しと1行だけを読む＝2行以上の範囲を読まない(' + JSON.stringify(seen) + ')');
  ok(cellOf(h, 21, UKW) === '田中', '21行目（A20-1）に書く');
});
test('rows_inserted_above', () => {
  const h = fastEnv(BASE());
  ok(scan(h, 'TEDC-S-0001').ok === true, '表を作る');
  sheetOf(h, '表層土壌').rows.splice(1, 0, ROW('Z9-9', '上', 'TEDC-S-0900'));   // 見出しの下に1行差し込む
  const r = scan(h, 'TEDC-S-0003');
  ok(r.ok === true && r.point === 'A1-2' && r.ud === '上', '差し込み後も正しい地点(' + JSON.stringify(r) + ')');
  ok(cellOf(h, 5, UKW) === '田中' && cellOf(h, 4, UKW) === '', '1つ下にずれた行（5行目）に書き、元の4行目には書かない');
  ok(cellOf(h, 2, UKW) === '', '差し込んだ行は変わらない');
});
test('rows_new_code_appended', () => {
  const h = fastEnv(BASE());
  ok(scan(h, 'TEDC-S-0001').ok === true, '表を作る');
  sheetOf(h, '表層土壌').rows.push(ROW('B1-1', '上', 'TEDC-S-0010'));   // picker が足した行
  const r = scan(h, 'TEDC-S-0010');
  ok(r.ok === true && r.point === 'B1-1', '表に無い新しいコードも見つける(' + JSON.stringify(r) + ')');
});
test('rows_code_removed', () => {
  const h = fastEnv(BASE());
  ok(scan(h, 'TEDC-S-0001').ok === true, '表を作る');
  sheetOf(h, '表層土壌').rows[2][3] = '';   // TEDC-S-0002 のコードを消す
  const r = scan(h, 'TEDC-S-0002');
  ok(r.ok === false && r.message === 'コード TEDC-S-0002 が「表層土壌」シートに見つかりません', '消えたコードは今と同じ答え(' + JSON.stringify(r) + ')');
});
test('rows_same_answers', () => {
  const h = fastEnv([ROW('A1-1', '上', 'TEDC-S-0001'), ROW('A1-2', '下', 'TEDC-S-0004', '削除')]);
  const keys = (o) => JSON.stringify(Object.keys(o));
  const a = scan(h, 'TEDC-S-0001'), b = scan(h, 'TEDC-S-0001'), c = scan(h, 'TEDC-S-0004'), d = scan(h, 'TEDC-S-0099');
  ok(keys(a) === '["ok","message","kind","mode","modeLabel","autoMode","point","ud","depth","worker","code","isDeleted","needExtra","extraInfo","time"]' &&
     a.message === '受入 記録完了: A1-1(上) 担当:田中', '成功の答えの形(' + JSON.stringify(a) + ')');
  ok(keys(b) === '["ok","point","kind","mode","message","needExtra","extraInfo","canUndo","code","modeLabel"]' && /^A1-1\(上\) は受入記録済み: /.test(b.message) && b.canUndo === true, '記録済みの答えの形(' + JSON.stringify(b) + ')');
  ok(keys(c) === '["ok","needConfirm","message","kind","mode","code","autoMode"]' && c.needConfirm === 'deleted' &&
     c.message === 'この地点は「削除」状態です。A1-2(下) に 受入 を赤文字で記録しますか？', '削除の確認の答えの形(' + JSON.stringify(c) + ')');
  ok(keys(d) === '["ok","message"]' && d.message === 'コード TEDC-S-0099 が「表層土壌」シートに見つかりません', '見つからない答えの形(' + JSON.stringify(d) + ')');
});

for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
