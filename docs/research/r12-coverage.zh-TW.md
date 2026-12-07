# R12.1：推定模型下的真實專案量測

2026-12-07；R12.1 時為 core 0.18.0，[r12-coverage.json](r12-coverage.json) 已更新為最新（R12.5，core 0.22.0）結果，見文末。樣本與固定 commit 同 [R9.4 報告](r9-coverage.zh-TW.md)（[r9-samples.json](r9-samples.json)），重新抓取後逐檔核對 SHA-256。機器結果：[r12-coverage.json](r12-coverage.json)，由 `node scripts/coverage-report.mjs docs/research/r9-samples.json <樣本目錄>` 產生。

## 一句話結論

R9 時 1,013 份 migration 只有 5 份得到可信快照，8 個專案全部停在第一個看不懂的檔案。R12.1 後 **8 個專案都重播到最後一份、都有最終 Schema**：583 份已套用、429 份推定、1 份無法分析；最終 272 張表中 151 張標為結構可能不準。

## 前後對照

| 樣本 | migrations | R9：套用／失敗／阻斷 | R12.1：已套用／推定／無法分析 | 重播略過 | 不確定表／最終表 |
|---|---|---|---|---|---|
| laravelio | 9 | 2／1／6 | 3／6／0 | 15 | 0／4 |
| bookstack | 103 | 0／1／102 | 54／49／0 | 25 | 10／40 |
| freescout | 84 | 0／0／84 | 48／36／0 | 16 | 11／22 |
| filament-demo | 37 | 3／1／33 | 17／20／0 | 2 | 20／38 |
| firefly | 61 | 0／1／60 | 3／58／0 | 113 | 45／45 |
| solidtime | 68 | 0／1／67 | 39／29／0 | 17 | 8／24 |
| koel | 134 | 0／0／134 | 70／63／1 | 29 | 12／39 |
| snipe-it | 517 | 0／1／516 | 349／168／0 | 20 | 45／60 |

R9 的 freescout、koel 為 0／0／全阻斷，是當時檔名格式要求造成，R11.2 已改為 Laravel 規則。koel 的 1 份無法分析是 PHP 無法解析或找不到 Migration 類別。單檔獨立分析（語法層）完全看懂的比例為 603／1,013（59.5%），推定原因分布見 JSON 的 `rankingByFamily`。

## 對後續批次的意義

- 推定原因前幾名：`statement:control-flow`（188 檔）、`statement:db`（106 檔）、`statement:assignment`（88 檔）、`blueprint:control-flow`（55 檔）。R12.2（`Schema::hasTable` 等防護條件求值）與 R12.3（`DB::table` 資料操作不標推定）直接針對前兩名。
- firefly 61 份中 58 份推定、最終 45 張表全部不確定：56 檔的外層是 `if (!Schema::hasTable(...))` 內再包 `try`，是最需要 R12.2 的樣本；R12.6 再對照。
- 「不確定表」只表示這張表曾經歷推定的操作或重播略過，不代表結構一定有錯；畫面上以點狀邊框與「推定」標示，交由使用者判斷。

## R12.2 後（core 0.19.0）

防護條件求值後：已套用 583→605、推定 429→407、無法分析 1、不確定表 151→130（最終表仍 272）。主要來自 snipe-it（已套用 349→370、不確定表 45→29）；freescout、bookstack 各少 1 張不確定表。firefly 的條件內再包 `try`，`try` 仍是推定外層，依「不為非典型寫法寫特例」原則維持推定。單檔語法層完全看懂 603→643（63.5%）。

## R12.3 後（core 0.20.0）

`DB::table` 資料操作略過後：已套用 605→653、推定 407→359、不確定表 130（不變）。koel 70→83、snipe-it 370→387、bookstack 54→62、solidtime 39→46、freescout 49→52。單檔語法層完全看懂 643→697（68.8%）。

## R12.4 後（core 0.21.0）

官方語法補齊後：已套用 653→655、推定 357、不確定表 129。單檔語法層完全看懂 697→701（69.2%）。剩下的推定原因前幾名是 `statement:control-flow`（155 檔）、`statement:assignment`（67）、`argument:expression`（37）、`blueprint:indirect-call`（35），都是非標準寫法，依原則維持推定；新增的 `inference:*`（morph 型別、慣例表名、Model 主鍵）是刻意標示、需由人確認的推定。

## R12.5 後（core 0.22.0）

8 個樣本中有 2 個附 schema dump。Laravel.io 的 MySQL dump 解析出 17 張表、78 筆已執行紀錄；以它作為初始結構後，9 份 migration 全部已套用（無 dump 時 3 已套用／6 推定），最終 21 張表、沒有不確定的表。solidtime 只有測試用的 PostgreSQL dump，以 `SCHEMA_DUMP_DIALECT` 標示未使用。JSON 中每個樣本的 `withDump` 為這項結果；`project` 仍是不使用 dump 的重播，方便前後比較。
