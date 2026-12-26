/**
 * shast LAB2 - GAS Web App (picker v2 専用版)
 *
 * ============================================================
 * これは picker v2 (コード台帳方式) の現場「専用」のGASです。
 * 旧方式の現場は従来の lab-kanri (Code.gs / 旧URL) を使うこと。
 * 別の新規GASプロジェクトに貼り付けて Web App としてデプロイする。
 * ============================================================
 *
 * v2 で変わったこと (SPEC_code_ledger.md 第8版):
 *  - 「地点抽出」シートが存在しない。コードは各実データシートのコード列に直接ある
 *    → 旧: コード→地点抽出→地点名→実データシートの2段引き
 *    → 新: 実データシートのコード列で直接1回引き (行が即確定)
 *  - コード形式: 現場ID(4英字)-種別-連番4桁  例 TEDC-S-0001
 *    種別: S=表層土壌 / G=土壌ガス / H=配管・ピット・盛り土下 / D=深度調査の土
 *          WG=地下水ガラス(第1種) / WP=地下水ポリ(第2種3種) ← 深度調査シートに同居
 *          L=分析検体 (振り/ろか用。語尾 -huri / -roka)
 *  - 件名シート A12=「現場ID」/ B12=値。これが無いブック=旧方式 → 拒否 (誤爆防止)
 *  - 書込み前にコード先頭の現場IDと件名B12を照合 (SPEC §3.5)
 *  - バーコード作成シートは新方式では作らない (ラベル屋さんへ移行済み)
 *  - 前処理シートは廃止 → 振り/ろか/分析(土壌)の記録先は本スクリプトが
 *    「前処理」シートを自前で作成して記録する【暫定実装・仕様確認中】
 *
 * 実データシート列構成 (v2):
 *  表層土壌:   A状態 B地点 C上下 Dコード E採取 F採取担当 G受入 H受入担当 I風乾 J風乾担当 K被覆 L検測深度
 *  土壌ガス:   A状態 B地点名 Cコード D削孔 E削孔担当 F採取 G採取担当 H受入 I担当者 J分析 K分析担当
 *  配管・ピット・盛り土下:
 *              A状態 B地点 C採取深度 Dコード E採取 F採取担当 G受入 H受入担当 I風乾 J風乾担当 K現地深度 L被覆 M検測
 *  深度調査:   A状態 B地点 C深度 Dコード E採取 F採取担当 G受入 H受入担当 I風乾 J風乾担当 K被覆 L検測
 *              (地下水行も同居: 深度セル空・コード WG/WP)
 *  分析検体:   A区画 B〜J=1〜9 K黒 L赤 M青 N種別 O検体揃い状況 P印刷日 Q振りコード R ろかコード (旧と同じ)
 */

// ========== バージョン ==========
// 形式: メジャー.マイナー-yyyyMMdd.HHmm (更新ごとに 0.01 上げ、日時はデプロイ日時)
// APK 側 (index.html の APP_VERSION) と揃えること
const APP_VERSION = '3.50-20261224.2335';

// ========== アプリの更新案内 ==========
// ドライブに置いた最新APKの直リンクをここに書く。空なら案内は出ない。
//
// 手順 (リリースのたび):
//   1. 新しいAPKを、ドライブの既存ファイルに「版を管理」で差し替える
//      → ファイルIDが変わらないので、このURLは書き換え不要
//   2. Code_v2.gs の APP_VERSION を上げて貼り付け → 新バージョンでデプロイ
//   3. 端末がアプリを開くと、自分より新しければ下にバナーが出る
//
// URLの形式 (drive.google.com のままだとドライブアプリが横取りして落ちる):
//   https://drive.usercontent.google.com/download?id=【ファイルID】&export=download&confirm=t
const LATEST_APK_URL = 'https://drive.usercontent.google.com/download?id=1nRTD6j2VnaSKf--TaQq7ZBbT80J1K9td&export=download&confirm=t';

// ========== シート名 ==========
const SHEET_HYOSO    = '表層土壌';
// 配管はひな形の表記ゆれ両対応 (v2ひな形は「盛り土下」)
const SHEET_HAIKAN_NAMES = ['配管・ピット・盛り土下', '配管・ピット・盛土下'];
const SHEET_GAS      = '土壌ガス';
const SHEET_FUKADO   = '深度調査';
const SHEET_KENTAI   = '分析検体';
// v3.28: picker v3.50以降、深度調査の分析サンプルは「分析検体」ではなく下の2枚に分かれて出る。
// 第2種3種=黒赤青の前処理あり(揃いラベル対象・地下水WP行も同居)、第1種=VOC(前処理なし・ガスと同じ扱い)
const SHEET_KENTAI_D23 = '分析検体・深度第2種3種';
const SHEET_KENTAI_D1  = '分析検体・深度第1種';
// 「分析検体」シートが無い現場 (深度調査だけの現場) で、アプリに返す見出しの雛形 (picker の分析検体と同じ並び)
const KENTAI_STD_HEADER = ['区画', '1', '2', '3', '4', '5', '6', '7', '8', '9', '黒', '赤', '青', '種別',
  '検体揃い状況', '印刷日', 'ろかコード', '振り日時', '振り担当', 'ろか日時', 'ろか担当', '分析日時', '分析担当'];
const SHEET_KENMEI   = '件名';
const SHEET_ZENSHORI = '前処理';   // v2暫定: 振り/ろか/分析(土壌)の記録先 (無ければ自動作成)

// 件名シートの現場IDセル (SPEC: A12「現場ID」/ B12=値)
const KENMEI_SITE_ID_LABEL_CELL = 'A12';
const KENMEI_SITE_ID_VALUE_CELL = 'B12';

// ========== 種別×シート構成 (v2列マップ) ==========
const KIND_CONFIG = {
  '表層土壌': {
    hasUd: true,
    availableModes: ['採取', '受入', '風乾'],
    workCols: {
      STATUS: 1, POINT: 2, UD: 3, CODE: 4,
      SAISHU: 5, SAISHU_W: 6,
      UKEIRE: 7, UKEIRE_W: 8,
      FUKAN:  9, FUKAN_W: 10
    }
  },
  '土壌ガス': {
    hasUd: false,
    availableModes: ['削孔', '採取', '受入', '分析'],
    modeOverrides: {
      '削孔': { prevCol: null },
      // v2.65: 削孔チェックを外した。削孔は現場(shast)の記録で lab-kanri は書かないので、
      // 「削孔が未記録」で現地確認が止まってしまう。役割が分かれた以上ここは見ない
      '採取': { prevCol: null },
      '受入': { prevCol: null },
      '分析': { prevCol: 'UKEIRE' }
    },
    workCols: {
      STATUS: 1, POINT: 2, CODE: 3,
      SAKKO_T: 4, SAKKO_W: 5,
      SAISHU:  6, SAISHU_W: 7,
      UKEIRE:  8, UKEIRE_W: 9,
      BUNSEKI_T: 10, BUNSEKI_W: 11
    }
  },
  '配管・ピット・盛り土下': {
    hasUd: false,
    hasDepth: true,
    availableModes: ['採取', '受入', '風乾'],
    // v2: 現地深度は実データシートのK列。空なら入力ダイアログ (空白のみ書込)
    // v3.26: 受入だけでなく現地確認でも聞く (水位と同じ形。現地で測った深度を現地確認時に入れられるように)
    extraCol: 'GENCHI_DEPTH',
    extraLabel: '現地深度',
    extraType: 'depth-range',
    extraOnModes: ['採取', '受入'],
    workCols: {
      STATUS: 1, POINT: 2, DEPTH: 3, CODE: 4,
      SAISHU: 5, SAISHU_W: 6,
      UKEIRE: 7, UKEIRE_W: 8,
      FUKAN:  9, FUKAN_W: 10,
      GENCHI_DEPTH: 11
    }
  },
  '深度調査': {
    hasUd: false,
    hasDepth: true,
    availableModes: ['採取', '受入', '風乾'],
    workCols: {
      STATUS: 1, POINT: 2, DEPTH: 3, CODE: 4,
      SAISHU: 5, SAISHU_W: 6,
      UKEIRE: 7, UKEIRE_W: 8,
      FUKAN:  9, FUKAN_W: 10,
      SUIJI:  0      // 見出し「水位」があるときだけ解決される
    }
  }
};

// コード種別 → 内部種別
const CODE_TYPE_TO_KIND = {
  'S': '表層土壌',
  'G': '土壌ガス',
  'H': '配管・ピット・盛り土下',
  'D': '深度調査',
  'WG': '深度調査',   // 地下水ガラス (第1種) — 深度調査シートに同居
  'WP': '深度調査',   // 地下水ポリ (第2種3種)
  'V': '深度調査'     // 3.45：VOC の土の入れ物（picker v4.04 の新しい形）— 深度調査シートに同居・風乾もろ過もない
};

// 地下水 (WG/WP) はモード制限 (風乾なし)
const WATER_CODE_TYPES = ['WG', 'WP'];
const WATER_AVAILABLE_MODES = ['採取', '受入'];

// 地下水の水位: v3.01 から深度調査シートの「水位」列へ (SPEC_picker_columns.md「深度調査タブの書き手ルール」2026-09-22)。
// 深度列(C)は picker の照合キーなので書かない。見出し「水位」が無いブックには書かない。
const WATER_EXTRA = { col: 'SUIJI', label: '水位', type: 'plain', onModes: ['採取', '受入'] };

// 削除地点を赤文字で記録するための色
const DELETED_FONT_COLOR = '#c62828';

// v2暫定: 前処理シート (振り/ろか/分析(土壌) の記録先)
// ※現行構成ブック用に残置。分離構成ブック (ラボ記録あり) では使わない
// A=コード B=区画 C=色 D=振り時刻 E=振り担当 F=ろか時刻 G=ろか担当 H=分析時刻 I=分析担当
const COL_ZENSHORI = {
  CODE: 1, POINT: 2, COLOR: 3,
  HURI_T: 4, HURI_W: 5,
  ROKA_T: 6, ROKA_W: 7,
  BUNSEKI_T: 8, BUNSEKI_W: 9
};
const ZENSHORI_HEADER = ['コード', '区画', '色', '振り時刻', '振り担当', 'ろか時刻', 'ろか担当', '分析時刻', '分析担当'];

// ========== 分離構成 (SPEC_sheet_ownership.md §0/§3.2) ==========
// 「ラボ記録」シート = picker がヘッダー生成、行の書き手は lab-kanri のみ (find-or-append)
// このシートの有無で新旧構成を自動判別する (§4-4)。lab-kanri はシートを作らない。
// 列は見出し検索で引く (列の追加・移動に耐える。見出し文字列が契約)
const SHEET_LABREC = 'ラボ記録';

// ラボ記録の見出し名 (§3.2 の17列のうち lab-kanri が使うもの)
const LABREC_H = {
  CODE:    'コード',
  POINT:   '地点',
  KIND:    '種別',
  GENCHI_T: '現地確認日時', GENCHI_W: '現地確認担当',
  UKEIRE_T: '受入日時',     UKEIRE_W: '受入担当',
  FUKAN_T:  '風乾日時',     FUKAN_W:  '風乾担当',
  HURI_T:   '振り日時',     HURI_W:   '振り担当',
  ROKA_T:   'ろか日時',     ROKA_W:   'ろか担当',
  BUNSEKI_T:'分析日時',     BUNSEKI_W:'分析担当',
  LAB_DEPTH:'ラボ深度'
};

// UIモード → ラボ記録の書込列 (見出し名) と工程ルール
// UIの「採取」は分離構成では「現地確認」(旧運用の採取確認に相当。shastの採取日時とは別物)
const LABREC_MODE = {
  '採取': { t: LABREC_H.GENCHI_T, w: LABREC_H.GENCHI_W, prev: null, label: '現地確認' },
  '受入': { t: LABREC_H.UKEIRE_T, w: LABREC_H.UKEIRE_W, prev: null, label: '受入' },
  '風乾': { t: LABREC_H.FUKAN_T, w: LABREC_H.FUKAN_W, prev: LABREC_H.UKEIRE_T, prevLabel: '受入', strict: true, label: '風乾' },
  '振り': { t: LABREC_H.HURI_T, w: LABREC_H.HURI_W, prev: null, label: '振り' },
  'ろか': { t: LABREC_H.ROKA_T, w: LABREC_H.ROKA_W, prev: null, strict: false, label: 'ろか' },
  '分析': { t: LABREC_H.BUNSEKI_T, w: LABREC_H.BUNSEKI_W, prev: LABREC_H.ROKA_T, prevLabel: 'ろか', strict: false, label: '分析', requireWorkers: ['早川', '山口'] }
};

/**
 * ラボ記録シートの見出し行を読み、見出し名→列番号(1始まり)のマップを返す。
 * 必須見出しが無ければ throw (どの見出しが無いかを明示)。
 */
function getLabRecCols_(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const header = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  const map = {};
  for (let i = 0; i < header.length; i++) {
    const h = String(header[i] || '').trim();
    if (h && !(h in map)) map[h] = i + 1;
  }
  // 必須: コードと各工程列
  const required = [LABREC_H.CODE, LABREC_H.POINT, LABREC_H.KIND,
                    LABREC_H.GENCHI_T, LABREC_H.UKEIRE_T, LABREC_H.FUKAN_T,
                    LABREC_H.HURI_T, LABREC_H.ROKA_T, LABREC_H.BUNSEKI_T, LABREC_H.LAB_DEPTH];
  for (let i = 0; i < required.length; i++) {
    if (!map[required[i]]) {
      throw new Error('ラボ記録シートに見出し「' + required[i] + '」が見つかりません (見出し名は変えないでください)');
    }
  }
  return map;
}

/**
 * ラボ記録シートでコードの行を検索。無ければ末尾に追記 (コード/地点/種別を書く)。
 * @return {number} 行番号
 * v3.35 Task 12d: 今は呼ばれない (handleScan の labSheet は常に null)。復活させるときは行を足す部分を
 * license_withSheetLock_('lk_'+シートID, …) で囲うこと (handleScan は順番待ちをしないため)。
 */
function findOrAppendLabRow_(sheet, cols, baseCode, point, kindLabel) {
  const target = String(baseCode).trim().toUpperCase();
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const codes = sheet.getRange(2, cols[LABREC_H.CODE], lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < codes.length; i++) {
      if (String(codes[i][0]).trim().toUpperCase() === target) return i + 2;
    }
  }
  const row = Math.max(sheet.getLastRow(), 1) + 1;
  sheet.getRange(row, cols[LABREC_H.CODE]).setValue(baseCode);
  if (point) sheet.getRange(row, cols[LABREC_H.POINT]).setValue(point);
  if (kindLabel) sheet.getRange(row, cols[LABREC_H.KIND]).setValue(kindLabel);
  return row;
}

/**
 * v2.58: 分析検体シートの列を見出しで引く。picker が列を足しても効くようにする。
 *
 * 振り/ろかコードの列は見出しが無いことがあるので、次の順で探す。
 *   1. 見出し名 (「振りコード」「ろかコード」など)
 *   2. 実データの形 (末尾が -HURI / -ROKA)
 *   3. 従来の位置 (Q列 / R列)
 * 返すのは1始まりの列番号。
 */
function getKentaiCols_(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const header = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  return kentaiColsCore_(header, sheet);
}

// v3.28: 見出しだけから列を決める本体。sheet を渡すと見出しの無い振り/ろかコード列を実データから探す。
// 「分析検体・深度第2種3種」は区画の代わりに 地点+深度 の2列なので、地点も区画として拾い、深度列も返す
function kentaiColsCore_(headerRow, sheet) {
  const header = (headerRow || []).map(function(v) { return String(v == null ? '' : v).trim(); });
  const lastCol = Math.max(header.length, 1);
  const find = function(pred) {
    for (let i = 0; i < header.length; i++) { if (pred(header[i])) return i + 1; }
    return 0;
  };
  const cols = {
    lastCol: lastCol,
    kuga:  find(function(h) { return h === '区画' || h === '地点'; }),
    depth: find(function(h) { return h === '深度'; }),
    kuro:  find(function(h) { return h === '黒'; }),
    aka:   find(function(h) { return h === '赤'; }),
    ao:    find(function(h) { return h === '青'; }),
    soroi: find(function(h) { return /揃い/.test(h); }),
    huri:  find(function(h) { return /振り/.test(h) && /コード/.test(h); }),
    roka:  find(function(h) { return /(ろか|ろ過|濾過)/.test(h) && /コード/.test(h); }),
    // v2.62: 振り/ろか/分析の記録先。picker が追加する6列 (無ければ0)
    HURI_T:    find(function(h) { return h === '振り日時'; }),
    HURI_W:    find(function(h) { return h === '振り担当'; }),
    ROKA_T:    find(function(h) { return h === 'ろか日時' || h === 'ろ過日時'; }),
    ROKA_W:    find(function(h) { return h === 'ろか担当' || h === 'ろ過担当'; }),
    BUNSEKI_T: find(function(h) { return h === '分析日時'; }),
    BUNSEKI_W: find(function(h) { return h === '分析担当'; })
  };
  // 見出しが空でも、末尾 -HURI / -ROKA の列を実データから探す
  if (sheet && (!cols.huri || !cols.roka)) {
    const n = Math.min(Math.max(sheet.getLastRow() - 1, 0), 50);
    if (n > 0) {
      const data = sheet.getRange(2, 1, n, lastCol).getDisplayValues();
      for (let r = 0; r < data.length && (!cols.huri || !cols.roka); r++) {
        for (let i = 0; i < data[r].length; i++) {
          const v = String(data[r][i] == null ? '' : data[r][i]).trim().toUpperCase();
          if (!cols.huri && /-HURI$/.test(v)) cols.huri = i + 1;
          if (!cols.roka && /-ROKA$/.test(v)) cols.roka = i + 1;
        }
      }
    }
  }
  // どうしても見つからない時だけ、従来の決め打ちに落とす
  if (!cols.kuga)  cols.kuga  = 1;    // A
  if (!cols.kuro)  cols.kuro  = 11;   // K
  if (!cols.aka)   cols.aka   = 12;   // L
  if (!cols.ao)    cols.ao    = 13;   // M
  if (!cols.soroi) cols.soroi = 15;   // O
  if (!cols.huri)  cols.huri  = 17;   // Q
  if (!cols.roka)  cols.roka  = 18;   // R
  return cols;
}

/**
 * 分析検体シートの 振り/ろか コード列からLコードの行を探し、区画名と色を返す。
 */
