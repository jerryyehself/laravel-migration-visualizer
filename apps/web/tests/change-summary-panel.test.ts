import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { ChangeSummary } from '../src/components/ChangeSummary';
const file=(n:number,body:string)=>({filename:`2026_10_11_00000${n}_case.php`,source:`<?php return new class extends Migration {function up(){${body}}};`});
const render=(r:ReturnType<typeof analyzeProject>,i:number)=>renderToStaticMarkup(createElement(ChangeSummary,{step:r.migrations[i],analysis:r,onSource:()=>{},onObject:()=>{}}));
describe('change summary side and source contracts',()=>{
 it('uses real column definitions without requiring JSON',()=>{
  const r=analyzeProject([file(1,"Schema::create('products',function($t){$t->decimal('price',8,2);});"),file(2,"Schema::table('products',function($t){$t->decimal('price',10,2)->nullable()->default(0)->change();});")]);
  const html=render(r,1);expect(html).toContain('decimal(8,2)');expect(html).toContain('decimal(10,2)');expect(html).toContain('變更欄位 price');expect(html).toContain('<span class="before-value">未指定</span> → <span class="after-value">0</span>');expect(html).toContain('<span class="before-value">否</span> → <span class="after-value">是</span>');expect(html).not.toContain('JSON');
 });
 it('keeps rename removed/added distinct from same-name drop/add net change',()=>{
  const r=analyzeProject([file(1,"Schema::create('t',function($t){$t->string('a');});"),file(2,"Schema::table('t',function($t){$t->renameColumn('a','b');});"),file(3,"Schema::table('t',function($t){$t->dropColumn('b');$t->string('b',200);});")]);
  const rename=render(r,1);expect(rename).toContain('移除欄位 a · string(255)');expect(rename).toContain('新增欄位 b · string(255)');expect(rename).not.toContain('變更欄位');expect(render(r,2)).toContain('變更欄位 b');
  expect(rename).not.toContain('disabled');
 });
 it('shows owning-table foreign-key context and each real side',()=>{
  const r=analyzeProject([file(1,"Schema::create('users',function($t){$t->unsignedBigInteger('id');});Schema::create('posts',function($t){$t->unsignedBigInteger('user_id');$t->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();});"),file(2,"Schema::table('posts',function($t){$t->dropForeign('posts_user_id_foreign');});")]);
  const html=render(r,1);expect(html).toContain('aria-label="資料表 posts"');expect(html).not.toContain('資料表 users');expect(html).toContain('移除外鍵 user_id → users.id（刪除時 cascade）');
 });
 it('retains whole-table known contents and escapes names',()=>{
  const r=analyzeProject([file(1,"Schema::create('<t>',function($t){$t->string('<a>');$t->index('<a>');});")]);
  const html=render(r,0);expect(html).toContain('新增表 &lt;t&gt;（1 欄）');expect(html).toContain('table-contents');expect(html).toContain('&lt;a&gt;');expect(html).not.toContain('<a>');
 });
});
