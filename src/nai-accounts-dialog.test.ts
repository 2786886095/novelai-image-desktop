import {describe,it,expect,vi} from 'vitest';
import {createElement,createRef} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {naiAccountTabKey,NAI_ACCOUNT_METHODS} from './nai-accounts';
vi.mock('./store',()=>({useAppStore:()=>undefined}));
import {NaiAccountDialogFrame,NaiAccountFeedback} from './components/NaiAccountManager';
import {naiAccountText} from './nai-accounts-locales';
describe('accessible account dialog',()=>{
 it('has no editable OTP and inherits theme surfaces instead of forcing dark colors',()=>{const source=readFileSync('src/components/NaiAccountManager.tsx','utf8');const css=readFileSync('src/components/NaiAccountManager.css','utf8');expect(source).not.toContain('value={otp}');expect(source).not.toContain('setOtp');expect(source).toContain("nt('loginSafety')");for(const name of ['text','muted','border','accent'])expect(css).toContain(`var(--${name})`);expect(css).toContain('var(--panel,var(--bg-dialog))');expect(css).toContain('var(--panel-2,var(--bg-input))');expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);});
 it('renders named modal dialog and explicit close button',()=>{const html=renderToStaticMarkup(createElement(NaiAccountDialogFrame,{title:'NovelAI accounts',closeLabel:'Close',titleId:'accounts-title',panelRef:createRef<HTMLDivElement>(),onClose:()=>{},children:'fixture'}));expect(html).toContain('role="dialog"');expect(html).toContain('aria-modal="true"');expect(html).toContain('aria-labelledby="accounts-title"');expect(html).toContain('aria-label="Close"');expect(html).toContain('id="accounts-title"');});
 it('renders official rejection red with actual HTTP detail, not a neutral hint',()=>{
  const html=renderToStaticMarkup(createElement(NaiAccountFeedback,{message:'authFailed',httpStatus:400,nt:key=>naiAccountText('zh-CN',key)}));
  expect(html).toContain('nai-account-feedback--error');expect(html).toContain('role="alert"');expect(html).toContain('HTTP 400');
  expect(html).toContain('<details');expect(html).not.toContain('nai-account-feedback--info');
  expect(readFileSync('src/components/NaiAccountManager.tsx','utf8')).toContain('setHttpStatus(result.status)');
 });
 it('implements three roving tabs and keyboard wrap/home/end',()=>{expect(NAI_ACCOUNT_METHODS).toHaveLength(3);expect(naiAccountTabKey('relay','ArrowRight')).toBe('token');expect(naiAccountTabKey('token','ArrowLeft')).toBe('relay');expect(naiAccountTabKey('official-login','Home')).toBe('token');expect(naiAccountTabKey('official-login','End')).toBe('relay');});
 it('keeps Escape, backdrop/close cleanup, focus trapping and confirmation guards in the live component',()=>{const source=readFileSync('src/components/NaiAccountManager.tsx','utf8');expect(source).toContain("event.key==='Escape'");expect(source).toContain("event.key!=='Tab'");expect(source).toContain("setToken('');setPassword('')");expect(source).toContain('clearSecrets();setClosing(true)');expect(source).toContain('setOpen(false);setClosing(false);trigger.current?.focus()');expect(source).toContain('motionReduced()?0:160');expect(source).toContain('window.clearTimeout(closeTimer.current)');expect(source).toContain('confirmAction(');expect(source).toContain('role="tablist"');expect(source).toContain('role="tab"');expect(source).toContain('role="tabpanel"');expect(source).toContain('createPortal');expect(source).not.toMatch(/console\.|localStorage|sessionStorage/);expect(source).toContain('autoComplete="off"');});
});

it('names the exact rejected relay route alongside HTTP status in feedback',()=>{
 const html=renderToStaticMarkup(createElement(NaiAccountFeedback,{message:'validationAuth',httpStatus:401,
  route:'/v1/models',nt:key=>naiAccountText('zh-CN',key)}));
 expect(html).toContain('GET /v1/models');expect(html).toContain('HTTP 401');
});

it('previews the effective native/models/envelope POST destination without sending requests',async()=>{
 const {relayGenerationPreview:route}=await import('./components/NaiAccountManager');
 const base='https://relay.example/team/v1';
 expect(route('native',base,'')).toBe(base+'/ai/generate-image');
 expect(route('models',base,'')).toBe('https://relay.example/team/ai/generate-image');
 expect(route('models',base,base)).toBe(base+'/ai/generate-image');
 expect(route('openai-images',base,'')).toBe(base+'/images/generations');
 expect(route('native','https://secret@relay.example','')).toBe('');
 expect(route('native',base+'?key=secret','')).toBe('');
});

it('flags incompatible copied operations but keeps valid explicit endpoints and custom prefixes',async()=>{
 const {relayOperationMismatch:bad}=await import('./nai-accounts');
 const root='https://relay.invalid/team';
 for(const op of ['/v1/models','/v1/images/generations','/ai/generate-image/request-price']){
   expect(bad('native',root+op)).toBe(true);expect(bad('native',root,root+op)).toBe(true);
 }
 expect(bad('models',root+'/v1/models',root+'/ai/generate-image')).toBe(false);
 expect(bad('openai-images',root+'/v1/images/generations')).toBe(false);expect(bad('native',root+'/v1')).toBe(false);
});
