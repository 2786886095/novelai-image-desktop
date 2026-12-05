import {describe,it,expect,vi} from 'vitest';
import {encode} from '@msgpack/msgpack';
import {NaiStreamFrameDecoder,frameNaiStreamMessage,NaiSseFrameDecoder} from './nai-stream';
describe('fragmented preview workload',()=>{
 it('keeps join work linear for an image split into 1 KiB chunks',()=>{
 const image=new Uint8Array(1024*1024).fill(3);const wire=frameNaiStreamMessage(encode({event_type:'final',image}));
 const d=new NaiStreamFrameDecoder(),join=vi.spyOn(Buffer,'concat');let bytes=0,total=0;
 try{for(let i=0;i<wire.length;i+=1024){const fs=d.push(wire.subarray(i,i+1024));bytes+=fs[0]?.image?.length??0}
 total=join.mock.calls.reduce((sum,[parts,n])=>sum+(n??parts.reduce((v,b)=>v+b.length,0)),0)} finally{join.mockRestore()}
 console.log('Decoded image bytes:',bytes,'bytes joined:',total);expect(bytes).toBe(image.length);expect(total).toBeLessThan(2*wire.length)
 });
 it('decodes fragmented SSE data, including a final unterminated line',()=>{const d=new NaiSseFrameDecoder();const image=Buffer.alloc(300000,72);const w=Buffer.from('event: final\r\ndata: '+JSON.stringify({image:image.toString('base64')}));for(let i=0;i<w.length;i+=137)expect(d.push(w.subarray(i,i+137))).toHaveLength(0);expect(d.finish()[0].image?.equals(image)).toBe(true)});
});
