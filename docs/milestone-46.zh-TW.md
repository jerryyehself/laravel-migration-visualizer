# Milestone 46：R12 標準寫法優先、可見推定的分析模型

依 [R12 提案](proposals/R12-partial-knowledge.zh-TW.md) 修訂 2，PR #155。core 0.17.0 → 0.22.0，分六批（R12.1～R12.6）。量測報告見 [R12 量測](research/r12-coverage.zh-TW.md)，欄位與代碼見[相容性矩陣](compatibility.zh-TW.md)。

## 為什麼要改

R9 量測 8 個公開 Laravel 專案、1,013 份 migration：一半的檔案單獨分析能通過，但**只有 5 份得到可信快照**。原因不在缺少哪個 helper，而在「一個檔案看不懂，後面全部未知」的阻斷模型。

使用者確認的原則：

- 這個專案的目的是**看資料表怎麼演變**，完全正確是次要。
- 看不懂的地方**標出來，交給人判斷**，不要因此少呈現。
- 支援以 Laravel 官方標準寫法為準（5.5 起）；非典型寫法只取可明確識別的部分，除非有明確重複模式，不寫特例。

## 結果

| 階段 | 已套用 | 推定 | 無法分析 | 不確定的表（最終 272 張） |
|---|---|---|---|---|
| R9（core 0.16.0） | 5 份有可信快照，8 個專案都停在第一個看不懂的檔案 | — | — | — |
| R12.1 推定模型 | 583 | 429 | 1 | 151 |
| R12.2 防護條件 | 605 | 407 | 1 | 130 |
| R12.3 資料操作 | 653 | 359 | 1 | 130 |
| R12.4 官方語法 | 655 | 357 | 1 | 129 |
| R12.5 schema dump | Laravel.io 使用 dump：9／9 已套用、0 不確定（無 dump 時 3／6） | | | |

8 個專案現在全部重播到最後一份，都有最終 Schema。

## R12.1：從「阻斷」改成「推定」

### 狀態

| 狀態 | 畫面 | 什麼時候 |
|---|---|---|
| `applied` | 已套用 | 整份都看得懂 |
| `inferred` | 推定 | 有看不懂的寫法；可識別的 Schema 語法照樣套用 |
| `failed` | 無法分析 | PHP 無法解析或找不到 Migration 類別；結構沿用前一份 |
| `blocked` | 已阻擋 | 只有檔名無法排序時（順序本身未知） |

### 「忽略外層」怎麼做

```php
foreach ($tables as $name) {          // ← 看不懂：外層忽略，回報 UNSUPPORTED_STATEMENT
    Schema::table('users', function ($t) {   // ← 看得懂：照樣套用，操作標 inferred
        $t->string('nickname');
    });
}
```

分析器走訪語法樹，找出外層裡面**直接的** `Schema::` 呼叫或 Blueprint 語句，其他一律不求值。這和後端處理一份不完全信任的請求很像：不拒絕整個請求，只取出驗證過的欄位，其他記錄下來。

### 重播衝突只略過一筆

以前一個操作衝突（例如刪除不存在的欄位）就整份回滾，後面全部未知。現在只略過那一筆（`SCHEMA_REPLAY_SKIPPED`），還原該表，繼續往下。受影響的表列入 `uncertainTables`，ERD 以點狀邊框和「推定」標記；表被 drop 或確定地重新 create 時才清除。

## R12.2：`Schema::has*` 防護條件

```php
if (!Schema::hasTable('users')) {
    Schema::create('users', function ($t) { $t->id(); $t->string('name'); });
}
```

分析時不知道當下有哪些表，所以把條件**掛在操作上**（`guards`），重播到那裡再用當時的結構求值。

關鍵細節：Laravel 執行 `if` 時只求值一次。如果每個操作各自求值，`createTable` 之後 `hasTable` 就變真，後面的欄位會全部被誤判為不套用。所以每個條件有 `id`，同 `id` 的操作共用第一次的結果——就像後端在交易開始時讀一次設定，而不是每一步都重讀。

條件讀到「不確定」的表時無法判斷：兩邊分支都套用，回報 `SCHEMA_GUARD_UNDECIDED`。

## R12.3：`DB::table` 資料操作

`DB::table('users')->insert(...)` 只動資料列，不可能改結構，所以略過並列在 `AnalysisResult.ignored`，**不是診斷、不算推定**。`DB::statement` 這類手寫 SQL 可能改結構，仍屬推定。

## R12.4：官方語法補齊

分兩類處理：

- **語意明確的官方簽名**，完整支援、不標推定：`integer($c, $autoIncrement, $unsigned)`（語料中 133 處）、舊版 `float($c, $total, $places)`、`Schema::disableForeignKeyConstraints()`（略過）。
- **需要 migration 以外資訊**才能確定的，依 Laravel 預設推出並標推定（`INFERRED_CONVENTION`）：
  - `morphs()`：主鍵型別取決於專案設定（預設 int）。
  - `foreignIdFor(Order::class)`：欄名 `order_id`、表名 `orders`，但主鍵型別與表名取決於 Model。
  - `constrained()` 不帶表名：依 `Str::plural` 慣例；工具的複數規則只涵蓋常見情況，所以標推定由人確認。

「推定」的界線就是：**需要 migration 檔以外的資訊才能確定**。

## R12.5：schema dump

`php artisan schema:dump` 會把結構和 `migrations` 表的紀錄寫進 `database/schema/<連線>-schema.sql`。Laravel 遇到空資料庫時先載入 dump，再只跑 dump 沒記錄的 migration。工具照做：

1. `parseSchemaDump` 只解析 MySQL dump 會產生的 `CREATE TABLE`（欄位、索引、外鍵）與 `INSERT INTO migrations`。
2. 欄位型別反向對應回 Blueprint：`tinyint(1)`→boolean、`varchar(n)`→string、`int unsigned AUTO_INCREMENT`→自增主鍵…
3. MySQL 會替每個外鍵自動加一個同名 KEY；Laravel 的 `foreign()` 不會建立它，所以略過，避免和 migration 推出的結構不一致。

SQL 解析只用在 dump（AGENTS 的明確例外），migration 內的手寫 SQL 永遠不解析。PostgreSQL／SQLite dump 尚未支援，會說明並不使用。

## 驗證

- 每批的預期都依 Laravel 語意先推導再寫成明確斷言，golden 不錄製輸出。
- core＋web 測試、`npm run verify`、9 支瀏覽器驗收腳本（含新的 `verify-r12-schema-dump.py`）。
- 量測：`node scripts/coverage-report.mjs docs/research/r9-samples.json <樣本目錄>`，樣本依固定 commit 與 SHA-256 核對。

## 刻意沒做的

- firefly 的 `if (!Schema::hasTable(...)) { try { … } }`：`try` 是非標準外層，依原則維持推定。
- `fullText`／`spatial` 索引、`charset`／`collation`：目前的索引與欄位模型不含這些。
- 專案設定（morph 型別、資料庫種類）、`$this->方法()`、其他檔案：都在 migration 以外，不追。
