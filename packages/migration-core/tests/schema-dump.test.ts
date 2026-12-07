import { describe, expect, it } from 'vitest';
import { analyzeProject, parseSchemaDump } from '../src/index.js';

// R12.5: a MySQL `schema:dump`. Expected columns follow Laravel's MySQL grammar in reverse:
// string → varchar(255), boolean → tinyint(1), increments → int unsigned AUTO_INCREMENT + PRIMARY KEY,
// timestamps → timestamp NULL DEFAULT NULL, foreignId → bigint unsigned.
const dump = `/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
DROP TABLE IF EXISTS \`migrations\`;
CREATE TABLE \`migrations\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`migration\` varchar(255) NOT NULL,
  \`batch\` int NOT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB;
CREATE TABLE \`users\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`name\` varchar(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'display; name',
  \`is_admin\` tinyint(1) NOT NULL DEFAULT '0',
  \`score\` decimal(8,2) DEFAULT '1.50',
  \`role\` enum('a','b''c') NOT NULL DEFAULT 'a',
  \`seen_at\` timestamp(3) NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  \`created_at\` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`users_name_unique\` (\`name\`),
  KEY \`users_role_score_index\` (\`role\`,\`score\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE \`posts\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`user_id\` int unsigned NOT NULL,
  \`body\` longtext NOT NULL,
  \`flags\` set('x','y') NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`posts_user_id_foreign\` (\`user_id\`),
  FULLTEXT KEY \`posts_body_fulltext\` (\`body\`),
  CONSTRAINT \`posts_user_id_foreign\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE ON UPDATE SET NULL
) ENGINE=InnoDB;
INSERT INTO \`migrations\` VALUES (1,'2014_10_12_000000_create_users_table',1),(2,'2015_01_01_000000_create_posts_table',1);
INSERT INTO \`migrations\` (\`id\`, \`migration\`, \`batch\`) VALUES (3,'2016_01_01_000000_it''s_quoted',2);
`;

describe('R12.5 MySQL schema dump', () => {
  const result = parseSchemaDump(dump, 'mysql-schema.sql');

  it('reads tables without Laravel\'s migrations table, mapped to Blueprint column types', () => {
    expect(Object.keys(result.schema.tables)).toEqual(['users', 'posts']);
    expect(result.schema.tables.users.columns).toEqual({
      id: { name: 'id', type: 'integer', nullable: false, unsigned: true, autoIncrement: true, primary: true },
      name: { name: 'name', type: 'string', nullable: false, length: 120, comment: 'display; name' },
      is_admin: { name: 'is_admin', type: 'boolean', nullable: false, default: false },
      score: { name: 'score', type: 'decimal', nullable: true, precision: 8, scale: 2, default: 1.5 },
      role: { name: 'role', type: 'enum', nullable: false, allowedValues: ['a', "b'c"], default: 'a' },
      seen_at: { name: 'seen_at', type: 'timestamp', nullable: true, precision: 3, useCurrent: true, useCurrentOnUpdate: true },
      created_at: { name: 'created_at', type: 'timestamp', nullable: true, precision: 0 },
    });
  });

  it('reads keys and foreign keys, dropping the KEY MySQL adds for each foreign key', () => {
    expect(result.schema.tables.users.indexes).toEqual({
      users_id_primary: { name: 'users_id_primary', type: 'primary', columns: ['id'] },
      users_name_unique: { name: 'users_name_unique', type: 'unique', columns: ['name'] },
      users_role_score_index: { name: 'users_role_score_index', type: 'index', columns: ['role', 'score'] },
    });
    expect(result.schema.tables.posts.indexes).toEqual({ posts_id_primary: { name: 'posts_id_primary', type: 'primary', columns: ['id'] } });
    expect(result.schema.tables.posts.foreignKeys).toEqual({
      posts_user_id_foreign: { name: 'posts_user_id_foreign', columns: ['user_id'], referencedTable: 'users', referencedColumns: ['id'], onDelete: 'cascade', onUpdate: 'set null' },
    });
  });

  it('lists recorded migrations from single and extended inserts', () => {
    expect(result.migrations).toEqual(['2014_10_12_000000_create_users_table', '2015_01_01_000000_create_posts_table', "2016_01_01_000000_it's_quoted"]);
  });

  it('reports what it does not model and marks those tables uncertain', () => {
    const postsLine = dump.slice(0, dump.indexOf('CREATE TABLE `posts`')).split('\n').length;
    expect(result.diagnostics.map(d => [d.code, d.table, d.source.line, d.message])).toEqual([
      ['SCHEMA_DUMP_UNSUPPORTED', 'posts', postsLine, "Unsupported column definition in posts: `flags` set('x','y') NOT NULL"],
      ['SCHEMA_DUMP_UNSUPPORTED', 'posts', postsLine, 'FULLTEXT index in posts is not modeled.'],
    ]);
    expect(result.uncertainTables).toEqual(['posts']);
    expect(Object.keys(result.schema.tables.posts.columns)).toEqual(['id', 'user_id', 'body']);
  });

  it('is a valid initial schema: later migrations replay on top of it', () => {
    const later = { filename: '2017_01_01_000000_add_bio.php', source: "<?php return new class extends Migration { function up() { Schema::table('users', function ($t) { $t->text('bio')->nullable(); $t->dropUnique('users_name_unique'); }); } };" };
    const project = analyzeProject([later], { initialSchema: result.schema });
    expect(project.migrations.map(m => m.status)).toEqual(['applied']);
    expect(Object.keys(project.finalSchema!.tables.users.columns)).toContain('bio');
    expect(project.finalSchema!.tables.users.indexes.users_name_unique).toBeUndefined();
  });

  it('refuses other dialects once, without using any table', () => {
    const sqlite = parseSchemaDump('-- SQLite\nCREATE TABLE IF NOT EXISTS "users" ("id" integer primary key autoincrement not null);\nCREATE TABLE "posts" ("id" integer);\n');
    expect(sqlite.schema.tables).toEqual({});
    expect(sqlite.diagnostics.map(d => [d.code, d.source.line])).toEqual([['SCHEMA_DUMP_DIALECT', 2]]);
    expect(parseSchemaDump('').diagnostics.map(d => d.code)).toEqual(['SCHEMA_DUMP_EMPTY']);
  });
});

describe('R12.5 dump uncertainty seeds the project', () => {
  it('carries uncertain dump tables into the replay', () => {
    const dumped = parseSchemaDump("CREATE TABLE `a` (\n `id` int NOT NULL,\n `x` set('p') NOT NULL\n);\nCREATE TABLE `b` (\n `id` int NOT NULL\n);");
    expect(dumped.uncertainTables).toEqual(['a']);
    const project = analyzeProject([], { initialSchema: dumped.schema, uncertainTables: [...dumped.uncertainTables, 'missing'] });
    expect(project.uncertainTables).toEqual(['a']);
  });
});
