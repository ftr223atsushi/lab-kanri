# スキャンを速くする 第1段（サーバーだけ）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lab-kanri のサーバー（GAS）だけで、スキャン1件の処理を軽くし（2〜3秒→1.5〜2秒）、第2段（3.43）が使う「変更の控え」と「送り直しの印」を先に用意する。

**Architecture:** handleScan の毎回の読み込み（件名の2セル・シート全体）を CacheService に覚えた「現場ID」「コード→行番号」で置き換え、見出しの行と対象の1行だけを読む。書き込みが成功するたびにシートごとの番号つきの控えを残し、新しい action `getChanges` で差分を返す。handleScan に任意の `reqId` を受け、2回目は1回目の成功の答えを返す。

**Tech Stack:** Google Apps Script（Code_v2.gs・License.gs）、node の試験（test/harness.js の模型）、clasp（./gas-push.sh）。

**Spec:** `docs/superpowers/specs/2026-11-29-instant-scan-design.md`（第1段の節。第2段は別の計画）

## Global Constraints
- 答えの形・文言は今と同じ（本番のアプリ 3.42 が何も変えずに動く）。reqId を送らない呼び出しは今まで通り。
- 版の文字列 APP_VERSION は上げない（上げると 3.42 の端末に更新の知らせが出る）。
- 覚える物はすべて CacheService（6時間＝21600秒）。値1つ 100KB 未満（超えるなら覚えずに今の読み方に落とす）。消えても「読み直す」だけで正しく動くこと。
- 見出しの行（列の位置）は覚えない。毎回読む（picker が列を足しても違う列に書かないため）。
- 振り・ろか・分析（lookupKentaiByLCode_・handlePhase2*）の読み方は変えない（控えに足すことだけする）。
- 試験の実行：`~/.local/node/bin/node test/<file>.test.js`。既存の試験（license 604件・pickergrid 29件・saishu 8件）は全部通ったまま。
- 配信の掟：本番のデプロイ（`./gas-push.sh deploy`）は**ユーザーの了承を得てから**。先に試験用（`./gas-push.sh staging`）で確かめる。

## Review Focus
- 行の挿入・並べ替えで、覚えた行番号が別のコードの行を指す → その行に書かず、表を作り直して正しい行に書く。Task 2 の試験で押さえる。
- picker のマージで足されたばかりのコード（表に無い）→ 「シートに見つかりません」にせず、表を作り直して見つける。Task 2。
- 2台がほぼ同時に書き、控えの番号が重なる・飛ぶ → 番号は鍵の中で1ずつ増やし、取れなければ控えを「壊れた」にして getChanges が reset を返す。Task 3。
- 取り消し（undoRecord）・追加入力（savePickupExtra）が控えに入らず、ほかの端末が古い状態を持ち続ける → どちらも控えに入る。Task 3。
- 1回目が書けたのに答えが届かず送り直された → 2回目は書かずに1回目の成功の答え（「記録済み」の警告にならない）。Task 4。

---

### Task 1: 現場ID（件名 B12）を覚える

**Files:**
- Modify: `Code_v2.gs`（`getSiteIdOrThrow_` 604行あたり・`getSiteId_`）
- Create: `test/scanfast.test.js`（第1段の試験をまとめる）

**Interfaces:**
- Produces: `getSiteIdCached_(ss) -> string`（キー `'lk_site_' + ss.getId()`・空は覚えない）。`getSiteIdOrThrow_` はこれを使う。
- 試験の土台：`test/license.test.js` の `scanEnv` と同じ作り方で、件名（12行目 A=現場ID・B=TEDC）と表層土壌のタブを持つ本 `SIN` を作る関数 `fastEnv(rows)` を `scanfast.test.js` に置く。表層土壌の見出しは `KIND_CONFIG['表層土壌']` と `resolveWorkCols_` が読む名前に合わせる。handleScan は `h.ctx.handleScan('SIN', 'auto', mode, code, false, '田中', false)` で直接呼ぶ（ライセンスの判定は通さない）。

- [ ] **Step 1: 試験を書く** — `site_id_cached`：同じ本で handleScan を2回呼ぶ。2回目は件名タブの `getRange` が0回（件名のシートの getRange を数える spy）。キャッシュを消すと（`h.ctx.CacheService.getScriptCache().remove('lk_site_SIN')`）また読む。件名 B12 が空の本は今と同じ「旧方式です」のエラー。
- [ ] **Step 2: 失敗を確かめる** — `node test/scanfast.test.js` → site_id_cached が NG。
- [ ] **Step 3: 作る** — `getSiteIdCached_`（CacheService・21600秒）。
- [ ] **Step 4: 通る・既存の試験も通る** — scanfast・license・pickergrid・saishu が全部 OK。
- [ ] **Step 5: コミット** — `git commit -m "スキャンを速く(1)：現場IDを覚える"`

