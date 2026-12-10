import type { ProjectDiagnostic } from '@lmv/migration-core';

// R14.4: plain-language explanation of a diagnostic, built only from the stable `code` and
// `reason` contracts (docs/compatibility.zh-TW.md). `message` may change between versions, so it
// is shown as the original text in small print and never parsed here.

/** Explanations keyed by `reason` category (the part before the first colon). */
export const reasonCategoryText: Record<string, (detail: string, target: string) => string> = {
  parse: () => 'PHP 語法無法解析，這份沒有套用，結構沿用前一份',
  migration: () => '找不到唯一一個含 up() 的 migration 類別，這份沒有套用',
  statement: detail => `${statementText[detail] ?? '這一行不是能辨識的 Schema 語法'}，已略過；其他部分照常套用`,
  'schema-method': detail => `Schema::${detail}() 目前無法分析，已略過；其他部分照常套用`,
  schema: () => 'Schema::create／table 的第二個參數不是一般的 function($table) 寫法，已略過',
  'blueprint-method': detail => `->${detail}() 目前無法分析，已略過；同一份的其他部分照常套用`,
  modifier: detail => `欄位後面接的 ->${detail}() 無法分析，整行已略過；其他部分照常套用`,
  'foreign-modifier': detail => `外鍵定義後面接的 ->${detail}() 無法分析，整行已略過`,
  blueprint: detail => `${blueprintText[detail] ?? '這一行的寫法無法分析'}，已略過`,
  argument: (detail, target) => `${argumentText[detail] ?? '參數無法讀成固定值'}${target ? `（${target}）` : ''}，這一行已略過`,
  combination: (detail, target) => `${combinationText[detail] ?? '這幾個方法不能這樣組合'}${target ? `（${target}）` : ''}，這一行已略過`,
  inference: (_detail, target) => `無法從名稱推出外鍵參照的表${target ? `（${target}）` : ''}，請在 constrained() 中指定表名`,
  syntax: () => '程式碼的結構超出預期，已略過；請回報這個檔案',
};

const statementText: Record<string, string> = {
  db: '這一行是 DB:: 呼叫（資料操作或手寫 SQL），無法知道對結構的影響',
  'control-flow': '這一段包在 if／for／foreach／try 等條件或迴圈中',
  'schema-chain': '這一行用了 Schema::connection(...) 之類的鏈式呼叫',
  'static-call': '這一行呼叫了其他類別的靜態方法',
  'method-call': '這一行呼叫了 $this 或變數上的方法',
  'function-call': '這一行呼叫了一般函式',
  assignment: '這一行是變數指派',
  other: '這一行不是 Schema 語法',
};
const blueprintText: Record<string, string> = {
  'control-flow': 'function($table) 裡有條件、迴圈或其他非方法呼叫的語句',
  'indirect-call': '這個方法不是直接呼叫在 $table 上',
  'empty-statement': '這一行只有 $table; 沒有呼叫方法',
};
const argumentText: Record<string, string> = {
  expression: '參數用了變數、常數、函式或 DB::raw()，無法讀成固定值',
  'numeric-format': '數字不是十進位寫法',
  'array-shape': '陣列參數帶了 key、展開或非字串',
  count: '參數個數不符',
  value: '參數的值無效',
};
const combinationText: Record<string, string> = {
  'command-modifiers': '獨立指令後面不能接欄位 modifier',
  'change-outside-table': 'change() 只能用在 Schema::table',
  'repeated-change': '同一行呼叫了多次 change()',
  'change-unsupported-definition': 'change() 不能用在 helper 或自增欄位',
  'change-with-index': 'change() 不能和索引 modifier 寫在同一行',
  'multiple-fluent-indexes': '同一個欄位接了多個索引 modifier',
  'current-time-type': 'useCurrent() 只能用在時間欄位',
  'current-time-default': 'useCurrent() 不能和 default() 一起用',
  'auto-increment-primary': '自增欄位已經是主鍵，不能再接 primary()',
  'foreign-reference': 'foreign() 需要剛好一個 references() 與 on()',
  'repeated-foreign-action': '同一個外鍵重複設定 onDelete／onUpdate',
  'rename-index-context': 'renameIndex 只能用在 Schema::table 且不能接 modifier',
};

/** Explanations for codes that carry no `reason` (ordering, replay, dependency, schema dump). */
export const codeText: Record<string, string> = {
  PARSE_ERROR: 'PHP 語法無法解析，這份沒有套用，結構沿用前一份',
  MIGRATION_COUNT: '找不到唯一一個含 up() 的 migration 類別，這份沒有套用',
  UNSUPPORTED_STATEMENT: '這一行無法分析，已略過；其他部分照常套用',
  UNSUPPORTED_SCHEMA: '這個 Schema 呼叫無法分析，已略過；其他部分照常套用',
  UNSUPPORTED_BLUEPRINT: '這一行的欄位定義無法分析，已略過；其他部分照常套用',
  INFERRED_CONVENTION: '依 Laravel 的預設或命名慣例推出，實際結果取決於專案設定',
  INVALID_MIGRATION_FILENAME: '檔名不符合 Laravel 的 migration 命名規則，無法排序，整個專案沒有套用',
  DUPLICATE_MIGRATION_NAME: '有兩份 migration 名稱相同，無法排序，整個專案沒有套用',
  SCHEMA_BLOCKED: '因為檔名無法排序，這份沒有套用',
  SCHEMA_REPLAY_SKIPPED: '這個操作和當時的結構衝突（例如表或欄位不存在），已略過',
  SCHEMA_GUARD_UNDECIDED: '條件判斷用到結構不確定的表，無法決定走哪個分支，兩邊都已套用',
  SCHEMA_DUMP_UNSUPPORTED: 'schema dump 中有一段定義無法解析，相關的表標為推定',
  SCHEMA_DUMP_IGNORED: 'schema dump 中的函式、觸發器或檢視表不屬於表結構，已略過',
  SCHEMA_DUMP_DIALECT: '目前只支援 MySQL／MariaDB 與 PostgreSQL 的 schema dump',
  SCHEMA_DUMP_EMPTY: 'schema dump 中沒有資料表',
};

/** A short sentence for people; unknown codes fall back to a neutral sentence plus the raw code. */
export function explainDiagnostic(item: Pick<ProjectDiagnostic, 'code' | 'reason'>): string {
  if (item.reason) {
    const [category, detail = '', ...rest] = item.reason.split(':');
    const explain = reasonCategoryText[category];
    if (explain) return explain(detail, rest.join(':'));
  }
  return codeText[item.code] ?? '這個位置有無法確認的部分，請對照原始碼判斷';
}
