import {describe,it,expect} from 'vitest';
import {activateNaiAccount,currentNaiAccount,naiAccountsBusy,withNaiAccountOperation,rememberNaiProposal,assertNaiProposalAccount,naiAccountRevision,configureNaiAccountSummaries,rememberNaiAccountSummary,getNaiAccountSummary} from './nai-accounts-runtime';
const a={id:'a',label:'a',method:'relay' as const,token:'fixture-a',apiBaseUrl:'https://a.invalid/prefix',imageBaseUrl:'https://a.invalid/image'};
const b={...a,id:'b',token:'fixture-b',apiBaseUrl:'https://b.invalid',imageBaseUrl:'https://b.invalid'};
describe('atomic account operation scope',()=>{
 it('blocks a saved proposal on another account and never exposes token in revision',()=>{activateNaiAccount(a,()=>{});rememberNaiProposal('conversation','message');expect(()=>assertNaiProposalAccount('conversation','message')).not.toThrow();expect(naiAccountRevision()).not.toContain(a.token);activateNaiAccount(b,()=>{});expect(()=>assertNaiProposalAccount('conversation','message')).toThrow();expect(()=>assertNaiProposalAccount('conversation','unknown')).toThrow();activateNaiAccount(undefined,()=>{});});
 it('blocks switching while async generation/stream runs and retains token+hosts',async()=>{activateNaiAccount(a,()=>{});let resolve!:()=>void;const gate=new Promise<void>(r=>resolve=r);const job=withNaiAccountOperation(async()=>{expect(currentNaiAccount()).toEqual(a);await gate;expect(currentNaiAccount()).toEqual(a);});expect(naiAccountsBusy()).toBe(true);expect(()=>activateNaiAccount(b,()=>{})).toThrow();resolve();await job;expect(naiAccountsBusy()).toBe(false);activateNaiAccount(b,()=>{});expect(currentNaiAccount()).toEqual(b);activateNaiAccount(undefined,()=>{});});
 it('does not commit selection on durable write failure',()=>{activateNaiAccount(a,()=>{});expect(()=>activateNaiAccount(b,()=>{throw Error('disk');})).toThrow();expect(currentNaiAccount()).toEqual(a);activateNaiAccount(undefined,()=>{});});
 it('releases busy flag on error',async()=>{await expect(withNaiAccountOperation(()=>{throw Error('fixture');})).rejects.toThrow();expect(naiAccountsBusy()).toBe(false);});
 it('preserves Opus tier, subscription, and V5 allowance on transient empty refresh failures while updating real downgrades',()=>{
  const disk=new Map<string,any>();
  configureNaiAccountSummaries({read:id=>disk.get(id),write:(id,value)=>disk.set(id,value)});
  const opus={id:'opus',label:'Opus',method:'token' as const,token:'fixture-opus',apiBaseUrl:'https://api.novelai.net',imageBaseUrl:'https://image.novelai.net'};
  rememberNaiAccountSummary(opus,{tierName:'Opus',tierLevel:3,anlasBalance:10000,expiresAt:'2027-01-01',hasActiveSubscription:true,opusUsage:{percent:73.4,isNegative:false,timeUntilNextPercent:6042},opusUsageUpdatedAt:123456});
  // Transient network failure calls rememberNaiAccountSummary(snapshot, {}).
  rememberNaiAccountSummary(opus,{});
  const staleSummary=getNaiAccountSummary(opus);
  expect(staleSummary).toMatchObject({hasToken:true,tierName:'Opus',tierLevel:3,anlasBalance:10000,expiresAt:'2027-01-01',hasActiveSubscription:true,stale:true,opusUsage:{percent:73.4,isNegative:false,timeUntilNextPercent:6042},opusUsageUpdatedAt:123456});
  expect(disk.get('opus')).toMatchObject({tierName:'Opus',tierLevel:3,anlasBalance:10000,expiresAt:'2027-01-01',hasActiveSubscription:true});
  // A live downgrade payload cleanly replaces the prior Opus tier and expiry.
  rememberNaiAccountSummary(opus,{tierName:'Paper',tierLevel:0,anlasBalance:50,hasActiveSubscription:false});
  const downgraded=getNaiAccountSummary(opus);
  expect(downgraded).toMatchObject({hasToken:true,tierName:'Paper',tierLevel:0,anlasBalance:50,hasActiveSubscription:false,stale:false});
  expect(downgraded.expiresAt).toBeUndefined();
  expect(downgraded.opusUsage).toBeUndefined();
 });
});
