# migration-core 1.x 對外契約

core 1.0.0（R13.2，2026-12-07）起凍結以下對外介面。1.x 期間只新增、不改名、不移除；要改名或移除就升 2.0。`packages/migration-core/tests/public-api.test.ts` 逐項檢查本頁列出的匯出、欄位與診斷代碼，契約一變動測試就會失敗。

## 版本規則

| 變更 | 版本 |
|---|---|
| 修正錯誤、支援更多 Laravel 官方語法、原本推定的寫法改為能判定 | 1.x.y（patch） |
| 新增匯出、選填欄位、診斷代碼或 `reason` 代碼 | 1.x（minor），同步更新本頁與測試 |
| 改名或移除匯出／欄位、改變既有欄位意義、必填欄位改型別 | 2.0 |

同一份輸入在新版本可能從「推定」變成「已套用」，或從不支援變成支援；這是支援範圍擴大，不算契約變動。讀取端應容忍未知的診斷代碼與 `reason`。

## 匯出的函式

| 名稱 | 用途 |
|---|---|
| `analyzeMigration(source, filename)` | 分析單份 migration 的 `up()`，回傳 `AnalysisResult` |
| `analyzeProject(files, options?)` | 排序並依序重播整個專案，回傳 `ProjectAnalysis`；`options` 為 `AnalyzeProjectOptions`（`initialSchema`、`uncertainTables`） |
| `parseSchemaDump(sql, file?)` | 解析 MySQL／MariaDB 或 PostgreSQL 的 `schema:dump`，回傳 `SchemaDump` |
| `applyOperations(schema, operations, options?)` | 把操作套用到結構上；`options` 為 `ReplayOptions` |
| `diffSchemas(before, after)` | 結構比較，回傳 `SchemaDiff`；不推測 rename |
| `orderMigrations(files)`、`migrationName(filename)` | Laravel 的檔名排序與 migration 名稱 |
| `emptySchema()` | 空結構 |
| `SchemaReplayError` | 重播衝突的錯誤類別 |

## 型別與欄位

| 型別 | 欄位 |
|---|---|
| `SourceLocation` | `file`、`line`、`column` |
| `Column` | `name`、`type`、`nullable`、選填 `unsigned`、`autoIncrement`、`primary`、`length`、`precision`、`scale`、`allowedValues`、`default`、`useCurrent`、`useCurrentOnUpdate`、`comment` |
| `SchemaIndex` | `name`、`type`（`index`／`unique`／`primary`）、`columns` |
| `ForeignKey` | `name`、`columns`、`referencedTable`、`referencedColumns`、選填 `onDelete`、`onUpdate` |
| `SchemaState`／`TableState` | `tables[名稱]` = `name`、`columns`、`indexes`、`foreignKeys`（四者必填） |
| `AtomicOperation` | 以 `kind` 區分；選填 `inferred`、`guards`（`SchemaGuard`：`id`、`checks`、`holds`、`source`） |
| `Diagnostic` | `code`、`message`、`source`、選填 `reason`、`level`（`fatal`／`inferred`）、`table` |
| `AnalysisResult` | `operations`、`diagnostics`、`complete`、選填 `status`（`complete`／`inferred`／`failed`）、`ignored`（`IgnoredStatement`：`reason`、`source`） |
| `MigrationFile` | `filename`、`source` |
| `ProjectDiagnostic` | `phase`、`severity`、`code`、`message`、`source`、選填 `level`、`table`、`reason`、`operationIndex` |
| `MigrationSnapshot` | `filename`、`migrationName`、`status`（`applied`／`inferred`／`failed`／`blocked`）、`analysis`、`schemaBefore`、`schemaAfter`、`diff`、`diagnostics`、選填 `uncertainTables`、`guardedOut` |
| `ProjectAnalysis` | `complete`、`migrations`、`diagnostics`、`initialSchema`、`finalSchema`、`lastValidSchema`、`appliedCount`、選填 `inferredCount`、`failedCount`、`uncertainTables` |
| `SchemaDiff` | `changes`：`SchemaChange`，以 `kind` 區分表／欄位／索引／外鍵的新增、移除、變更 |
| `SchemaDump` | `schema`、`migrations`、`uncertainTables`、`diagnostics`（`SchemaDumpDiagnostic`：`code`、`message`、`source`、選填 `table`） |
| `ReplayOptions` | 選填 `onSkip`、`uncertain`、`onUndecidedGuard`、`onGuardedOut` |

標為「選填」的欄位，部分是為了能讀取舊版匯出的 JSON；core 1.0.0 產生的結果一律會填入 `status`、`level`、`reason`（分析診斷）、`inferredCount`、`failedCount`、`uncertainTables`。

## 診斷代碼

| 代碼 | 來源 | 意義 |
|---|---|---|
| `PARSE_ERROR` | 分析 | PHP 無法解析（failed） |
| `MIGRATION_COUNT` | 分析 | 找不到唯一的 migration 類別（failed） |
| `UNSUPPORTED_STATEMENT`、`UNSUPPORTED_SCHEMA`、`UNSUPPORTED_BLUEPRINT` | 分析 | 忽略的寫法，`reason` 說明類別（推定） |
| `INFERRED_CONVENTION` | 分析 | 依 Laravel 預設或命名慣例推出（推定） |
| `INVALID_MIGRATION_FILENAME`、`DUPLICATE_MIGRATION_NAME` | 排序 | 檔名無法排序（blocked） |
| `SCHEMA_BLOCKED` | 排序 | 因排序問題未重播 |
| `SCHEMA_REPLAY_SKIPPED` | 重播 | 與當時結構衝突，略過該操作 |
| `SCHEMA_GUARD_UNDECIDED` | 重播 | 防護條件讀到不確定的表，全部分支都套用 |
| `SCHEMA_DUMP_UNSUPPORTED`、`SCHEMA_DUMP_IGNORED`、`SCHEMA_DUMP_DIALECT`、`SCHEMA_DUMP_EMPTY` | schema dump | 見[相容性矩陣](compatibility.zh-TW.md) |

`reason` 代碼表見[相容性矩陣](compatibility.zh-TW.md)。
