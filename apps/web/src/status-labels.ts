import type { MigrationSnapshot } from '@lmv/migration-core';

// One vocabulary for migration status across the workspace. "failed" means this tool could not
// analyze or replay the file (unsupported syntax, missing context such as a schema dump, or a real
// error); it does not claim the migration fails in Laravel. The core status value stays 'failed'.
type Status = MigrationSnapshot['status'];

/** Short label for lists, badges and headers. */
export const statusLabel: Record<Status, string> = { applied: '已套用', failed: '無法分析', blocked: '已阻擋' };

/** Longer label where operations are shown, saying whether they took effect. */
export const statusDetail: Record<Status, string> = { applied: '靜態已套用', failed: '無法分析：未套用', blocked: '前序阻擋：未套用' };
