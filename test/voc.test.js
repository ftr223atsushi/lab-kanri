// VOC の土のコード（V）と VOC の作業 3.45 の試験: ~/.local/node/bin/node test/voc.test.js
// 計画 docs/superpowers/plans/2026-11-30-voc-code.md
const harness = require('./harness');
let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('✖ ' + msg); } };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const KENMEI = () => { const k = []; for (let i = 0; i < 11; i++) k.push(['']); k.push(['現場ID', 'SDFG']); return k; };
const D_HDR = ['状態', '地点', '深度', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '現地深度'];
const drow = (pt, dep, code, o) => { o = o || {}; return ['', pt, dep, code, o.sai || '', '', o.uk || '', o.ukw || '', o.fk || '', '', '']; };
const D1_HDR_NEW = ['地点', '深度', 'VOCコード', '検体揃い状況', '印刷日', 'VOC日時', 'VOC担当', '分析日時', '分析担当'];
const D1_HDR_OLD = ['地点', '深度', 'コード', '検体揃い状況', '印刷日', 'VOC日時', 'VOC担当', '分析日時', '分析担当'];
const d1 = (pt, dep, code) => [pt, dep, code, '', '', '', '', '', ''];
// 新しい形：同じ地点・同じ深さに D と V・地下水 WG・深度第1種は VOCコード
const newBook = () => ({ SIN: {
  '件名': KENMEI(),
  '深度調査': [D_HDR, drow('A1', '1.00', 'SDFG-D-0001'), drow('A1', '1.00', 'SDFG-V-0001', { fk: '無し' }), drow('A1', '2.00', 'SDFG-V-0002', { fk: '無し' }),
              drow('A1', '地下水', 'SDFG-WG-0001', { fk: '無し' })],
  '分析検体・深度第1種': [D1_HDR_NEW, d1('A1', '1.00', 'SDFG-V-0001-voc'), d1('A1', '2.00', 'SDFG-V-0002-voc'), d1('A1', '地下水', 'SDFG-WG-0001')]
} });
// 今の形：D が1本・深度第1種は「コード」で D と WG
const oldBook = () => ({ SIN: {
  '件名': KENMEI(),
  '深度調査': [D_HDR, drow('A1', '1.00', 'SDFG-D-0001'), drow('A1', '地下水', 'SDFG-WG-0001', { fk: '無し' })],
  '分析検体・深度第1種': [D1_HDR_OLD, d1('A1', '1.00', 'SDFG-D-0001'), d1('A1', '地下水', 'SDFG-WG-0001')]
} });
const env = (book) => harness.build({ books: book });
const tab = (h, name) => h.books.SIN.sheets.find(s => s.name === name);
const cell = (h, name, row, col) => tab(h, name).rows[row - 1][col - 1];
const scan = (h, code, mode, worker, force) => h.ctx.handleScan('SIN', 'auto', mode, code, !!force, worker || '田中', false);

// ---- Task 1：V と -voc を読む・V の入れ物のモードの止め ----
test('parse_v_and_voc', () => {
  const h = env(newBook());
  const a = h.ctx.parseCodeV2('SDFG-V-0001');
  ok(a && a.codeType === 'V' && a.baseCode === 'SDFG-V-0001' && a.suffix === '', 'V を読む(' + JSON.stringify(a) + ')');
  const b = h.ctx.parseCodeV2('sdfg-v-0001-voc');
  ok(b && b.codeType === 'V' && b.baseCode === 'SDFG-V-0001' && b.suffix === 'voc', '-voc を読む(' + JSON.stringify(b) + ')');
  ok(h.ctx.parseCodeV2('SDFG-L-0001-roka').suffix === 'roka', '今の -roka は今のまま');
});
test('v_container_genchi_and_ukeire', () => {
  const h = env(newBook());
  const a = scan(h, 'SDFG-V-0001', '受入');
  ok(a.ok === true, 'V を受入(' + JSON.stringify(a) + ')');
  ok(cell(h, '深度調査', 3, 8) === '田中' && cell(h, '深度調査', 2, 8) === '', 'V の行に書き、同じ地点・深さの D の行は空のまま');
  const b = scan(h, 'SDFG-V-0002', '採取');
  ok(b.ok === true, 'V を現地確認(' + JSON.stringify(b) + ')');
  const c = scan(h, 'SDFG-D-0001', '受入');
  ok(c.ok === true && cell(h, '深度調査', 2, 8) === '田中', 'D は今どおり D の行に');
});
test('v_container_no_fukan_huri_roka', () => {
  ['風乾', '振り', 'ろか'].forEach(mode => {
    const h = env(newBook());
    scan(h, 'SDFG-V-0001', '受入');
    const r = scan(h, 'SDFG-V-0001', mode);
    ok(r.ok === false && r.message === 'VOC の土は風乾・ろ過がありません', mode + ' は止める(' + JSON.stringify(r) + ')');
    ok(cell(h, '深度調査', 3, 9) === '無し', mode + '：風乾の欄は変わらない');
  });
});
test('old_codes_unchanged', () => {
  const h = env(oldBook());
  const r = scan(h, 'SDFG-D-0001', '受入');
  ok(r.ok === true && /受入 記録完了: A1\(1\.00\)/.test(r.message), '今の形の D の受入は今どおり(' + r.message + ')');
  const w = scan(h, 'SDFG-WG-0001', '受入');
  ok(w.ok === true, '今の形の WG の受入は今どおり');
});