### Task 2: 「コード→何行目か」を覚え、1行だけ読む（resolveByCode_）

**Files:**
- Modify: `Code_v2.gs`（`resolveByCode_` 739行あたり）
- Test: `test/scanfast.test.js`

**Interfaces:**
- Produces: `codeRowMap_(sheet, codeCol, cacheKey, rebuild) -> {CODE: row}`（コード列 `codeCol` を2行目から最終行まで読み、大文字にした値→行番号。キー `'lk_rows_' + ssId + '_' + kind`。100KB を超えるなら覚えずに返すだけ）。
- `resolveByCode_(ss, kind, baseCode)` の答えの形は今と同じ（`{row, sheet, cols, point, ud, depth, status, extra, suiji}` か null）。
- 流れ：見出し（`resolveWorkCols_`）は毎回読む → 表で行を引く → **その1行だけ** `getRange(row, 1, 1, maxCol)` → 読んだ行のコードが違う・表に無いときは表を作り直して1回だけやり直す → それでも無ければ null。

- [ ] **Step 1: 試験を書く**（すべて `scanfast.test.js`）
  - `rows_single_row_read`：2回目のスキャンで、表層土壌のシートから読む範囲が「見出し」と「1行」だけ（行数1の getRange のほかに、2行以上の範囲を読まない）。
  - `rows_inserted_above`：1回スキャンして表を覚えたあと、シートの上に1行差し込む（模型の rows に splice）→ 同じコードの別工程をスキャン → 正しい行（1つ下にずれた行）に書かれ、差し込んだ行は変わらない。
  - `rows_new_code_appended`：表を覚えたあと、末尾に新しいコードの行を足す → そのコードのスキャンが成功（「見つかりません」にならない）。
  - `rows_code_removed`：表を覚えたあと、そのコードの行のコードを空にする → 「シートに見つかりません」系の今と同じ答え。
  - `rows_same_answers`：記録済み・削除（needConfirm:'deleted'）・成功の答えが、変更前と同じ形（キーの並び・文言）。
- [ ] **Step 2: 失敗を確かめる** — rows_single_row_read が NG（今はシート全体を読む）。
- [ ] **Step 3: 作る** — 上の Interfaces どおり。
- [ ] **Step 4: 通る・既存の試験も通る**
- [ ] **Step 5: コミット** — `git commit -m "スキャンを速く(2)：コード→行を覚えて1行だけ読む"`

### Task 3: 変更の控えと getChanges

**Files:**
- Modify: `Code_v2.gs`（handlePhase1V2 の成功・handlePhase2Kentai_ と handlePhase2V2 の成功・undoRecord の成功・savePickupExtra の成功のところで控えに足す／doPostAction_ に `getChanges`）
- Modify: `License.gs`（`LICENSE_SHEET_ACTIONS_` に `getChanges: true`）
- Test: `test/scanfast.test.js`、`test/license.test.js`（action の表の試験が自動で `getChanges` を見る）

**Interfaces:**
- Produces: `changeLogAppend_(ssId, entry) -> void`。entry ＝ `{t: ISO文字列, code, kind, mode, value, worker}`（取り消しは `value: ''`・追加入力は `mode: 'extra'` で value に入力値）。番号 `seq` はこの関数が付ける。
  - 番号：ScriptProperties `'lk_seq_' + ssId` を ScriptLock（`tryLock(2000)`）の中で+1。鍵が取れない・例外のときは控えの印 `'lk_chg_' + ssId` を消す（＝次の getChanges が reset）。書き込みそのものは失敗にしない。
  - 控え：CacheService `'lk_chg_' + ssId` に `{first: 最初のseq, items: [...]}` の JSON。新しいものを後ろに足し、300件を超えたら前から捨てる（first を進める）。21600秒。
- Produces: action `getChanges`（引数 `spreadsheetId, since`）→ `getChanges(spreadsheetId, since) -> {ok:true, seq:N, changes:[{seq,t,code,kind,mode,value,worker}...]} | {ok:true, seq:N, reset:true}`。
  - 控えが無い・`since < first - 1`・`since > 現在の seq` のときは reset。シートは開かない。
  - 第2段のアプリが呼ぶ名前と引数（ARG_NAMES に足すのは第2段）。

