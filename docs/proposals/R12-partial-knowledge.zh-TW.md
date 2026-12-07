# R12：標準寫法優先、可見推定的分析模型

- 狀態：done（修訂 2，2026-12-07 approved；#155 合併 465cd98）
- 依賴：R9 覆蓋率量測、R11.1／R11.2
- 範圍：core 的分析與可信度契約（公開 JSON 新增欄位）、schema dump 解析；web 配合顯示

## 原則（使用者 2026-12-07 確認）

> 這個專案主要目的是了解資料表演變，是否完全正確是次要，所以標出不確定部分即可，要判斷則由人為判斷。

> 這個專案對標的是**標準寫法**，不應該考慮太多非範本模式的寫法，除非有明確重複模式存在。

由此得出四條規則：

0. **寧可多呈現再標示，不要為了正確而少呈現**：不確定時照樣套用能識別的內容，標成「推定」，交給人判斷。

1. **官方語法全收**：Laravel 官方曾出現過的 Schema／Blueprint 語法都收錄，從 **Laravel 5.5** 起（R9 樣本中最舊的 FreeScout）。
2. **非典型外層忽略**：`if`、`foreach`、`try`、變數、自訂方法等包裝不去理解；**只取出能明確識別的 Schema 語法**套用，並把該份 migration 標為「**推定**」，指出被忽略的是哪幾行。
3. **有明確重複模式才特別處理**：R9 語料中只有兩種達到這個標準：`Schema::has*` 防護條件、`DB::table()` 資料操作。

## 「推定」的界線

**能判定**＝答案只依賴：檔案裡寫死的值、Laravel 官方方法的固定行為、前面 migration 推出的已知結構。

**推定**＝答案需要 migration 檔案以外的資訊：資料庫種類、設定檔、其他檔案裡的方法、資料庫裡的資料、手寫 SQL。推定時要說明缺的是哪一種資訊。

不做專案設定（例如資料庫種類），依資料庫分支的寫法以「忽略外層」處理並標示推定。

## 狀態

| 狀態 | 意義 |
|---|---|
| 已套用 | 整份都能判定 |
| **推定**（新增） | 有忽略的外層、需要外部資訊的語法，或重播時發生衝突；畫面列出原因與行號 |
| 無法分析 | 連 PHP 都無法解析，或找不到 migration 類別 |

- 推定與無法分析**都不會讓後面的 migration 停下**；重播繼續進行。
- 受推定 migration 影響的表標為「推定」，ERD 以虛線外框顯示；其他表維持已知。
- 無法分析的檔案只在檔案上標示，不對整個專案另加警告；要不要相信結果由使用者判斷。

## 批次

| 批次 | 內容 |
|---|---|
| R12.1 推定模型 | core：忽略外層並取出可識別的 Schema 語法；`AnalysisResult.notes` 記錄忽略／推定原因；`status: 'inferred'`；重播衝突改為略過該操作並標推定；快照記錄推定的表。web：顯示「推定」狀態、原因與行號、ERD 虛線外框。core 版本升級 |
| R12.2 防護條件 | `if (!Schema::hasTable/hasColumn/hasColumns/hasIndex(...))` 及其否定、else：用該語句當下的已知結構求值，只套用成立的分支；結構不明時照樣套用條件內的語法並標推定（else 分支同樣套用並標推定） |
| R12.3 資料操作 | `DB::table(...)` 起頭的資料操作鏈與其變數指派：略過並記錄，不標推定（不影響結構）。`DB::statement` 等手寫 SQL 仍屬推定 |
| R12.4 官方語法補齊 | 依 Laravel 5.5～13 原始碼補齊：舊版 `float(total, places)`、`morphs()`／`nullableMorphs()`（id 型別依官方預設，標推定）、`foreignIdFor()`（表名依 Laravel 命名慣例推出，標推定）等；以 R9 語料中實際出現者優先 |
| R12.5 schema dump | 解析 `php artisan schema:dump` 產生的 `database/schema/*.sql`（先支援 MySQL／MariaDB，再視樣本加 PostgreSQL／SQLite）：只處理 dump 會產生的 `CREATE TABLE`、索引、外鍵，以及 `migrations` 表的資料列（得知哪些 migration 已包含在 dump 中）。dump 作為初始結構；不解析 migration 內的手寫 SQL |
| R12.6 量測與交付 | 用 R9 的 8 個專案重跑，報告整份跑通數、推定 migration 數、推定的表比例；教學與相容性矩陣 |

## 排除

- 不做專案設定（資料庫種類、morph 預設型別等）。
- 不解析 migration 內的手寫 SQL（`DB::statement` 等）；SQL 解析只用於 schema dump。
- 不追 `$this->方法()`、其他檔案、設定檔。
- 不為沒有明確重複模式的非典型寫法寫特別規則。
- 不使用 AI。

## 驗收

