// 予備の行（picker v4.03）に合わせる 3.43 の試験: ~/.local/node/bin/node test/spare.test.js
// 計画 docs/superpowers/plans/2026-11-29-spare-rows.md（Task 4）
const harness = require('./harness');
let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('✖ ' + msg); } };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const KENMEI = () => { const k = []; for (let i = 0; i < 11; i++) k.push(['']); k.push(['現場ID', 'TEDC']); return k; };
// 深度調査：最後の列に「現地深度」（picker v4.03 のマージで足される）
const D_HDR = ['状態', '地点', '深度', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '現地深度'];
const D_HDR_OLD = D_HDR.slice(0, 10);   // 現地深度の列が無い古いシート
const P_HDR = ['状態', '地点', '採取深度', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '現地深度'];
const drow = (pt, dep, code, sai, gd) => ['', pt, dep, code, sai || '', '', '', '', '', '', gd || ''];
const env = (dRows, pRows, oldHdr) => {
  const tabs = { '件名': KENMEI(), '深度調査': [oldHdr ? D_HDR_OLD : D_HDR].concat((dRows || []).map(r => oldHdr ? r.slice(0, 10) : r)) };
  if (pRows) tabs['配管・ピット・盛り土下'] = [P_HDR].concat(pRows);
  return harness.build({ books: { SIN: tabs } });
};
const rowsOf = (h, kind) => h.ctx.getSaishuAll('SIN').kinds[kind].rows;
const scan = (h, code, mode) => h.ctx.handleScan('SIN', 'auto', mode || '受入', code, false, '田中', false);

test('saishu_rows_genchi_depth_for_depth_survey', () => {
  const h = env([drow('B3', '1.0', 'TEDC-D-0001'), drow('B3', '予備1', 'TEDC-D-0002', '2026/11/29 10:00', '5.30（粘土の境）')]);
  const rs = rowsOf(h, '深度調査');
  ok(rs[1][2] === '予備1' && rs[1][15] === '5.30（粘土の境）', '深度調査でも見出し「現地深度」があれば15番に入る(' + JSON.stringify(rs[1]) + ')');
  ok(rs[0][15] === '', '空なら空');
  const h2 = env([drow('B3', '1.0', 'TEDC-D-0001')], null, true);
  ok(rowsOf(h2, '深度調査')[0][15] === '', '現地深度の列が無い古いシートは今どおり空');
});
test('saishu_rows_pipe_unchanged', () => {
  const h = env([], [['', 'P1', '0.5', 'TEDC-H-0001', '', '', '', '', '', '', '0.8']]);
  ok(rowsOf(h, '配管・ピット・盛土下')[0][15] === '0.8', '配管は今どおり');
});
test('scan_depth_prefers_genchi_depth', () => {
  const h = env([drow('B3', '予備1', 'TEDC-D-0002', '2026/11/29 10:00', '5.30'), drow('B3', '1.0', 'TEDC-D-0001')]);
  const a = scan(h, 'TEDC-D-0002');
  ok(a.ok === true && a.depth === '5.30' && /5\.30/.test(a.message) && !/予備1/.test(a.message), '予備で現地深度があれば記録の文と depth はそれ(' + JSON.stringify(a) + ')');
  const b = scan(h, 'TEDC-D-0001');
  ok(b.ok === true && b.depth === '1.0', '現地深度が無ければ計画の深さ(' + JSON.stringify(b) + ')');
  const h2 = env([], [['', 'P1', '0.5', 'TEDC-H-0001', '', '', '', '', '', '', '0.8']]);
  const c = scan(h2, 'TEDC-H-0001');
  ok(c.ok === true && c.depth === '0.8', '配管は今どおり現地深度(' + JSON.stringify(c) + ')');
});
test('format_depth_range_m_only_for_numbers', () => {
  const f = (v) => harness.build({}).ctx.formatDepthRange_(v);
  ok(f('0.5') === '0.5m' && f('1.0-1.5') === '1.0-1.5m' && f('1.0～1.5') === '1.0～1.5m', '数字だけなら m');
  ok(f('洗浄後') === '洗浄後' && f('5.30（粘土の境）') === '5.30（粘土の境）', '数字以外は足さない(' + f('洗浄後') + ')');
  ok(f('0.5m') === '0.5m' && f('') === '', 'm つき・空は今どおり');
});
test('daily_depth_prefers_genchi_depth', () => {
  // 受入日時は実物のシートの表示と同じ文字で入れる（模型に書かせると日付の形が違って日報に載らない）
  const uk = (r) => { r[6] = '2026/11/29 11:00'; r[7] = '田中'; return r; };
  const h = env([uk(drow('B3', '予備1', 'TEDC-D-0002', '2026/11/29 10:00', '5.30')), uk(drow('B3', '1.0', 'TEDC-D-0001'))],
                [uk(['', 'P1', '0.5', 'TEDC-H-0001', '', '', '', '', '', '', '0.8']), uk(['', 'P2', '0.5', 'TEDC-H-0002', '', '', '', '', '', '', ''])]);
  const rows = h.ctx.collectDailyRows_(h.ctx.SpreadsheetApp.openById('SIN'));
  const ud = (code) => (rows.find(r => r.code === code && r.mode === '受入') || {}).ud;
  ok(ud('TEDC-D-0002') === '5.30', '深度調査の予備は現地深度(' + ud('TEDC-D-0002') + ')');
  ok(ud('TEDC-D-0001') === '1.0', '深度調査の普通の検体は計画の深さ(' + ud('TEDC-D-0001') + ')');
  ok(ud('TEDC-H-0001') === '0.8', '配管も現地深度があればそれ（11/29 ユーザー了承で変更）(' + ud('TEDC-H-0001') + ')');
  ok(ud('TEDC-H-0002') === '0.5', '配管で現地深度が空なら計画の深さ(' + ud('TEDC-H-0002') + ')');
});

test('点検の直し I-2：formatDepthRange_ は最後の文字が数字なら m（波ダッシュ・全角も）', () => {
  const f = (v) => harness.build({}).ctx.formatDepthRange_(v);
  ok(f('1.0〜1.5') === '1.0〜1.5m' && f('１．０') === '１．０m' && f('1.0－1.5') === '1.0－1.5m', '今まで m が付いた入力は付く(' + f('1.0〜1.5') + ')');
  ok(f('予備1') === '予備1', '予備の名前には付けない');
});
for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
