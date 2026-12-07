import type { ProjectAnalysis, SchemaState, MigrationSnapshot } from '@lmv/migration-core';
export interface SchemaSnapshotChoice {
  id: string;
  label: string;
  schema: SchemaState | null;
  unavailable: string;
  comparison?: MigrationSnapshot;
  /** Tables whose shape is an inference at this point (R12); drawn with a dashed outline. */
  uncertain: readonly string[];
}

/** Tables that are an inference before migration `index` runs. Older exported JSON has none. */
export function uncertainBefore(result: ProjectAnalysis, index: number): readonly string[] {
  return index > 0 ? result.migrations[index - 1].uncertainTables ?? [] : [];
}

// Select existing snapshots from core; never replay or substitute anything here.
export function schemaSnapshotChoices(result: ProjectAnalysis): SchemaSnapshotChoice[] {
  return [
    { id: 'final', label: '專案最終 Schema', schema: result.finalSchema,
      unavailable: '檔名無法排序，沒有最終 schema。', uncertain: result.uncertainTables ?? [] },
    { id: 'initial', label: '專案初始 Schema', schema: result.initialSchema, unavailable: '', uncertain: [] },
    ...result.migrations.flatMap((step, index) => [
      { id: `before-${index}`, label: `${index + 1}. ${step.filename} · 套用前`, schema: step.schemaBefore,
        unavailable: '檔名無法排序，沒有套用前快照。', uncertain: uncertainBefore(result, index) },
      { id: `after-${index}`, label: `${index + 1}. ${step.filename} · 套用後`, schema: step.schemaAfter,
        unavailable: '此檔無法分析，結構沿用套用前。', uncertain: step.uncertainTables ?? [] },
      { id: `diff-${index}`, label: `${index + 1}. ${step.filename} · 結構比較`,
        schema: step.schemaBefore !== null && step.schemaAfter !== null && step.diff !== null ? step.schemaAfter : null,
        unavailable: '此檔沒有可比較的前後快照。', comparison: step, uncertain: step.uncertainTables ?? [] },
    ]),
  ];
}
