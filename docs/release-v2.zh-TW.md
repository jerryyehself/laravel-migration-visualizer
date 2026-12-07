# 第二版交付：產品 2.0.0／core 1.0.0

第二版的目標是讓真實專案的 migration「看得到演變、知道哪裡不確定」：完全正確是次要，不確定的部分照樣呈現並標示，交給人判斷（R12 原則）。完成標準見 [R13 提案](proposals/R13-v2-release.zh-TW.md)。

## 與第一版的差異

| 項目 | 第一版（1.0.0／core 0.14.0） | 第二版（2.0.0／core 1.0.0） |
|---|---|---|
| 看不懂的寫法 | 整份 migration 失敗，後面全部停下 | 照樣套用可識別的 Schema 語法，標「推定」並列出原因與行號；不阻擋後續（R12.1） |
| `if (!Schema::hasTable(...))` 等防護條件 | 不支援 | 以當下結構求值，只套用成立的分支（R12.2） |
| `DB::table(...)` 資料操作 | 不支援 | 略過並列出，不影響結構、不算推定（R12.3） |
| 官方語法 | Laravel 12 子集合 | Laravel 5.5 起的官方 Schema／Blueprint 語法；需要專案設定才能確定的慣例（`morphs()`、`foreignIdFor()` 等）標推定（R11、R12.4） |
| `php artisan schema:dump` | 不支援 | MySQL／MariaDB 與 PostgreSQL 的 dump 作為初始結構，只重播 dump 未包含的 migration（R12.5、R13.1） |
| 工作台 | 單欄 | 「以檔案為主／畫布優先」兩種版面、dagre 排版、ERD 推定表點狀邊框（R7～R10） |
| core 對外介面 | 未承諾穩定 | 1.x 契約凍結（R13.2，[契約文件](core-api.zh-TW.md)） |

## 量測（8 個公開專案，1,013 份 migration）

| | R9（第二版開發前） | 2.0 |
|---|---|---|
| 能產生最終 Schema 的專案 | 0／8（全部停在第一個看不懂的檔案） | 8／8 |
| 已套用／推定／無法分析 | 只有 5 份 migration 有可信快照 | 655／357／1 |
| 最終資料表（其中不確定） | — | 272（129） |

使用專案附帶的 schema dump：Laravel.io（MySQL）9／9 份已套用、沒有不確定的表；solidtime（PostgreSQL）dump 已含 31 份，其餘 37 份 25 已套用、12 推定。剩下的推定都來自非標準寫法（控制流程、變數、自訂方法等），依原則不另寫特例。量測資料：[r13-coverage.json](research/r13-coverage.json)。

## 驗證

`npm run verify`（tests、typecheck、build、demo scripts）與 9 支瀏覽器驗收腳本；CI 執行相同的 verify。交付包規則與第一版相同（`npm run release:bundle`，見 [第一版交付說明](release-v1.zh-TW.md)）。

## 已知限制

- 靜態分析：不執行 PHP、不連資料庫；`if`／`foreach`／`try`／自訂方法等非典型外層只取出可識別的 Schema 語法並標推定。
- schema dump 不支援 SQLite 與 `pg_dump` 非純文字格式；全文、空間、運算式索引與部分索引條件不建模，該表標不確定。
- 不做專案設定（資料庫種類、morph 預設型別），依資料庫分支的寫法標推定。
- 沒有草稿持久化；暫緩下載互動與落盤驗收（使用者 2026-10-04 要求）。
- 套件仍 private，沒有 npm 發布；線上版由 GitHub Pages 提供。
