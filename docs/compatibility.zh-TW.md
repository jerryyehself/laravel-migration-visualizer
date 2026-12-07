# 第一版相容性矩陣

目標是可驗證的靜態分析子集合，不是完整 Laravel 或資料庫 interpreter。基準為固定 Laravel 12 framework commit `71cf667d43f9cd3f840b1733bb2b7bec65d72282`；[Blueprint 原始碼](https://github.com/laravel/framework/blob/71cf667d43f9cd3f840b1733bb2b7bec65d72282/src/Illuminate/Database/Schema/Blueprint.php)。支援概覽見 README「支援範圍」，完整參數政策見各 milestone 教學。

| 類別 | 第一版支援 | 主要限制／證據 |
|---|---|---|
| PHP 入口 | 一個匿名／具名 Migration 的 up、namespace/use alias | 不執行 PHP；down/helper methods 不分析；core.test |
| Schema lifecycle | create/table/rename/drop/dropIfExists | 靜態名稱／closure；table-lifecycle.test |
| Columns | integer 家族、string/char/text、boolean/date/json/uuid、decimal、時間／enum；R11.1 起 float（Laravel 11+ 的單一 precision，預設 53）、year、ipAddress（預設欄名 ip_address） | 明確參數子集合；舊版 float(total, places) 拒絕；core/column-helpers/common-syntax.test |
| Modifiers | nullable/unsigned/default/comment/current time metadata；R11.1 起 after/first | default 靜態 scalar；current 不求值；**欄位位置不建模**：after／first 接受但不改變欄位順序，也不檢查被參照欄位；current-on-update/common-syntax.test |
| Helpers | timestamps、nullableTimestamps（靜態 precision 子集合）、softDeletes、rememberToken 與對應 drop | helpers 展開既有 commands；column-helpers／nullable-timestamps.test |
| Indexes | index/unique/primary、drop、一般 index/unique rename | 不支援 primary rename、fullText、spatial、algorithm；indexes/rename-index.test |
| Foreign keys | foreign/references/on、foreignId／foreignUuid＋constrained、actions、dropForeign、dropConstrainedForeignId | 不推測 custom constraint；外部 initialSchema 必須符合契約；foreign-keys.test |
| Polymorphic | numeric/nullableNumericMorphs、uuid/nullableUuidMorphs、dropMorphs | 不支援 runtime morphs、ULID、after，不猜 target/FK；三個 morph tests |
| change | 保守欄位定義完整替換 | 不改自增／FK 參與欄位，不支援 helper/foreignId/change 同鏈 index；change-column.test |
| Project | 檔名排序、batch、before/after、structural diff、diagnostics | 檔名規則同 Laravel Migrator：`*_*.php`、依 basename 字串排序（R11.2）；重複名稱仍阻斷（Laravel 會默默以後者覆蓋）；R12 起推定／無法分析不阻擋後續，只有檔名問題使 final 為 null；project.test |
| UI | 多檔／資料夾匯入、診斷定位、編輯副本、JSON、ERD 快照／比較／明細 | 副本只在瀏覽器記憶體；不執行 migration；web tests |

## R11.1 補充規則

- `$table->after('欄位', function …)`：callback 內的語句照一般 Blueprint 語句分析；callback 可接收 Blueprint 參數，或不帶參數而以 `use ($table)` 捕獲外層 Blueprint。其他形式（動態欄名、arrow function、捕獲其他變數）拒絕為 `blueprint-method:after`。
- Blueprint 方法名不分大小寫（PHP 方法解析規則），例如 `datetime()` 等於 `dateTime()`。串接的欄位 modifier 是 Laravel 的 Fluent 屬性，維持區分大小寫，例如 `->Nullable()` 拒絕。
- 仍不支援：`fullText()`、`charset()`／`collation()`（`morphs()`、`foreignIdFor()` 自 R12.4 起以推定支援，見下方）；BookStack 的 `->indexed()` 不是 Laravel 方法（Laravel 會默默忽略），維持拒絕。

## 拒絕的語法

動態值、variables、control flow、helper calls、macros、connection、raw SQL、未支援 API／方法鏈產生 diagnostics；不把缺少分析能力的內容默認成成功。

R12（core 0.18.0）起，這些 diagnostics 的 `level` 為 `inferred`：外層看不懂的語句被忽略，其內可明確識別的 Schema 呼叫與 Blueprint 語句照樣套用，所屬 migration 標為推定，不阻擋後續 replay。`level: 'fatal'` 只有 `PARSE_ERROR` 與 `MIGRATION_COUNT`。

## 推定與重播（R12，core 0.18.0）

| 欄位／代碼 | 意義 |
|---|---|
| `Diagnostic.level` | `fatal`（無法分析，或檔名問題造成的 `SCHEMA_BLOCKED`）或 `inferred`（推定）；ordering 階段的檔名診斷沒有 level |
| `Diagnostic.table` | 能指出時，受影響的資料表 |
| `AtomicOperation.inferred` | 取自看不懂的外層內部；為 `true` 時才出現 |
| `AnalysisResult.status` | `complete`／`inferred`／`failed`；`complete` 布林維持「完全看懂」 |
| `MigrationSnapshot.status` | `applied`／`inferred`／`failed`／`blocked` |
| `SCHEMA_REPLAY_SKIPPED` | 操作與目前結構衝突，只略過這一筆，還原該表後繼續；severity `warning` |
| `ProjectAnalysis.uncertainTables` | 結構可能不準的表；隨 rename 移動，drop 或確定的 create 時清除 |
| `ProjectAnalysis.inferredCount`／`failedCount` | 推定與無法分析的份數 |
| `ProjectAnalysis.finalSchema` | 除檔名問題外一律有值；`lastValidSchema` 等於最終狀態 |

0.17.0 的 `SCHEMA_REPLAY_ERROR`（整份回滾）與依賴阻擋（`blocked` 因前序失敗）已移除。

## 防護條件（R12.2，core 0.19.0）

`if` 的條件只由 `Schema::hasTable`／`hasColumn`／`hasColumns`／`hasIndex` 組成（可加 `!`、以 `&&` 連接，含 `elseif`／`else`）時視為看得懂，不標推定；up() 頂層與 Blueprint closure 內都適用。其他條件（`||`、`!(… && …)`、變數參數、`hasIndex` 的 `fulltext` 等型別）仍走 R12.1 推定路徑。

| 欄位／代碼 | 意義 |
|---|---|
| `AtomicOperation.guards` | 操作所在的條件，外層在前；每個條件有 `id`、`checks`、`holds`（else 分支為 `false`）、`source` |
| `MigrationSnapshot.guardedOut` | 條件不成立、未套用的操作索引 |
| `SCHEMA_GUARD_UNDECIDED` | 條件讀到不確定的表，無法判斷：所有分支都套用並標推定（severity `warning`，level `inferred`，table） |

求值規則：重播到該條件時以當下結構求值，同一個 `id` 只求值一次（如同 Laravel 執行 `if` 時），所以 `if (!Schema::hasTable('users')) { Schema::create('users', …) }` 不會因建表後條件改變而漏掉欄位。`hasColumn(s)` 欄名不分大小寫；`hasIndex` 以名稱或依序相同的欄位陣列比對，型別 `unique` 也符合 primary。已知差異：Blueprint closure 內的條件在 Laravel 是 closure 執行時（該 Schema 呼叫的任何指令之前）求值，本工具在條件內第一個操作重播時求值；兩者只在同一個 closure 先改了條件所讀的結構時才不同。

## 資料操作（R12.3，core 0.20.0）

up() 中以 `DB::table(...)` 起頭的語句（含 `$x = DB::table(...)…` 指派，條件分支內也適用）只讀寫資料列、不影響結構：略過，列在 `AnalysisResult.ignored`（`reason: 'statement:db-table'`、`source`），不產生診斷、不影響 `complete`／`status`。`DB::statement`／`DB::update` 等手寫 SQL、`DB::connection()->table()`、`+=` 等複合指派、以及包在 `foreach` 等外層的資料操作仍屬推定。

## 官方語法補齊（R12.4，core 0.21.0）

| 語法 | 處理 | 推定？ |
|---|---|---|
| `integer($c, $autoIncrement = false, $unsigned = false)`（各整數大小）、`unsigned*($c, $autoIncrement = false)` | 旗標須為布林字面值；自增即主鍵，等同 increments；自增欄位不可 change | 否 |
| 舊版 `float($c, $total, $places[, $unsigned])` | 三或四個參數只可能是 Laravel 11 之前的寫法：precision＝total、scale＝places；兩個參數仍依 Laravel 11 的 precision 解讀 | 否 |
| `morphs()`／`nullableMorphs()` | 依官方預設 int 主鍵，展開同 numericMorphs | 是：`inference:morph-key-type`（專案可改成 uuid／ulid） |
| `foreignIdFor(Model::class, $column = null)` | 欄名 `snake(類別名)_id`；`constrained()` 不帶表名時用 Model 表名 `snake(複數)`；`::class` 只在此處接受 | 是：`inference:model-key`（主鍵型別與表名取決於 Model） |
| `constrained()` 不帶表名 | 依 `Str::of($c)->beforeLast("_$ref")->plural()`；原本 8 個固定名詞（users、posts…）不標推定 | 其餘是：`inference:referenced-table:constrained` |
| `Schema::disableForeignKeyConstraints()`／`enableForeignKeyConstraints()` | 只切換連線設定，略過並列入 `ignored`（`schema:connection-setting`） | 否 |

推定的語句產生診斷 `INFERRED_CONVENTION`（level `inferred`，table），其操作標 `inferred`。複數規則只涵蓋常見規則與少數不規則／不可數字，因此一律標推定由人確認。

## Schema dump（R12.5，core 0.22.0）

`parseSchemaDump(sql, file)` 只解析 `php artisan schema:dump` 會產生的內容：MySQL／MariaDB（R12.5）與 PostgreSQL（R13.1，core 0.23.0，見下節），依內容自動判斷；migration 內的手寫 SQL 永遠不解析。

| 內容 | 處理 |
|---|---|
| ``CREATE TABLE `t` (…)`` | 欄位對應回 Blueprint 型別：int→integer、bigint→bigInteger、tinyint(1)→boolean、varchar(n)→string、char(n)→char、decimal／float(p,s)、enum、datetime／timestamp／time(p)、text 家族、json、date、year 等；`unsigned`、`NOT NULL`、`AUTO_INCREMENT`、`DEFAULT`（含 `CURRENT_TIMESTAMP`）、`ON UPDATE CURRENT_TIMESTAMP`、`COMMENT`。`CHARACTER SET`／`COLLATE`／表選項忽略 |
| `PRIMARY KEY`／`UNIQUE KEY`／`KEY`／`CONSTRAINT … FOREIGN KEY` | 主鍵命名同 Blueprint 慣例（`表_欄_primary`）；MySQL 為外鍵自動建立的同名 KEY 略過（Laravel 的 `foreign()` 不會建立它） |
| `` INSERT INTO `migrations` `` | 已包含在 dump 中的 migration 名單（單列與多列 INSERT 都支援） |
| `migrations` 表本身 | 不放入結構 |
| 不認得的欄位型別、`FULLTEXT`／`SPATIAL` 索引、其他表元素 | `SCHEMA_DUMP_UNSUPPORTED`，該表列入 `uncertainTables` |
| SQLite 等其他方言 | `SCHEMA_DUMP_DIALECT` 只報一次，整份不使用 |

使用方式與 Laravel 相同：以 dump 作為 `analyzeProject` 的 `initialSchema`（不確定的表透過新的 `uncertainTables` 選項帶入），只重播 dump 名單以外的 migration。web 匯入資料夾時自動找 `database/schema/*.sql`（或 `*-schema.sql`），也可以和 PHP 檔一起選取或拖放；輸入區可取消勾選以比較。

### PostgreSQL dump（R13.1，core 0.23.0）

純文字格式的 `pg_dump`（Laravel 的 `schema:dump` 預設輸出）。辨識依據：`PostgreSQL database dump` 標頭、`ALTER TABLE ONLY`、`SELECT pg_catalog.…` 或 `COPY … FROM stdin`。

| 內容 | 處理 |
|---|---|
| `CREATE TABLE public.t (…)` | 依 Laravel PostgresGrammar 反推：`character varying(n)`→string、`character(n)`→char、integer／bigint／smallint、boolean、uuid、json／jsonb、text、date、bytea→binary、inet→ipAddress、macaddr→macAddress、`double precision`→double、real→float、`numeric(p,s)`→decimal、`timestamp(p) without/with time zone`→timestamp／timestampTz、time／timeTz；`NOT NULL`、`DEFAULT`（去掉 `::型別` 轉型；`CURRENT_TIMESTAMP`→useCurrent）。名稱的 schema 前綴（`public.`）忽略 |
| `CONSTRAINT … CHECK (((c)::text = ANY (ARRAY[…])))` | Laravel 在 PostgreSQL 的 enum 寫法：該 varchar 欄位改為 enum 並列出允許值；其他 CHECK 忽略 |
| `ALTER TABLE … ADD CONSTRAINT` 主鍵／`UNIQUE`／`FOREIGN KEY` | 主鍵命名同 Blueprint 慣例；`ON UPDATE`／`ON DELETE` 前後順序皆可 |
| `ALTER COLUMN … SET DEFAULT nextval(…)`、`GENERATED … AS IDENTITY` | 自動遞增 |
| `CREATE [UNIQUE] INDEX … USING btree (欄位)` | 一般／唯一索引 |
| gin／gist 等索引、運算式索引、`WHERE` 部分索引 | `SCHEMA_DUMP_UNSUPPORTED`，該表列入 `uncertainTables`（部分索引仍記錄索引本身） |
| 陣列型別、`GENERATED ALWAYS AS (…)` 計算欄位、其他型別 | `SCHEMA_DUMP_UNSUPPORTED` |
| `COMMENT ON COLUMN` | 欄位註解 |
| `COPY public.migrations … FROM stdin`、`INSERT INTO public.migrations` | 已包含在 dump 中的 migration 名單 |
| 函式、觸發器、檢視表、型別等 | `SCHEMA_DUMP_IGNORED`；`SET`、序列、擴充套件不含表結構，直接略過 |

`tests/fixtures/compatibility/cases.json` 是獨立撰寫的正／負 contract probes：列出 PHP statement 與預期 operations，不由 analyzer 錄製。它示範上述類別的邊界，不宣稱逐一覆蓋所有 Laravel methods；其他細節由各既有回歸／golden 覆蓋。

## 拒絕原因代碼（core 0.16.0 起）

每筆分析階段的 diagnostic 都有 `reason`，供統計「卡在哪裡」使用。`code` 與 `message` 維持原意；`message` 是給人讀的說明，可能調整，`reason` 才是穩定契約。ordering、replay、dependency 階段的 diagnostic 沒有 `reason`，以 `code` 區分即可。

格式為 `類別:細節`，部分類別再加上 `:對象`。對象是拒絕發生當下正在處理的 Laravel 方法或 modifier，例如 `argument:expression:string`、`combination:command-modifiers:dropColumn`；Schema facade 方法寫成 `schema.<方法>`，例如 `argument:count:schema.create`。

| 類別 | 代碼 | 意義 |
|---|---|---|
| 檔案 | `parse:error` | PHP 語法無法解析 |
| | `migration:count` | 找不到、或找到超過一個含 up() 的 Migration 類別 |
| up() 語句 | `statement:db` | DB facade 呼叫，例如 `DB::table(...)->insert(...)`、`DB::statement(...)` |
| | `statement:control-flow` | if、for、foreach、while、do、switch、try |
| | `statement:schema-chain` | 由 Schema 起頭但不是直接呼叫，例如 `Schema::connection(...)->create(...)` |
| | `statement:static-call` | 其他類別的靜態呼叫，例如 `Artisan::call(...)` |
| | `statement:method-call` | `$this->...`、`$var->...` 等方法呼叫 |
| | `statement:function-call` | 一般函式呼叫 |
| | `statement:assignment` | 變數指派 |
| | `statement:other` | 其他語句，例如 echo、return |
| Schema facade | `schema-method:<方法>` | 不支援的 `Schema::<方法>`，例如 `schema-method:hasTable` |
| | `schema:closure-shape` | create／table 的第二個參數不是「一個參數的 closure」，例如 arrow function |
| Blueprint 語句 | `blueprint-method:<方法>` | 不支援的 Blueprint 方法，例如 `blueprint-method:morphs`、`blueprint-method:after` |
| | `modifier:<名稱>` | 不支援的欄位 modifier，例如 `modifier:after`、`modifier:charset` |
| | `foreign-modifier:<名稱>` | 外鍵定義後不支援的鏈式呼叫，例如 `constrained()` 之後的 `nullable()` |
| | `blueprint:control-flow` | closure 內的控制流程或非運算式語句 |
| | `blueprint:indirect-call` | 不是直接作用在 Blueprint 參數上的方法鏈 |
| | `blueprint:empty-statement` | 只有 `$table;` 而沒有方法呼叫 |
| 參數 | `argument:expression[:對象]` | 參數不是靜態 literal，例如變數、常數、函式呼叫、`DB::raw(...)` |
| | `argument:numeric-format[:對象]` | 非十進位數字，例如 PHP 八進位 `010`、`0x1F` |
| | `argument:array-shape[:對象]` | 陣列帶 key、展開或包含非字串 |
| | `argument:count[:對象]` | 參數個數不符 |
| | `argument:value[:對象]` | 參數型別或值無效，例如空字串、小數長度、重複欄位、不支援的參照動作 |
| 組合 | `combination:command-modifiers[:對象]` | 獨立指令後面接了 modifier，例如 `dropColumn(...)->nullable()` |
| | `combination:change-outside-table[:對象]` | 在 Schema::create 中使用 change() |
| | `combination:repeated-change[:對象]` | 同一語句多次 change() |
| | `combination:change-unsupported-definition[:對象]` | change() 用在 helper 或自增欄位 |
| | `combination:change-with-index[:對象]` | change() 與 index modifier 同鏈 |
| | `combination:multiple-fluent-indexes[:對象]` | 同一欄位多個 index modifier |
| | `combination:current-time-type[:對象]` | useCurrent／useCurrentOnUpdate 用在非時間型別 |
| | `combination:current-time-default[:對象]` | useCurrent 與 default 並用 |
| | `combination:auto-increment-primary[:對象]` | 自增欄位再加 primary() |
| | `combination:foreign-reference[:對象]` | foreign() 沒有恰好一個 references() 與 on() |
| | `combination:repeated-foreign-action[:對象]` | 同一外鍵重複設定 onDelete／onUpdate |
| | `combination:rename-index-context[:對象]` | renameIndex 不在 Schema::table 中或帶 modifier |
| 推論 | `inference:referenced-table[:對象]` | `constrained()` 無法依保守慣例推出參照表，須明確指定 |
| 備用 | `syntax:unexpected-shape` | AST 形狀超出預期；正常情況不應出現，出現時請回報 |

判定順序：PHP 參數會先化約成靜態值，再查方法。若方法本身不支援、參數也無效，`message` 照舊回報先失敗的參數檢查，但 `reason` 以不支援的方法或 modifier 為準，因為那才是真正的阻斷原因。每個語句只回報第一個拒絕原因，同一語句的其他問題可能被遮蔽。

## 不保證的事項

DB driver DDL、implicit indexes、connection prefix/defaultStringLength、runtime configuration、外部 JSON runtime validation，以及任意 PHP。整檔原子 replay 是可信分析規則，不代表資料庫 transaction 保證。Timeline/down/AI/SQL parser/runtime execution/semantic refactoring detection 不在第一版驗收範圍。

R2 nullableTimestamps：零參數或單一靜態非負整數；拒絕明確 null、動態、額外參數、修飾鏈及 change，不含 nullableTimestampsTz。來源／樣本界線見 milestone-37.zh-TW.md。
