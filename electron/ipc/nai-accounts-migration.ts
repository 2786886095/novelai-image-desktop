import {naiCredentialEndpoint,INVALID_NAI_ENDPOINT} from '../../src/nai-endpoint';
import type {NaiAccountInput} from '../../src/nai-accounts';
import {nextNaiAccountLabel} from '../../src/nai-accounts';
import type {NaiAccountsVault} from './nai-accounts-vault';

export interface LegacyNaiConfiguration {
 token?:string;settings:{apiBaseUrl:string;imageBaseUrl:string;allowCustomEndpoint:boolean};
}
/** Preserve the already configured route, without probes, forwarding or deleting old bytes. */
export function migrateLegacyNaiAccount(vault:NaiAccountsVault,data:LegacyNaiConfiguration){
 if(vault.legacyMigrated()||!data.token?.trim())return {migrated:false};
 const settings=data.settings;
 const endpoint=(raw:string)=>{
  if(!naiCredentialEndpoint(raw))throw Error(INVALID_NAI_ENDPOINT);
  const value=raw.trim().replace(/\/+$/,'');
  return value; // Preserve even a disabled route; never migrate the key to another host.
 };
 const apiBaseUrl=endpoint(settings.apiBaseUrl);
 const imageBaseUrl=endpoint(settings.imageBaseUrl);
 const input:NaiAccountInput={label:nextNaiAccountLabel(vault.list()),method:new URL(apiBaseUrl).origin==='https://api.novelai.net'?'token':'relay',token:data.token,apiBaseUrl,imageBaseUrl};
 const account=vault.importLegacy('legacy-user-v2',input,{allowCustomEndpoint:settings.allowCustomEndpoint});
 return {migrated:true,account};
}
