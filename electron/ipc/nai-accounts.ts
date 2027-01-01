import { app, ipcMain, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { NaiAccountsVault, accountCipherAvailable, type AccountVaultDocument, parsePortableNaiAccounts } from './nai-accounts-vault';
import {INVALID_NAI_ENDPOINT} from '../../src/nai-endpoint';
import { MODELS_ORIGIN_ERROR,type NaiAccountInput } from '../../src/nai-accounts';
import { officialNovelAiLogin, type OfficialLoginInput } from './nai-accounts-login';
import { activateNaiAccount, currentNaiAccount, restoreNaiAccount, naiAccountsBusy, configureNaiAccountSummaries, rememberNaiAccountSummary, forgetNaiAccountSummary } from './nai-accounts-runtime';
import * as proxyModule from './proxy';

function triggerProxyRefresh() {
  try {
    if (typeof proxyModule.refreshSystemProxy === 'function') {
      void proxyModule.refreshSystemProxy().catch(() => undefined);
    }
  } catch {
    // Ignore partial test mocks that omit refreshSystemProxy.
  }
}
import { readStore } from './store';
import {migrateLegacyNaiAccount} from './nai-accounts-migration';
import {validateNaiAccountReadOnly,requireNaiAccountValidation} from './nai-accounts-validation';
import {saveRelayAccount} from './relay-account-import';
export function importRelayAccount(input:NaiAccountInput,extraBusy:()=>boolean,refresh:()=>Promise<unknown>){return saveRelayAccount(getVault(),input,extraBusy,refresh);}
let vault: NaiAccountsVault | undefined;
let migrationIssue:string|undefined;
function getVault() {
  if (vault) return vault;
  const file = path.join(app.getPath('userData'), 'nai-accounts-v1.json');
  let document: AccountVaultDocument = { version: 1, accounts: [] };
  if (fs.existsSync(file)) {
    document = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (document.version !== 1 || !Array.isArray(document.accounts)) throw new Error('Unsupported account vault');
  }
  const candidate = new NaiAccountsVault(document, safeStorage, next => {
    const temporary = file + '.' + crypto.randomUUID() + '.tmp';
    try { fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600, flag: 'wx' }); fs.renameSync(temporary, file); }
    finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  });
  try{migrateLegacyNaiAccount(candidate,readStore());}catch{migrationIssue='旧账户自动迁移未完成；原凭据和接口配置未删除。请从账户管理重新保存。';}
  configureNaiAccountSummaries({read:id=>candidate.accountSummary(id),write:(id,value)=>candidate.rememberAccountSummary(id,value)});
  const selectedId=candidate.selectedId();
  if(selectedId) {
    try{const lease=candidate.bind(selectedId);try{restoreNaiAccount(lease.snapshot,candidate.managed());}finally{lease.release();}}
    catch(error){ // An unusable selection must not break Settings or reactivate the independent legacy key.
      restoreNaiAccount(undefined,true);
      migrationIssue=error instanceof Error && error.message===MODELS_ORIGIN_ERROR?MODELS_ORIGIN_ERROR:'原账户未启用；请检查账户地址或本机凭据加密，选择有效账户或重新添加。原记录未删除。';
    }
  }
  else restoreNaiAccount(undefined,candidate.managed());
  vault=candidate;
  return vault;
}

/** No startup migration is forced by a legacy-only export. */
const LOCAL_RESCUE_FORMAT='local-encrypted-vault-rescue-v1';
export function exportNaiAccountsBackup(beforeImport=false){
  const file=path.join(app.getPath('userData'),'nai-accounts-v1.json');
  if(!vault&&!fs.existsSync(file))return undefined;
  try{return getVault().exportBackup();}
  catch(error){
    if(!beforeImport || !(error instanceof Error) || ![INVALID_NAI_ENDPOINT,MODELS_ORIGIN_ERROR].includes(error.message))throw error;
    // A damaged binding cannot become a portable profile. Keep the complete,
    // byte-exact local vault for recovery, including all encrypted credentials.
    // Never substitute an empty backup or decrypt/activate this envelope on import.
    if(fs.statSync(file).size>4*1024*1024)throw Error('原保险箱过大，未完成安全备份。');
    return {format:LOCAL_RESCUE_FORMAT,contentsBase64:fs.readFileSync(file).toString('base64')};
  }
}
export async function prepareNaiAccountsBackupRestore(value:unknown){
  if(value && typeof value==='object' && 'format' in value && value.format===LOCAL_RESCUE_FORMAT)
    throw Error('这是损坏账户的本机加密恢复副本，不能作为已授权账户导入。请在账户管理重新添加，或选择已验证的账户备份。');
  const portable=parsePortableNaiAccounts(value),v=getVault(),expected=v.revision();
  if(naiAccountsBusy())throw Error('账户操作正在执行');
  const summaries=new Map();
  // Reject the whole credential transaction if even the final account fails.
  for(const input of portable.accounts){
    const validation=await validateNaiAccountReadOnly(input);requireNaiAccountValidation(validation);
    summaries.set(input.id,validation.account??{});
  }
  const prepared=v.prepareBackupRestore(portable,expected,summaries);
  return (write:()=>void,undo:()=>void)=>{
    if(naiAccountsBusy()||v.revision()!==expected)throw Error('Account vault changed during backup import');
    if(!portable.accounts.length){write();return;}
    // The two desktop files cannot share one filesystem rename. Compensate the
    // legacy settings write if the atomic vault persistence fails.
    write();
    try{activateNaiAccount(prepared.snapshot,prepared.commit);}
    catch(error){undo();throw error;}
    configureNaiAccountSummaries({read:id=>v.accountSummary(id),write:(id,s)=>v.rememberAccountSummary(id,s)});
  };
}

