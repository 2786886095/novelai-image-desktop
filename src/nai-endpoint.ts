/** Accept copied API operation URLs as well as base URLs; retain custom proxy prefixes. */
export function normalizeNovelAiEndpoint(value: string, fallback: string): string {
 const candidate=value.trim()||fallback;
 try {
  const url=new URL(candidate);
  url.pathname=url.pathname.replace(/\/+$/,'').replace(/\/(?:ai\/(?:generate-image(?:-stream)?|upscale|augment-image)|user\/(?:data|subscription))$/,'');
  return url.toString().replace(/\/$/,'');
 }catch{return candidate.replace(/\/+$/,'');}
}

/** A credential destination must be explicit; never let URL's typo repairs choose the host. */
export function naiCredentialEndpoint(raw:unknown):URL|undefined {
 if(typeof raw!=='string')return;
 const text=raw.trim();
 if(!/^https?:\/\/[^/\\?#\s]/i.test(text)||/[\s\\?#\x00-\x1f\x7f]/.test(text)||/%(?![0-9a-f]{2})/i.test(text))return;
 try{
  const url=new URL(text);
  if(url.username||url.password||/\/(?:dashboard|login|sign-in)(?:\/|$)/i.test(url.pathname))return;
  if(url.protocol==='https:' || url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))return url;
 }catch{/* An invalid persisted address is editable data, never a request destination. */}
}
export const INVALID_NAI_ENDPOINT='账户或图片接口地址缺失或无效。未发送凭据，也不会改用官方地址。请在账户管理填写完整地址并重新授权。';
