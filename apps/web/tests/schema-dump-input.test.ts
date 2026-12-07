import { describe, expect, it } from 'vitest';
import { analyzeProject, parseSchemaDump } from '../../../packages/migration-core/src/index.js';
import { readMigrationFolder, type ImportFile } from '../src/import-files';
import { isSchemaDumpPath, prepareAnalysis } from '../src/schema-dump-input';
// R12.5: Laravel loads the dump, then runs only migrations its `migrations` rows do not list.
const input=(path: string,source='<?php'): ImportFile=>({name:path.split('/').at(-1)!,webkitRelativePath:path,arrayBuffer:async()=>new TextEncoder().encode(source).buffer as ArrayBuffer});
const wrap=(body: string)=>`<?php return new class extends Migration { function up() { ${body} } };`;
const dump="CREATE TABLE `users` (\n `id` bigint unsigned NOT NULL AUTO_INCREMENT,\n PRIMARY KEY (`id`)\n);\nINSERT INTO `migrations` VALUES (1,'2014_01_01_000000_create_users',1);";
const files=[
  {filename:'database/migrations/2014_01_01_000000_create_users.php',source:wrap("Schema::create('users', function ($t) { $t->id(); });")},
  {filename:'database/migrations/2020_01_01_000000_add_name.php',source:wrap("Schema::table('users', function ($t) { $t->string('name'); });")},
];
describe('R12.5 schema dump input',()=>{
  it('recognizes database/schema/*.sql and *-schema.sql only',()=>{
    expect(['database/schema/mysql-schema.sql','app/database/schema/pgsql_test-schema.sql','mysql-schema.sql','schema/x.sql','database/seeders/data.sql','database/schema/notes.txt'].map(isSchemaDumpPath))
      .toEqual([true,true,true,true,false,false]);
  });
  it('picks the dump out of a folder and keeps other non-PHP files ignored',async()=>{
    const imported=await readMigrationFolder([input('app/database/migrations/2020_01_01_000000_a.php'),input('app/database/schema/mysql-schema.sql',dump),input('app/README.md')]);
    expect(imported.schemaDump).toEqual({filename:'app/database/schema/mysql-schema.sql',source:dump});
    expect(imported.ignoredFiles).toEqual(['app/README.md']);
  });
  it('skips migrations contained in the dump and replays the rest on top of it',()=>{
    const prepared=prepareAnalysis(files,{filename:'database/schema/mysql-schema.sql',source:dump},true,parseSchemaDump);
    expect(prepared.files.map(f=>f.filename)).toEqual(['database/migrations/2020_01_01_000000_add_name.php']);
    expect(prepared.dump).toEqual({filename:'database/schema/mysql-schema.sql',used:true,tables:1,skippedFiles:['database/migrations/2014_01_01_000000_create_users.php'],uncertainTables:[],diagnostics:[]});
    const result=analyzeProject(prepared.files,prepared.options);
    expect(result.migrations.map(m=>m.status)).toEqual(['applied']);
    expect(Object.keys(result.finalSchema!.tables.users.columns)).toEqual(['id','name']);
  });
  it('leaves the input untouched when the dump is off or unusable',()=>{
    expect(prepareAnalysis(files,{filename:'d.sql',source:dump},false,parseSchemaDump)).toEqual({files,options:{},dump:null});
    const sqlite=prepareAnalysis(files,{filename:'sqlite-schema.sql',source:'CREATE TABLE IF NOT EXISTS "users" ("id" integer primary key autoincrement not null);'},true,parseSchemaDump);
    expect(sqlite.files).toEqual(files);
    expect(sqlite.options).toEqual({});
    expect(sqlite.dump).toMatchObject({used:false,tables:0,skippedFiles:[],diagnostics:[{code:'SCHEMA_DUMP_DIALECT'}]});
  });
  it('uses a PostgreSQL dump the same way (R13.1)',()=>{
    const pg='-- PostgreSQL database dump\nCREATE TABLE public.users (\n    id bigint NOT NULL\n);\nALTER TABLE ONLY public.users\n    ADD CONSTRAINT users_pkey PRIMARY KEY (id);\nCOPY public.migrations (id, migration, batch) FROM stdin;\n1\t2014_01_01_000000_create_users\t1\n\\.\n';
    const prepared=prepareAnalysis(files,{filename:'database/schema/pgsql-schema.sql',source:pg},true,parseSchemaDump);
    expect(prepared.dump).toMatchObject({used:true,tables:1,skippedFiles:['database/migrations/2014_01_01_000000_create_users.php'],uncertainTables:[]});
    expect(prepared.files.map(f=>f.filename)).toEqual(['database/migrations/2020_01_01_000000_add_name.php']);
  });
});
