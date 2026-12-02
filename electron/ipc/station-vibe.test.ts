import {it,expect,vi,beforeEach} from 'vitest';
const q=vi.hoisted(()=>({post:vi.fn(),get:vi.fn()}));
vi.mock('axios',()=>({default:q}));
vi.mock('./proxy',()=>({proxyConfig:()=>({proxy:false})}));
import {vibeResultKey,encodeStationVibe} from './station-vibe';
const body={image:'AQID',model:'test'};
const reply=(status:number,data:string,headers={})=>({status,headers,data:Buffer.from(data)});
const wait=()=>reply(202,'{"status":"dispatched"}',{'content-type':'application/json','retry-after':'0'});
beforeEach(()=>{q.post.mockReset().mockResolvedValue(reply(504,''));q.get.mockReset();});
it('uses canonical byte-based key',()=>expect(vibeResultKey(body)).toBe('e7c8e618c4b44b52f5b6630a5e9610e8526d0196bce22122fea29e7cc19e50d0'));
it('busy -> dispatched -> result, no POST replay',async()=>{
 q.post.mockResolvedValue(reply(429,'{"error":{"code":"VIBE_ENCODING_BUSY"}}'));
 q.get.mockResolvedValueOnce(wait()).mockResolvedValueOnce(reply(200,'fixture',{'content-type':'application/binary'}));
 expect(await encodeStationVibe(body,'busy')).toBe(Buffer.from('fixture').toString('base64'));expect(q.post).toHaveBeenCalledTimes(1);expect(q.get).toHaveBeenCalledTimes(2);
});
it.each([reply(404,''),reply(409,'{"status":"unknown"}'),reply(200,'<html>',{'content-type':'application/binary'}),reply(200,'x',{'content-type':'application/binary','content-length':'9'}),reply(202,'{"status":"pending"}',{'content-type':'application/json'})])('unknown/unsupported/corrupt is not an encoding',async(r)=>{
 q.get.mockResolvedValue(r);const token='negative'+r.status+String(r.data);
 for(let i=0;i<2;i++)await expect(encodeStationVibe(body,token)).rejects.toThrow('未自动重新提交');
 expect(q.post).toHaveBeenCalledTimes(1);expect(q.get).toHaveBeenCalledTimes(2);
});
it('cancel during Retry-After stops polling',async()=>{
 const c=new AbortController();q.get.mockImplementation(async()=>{setTimeout(()=>c.abort(),10);return wait()});
 await expect(encodeStationVibe(body,'cancel',c.signal)).rejects.toThrow();expect(q.get).toHaveBeenCalledTimes(1);expect(q.post).toHaveBeenCalledTimes(1);
});