function lookupKentaiByLCode_(ss, baseCode) {
  // v2.62: 行番号と列位置も返す (振り/ろか/分析をこのシートに書くため)
  const out = { point: '', color: '', row: 0, sheet: null, cols: null };
  // v3.28: 分析検体 で見つからなければ 分析検体・深度第2種3種 も探す (深度の土壌行はLコード、
  //        地下水WP行は WPコード-roka。どちらもろかコード列で一致させる)
  const sheetNames = [SHEET_KENTAI, SHEET_KENTAI_D23];
  const targetHuri = (String(baseCode).toUpperCase() + '-HURI');
  const targetRoka = (String(baseCode).toUpperCase() + '-ROKA');
  const cell = function(row, col) {
    return (col && col >= 1) ? String(row[col - 1] == null ? '' : row[col - 1]).trim() : '';
  };
  for (let s = 0; s < sheetNames.length; s++) {
    try {
      const ks = ss.getSheetByName(sheetNames[s]);
      if (!ks) continue;
      const lastRow = ks.getLastRow();
      if (lastRow < 2) continue;
      const c = getKentaiCols_(ks);
      const data = ks.getRange(2, 1, lastRow - 1, c.lastCol).getDisplayValues();
      for (let i = 0; i < data.length; i++) {
        const q = cell(data[i], c.huri).toUpperCase();
        const r = cell(data[i], c.roka).toUpperCase();
        if (q === targetHuri || r === targetRoka) {
          out.sheet = ks;
          out.cols = c;
          out.row = i + 2;
          const dep = c.depth ? cell(data[i], c.depth) : '';
          out.point = cell(data[i], c.kuga) + (dep ? ' ' + dep : '');
          if (cell(data[i], c.kuro)) out.color = '黒';
          else if (cell(data[i], c.aka)) out.color = '赤';
          else if (cell(data[i], c.ao)) out.color = '青';
          return out;
        }
      }
    } catch (e) {}
  }
  return out;
}

/** 分離構成: ラボ記録の種別列に入れる表示ラベル */
function labKindLabel_(kind, ud, codeType) {
  if (codeType === 'WG') return '地下水WG';
  if (codeType === 'WP') return '地下水WP';
  if (kind === '表層土壌') return ud ? ('表層(' + udDisplay(ud) + ')') : '表層';
  if (kind === '土壌ガス') return 'ガス';
  if (kind === '配管・ピット・盛り土下') return '配管';
  if (kind === '深度調査') return '深度';
  return kind;
}

// ========== モード定義 ==========
const MODES = {
  // 3.45：VOC の作業（黄色のラベル V…-voc を読む・分析検体・深度第1種タブの VOC日時へ。書き込みは handleDepth1_）
  'VOC': { phase: 2, col: 'VOC_T', workerCol: 'VOC_W', prevCol: null, strict: false },
  '削孔': { phase: 1, col: 'SAKKO_T', workerCol: 'SAKKO_W', prevCol: null, strict: false },
  '採取': { phase: 1, col: 'SAISHU', workerCol: 'SAISHU_W', prevCol: null, strict: true },
  // 採取はオプション扱い (現場で記録漏れの可能性) → 受入単独でも記録可
  '受入': { phase: 1, col: 'UKEIRE', workerCol: 'UKEIRE_W', prevCol: null, strict: false },
  '風乾': { phase: 1, col: 'FUKAN', workerCol: 'FUKAN_W', prevCol: 'UKEIRE', strict: true },
  '振り': {
    phase: 2, expectedSuffix: 'huri',
    col: 'HURI_T', workerCol: 'HURI_W',
    prevCol: null, prevLabel: null, strict: false
  },
  'ろか': {
    // v2.66: 振りをやらない検体があるので、振りの未記録チェックを外した。
    // 以前は毎回「振りが完了していませんが記録しますか？」の確認が出ていた
    phase: 2, expectedSuffix: 'roka',
    col: 'ROKA_T', workerCol: 'ROKA_W',
    prevCol: null, prevLabel: null, strict: false
  },
  '分析': {
    phase: 2, expectedSuffix: 'roka',
    col: 'BUNSEKI_T', workerCol: 'BUNSEKI_W',
    prevCol: 'ROKA_T', prevLabel: 'ろか', strict: false,
    requireWorkers: ['早川', '山口']
  }
};

const SUFFIX_TO_MODE = { 'huri': '振り', 'roka': 'ろか' };

// 担当者管理 (v2 では担当者リストのみサーバー保存。current は端末ローカル)
// 3.51：DEFAULT_WORKERS と分析の制限（早川・山口）は HSS の人の名前。HSS・キーの無い端末だけに使い（自社の開発用 shast-writer は新しい会社と同じ扱い＝帝人と同じ動きを試せる・12/26 田中さん）、
//       ほかの会社（帝人など）は会社ごとに空から（lab2_workers_<接続先>）・分析は誰でも（12/26 帝人の前に）
const DEFAULT_WORKERS = ['川村', '山田', '川添', '石徹白', '早川', '田中', '山口'];
const PROP_WORKERS = 'lab2_workers';
const LEGACY_WORKER_CONNS_ = ['shast-hsseng'];
const HSS_ANALYSIS_WORKERS_ = ['早川', '山口'];
let REQ_CONN_ = null;   // この呼び出しのキーの接続先（doPost の入口で決める・キー無しは null）
function setRequestConn_(conn) { REQ_CONN_ = conn ? String(conn) : null; }
function isLegacyWorkers_() { return !REQ_CONN_ || LEGACY_WORKER_CONNS_.indexOf(REQ_CONN_) >= 0; }
function workersPropKey_() { return isLegacyWorkers_() ? PROP_WORKERS : PROP_WORKERS + '_' + REQ_CONN_; }
// 分析を記録できる担当（null＝制限なし）
function analysisWorkers_() { return isLegacyWorkers_() ? HSS_ANALYSIS_WORKERS_.slice() : null; }

// パスワード (現場切替用、4桁数字、初期値1111)
const PROP_PASSWORD_HASH = 'lab2_password_hash';
const DEFAULT_PASSWORD   = '1111';
const PASSWORD_SALT      = 'shast-lab2-v2-salt';

// v2.54: 共有フォルダの現場一覧は廃止した。
// 一覧はパスワード無しで呼べたため、Web App URL を知られると全現場のブック名とIDが
// 見えてしまっていた。現場の指定は QR か URL 手入力だけにする (DriveApp も不要になった)。

// ========== Web App エントリ ==========
function doGet() {
  return ContentService
    .createTextOutput('shast LAB2 API (picker v2 専用) - APK からアクセスしてください')
    .setMimeType(ContentService.MimeType.TEXT);
}

// 2026-10-29: 書き込みは1台ずつ順番に通す (LockService)。
// 複数台で同じシートに同時に書くと、①同じコードを2台がほぼ同時に読むと両方が「まだ空」と見て二重に書く
// ②ラベル印刷の控えは末尾に行を足すので、同時だと片方が上書きされる、が起きうる。
// 待つのは前の書き込みが終わるまで (普通は1秒未満)。読むだけの処理 (表示・日報) は待たせない。
// v3.35: シートに行を足す3種 (savePickupExtra・undoRecord・markCodeLabelPrinted) はシートごとの順番待ち
// license_withSheetLock_ に移した (License.gs)。handleScan は順番待ちなし (行を足す前処理の追加だけ handlePhase2V2 で札を取る)。
// ここに残すのはスクリプトのプロパティに書く2種だけ (入れ子にしないため、3種と handleScan はここに置かない)。
const WRITE_ACTIONS_ = {
  setLabelSiteName: true, addWorker: true
};
function withWriteLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    // v3.35: 順番待ちの混み合い応答はどれも同じ形 {ok:false, reason:'busy', message} (アプリが reason で分けられる)
    return { ok: false, reason: 'busy', message: LICENSE_MSG_.busy };
  }
  try {
    return fn();
  } finally {
    try { SpreadsheetApp.flush(); } catch (e) {}   // 次の端末が書いた結果を読めるよう、離す前に書き切る
    lock.releaseLock();
  }
}

function doPost(e) {
  const rawRespond = function(obj) {
    return ContentService
      .createTextOutput(JSON.stringify(obj))
      .setMimeType(ContentService.MimeType.JSON);
  };
  let notice = null;   // v3.35: キー無しで猶予中のときだけ応答に licenseNotice を足す
  const respond = function(obj) {
    if (notice && obj && typeof obj === 'object' && !Array.isArray(obj)) {
      obj = Object.assign({}, obj, { licenseNotice: notice });
    }
    return rawRespond(obj);
  };

  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const p = JSON.parse(raw);
    const action = p.action || '';
    const now = new Date().getTime();

    // v3.35: 入口の判定 (License.gs)。知らない action・ping は素通し、checkLicense は自分で確かめる
    const gate = license_gate_(action, p, now);
    if (!gate.allow) return respond(gate.response);
    setRequestConn_(gate.conn || null);   // 3.51：担当者の一覧・分析の制限を会社ごとに
    if (gate.notice) notice = gate.notice;

    if (action === 'checkLicense') return respond(license_checkLicenseAction_(p, now));
    if (action === 'listSites' || action === 'listSiteTitles') {
      let sites;
      try { sites = license_listSites_(gate.folderId); }
      catch (err) {
        Logger.log('現場シートの一覧を読めない: ' + err);
        return respond(license_refuse_('ledger_unavailable'));
      }
      if (action === 'listSites') return respond({ ok: true, company: gate.company, sites: sites });
      // v3.39: 一覧と同じシート（フォルダ直下）だけの正式な件名。アプリは一覧を出したあとにこれを呼んで書き足す
      const tt = license_siteTitles_(sites);
      return respond({ ok: true, titles: tt.titles, partial: tt.partial });
    }
    // 行を足す書き込み3種：シートごとの順番待ち (札のキー lk_<シートID>)。ScriptLock の withWriteLock_ とは重ねない
    // v3.35 Task 12d: handleScan はここを通らない (順番待ちなしで doPostAction_ へ)
    if (license_has_(LICENSE_WRITE_ACTIONS_, action)) {
      const sid = parseSpreadsheetIdFromInput(p.spreadsheetId);
      if (sid) {
        return license_withSheetLock_('lk_' + sid, function() { return doPostAction_(action, p, respond); },
          function() { return respond({ ok: false, reason: 'busy', message: LICENSE_MSG_.busy }); });
      }
      return doPostAction_(action, p, respond);   // IDが無ければ書く先が無い (action 側が未設定エラーを返す)
    }
    if (Object.prototype.hasOwnProperty.call(WRITE_ACTIONS_, action) && WRITE_ACTIONS_[action]) {
      // v3.35: 混み合い応答は素のオブジェクトで返ってくる (ContentService にならず非JSONの画面になっていた) ので respond を通す
      const wr = withWriteLock_(function() { return doPostAction_(action, p, respond); });
      return (wr && typeof wr.getContent === 'function') ? wr : respond(wr);
    }
    return doPostAction_(action, p, respond);
  } catch (err) {
    return respond({ ok: false, message: 'doPost error: ' + (err && err.message ? err.message : String(err)) });
  }
}

function doPostAction_(action, p, respond) {
  try {
    switch (action) {
      case 'handleScan':
        return respond(handleScan(
          p.spreadsheetId, p.kind, p.mode, p.code,
          !!p.force, p.overrideWorker || '', !!p.confirmDeleted
        ));

      case 'savePickupExtra':
        return respond(savePickupExtra(p.spreadsheetId, p.kind, p.code, p.value, p.editMode, p.worker));

      case 'undoRecord':
        return respond(undoRecord(p.spreadsheetId, p.kind, p.code, p.mode, p.worker));

      // ---- 担当者管理 ----
      case 'getWorkerList':
        return respond(getWorkerList());
      case 'addWorker':
        return respond(addWorker(p.name));
      case 'setCurrentWorker':
        return respond({ ok: true });   // 互換 noop (担当者は端末ローカル)

      // ---- 現場切替・パスワード ----
      case 'getSpreadsheetMeta':
        return respond(getSpreadsheetMeta(p.spreadsheetId));
      case 'verifyPassword':
        return respond(verifyPassword(p.password));
      case 'changePassword':
        return respond(changePassword(p.oldPassword, p.newPassword));

      // ---- ビュー用データ ----
      case 'getKentaiData':
        return respond(getKentaiData(p.spreadsheetId));
      case 'getSaishuAll':
        return respond(getSaishuAll(p.spreadsheetId));

      // ---- 日報 ----
      // v2.4: date (yyyy-MM-dd) を渡すと過去の日報も見れる。省略時は今日
      case 'getDailyReportData':
        return respond(getDailyReportData(p.spreadsheetId, p.date));
      // v2.4: 日報シートが存在する日付の一覧 (カレンダー用)
      case 'listDailyReportDates':
        return respond(listDailyReportDates(p.spreadsheetId));

      // ---- v2.55: ラベル印刷 ----
      case 'getLabelSiteName':
        return respond(getLabelSiteName(p.spreadsheetId));
      case 'setLabelSiteName':
        return respond(setLabelSiteName(p.spreadsheetId, p.name));
      // v2.56: 揃いラベルの二度刷り防止
      case 'getLabelPrinted':
        return respond(getLabelPrinted(p.spreadsheetId));
      case 'markCodeLabelPrinted':
        return respond(markCodeLabelPrinted(p.spreadsheetId, p.codes));

      // ---- 疎通確認 ----
      case 'ping':
        return respond({ ok: true, message: 'pong', version: APP_VERSION,
                         latestUrl: LATEST_APK_URL, time: new Date().toISOString() });

      default:
        return respond({ ok: false, message: 'unknown action: ' + action });
    }
  } catch (err) {
    return respond({ ok: false, message: 'doPost error: ' + (err && err.message ? err.message : String(err)) });
  }
}

// ========== スプレッドシート/現場ID ==========

function parseSpreadsheetIdFromInput(input) {
  if (!input) return '';
  // shastのシート取込QR（shast:sheet:URL）をそのまま渡されても通す
  const s = String(input).trim().replace(/^shast:sheet:/, '');
  if (!s) return '';
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  return s;
}

function openSpreadsheet_(spreadsheetId) {
  const id = parseSpreadsheetIdFromInput(spreadsheetId);
  if (!id) throw new Error('スプレッドシートが設定されていません (現場切替から設定してください)');
  return SpreadsheetApp.openById(id);
}

/**
 * 件名シート B12 の現場IDを返す。無ければ null (=旧方式ブック)。
 */
function getSiteId_(ss) {
  try {
    const sheet = ss.getSheetByName(SHEET_KENMEI);
    if (!sheet) return null;
    const label = String(sheet.getRange(KENMEI_SITE_ID_LABEL_CELL).getValue() || '').trim();
    const value = String(sheet.getRange(KENMEI_SITE_ID_VALUE_CELL).getValue() || '').trim().toUpperCase();
    if (label !== '現場ID' || !value) return null;
    if (!/^[A-Z]{4}$/.test(value)) return null;
    return value;
  } catch (e) {
    return null;
  }
}

/**
 * v2ブックであることを確認して現場IDを返す。旧方式なら throw。
 */
function getSiteIdOrThrow_(ss) {
  const siteId = getSiteId_(ss);
  if (!siteId) {
    throw new Error('このブックは旧方式です (件名B12に現場IDがありません)。旧アプリ「shast LAB」を使ってください');
  }
  return siteId;
}

/**
 * 配管シートを取得 (表記ゆれ両対応)。
 */
function getHaikanSheet_(ss) {
  for (let i = 0; i < SHEET_HAIKAN_NAMES.length; i++) {
    const sheet = ss.getSheetByName(SHEET_HAIKAN_NAMES[i]);
    if (sheet) return sheet;
  }
  return null;
}

function getKindSheet_(ss, kind) {
  if (kind === '配管・ピット・盛り土下') return getHaikanSheet_(ss);
  if (kind === '表層土壌') return ss.getSheetByName(SHEET_HYOSO);
  if (kind === '土壌ガス') return ss.getSheetByName(SHEET_GAS);
  if (kind === '深度調査') return ss.getSheetByName(SHEET_FUKADO);
  return null;
}

// ========== コード解析 (v2形式 + 旧形式引き継ぎ) ==========
/**
 * v2形式:
 *  "TEDC-S-0001"        → { format:'v2', siteId:'TEDC', codeType:'S', baseCode:'TEDC-S-0001', suffix:'' }
 *  "TEDC-L-0001-huri"   → { format:'v2', siteId:'TEDC', codeType:'L', baseCode:'TEDC-L-0001', suffix:'huri' }
 * 旧形式 (v2ブックに引き継いで使う場合。種別文字は信用せずシート横断検索する):
 *  "0004-S-260715-0055"       → { format:'legacy', baseCode:'0004-S-260715-0055', suffix:'' }
 *  "0004-K-260715-0057-huri"  → { format:'legacy', baseCode:'0004-K-260715-0057', suffix:'huri' }
 * 形式外は null。
 */
function parseCodeV2(code) {
  const s = String(code || '').trim();
  const up = s.toUpperCase();
  // v2形式
  let m = up.match(/^([A-Z]{4})-(WG|WP|[SGHDLV])-(\d{4})(?:-(HURI|ROKA|VOC))?$/);   // 3.45：V と -voc
  if (m) {
    return {
      format: 'v2',
      siteId: m[1],
      codeType: m[2],
      seq: m[3],
      suffix: m[4] ? m[4].toLowerCase() : '',
      baseCode: m[1] + '-' + m[2] + '-' + m[3]
    };
  }
  // 旧形式 (現場番号4桁-種別/色1〜2文字-日付6桁-連番4桁)
  m = up.match(/^(\d{4})-([A-Z]{1,2})-(\d{6})-(\d{4})(?:-(HURI|ROKA))?$/);
  if (m) {
    return {
      format: 'legacy',
      siteId: m[1],          // 数字の現場番号 (件名B12の英字IDとは照合しない)
      codeType: m[2],        // 種別/色文字だが信用しない (シート横断検索で決める)
      seq: m[4],
      suffix: m[5] ? m[5].toLowerCase() : '',
      baseCode: m[1] + '-' + m[2] + '-' + m[3] + '-' + m[4]
    };
  }
  return null;
}

/**
 * 旧形式コード用: 4シートのコード列を横断検索して最初にヒットした種別を返す。
 * (種別文字がランダム付与でも動くように、コードの文字には依存しない)
 * @return {Object|null} { kind, resolved } または null
 */
function findCodeAcrossSheets_(ss, baseCode) {
  const kinds = ['表層土壌', '土壌ガス', '配管・ピット・盛り土下', '深度調査'];
  for (let i = 0; i < kinds.length; i++) {
    try {
      const resolved = resolveByCode_(ss, kinds[i], baseCode);
      if (resolved) return { kind: kinds[i], resolved: resolved };
    } catch (e) { /* シート無しは次へ */ }
  }
  return null;
}

// ========== 実データシートの列解決 (v2.62: 見出し式) ==========
// picker が列を足しても壊れないよう、列番号の決め打ちをやめて見出し名で引く。
// 見出しが見つからない列は KIND_CONFIG.workCols の従来位置に落とす
// (現地確認の2列を picker が足す前でも今まで通り動かすため)。
const WORKCOL_HEADERS = {
  STATUS:       ['状態'],
  POINT:        ['地点名', '地点'],
  UD:           ['上下'],
  DEPTH:        ['深度', '採取深度'],
  CODE:         ['コード'],
  SAKKO_T:      ['削孔日時'],          SAKKO_W:   ['削孔担当'],
  SAISHU:       ['採取日時'],          SAISHU_W:  ['採取担当'],
  // v2.62: lab-kanri が書く列。shast が書く「採取日時」とは別物
  GENCHI_T:     ['現地確認日時'],      GENCHI_W:  ['現地確認担当'],
  UKEIRE:       ['受入日時', '受け入れ日時', '受入'],
  UKEIRE_W:     ['受入担当', '受け入れ担当'],
  FUKAN:        ['風乾日時', '風乾'],  FUKAN_W:   ['風乾担当'],
  BUNSEKI_T:    ['分析日時', '分析'],  BUNSEKI_W: ['分析担当'],
  GENCHI_DEPTH: ['現地深度'],
  // v3.01: 地下水行の水位 (shast が書く。lab-kanri は空のときだけ救済入力)。従来位置は無い (0)
  SUIJI:        ['水位']
};

