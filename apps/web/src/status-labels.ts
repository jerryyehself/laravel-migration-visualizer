import type { MigrationSnapshot } from '@lmv/migration-core';

// One vocabulary for migration status across the workspace (R12). "inferred" (推定) means the
// identifiable Schema syntax was applied and something was ignored or skipped: a person judges it.
// "failed" (無法分析) means this tool could not read the file at all; it does not claim the
// migration fails in Laravel, and replay continues with the structure unchanged.
type Status = MigrationSnapshot['status'];

/** Short label for lists, badges and headers. */
export const statusLabel: Record<Status, string> = { applied: '已套用', inferred: '推定', failed: '無法分析', blocked: '已阻擋' };

/** Longer label where operations are shown, saying whether they took effect. */
export const statusDetail: Record<Status, string> = {
  applied: '已套用', inferred: '推定：已套用可識別的部分', failed: '無法分析：結構沿用前一份', blocked: '檔名無法排序：未套用',
};
