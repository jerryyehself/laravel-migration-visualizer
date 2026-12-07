# R9.4：真實專案覆蓋率量測

2026-11-30；core 0.16.0（R9.2 結構化拒絕原因）。依 [R9 提案](../proposals/R9-cleanup-and-coverage.zh-TW.md) 修訂 3 執行，只量測與排序，**不補任何 API、不修改樣本**。機器結果：[r9-samples.json](r9-samples.json)（固定 commit、授權、雜湊）、[r9-coverage.json](r9-coverage.json)（逐檔結果與排序）、[r9-patterns.json](r9-patterns.json)（被拒語句的寫法分布）。

## 一句話結論

真實專案的 migration 檔案，**有一半（50.8%）單獨分析就能通過**；但因為「一個檔案失敗，後面全部未知」，**1,013 份裡實際只有 5 份得到可信快照**。即使把排名前 21 類拒絕原因全部支援（單檔通過率 98.3%），8 個專案中也只有 1 個能每份都通過。**瓶頸不在缺少哪個 helper，而在阻斷模型的粒度。**

## 樣本

挑選條件：公開、可核對授權、以 Laravel migrations 管理 schema、規模從 9 份到 517 份。授權以固定 commit 的授權檔原文核對（4 個 MIT、4 個 AGPL-3.0），本 repo 只保存 metadata、SHA-256 與分析結果，不收錄或散布第三方 PHP。

