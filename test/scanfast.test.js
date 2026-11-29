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

// ---- Task 3：変更の控えと getChanges ----
const PIPE_HDR = ['状態', '地点', '深度', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '現地深度'];
const pipeEnv = () => harness.build({ books: { SIN: { '件名': KENMEI(), '表層土壌': [HDR].concat(BASE()),
  '配管・ピット・盛り土下': [PIPE_HDR, ['', 'P1', '0.5', 'TEDC-H-0001', '', '', '', '', '', '', '']] } } });
const changes = (h, since) => h.ctx.getChanges('SIN', since);
// 番号は時刻から始まる大きな値（11/29 の直し）。base＝最初に聞いたときの番号（全部取り直しの印つき）
const baseOf = (h) => { const r = changes(h, 0); ok(r.reset === true && r.seq > 0, '初めて聞くと reset と始まりの番号(' + JSON.stringify(r) + ')'); return r.seq; };
test('changes_after_scan', () => {
  const h = fastEnv(BASE());
  const b = baseOf(h);
  ok(changes(h, b).reset !== true && changes(h, b).changes.length === 0, '始まりの番号からは空');
  scan(h, 'TEDC-S-0001');
  const c1 = changes(h, b);
  ok(c1.ok === true && c1.seq === b + 1 && c1.changes.length === 1, '1件目(' + JSON.stringify(c1) + ')');
  const e = c1.changes[0] || {};
  ok(e.seq === b + 1 && e.code === 'TEDC-S-0001' && e.mode === '受入' && e.worker === '田中' && e.kind === '表層土壌' && !!e.value && !!e.t, '控えの中身(' + JSON.stringify(e) + ')');
  scan(h, 'TEDC-S-0002');
  const c2 = changes(h, b + 1);
  ok(c2.seq === b + 2 && c2.changes.length === 1 && c2.changes[0].code === 'TEDC-S-0002', '1件目より後は2件目だけ(' + JSON.stringify(c2) + ')');
  ok(changes(h, b + 2).changes.length === 0 && changes(h, b + 2).reset !== true, '最新までなら空');
  scan(h, 'TEDC-S-0001');   // 記録済み＝書かない
  ok(changes(h, b + 2).changes.length === 0, '書かなかったスキャンは控えに入らない');
});
test('changes_undo_and_extra', () => {
  const h = pipeEnv();
  const b = baseOf(h);
  scan(h, 'TEDC-S-0001');
  const u = h.ctx.undoRecord('SIN', '表層土壌', 'TEDC-S-0001', '受入', '田中');
  ok(u.ok === true, '取り消し(' + JSON.stringify(u) + ')');
  const c = changes(h, b + 1);
  ok(c.changes.length === 1 && c.changes[0].code === 'TEDC-S-0001' && c.changes[0].mode === '受入' && c.changes[0].value === '', '取り消しは値が空(' + JSON.stringify(c) + ')');
  const x = h.ctx.savePickupExtra('SIN', '配管・ピット・盛り土下', 'TEDC-H-0001', '0.8', '', '田中');
  ok(x.ok === true, '追加入力(' + JSON.stringify(x) + ')');
  const c2 = changes(h, b + 2);
  ok(c2.changes.length === 1 && c2.changes[0].mode === 'extra' && c2.changes[0].code === 'TEDC-H-0001' && c2.changes[0].value === x.written, '追加入力は mode extra(' + JSON.stringify(c2) + ')');
});
test('changes_reset', () => {
  const h = fastEnv(BIG(5));
  const b = baseOf(h);
  scan(h, 'TEDC-S-0001');
  h.ctx.CacheService.getScriptCache().remove('lk_chg_SIN');
  ok(changes(h, b + 1).reset === true, '控えが消えたら reset');
  const h1 = fastEnv(BIG(5));
  const b1 = baseOf(h1);
  ok(changes(h1, b1 + 99).reset === true, 'since が先すぎたら reset');
  const h2 = fastEnv(BIG(301));
  const b2 = baseOf(h2);
  for (let i = 1; i <= 301; i++) scan(h2, 'TEDC-S-' + String(i).padStart(4, '0'));
  ok(changes(h2, b2).reset === true, '301件のあと base から＝最初の1件が消えたので reset');
  ok(changes(h2, b2 + 1).reset !== true && changes(h2, b2 + 1).changes.length === 300, 'base+1 から＝残っている300件(' + changes(h2, b2 + 1).changes.length + ')');
  ok(changes(h2, b2 + 100).changes.length === 201, 'base+100 から＝201件');
});
test('changes_lock_busy', () => {
  const h = fastEnv(BASE());
  const b = baseOf(h);
  scan(h, 'TEDC-S-0001');
  h.lockBusy = true;
  const r = scan(h, 'TEDC-S-0002');
  h.lockBusy = false;
  ok(r.ok === true, '鍵が取れなくてもスキャンは成功(' + JSON.stringify(r) + ')');
  ok(changes(h, b + 1).reset === true, '控えに足せなかったら次は reset');
  ok(changes(h, b + 1).reset === true, '壊れた印は次の書き込みまで残る（ほかの端末も reset になる）');
  h.clock.advance(1000);
  scan(h, 'TEDC-S-0003');
  const c = changes(h, b + 1);
  ok(c.reset === true && c.seq > b + 2, '次の控えは新しい番号で始まる＝古い番号の端末は reset(' + JSON.stringify(c) + ')');
  ok(changes(h, c.seq).changes.length === 0 && changes(h, c.seq - 1).changes.length === 1, '取り直したあとは続きが取れる');
});
test('changes_idle_expired', () => {
  const h = fastEnv(BASE());
  const b = baseOf(h);
  scan(h, 'TEDC-S-0001');
  h.ctx.CacheService.getScriptCache().remove('lk_chg_SIN');   // 6時間たって消えた
  h.clock.advance(1000);
  const r = changes(h, b + 1);
  ok(r.reset === true && r.seq > b + 1, '消えたら1回は reset と新しい始まりの番号(' + JSON.stringify(r) + ')');
  ok(changes(h, r.seq).reset !== true && changes(h, r.seq).changes.length === 0, '作り直したので次からは reset にならない');
  scan(h, 'TEDC-S-0002');
  const c = changes(h, r.seq);
  ok(c.reset !== true && c.changes.length === 1 && c.changes[0].code === 'TEDC-S-0002', '続きが取れる(' + JSON.stringify(c) + ')');
});
test('changes_no_sheet_open', () => {
  const h = fastEnv(BASE());
  scan(h, 'TEDC-S-0001');
  const n = h.calls.openById;
  changes(h, 0);
  ok(h.calls.openById === n, 'getChanges はシートを開かない');
});

