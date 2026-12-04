import {it,expect} from 'vitest';
import * as nai from './nai';import {DEFAULT_PARAMS} from '../../src/types';
it('omits only disabled imported quality_boost for V5 on the shared gateway, without changing the draft',()=>{
 const origin='https://nai.pkppkq.bond';const run=(nai as any).sharedGatewayGenerateWire??((p:any)=>p);
 const p=nai.buildPayload({...DEFAULT_PARAMS,model:'nai-diffusion-5-full',positivePrompt:'1girl'},42);const params=p.parameters as any; params.quality_boost=false;
 console.log('shared gateway sends quality_boost:',Object.hasOwn(run(p,origin,true).parameters,'quality_boost'));expect(run(p,origin,true).parameters).not.toHaveProperty('quality_boost');expect(params.quality_boost).toBe(false);
 for(const [url,relay] of [[origin,false],['https://image.novelai.net',true],['https://nai.pkppkq.bond.example.org',true],['http://nai.pkppkq.bond',true]] as const)expect(run(p,url,relay)).toBe(p);
 expect(run({...p,model:'nai-diffusion-4-5-full'},origin,true).parameters.quality_boost).toBe(false);params.quality_boost=true;expect(run(p,origin,true)).toBe(p);
});
