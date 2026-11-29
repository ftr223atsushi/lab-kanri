# 予備の行に合わせる（3.43）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** picker v4.03 の予備の行を、lab-kanri が数え違えず・深さを読み違えず・現地深度で見せるようにする（3.43）。

**Architecture:** 見分けの決まりをアプリ（genchi.js）とサーバー（Code_v2.gs）に1か所ずつ置き、各画面・各処理はそれを呼ぶ。サーバーは深度調査でも「現地深度」の列を返す。

**Tech Stack:** GAS（Code_v2.gs）・WebView の JS（index.html・genchi.js）・node の試験。

**Spec:** `docs/superpowers/specs/2026-11-29-spare-rows-design.md`

## Global Constraints
- 予備＝深さの列が「予備」か「地下水予備」で始まる。未使用＝採取日時と現地深度が両方空。
- 深さを見せるときは現地深度 → 無ければ計画の深さ。m は数字だけ（`^\d+(\.\d+)?$` か `^\d+(\.\d+)?\s*[-～~]\s*\d+(\.\d+)?$`）のときだけ付ける。
- 版 3.43（index.html の appVersion と Code_v2.gs の APP_VERSION をそろえる・`3.43-<日付.時刻>`）。
- getSaishuAll の行の並び（0〜16）は変えない（15＝現地深度の中身が深度調査にも入るだけ）。
- 試験：アプリ `~/.local/node/bin/node test/<name>.test.js`（lab-kanri-android）、サーバー同（lab-kanri）。どちらも全部通ったまま。

## Review Focus
- 予備でない普通の検体の見た目・数え方が変わってしまう → 普通の検体の試験を残す（深さ・数・並びが今と同じ）。各 Task。
- 「地下水予備1」が地下水（水位）として扱われない・予備として扱われる → isSpareDepth の試験に入れる。Task 1。
- 現地深度が「5.30（粘土の境）」のような数字＋文字 → m を付けない・検測の比べでは先頭の数字 5.30 を使ってよいか → 比べは「数字だけ」のときに限る（混ざりは比べずに数える）。Task 2。
- 配管の本検体と予備が同じ地点で、予備だけ現地深度がある → 揃いラベルは本検体の（空なら空）深さ。Task 3。
- 古いシート（深度調査に「現地深度」の列が無い）→ 今と同じに動く。Task 4。

---

### Task 1: 見分けと見せ方の決まり（genchi.js）
**Files:** Modify `app/src/main/assets/genchi.js`・Test `test/genchi-js.test.js`（lab-kanri-android）
**Interfaces (Produces):** `isSpareDepth(text) -> bool`／`isUnusedSpare(row) -> bool`（row＝getSaishuAll の行：2 深度・5 採取日時・15 現地深度）／`showDepth(row) -> string`（15 が空でなければ 15、でなければ 2）／`withM(text) -> string`。window.Genchi と module.exports に出す。
- [ ] 試験：`isSpareDepth('予備1')`・`('予備2')`・`('地下水予備1')` が true、`('1.0')`・`('地下水')`・`('')`・`('水位1.2')` が false／`isUnusedSpare`：予備で採取・現地深度とも空＝true、採取あり＝false、現地深度あり＝false、予備でない＝false／`showDepth`：15「5.30」→「5.30」、15 空→2／`withM`：「5.30」→「5.30m」・「1.0-1.5」→「1.0-1.5m」・「洗浄後」→「洗浄後」・「5.30（粘土の境）」→そのまま・「5.30m」→そのまま・「」→「」。
- [ ] 失敗を確かめる → 作る → 通る → コミット「3.43(1)：予備の見分けと深さの見せ方の決まり」

### Task 2: 現地確認の帯（genchi.js computeRemaining・並べ替え・一覧）
**Files:** 同上
- [ ] 試験：
  - 深度調査の使った予備（深度「予備1」・採取あり・現地深度「0.5」）は、検測 5.0 でも数える（予備1 を 1m と読まない）。
  - 現地深度「6.0」・検測 5.0 なら、数えない（掘った深さより深い）。
  - 現地深度「洗浄後」は比べずに数える。
  - 未使用の予備は、今どおり数えない。
  - `compareUd`：同じ地点で 1.0 → 予備1 → 水位 の順、地下水予備1 は予備として扱う。
  - `itemLine` の深さは `withM(showDepth)`（「予備1m」と出ない）。
  - 普通の検体の今の試験は、全部そのまま通る。