/**
 * 実データシートの列を見出しで引く。1始まりの列番号を返す。
 * 見つからない名前は従来の位置のまま (無い列は 0)。
 */
function resolveWorkCols_(sheet, kc) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  let header = [];
  try {
    header = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0]
      .map(function(v) { return String(v == null ? '' : v).trim(); });
  } catch (e) {}
  const cols = {};
  // まず従来の位置を土台にする (見出しが無い現場でも今まで通り動く)
  Object.keys(kc.workCols).forEach(function(k) { cols[k] = kc.workCols[k]; });
  // 見出しで見つかったものだけ上書き
  Object.keys(WORKCOL_HEADERS).forEach(function(k) {
    const names = WORKCOL_HEADERS[k];
    for (let i = 0; i < header.length; i++) {
      if (names.indexOf(header[i]) >= 0) { cols[k] = i + 1; return; }
    }
  });
  cols.__lastCol = lastCol;
  return cols;
}

/**
 * 実データシートのコード列で直接行を引く (v2の1回引き)。
 * @return {Object|null} { row, sheet, cols, point, ud, depth, status, extra } または null
 */
function resolveByCode_(ss, kind, baseCode) {
  const kc = KIND_CONFIG[kind];
  if (!kc) throw new Error('未対応の種別: ' + kind);
  const sheet = getKindSheet_(ss, kind);
  if (!sheet) throw new Error('「' + kind + '」シートが見つかりません');

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const cols = resolveWorkCols_(sheet, kc);
  let maxCol = 1;
  Object.keys(cols).forEach(function(k) {
    if (k !== '__lastCol' && cols[k] > maxCol) maxCol = cols[k];
  });
  maxCol = Math.min(Math.max(maxCol, cols.__lastCol), sheet.getMaxColumns());
  const disp = sheet.getRange(2, 1, lastRow - 1, maxCol).getDisplayValues();
  const target = String(baseCode).trim().toUpperCase();

  for (let i = 0; i < disp.length; i++) {
    const r = disp[i];
    const cell = function(col) {
      return (col && col >= 1 && col <= r.length) ? String(r[col - 1]).trim() : '';
    };
    const codeVal = cell(cols.CODE).toUpperCase();
    if (codeVal !== target) continue;
    return {
      row: i + 2,
      sheet: sheet,
      cols: cols,
      point:  cell(cols.POINT),
      ud:     cell(cols.UD),
      depth:  cell(cols.DEPTH),
      status: cell(cols.STATUS),
      extra:  kc.extraCol ? cell(cols[kc.extraCol]) : '',
      suiji:  cols.SUIJI ? cell(cols.SUIJI) : '',
      genchiDepth: cols.GENCHI_DEPTH ? cell(cols.GENCHI_DEPTH) : ''   // 3.43：見出し「現地深度」の値（種別を問わず）
    };
  }
  return null;
}

// v3.09: 記録メッセージ・日報に出す深度。配管は現地深度(現場の実測)があればそちらを優先し、
// 無ければ計画深度(採取深度)。他種別は従来どおり resolved.depth (深度調査は計画深度・地下水は空)
// 3.45：新しい形の現場か（深度第1種タブの C 列の見出しが「VOCコード」）
function depth1IsNew_(ss) { try { const d = depth1Sheet_(ss); return !!(d && d.isNew); } catch (e) { return false; } }
function dispDepth_(kind, resolved) {
  // 3.45：深度調査の土は VOC（V）／重金（新しい形の D）を深さの後ろに付ける（resolved.depthTag）
  const base = dispDepthBase_(kind, resolved);
  return (base && resolved.depthTag) ? base + ' ' + resolved.depthTag : base;
}
function dispDepthBase_(kind, resolved) {
  // 3.43：種別を問わず現地深度（深度調査の予備を使ったとき shast が入れる）があればそれ
  if (resolved.genchiDepth) return resolved.genchiDepth;
  if (kind === '配管・ピット・盛り土下' && resolved.extra) return resolved.extra;
  return resolved.depth || '';
}

// ========== メイン: スキャン処理 ==========
/**
 * @param {string} spreadsheetId
 * @param {string} kind  (v2では未使用。コードから種別が確定するため。互換で受けるだけ)
 * @param {string} mode  工程モード
 * @param {string} code  スキャンコード
 */
// 3.50 B 案：スキャンの答えの文の地点名を、工区方式で工区名が付いていなければ「工区名 地点名」に（都立公園「-3」→「W30 -3」・12/24）。
//   中の point・コード・スプレッドシートの値は変えない。見せ方の名前は pointShown に入れる（アプリの履歴・読み上げ）。
function handleScan(spreadsheetId, kind, mode, code, force, overrideWorker, confirmDeleted) {
  return withShownPoint_(spreadsheetId, handleScanBody_(spreadsheetId, kind, mode, code, force, overrideWorker, confirmDeleted));
}

// picker の blockShownLoc_・shast の BlockBoardName.of・アプリの pointname.js shownName と同じ決まり。
//   grid＝readPickerGrid_ の答え（工区方式なら freeMode・blocks [{name, rows}]・cellNames）
function shownPointName_(name, grid) {
  const s = String(name == null ? '' : name);
  const g = grid;
  if (!s || !g || !g.freeMode || !Array.isArray(g.blocks) || !g.blocks.length) return s;
  let hit = '', code = '', bhit = '';
  const cn = g.cellNames || {};
  Object.keys(cn).forEach(function(k) { const v = String(cn[k] || ''); if (v && s.indexOf(v) === 0 && v.length > hit.length) { hit = v; code = k; } });
  g.blocks.forEach(function(b) { const n = b && b.name ? String(b.name) : ''; if (n && s.indexOf(n) === 0 && n.length > bhit.length) bhit = n; });
  if (!code || bhit.length >= hit.length) return s;   // 直した名前より長い工区名で始まる＝既定の名前など＝そのまま
  const m = String(code).match(/^[A-Za-z]+(\d+)/);
  if (!m) return s;
  const row = parseInt(m[1], 10);
  let start = 0, blk = null;
  for (let i = 0; i < g.blocks.length; i++) {
    const rows = Number(g.blocks[i] && g.blocks[i].rows) || 0;
    if (row >= start + 1 && row <= start + rows) { blk = g.blocks[i]; break; }
    start += rows;
  }
  if (!blk || !blk.name) return s;
  const bn = String(blk.name);
  return s.indexOf(bn) === 0 ? s : bn + ' ' + s;
}

// 表示用の工区の情報（工区方式だけ）。スキャンのたびに _picker_data を読まないよう10分覚える（表示だけなので古くても害なし）
const DISPLAY_GRID_CACHE_SEC_ = 600;
function displayGrid_(spreadsheetId) {
  let cache = null, key = '';
  try {
    cache = CacheService.getScriptCache();
    key = 'lk_gdisp_' + String(spreadsheetId || '');
    const hit = cache.get(key);
    if (hit) return JSON.parse(hit).g || null;
  } catch (e) { cache = null; }
  let g = null;
  try {
    const grid = readPickerGrid_(openSpreadsheet_(spreadsheetId));
    if (grid && grid.freeMode && Array.isArray(grid.blocks) && grid.blocks.length) g = { freeMode: true, blocks: grid.blocks, cellNames: grid.cellNames || {} };
  } catch (e) { return null; }
  try { if (cache) cache.put(key, JSON.stringify({ g: g }), DISPLAY_GRID_CACHE_SEC_); } catch (e) {}
  return g;
}

// 答えの文の頭（または「: 」の後ろ）にある地点名を見せ方の名前に置き換える
function withShownPoint_(spreadsheetId, r) {
  try {
    if (!r || typeof r !== 'object' || !r.point || typeof r.message !== 'string') return r;
    const p = String(r.point);
    const g = displayGrid_(spreadsheetId);
    if (!g) return r;
    const sh = shownPointName_(p, g);
    if (sh === p) return r;
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    r.message = r.message.replace(new RegExp('(^|: )' + esc + '(?=$|[\\s(（])'), function(m, a) { return a + sh; });
    r.pointShown = sh;
    return r;
  } catch (e) { return r; }
}