export function ensureNaiAccountsLoaded() { getVault(); }
export function registerNaiAccountsIpc() {
  // Lazy initialization: no real credentials are accessed by unit tests.
  ipcMain.handle('naiAccounts:list', () => getVault().list());
  ipcMain.handle('naiAccounts:state',()=>{getVault();return {selectedId:currentNaiAccount()?.id,busy:naiAccountsBusy(),migrationIssue:currentNaiAccount()?undefined:migrationIssue};});
  ipcMain.handle('naiAccounts:select',(_event,id?:string)=>{
    if(!id)throw Error('请选择已保存账户。');
    const v=getVault(); const lease=id?v.bind(id):undefined;
    try { const snapshot=lease?.snapshot; lease?.release(); activateNaiAccount(snapshot,()=>v.select(id)); triggerProxyRefresh(); return {selectedId:id}; }
    finally {lease?.release();}
  });
  ipcMain.handle('naiAccounts:login',async(_event,input:OfficialLoginInput)=>{
    if(naiAccountsBusy())throw Error('账户操作正在执行');
    if(!input?.label?.trim() || input.label.length>120) return {ok:false,code:'auth',message:'请填写账户名称。'};
    if(!accountCipherAvailable(safeStorage)) throw Error('OS credential encryption unavailable');
    let result: Awaited<ReturnType<typeof officialNovelAiLogin>>;
    try {result=await officialNovelAiLogin(input);} finally {input.password='';input.otp=undefined;}
    if(!result.ok) return result;
    const candidate:NaiAccountInput={label:input.label,method:'official-login',token:result.token,apiBaseUrl:'https://api.novelai.net',imageBaseUrl:'https://image.novelai.net'};
    getVault().assertUnique(candidate);
    const validation=await validateNaiAccountReadOnly(candidate);
    if(!validation.ok)return {ok:false,code:'validation',message:'账户验证未通过，未保存。',validation};
    if(naiAccountsBusy())throw Error('账户操作正在执行');
    const account=getVault().addVerified(crypto.randomUUID(),candidate,validation.account);
    // Stable summary is already durable; this refreshes cache without another vault write.
    if(validation.account)rememberNaiAccountSummary({...account,token:candidate.token},validation.account);
    return {ok:true,account};
  });
  ipcMain.handle('naiAccounts:migrate',()=>{const v=getVault();const result=migrateLegacyNaiAccount(v,readStore());const id=v.selectedId();if(id){const lease=v.bind(id);try{activateNaiAccount(lease.snapshot,()=>{});}finally{lease.release();}}return {migrated:result.migrated,message:'旧配置已自动迁移至账户列表；原存储保留。'};});
  ipcMain.handle('naiAccounts:add', async (_event, input: NaiAccountInput) => {
    if(naiAccountsBusy())throw Error('账户操作正在执行');
    if(!accountCipherAvailable(safeStorage))throw Error('OS credential encryption unavailable');
    const candidate={...input};
    getVault().assertUnique(candidate);
    const validation=await validateNaiAccountReadOnly(candidate);requireNaiAccountValidation(validation);
    if(naiAccountsBusy())throw Error('账户操作正在执行');
    const account=getVault().addVerified(crypto.randomUUID(),candidate,validation.account);
    // Stable summary is already durable; this refreshes cache without another vault write.
    if(validation.account)rememberNaiAccountSummary({...account,token:candidate.token},validation.account);
    return account;
  });
  ipcMain.handle('naiAccounts:remove', (_event, id: string) => {
    if(naiAccountsBusy())throw Error('账户操作正在执行');
    const v=getVault();
    forgetNaiAccountSummary(id);
    if(v.selectedId()!==id){if(v.selectedId())v.remove(id);else activateNaiAccount(undefined,()=>v.remove(id));return;}
    const next=v.list().find(account=>account.id!==id);
    const lease=next?v.bind(next.id):undefined;
    try{const snapshot=lease?.snapshot;lease?.release();activateNaiAccount(snapshot,()=>v.remove(id));triggerProxyRefresh();}
    finally{lease?.release();}
  });
  // Deliberate local UI action only: not returned by list/state or exposed to Agent tools.
  ipcMain.handle('naiAccounts:reveal',(_event,id:string)=>{const lease=getVault().bind(id);try{return lease.snapshot.token;}finally{lease.release();}});
  ipcMain.handle('naiAccounts:probe', async (_event, id: string) => {
    const lease=getVault().bind(id);
    try{const result=await validateNaiAccountReadOnly(lease.snapshot,true);rememberNaiAccountSummary(lease.snapshot,result.account??{});return {...result,subscription:result.account?'available':'skipped',protocol:'unverified',message:'Read-only API authentication only. Image generation protocol and billing are not tested.'};}
    finally{lease.release();}
  });
}