- [ ] 作る（computeRemaining で item に showDepth を持たせ、検測の比べは「予備でない→計画の深さの数／予備→現地深度が数字だけのときその数／それ以外→比べない」、udRank に予備の段を足す）→ 通る → コミット「3.43(2)：帯で予備を深さと読まない」

### Task 3: 画面（index.html）
**Files:** Modify `app/src/main/assets/index.html`
- [ ] 「🌱 現地」の表（renderSaishuFlatTable_）：未使用の予備は class `row-spare`（灰色）・No は空・total／進捗に入れない。深度セルは種別を問わず `withM(showDepth(r))`（ガス・表層は今どおり）。
- [ ] 詳細のポップアップ：深度調査も現地深度を出す（配管と同じ書き方）。
- [ ] 受入ラベル（現地から openLabelAFromSaishu_）：深度は `withM(showDepth(r))`。
- [ ] 揃いラベル（配管 pipeDepthMap）：予備の行は使わない。
- [ ] 📊検体の buildAreaMapFromRows：区画の深さを決めるとき予備の行の深さを使わない。
- [ ] 試験：画面の関数は node で試せないので、Task 5 の Note20 で確かめる項目に入れる。純粋な部分（数え方）は Task 1 の関数で押さえてある。
- [ ] コミット「3.43(3)：画面で未使用の予備を灰色・現地深度で見せる」

### Task 4: サーバー（Code_v2.gs）
**Files:** Modify `Code_v2.gs`・Test `test/spare.test.js`（新規・harness）（lab-kanri）
**Interfaces (Produces):** `isSpareDepth_(text)`／resolveByCode_ の答えに `genchiDepth`（見出し「現地深度」の列の値・無ければ ''）。
- [ ] 試験：
  - readKindWorkRows_（getSaishuAll 経由）：深度調査タブに見出し「現地深度」があれば 15 番に入る。無いシートは今どおり空。配管は今どおり。
  - dispDepth_：深度調査の予備で現地深度「5.30」なら記録の文と答えの depth が「5.30」、無ければ計画の深さ。配管は今どおり。
  - formatDepthRange_：「0.5」→「0.5m」・「1.0-1.5」→「1.0-1.5m」・「洗浄後」→「洗浄後」・「5.30（粘土の境）」→そのまま。
  - 日報（getDailyReportData）：深度調査・配管の深さの列は、現地深度があればそれ、無ければ計画の深さ。水位の付け方は今どおり。
  - APP_VERSION を 3.43 に。
- [ ] 失敗を確かめる → 作る → 全試験 → コミット「3.43(4)：サーバーで深度調査の現地深度・m の決まり・日報」

### Task 5: 確かめ（試験用→Note20）と配信の相談
- [ ] index.html の appVersion をサーバーと同じ 3.43 に（Task 4 と同じ文字列）。両方コミット。
- [ ] `./gas-push.sh staging`・`~/bin/labkanri-build-staging.sh`・Note20 に入れる。
- [ ] 自社テストの写し `1DOCx4ZoS9es4lasLqPPnh4LUpsRJA5wF981WYaU3sQc`（深度調査あり）の深度調査タブに、最後の列「現地深度」と、予備の行（未使用1・使った1〔採取日時・現地深度「5.30（粘土の境）」〕・地下水予備1）を `~/bin/gsheet.py` で足す（自社テストだけ）。
- [ ] Note20：🌱現地（深度調査）で未使用が灰色・数に入らない・使った予備は「5.30（粘土の境）」／詳細／受入ラベルの深さ／帯の一覧／日報の深さ。配管の今の検体の深さが現地深度になったこと。終わったら force-stop。
- [ ] 別の担当による全体の点検（最終レビュー）。
- [ ] ユーザーに報告 → 配信の了承（labkanri-build-release.sh → apk-to-drive.sh → gas-push.sh deploy）→ picker に「対応版が出た」と知らせる。