- [ ] **Step 1: 試験を書く**
  - `changes_after_scan`：現地確認を1件スキャン → `getChanges('SIN', 0)` が seq=1・changes に {code, mode:'現地確認', worker:'田中'}。もう1件 → `getChanges('SIN', 1)` は2件目だけ。
  - `changes_undo_and_extra`：undoRecord で取り消し → value が空の1件。savePickupExtra → mode 'extra' の1件。
  - `changes_reset`：キャッシュの控えを消す → reset:true。`since` が大きすぎる → reset:true。301件足すと `getChanges('SIN', 0)` は reset:true、`getChanges('SIN', 1)` も reset（first より前）、`getChanges('SIN', 100)` は 201件。
  - `changes_lock_busy`：`h.lockBusy = true` でスキャン → スキャンは成功のまま・次の getChanges は reset:true。
  - `changes_no_sheet_open`：getChanges で `h.calls.openById` が増えない。
  - `license.test.js` の action の表の試験（「action はちょうど1つの表に入る」など）が getChanges を含めて通る。
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 作る**
- [ ] **Step 4: 通る・既存の試験も通る**
- [ ] **Step 5: コミット** — `git commit -m "スキャンを速く(3)：変更の控えと getChanges"`

### Task 4: 送り直しの印（reqId）

**Files:**
- Modify: `Code_v2.gs`（doPostAction_ の handleScan に `p.reqId` を渡す・handleScan の入口と出口）
- Test: `test/scanfast.test.js`

**Interfaces:**
- `handleScan(spreadsheetId, kind, mode, code, force, overrideWorker, confirmDeleted, reqId)`（8番目を足す・省略可）。
- reqId があり、CacheService `'lk_req_' + reqId` に答えがあれば、書かずにその答えを返す。無ければふつうに処理し、**答えが ok:true のときだけ**覚える（21600秒）。失敗の答えは覚えない（送り直しでもう一度試す）。reqId は英数字と `-` だけ・64字まで（それ以外は無いものとして扱う）。

- [ ] **Step 1: 試験を書く**
  - `reqid_second_returns_first`：reqId 'r1' で現地確認 → 成功。同じ 'r1' でもう一度 → 同じ ok:true の答え（「記録済み」にならない）、シートの日時セルは1回目のまま、控え（getChanges）は1件だけ。
  - `reqid_failure_not_cached`：存在しないコードを 'r2' で → 失敗。そのあと行を足して同じ 'r2' → 成功。
  - `reqid_absent_unchanged`：reqId なしで2回 → 2回目は今と同じ「記録済み」。
  - `reqid_bad_ignored`：reqId に `'a b/<>'` → reqId なしと同じ動き。
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 作る**
- [ ] **Step 4: 通る・既存の試験も通る**
- [ ] **Step 5: コミット** — `git commit -m "スキャンを速く(4)：送り直しの印 reqId"`

### Task 5: 試験用のデプロイで本物のシートを確かめ、速さを測る（配らない）

**Files:**
- Create: `~/bin/labkanri-scan-timing.sh`（試験用か本番の GAS に、テスト用の写しのシートへスキャンを N 件送って、1件ごとの往復の秒数と答えを出す。キーは開発用 LAB-8FHH-7GTG・端末名 `timing`。書くのは自社のテスト用の写しだけ）

- [ ] **Step 1:** `./gas-push.sh staging`。
- [ ] **Step 2:** 自社テストの置き場所（`gdrive` 共有ドライブ 0AEDiCt… の 18hC7z5LMzD0hrKFtfd2UiwKq0sjczRqp）の写しのシート（例 `【テスト】lab-kanri深度VOC_削除OK_…のコピー`）で、表層土壌の現地確認を10件・受入を10件送る。答えが全部 ok、シートの日時と担当が正しい行に入っていることを `~/bin/gsheet.py get` で確かめる。
- [ ] **Step 3:** 同じ件数を本番の GAS（変更前）と試験用（変更後）で測り、1件の秒数の中央値を比べる（目安：変更後が 0.5 秒以上短い）。本番の GAS で測るときも、書くのはテスト用の写しだけ。
- [ ] **Step 4:** getChanges を試験用に送り、Step 2 の20件が番号つきで返ることを確かめる。同じ reqId で2回送って2回目が成功の答えになることを確かめる。
- [ ] **Step 5:** Note20（3.42 試験版は試験用の GAS を見ている）で、スキャン・記録済み・削除の確認・取り消し・配管の現地深度の入力が今まで通り動くことを確かめる（偽 BT スキャナー `~/bin/fake-scanner.sh`）。終わったら force-stop。
- [ ] **Step 6:** 記録（`.superpowers/sdd/…/progress.md` か実行の記録）に、測った秒数・確かめた項目を書く。コミット・push。
- [ ] **Step 7:** ユーザーに結果を報告し、本番のデプロイ（`./gas-push.sh deploy "v3.42 スキャンを速く(サーバー)"`）の了承をもらう。了承後にデプロイ → ping で版を確かめる → 次回メモを更新。
