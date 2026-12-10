import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe,it,expect } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { RelatedChanges } from '../src/components/RelatedChanges';
const f=(n:number,body:string)=>({filename:`2026_10_11_00000${n}_case.php`,source:`<?php return new class extends Migration {function up(){${body}}};`});
const render=(r:ReturnType<typeof analyzeProject>,table:string,column?:string)=>renderToStaticMarkup(createElement(RelatedChanges,{result:r,query:{table,...(column===undefined?{}:{column})},onQuery:()=>{},onStep:()=>{},onSource:()=>{}}));
describe('related steps presentation',()=>{
 it('labels inferred steps and warns that evidence may be incomplete (R12)',()=>{const r=analyzeProject([f(1,"Schema::drop('users');"),f(2,"Schema::drop('users');")]);const html=render(r,'users');expect(html).toContain('<span class="badge inferred">推定</span>');expect(html).toContain('這份歷史可能不完整');});
 it('shows deleted-name query and escapes names',()=>{const r=analyzeProject([f(1,"Schema::create('<t>',function($t){$t->string('<c>');});"),f(2,"Schema::drop('<t>');")]);const html=render(r,'<t>','<c>');expect(html).toContain('最終結構中已不存在');expect(html).toContain('移除表 &lt;t&gt;');expect(html).toContain('&lt;c&gt;');expect(html).not.toContain('<c>');});
 it('provides separate zero-file, ordering and no-evidence messages',()=>{expect(render(analyzeProject([]),'t')).toContain('專案沒有 migration');expect(render(analyzeProject([{filename:'invalid.php',source:'<?php'}]),'t')).toContain('檔名無法排序');expect(render(analyzeProject([f(1,"Schema::dropIfExists('other');")]),'t')).toContain('沒有 migration 提到這個名稱');});
 it('states renames in words and offers only the other name (R14)',()=>{const r=analyzeProject([f(1,"Schema::create('users',function($t){$t->string('name');});"),f(2,"Schema::table('users',function($t){$t->renameColumn('name','display_name');});"),f(3,"Schema::rename('users','members');")]);
  const now=render(r,'users','display_name');expect(now).toContain('欄位改名：users.name → display_name');expect(now).toContain('改看舊名稱 name');expect(now).not.toContain('改看新名稱 display_name');
  const old=render(r,'users','name');expect(old).toContain('改看新名稱 display_name');
  const table=render(r,'members');expect(table).toContain('表改名：users → members');expect(table).toContain('改看舊表名 users');});
 it('does not claim no history when parts of the project were skipped (R14)',()=>{const html=render(analyzeProject([f(1,"Schema::drop('users');")]),'other');expect(html).toContain('這份歷史可能不完整');expect(html).not.toContain('沒有 migration 提到這個名稱');});
});
