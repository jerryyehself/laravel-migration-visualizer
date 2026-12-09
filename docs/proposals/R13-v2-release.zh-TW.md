# R13：2.0 完成標準與發布

- 狀態：done（修訂 1，2026-12-07 approved；2026-12-09 v2.0.0 發布）
- 日期／修訂：2026-12-07／1
- 負責端：雲端開發 session
- 依賴：R12（R12.1～R12.6 完成，PR #155）
- 相關 issue／PR：PR #155（與 R12 同一分支）

## 要解決的問題

R12 完成後，8 個真實專案（1,013 份 migration）都能重播到底並產生最終 Schema，每一處推定都有原因與行號。剩下要定義「2.0 算完成」的條件，避免無止境地追加支援。

## 2.0 完成標準

| # | 標準 | 狀態 |
|---|---|---|
| 1 | core 對外契約凍結為 1.x：公開匯出與 JSON 欄位列成清單，1.x 期間只新增、不改名或移除 | R13.2 |
| 2 | 8 個樣本專案都重播到底且有最終 Schema | 已達成（R12.6） |
| 3 | 每一處推定都看得到原因與行號 | 已達成（R12.1～R12.4） |
| 4 | schema dump 支援 PostgreSQL（`pg_dump` 純文字格式） | R13.1 |
| 5 | PR #155 合併後發布 2.0 | R13.3 |

## 批次

| 批次 | 內容 |
|---|---|
| R13.1 PostgreSQL dump | `parseSchemaDump` 依內容判斷 MySQL／PostgreSQL；PostgreSQL 解析 `CREATE TABLE`、`ALTER TABLE ... ADD CONSTRAINT`（主鍵、唯一、外鍵）、`CREATE [UNIQUE] INDEX`、序列預設值（自動遞增）、Laravel enum 的 `CHECK` 約束、`COMMENT ON COLUMN`、`COPY`／`INSERT` 的 `migrations` 資料列。不認得的定義照 R12.5 標不確定並列診斷。web 文案更新。core 0.23.0 |
| R13.2 契約凍結 | core 升為 1.0.0；文件列出公開匯出、`AnalysisResult`／`ProjectAnalysis`／`SchemaDump` 欄位與診斷代碼；相容性契約測試檢查公開匯出清單；說明 1.x 的版本規則 |
| R13.3 2.0 交付 | 應用程式版本 2.0.0、發布說明、教學與相容性矩陣更新；PR #155 檢查通過後合併，建立 v2.0.0 release |

## 排除

- SQLite dump、`pg_dump` 自訂／目錄格式（非純文字）。
- PostgreSQL 的函式、觸發器、檢視表、擴充套件：列為略過，不解析。
- R12 的排除項目維持不變（不解析 migration 內的手寫 SQL 等）。

## 驗收

- R13.1：PostgreSQL dump 邊界測試（型別對應、約束、序列、enum、部分索引、`COPY`）；solidtime 的 dump 實測。
- R13.2：公開匯出清單測試；文件與實際匯出一致。
- `npm run verify` 與 9 支瀏覽器驗收腳本通過。

## 使用者確認紀錄

- 2026-12-07：助理提出 2.0 完成標準草案（上表 1～5，第 4 項待決定是否納入），詢問「要照這份草案寫成提案，還是調整項目？」；使用者回覆「4ok」，即第 4 項 PostgreSQL dump 納入，草案照寫。據此修訂 1 為 approved。

## 交付紀錄

- R13.1（2026-12-07，core 0.23.0）：`parseSchemaDump` 依內容判斷 MySQL／PostgreSQL，拆成共用切句（`schema-dump-sql.ts`）與兩個方言解析器；PostgreSQL 支援範圍見相容性矩陣。SQLite 仍回報 `SCHEMA_DUMP_DIALECT`。實測 solidtime 的 `pgsql_test-schema.sql`：26 張表、35 筆 migration 紀錄（其中 4 筆是 Cashier 套件的 migration，專案中沒有對應檔案），只有 `users` 的部分索引標為不確定；使用 dump 後略過 31 份，其餘 37 份重播為 25 已套用、12 推定（推定原因皆為 migration 本身的非標準寫法或重播衝突）。驗證：core＋web 847 測試、`npm run verify` 15 項、schema dump 與工作台瀏覽器驗收。
- R13.2（2026-12-07，core 1.0.0）：[core 1.x 契約](../core-api.zh-TW.md) 列出匯出函式、型別欄位、診斷代碼與版本規則；`tests/public-api.test.ts` 在執行期檢查匯出與診斷代碼、在型別檢查時逐一核對 17 個型別的欄位集合（多或少一個欄位都無法通過 `npm run typecheck`）。新增具名型別 `AnalyzeProjectOptions`（原本是匿名參數型別，屬新增）。
- R13.3（2026-12-07）：產品／web 2.0.0；[第二版說明](../release-v2.zh-TW.md)；以 core 1.0.0 重跑量測 [r13-coverage.json](../research/r13-coverage.json)，無 dump 結果與 R12.6 相同（655／357／1），solidtime 使用 PostgreSQL dump 後 25 已套用／12 推定；README 更新。PR #155 CI（validate）通過後合併，merge commit 465cd98fb244a4c21e56f57b8942f01375849200。在該 commit 執行 `npm run release:bundle` 產生 `laravel-migration-visualizer-v2.0.0.tar.gz`（SHA-256 ba367a3640aaf68ffd51e874e1bf70a4f9cc2ee3d6574c5ade9fdd0ec138cf10，495 檔）；解壓後 `npm ci`、849 測試、型別檢查、建置均通過。
- 發布方式：雲端 session 無權建立 GitHub release（HTTP 403），2026-12-09 依使用者指示新增 `.github/workflows/release.yml` 與 `docs/release-notes/v2.0.0.md`（#156，merge 42ce6b3）。
- v2.0.0（2026-12-09）：使用者在 main 手動執行 Release workflow（run 48275343792，成功），tag `v2.0.0` 指向 42ce6b387b663c3946ea650c78dbd804b3a0e71d；附件 `laravel-migration-visualizer-v2.0.0.tar.gz`（SHA-256 2ba65b995e477b36d56c151d5b9149ecc7ff8ac32813e68cf1fff0abaee0c728）與 checksum。下載附件後 checksum 相符、manifest 497 檔逐檔 SHA-256 相符；解壓 source 後 `npm ci`、849 測試、型別檢查、建置均通過。先前在雲端 session 以 465cd98 產生的交付包未發布。