function handleScanBody_(spreadsheetId, kind, mode, code, force, overrideWorker, confirmDeleted) {
  try {
    if (!code || !String(code).trim()) {
      return { ok: false, message: 'コードが空です' };
    }
    code = String(code).trim();

    let ss;
    try {
      ss = openSpreadsheet_(spreadsheetId);
    } catch (e) {
      return { ok: false, message: e.message };
    }

    // v2ゲート①: 旧方式ブックを拒否
    let siteId;
    try {
      siteId = getSiteIdOrThrow_(ss);
    } catch (e) {
      return { ok: false, message: e.message };
    }

    // v2.64: ラボ記録タブ案は取り下げた。現地確認・受入・風乾は実データタブへ、
    // 振り・ろか・分析は分析検体タブへ直接書く。
    // 作りかけの「ラボ記録」タブが残っていると分離構成と誤判定して
    // 「見出し『コード』が見つかりません」で止まるので、もう参照しない。
    const labSheet = null;

    // 担当者 (端末ローカルから毎回送信される)
    const worker = (overrideWorker && String(overrideWorker).trim()) ? String(overrideWorker).trim() : '';
    if (!worker) {
      return { ok: false, message: '担当者を選択してください' };
    }

    // コード解析 (v2形式 + 旧形式引き継ぎの両対応)
    const parsed = parseCodeV2(code);
    if (!parsed) {
      return { ok: false, message: 'コード形式を認識できません: ' + code + ' (例: ' + siteId + '-S-0001 / 0004-S-260715-0001)' };
    }

    // v2ゲート②: 現場ID照合 (SPEC §3.5 誤書き込み防止)
    // 旧形式コードは件名B12の英字IDと形が違うため照合しない
    // (シートのコード列に存在するかの検索自体が照合の代わりになる)
    if (parsed.format === 'v2' && parsed.siteId !== siteId) {
      return {
        ok: false,
        message: '別の現場のコードです (コード: ' + parsed.siteId + ' / この現場: ' + siteId + ')'
      };
    }

    let effectiveMode = mode;
    let autoSwitched = false;

    // ---- 3.45：VOC の作業・深度第1種タブ（V…-voc・分析の WG）----
    if (mode === 'VOC' || parsed.suffix === 'voc' || (mode === '分析' && parsed.format === 'v2' && parsed.codeType === 'WG')) {
      return handleDepth1Route_(ss, mode, parsed, worker, force);
    }

    // ---- 振り/ろか/分析 (v2: Lコード / 旧形式: 色文字+suffix コード) ----
    // v2.62: 振りコードを廃止し、ろかコード1本をラボ内で使い回す方針になった。
    // そのため接尾辞で工程を決めるのをやめ、他の工程と同じくモードボタンで決める。
    // (以前は -roka を読むと必ず「ろか」に切り替わっていたので、振りが記録できなくなる)
    // v3.28: 地下水WPの検体は「WPコード-roka」(分析検体・深度第2種3種) なので、L以外でも
    //        -roka / -huri が付いていればこちらへ回す
    if (parsed.codeType === 'L' || parsed.suffix) {
      const PHASE2_MODES = ['振り', 'ろか', '分析'];
      if (PHASE2_MODES.indexOf(effectiveMode) < 0) {
        return {
          ok: false,
          message: '分析検体のコードです。振り / ろか / 分析 のどれかを選んでください (現在: ' +
                   (effectiveMode || '未選択') + ')'
        };
      }
      const cfg2 = MODES[effectiveMode];
      const rw2 = cfg2.requireWorkers ? analysisWorkers_() : null;   // 3.51：HSS だけ
      if (rw2 && rw2.indexOf(worker) < 0) {
        return { ok: false, message: '分析モードは ' + rw2.join('・') + ' のみ使用できます (現在: ' + worker + ')' };
      }
      // v2.62: 振り/ろか/分析は分析検体シートが正本。
      // handlePhase2V2 が「分析検体に記録列があればそちら、無ければ前処理シート」を判断する。
      // ラボ記録シートを使う旧案は取り下げたので、分析検体に列がある時はそちらを優先する
      const kInfo = lookupKentaiByLCode_(ss, parsed.baseCode);
      // v3.28: Lコード以外 (WP-roka 等) は前処理シートに落とさない。見つからなければその場で止める
      if (parsed.codeType !== 'L' && parsed.format === 'v2' && !kInfo.row) {
        return { ok: false, message: 'コード ' + code + ' が分析検体シートに見つかりません' };
      }
      const kentaiReady = !!(kInfo.row && kInfo.cols &&
                             kInfo.cols[cfg2.col] && kInfo.cols[cfg2.workerCol]);
      if (labSheet && !kentaiReady) {
        return handlePhase2Lab_(ss, labSheet, effectiveMode, parsed, worker, force, autoSwitched);
      }
      return handlePhase2V2(ss, effectiveMode, cfg2, parsed, worker, force, autoSwitched);
    }

    // ---- 実データコード: phase1 ----
    if (parsed.suffix) {
      return { ok: false, message: '-huri/-roka はLコード (分析検体) にだけ付きます: ' + code };
    }
    if (!effectiveMode) {
      return { ok: false, message: 'モードを選択してください' };
    }
    const cfg = MODES[effectiveMode];
    if (!cfg) return { ok: false, message: 'モードが不正です: ' + effectiveMode };

    // 種別と行の解決
    //  - v2形式: コードの種別文字 → シート直行
    //  - 旧形式: 種別文字を信用せず4シートのコード列を横断検索
    let effectiveKind;
    let isWater;
    let resolved;
    if (parsed.format === 'v2') {
      effectiveKind = CODE_TYPE_TO_KIND[parsed.codeType];
      isWater = WATER_CODE_TYPES.indexOf(parsed.codeType) >= 0;
      resolved = resolveByCode_(ss, effectiveKind, parsed.baseCode);
      if (!resolved) {
        return { ok: false, message: 'コード ' + parsed.baseCode + ' が「' + effectiveKind + '」シートに見つかりません' };
      }
      // 3.45：深度調査の土の見せ方（V＝VOC・新しい形の D＝重金・今の形は付けない）
      if (effectiveKind === '深度調査' && !isWater) {
        resolved.depthTag = parsed.codeType === 'V' ? 'VOC' : (parsed.codeType === 'D' && depth1IsNew_(ss) ? '重金' : '');
      }
    } else {
      const found = findCodeAcrossSheets_(ss, parsed.baseCode);
      if (!found) {
        return { ok: false, message: 'コード ' + parsed.baseCode + ' がどの実データシートにも見つかりません' };
      }
      effectiveKind = found.kind;
      resolved = found.resolved;
      // 旧形式は地下水判定不可 → 深度調査シートの通常行として扱う
      isWater = false;
    }
    const kc = KIND_CONFIG[effectiveKind];

    // 分析モード権限チェック
    const rw = cfg.requireWorkers ? analysisWorkers_() : null;   // 3.51：HSS だけ
    if (rw && rw.indexOf(worker) < 0) {
      return { ok: false, message: '分析モードは ' + rw.join('・') + ' のみ使用できます (現在: ' + worker + ')' };
    }

    // ガスの分析はガスシート直書き (phase1扱い)。他種別の分析はLコードのみ。
    if (effectiveMode === '分析' && effectiveKind !== '土壌ガス') {
      // 3.45：V（VOC の入れ物）は黄色のラベルを読む（点検の直し）
      if (parsed.codeType === 'V') return { ok: false, message: '黄色のラベル（…-voc）を読んでください' };
      return { ok: false, message: '分析モードでは -roka 付きのLコードを読んでください' };
    }

    // 分離構成: 削孔は現場(shast)側の記録なのでラボアプリからは書けない
    if (labSheet && effectiveMode === '削孔') {
      return { ok: false, message: '分離構成のブックでは削孔は現場(shast)側の記録です' };
    }

    // availableModes チェック (地下水はさらに制限)
    // 3.45：VOC の土の入れ物（V）は風乾・振り・ろかが無い（黄色のラベル -voc を VOC・分析で読む）
    if (parsed.codeType === 'V' && ['風乾', '振り', 'ろか'].indexOf(effectiveMode) >= 0) {
      return { ok: false, message: 'VOC の土は風乾・ろ過がありません' };
    }
    let allowedModes = isWater ? WATER_AVAILABLE_MODES : kc.availableModes;
    // 分離構成のガス: 受入・分析はラボ記録へ。削孔は上で拒否済み → 採取(現地確認)/受入/分析
    if (labSheet && effectiveKind === '土壌ガス' && !isWater) {
      allowedModes = ['採取', '受入', '分析'];
    }
    if (allowedModes && allowedModes.indexOf(effectiveMode) < 0) {
      const label = isWater ? '地下水 (WG/WP)' : effectiveKind;
      return {
        ok: false,
        message: '「' + label + '」では「' + effectiveMode + '」モードは使えません。使用可: ' + allowedModes.join(' / ')
      };
    }

    // 状態=削除 の確認
    if (resolved.status === '削除' && !confirmDeleted) {
      return {
        ok: false,
        needConfirm: 'deleted',
        message: 'この地点は「削除」状態です。' + resolved.point +
                 (resolved.ud ? '(' + udDisplay(resolved.ud) + ')' : '') +
                 ' に ' + effectiveMode + ' を赤文字で記録しますか？',
        kind: effectiveKind,
        mode: effectiveMode,
        code: parsed.baseCode,
        autoMode: null
      };
    }

    const isDeleted = (resolved.status === '削除');
    // 分離構成: ラボ工程はラボ記録シートへ (実データシートは読み取り専用)
    if (labSheet) {
      return handlePhase1Lab_(ss, labSheet, effectiveKind, effectiveMode, parsed, worker, force, isDeleted, resolved, isWater);
    }
    return handlePhase1V2(ss, effectiveKind, effectiveMode, cfg, parsed, worker, force, isDeleted, resolved, isWater);

  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

// ========== フェーズ1 (v2: 行既知なので直接書込) ==========
function handlePhase1V2(ss, kind, mode, cfg, parsed, worker, force, isDeleted, resolved, isWater) {
  const kc = KIND_CONFIG[kind];
  const sheet = resolved.sheet;
  const foundRow = resolved.row;
  const point = resolved.point;
  const ud = resolved.ud;
  if (!point) {
    return { ok: false, message: 'コード ' + parsed.baseCode + ' の行に地点名がありません' };
  }

  // v2.62: 見出しで解決した列を使う (無ければ従来位置)
  const cols = resolved.cols || kc.workCols;
  // 採取モードは「現地確認日時」列があればそちらへ書く。
  // shast が書く「採取日時」とは別物なので、列を分けて取り合いを無くす。
  // 列がまだ無い現場では従来どおり採取列に書く (picker の追加を待たずに動かすため)
  let colKey = cfg.col, workerKey = cfg.workerCol;
  if (mode === '採取' && cols.GENCHI_T && cols.GENCHI_W) {
    colKey = 'GENCHI_T'; workerKey = 'GENCHI_W';
  }
  const targetCol = cols[colKey];
  const workerCol = cols[workerKey];
  if (!targetCol || !workerCol) {
    return { ok: false, message: kind + ' は ' + mode + ' モードに未対応です' };
  }
  const modeLabel = (colKey === 'GENCHI_T') ? '現地確認' : mode;
  const targetCell = sheet.getRange(foundRow, targetCol);

  // 二重チェック (v2.5: 地点名と経過時間を出して二重スキャンを見分けられるように)
  const existing = targetCell.getValue();
  if (existing) {
    const prevW = String(sheet.getRange(foundRow, workerCol).getDisplayValue() || '').trim();
    const ptDisp = point + (kc.hasUd ? '(' + udDisplay(ud) + ')' : (dispDepth_(kind, resolved) ? '(' + dispDepth_(kind, resolved) + ')' : ''));
    // v3.10: 記録済みでも、追加入力 (配管の現地深度 / 地下水の水位) が空ならその場で入力できるようにする。
    // 現地確認ビュー(閲覧専用)には触らず、同じモードで再スキャンしたときだけ拾う
    let needExtraOnDup = null;
    if (isWater) {
      if (WATER_EXTRA.onModes.indexOf(mode) >= 0 && resolved.cols.SUIJI && !resolved.suiji) {
        needExtraOnDup = { type: WATER_EXTRA.type, label: WATER_EXTRA.label, kind: kind + ':WATER', code: parsed.baseCode, point: point };
      }
    } else if (kc.extraCol && kc.extraOnModes && kc.extraOnModes.indexOf(mode) >= 0 && !resolved.extra) {
      needExtraOnDup = {
        type: kc.extraType || 'plain', label: kc.extraLabel || '入力',
        kind: kind, code: parsed.baseCode, point: point,
        hint: resolved.depth ? ('計画深度: ' + resolved.depth) : ''
      };
    }
    // v3.26: 記録済みでも、追加入力 (配管の現地深度 / 地下水の水位) が既に入っていれば
    // その場で訂正・削除できるよう返す (モードは問わない。成功時の extraInfo と同じ条件)
    let extraInfoOnDup = null;
    if (isWater) {
      if (resolved.cols.SUIJI && resolved.suiji) {
        extraInfoOnDup = { type: 'plain', label: '水位', kind: kind + ':WATER', code: parsed.baseCode, point: point, current: resolved.suiji };
      }
    } else if (kc.extraCol && resolved.extra) {
      extraInfoOnDup = { type: kc.extraType || 'plain', label: kc.extraLabel || '入力', kind: kind, code: parsed.baseCode, point: point, current: resolved.extra };
    }
    // v3.18: 現地確認・受入は、同じモードで再スキャンすると記録の取り消しができるようにする
    // (風乾は検体の状態が変わるため対象外。間違ったコードを読んで記録してしまった事故の救済)
    const canUndo = (modeLabel === '現地確認' || mode === '受入');
    return {
      ok: false,
      point: point, kind: kind, mode: mode,
      message: alreadyRecordedMsg_(modeLabel, existing, ptDisp, prevW),
      needExtra: needExtraOnDup,
      extraInfo: extraInfoOnDup,
      canUndo: canUndo,
      code: canUndo ? parsed.baseCode : undefined,
      modeLabel: modeLabel
    };
  }

  // 順番チェック (種別固有の modeOverrides 優先)
  const modeOverride = (kc.modeOverrides && kc.modeOverrides[mode]) || null;
  const effectivePrevCol = (modeOverride && ('prevCol' in modeOverride))
    ? modeOverride.prevCol
    : cfg.prevCol;
  if (effectivePrevCol) {
    const prevCol = cols[effectivePrevCol];
    if (prevCol) {
      const prevVal = sheet.getRange(foundRow, prevCol).getValue();
      if (!prevVal) {
        const prevName = phase1ColName(effectivePrevCol);
        if (cfg.strict) {
          return { ok: false, message: prevName + ' が未記録です。先に ' + prevName + ' を記録してください' };
        } else if (!force) {
          return {
            ok: false, needConfirm: true,
            message: prevName + ' が完了していませんが ' + mode + ' を記録しますか？',
            mode: mode, code: parsed.baseCode,
            autoMode: null
          };
        }
      }
    }
  }

  // 書込 (削除地点なら赤文字)
  const now = new Date();
  const fontColor = isDeleted ? DELETED_FONT_COLOR : null;
  targetCell.setValue(now);
  targetCell.setNumberFormat('yyyy/MM/dd HH:mm');
  targetCell.setFontColor(fontColor);
  const workerCell = sheet.getRange(foundRow, workerCol);
  workerCell.setValue(worker);
  workerCell.setFontColor(fontColor);

  // 日報 (土壌ガスは除外)。B列: 表層=上下 / 配管・深度=深度 / 地下水=「地下水」
  if (kind !== '土壌ガス') {
    try {
      let dailyBCol = '';
      if (kc.hasUd) dailyBCol = udDisplay(ud);
      else if (isWater) dailyBCol = '地下水';
      else if (cols.DEPTH) dailyBCol = dispDepth_(kind, resolved);
      // v2.67: 日付シートへの書き足しは廃止。日報は元シートから毎回集計する
    } catch (e) {}
  }

  // 追加入力ダイアログ判定
  //  - 配管: 現地確認/受入時、現地深度(K列)が空なら入力促し (空白のみ書込・既存値は保護)
  //  - 地下水 (WG/WP): 採取/受入時、深度列(C)が空なら水位入力促し
  let needExtra = null;
  if (isWater) {
    // v3.01: 「水位」列があり、かつ空のときだけ促す (列が無いブックでは何もしない)
    if (WATER_EXTRA.onModes.indexOf(mode) >= 0 && resolved.cols.SUIJI && !resolved.suiji) {
      needExtra = {
        type: WATER_EXTRA.type, label: WATER_EXTRA.label,
        kind: kind + ':WATER',   // savePickupExtra 用の識別子
        code: parsed.baseCode, point: point
      };
    }
  } else if (kc.extraCol && kc.extraOnModes &&
             kc.extraOnModes.indexOf(mode) >= 0 && !resolved.extra) {
    needExtra = {
      type: kc.extraType || 'plain', label: kc.extraLabel || '入力',
      kind: kind,
      code: parsed.baseCode, point: point,
      hint: resolved.depth ? ('計画深度: ' + resolved.depth) : ''
    };
  }

  // v3.01: 既に入っている追加入力 (配管の現地深度 / 地下水の水位) は訂正・削除できるよう返す
  let extraInfo = null;
  if (isWater) {
    if (resolved.cols.SUIJI && resolved.suiji) {
      extraInfo = { type: 'plain', label: '水位', kind: kind + ':WATER', code: parsed.baseCode, point: point, current: resolved.suiji };
    }
  } else if (kc.extraCol && resolved.extra) {
    extraInfo = { type: kc.extraType || 'plain', label: kc.extraLabel || '入力', kind: kind, code: parsed.baseCode, point: point, current: resolved.extra };
  }

  const udDispMsg = kc.hasUd ? '(' + udDisplay(ud) + ')' : (dispDepth_(kind, resolved) ? '(' + dispDepth_(kind, resolved) + ')' : (isWater ? '(地下水)' : ''));
  const delTag = isDeleted ? ' [削除地点・赤文字]' : '';
  // v3.29: 深度・配管・地下水は深度も返す。アプリの履歴と読み上げに出さないと、同じ地点の
  //        1m〜10m・地下水の区別がつかなかった (2026-10-19 墨田区で報告)
  const depthOut = kc.hasUd ? '' : (dispDepth_(kind, resolved) || (isWater ? '地下水' : ''));
  return {
    ok: true,
    message: modeLabel + ' 記録完了: ' + point + udDispMsg + ' 担当:' + worker + delTag,
    kind: kind,
    mode: mode, modeLabel: modeLabel, autoMode: null,
    point: point, ud: ud, depth: depthOut, worker: worker,
    code: parsed.baseCode,   // v3.40: アプリが現地確認の「残り」から消すのに使う
    isDeleted: isDeleted,
    needExtra: needExtra,
    extraInfo: extraInfo,
    time: Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss')
  };
}

// ========== 分離構成: フェーズ1 (ラボ記録シートへ find-or-append) ==========
// SPEC_sheet_ownership.md §3.2。実データシートは読み取り専用 (地点/状態/深度の解決のみ)。
function handlePhase1Lab_(ss, labSheet, kind, mode, parsed, worker, force, isDeleted, resolved, isWater) {
  const mc = LABREC_MODE[mode];
  if (!mc) return { ok: false, message: 'モードが不正です: ' + mode };
  const point = resolved.point;
  if (!point) {
    return { ok: false, message: 'コード ' + parsed.baseCode + ' の行に地点名がありません' };
  }

  const cols = getLabRecCols_(labSheet);
  const kindLabel = labKindLabel_(kind, resolved.ud, parsed.codeType);
  const row = findOrAppendLabRow_(labSheet, cols, parsed.baseCode, point, kindLabel);

  const targetCell = labSheet.getRange(row, cols[mc.t]);

  // 二重チェック (v2.5: 地点名と経過時間を出して二重スキャンを見分けられるように)
  const existing = targetCell.getValue();
  if (existing) {
    const prevW = String(labSheet.getRange(row, cols[mc.w]).getDisplayValue() || '').trim();
    const kc0 = KIND_CONFIG[kind];
    const ptDisp = point + ((kc0 && kc0.hasUd) ? '(' + udDisplay(resolved.ud) + ')'
                  : (dispDepth_(kind, resolved) ? '(' + dispDepth_(kind, resolved) + ')' : (isWater ? '(地下水)' : '')));
    return {
      ok: false,
      point: point, kind: kind, mode: mode,
      message: alreadyRecordedMsg_(mc.label, existing, ptDisp, prevW)
    };
  }

  // 順番チェック (ガスの分析は受入が前。それ以外は LABREC_MODE の定義)
  let prevHeader = mc.prev;
  let prevLabel = mc.prevLabel;
  if (mode === '分析' && kind === '土壌ガス') {
    prevHeader = LABREC_H.UKEIRE_T;
    prevLabel = '受入';
  }
  if (prevHeader) {
    const prevVal = labSheet.getRange(row, cols[prevHeader]).getValue();
    if (!prevVal) {
      if (mc.strict) {
        return { ok: false, message: prevLabel + ' が未記録です。先に ' + prevLabel + ' を記録してください' };
      } else if (!force) {
        return {
          ok: false, needConfirm: true,
          message: prevLabel + ' が完了していませんが ' + mc.label + ' を記録しますか？',
          mode: mode, code: parsed.baseCode,
          autoMode: null
        };
      }
    }
  }

  // 書込 (削除地点なら赤文字)
  const now = new Date();
  const fontColor = isDeleted ? DELETED_FONT_COLOR : null;
  targetCell.setValue(now);
  targetCell.setNumberFormat('yyyy/MM/dd HH:mm');
  targetCell.setFontColor(fontColor);
  const workerCell = labSheet.getRange(row, cols[mc.w]);
  workerCell.setValue(worker);
  workerCell.setFontColor(fontColor);

  // 日報 (土壌ガス除外・対象工程は DAILY_REPORT_MODES = 現行踏襲)
  if (kind !== '土壌ガス') {
    try {
      const kc = KIND_CONFIG[kind];
      let dailyBCol = '';
      if (kc && kc.hasUd) dailyBCol = udDisplay(resolved.ud);
      else if (isWater) dailyBCol = '地下水';
      else dailyBCol = dispDepth_(kind, resolved);
      // v2.67: 日付シートへの書き足しは廃止
    } catch (e) {}
  }

  // 追加入力: ラボ深度列 (§3.3 実データシートには書かない)
  //  - 配管: 受入時、ラボ深度が空なら現地深度入力を促す (計画深度をヒント表示)
  //  - 地下水 (WG/WP): 現地確認/受入時、ラボ深度が空なら水位入力を促す
  let needExtra = null;
  try {
    const labDepth = String(labSheet.getRange(row, cols[LABREC_H.LAB_DEPTH]).getDisplayValue() || '').trim();
    if (!labDepth) {
      if (isWater && WATER_EXTRA.onModes.indexOf(mode) >= 0) {
        needExtra = { type: 'plain', label: '水位', kind: kind + ':LAB', code: parsed.baseCode, point: point };
      } else if (kind === '配管・ピット・盛り土下' && mode === '受入') {
        needExtra = {
          type: 'depth-range', label: '現地深度', kind: kind + ':LAB',
          code: parsed.baseCode, point: point,
          hint: resolved.depth ? ('計画深度: ' + resolved.depth) : ''
        };
      }
    }
  } catch (e) {}

  const kc2 = KIND_CONFIG[kind];
  const udDispMsg = (kc2 && kc2.hasUd) ? '(' + udDisplay(resolved.ud) + ')'
    : (dispDepth_(kind, resolved) ? '(' + dispDepth_(kind, resolved) + ')' : (isWater ? '(地下水)' : ''));
  const delTag = isDeleted ? ' [削除地点・赤文字]' : '';
  return {
    ok: true,
    message: mc.label + ' 記録完了: ' + point + udDispMsg + ' 担当:' + worker + delTag,
    kind: kind,
    mode: mode, autoMode: null,
    point: point, ud: resolved.ud, worker: worker,
    depth: (kc2 && kc2.hasUd) ? '' : (dispDepth_(kind, resolved) || (isWater ? '地下水' : '')),   // v3.29
    isDeleted: isDeleted,
    needExtra: needExtra,
    time: Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss')
  };
}

// ========== 分離構成: フェーズ2 (Lコード 振り/ろか/分析 → ラボ記録シート) ==========
// 暫定「前処理」シートの正式な置き換え (SPEC_sheet_ownership.md §3.2)。
function handlePhase2Lab_(ss, labSheet, mode, parsed, worker, force, autoSwitched) {
  const mc = LABREC_MODE[mode];
  if (!mc) return { ok: false, message: 'モードが不正です: ' + mode };

  const info = lookupKentaiByLCode_(ss, parsed.baseCode);
  const cols = getLabRecCols_(labSheet);
  const kindLabel = info.color ? ('検体・' + info.color) : '検体';
  const row = findOrAppendLabRow_(labSheet, cols, parsed.baseCode, info.point, kindLabel);

  const targetCell = labSheet.getRange(row, cols[mc.t]);

  // 二重チェック (v2.5: 区画名・色と経過時間を出す)
  const existing = targetCell.getValue();
  if (existing) {
    const prevW = String(labSheet.getRange(row, cols[mc.w]).getDisplayValue() || '').trim();
    const ptDisp = (info.point || parsed.baseCode) + (info.color ? ' ' + info.color : '');
    return {
      ok: false,
      point: info.point || parsed.baseCode, mode: mode,
      message: alreadyRecordedMsg_(mc.label, existing, ptDisp, prevW)
    };
  }

  // 順番チェック (振り→ろか→分析)
  if (mc.prev) {
    const prevVal = labSheet.getRange(row, cols[mc.prev]).getValue();
    if (!prevVal && !force) {
      return {
        ok: false, needConfirm: true,
        message: (mc.prevLabel || '前工程') + ' が完了していませんが ' + mc.label + ' を記録しますか？',
        mode: mode, code: parsed.baseCode + '-' + (parsed.suffix || ''),
        autoMode: autoSwitched ? mode : null
      };
    }
  }

  // 書込
  const now = new Date();
  targetCell.setValue(now);
  targetCell.setNumberFormat('yyyy/MM/dd HH:mm');
  labSheet.getRange(row, cols[mc.w]).setValue(worker);

  // v2.67: 日付シートへの書き足しは廃止

  const disp = info.point ? (info.point + (info.color ? ' ' + info.color : '')) : parsed.baseCode;
  return {
    ok: true,
    message: mc.label + ' 記録完了: ' + disp + ' 担当:' + worker,
    mode: mode, autoMode: autoSwitched ? mode : null,
    point: info.point || parsed.baseCode, color: info.color, worker: worker,
    time: Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss')
  };
}

// ========== 記録の取り消し (現地確認・受入・振り・ろか・分析・v3.18〜3.19) ==========
/**
 * 間違ったコードを読んで記録してしまった事故の救済。
 * 現地確認(採取モードでGENCHI_T使用時)・受入・振り・ろか・分析に対応。
 * 風乾は対象外 (検体の状態が変わるため)。
 * 日時・担当のセルを空に戻し、前の値を「訂正履歴」シートに残す。
 */
function undoRecord(spreadsheetId, kind, baseCode, mode, worker) {
  worker = String(worker || '').trim();
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    getSiteIdOrThrow_(ss);

    // 3.45：深度第1種タブ（VOC の作業・V…-voc と WG の分析）
    const pcU = parseCodeV2(baseCode);
    if (pcU && (mode === 'VOC' || pcU.suffix === 'voc' || (mode === '分析' && pcU.format === 'v2' && pcU.codeType === 'WG'))) {
      return undoDepth1_(ss, pcU, mode, worker);
    }

    // v3.19: 振り/ろか/分析 (Lコード・分析検体シートに直接書く現行パス)
    if (mode === '振り' || mode === 'ろか' || mode === '分析') {
      const info = lookupKentaiByLCode_(ss, baseCode);
      if (!info.row || !info.cols) return { ok: false, message: 'コード ' + baseCode + ' の行が見つかりません' };
      const cfg = MODES[mode];
      const c = info.cols;
      if (!c[cfg.col] || !c[cfg.workerCol]) return { ok: false, message: mode + ' は取り消しに対応していません' };
      const targetCell = info.sheet.getRange(info.row, c[cfg.col]);
      const workerCell = info.sheet.getRange(info.row, c[cfg.workerCol]);
      const cur = String(targetCell.getDisplayValue() || '').trim();
      const curW = String(workerCell.getDisplayValue() || '').trim();
      if (!cur) return { ok: true, message: mode + 'は既に空です' };
      appendCorrectionLog_(ss, '分析検体', baseCode, info.point, mode, cur + (curW ? ' ' + curW : ''), '', worker, '取り消し');
      targetCell.setValue('');
      workerCell.setValue('');
      return { ok: true, message: mode + 'の記録を消しました (前の値: ' + cur + ' ' + curW + ')' };
    }

    const kc = KIND_CONFIG[kind];
    if (!kc) return { ok: false, message: '不明な種別: ' + kind };

    const parsed = parseCodeV2(baseCode);
    if (!parsed) return { ok: false, message: 'コード形式が不正です: ' + baseCode };

    const resolved = resolveByCode_(ss, kind, parsed.baseCode);
    if (!resolved) return { ok: false, message: 'コード ' + parsed.baseCode + ' の行が見つかりません' };

    const cols = resolved.cols;
    let colKey, workerKey, modeLabel;
    if (mode === '採取' && cols.GENCHI_T && cols.GENCHI_W) {
      colKey = 'GENCHI_T'; workerKey = 'GENCHI_W'; modeLabel = '現地確認';
    } else if (mode === '受入' && cols.UKEIRE && cols.UKEIRE_W) {
      colKey = 'UKEIRE'; workerKey = 'UKEIRE_W'; modeLabel = '受入';
    } else {
      return { ok: false, message: mode + ' は取り消しに対応していません' };
    }
    const targetCol = cols[colKey];
    const workerCol = cols[workerKey];

    const cur = String(resolved.sheet.getRange(resolved.row, targetCol).getDisplayValue() || '').trim();
    const curW = String(resolved.sheet.getRange(resolved.row, workerCol).getDisplayValue() || '').trim();
    if (!cur) return { ok: true, message: modeLabel + 'は既に空です' };

    appendCorrectionLog_(ss, kind, parsed.baseCode, resolved.point, modeLabel, cur + (curW ? ' ' + curW : ''), '', worker, '取り消し');
    resolved.sheet.getRange(resolved.row, targetCol).setValue('');
    resolved.sheet.getRange(resolved.row, workerCol).setValue('');
    return { ok: true, message: modeLabel + 'の記録を消しました (前の値: ' + cur + ' ' + curW + ')' };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

// ========== 追加入力 (配管の現地深度 / 地下水の水位) ==========
/**
 * v2: 実データシートに直接書く (地点抽出は無い)。
 * 空白の場合だけ書込み。既存値がある場合は上書きしない (現地データ保護)。
 * kind に ':WATER' サフィックスが付いていたら地下水 (深度列へ水位)。
 */
function savePickupExtra(spreadsheetId, kind, baseCode, value, editMode, worker) {
  // v3.01: editMode = '' (空のときだけ書く・従来) / 'overwrite' (訂正) / 'clear' (消す)。訂正・削除は「訂正履歴」シートに残す
  editMode = String(editMode || '').trim();
  worker = String(worker || '').trim();
  try {
    const isLab = String(kind || '').indexOf(':LAB') >= 0;
    const isWater = String(kind || '').indexOf(':WATER') >= 0;
    const realKind = String(kind || '').replace(':WATER', '').replace(':LAB', '');
    const kc = KIND_CONFIG[realKind];
    if (!kc) return { ok: false, message: '不明な種別: ' + kind };

    const ss = openSpreadsheet_(spreadsheetId);
    getSiteIdOrThrow_(ss);

    const parsed = parseCodeV2(baseCode);
    if (!parsed) return { ok: false, message: 'コード形式が不正です: ' + baseCode };

    // 分離構成: ラボ記録シートのラボ深度列へ (空白のみ。実データシートには書かない §3.3)
    if (isLab) {
      const labSheet = ss.getSheetByName(SHEET_LABREC);
      if (!labSheet) return { ok: false, message: 'ラボ記録シートが見つかりません' };
      const cols = getLabRecCols_(labSheet);
      const lastRow = labSheet.getLastRow();
      let row = -1;
      if (lastRow >= 2) {
        const codes = labSheet.getRange(2, cols[LABREC_H.CODE], lastRow - 1, 1).getDisplayValues();
        const target = parsed.baseCode.toUpperCase();
        for (let i = 0; i < codes.length; i++) {
          if (String(codes[i][0]).trim().toUpperCase() === target) { row = i + 2; break; }
        }
      }
      if (row < 0) return { ok: false, message: 'コード ' + parsed.baseCode + ' の行がラボ記録に見つかりません (先にスキャンしてください)' };
      const label = (realKind === '配管・ピット・盛り土下') ? '現地深度' : '水位';
      const cur = String(labSheet.getRange(row, cols[LABREC_H.LAB_DEPTH]).getDisplayValue() || '').trim();
      if (cur) {
        return { ok: false, message: label + ' は既に入力済み: ' + cur + ' (上書きしません)' };
      }
      let wv = String(value || '').trim();
      if (realKind === '配管・ピット・盛り土下') wv = formatDepthRange_(wv);
      if (!wv) return { ok: false, message: '入力値が空です' };
      labSheet.getRange(row, cols[LABREC_H.LAB_DEPTH]).setValue(wv);
      return { ok: true, message: label + ' を記録 (ラボ深度): ' + wv, written: wv };
    }

    const resolved = resolveByCode_(ss, realKind, parsed.baseCode);
    if (!resolved) return { ok: false, message: 'コード ' + parsed.baseCode + ' の行が見つかりません' };

    let targetCol;
    let label;
    let extraType;
    if (isWater) {
      targetCol = resolved.cols[WATER_EXTRA.col];   // 見出し「水位」で解決 (無ければ 0)
      label = WATER_EXTRA.label;
      extraType = WATER_EXTRA.type;
      if (!targetCol) {
        return { ok: false, message: 'このブックの深度調査タブに「水位」列がありません。書きません (列を足せば使えます)' };
      }
    } else {
      if (!kc.extraCol) return { ok: false, message: realKind + ' は追加入力に未対応' };
      targetCol = resolved.cols[kc.extraCol] || kc.workCols[kc.extraCol];   // v3.01: 見出し優先
      label = kc.extraLabel;
      extraType = kc.extraType;
    }

    const cur = String(resolved.sheet.getRange(resolved.row, targetCol).getDisplayValue() || '').trim();
    if (editMode === 'clear') {
      // 消す (確認は端末側で済ませている)。前の値は履歴へ
      if (!cur) return { ok: true, message: label + ' は元々空です', written: '' };
      appendCorrectionLog_(ss, realKind, parsed.baseCode, resolved.point, label, cur, '', worker, '削除');
      resolved.sheet.getRange(resolved.row, targetCol).setValue('');
      return { ok: true, message: label + ' を消しました (前の値: ' + cur + ')', written: '' };
    }
    // 空白のみ書込み (既存値は保護)。訂正は editMode='overwrite' のときだけ
    if (cur && editMode !== 'overwrite') {
      return { ok: false, message: label + ' は既に入力済み: ' + cur + ' (上書きしません)' };
    }

    let writeValue = String(value || '').trim();
    if (extraType === 'depth-range') {
      writeValue = formatDepthRange_(writeValue);
    } else if (isWater) {
      writeValue = formatWaterLevel_(writeValue);
    }
    if (!writeValue) return { ok: false, message: '入力値が空です' };

    if (cur) appendCorrectionLog_(ss, realKind, parsed.baseCode, resolved.point, label, cur, writeValue, worker, '訂正');
    resolved.sheet.getRange(resolved.row, targetCol).setValue(writeValue);
    return { ok: true, message: (cur ? label + ' を訂正: ' + cur + ' → ' : label + ' を記録: ') + writeValue, written: writeValue };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

// v3.01: 追加入力の訂正・削除を「訂正履歴」シートに残す (無ければ作る)
const SHEET_CORRECTION_LOG = '訂正履歴';
function appendCorrectionLog_(ss, kind, code, point, label, before, after, worker, action) {
  try {
    let sh = ss.getSheetByName(SHEET_CORRECTION_LOG);
    if (!sh) {
      sh = ss.insertSheet(SHEET_CORRECTION_LOG);
      sh.appendRow(['日時', '操作', '種別', 'コード', '地点', '項目', '前の値', '新しい値', '担当']);
      sh.getRange(1, 1, 1, 9).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    sh.appendRow([new Date(), action, kind, code, point, label, before, after, worker]);
  } catch (e) {}
}

// v3.15: 水位の単位自動付与 "1.25" → "1.25m" (すでに単位付きならそのまま)
function formatWaterLevel_(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  if (/m$/i.test(s)) return s;
  const num = parseFloat(s);
  if (isNaN(num)) return s;
  return num.toFixed(2) + 'm';
}

// v3.21: 配管の現地深度。以前(v7.4)は単一数値を自動で+0.5m範囲化していたが、
// ピンポイントの実測値もそのまま記録したいという要望で廃止。入力値は加工せず、単位(m)だけ自動で付ける
function formatDepthRange_(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  if (/m$/i.test(s)) return s;
  // 3.43：m を足すのは最後の文字が数字（全角も）のときだけ（「1.0〜1.5」「１．０」は今までどおり付く）。
  //        「洗浄後」「5.30（粘土の境）」や予備の名前はそのまま（picker v4.03 の決め）
  if (/^(地下水)?予備/.test(s) || !/[0-9０-９]$/.test(s)) return s;
  return s + 'm';
}

/**
 * v2.5: 「既に記録済み」メッセージを作る。
 * 地点名と「何分前か」を入れて、二重スキャン (直前) と過去の記録を見分けられるようにする。
 * @param {string} modeLabel 工程名
 * @param {*} existing セルの既存値 (Date or 文字列)
 * @param {string} pointDisp 地点表示 (例: "A1-1(上)")
 * @param {string} [worker] 記録した担当者
 */
// ========== 3.45：分析検体・深度第1種タブ（VOC の作業・VOC と地下水 WG の分析）==========
// 新しい形の現場（picker v4.04）は C 列の見出しが「VOCコード」で、土は <V のコード>-voc・地下水 WG は WG のコード。
// 今の形の現場は C 列が「コード」で中身は D と WG（VOC の作業は無い・WG の分析だけ書ける）。
const DEPTH1_HEADS_ = { VOC_T: 'VOC日時', VOC_W: 'VOC担当', BUN_T: '分析日時', BUN_W: '分析担当', POINT: '地点', DEPTH: '深度' };
function depth1Sheet_(ss) {
  const sh = ss.getSheetByName(SHEET_KENTAI_D1);
  if (!sh) return null;
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const head = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function(v) { return String(v || '').trim(); });
  const cols = {};
  Object.keys(DEPTH1_HEADS_).forEach(function(k) { const i = head.indexOf(DEPTH1_HEADS_[k]); if (i >= 0) cols[k] = i + 1; });
  const iv = head.indexOf('VOCコード'), ic = head.indexOf('コード');
  cols.CODE = iv >= 0 ? iv + 1 : (ic >= 0 ? ic + 1 : 0);
  return { sheet: sh, cols: cols, isNew: iv >= 0, lastCol: lastCol };
}
// 深度第1種タブで、C 列が target（大文字）の行。無ければ 0
function depth1FindRow_(d1, target) {
  const lastRow = d1.sheet.getLastRow();
  if (lastRow < 2 || !d1.cols.CODE) return 0;
  const vals = d1.sheet.getRange(2, d1.cols.CODE, lastRow - 1, 1).getDisplayValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0] || '').trim().toUpperCase() === target) return i + 2;
  return 0;
}
// 深度第1種タブで引くコード（大文字）。黄色のラベルは、新しい形＝C 列の VOCコード（V…-VOC）、
// 3.46：今の形（C 見出し「コード」）＝C 列の D のコードそのもの（黄色のラベル D…-voc を D の行で引く・ユーザー 12/1）
function depth1KeyOf_(d1, parsed) {
  if (parsed.suffix !== 'voc') return parsed.baseCode;
  if (d1.isNew) return parsed.baseCode + '-VOC';
  return parsed.codeType === 'D' ? parsed.baseCode : '';
}
// 深度調査タブの入れ物（V・WG）の受入日時（無ければ ''）
function depthContainerUkeire_(ss, baseCode) {
  try {
    const r = resolveByCode_(ss, '深度調査', baseCode);
    if (!r || !r.cols.UKEIRE) return '';
    return r.sheet.getRange(r.row, r.cols.UKEIRE).getValue() || '';
  } catch (e) { return ''; }
}
function handleDepth1Route_(ss, mode, parsed, worker, force) {
  const isVoc = parsed.suffix === 'voc';
  if (mode === 'VOC') {
    const d1 = depth1Sheet_(ss);
    if (!d1) return { ok: false, message: 'この現場は VOC のコードがありません' };
    if (isVoc) return handleDepth1_(ss, d1, mode, parsed, worker, force);
    // 入れ物のラベル（V・今の形の D）を読んだ＝黄色のラベルの案内（書かない）
    if (parsed.codeType === 'V' || (!d1.isNew && parsed.codeType === 'D')) return { ok: false, message: '黄色のラベル（…-voc）を読んでください' };
    if (parsed.codeType === 'WG') return { ok: false, message: '地下水（WG）は VOC の作業がありません。分析で読んでください' };
    return { ok: false, message: 'VOC のコードではありません' };
  }
  if (isVoc && mode !== '分析') return { ok: false, message: '黄色のラベル（…-voc）は「VOC」か「分析」で読んでください' };
  // 分析（V…-voc・WG）：今の分析と同じ担当の制限
  const cfgA = MODES['分析'];
  const rwA = cfgA.requireWorkers ? analysisWorkers_() : null;   // 3.51：HSS だけ
  if (rwA && rwA.indexOf(worker) < 0) {
    return { ok: false, message: '分析モードは ' + rwA.join('・') + ' のみ使用できます (現在: ' + worker + ')' };
  }
  const d1 = depth1Sheet_(ss);
  if (!d1) return { ok: false, message: '「' + SHEET_KENTAI_D1 + '」タブがありません' };
  return handleDepth1_(ss, d1, mode, parsed, worker, force);
}
function handleDepth1_(ss, d1, mode, parsed, worker, force) {
  const isVoc = parsed.suffix === 'voc';
  const inputCode = isVoc ? parsed.baseCode + '-voc' : parsed.baseCode;
  const key = depth1KeyOf_(d1, parsed);
  const row = key ? depth1FindRow_(d1, key) : 0;
  if (!row) return { ok: false, message: 'コード ' + inputCode + ' が「' + SHEET_KENTAI_D1 + '」タブに見つかりません' };
  const c = d1.cols, sh = d1.sheet;
  const tCol = mode === 'VOC' ? c.VOC_T : c.BUN_T, wCol = mode === 'VOC' ? c.VOC_W : c.BUN_W;
  if (!tCol || !wCol) return { ok: false, message: '「' + SHEET_KENTAI_D1 + '」タブに「' + (mode === 'VOC' ? 'VOC日時' : '分析日時') + '」の列が見つかりません' };
  const point = c.POINT ? String(sh.getRange(row, c.POINT).getDisplayValue() || '').trim() : '';
  const depth = c.DEPTH ? String(sh.getRange(row, c.DEPTH).getDisplayValue() || '').trim() : '';
  const ptDisp = (point || parsed.baseCode) + (depth ? '(' + depth + (isVoc ? ' VOC' : '') + ')' : '');
  const existing = sh.getRange(row, tCol).getValue();
  if (existing) {
    const prevW = String(sh.getRange(row, wCol).getDisplayValue() || '').trim();
    return { ok: false, point: point || parsed.baseCode, mode: mode, message: alreadyRecordedMsg_(mode, existing, ptDisp, prevW),
             canUndo: true, code: inputCode, modeLabel: mode };
  }
  if (!force) {
    let prevLabel = '';
    if (mode === '分析' && isVoc) { if (!(c.VOC_T && sh.getRange(row, c.VOC_T).getValue())) prevLabel = 'VOC'; }
    else if (!depthContainerUkeire_(ss, parsed.baseCode)) prevLabel = '受入';
    if (prevLabel) {
      return { ok: false, needConfirm: true, message: prevLabel + ' が完了していませんが ' + mode + ' を記録しますか？',
               mode: mode, code: inputCode, autoMode: null };
    }
  }
  const now = new Date();
  sh.getRange(row, tCol).setValue(now);
  sh.getRange(row, tCol).setNumberFormat('yyyy/MM/dd HH:mm');
  sh.getRange(row, wCol).setValue(worker);
  return { ok: true, message: mode + ' 記録完了: ' + ptDisp + ' 担当:' + worker, mode: mode, autoMode: null,
           point: point || parsed.baseCode, depth: depth + (isVoc ? ' VOC' : ''), worker: worker, code: inputCode,
           time: Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss') };
}
function undoDepth1_(ss, parsed, mode, worker) {
  const d1 = depth1Sheet_(ss);
  if (!d1) return { ok: false, message: '「' + SHEET_KENTAI_D1 + '」タブがありません' };
  const isVoc = parsed.suffix === 'voc';
  const key = depth1KeyOf_(d1, parsed);   // 3.46：今の形は D の行
  const row = key ? depth1FindRow_(d1, key) : 0;
  if (!row) return { ok: false, message: 'コード ' + parsed.baseCode + ' の行が見つかりません' };
  const tCol = mode === 'VOC' ? d1.cols.VOC_T : d1.cols.BUN_T, wCol = mode === 'VOC' ? d1.cols.VOC_W : d1.cols.BUN_W;
  if (!tCol || !wCol) return { ok: false, message: mode + ' の列が見つかりません' };
  const cur = String(d1.sheet.getRange(row, tCol).getDisplayValue() || '').trim();
  const curW = String(d1.sheet.getRange(row, wCol).getDisplayValue() || '').trim();
  if (!cur) return { ok: true, message: mode + 'は既に空です' };
  // ほかの取り消しと同じく訂正履歴に前の値を残す（点検の直し）
  const pt = String(d1.sheet.getRange(row, d1.cols.POINT || 1).getDisplayValue() || '').trim();
  appendCorrectionLog_(ss, SHEET_KENTAI_D1, isVoc ? parsed.baseCode + '-voc' : parsed.baseCode, pt, mode, cur + (curW ? ' ' + curW : ''), '', worker || '', '取り消し');
  d1.sheet.getRange(row, tCol).setValue('');
  d1.sheet.getRange(row, wCol).setValue('');
  return { ok: true, message: mode + 'の記録を消しました (前の値: ' + cur + ' ' + curW + ')' };
}

function alreadyRecordedMsg_(modeLabel, existing, pointDisp, worker) {
  const t = (existing instanceof Date) ? existing : new Date(existing);
  const valid = t && !isNaN(t.getTime());
  const when = valid ? Utilities.formatDate(t, 'Asia/Tokyo', 'MM/dd HH:mm') : String(existing);
  let ago = '';
  if (valid) {
    const diffMin = Math.floor((Date.now() - t.getTime()) / 60000);
    if (diffMin < 1)        ago = '（たった今）';
    else if (diffMin < 60)  ago = '（' + diffMin + '分前）';
    else if (diffMin < 1440) ago = '（' + Math.floor(diffMin / 60) + '時間前）';
    else                    ago = '（' + Math.floor(diffMin / 1440) + '日前）';
  }
  const who = worker ? ' ' + worker : '';
  const pt = pointDisp ? pointDisp + ' は' : '';
  return pt + modeLabel + '記録済み: ' + when + ago + who;
}

function phase1ColName(colKey) {
  switch (colKey) {
    case 'SAKKO_T':   return '削孔';
    case 'SAISHU':    return '採取';
    case 'UKEIRE':    return '受入';
    case 'FUKAN':     return '風乾';
    case 'BUNSEKI_T': return '分析';
    default: return colKey;
  }
}

// ========== フェーズ2 (v2暫定: 振り/ろか/分析(土壌) → 前処理シート) ==========
/**
 * 【暫定実装】v2では前処理シートが廃止されたが、振り/ろか/分析の
 * 日時・担当の記録先が仕様上未定のため、本スクリプトが「前処理」シートを
 * 自前で作成して記録する。書込先が正式決定したらここを差し替える。
 *
 * 行の同定: Lコード (TEDC-L-0001)。分析検体シートの Q列(振り)/R列(ろか) から
 * 区画名と色を補足して記録する (見つからなくても記録は続行)。
 */
/**
 * v2.62: 振り/ろか/分析 を分析検体シートの行に直接書く。
 * 混合すると複数地点が1検体になるので、実データシートの行では表せない。
 * 分析検体シートの1行がその検体そのものなので、そこが正本。
 * 行は必ず既にある (picker が作る) ので追記はしない。
 */
function handlePhase2Kentai_(ss, info, mode, cfg, parsed, worker, force, autoSwitched) {
  const sheet = info.sheet;
  const row = info.row;
  const c = info.cols;
  const targetCell = sheet.getRange(row, c[cfg.col]);
  const ptDisp = (info.point || parsed.baseCode) + (info.color ? ' ' + info.color : '');

  // 二重チェック
  const existing = targetCell.getValue();
  if (existing) {
    const prevW = String(sheet.getRange(row, c[cfg.workerCol]).getDisplayValue() || '').trim();
    return {
      ok: false,
      point: info.point || parsed.baseCode, mode: mode,
      message: alreadyRecordedMsg_(mode, existing, ptDisp, prevW),
      // v3.19: 振り/ろか/分析も、間違ったコードを読んでしまった事故を同じモードの再スキャンで取り消せるように
      canUndo: true,
      code: parsed.baseCode,
      modeLabel: mode
    };
  }

  // 順番チェック (前工程の列がある時だけ)
  if (cfg.prevCol && c[cfg.prevCol]) {
    const prevVal = sheet.getRange(row, c[cfg.prevCol]).getValue();
    if (!prevVal && !force) {
      return {
        ok: false, needConfirm: true,
        message: (cfg.prevLabel || '前工程') + ' が完了していませんが ' + mode + ' を記録しますか？',
        mode: mode, code: parsed.baseCode + (parsed.suffix ? '-' + parsed.suffix : ''),
        autoMode: null
      };
    }
  }

  const now = new Date();
  targetCell.setValue(now);
  targetCell.setNumberFormat('yyyy/MM/dd HH:mm');
  sheet.getRange(row, c[cfg.workerCol]).setValue(worker);

  // v2.67: 日付シートへの書き足しは廃止

  return {
    ok: true,
    message: mode + ' 記録完了: ' + ptDisp + ' 担当:' + worker,
    mode: mode, autoMode: null,
    point: info.point || parsed.baseCode, color: info.color, worker: worker,
    time: Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss')
  };
}

// 前処理シートで Lコードの行番号を返す (無ければ -1)
function findZenshoriRow_(sheet, baseCode) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const codes = sheet.getRange(2, COL_ZENSHORI.CODE, lastRow - 1, 1).getDisplayValues();
  const target = String(baseCode).toUpperCase();
  for (let i = 0; i < codes.length; i++) {
    if (String(codes[i][0]).trim().toUpperCase() === target) return i + 2;
  }
  return -1;
}

function handlePhase2V2(ss, mode, cfg, parsed, worker, force, autoSwitched) {
  // v2.58: 同じ処理が2か所にあったので lookupKentaiByLCode_ に寄せた (見出し式)
  const kentaiInfo = lookupKentaiByLCode_(ss, parsed.baseCode);
  const kentaiPoint = kentaiInfo.point;
  const kentaiColor = kentaiInfo.color;

  // v2.62: 分析検体シートに記録列があればそこへ書く (混合検体の正本はこの行)。
  // 列が無い現場では従来の前処理シートに落とす
  if (kentaiInfo.row && kentaiInfo.cols &&
      kentaiInfo.cols[cfg.col] && kentaiInfo.cols[cfg.workerCol]) {
    return handlePhase2Kentai_(ss, kentaiInfo, mode, cfg, parsed, worker, force, autoSwitched);
  }

  // 前処理シートで Lコードの行を探す (無ければ作成・追加)。
  // v3.35 Task 12d: handleScan は順番待ちをしないので、行を足す (シートを作る) ときだけシートの札 lk_<シートID> を取り、
  // 札の中でもう一度探してから足す (2台が同時に別のコードを足しても行が重ならない)。既にある行なら札は取らない
  let sheet = ss.getSheetByName(SHEET_ZENSHORI);
  let foundRow = sheet ? findZenshoriRow_(sheet, parsed.baseCode) : -1;
  if (foundRow < 0) {
    const got = license_withSheetLock_('lk_' + ss.getId(), function() {
      let sh = ss.getSheetByName(SHEET_ZENSHORI);
      if (!sh) {
        sh = ss.insertSheet(SHEET_ZENSHORI);
        sh.getRange(1, 1, 1, ZENSHORI_HEADER.length).setValues([ZENSHORI_HEADER]);
        sh.getRange(1, 1, 1, ZENSHORI_HEADER.length).setFontWeight('bold');
        sh.setFrozenRows(1);
      }
      let r = findZenshoriRow_(sh, parsed.baseCode);
      if (r < 0) {
        r = Math.max(sh.getLastRow(), 1) + 1;
        sh.getRange(r, COL_ZENSHORI.CODE).setValue(parsed.baseCode);
        if (kentaiPoint) sh.getRange(r, COL_ZENSHORI.POINT).setValue(kentaiPoint);
        if (kentaiColor) sh.getRange(r, COL_ZENSHORI.COLOR).setValue(kentaiColor);
      }
      return { sheet: sh, row: r };
    }, function() { return null; });
    if (!got) return { ok: false, reason: 'busy', message: LICENSE_MSG_.busy };   // 何も書いていない
    sheet = got.sheet;
    foundRow = got.row;
  }

  const targetCol = COL_ZENSHORI[cfg.col];
  const workerCol = COL_ZENSHORI[cfg.workerCol];
  const targetCell = sheet.getRange(foundRow, targetCol);

  // 二重チェック (v2.5: 区画名・色と経過時間を出す)
  const existing = targetCell.getValue();
  if (existing) {
    const prevW = String(sheet.getRange(foundRow, workerCol).getDisplayValue() || '').trim();
    const ptDisp = (kentaiPoint || parsed.baseCode) + (kentaiColor ? ' ' + kentaiColor : '');
    return {
      ok: false,
      point: kentaiPoint || parsed.baseCode, mode: mode,
      message: alreadyRecordedMsg_(mode, existing, ptDisp, prevW)
    };
  }

  // 順番チェック
  if (cfg.prevCol) {
    const prevVal = sheet.getRange(foundRow, COL_ZENSHORI[cfg.prevCol]).getValue();
    if (!prevVal && !force) {
      return {
        ok: false, needConfirm: true,
        message: (cfg.prevLabel || '前工程') + ' が完了していませんが ' + mode + ' を記録しますか？',
        mode: mode, code: parsed.baseCode + '-' + (cfg.expectedSuffix || parsed.suffix),
        autoMode: autoSwitched ? mode : null
      };
    }
  }

  // 書込
  const now = new Date();
  targetCell.setValue(now);
  targetCell.setNumberFormat('yyyy/MM/dd HH:mm');
  sheet.getRange(foundRow, workerCol).setValue(worker);

  // v2.67: 日付シートへの書き足しは廃止

  const disp = kentaiPoint ? (kentaiPoint + (kentaiColor ? ' ' + kentaiColor : '')) : parsed.baseCode;
  return {
    ok: true,
    message: mode + ' 記録完了: ' + disp + ' 担当:' + worker,
    mode: mode, autoMode: autoSwitched ? mode : null,
    point: kentaiPoint || parsed.baseCode, color: kentaiColor, worker: worker,
    time: Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss')
  };
}

// ========== パスワード認証 ==========
function hashPassword_(password) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, PASSWORD_SALT + String(password), Utilities.Charset.UTF_8
  );
  return raw.map(function(b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function getStoredPasswordHash_() {
  const props = PropertiesService.getScriptProperties();
  let h = props.getProperty(PROP_PASSWORD_HASH);
  if (!h) {
    h = hashPassword_(DEFAULT_PASSWORD);
    props.setProperty(PROP_PASSWORD_HASH, h);
  }
  return h;
}

function verifyPassword(password) {
  const ok = hashPassword_(String(password || '')) === getStoredPasswordHash_();
  return ok ? { ok: true } : { ok: false, message: 'パスワードが違います' };
}

function changePassword(oldPassword, newPassword) {
  if (hashPassword_(String(oldPassword || '')) !== getStoredPasswordHash_()) {
    return { ok: false, message: '現在のパスワードが違います' };
  }
  const np = String(newPassword || '').trim();
  if (!/^\d{4}$/.test(np)) {
    return { ok: false, message: '新しいパスワードは4桁の数字にしてください' };
  }
  PropertiesService.getScriptProperties().setProperty(PROP_PASSWORD_HASH, hashPassword_(np));
  return { ok: true, message: 'パスワードを変更しました' };
}

// ========== 担当者管理 ==========
function getWorkerList() {
  const props = PropertiesService.getScriptProperties();
  let added = [];
  try {
    const json = props.getProperty(workersPropKey_());
    if (json) added = JSON.parse(json);
  } catch (e) {}
  const base = isLegacyWorkers_() ? DEFAULT_WORKERS : [];   // 3.51：HSS 以外は既定の名前なし
  const merged = base.concat(added.filter(function(n) { return base.indexOf(n) < 0; }));
  return { workers: merged, current: '' };
}

function addWorker(name) {
  name = String(name || '').trim();
  if (!name) return { ok: false, message: '名前が空です' };
  const props = PropertiesService.getScriptProperties();
  const pkey = workersPropKey_(), base = isLegacyWorkers_() ? DEFAULT_WORKERS : [];   // 3.51：会社ごと
  let added = [];
  try {
    const json = props.getProperty(pkey);
    if (json) added = JSON.parse(json);
  } catch (e) {}
  if (base.indexOf(name) >= 0 || added.indexOf(name) >= 0) {
    return { ok: false, message: '既に登録されています: ' + name };
  }
  added.push(name);
  props.setProperty(pkey, JSON.stringify(added));
  return { ok: true, workers: base.concat(added) };
}

// ========== 現場切替 ==========
// 3.49：件名タブの A1 が「件名」なら B1（picker の現場名）。無い・空は ''
function kenmeiSiteName_(ss) {
  try {
    const sh = ss.getSheetByName(SHEET_KENMEI);
    if (!sh) return '';
    const v = sh.getRange(1, 1, 1, 2).getDisplayValues()[0];
    return String(v[0] || '').trim() === '件名' ? String(v[1] || '').trim() : '';
  } catch (e) { return ''; }
}

/**
 * v2: ブック検証を兼ねる。旧方式ブック (B12なし) はここで弾く。
 */
function getSpreadsheetMeta(spreadsheetId) {
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    const siteId = getSiteId_(ss);
    if (!siteId) {
      return { ok: false, message: 'このブックは旧方式です (件名B12に現場IDなし)。旧アプリ「shast LAB」で開いてください' };
    }
    // structure: 分離構成 (ラボ記録あり) or 現行構成
    // v2.64: 分離構成(ラボ記録タブ)は廃止。実データタブに現地確認列があるかで判定する
    let structure = '現行構成';
    try {
      const hy = getKindSheet_(ss, '表層土壌');
      if (hy) {
        const hc = resolveWorkCols_(hy, KIND_CONFIG['表層土壌']);
        if (hc.GENCHI_T) structure = '現地確認あり';
      }
    } catch (e) {}
    // 3.49：現場の名前は件名タブの B1（picker の現場名・マージで書き換わる）。空・タブ無しはファイル名（picker の依頼 12/17）
    return { ok: true, id: ss.getId(), name: kenmeiSiteName_(ss) || ss.getName(), url: ss.getUrl(), siteId: siteId, structure: structure };
  } catch (e) {
    return { ok: false, message: 'スプレッドシートを開けません: ' + e.message };
  }
}

// ========== 日報 ==========
// v2.67: 日付シートを作るのをやめ、元のシートから毎回集計する。
//  - シートが増えない
//  - 元シートを直接直しても日報に反映される
//  - 対象は 現地確認 / 受入 / 風乾 (実データタブ) と 振り / ろか (分析検体タブ)。
//    分析は別の技術者が別の報告書で出すので載せない。
//    v2.68 で土壌ガス、v2.89 で現地確認を載せた (現場の人が日報で件数を見るため)。
//  - 行ごとの種別 (kinds) も返す。アプリ側で種別タブと担当者の絞り込みをする。
//    シートに端末IDは無いので「端末ごと」は「いま選んでいる担当者」で代用している
const DAILY_REPORT_MODES = ['現地確認', '受入', '風乾', '振り', 'ろか', 'VOC', '分析'];   // 3.45：VOC と分析も（ユーザー決定 11/30＝分析は全部載せる）
const DAILY_REPORT_HEADER = ['地点', '上下/深度/色', '工程', '日時', '担当者', 'コード', 'ラベル印刷'];

/** '2026/09/09 14:51' → '2026-09-09' (読めなければ空) */
function dateKeyOf_(s) {
  const m = String(s == null ? '' : s).trim().match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (!m) return '';
  return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}

/**
 * 元のシートから日報の元ネタを全部集める。
 * @return {Array} [{ dateKey, time, point, ud, mode, worker, code }]
 */
function collectDailyRows_(ss) {
  const out = [];
  // v2.88: kind (種別) も持たせる。アプリの日報が種別タブで絞り込めるように
  const push = function(timeStr, point, ud, mode, worker, code, kind) {
    const dk = dateKeyOf_(timeStr);
    if (!dk || !point) return;
    out.push({ dateKey: dk, time: String(timeStr).trim(), point: point,
               ud: ud || '', mode: mode, worker: worker || '', code: code || '',
               kind: kind || '' });
  };

  // --- 実データタブ: 受入 / 風乾 ---
  // v2.68: 土壌ガスも対象に入れた。ガスは風乾が無いので受入だけが載る
  // v2.85: ガスは上下も深度も無く2列目が空になるため、後から見て土壌と
  //        区別がつかないとラボから指摘。2列目に「ガス」と入れる
  ['表層土壌', '土壌ガス', '配管・ピット・盛り土下', '深度調査'].forEach(function(kind) {
    const cfg = KIND_CONFIG[kind];
    const sheet = cfg ? getKindSheet_(ss, kind) : null;
    if (!sheet) return;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return;
    const w = resolveWorkCols_(sheet, cfg);
    let maxCol = 1;
    Object.keys(w).forEach(function(k) {
      if (k !== '__lastCol' && typeof w[k] === 'number' && w[k] > maxCol) maxCol = w[k];
    });
    maxCol = Math.min(Math.max(maxCol, w.__lastCol), sheet.getMaxColumns());
    const v = sheet.getRange(2, 1, lastRow - 1, maxCol).getDisplayValues();
    v.forEach(function(r) {
      const get = function(c) {
        return (c && c >= 1 && c <= r.length) ? String(r[c - 1] == null ? '' : r[c - 1]).trim() : '';
      };
      if (get(w.STATUS) === '削除') return;
      const point = get(w.POINT);
      const ud = (kind === '土壌ガス') ? 'ガス'
               : (cfg.hasUd ? udDisplay(get(w.UD)) : ((w.GENCHI_DEPTH && get(w.GENCHI_DEPTH)) || get(w.DEPTH)));   // 3.43：現地深度を優先
      // v3.17: 水位があれば「上下/深度/色」欄に付記する (地下水行のみ値がある。
      //        値の有無だけで判定し、コード種別からは判定しない＝シートの値をそのまま引用する方針)
      const suiji = w.SUIJI ? get(w.SUIJI) : '';
      const udWithWater = suiji ? (ud ? ud + ' 水位' + suiji : '水位' + suiji) : ud;
      const code = get(w.CODE);
      // v2.89: 現地確認も載せる。現場の人が日報で件数を見られるように
      //        (列が無い現場では w.GENCHI_T が undefined なので黙って飛ばす)
      if (w.GENCHI_T) push(get(w.GENCHI_T), point, udWithWater, '現地確認', get(w.GENCHI_W), code, kind);
      push(get(w.UKEIRE), point, udWithWater, '受入', get(w.UKEIRE_W), code, kind);
      push(get(w.FUKAN),  point, udWithWater, '風乾', get(w.FUKAN_W),  code, kind);
      // 3.45：分析も載せる（ガスの分析日時など。列が無い種別は飛ばす）
      if (w.BUNSEKI_T) push(get(w.BUNSEKI_T), point, udWithWater, '分析', get(w.BUNSEKI_W), code, kind);
    });
  });

  // --- 分析検体タブ: 振り / ろか ---
  // v3.28: 分析検体・深度第2種3種 (深度の土壌行・地下水WP行) も同じ形なので一緒に拾う
  [SHEET_KENTAI, SHEET_KENTAI_D23].forEach(function(sheetName) {
    const ks = ss.getSheetByName(sheetName);
    if (!ks) return;
    const lastRow = ks.getLastRow();
    if (lastRow < 2) return;
    const c = getKentaiCols_(ks);
    if (!c.HURI_T && !c.ROKA_T) return;   // 記録列がまだ無い現場
    const v = ks.getRange(2, 1, lastRow - 1, c.lastCol).getDisplayValues();
    v.forEach(function(r) {
      const get = function(col) {
        return (col && col >= 1 && col <= r.length) ? String(r[col - 1] == null ? '' : r[col - 1]).trim() : '';
      };
      const dep = c.depth ? get(c.depth) : '';
      const point = get(c.kuga) + (dep ? ' ' + dep : '');
      const color = get(c.kuro) ? '黒' : (get(c.aka) ? '赤' : (get(c.ao) ? '青' : ''));
      const code = get(c.roka) || get(c.huri);
      if (c.HURI_T) push(get(c.HURI_T), point, color, '振り', get(c.HURI_W), code, '分析検体');
      if (c.ROKA_T) push(get(c.ROKA_T), point, color, 'ろか', get(c.ROKA_W), code, '分析検体');
      if (c.BUNSEKI_T) push(get(c.BUNSEKI_T), point, color, '分析', get(c.BUNSEKI_W), code, '分析検体');   // 3.45
    });
  });

  // --- 3.45：分析検体・深度第1種タブ：VOC の作業・分析（VOC の土 V…-voc と地下水 WG）---
  const d1 = depth1Sheet_(ss);
  if (d1 && d1.sheet.getLastRow() >= 2) {
    const dv = d1.sheet.getRange(2, 1, d1.sheet.getLastRow() - 1, d1.lastCol).getDisplayValues();
    dv.forEach(function(r) {
      const get = function(col) { return (col && col >= 1 && col <= r.length) ? String(r[col - 1] == null ? '' : r[col - 1]).trim() : ''; };
      const code = get(d1.cols.CODE);
      // 3.46：今の形（C＝コード）の D の行も VOC の土
      const dep = get(d1.cols.DEPTH), tg = (/-VOC$/i.test(code) || (!d1.isNew && /^[A-Z]{4}-D-\d{4}$/i.test(code))) ? 'VOC' : '';
      const ud = (dep && tg) ? dep + ' ' + tg : (dep || tg);   // 深さが空なら印だけ（点検の直し）
      push(get(d1.cols.VOC_T), get(d1.cols.POINT), ud, 'VOC', get(d1.cols.VOC_W), code, '深度調査');
      push(get(d1.cols.BUN_T), get(d1.cols.POINT), ud, '分析', get(d1.cols.BUN_W), code, '深度調査');
    });
  }

  return out;
}

// ========== ラベル用の現場名 ==========
// 件名シートには現場IDしか無く現場名が無い。ブック名は長すぎるので、
// 端末で入力した短い名前をここ (スクリプトプロパティ) に覚えておく。
// ブックIDをキーにするので、どの端末から見ても同じ名前が出る。
const PROP_LABEL_SITE_PREFIX = 'lab2_label_site_';

function getLabelSiteName(spreadsheetId) {
  try {
    const id = parseSpreadsheetIdFromInput(spreadsheetId);
    if (!id) return { ok: false, message: '現場が未設定です' };
    const saved = PropertiesService.getScriptProperties()
      .getProperty(PROP_LABEL_SITE_PREFIX + id);
    if (saved) return { ok: true, name: saved, saved: true };
    // 未設定なら候補を返す (画面で直せる)。v3.31: ブック名ではなく件名シートの
    // 「ラベル略件名」(pickerが件名の先頭8文字を入れる) → 無ければ「件名」の先頭6文字 (ユーザー指定)
    let suggest = '';
    try {
      const ss = SpreadsheetApp.openById(id);
      const k = getKenmeiMap_(ss);
      suggest = String(k['ラベル略件名'] || k['件名'] || ss.getName() || '').trim().slice(0, 6);
    } catch (e) {}
    return { ok: true, name: suggest, saved: false };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

// ========== 揃いラベル (機能B) の印刷履歴 ==========
// 3日/7日で遡ると同じ検体を二度刷りしかねないので、刷ったコードを覚えておく。
// キーは接尾辞まで含めた文字列 (BQYR-L-0006-roka)。ろかと振りは別扱い。
// 置き場は lab-kanri 専用の新しいシート (分析検体シートは picker のもの)。
const SHEET_LABELLOG = 'ラベル印刷履歴';
const LABELLOG_HEADER = ['コード', '印刷日時'];

function getLabelLogSheet_(ss, createIfMissing) {
  let sheet = ss.getSheetByName(SHEET_LABELLOG);
  if (!sheet && createIfMissing) {
    sheet = ss.insertSheet(SHEET_LABELLOG);
    sheet.getRange(1, 1, 1, LABELLOG_HEADER.length).setValues([LABELLOG_HEADER])
      .setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 200);
    sheet.setColumnWidth(2, 140);
  }
  return sheet;
}

/** 刷ったことのあるコード一覧を { コード: 印刷日時 } で返す。 */
function getLabelPrinted(spreadsheetId) {
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    const sheet = getLabelLogSheet_(ss, false);
    const map = {};
    if (!sheet || sheet.getLastRow() < 2) return { ok: true, map: map };
    const v = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
    v.forEach(function(r) {
      const code = String(r[0] || '').trim();
      if (code) map[code] = String(r[1] || '').trim();
    });
    return { ok: true, map: map };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

/** 刷ったコードを記録する (既にあれば日時を更新、無ければ追記)。 */
function markCodeLabelPrinted(spreadsheetId, codes) {
  try {
    const list = (codes || []).map(function(c) { return String(c || '').trim(); })
      .filter(Boolean);
    if (!list.length) return { ok: false, message: '対象のコードがありません' };
    const ss = openSpreadsheet_(spreadsheetId);
    const sheet = getLabelLogSheet_(ss, true);
    const stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');

    const last = sheet.getLastRow();
    const rowOf = {};
    if (last >= 2) {
      sheet.getRange(2, 1, last - 1, 1).getDisplayValues().forEach(function(r, i) {
        const code = String(r[0] || '').trim();
        if (code) rowOf[code] = i + 2;
      });
    }
    const append = [];
    list.forEach(function(code) {
      if (rowOf[code]) {
        sheet.getRange(rowOf[code], 2).setNumberFormat('@').setValue(stamp);
      } else if (append.indexOf(code) < 0) {
        append.push(code);
      }
    });
    if (append.length) {
      const start = sheet.getLastRow() + 1;
      sheet.getRange(start, 1, append.length, 2).setNumberFormat('@')
        .setValues(append.map(function(c) { return [c, stamp]; }));
    }
    return { ok: true, count: list.length, stamp: stamp };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

function setLabelSiteName(spreadsheetId, name) {
  try {
    const id = parseSpreadsheetIdFromInput(spreadsheetId);
    if (!id) return { ok: false, message: '現場が未設定です' };
    const v = String(name || '').trim().slice(0, 20);
    PropertiesService.getScriptProperties().setProperty(PROP_LABEL_SITE_PREFIX + id, v);
    return { ok: true, name: v };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

/**
 * 日報データを返す。
 * v3.22: 日付を切り替えるたびに毎回全シートを読み直すと検体数の多い現場で重いため、
 *        1回で全期間分を返す方式に変更。日付の絞り込みはアプリ側(クライアント)で行う。
 *        date引数は後方互換のため残すが使わない。
 */
function getDailyReportData(spreadsheetId, date) {
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    const today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
    const all = collectDailyRows_(ss);
    const dates = distinctDatesDesc_(all);
    const printed = (getLabelPrinted(spreadsheetId).map) || {};
    const sorted = all.slice().sort(function(a, b) { return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0); });
    const rows = sorted.map(function(x) {
      return [x.point, x.ud, x.mode, x.time, x.worker, x.code,
              printed[String(x.code).toUpperCase()] || ''];
    });
    // v2.88: 行ごとの種別を rows と同じ並びで返す (アプリの種別タブ用)。
    //        表に列は増やさない (印刷の見た目を変えないため)
    const kinds = sorted.map(function(x) { return x.kind || ''; });
    // v3.22: 行ごとの日付キー (アプリ側で日付フィルタするのに使う)
    const dateKeys = sorted.map(function(x) { return x.dateKey; });
    const kenmei = getKenmeiMap_(ss);
    return { ok: true, today: today, header: DAILY_REPORT_HEADER.slice(),
             pickerGrid: readPickerGrid_(ss),   // v3.41: 本日の地点の順に使う
             rows: rows, kinds: kinds, dateKeys: dateKeys, dates: dates, kenmei: kenmei };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

// v3.22: 件名シートの見出し→値のマップ。日報の見出しに出す
// (件名 / 件名(表層土壌) / 件名(土壌ガス) / 件名(配管・ピット・盛土下) / 件名(深度調査) / 件名(測量) 等)
function getKenmeiMap_(ss) {
  const map = {};
  try {
    const sheet = ss.getSheetByName(SHEET_KENMEI);
    if (!sheet) return map;
    const lastRow = Math.min(sheet.getLastRow(), 20);
    if (lastRow < 1) return map;
    const vals = sheet.getRange(1, 1, lastRow, 2).getDisplayValues();
    vals.forEach(function(r) {
      const k = String(r[0] || '').trim();
      const v = String(r[1] || '').trim();
      if (k) map[k] = v;
    });
  } catch (e) {}
  return map;
}

/** 日報シート名 (yyyy-MM-dd) を新しい順で返す */
/** v2.67: 集計結果から「記録がある日」を新しい順で取り出す */
function distinctDatesDesc_(all) {
  const seen = {};
  const out = [];
  (all || []).forEach(function(x) {
    if (x.dateKey && !seen[x.dateKey]) { seen[x.dateKey] = true; out.push(x.dateKey); }
  });
  out.sort(function(a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
  return out;
}

/** v2.4: 日報が存在する日付の一覧 (カレンダー用) */
function listDailyReportDates(spreadsheetId) {
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    return { ok: true, dates: distinctDatesDesc_(collectDailyRows_(ss)) };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

// ========== ビュー用データ (APK 互換フォーマット) ==========
/**
 * 分析検体シート (列は見出しで決める)。
 * v3.28: 分析検体・深度第2種3種 の行も「分析検体と同じ列並び」に直して後ろに足す
 *        (区画=「地点 深度」・種別=「深度2,3種」)。行ごとの hints (=深度調査) と codes (D/WPコード)
 *        を rows と同じ並びで返す。分析検体・深度第1種 (VOC) は voc に別で返す (揃いラベルは無い)。
 *        「分析検体」が無い現場 (深度調査だけ) は見出しを雛形で作る。
 */
function getKentaiData(spreadsheetId) {
  const str = function(v) { return String(v == null ? '' : v); };
  const trim = function(v) { return str(v).trim(); };
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    const sheet = ss.getSheetByName(SHEET_KENTAI);
    const d23 = ss.getSheetByName(SHEET_KENTAI_D23);
    const d1 = ss.getSheetByName(SHEET_KENTAI_D1);
    if (!sheet && !d23 && !d1) {
      return { ok: false, message: '分析検体シートが見つかりません' };
    }
    // v2.58: 列数の決め打ちをやめ、シートの全列を返す。どの列が何かは cols で伝える
    let header, rows = [], cols;
    if (sheet && sheet.getLastRow() >= 1) {
      cols = getKentaiCols_(sheet);
      const display = sheet.getRange(1, 1, sheet.getLastRow(), cols.lastCol).getDisplayValues();
      header = display[0].map(str);
      rows = display.slice(1).map(function(r) { return r.map(str); });
    } else {
      header = KENTAI_STD_HEADER.slice();
      cols = kentaiColsCore_(header, null);
    }
    const hints = rows.map(function() { return ''; });
    const codes = rows.map(function() { return ''; });
    const colorOf = function(r) {
      return trim(r[cols.kuro - 1]) ? '黒' : (trim(r[cols.aka - 1]) ? '赤' : (trim(r[cols.ao - 1]) ? '青' : ''));
    };

    if (d23 && d23.getLastRow() >= 2) {
      const dv = d23.getRange(1, 1, d23.getLastRow(), Math.max(d23.getLastColumn(), 1)).getDisplayValues();
      const dh = dv[0].map(trim);
      const iPt = dh.indexOf('地点'), iDep = dh.indexOf('深度'), iCode = dh.indexOf('コード');
      // 2026-10-11以前のpickerは深度の検体も「分析検体」に出していた (ゲンキー等)。
      // ラボはそちらのコードで既に刷って作業しているので、同じ 地点+深度+色 の行は足さない (二重ラベル防止)
      const exist = {};
      rows.forEach(function(r) { exist[trim(r[cols.kuga - 1]) + '|' + colorOf(r)] = true; });
      // pickerの出力で同じ行(ろかコードまで同一)が2回入ることがある (2026-10-16 墨田区で98件)。
      // ろかスキャンは最初の行に書くので、2回目以降は出さない (二重ラベル防止)
      const iRoka = cols.roka - 1;
      const seenRoka = {};
      rows.forEach(function(r) { const k = trim(r[iRoka]).toUpperCase(); if (k) seenRoka[k] = true; });
      dv.slice(1).forEach(function(r) {
        const pt = iPt >= 0 ? trim(r[iPt]) : '';
        if (!pt) return;
        const dep = iDep >= 0 ? trim(r[iDep]) : '';
        const kuga = dep ? pt + ' ' + dep : pt;
        const out = header.map(function(h) {
          h = trim(h);
          if (h === '区画') return kuga;
          if (h === '種別') return '深度2,3種';
          const j = dh.indexOf(h);
          return j >= 0 ? str(r[j]) : '';
        });
        if (exist[kuga + '|' + colorOf(out)]) return;
        const rk = trim(out[iRoka]).toUpperCase();
        if (rk && seenRoka[rk]) return;
        if (rk) seenRoka[rk] = true;
        rows.push(out);
        hints.push('深度調査');
        codes.push(iCode >= 0 ? trim(r[iCode]) : '');
      });
    }

    const voc = [];
    if (d1 && d1.getLastRow() >= 2) {
      const vv = d1.getRange(1, 1, d1.getLastRow(), Math.max(d1.getLastColumn(), 1)).getDisplayValues();
      const vh = vv[0].map(trim);
      const ix = function(n) { return vh.indexOf(n); };
      vv.slice(1).forEach(function(r) {
        const g = function(n) { const j = ix(n); return j >= 0 ? trim(r[j]) : ''; };
        if (!g('地点')) return;
        // 3.45：新しい形は見出し「VOCコード」（V…-voc・WG）。VOC の作業・分析の日時と担当も返す
        voc.push({ point: g('地点'), depth: g('深度'), code: g('VOCコード') || g('コード'), soroi: g('検体揃い状況'),
                   vocTime: g('VOC日時'), vocWorker: g('VOC担当'), bunsekiTime: g('分析日時'), bunsekiWorker: g('分析担当') });
      });
    }

    // アプリ用は 0 始まりに直して渡す
    return { ok: true, name: '分析検体', header: header, rows: rows, hints: hints, codes: codes, voc: voc,
             pickerGrid: readPickerGrid_(ss),   // v3.41: 名前の見出しの対応表
             cols: {
      kuga: cols.kuga - 1, kuro: cols.kuro - 1, aka: cols.aka - 1, ao: cols.ao - 1,
      soroi: cols.soroi - 1, huri: cols.huri - 1, roka: cols.roka - 1
    } };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

/**
 * 4種の実データシートを一括で読んで正規化して返す (APK 4種チップ用)。
 * 正規化 rows (先頭9列は旧版と同一フォーマット。以降は末尾に追加):
 *   [地点, 上下, 深度, 削孔日時, 削孔担当, 採取日時, 採取担当, 受入日時, 受入担当,
 *    9=コード, 10=現地確認日時, 11=現地確認担当, 12=風乾日時, 13=風乾担当, 14=状態,
 *    15=現地深度 (v3.02・配管のみ、他は空),
 *    16=水位 (v3.08・深度調査の地下水行のみ、他は空)]
 * 状態=削除 の行は除外。
 * 注: 地下水行 (WG/WP) は深度調査シートに同居しているのでそのまま含まれる (深度=2列目は空。水位は16列目)。
 */
function getSaishuAll(spreadsheetId) {
  try {
    const ss = openSpreadsheet_(spreadsheetId);
    // 分離構成なら受入はラボ記録から結合 (実データシートに受入列は無い)
    const labMap = buildLabUkeireMap_(ss);
    // APK側のキーは旧表記「配管・ピット・盛土下」なのでキー名は旧のまま返す
    const kindMap = {
      '表層土壌': '表層土壌',
      '土壌ガス': '土壌ガス',
      '配管・ピット・盛土下': '配管・ピット・盛り土下',
      '深度調査': '深度調査'
    };
    const result = {};
    Object.keys(kindMap).forEach(function(apkKey) {
      result[apkKey] = readKindWorkRows_(ss, kindMap[apkKey], labMap);
    });
    // v3.40: 深度の穴の「実際に掘った深さ」(掘削完了タブの検測)。現地確認の「残り」で、浅く止めた穴の
    //        予定より深い袋を数えないために使う。古いアプリは知らない項目を無視する
    return { ok: true, kinds: result, depthDone: readDepthDone_(ss), pickerGrid: readPickerGrid_(ss) };
  } catch (e) {
    return { ok: false, message: 'エラー: ' + e.message };
  }
}

/**
 * v3.41: picker の名前の見出し（北1・Aa・南-1 など）の対応表。_picker_data タブ（A1＝印・A2＝meta・A3〜＝JSON を分けた文字列）の
 * site.grid から pointNames・axisOrder・rowNames・colNames だけを取り出す。
 * 返す値：null＝表の無い現場（タブ無し・印違い・pointNames 無し）／{pointNames, axisOrder, rowNames, colNames}／{error}＝読めない。
 * _picker_data は図面入りだと数MBあるので、毎回は A2 の savedAt だけ読み、控え（6時間）と同じなら控えを返す。
 * 控えが 100KB を超えるときは控えない（毎回読む）。
 */
const PICKER_GRID_TAB_ = '_picker_data';
const PICKER_GRID_MARK_ = '__PICKER_V1__';
const PICKER_GRID_CACHE_SEC_ = 21600;
const PICKER_GRID_CACHE_MAX_ = 100 * 1024;
function readPickerGrid_(ss) {
  // 中で何が起きても答え全体（getSaishuAll など）を壊さない
  try { return readPickerGridInner_(ss); }
  catch (e) { Logger.log('対応表を読めない: ' + e); return { error: '対応表を読めません（' + (e && e.message ? e.message : e) + '）' }; }
}
function readPickerGridInner_(ss) {
  let cache = null, ckey = '', cached = null;
  try {
    cache = CacheService.getScriptCache();
    ckey = 'lk_grid2_' + ss.getId();   // 3.50：工区の情報を足したので前の版（lk_grid_）の控えは使わない
    const hit = cache.get(ckey);
    if (hit) cached = JSON.parse(hit);
  } catch (e) { cache = null; cached = null; }
  // さっきまで表のあった本が今は読めない（picker が消してから書き直す途中など）ときは、null（表の無い現場）ではなく {error}。
  // null だとアプリが表なしの読み方で名前の地点を英字＋数字の区画と読み違えるおそれがあるため
  const missing = function() {
    return (cached && cached.grid && cached.grid.pointNames) ? { error: '対応表を読めません（picker が書き直している途中かもしれません）' } : null;
  };
  const sheet = ss.getSheetByName(PICKER_GRID_TAB_);
  if (!sheet) return missing();
  const head = sheet.getRange(1, 1, 2, 1).getValues();
  if (String(head[0][0] || '').trim() !== PICKER_GRID_MARK_) return missing();
  let meta;
  try { meta = JSON.parse(String(head[1][0] || '')); } catch (e) { return { error: '対応表の meta が読めません' }; }
  const chunks = Number(meta && meta.chunks), length = Number(meta && meta.length), savedAt = String((meta && meta.savedAt) || '');
  if (!(chunks >= 1) || !(length >= 0)) return { error: '対応表の meta が読めません' };
  if (cached && savedAt && cached.savedAt === savedAt) return cached.grid;
  let grid;
  try {
    if (sheet.getLastRow() < 2 + chunks) throw new Error('chunks が足りません');
    const parts = sheet.getRange(3, 1, chunks, 1).getValues().map(function(r) { return String(r[0] == null ? '' : r[0]); });
    const json = parts.join('');
    if (json.length !== length) throw new Error('長さが合いません');
    const data = JSON.parse(json);
    const g = data && data.site && data.site.grid;
    if (!g || !g.pointNames || typeof g.pointNames !== 'object') grid = null;
    else {
      grid = { pointNames: g.pointNames,
               axisOrder: (g.axisOrder && typeof g.axisOrder === 'object') ? g.axisOrder : { cols: [], rows: [] },
               rowNames: (g.rowNames && typeof g.rowNames === 'object') ? g.rowNames : {},
               colNames: (g.colNames && typeof g.colNames === 'object') ? g.colNames : {} };
      // 3.50：工区方式は、地点名に工区名を足して見せるため（picker の blockShownLoc_ と同じ）工区の名前と段の数・直したマスの名前も渡す
      if (g.freeMode && Array.isArray(g.blocks) && g.blocks.length) {
        grid.freeMode = true;
        grid.blocks = g.blocks.map(function(b) { return { name: String((b && b.name) || ''), rows: Number((b && b.rows) || 0) || 0 }; });
        grid.cellNames = (g.cellNames && typeof g.cellNames === 'object') ? g.cellNames : {};
      }
    }
  } catch (e) {
    Logger.log('対応表を読めない: ' + e);
    return { error: '対応表を読めません（' + (e && e.message ? e.message : e) + '）' };   // 壊れた答えは控えない
  }
  try {
    const v = JSON.stringify({ savedAt: savedAt, grid: grid });
    // UTF-8 のバイト数（%XX を1バイトに数える）
    const bytes = encodeURIComponent(v).replace(/%[0-9A-F]{2}/g, 'x').length;
    if (cache && savedAt && bytes <= PICKER_GRID_CACHE_MAX_) cache.put(ckey, v, PICKER_GRID_CACHE_SEC_);
  } catch (e) { Logger.log('対応表の控えを置けず: ' + e); }
  return grid;
}

/**
 * v3.40: shast が書く「掘削完了」タブ（1地点1行）から {地点: 検測の文字列} を返す。
 * 見出しは1行目から名前（地点・検測・状態）で引く。状態「削除」と地点が空の行は除く。
 * タブが無い・読めないときは {}（現地確認の残りは予定の袋を全部数える）。
 */
function readDepthDone_(ss) {
  const out = {};
  try {
    const sheet = ss.getSheetByName('掘削完了');
    if (!sheet) return out;
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol < 1) return out;
    const v = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
    const head = v[0].map(function(h) { return String(h || '').trim(); });
    const iPt = head.indexOf('地点'), iKen = head.indexOf('検測'), iSt = head.indexOf('状態');
    if (iPt < 0 || iKen < 0) return out;
    for (let r = 1; r < v.length; r++) {
      const pt = String(v[r][iPt] || '').trim();
      if (!pt) continue;
      if (iSt >= 0 && String(v[r][iSt] || '').trim() === '削除') continue;
      out[pt] = String(v[r][iKen] || '').trim();
    }
  } catch (e) {}
  return out;
}

/**
 * 分離構成: ラボ記録シートから コード(大文字) → { ukT, ukW } のマップを作る。
 * 現行構成 (ラボ記録なし) は null を返す。
 */
function buildLabUkeireMap_(ss) {
  // v2.64: ラボ記録タブ案は取り下げ。受入は実データタブの列から読む
  return null;
  /* eslint-disable no-unreachable */
  const labSheet = ss.getSheetByName(SHEET_LABREC);
  if (!labSheet) return null;
  const map = {};
  try {
    const cols = getLabRecCols_(labSheet);
    const lastRow = labSheet.getLastRow();
    if (lastRow < 2) return map;
    const maxCol = Math.max(cols[LABREC_H.CODE], cols[LABREC_H.UKEIRE_T], cols[LABREC_H.UKEIRE_W]);
    const data = labSheet.getRange(2, 1, lastRow - 1, maxCol).getDisplayValues();
    for (let i = 0; i < data.length; i++) {
      const code = String(data[i][cols[LABREC_H.CODE] - 1] || '').trim().toUpperCase();
      if (!code) continue;
      map[code] = {
        ukT: String(data[i][cols[LABREC_H.UKEIRE_T] - 1] || '').trim(),
        ukW: String(data[i][cols[LABREC_H.UKEIRE_W] - 1] || '').trim()
      };
    }
  } catch (e) {}
  return map;
}

function readKindWorkRows_(ss, kind, labMap) {
  const cfg = KIND_CONFIG[kind];
  const empty = { name: kind, rows: [] };
  if (!cfg) return empty;
  const sheet = getKindSheet_(ss, kind);
  if (!sheet) return empty;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return empty;
  const w = resolveWorkCols_(sheet, cfg);   // v2.62: 見出し式
  let maxCol = 1;
  Object.keys(w).forEach(function(k) {
    if (k !== '__lastCol' && typeof w[k] === 'number' && w[k] > maxCol) maxCol = w[k];
  });
  maxCol = Math.min(Math.max(maxCol, w.__lastCol), sheet.getMaxColumns());
  const display = sheet.getRange(1, 1, lastRow, maxCol).getDisplayValues();
  const rows = [];
  for (let i = 1; i < display.length; i++) {
    const r = display[i];
    const get = function(col) {
      if (!col || col < 1 || col > r.length) return '';
      return String(r[col - 1] == null ? '' : r[col - 1]).trim();
    };
    const point = get(w.POINT);
    if (!point || point === '地点' || point === '地点名') continue;
    // v2.95: 削除行も返す (現地確認ビューの横並び表で状態を見せるため)。
    //        グリッド/検体側は buildAreaMapFromRows で status==='削除' を除外する
    // 受入: 分離構成ならラボ記録から (コードで結合)。現行構成は実データシートの列から
    let ukT = get(w.UKEIRE);
    let ukW = get(w.UKEIRE_W);
    if (labMap) {
      const lr = labMap[get(w.CODE).toUpperCase()];
      ukT = lr ? lr.ukT : '';
      ukW = lr ? lr.ukW : '';
    }
    rows.push([
      point,
      get(w.UD),
      get(w.DEPTH),
      get(w.SAKKO_T), get(w.SAKKO_W),
      get(w.SAISHU),  get(w.SAISHU_W),
      ukT, ukW,
      // v2.62: 末尾に追加 (既存の 0〜8 は動かさない)。
      //  9=コード ガスのラベル印刷に要る / 10,11=現地確認
      get(w.CODE),
      get(w.GENCHI_T), get(w.GENCHI_W),
      // v2.95: 12=風乾日時 13=風乾担当 14=状態 (削除/追加など)
      get(w.FUKAN), get(w.FUKAN_W), get(w.STATUS),
      // v3.02: 15=現地深度 (配管のみ。受入ラベルは計画深度=採取深度ではなく現地深度で刷る)。
      //        配管以外の種別は空
      w.GENCHI_DEPTH ? get(w.GENCHI_DEPTH) : '',   // 3.43：深度調査も（picker v4.03 が見出し「現地深度」を足す）。無い種別・古いシートは空
      // v3.08: 16=水位 (深度調査の地下水行 (WG/WP) のみ値あり。見出し「水位」が無いブックは空)
      w.SUIJI ? get(w.SUIJI) : ''
    ]);
  }
  // v3.40: 現地確認日時の列があるか（無い古いシートは、現地確認の「残り」を数えない）
  return { name: sheet.getName(), rows: rows, hasGenchi: !!w.GENCHI_T };
}

// ========== ユーティリティ ==========
function udDisplay(ud) {
  const s = String(ud).toLowerCase().trim();
  if (s === 'up' || s === '上') return '上';
  if (s === 'down' || s === '下') return '下';
  return ud;
}

// ============================================================
// テスト用: picker v2 模擬ブックの生成 (GASエディタから1回実行)
// 実行後、ログ (実行ログ) に URL が出る。検証が終わったら削除してよい。
// ============================================================
function createV2TestBook() {
  const siteId = 'TEDC';
  const ss = SpreadsheetApp.create('【テスト】picker v2 模擬現場 (' + siteId + ')');

  // ---- 件名シート ----
  const kenmei = ss.insertSheet(SHEET_KENMEI);
  kenmei.getRange('A1').setValue('件名');
  kenmei.getRange('B1').setValue('picker v2 テスト現場 土壌汚染調査');
  kenmei.getRange('A2').setValue('ラベル略件名');
  kenmei.getRange('B2').setValue('v2テスト');
  kenmei.getRange('A3').setValue('現場番号');
  kenmei.getRange('B3').setValue('9999');
  kenmei.getRange(KENMEI_SITE_ID_LABEL_CELL).setValue('現場ID');
  kenmei.getRange(KENMEI_SITE_ID_VALUE_CELL).setValue(siteId);

  let seqS = 0, seqG = 0, seqH = 0, seqD = 0, seqWG = 0, seqWP = 0;
  const pad = function(n) { return ('0000' + n).slice(-4); };

  // ---- 表層土壌 (A状態 B地点 C上下 Dコード E採取...L検測深度) ----
  const hyoso = ss.insertSheet(SHEET_HYOSO);
  hyoso.getRange(1, 1, 1, 12).setValues([[
    '状態', '地点', '上下', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '被覆', '検測深度'
  ]]).setFontWeight('bold');
  const hyosoRows = [];
  // A1-2①/A1-2② は同一項目の複数サンプル (枝番テスト)
  ['A1-1', 'A1-2①', 'A1-2②', 'B1-5', 'B2-8'].forEach(function(pt) {
    ['上', '下'].forEach(function(ud) {
      seqS++;
      hyosoRows.push(['', pt, ud, siteId + '-S-' + pad(seqS), '', '', '', '', '', '', '', '']);
    });
  });
  hyoso.getRange(2, 1, hyosoRows.length, 12).setValues(hyosoRows);

  // ---- 土壌ガス (A状態 B地点名 Cコード D削孔...K分析担当) ----
  const gas = ss.insertSheet(SHEET_GAS);
  gas.getRange(1, 1, 1, 11).setValues([[
    '状態', '地点名', 'コード', '削孔日時', '削孔担当', '採取日時', '採取担当', '受入日時', '担当者', '分析日時', '分析担当'
  ]]).setFontWeight('bold');
  const gasRows = [];
  ['A1-5', 'B1-5', 'C2-5'].forEach(function(pt) {
    seqG++;
    gasRows.push(['', pt, siteId + '-G-' + pad(seqG), '', '', '', '', '', '', '', '']);
  });
  gas.getRange(2, 1, gasRows.length, 11).setValues(gasRows);

  // ---- 配管・ピット・盛り土下 (A状態 B地点 C採取深度 Dコード E採取...M検測) ----
  const haikan = ss.insertSheet(SHEET_HAIKAN_NAMES[0]);
  haikan.getRange(1, 1, 1, 13).setValues([[
    '状態', '地点', '採取深度', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '現地深度', '被覆', '検測'
  ]]).setFontWeight('bold');
  const haikanRows = [];
  [['D1-1h①', '1.00-1.50m'], ['D1-1h②', '2.00-2.50m'], ['D2-3h', '2.00-2.50m']].forEach(function(pd) {
    seqH++;
    haikanRows.push(['', pd[0], pd[1], siteId + '-H-' + pad(seqH), '', '', '', '', '', '', '', '', '']);
  });
  haikan.getRange(2, 1, haikanRows.length, 13).setValues(haikanRows);

  // ---- 深度調査 (A状態 B地点 C深度 Dコード E採取...L検測) + 地下水行同居 ----
  const fukado = ss.insertSheet(SHEET_FUKADO);
  fukado.getRange(1, 1, 1, 12).setValues([[
    '状態', '地点', '深度', 'コード', '採取日時', '採取担当', '受入日時', '受入担当', '風乾日時', '風乾担当', '被覆', '検測'
  ]]).setFontWeight('bold');
  const fukadoRows = [];
  ['1.00m', '2.00m', '3.00m'].forEach(function(depth) {
    seqD++;
    fukadoRows.push(['', 'A1-1', depth, siteId + '-D-' + pad(seqD), '', '', '', '', '', '', '', '']);
  });
  // 地下水行 (深度空・コード WG/WP)
  seqWG++;
  fukadoRows.push(['', 'A1-1', '', siteId + '-WG-' + pad(seqWG), '', '', '', '', '', '', '', '']);
  seqWP++;
  fukadoRows.push(['', 'A1-1', '', siteId + '-WP-' + pad(seqWP), '', '', '', '', '', '', '', '']);
  fukado.getRange(2, 1, fukadoRows.length, 12).setValues(fukadoRows);

  // ---- 分析検体 (A区画 B〜J=1〜9 K黒 L赤 M青 N種別 O揃い状況 P印刷日 Q振り R ろか) ----
  const kentai = ss.insertSheet(SHEET_KENTAI);
  kentai.getRange(1, 1, 1, 18).setValues([[
    '区画', '1', '2', '3', '4', '5', '6', '7', '8', '9', '黒', '赤', '青', '種別', '検体揃い状況', '印刷日', '振りコード', 'ろかコード'
  ]]).setFontWeight('bold');
  const kentaiRows = [];
  let seqL = 0;
  const addKentaiRow = function(kuga, color) {
    seqL++;
    const lcode = siteId + '-L-' + pad(seqL);
    kentaiRows.push([kuga, '', '', '', '', '', '', '', '', '',
                     color === '黒' ? '黒' : '', color === '赤' ? '赤' : '', color === '青' ? '青' : '',
                     '単体', '0/1', '', lcode + '-huri', lcode + '-roka']);
  };
  ['A1-1', 'A1-2①', 'A1-2②', 'B1-5', 'B2-8'].forEach(function(kuga) {
    addKentaiRow(kuga, '黒');
    addKentaiRow(kuga, '赤');
    addKentaiRow(kuga, '青');
  });
  kentai.getRange(2, 1, kentaiRows.length, 18).setValues(kentaiRows);

  // デフォルトの「シート1」を削除
  try {
    const sheets = ss.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      const nm = sheets[i].getName();
      if (nm === 'シート1' || nm === 'Sheet1') { ss.deleteSheet(sheets[i]); break; }
    }
  } catch (e) {}

  Logger.log('テストブック作成完了: ' + ss.getUrl());
  return ss.getUrl();
}

// ============================================================
// テスト用: 分離構成 (SPEC_sheet_ownership.md) の模擬ブック生成
// picker v2.10+ が作る構成を模す: 実データシート=ラボ列なし + ラボ記録ヘッダーのみ
// GASエディタから1回実行 → 実行ログにURL
// ============================================================
function createV2TestBookNew() {
  const siteId = 'TSEP';
  const ss = SpreadsheetApp.create('【テスト】分離構成 模擬現場 (' + siteId + ')');

  // ---- 件名シート ----
  const kenmei = ss.insertSheet(SHEET_KENMEI);
  kenmei.getRange('A1').setValue('件名');
  kenmei.getRange('B1').setValue('分離構成テスト現場 土壌汚染調査');
  kenmei.getRange('A2').setValue('ラベル略件名');
  kenmei.getRange('B2').setValue('分離テスト');
  kenmei.getRange(KENMEI_SITE_ID_LABEL_CELL).setValue('現場ID');
  kenmei.getRange(KENMEI_SITE_ID_VALUE_CELL).setValue(siteId);

  let seqS = 0, seqG = 0, seqH = 0, seqD = 0, seqWG = 0, seqWP = 0;
  const pad = function(n) { return ('0000' + n).slice(-4); };

  // ---- 表層土壌 (§3.1: 状態|地点|上下|コード|採取日時|採取担当|被覆|検測深度) ----
  const hyoso = ss.insertSheet(SHEET_HYOSO);
  hyoso.getRange(1, 1, 1, 8).setValues([[
    '状態', '地点', '上下', 'コード', '採取日時', '採取担当', '被覆', '検測深度'
  ]]).setFontWeight('bold');
  const hyosoRows = [];
  ['A1-1', 'A1-2①', 'A1-2②', 'B1-5'].forEach(function(pt) {
    ['上', '下'].forEach(function(ud) {
      seqS++;
      hyosoRows.push(['', pt, ud, siteId + '-S-' + pad(seqS), '', '', '', '']);
    });
  });
  hyoso.getRange(2, 1, hyosoRows.length, 8).setValues(hyosoRows);

  // ---- 土壌ガス (§3.1: 状態|地点名|コード|削孔日時|削孔担当|採取日時|採取担当) ----
  const gas = ss.insertSheet(SHEET_GAS);
  gas.getRange(1, 1, 1, 7).setValues([[
    '状態', '地点名', 'コード', '削孔日時', '削孔担当', '採取日時', '採取担当'
  ]]).setFontWeight('bold');
  const gasRows = [];
  ['A1-5', 'B1-5'].forEach(function(pt) {
    seqG++;
    gasRows.push(['', pt, siteId + '-G-' + pad(seqG), '', '', '', '']);
  });
  gas.getRange(2, 1, gasRows.length, 7).setValues(gasRows);

  // ---- 配管 (§3.1: 状態|地点|採取深度|コード|採取日時|採取担当|現地深度|被覆|検測) ----
  const haikan = ss.insertSheet(SHEET_HAIKAN_NAMES[0]);
  haikan.getRange(1, 1, 1, 9).setValues([[
    '状態', '地点', '採取深度', 'コード', '採取日時', '採取担当', '現地深度', '被覆', '検測'
  ]]).setFontWeight('bold');
  const haikanRows = [];
  [['D1-1h①', '1.00-1.50m'], ['D1-1h②', '2.00-2.50m']].forEach(function(pd) {
    seqH++;
    haikanRows.push(['', pd[0], pd[1], siteId + '-H-' + pad(seqH), '', '', '', '', '']);
  });
  haikan.getRange(2, 1, haikanRows.length, 9).setValues(haikanRows);

  // ---- 深度調査 (§3.1: 状態|地点|深度|コード|採取日時|採取担当|被覆|検測) + 地下水行 ----
  const fukado = ss.insertSheet(SHEET_FUKADO);
  fukado.getRange(1, 1, 1, 8).setValues([[
    '状態', '地点', '深度', 'コード', '採取日時', '採取担当', '被覆', '検測'
  ]]).setFontWeight('bold');
  const fukadoRows = [];
  ['1.00m', '2.00m'].forEach(function(depth) {
    seqD++;
    fukadoRows.push(['', 'A1-1', depth, siteId + '-D-' + pad(seqD), '', '', '', '']);
  });
  seqWG++;
  fukadoRows.push(['', 'A1-1', '', siteId + '-WG-' + pad(seqWG), '', '', '', '']);
  seqWP++;
  fukadoRows.push(['', 'A1-1', '', siteId + '-WP-' + pad(seqWP), '', '', '', '']);
  fukado.getRange(2, 1, fukadoRows.length, 8).setValues(fukadoRows);

  // ---- ラボ記録 (§3.2: ヘッダーのみ。picker生成を模す) ----
  const labrec = ss.insertSheet(SHEET_LABREC);
  const labHeader = ['コード', '地点', '種別', '現地確認日時', '現地確認担当',
                     '受入日時', '受入担当', '風乾日時', '風乾担当',
                     '振り日時', '振り担当', 'ろか日時', 'ろか担当',
                     '分析日時', '分析担当', 'ラボ深度', '備考'];
  labrec.getRange(1, 1, 1, labHeader.length).setValues([labHeader]).setFontWeight('bold');
  labrec.setFrozenRows(1);

  // ---- 分析検体 (現行と同構造) ----
  const kentai = ss.insertSheet(SHEET_KENTAI);
  kentai.getRange(1, 1, 1, 18).setValues([[
    '区画', '1', '2', '3', '4', '5', '6', '7', '8', '9', '黒', '赤', '青', '種別', '検体揃い状況', '印刷日', '振りコード', 'ろかコード'
  ]]).setFontWeight('bold');
  const kentaiRows = [];
  let seqL = 0;
  ['A1-1', 'A1-2①', 'B1-5'].forEach(function(kuga) {
    ['黒', '赤', '青'].forEach(function(color) {
      seqL++;
      const lcode = siteId + '-L-' + pad(seqL);
      kentaiRows.push([kuga, '', '', '', '', '', '', '', '', '',
                       color === '黒' ? '黒' : '', color === '赤' ? '赤' : '', color === '青' ? '青' : '',
                       '単体', '0/1', '', lcode + '-huri', lcode + '-roka']);
    });
  });
  kentai.getRange(2, 1, kentaiRows.length, 18).setValues(kentaiRows);

  // デフォルトシート削除
  try {
    const sheets = ss.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      const nm = sheets[i].getName();
      if (nm === 'シート1' || nm === 'Sheet1') { ss.deleteSheet(sheets[i]); break; }
    }
  } catch (e) {}

  Logger.log('分離構成テストブック作成完了: ' + ss.getUrl());
  return ss.getUrl();
}
