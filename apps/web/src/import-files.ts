import type { MigrationFile } from '@lmv/migration-core';
import { isSchemaDumpPath } from './schema-dump-input';

// Browser IO boundary. Filename validity and ordering still belong to core.
export interface ImportFile {
  name: string;
  webkitRelativePath?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export async function readMigrationFiles(files: readonly ImportFile[]): Promise<MigrationFile[]> {
  if (files.length === 0) throw new Error('請至少選擇一份 PHP migration。');
  const invalid = files.find(file => !file.name.endsWith('.php'));
  if (invalid) throw new Error(`只接受 .php 檔案：${invalid.name}`);
  const filename = (file: ImportFile) => file.webkitRelativePath || file.name;
  // Reject the whole batch if one file is unreadable; never silently import a subset.
  return Promise.all(files.map(async file => {
    try {
      const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      return { filename: filename(file), source };
    } catch {
      throw new Error(`無法讀取 ${filename(file)}，請確認檔案可讀取且使用 UTF-8 編碼。`);
    }
  }));
}

/** R12.5: read one schema dump as UTF-8 text. */
export async function readSchemaDump(file: ImportFile): Promise<MigrationFile> {
  const filename = file.webkitRelativePath || file.name;
  try { return { filename, source: new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) }; }
  catch { throw new Error(`無法讀取 ${filename}，請確認檔案可讀取且使用 UTF-8 編碼。`); }
}

export interface FolderImport { files: MigrationFile[]; ignoredFiles: string[]; schemaDump: MigrationFile | null }

export async function readMigrationFolder(entries: readonly ImportFile[]): Promise<FolderImport> {
  const php = entries.filter(file => file.name.endsWith('.php'));
  if (php.length === 0) throw new Error('選取的資料夾沒有 .php migration；目前清單保持不變。');
  // R12.5: database/schema/*-schema.sql is the schema dump; the first one in path order is used.
  const dumps = entries.filter(file => isSchemaDumpPath(file.webkitRelativePath || file.name))
    .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
  const ignoredFiles = entries.filter(file => !file.name.endsWith('.php') && file !== dumps[0]).map(file => file.webkitRelativePath || file.name);
  // The browser supplies descendants; core still decides ordering and duplicate basenames.
  return { files: await readMigrationFiles(php), ignoredFiles, schemaDump: dumps[0] ? await readSchemaDump(dumps[0]) : null };
}
