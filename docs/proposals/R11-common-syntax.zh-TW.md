# R11：真實專案常見寫法支援

- 狀態：in_progress（修訂 1，2026-12-07 核准；R11.1、R11.2 完成，R11.3～R11.4 待做）
- 負責端：本 session；與 R10（只改 web）並行，R11 只改 core
- 依賴：R9 的 reason 代碼與覆蓋率量測（docs/research/r9-coverage.zh-TW.md）
- 相關：GitHub milestone／issue 於交付時建立；PR #153（與 R10 同一分支）

## 要解決的問題

R9 量到 8 個公開專案、1,013 份 migrations 中，只有 5 份得到可信快照。阻斷原因大致分三類：容易支援的寫法、可以支援但要定規則的寫法、靜態分析本質上做不到的寫法。本提案處理前兩類；第三類（原始 SQL、依資料庫種類分支、名稱來自 config／變數）要靠「阻斷粒度」決策，不在本提案。

## 範圍與批次

每一項都依固定版本的 Laravel 原始碼實作（Laravel 12 framework commit `71cf667d43f9cd3f840b1733bb2b7bec65d72282`，與相容性矩陣相同），並用 R9 的 coverage-report 重新量測前後差異。

| 批次 | 內容 | R9 影響（檔案數） | 契約影響 |
|---|---|---|---|
| R11.1 低風險寫法 | `->after('欄位')`、`->first()`、`$table->after('欄位', function …)`、`float`、`ipAddress`、`year`、`foreignUuid`（含 `constrained()`）、Blueprint 方法名大小寫不敏感（PHP 方法名本來就不分大小寫，例如 `datetime()`＝`dateTime()`） | after 86、foreignUuid 13、其他各 1～3 | 不新增欄位；**欄位位置不建模**（after／first 接受但不改變欄位順序），寫入相容性矩陣 |
| R11.2 檔名規則 | 改為和 Laravel Migrator 一致：檔名符合 `*_*.php` 即可，依檔名字串排序；重複名稱仍阻斷 | 2 個專案整體阻斷 | 排序診斷的觸發條件改變，相關測試依新規則重新推導 |
| R11.3 Schema 防護條件 | `if (!Schema::hasTable(...))`、`hasColumn`、`hasIndex` 依**已知的前一步結構**求值，只展開成立的分支 | 約 132 處語句 | analyzeProject 需在分析時提供前一步結構；前一步未知時維持現狀（未知） |
| R11.4 資料操作略過 | `DB::table(...)->insert／update／delete／each…` 等不改結構的資料操作，明確標示「已略過」而不是判定無法分析 | 約 134 處語句 | 新增「略過」紀錄欄位，core 版本升級；原始 SQL（`DB::statement`）不在此列 |

R11.3、R11.4 動到可信度契約，已併入 [R12](R12-partial-knowledge.zh-TW.md) 修訂 2（R12.2 防護條件、R12.3 資料操作），本提案不再另做。

## 排除

- `morphs()`／`nullableMorphs()`：id 型別取決於執行期設定（`Builder::defaultMorphKeyType`），維持先前的排除決定。
- `foreignIdFor()`：取決於 model 類別。
- `fullText()`：需要新的索引種類，另議。
- `charset()`／`collation()`：本模型沒有對應欄位，另議。
- BookStack 的 `->indexed()`：不是 Laravel 方法，Laravel 會默默忽略、不建立索引；維持拒絕，因為指出它有助於使用者發現問題。
- 原始 SQL、依資料庫種類分支、名稱來自 config／變數。

## 驗收條件

- 每項支援都有成功與拒絕案例的測試；既有 golden 不受影響（若受影響須說明原因並依原始碼重新推導）。
- 重新執行 R9 量測，報告前後的單檔通過率與專案層級結果。
- `npm run verify` 通過；相容性矩陣與教學文件更新。

## 使用者確認紀錄

- 2026-12-07：使用者問「那為什麼不納入寫法就好？」，回覆說明三類後，使用者回覆「為何不一起做」。依此核准 R11（前兩類寫法支援）與 R10 並行；阻斷粒度變更不在本提案範圍。

## 交付紀錄

- R11.1（PR #153 同分支）：core 0.17.0。新增 `tests/common-syntax.test.ts`（19 tests）；R9 的 `rejection-reasons.test.ts` 中以 after 當拒絕範例的案例改用 collation／charset，並把 Laravel.io 案例改為「已支援，格式錯誤時仍拒絕」。既有 golden 未受影響。
- R11.1 量測（以 R9 的 8 個樣本、同一 commit 重跑 coverage-report）：
  - 單檔獨立通過：515 → 603／1,013（50.8% → 59.5%）。
  - 專案層級：8 個專案的套用數都沒有變（合計仍 5 份）。Laravel.io 第 3 份現在能分析，但緊接著在重播時遇到 `Unknown table: articles`，因為 articles 表在它的 schema dump 裡，不在 migrations 中。solidtime 的首個阻斷從 `foreignUuid`＋`uniqueIndex` 剩下 `uniqueIndex`。
  - 結論：補寫法讓更多單檔可讀，但專案層級要往前，還需要 R11.2（檔名規則，影響 FreeScout 與 koel）以及阻斷粒度與 schema dump 的處理。
- R11.2（PR #153 同分支）：檔名規則依 Laravel Migrator（framework 71cf667 的 `getMigrationFiles`：`glob('*_*.php')`、依 basename 排序）放寬為 `*_*.php`，不再要求日期格式；以 `.` 開頭的隱藏檔與非 `.php` 仍拒絕。重複名稱維持阻斷：Laravel 的 `keyBy` 會默默保留後者，本工具不替使用者決定。`project.test.ts` 的檔名案例依新規則重新推導，並加入 R9 語料中 FreeScout（7 位數時間）與 koel（含連字號）的真實檔名。
- R11.2 量測：專案層級套用 20 份（R11.1 後為 5 份）。koel 由整體阻斷變為前 14 份套用，停在第 15 份的 `blueprint:control-flow`；FreeScout 套用 1 份，停在第 2 份的動態參數 `argument:expression`。