- 每批都有成功、推定、無法分析的邊界測試；golden 依規則重新推導，不錄輸出。
- R12.6 報告量測前後差異；推定的每一處都能在畫面上看到原因與行號。
- `npm run verify` 與瀏覽器驗收腳本通過；相容性矩陣、AGENTS 契約摘要、教學更新。

## 使用者確認紀錄

- 2026-12-07：使用者提出「以 laravel 官方曾出現過的語法版本收錄即可，非典型寫法外層忽視，僅取可明確識別的語法部分並標明哪一份 migration 可能有問題」。
- 2026-12-07：使用者說明「這個專案主要目的是了解資料表演變，是否完全正確是次要，所以標出不確定部分即可，要判斷則由人為判斷」；據此改為不確定時照樣套用並標示推定。
- 2026-12-07：使用者確認「推定＝需要 migration 以外資訊」的界線（「1.可以」）；不處理資料庫種類；建議解除 SQL 解析排除（本提案限定用於 schema dump）；並重申「這個專案對標的是標準寫法，不應該考慮太多奇奇怪怪的非範本模式寫法，除非有明確重複模式存在」。
- 依上述確認，修訂 2 為 approved。官方語法起始版本採 Laravel 5.5（助理依樣本提出，使用者可再調整）。

## 交付紀錄

- R12.1（2026-12-07，core 0.18.0）：推定模型、重播略過（`SCHEMA_REPLAY_SKIPPED`）、`uncertainTables`、web 推定狀態與 ERD 點狀邊框。與批次表的偏離：推定原因沿用既有 `Diagnostic`（加 `level`、`table`），不另開 `AnalysisResult.notes`，避免同一件事有兩個欄位。驗證：core＋web 797 測試、`npm run verify` 15 項、8 支瀏覽器驗收腳本通過。量測見 [R12.1 量測](../research/r12-coverage.zh-TW.md)：8 個專案全部重播到底，583／429／1（已套用／推定／無法分析）。
- R12.2（2026-12-07，core 0.19.0）：`Schema::has*` 防護條件（`!`、`&&`、elseif、else；頂層與 Blueprint closure 內）於重播時求值，同一條件只求值一次；表不確定時全部分支套用並回報 `SCHEMA_GUARD_UNDECIDED`；未套用的操作記在 `guardedOut`，web 操作清單標示「條件不成立，未套用」「與當時結構衝突，已略過」「推定」。量測：已套用 583→605、推定 429→407、不確定表 151→130（snipe-it 349→370）；firefly 不變，因其條件內再包 `try`，依原則仍屬推定。
- R12.3（2026-12-07，core 0.20.0）：`DB::table(...)` 資料操作與其 `=` 指派略過，記在 `AnalysisResult.ignored`，不產生診斷；web 單次變更摘要列出「略過的資料操作」與行號。與批次表的細節：包在 `foreach` 等外層內的資料操作仍屬推定（外層可能藏有其他語法）。量測：已套用 605→653、推定 407→359；不確定表不變（130），符合資料操作不影響結構。
- R12.4（2026-12-07，core 0.21.0）：整數旗標 `integer($c, $autoIncrement, $unsigned)`、舊版 `float(total, places[, unsigned])`（不標推定）；`morphs()`／`nullableMorphs()`、`foreignIdFor()`、`constrained()` 慣例表名依 Laravel 預設推出並以 `INFERRED_CONVENTION` 標推定；`Schema::disable/enableForeignKeyConstraints()` 略過。未做：`fullText`（索引模型未含此類型）、`charset`／`collation`（不影響表與欄位結構，留待後續判斷）。量測：已套用 653→655、推定 359→357、不確定表 130→129；檔案層級改善小，因整數旗標所在檔案多半另有控制流程等非標準寫法。
- R12.5（2026-12-07，core 0.22.0）：`parseSchemaDump` 解析 MySQL／MariaDB `schema:dump`（CREATE TABLE、索引、外鍵、`migrations` 資料列）；`analyzeProject` 新增 `uncertainTables` 選項；web 匯入自動挑出 `database/schema/*.sql`、可勾選是否使用，並列出 dump 載入摘要、診斷與略過的 migration。PostgreSQL／SQLite 尚未支援（樣本中只有 solidtime 的測試用 pgsql dump），以 `SCHEMA_DUMP_DIALECT` 說明並不使用。量測：Laravel.io 使用 dump 後 9 份全部已套用（無 dump 時 3／6）、最終 21 張表、無不確定表；瀏覽器驗收 `scripts/verify-r12-schema-dump.py`。
- R12.6（2026-12-07）：8 個專案最終量測——已套用 655、推定 357、無法分析 1（R9 時只有 5 份有可信快照）、最終 272 張表中 129 張不確定；Laravel.io 使用 dump 後 9／9 已套用。教學 [milestone-46](../milestone-46.zh-TW.md)；相容性矩陣、AGENTS 契約摘要、README、使用指南均已更新。驗證：core＋web 841 測試、`npm run verify` 15 項、9 支瀏覽器驗收腳本。