| 樣本 | 固定 commit | Laravel（lock） | 授權 | migrations | schema dump |
|---|---|---|---|---|---|
| [laravelio/laravel.io](https://github.com/laravelio/laravel.io/tree/d056c6493dd7bf905e471f2ad6fe716c35642ae4)（R1） | d056c64 | 11.55.0 | MIT | 9 | mysql-schema.sql |
| [BookStackApp/BookStack](https://github.com/BookStackApp/BookStack/tree/ff661b59f6f605bf768fe850c0d0a8a2dc09d203)（R1） | ff661b5 | 12.69.3 | MIT | 103 | — |
| [freescout-help-desk/freescout](https://github.com/freescout-help-desk/freescout/tree/aef194057f860e882e5699f043612e1bcedfa71e) | aef1940 | 5.5.40 | AGPL-3.0 | 84 | — |
| [filamentphp/demo](https://github.com/filamentphp/demo/tree/a238ab2f74dad80041f796f0c840dfa49315896d) | a238ab2 | 13.44.1 | MIT | 37 | — |
| [firefly-iii/firefly-iii](https://github.com/firefly-iii/firefly-iii/tree/cb8f968da72ac11d177986ca8d7028b66fcb209e) | cb8f968 | 13.44.1 | AGPL-3.0-or-later | 61 | — |
| [solidtime-io/solidtime](https://github.com/solidtime-io/solidtime/tree/ec74a1d841c7c0016aa20391ff02ea97560adb1d) | ec74a1d | 13.33.0 | AGPL-3.0-or-later | 68 | 測試用 pgsql dump |
| [koel/koel](https://github.com/koel/koel/tree/4d8998e117332c39b2dc5ecaaf61fc0bcf8bf698) | 4d8998e | 13.40.0 | MIT | 134 | — |
| [snipe/snipe-it](https://github.com/snipe/snipe-it/tree/92683f6bd2270b4087458311ade18cae6953fbfb) | 92683f6 | 12.73.0 | AGPL-3.0-or-later | 517 | — |

R1 的兩個樣本沿用 R1 的固定 commit，其餘 6 個是 2026-11-30 各專案預設分支的 HEAD。

**與提案的偏離：** 提案寫「Laravel 10、11、12 各至少一個」。量測時 Laravel 13 已發布，大多數活躍專案已在 13；探查的 18 個候選中沒有一個目前停在 Laravel 10。改以 FreeScout（Laravel 5.5，具名 Migration 類別的舊寫法）代表舊專案，最終涵蓋 5.5、11、12、13。

## 結果一：專案 replay（使用者實際看到的）

| 樣本 | 套用／失敗／阻斷 | 首個阻斷 | 單檔獨立通過 |
|---|---|---|---|
| laravelio | 2／1／6 | 第 3 份：`blueprint-method:after` | 4／9（44%） |
| bookstack | 0／1／102 | 第 1 份：`statement:db` | 57／103（55%） |
| freescout | 0／0／84 | 檔名格式（1 份） | 47／84（56%） |
| filament-demo | 3／1／33 | 第 4 份：`blueprint-method:morphs` | 16／37（43%） |
| firefly | 0／1／60 | 第 1 份：`statement:method-call` | 3／61（5%） |
| solidtime | 0／1／67 | 第 1 份：`blueprint-method:foreignUuid`、`uniqueIndex` | 28／68（41%） |
| koel | 0／0／134 | 檔名格式（2 份） | 54／134（40%） |
| snipe-it | 0／1／516 | 第 1 份：`blueprint:indirect-call` | 306／517（59%） |
| **合計** | **5／6／1,002** | | **515／1,013（50.8%）** |

- 8 個專案全部無法得到最終 schema；6 個在**第 1 份** migration 就停下。
- R1 樣本可重現：laravelio 2／1／6、BookStack 0／1／102 與 R1 相同。R2 補上 `nullableTimestamps` 後，BookStack 第 1 份仍因 `DB::table(...)->insert(...)` 失敗，與 R1 的預測一致。

## 結果二：檔名規則比 Laravel 嚴格

FreeScout 有 1 份檔名的時間戳是 7 位數（`2019_12_10_0856000_...`），koel 有 2 份描述段含連字號（`..._playlist-user_relationship.php`）。core 要求 `YYYY_MM_DD_HHMMSS_description.php`，任一檔不符就阻斷整個專案。

Laravel 的 Migrator 只要求檔名符合 `*_*.php`，再依字串排序，**這 3 個檔名在 Laravel 都能正常執行**。這是 8 個專案中 2 個全軍覆沒的原因，而且不涉及任何 PHP 語法支援。

## 結果三：單檔獨立分析的拒絕原因排名

每份 migration 單獨跑 `analyzeMigration`，看「就算前面都成功，它本身會不會被拒」。這只是語法分析，不做 replay。

| 拒絕原因 | 影響檔案 | 影響專案 | 只差這一項的檔案 |
|---|---|---|---|
| `statement:control-flow` | 188 | 7 | 111 |
| `statement:db` | 106 | 5 | 49 |
| `statement:assignment` | 88 | 7 | 1 |
| `modifier:after` | 85 | 7 | 73 |
| `blueprint:control-flow` | 43 | 7 | 27 |
| `blueprint:indirect-call` | 33 | 5 | 25 |
| `statement:static-call` | 24 | 4 | 16 |
| `argument:expression` | 15 | 4 | 12 |
| `blueprint-method:foreignUuid` | 13 | 2 | 9 |
| `inference:referenced-table` | 11 | 1 | 10 |
| `blueprint-method:morphs` | 10 | 4 | 5 |
| `statement:method-call` | 10 | 4 | 5 |
| `modifier:indexed` | 6 | 1 | 6 |

完整 37 類／41 種 reason 見 r9-coverage.json。「只差這一項」表示該檔所有診斷都是這個原因，支援它就能讓該檔通過。

### 被拒語句的實際寫法（r9-patterns.json）

| 寫法 | 語句數 | 說明 |
|---|---|---|
| `if (!Schema::hasTable(...))`、`hasColumn`、`hasIndex` 等防護條件 | 132 | **可依已知 schema 判斷**：在可信 replay 中，前一步的 schema 已知 |
| `DB::getDriverName()` 判斷 | 12 | 依資料庫種類分支，靜態分析無法決定 |
| `foreach`／`for`／`while` | 82 | 多數是逐筆處理資料或逐表重複同一操作 |
| `try` | 29 | |
| `DB::table(...)->update／insert／delete／each／chunk…` | 134 | **資料操作**，不改變 schema 結構 |
| `DB::statement(...)` | 21 | raw SQL，可能改變 schema，無法靜態判斷 |
| 變數指派 | 164 | 其中 58 個是讀資料（`->get()`、`->first()`、`insertGetId()` 等），多半搭配資料迴圈 |

`modifier:after` 是 `->after('欄位')`，只影響欄位在資料表中的**排列位置**，不影響本工具呈現的結構。

## 結果四：補相容性能走多遠（what-if）

每一步挑「支援後能讓最多檔案通過」的類別，累計單檔通過率；右欄是「每份檔案都能通過、且檔名合格」的專案。

| 步驟 | 支援類別 | 單檔通過率 | 全部可分析的專案 |
|---|---|---|---|
| 0 | （現況） | 50.8% | 0 |
| 1 | `statement:control-flow` | 61.8% | 0 |
| 2 | `modifier:after` | 69.1% | 0 |
| 3 | `statement:db` | 74.9% | 0 |
| 4 | `statement:assignment` | 82.1% | 0 |
| 8 | …`argument:expression` | 91.9% | 0 |
| 12 | …`statement:method-call` | 95.9% | 1（firefly） |
| 21 | …`combination:multiple-fluent-indexes` | 98.3% | 1（firefly） |

完整 21 步見 r9-coverage.json。注意：
- `statement:control-flow` 是混合類別，不可能整類支援。實際能做的是其中的 `hasTable`／`hasColumn` 防護條件。
- 21 步之後，其餘 7 個專案仍各有 1～7 種只出現在少數檔案的長尾寫法，例如 BookStack 的 `->collation()`、koel 的 `Schema::disableForeignKeyConstraints()`、snipe-it 的 `Schema::whenTableDoesntHaveColumn()`。
- 這裡只看單檔語法。真正跑通專案還要 replay 成功，例如 Laravel.io 有 schema dump，前面的表不在 migrations 裡。

## 對後續決策的意義（不在本批範圍，供使用者決定）

1. **阻斷粒度是主要瓶頸。** 在「一份失敗、後面全部未知」的模型下，專案要 100% 檔案都支援才有用，而長尾補不完。只靠逐項補 helper，很難讓真實專案從 0 個變成多數可用。
2. **資料操作（放寬一級）的效果有限但明確**：`statement:db` 影響 5 個專案、106 個檔案，但常與資料讀取的變數指派、`foreach` 同時出現，要一起處理才有效。
3. **`hasTable`／`hasColumn` 防護條件**有 132 處，而且在可信 replay 中可以**依已知 schema 求值**，不需要猜測。這是延續「不猜」原則、又能擴大覆蓋的候選方向。
4. **檔名規則**放寬到 Laravel 的實際規則，可以直接解除 2 個專案的整體阻斷，成本很低。
5. **`->after(...)`** 影響 7 個專案、85 個檔案，而且只影響欄位排列順序。若決定「接受但不記錄位置」，需要明確寫進契約。

以上都會改變 core 的支援範圍或可信度契約，須另立提案並經使用者核准。

## 限制

- 單檔獨立分析只有語法，不含 replay；通過不代表專案能重建。
- 每個語句只回報第一個拒絕原因，同一語句的其他問題可能被遮蔽。
- 樣本是知名的開源應用程式，不代表企業內部專案；挑選有規模與版本的考量，不是隨機抽樣。
- schema dump 只列出、不解析。Laravel.io 的 dump 含有 migrations 之外的既有表。
- 耗時沒有量測，也不做效能宣稱。

## 重現

需要 Node 22.12+、`npm ci`、能以 git 讀取公開 GitHub repo。不需要 PHP、Composer 或資料庫。

```sh
npm run build -w @lmv/migration-core
node scripts/coverage-samples.mjs fetch docs/research/r9-samples.json <樣本目錄>
node scripts/coverage-report.mjs docs/research/r9-samples.json <樣本目錄> > docs/research/r9-coverage.json
node scripts/coverage-patterns.mjs docs/research/r9-samples.json <樣本目錄> > docs/research/r9-patterns.json
```

`fetch` 用 git 稀疏取回固定 commit 的 `database/`、`composer.*` 與授權檔，逐一核對 SHA-256，不符就失敗。樣本目錄是不受信任的資料，腳本只讀取，不執行其中任何內容。
