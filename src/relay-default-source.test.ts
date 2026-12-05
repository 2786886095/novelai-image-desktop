import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.env.STYLE_PICKER_SOURCE_ROOT||process.cwd();
it('keeps the independent custom endpoint grant without an official retry setting',()=>{
 const source=readFileSync(resolve(root,'electron/ipc/store.ts'),'utf8');
 expect(source).toContain('allowCustomEndpoint: true,');
 expect(source).not.toContain('allowCustomEndpointFallback: false,');
 expect(source).toContain('{ ...defaults, ...rawSettings }');
});
it('documents the independent grant in five locales without offering an official retry',()=>{
 const source=readFileSync(resolve(root,'src/i18n.ts'),'utf8');
 const labels=[...source.matchAll(/"settings.allowCustomEndpoint":\s*"([^"\n]+)"/g)].map(m=>m[1]);
 expect(labels).toHaveLength(5);
 expect(source).not.toContain("settings.allowCustomEndpointFallback");
 expect(labels.join(' ')).not.toMatch(/默认关闭|預設關閉|off by default|既定はオフ|기본 꺼짐/);
});