// ---- Task 2：「VOC」モードと深度第1種タブへの分析・取り消し ----
const D1 = '分析検体・深度第1種';
// 深度第1種の列（1始まり）：VOC日時 6・VOC担当 7・分析日時 8・分析担当 9。行：2＝V-0001-voc・3＝V-0002-voc・4＝WG
test('voc_mode_writes_voc_time', () => {
  const h = env(newBook());
  scan(h, 'SDFG-V-0001', '受入');
  const a = scan(h, 'SDFG-V-0001-voc', 'VOC');
  ok(a.ok === true && a.mode === 'VOC', 'VOC で黄色のラベル(' + JSON.stringify(a) + ')');
  ok(cell(h, D1, 2, 6) instanceof Date && cell(h, D1, 2, 7) === '田中', 'VOC日時・VOC担当に書く');
  ok(cell(h, D1, 2, 8) === '' && cell(h, D1, 3, 6) === '', 'ほかの列・行は空のまま');
  const b = scan(h, 'SDFG-V-0001-voc', 'VOC');
  ok(b.ok === false && /記録済み/.test(b.message) && b.canUndo === true && b.code === 'SDFG-V-0001-voc', 'もう一度は記録済み・取り消せる(' + JSON.stringify(b) + ')');
});
test('voc_mode_confirm_without_ukeire', () => {
  const h = env(newBook());
  const a = scan(h, 'SDFG-V-0002-voc', 'VOC');
  ok(a.ok === false && a.needConfirm === true && a.mode === 'VOC' && a.code === 'SDFG-V-0002-voc', '入れ物の受入が無ければ確認(' + JSON.stringify(a) + ')');
  ok(cell(h, D1, 3, 6) === '', '確認の前は書かない');
  const b = scan(h, 'SDFG-V-0002-voc', 'VOC', '田中', true);
  ok(b.ok === true && cell(h, D1, 3, 6) instanceof Date, 'OK（force）で書く');
});
test('voc_mode_wrong_codes', () => {
  const h = env(newBook());
  const m = (code) => scan(h, code, 'VOC').message;
  ok(m('SDFG-V-0001') === '黄色のラベル（…-voc）を読んでください', 'V の入れ物(' + m('SDFG-V-0001') + ')');
  ok(m('SDFG-WG-0001') === '地下水（WG）は VOC の作業がありません。分析で読んでください', 'WG(' + m('SDFG-WG-0001') + ')');
  ok(m('SDFG-D-0001') === 'VOC のコードではありません', 'D');
  ok(m('SDFG-S-0001') === 'VOC のコードではありません', 'S');
  const n = tab(h, D1).rows.map(r => r[5]).join('');
  ok(n === 'VOC日時', '何も書かない');
});
test('voc_on_old_site', () => {
  // 3.46：今の形の現場も黄色のラベル（D…-voc）で VOC の作業を記録できる（ユーザー 12/1）。入れ物の D は案内だけ
  const h = env(oldBook());
  const r = scan(h, 'SDFG-D-0001', 'VOC');
  ok(r.ok === false && r.message === '黄色のラベル（…-voc）を読んでください', '今の形で入れ物の D を VOC で読むと案内(' + JSON.stringify(r) + ')');
  ok(cell(h, D1, 2, 6) === '', '何も書かない');
  const n = env({ SIN: { '件名': KENMEI(), '深度調査': [D_HDR, drow('A1', '1.00', 'SDFG-D-0001')] } });
  const r2 = scan(n, 'SDFG-D-0001-voc', 'VOC');
  ok(r2.ok === false && r2.message === 'この現場は VOC のコードがありません', '深度第1種タブが無い現場(' + JSON.stringify(r2) + ')');
});
// ---- 3.46：今の形の現場（深度第1種の C 見出し「コード」に D）で D…-voc を読む ----
test('old_site_voc_label_d', () => {
  const h = env(oldBook());
  const c = scan(h, 'SDFG-D-0001-voc', 'VOC');
  ok(c.needConfirm === true && cell(h, D1, 2, 6) === '', '入れ物 D の受入が無ければ確認(' + JSON.stringify(c) + ')');
  scan(h, 'SDFG-D-0001', '受入');
  const r = scan(h, 'SDFG-D-0001-voc', 'VOC');
  ok(r.ok === true && cell(h, D1, 2, 6) instanceof Date && cell(h, D1, 2, 7) === '田中', 'VOC日時・VOC担当に書く(' + JSON.stringify(r) + ')');
  ok(/A1\(1\.00 VOC\)/.test(r.message) && r.code === 'SDFG-D-0001-voc', '記録の文とコード(' + r.message + ')');
  const d = scan(h, 'SDFG-D-0001-voc', 'VOC');
  ok(d.ok === false && d.canUndo === true && /記録済み/.test(d.message), 'もう一度＝記録済み(' + d.message + ')');
  const t = scan(h, 'SDFG-D-0001-voc', '分析', '田中');
  ok(t.ok === false && /早川・山口/.test(t.message), '分析は早川・山口だけ');
  const b = scan(h, 'SDFG-D-0001-voc', '分析', '早川');
  ok(b.ok === true && cell(h, D1, 2, 8) instanceof Date && cell(h, D1, 2, 9) === '早川', '分析日時に書く(' + JSON.stringify(b) + ')');
  const u = h.ctx.undoRecord('SIN', '深度調査', 'SDFG-D-0001-voc', '分析', '早川');
  ok(u.ok === true && cell(h, D1, 2, 8) === '', '分析の取り消し(' + JSON.stringify(u) + ')');
  const v = h.ctx.undoRecord('SIN', '深度調査', 'SDFG-D-0001-voc', 'VOC', '田中');
  ok(v.ok === true && cell(h, D1, 2, 6) === '', 'VOC の取り消し(' + JSON.stringify(v) + ')');
  // 深度調査タブ（入れ物）には書かない
  ok(cell(h, '深度調査', 2, 7) !== '' && cell(h, '深度調査', 2, 9) === '', '入れ物の行の受入だけ・風乾は空のまま');
});
test('old_site_daily_voc_tag', () => {
  const h = env(oldBook());
  tab(h, D1).rows[1][5] = '2026/12/01 10:00'; tab(h, D1).rows[1][6] = '田中';
  const rows = h.ctx.collectDailyRows_(h.ctx.SpreadsheetApp.openById('SIN'));
  const r = rows.find(x => x.mode === 'VOC');
  ok(r && r.ud === '1.00 VOC' && r.code === 'SDFG-D-0001', '今の形の D の VOC の行にも VOC(' + JSON.stringify(r) + ')');
});
test('new_site_d_voc_not_written', () => {
  // 新しい形の現場では D は重金の入れ物。D…-voc は深度第1種に無い＝書かない
  const h = env(newBook());
  scan(h, 'SDFG-D-0001', '受入');
  const r = scan(h, 'SDFG-D-0001-voc', 'VOC');
  ok(r.ok === false && /見つかりません/.test(r.message), '新しい形で D…-voc(' + JSON.stringify(r) + ')');
  ok(tab(h, D1).rows.map(x => x[5]).join('') === 'VOC日時', '何も書かない');
});
test('bunseki_voc_and_wg', () => {
  const h = env(newBook());
  scan(h, 'SDFG-V-0001', '受入');
  scan(h, 'SDFG-V-0001-voc', 'VOC');
  const a = scan(h, 'SDFG-V-0001-voc', '分析', '早川');
  ok(a.ok === true && cell(h, D1, 2, 8) instanceof Date && cell(h, D1, 2, 9) === '早川', '分析で -voc は分析日時(' + JSON.stringify(a) + ')');
  const b = scan(h, 'SDFG-V-0002-voc', '分析', '早川');
  ok(b.ok === false && b.needConfirm === true, 'VOC日時が無ければ確認(' + JSON.stringify(b) + ')');
  const c = scan(h, 'SDFG-V-0001-voc', '分析', '田中');
  ok(c.ok === false && /早川/.test(c.message), '分析は今と同じ担当の制限(' + c.message + ')');
  const w = scan(h, 'SDFG-WG-0001', '分析', '早川');
  ok(w.ok === false && w.needConfirm === true, 'WG の受入が無ければ確認(' + JSON.stringify(w) + ')');
  scan(h, 'SDFG-WG-0001', '受入');
  const w2 = scan(h, 'SDFG-WG-0001', '分析', '早川');
  ok(w2.ok === true && cell(h, D1, 4, 8) instanceof Date && cell(h, D1, 4, 9) === '早川', 'WG の分析日時(' + JSON.stringify(w2) + ')');
});
test('bunseki_wg_on_old_site', () => {
  const h = env(oldBook());
  scan(h, 'SDFG-WG-0001', '受入');
  const r = scan(h, 'SDFG-WG-0001', '分析', '早川');
  ok(r.ok === true && cell(h, D1, 3, 8) instanceof Date, '今の形の WG も分析日時に書ける(' + JSON.stringify(r) + ')');
});
test('voc_label_in_other_modes', () => {
  const h = env(newBook());
  const r = scan(h, 'SDFG-V-0001-voc', '受入');
  ok(r.ok === false && r.message === '黄色のラベル（…-voc）は「VOC」か「分析」で読んでください', '受入で -voc(' + r.message + ')');
});
test('undo_voc_and_bunseki', () => {
  const h = env(newBook());
  scan(h, 'SDFG-V-0001', '受入');
  scan(h, 'SDFG-V-0001-voc', 'VOC');
  scan(h, 'SDFG-V-0001-voc', '分析', '早川');
  const u = h.ctx.undoRecord('SIN', '深度調査', 'SDFG-V-0001-voc', '分析', '早川');
  ok(u.ok === true && cell(h, D1, 2, 8) === '' && cell(h, D1, 2, 9) === '', '分析の取り消し(' + JSON.stringify(u) + ')');
  const v = h.ctx.undoRecord('SIN', '深度調査', 'SDFG-V-0001-voc', 'VOC', '田中');
  ok(v.ok === true && cell(h, D1, 2, 6) === '' && cell(h, D1, 2, 7) === '', 'VOC の取り消し(' + JSON.stringify(v) + ')');
  scan(h, 'SDFG-WG-0001', '受入');
  scan(h, 'SDFG-WG-0001', '分析', '早川');
  const w = h.ctx.undoRecord('SIN', '深度調査', 'SDFG-WG-0001', '分析', '早川');
  ok(w.ok === true && cell(h, D1, 4, 8) === '', 'WG の分析の取り消し(' + JSON.stringify(w) + ')');
});
// ---- 最終点検の直し（opus 11/30）----
test('点検の直し：深度第1種の取り消しも訂正履歴に残す', () => {
  const h = env(newBook());
  scan(h, 'SDFG-V-0001', '受入');
  scan(h, 'SDFG-V-0001-voc', 'VOC', '田中');
  const v = h.ctx.undoRecord('SIN', '深度調査', 'SDFG-V-0001-voc', 'VOC', '田中');
  const log = tab(h, '訂正履歴');
  const last = log ? log.rows[log.rows.length - 1] : [];
  ok(v.ok === true && log && last.indexOf('取り消し') >= 0 && last.indexOf('田中') >= 0 && last.join('|').indexOf('SDFG-V-0001-voc') >= 0,
     '訂正履歴に取り消し・コード・担当が残る(' + JSON.stringify(last) + ')');
});
test('点検の直し：V の入れ物を分析で読むと黄色のラベルの案内', () => {
  const h = env(newBook());
  const r = scan(h, 'SDFG-V-0001', '分析', '早川');
  ok(r.ok === false && r.message === '黄色のラベル（…-voc）を読んでください', 'V を分析で(' + r.message + ')');
});
test('点検の直し：深さが空の行の VOC は前に空白を付けない', () => {
  const h = env(newBook());
  tab(h, D1).rows[1][1] = '';   // 深さ（B 列）を空に
  tab(h, D1).rows[1][5] = '2026/11/30 10:00';
  const rows = h.ctx.collectDailyRows_(h.ctx.SpreadsheetApp.openById('SIN'));
  const r = rows.find(x => x.mode === 'VOC');
  ok(r && r.ud === 'VOC', '深さが空なら「VOC」だけ(' + JSON.stringify(r && r.ud) + ')');
});
// ---- Task 3：深度第1種の読み取り・日報・VOC／重金の文 ----
test('kentai_voc_reads_both_heads', () => {
  const h = env(newBook());
  scan(h, 'SDFG-V-0001', '受入'); scan(h, 'SDFG-V-0001-voc', 'VOC'); scan(h, 'SDFG-V-0001-voc', '分析', '早川');
  tab(h, D1).rows[1][5] = '2026/11/30 10:00'; tab(h, D1).rows[1][7] = '2026/11/30 15:00';   // 表示の文字で
  const v = h.ctx.getKentaiData('SIN').voc;
  ok(v[0].code === 'SDFG-V-0001-voc' && v[0].vocTime === '2026/11/30 10:00' && v[0].vocWorker === '田中' && v[0].bunsekiTime === '2026/11/30 15:00' && v[0].bunsekiWorker === '早川', '新しい形の voc(' + JSON.stringify(v[0]) + ')');
  const o = env(oldBook());
  const w = o.ctx.getKentaiData('SIN').voc;
  ok(w[0].code === 'SDFG-D-0001' && w[1].code === 'SDFG-WG-0001', '今の形は「コード」(' + JSON.stringify(w) + ')');
});
test('daily_has_voc_and_bunseki', () => {
  const h = env(newBook());
  const T = '2026/11/30 10:00', T2 = '2026/11/30 15:00';
  tab(h, D1).rows[1][5] = T; tab(h, D1).rows[1][6] = '田中'; tab(h, D1).rows[1][7] = T2; tab(h, D1).rows[1][8] = '早川';
  tab(h, D1).rows[3][7] = T2; tab(h, D1).rows[3][8] = '山口';
  const r = h.ctx.collectDailyRows_(h.ctx.SpreadsheetApp.openById('SIN'));
  const f = (mode, code) => r.find(x => x.mode === mode && x.code === code);
  ok(f('VOC', 'SDFG-V-0001-voc') && f('VOC', 'SDFG-V-0001-voc').worker === '田中', 'VOC の作業が載る(' + JSON.stringify(r) + ')');
  ok(f('分析', 'SDFG-V-0001-voc') && f('分析', 'SDFG-WG-0001') && f('分析', 'SDFG-WG-0001').worker === '山口', 'VOC と WG の分析が載る');
});
test('daily_has_old_bunseki_too', () => {
  const T = '2026/11/30 15:00';
  const KH = ['区画', '1', '2', '3', '4', '5', '6', '7', '8', '9', '黒', '赤', '青', '種別', '検体揃い状況', '印刷日', 'ろかコード', '振り日時', '振り担当', 'ろか日時', 'ろか担当', '分析日時', '分析担当'];
  const krow = ['A1', '', '', '', '', '', '', '', '', '', '○', '', '', '', '', '', 'SDFG-L-0001-roka', '', '', '', '', T, '早川'];
  const GH = ['状態', '地点', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '分析日時', '分析担当'];
  const h = env({ SIN: { '件名': KENMEI(), '分析検体': [KH, krow], '土壌ガス': [GH, ['', 'G1', 'SDFG-G-0001', '', '', '2026/11/30 09:00', '田中', T, '山口']] } });
  const r = h.ctx.collectDailyRows_(h.ctx.SpreadsheetApp.openById('SIN'));
  ok(r.some(x => x.mode === '分析' && x.code === 'SDFG-L-0001-roka' && x.worker === '早川'), '土の分析（ろかコード）も載る(' + JSON.stringify(r) + ')');
  ok(r.some(x => x.mode === '分析' && x.code === 'SDFG-G-0001' && x.worker === '山口'), 'ガスの分析も載る');
  ok(r.some(x => x.mode === '受入' && x.code === 'SDFG-G-0001'), '今までの行もそのまま');
});
test('scan_message_voc_heavy', () => {
  const h = env(newBook());
  const v = scan(h, 'SDFG-V-0001', '受入'), d = scan(h, 'SDFG-D-0001', '受入');
  ok(/A1\(1\.00 VOC\)/.test(v.message) && v.depth === '1.00 VOC', '新しい形の V は VOC(' + v.message + ')');
  ok(/A1\(1\.00 重金\)/.test(d.message) && d.depth === '1.00 重金', '新しい形の D は重金(' + d.message + ')');
  const o = env(oldBook());
  const od = scan(o, 'SDFG-D-0001', '受入');
  ok(/A1\(1\.00\) 担当/.test(od.message) && od.depth === '1.00', '今の形の D は今のまま(' + od.message + ')');
});
for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