// ---- Task 4：送り直しの印 reqId ----
test('reqid_second_returns_first', () => {
  const h = fastEnv(BASE());
  const a = scan(h, 'TEDC-S-0001', '受入', 'r1');
  const t1 = cellOf(h, 2, UK);
  const b = scan(h, 'TEDC-S-0001', '受入', 'r1');
  ok(a.ok === true && b.ok === true && JSON.stringify(a) === JSON.stringify(b), '2回目は1回目と同じ成功の答え(' + JSON.stringify(b) + ')');
  ok(cellOf(h, 2, UK) === t1, '日時のセルは1回目のまま');
  const lg = changes(h, 0).seq;
  ok(changes(h, lg - 1).changes.length === 1 && changes(h, lg - 2).reset === true, '控えは1件だけ');
  const via = harness.post(h, { action: 'handleScan', spreadsheetId: 'SIN', code: 'TEDC-S-0001', mode: '受入', overrideWorker: '田中', reqId: 'r1' });
  ok(!via || via.ok !== false || !/記録済み/.test(String(via.message || '')), 'doPost からの reqId も効く(' + JSON.stringify(via) + ')');
});
test('reqid_failure_not_cached', () => {
  const h = fastEnv(BASE());
  const a = scan(h, 'TEDC-S-0010', '受入', 'r2');
  ok(a.ok === false, '見つからない');
  sheetOf(h, '表層土壌').rows.push(ROW('B1-1', '上', 'TEDC-S-0010'));
  const b = scan(h, 'TEDC-S-0010', '受入', 'r2');
  ok(b.ok === true, '失敗は覚えないので、行を足したあと同じ reqId で記録できる(' + JSON.stringify(b) + ')');
});
test('reqid_absent_unchanged', () => {
  const h = fastEnv(BASE());
  scan(h, 'TEDC-S-0001');
  const b = scan(h, 'TEDC-S-0001');
  ok(b.ok === false && /記録済み/.test(b.message), 'reqId なしの2回目は今と同じ記録済み(' + JSON.stringify(b) + ')');
});
test('reqid_bad_ignored', () => {
  const h = fastEnv(BASE());
  scan(h, 'TEDC-S-0001', '受入', 'a b/<>');
  const b = scan(h, 'TEDC-S-0001', '受入', 'a b/<>');
  ok(b.ok === false && /記録済み/.test(b.message), '形の悪い reqId は無いものとして扱う(' + JSON.stringify(b) + ')');
  ok(h.ctx.CacheService.getScriptCache().get('lk_req_a b/<>') == null, '覚えない');
});

// ---- 測った結果の直し（11/29）：控えに設定の保存（ScriptProperties）を使わない・通常の道で最後の行を数えない ----
test('fast_no_properties_in_scan', () => {
  const h = fastEnv(BASE());
  scan(h, 'TEDC-S-0001');
  const g = h.calls.propGet, st = h.calls.propSet;
  scan(h, 'TEDC-S-0002');
  ok(h.calls.propGet === g && h.calls.propSet === st, 'スキャンで設定の保存を読み書きしない（1回約0.13秒）(' + (h.calls.propGet - g) + '/' + (h.calls.propSet - st) + ')');
  ok(changes(h, changes(h, 0).seq - 1).changes.length === 1, '控えは今まで通り取れる');
});
test('fast_no_lastrow_when_known', () => {
  const h = fastEnv(BIG(10));
  scan(h, 'TEDC-S-0001');
  const sh = sheetOf(h, '表層土壌'), orig = sh.getLastRow.bind(sh); let n = 0;
  sh.getLastRow = () => { n++; return orig(); };
  ok(scan(h, 'TEDC-S-0005').ok === true, '覚えた行で記録');
  ok(n === 0, '覚えた行がある通常の道では最後の行を数えない(' + n + ')');
});

for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
