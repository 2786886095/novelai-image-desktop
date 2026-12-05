import { describe, expect, it, vi } from 'vitest';
import { validateAccountProfile, relayDashboardOrigin } from '../../src/nai-accounts';
import { NaiAccountsVault, accountCipherAvailable, type AccountVaultDocument } from './nai-accounts-vault';
const input = { label:'fixture', method:'token' as const, token:'synthetic-fixture-only', apiBaseUrl:'https://api.novelai.net', imageBaseUrl:'https://image.novelai.net' };
function setup(available=true) {
 let disk:AccountVaultDocument={version:1,accounts:[]};
 const cipher={isEncryptionAvailable:()=>available,encryptString:(s:string)=>Buffer.from(s.split('').reverse().join('')),decryptString:(b:Buffer)=>b.toString().split('').reverse().join('')};
 return {vault:new NaiAccountsVault(disk,cipher,d=>{disk=d;}),disk:()=>disk};
}
// Fake cipher tests policy only, not OS DPAPI availability.
describe('account vault policy',()=>{
 it('refuses Linux basic_text before encrypt/decrypt and preserves existing ciphertext',()=>{const cipher={isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'basic_text',encryptString:vi.fn(()=>Buffer.from('weak')),decryptString:vi.fn(()=>input.token)};const document:AccountVaultDocument={version:1,accounts:[{id:'old',label:input.label,method:input.method,apiBaseUrl:input.apiBaseUrl,imageBaseUrl:input.imageBaseUrl,encryptedToken:'preserve-existing-ciphertext'}]};const original=JSON.stringify(document),persist=vi.fn();const vault=new NaiAccountsVault(document,cipher,persist);expect(accountCipherAvailable(cipher)).toBe(false);expect(()=>vault.add('new',input)).toThrow('OS credential encryption unavailable');expect(()=>vault.bind('old')).toThrow('OS credential encryption unavailable');expect(cipher.encryptString).not.toHaveBeenCalled();expect(cipher.decryptString).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();expect(JSON.stringify(document)).toBe(original);});
 it('persists blank/omitted relay image base as the explicit API base',()=>{const s=setup();const relay={...input,method:'relay' as const,apiBaseUrl:'https://relay.invalid/raw',imageBaseUrl:'   '};const account=s.vault.add('relay',relay);expect(account.imageBaseUrl).toBe(relay.apiBaseUrl);const lease=s.vault.bind('relay');expect(lease.snapshot.imageBaseUrl).toBe(relay.apiBaseUrl);lease.release();const second=s.vault.add('relay-2',{...relay,token:'synthetic-distinct-key',imageBaseUrl:undefined});expect(second.imageBaseUrl).toBe(relay.apiBaseUrl);});
 it('keeps secrets out of metadata and persists only ciphertext',()=>{const s=setup();s.vault.add('a',input);expect(JSON.stringify(s.vault.list())).not.toContain(input.token);expect(JSON.stringify(s.disk())).not.toContain(input.token);expect(s.vault.bind('a').snapshot.token).toBe(input.token);});
 it('fails closed when encryption unavailable',()=>{const s=setup(false);expect(()=>s.vault.add('a',input)).toThrow();expect(s.disk().accounts).toHaveLength(0);});
 it('binds frozen endpoints and locks deletion until idempotent release',()=>{const s=setup();s.vault.add('a',input);const lease=s.vault.bind('a');expect(Object.isFrozen(lease.snapshot)).toBe(true);expect(()=>s.vault.remove('a')).toThrow();lease.release();lease.release();s.vault.remove('a');expect(s.vault.list()).toHaveLength(0);});
 it('rejects official tokens on other hosts and relay tokens on official hosts',()=>{expect(()=>validateAccountProfile({...input,apiBaseUrl:'https://example.org'})).toThrow();expect(()=>validateAccountProfile({...input,method:'relay'})).toThrow();});
 it('rejects dashboard URLs and credential-bearing URLs',()=>{expect(()=>validateAccountProfile({...input,method:'relay',apiBaseUrl:'https://relay.example/dashboard/overview',imageBaseUrl:'https://relay.example'})).toThrow();expect(()=>validateAccountProfile({...input,method:'relay',apiBaseUrl:'https://u:p@relay.example',imageBaseUrl:'https://relay.example'})).toThrow();});
 it('normalizes dashboard only by explicit relay helper',()=>{expect(relayDashboardOrigin('https://newapi.chinahk.qzz.io/dashboard/overview')).toBe('https://newapi.chinahk.qzz.io');});
 it('retains old document when persistence fails',()=>{const s=setup();const v=new NaiAccountsVault(s.disk(),{isEncryptionAvailable:()=>true,encryptString:()=>Buffer.from('cipher'),decryptString:()=>''},()=>{throw new Error('disk');});expect(()=>v.add('a',input)).toThrow('disk');expect(v.list()).toHaveLength(0);});
});

it.each([true,false])('opens a v1 vault with retired flag %s without losing grant, selection or ciphertext',flag=>{
 const legacy={allowCustomEndpoint:false,allowCustomEndpointFallback:flag};
 const document:AccountVaultDocument={version:1,selectedId:'legacy',accounts:[{id:'legacy',method:'relay',label:'old',
   apiBaseUrl:'https://relay.invalid',imageBaseUrl:'https://relay.invalid',legacyConfiguration:legacy,encryptedToken:'YQ=='}]};
 const persist=vi.fn(),vault=new NaiAccountsVault(document,{isEncryptionAvailable:()=>true,encryptString:()=>{throw Error('must not rekey')},decryptString:b=>b.toString()},persist);
 expect(vault.list()[0].legacyConfiguration).toEqual({allowCustomEndpoint:false});expect(vault.selectedId()).toBe('legacy');
 const lease=vault.bind('legacy');expect(lease.snapshot.token).toBe('a');expect(lease.snapshot.legacyConfiguration).toEqual({allowCustomEndpoint:false});lease.release();
 expect(vault.exportBackup().accounts[0].legacyConfiguration).toEqual({allowCustomEndpoint:false});
 expect(persist).not.toHaveBeenCalled();vault.select('legacy');const saved=persist.mock.calls[0][0];
 expect(saved.accounts[0].encryptedToken).toBe('YQ==');expect(JSON.stringify(saved)).not.toContain('allowCustomEndpointFallback');
});
