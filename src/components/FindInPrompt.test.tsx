import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {FindInPrompt,promptMatches} from './FindInPrompt';

it('finds literal, case-insensitive matches at original UTF-16 offsets',()=>{
 const s='🟦蓝发, [Blue.*], İ, [BLUE.*]';
 const hits=promptMatches(s,'[blue.*]');
 expect(hits.map(([a,b])=>s.slice(a,b))).toEqual(['[Blue.*]','[BLUE.*]']);
 expect(promptMatches(s,'蓝发')).toEqual([[2,4]]);
 expect(promptMatches(s,'')).toEqual([]);
 expect(promptMatches(s,'absent')).toEqual([]);
});
it('renders the selected hit as text, never as markup, and reports the count',()=>{
 const html=renderToStaticMarkup(<FindInPrompt editor={{current:null}} value={'<tag> <TAG>'} seed="<tag>" language="zh-CN" onClose={()=>{}}/>);
 expect(html).toContain('<mark>&lt;tag&gt;</mark>');expect(html).toContain('1/2');
 expect(renderToStaticMarkup(<FindInPrompt editor={{current:null}} value="abc" seed="z" language="zh-CN" onClose={()=>{}}/>)).toContain('没有匹配项');
});
