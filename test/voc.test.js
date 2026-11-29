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
  const h = env(oldBook());
  const r = scan(h, 'SDFG-D-0001', 'VOC');
  ok(r.ok === false && r.message === 'この現場は VOC のコードがありません', '今の形では VOC のコードが無い(' + JSON.stringify(r) + ')');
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
for (const [name, fn] of tests) {
  try { fn(); } catch (e) { ok(false, name + ' が例外: ' + (e && e.stack || e)); }
}
console.log(`${checks} 件中 ${checks - fails} 件OK` + (fails ? ` / ${fails} 件NG` : ''));
process.exit(fails ? 1 : 0);
