import {describe,it,expect,vi} from 'vitest';
import sharp from 'sharp';
const state=vi.hoisted(()=>({url:'https://relay.invalid/prefix/ai/generate-image'}));
vi.mock('./store',()=>({getToken:()=>"fixture",getSettings:()=>({imageBaseUrl:state.url,streamPreviewEnabled:true})}));
vi.mock('./nai-accounts-runtime',()=>({currentNaiAccount:()=>({method:new URL(state.url).origin==='https://image.novelai.net'?'token':'relay',apiBaseUrl:new URL(state.url).origin==='https://image.novelai.net'?'https://api.novelai.net':state.url,imageBaseUrl:state.url})}));
import {consumeGenerateImageStream,resolveNovelAiGenerationBaseUrl} from './nai';

describe('native relay compatibility',()=>{
  it('keeps the bound prefix without duplicating a copied operation path',()=>{
    expect(resolveNovelAiGenerationBaseUrl()).toBe('https://relay.invalid/prefix');
  });
  for(const format of ['png','jpeg','webp'] as const) it('accepts a single fragmented '+format+' response without another POST',async()=>{
    const bytes=await sharp({create:{width:8,height:8,channels:3,background:'#abc'}}).toFormat(format).toBuffer();
    async function* chunks(){yield bytes.subarray(0,4);yield bytes.subarray(4,8);yield bytes.subarray(8);}
    expect(await consumeGenerateImageStream(chunks(),28,()=>{},'application/octet-stream')).toEqual([bytes]);
  });
  it('rejects a truncated PNG and never promotes it to a final preview',async()=>{
    const preview=vi.fn();
    async function* chunks(){yield Buffer.from([137,80,78,71,13,10,26,10]);}
    await expect(consumeGenerateImageStream(chunks(),28,preview,'image/png')).rejects.toThrow();
    expect(preview).not.toHaveBeenCalled();
  });
});
import {encode} from '@msgpack/msgpack';
import {frameNaiStreamMessage} from './nai-stream';
import {DEFAULT_PARAMS} from '../../src/types';
import {generateImage,quoteAnlasCost} from './nai';
import {validateNaiAccountReadOnly} from './nai-accounts-validation';
import axios from 'axios';
import {afterEach} from 'vitest';
vi.mock('axios',()=>({default:{get:vi.fn(),post:vi.fn(),isCancel:()=>false}}));
vi.mock('./proxy',()=>({proxyConfigForUrl:async()=>({proxy:false})}));
afterEach(()=>vi.resetAllMocks());

describe('relay request boundaries',()=>{
  it('probes the same native prefix used for generation without a POST',async()=>{
    const get=vi.mocked(axios.get).mockImplementation(async url=>url==='https://relay.invalid/prefix/user/data'
      ? {status:200,data:{subscription:{active:true,tier:1}}}:{status:404,data:''});
    const result=await validateNaiAccountReadOnly({label:'Fixture',method:'relay',relayProtocol:'native',token:'fixture',apiBaseUrl:state.url,imageBaseUrl:state.url});
    expect(result.ok).toBe(true);
    expect(result.account?.opusUsage).toBeUndefined();
    expect(result.account?.hasActiveSubscription).toBe(false);
    expect(get.mock.calls.map(([url])=>url)).toEqual(['https://relay.invalid/prefix/user/data']);
    expect(axios.post).not.toHaveBeenCalled();
  });
  it('preserves V5 battery usage reported by a compatible reverse proxy without granting official subscription billing',async()=>{
    vi.mocked(axios.get).mockImplementation(async url=>url==='https://relay.invalid/prefix/user/data'
      ? {status:200,data:{subscription:{active:true,tier:3,trainingStepsLeft:250,usage:{percent:73.4,isNegative:false,timeUntilNextPercent:6042}}}}
      : {status:404,data:''});
    const result=await validateNaiAccountReadOnly({label:'SharedProxy',method:'relay',relayProtocol:'native',token:'fixture',apiBaseUrl:state.url,imageBaseUrl:state.url});
    expect(result.ok).toBe(true);
    expect(result.account).toMatchObject({
      tierLevel:3,
      tierName:'Opus',
      anlasBalance:250,
      hasActiveSubscription:false,
      opusUsage:{percent:73.4,isNegative:false,timeUntilNextPercent:6042},
    });
    expect(result.account?.opusUsageUpdatedAt).toBeTypeOf('number');
  });
  it('accepts relay battery usage when timeUntilNextPercent is omitted',async()=>{
    vi.mocked(axios.get).mockImplementation(async url=>url==='https://relay.invalid/prefix/user/data'
      ? {status:200,data:{subscription:{active:false,tier:0,usage:{percent:52}}}}
      : {status:404,data:''});
    const result=await validateNaiAccountReadOnly({label:'DualPoolProxy',method:'relay',relayProtocol:'native',token:'fixture',apiBaseUrl:state.url,imageBaseUrl:state.url});
    expect(result.ok).toBe(true);
    expect(result.account?.hasActiveSubscription).toBe(false);
    expect(result.account?.opusUsage).toEqual({percent:52,isNegative:false,timeUntilNextPercent:0});
  });
  it('decodes framed MessagePack even when a relay labels it SSE',async()=>{
    const bytes=await sharp({create:{width:8,height:8,channels:3,background:'#abc'}}).png().toBuffer();
    const body=frameNaiStreamMessage(encode({event_type:'final',image:bytes,samp_ix:0}));
    async function* chunks(){for(let i=0;i<body.length;i+=3)yield body.subarray(i,i+3);}
    expect(await consumeGenerateImageStream(chunks(),28,()=>{},'text/event-stream')).toEqual([bytes]);
  });
  it.each([502,504])('does not resubmit on ambiguous HTTP %s mentioning streaming',async status=>{
    const post=vi.mocked(axios.post).mockRejectedValue({response:{status,data:'streaming is not allowed'},config:{url:'https://relay.invalid/prefix/ai/generate-image-stream'}});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'},undefined,{onPreview:()=>{}});
    expect(r.ok).toBe(false);expect(post.mock.calls.map(([u])=>u)).toEqual(['https://relay.invalid/prefix/ai/generate-image-stream']);
  });
  it.each(['text/html','application/octet-stream'])('returns actionable HTML diagnosis and never resubmits (%s)',async type=>{
    async function* body(){yield Buffer.from('<!d');yield Buffer.from('octype html><html>private-provider-text</html>');}
    const post=vi.mocked(axios.post).mockResolvedValue({status:200,data:body(),headers:{'content-type':type}});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'},undefined,{onPreview:()=>{}});
    expect(r.ok).toBe(false);expect(r.message).toMatch(/网页.*关闭流式预览/);expect(r.message).not.toContain('private-provider-text');
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('does not replay or hide a webpage returned with a 503',async()=>{
    const post=vi.mocked(axios.post).mockRejectedValue({response:{status:503,data:'<html>login</html>',headers:{'content-type':'text/html'}}});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'},undefined,{onPreview:()=>{}});
    expect(post).toHaveBeenCalledTimes(1);expect(r.statusCode).toBe(503);expect(r.message).toContain('关闭流式预览');
  });
  it('recognizes a mislabeled webpage on the plain route without retry',async()=>{
    const post=vi.mocked(axios.post).mockResolvedValue({data:Buffer.from('<html>fixture</html>'),headers:{'content-type':'application/octet-stream'}});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'});
    expect(r.message).toMatch(/网页.*图片地址/);expect(post).toHaveBeenCalledTimes(1);
  });
  it.each([['invalid_request_error',true],['model_not_found',false]])('classifies native 404 %s before the queue decides (%s)',async(code,review)=>{
    const post=vi.mocked(axios.post).mockImplementation(async url=>{throw {response:{status:404,data:Buffer.from(JSON.stringify({error:{code}}))},config:{url}};});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'});
    expect(!!r.routeReview).toBe(review);expect(post).toHaveBeenCalledTimes(1);
  });
  it('ordinary relay 404 points to prefix and protocol without another POST',async()=>{
    const post=vi.mocked(axios.post).mockImplementation(async url=>{throw {response:{status:404,data:'private'},config:{url}};});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'});
    expect(post).toHaveBeenCalledTimes(1);expect(r.statusCode).toBe(404);expect(r.message).toContain('/v1/images/generations');
  });
  it('a missing relay stream route is terminal',async()=>{
    const post=vi.mocked(axios.post).mockImplementation(async url=>{throw {response:{status:404,data:'private upstream message'},config:{url}};});
    const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'},undefined,{onPreview:()=>{}});
    expect(post.mock.calls.map(([u])=>u)).toEqual(['https://relay.invalid/prefix/ai/generate-image-stream']);
    expect(r.message).toContain('接口类型');expect(r.message).not.toMatch(/relay\.invalid|private upstream/);
  });
});

describe('first-party relay wait contract', () => {
  const original = state.url;
  afterEach(() => { state.url = original; });
  const invoke = async (origin: string, stream: boolean, status: number, data: unknown, header: unknown) => {
    const base = origin === 'https://image.novelai.net' ? origin : origin + '/prefix';
    state.url = base + '/ai/generate-image';
    const bytes = Buffer.from(JSON.stringify(data));
    const post = vi.mocked(axios.post).mockImplementation(async url => {
      async function* body() { yield bytes.subarray(0, 6); yield bytes.subarray(6); }
      throw { config: {url}, response: {status, headers: {'retry-after':header}, data: stream ? body() : bytes} };
    });
    const result = await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'},undefined,stream ? {onPreview:()=>{}} : {});
    expect(post.mock.calls.map(([url])=>url)).toEqual([base+'/ai/generate-image'+(stream?'-stream':'')]);
    return result;
  };
  for(const stream of [true,false]) {
    for (const [status,code] of [[429,'QUEUE_FULL'],[429,'QUEUE_TIMEOUT'],[503,'UPSTREAM_ANLAS_INSUFFICIENT']] as const)
      it(`returns a manual wait for ${code} (stream=${stream})`, async()=>{
        const result=await invoke('https://nai.langbai.cc',stream,status,{error:{code}},'18');
        expect(result.retryAfterSeconds).toBe(18);
        expect(result.message).toContain('未扣点');
      });
  }
  it("never treats an interrupted body as confirmed non-submission or retries it",async()=>{
    state.url="https://nai.langbai.cc";
    async function* truncated(){yield Buffer.from('{"error":');throw Error("stream ended");}
    const post=vi.mocked(axios.post).mockImplementation(async url=>{throw {config:{url},response:{status:429,headers:{"retry-after":"18"},data:truncated()}};});
    const result=await generateImage({...DEFAULT_PARAMS,positivePrompt:"fixture"},undefined,{onPreview:()=>{}});
    expect(result.retryAfterSeconds).toBeUndefined();expect(post).toHaveBeenCalledTimes(1);
  });
  it("does not invent a countdown from message text alone",async()=>{
    const result=await invoke("https://nai.langbai.cc",false,429,{message:"QUEUE_FULL"},"18");
    expect(result.retryAfterSeconds).toBeUndefined();
  });
  it("honors zero seconds without an automatic retry",async()=>{
    const result=await invoke("https://nai.langbai.cc",true,429,{error:{code:"QUEUE_TIMEOUT"}},"0");
    expect(result.retryAfterSeconds).toBe(0);
  });
  it.each([0,3])("preserves %s precise slots and reads only server price",async count=>{
    state.url='https://nai.langbai.cc';
    const price=count ? 215 : 0;
    const post=vi.mocked(axios.post).mockResolvedValue({data:{price,cost:999,officialAnlasEstimate:123,officialAnlas:false,creditUnit:"points"}});
    const request={feature:"generate" as const,params:{...DEFAULT_PARAMS,model:"nai-diffusion-5-full" as const,width:1024,height:1024,steps:28,positivePrompt:"private prompt"},
      extras:{vibeImages:[],charCaptions:[],preciseReferences:Array.from({length:count},()=>({base64:"private-pixels",type:"character" as const,strength:1,fidelity:1}))},batchCount:2};
    const [a,b]=await Promise.all([quoteAnlasCost(request),quoteAnlasCost(request)]);
    expect(post).toHaveBeenCalledTimes(1); expect(a).toEqual(b);
    const [url,body,config]=post.mock.calls[0] as [string,any,any];
    expect(url).toBe("https://nai.langbai.cc/ai/generate-image/request-price");
    expect(config.maxRedirects).toBe(0); expect(config.headers.Authorization).toBe("Bearer fixture");
    expect(body.parameters.director_reference_images ?? []).toHaveLength(count);
    expect(body.parameters).toMatchObject({n_samples:1,width:1024,height:1024,steps:28});expect(body.action).toBe("generate");
    expect(JSON.stringify(body)).not.toMatch(/private.prompt|private-pixels|director_reference_images_cached/);
    expect(a).toMatchObject({ok:true,perRequestPoints:price,amount:price*2,billingContext:"langbai-points"});
  });
  it("never falls back to a local estimate or zero for a malformed/failed price",async()=>{
    state.url="https://nai.langbai.cc";
    const post=vi.mocked(axios.post).mockResolvedValueOnce({data:{officialAnlas:false,creditUnit:"points",cost:215}}).mockRejectedValueOnce(Error("offline"));
    for(let i=0;i<2;i++){
      const quote=await quoteAnlasCost({feature:"generate",params:DEFAULT_PARAMS});
      expect(quote.ok).toBe(false);expect(quote.amount).toBeUndefined();expect(quote.message).toBe("暂未取得报价");
    }
    expect(post.mock.calls.every(([url])=>url.endsWith("/request-price"))).toBe(true);
  });
  it.each([
    ['https://image.novelai.net',429,'QUEUE_FULL','18'],
    ['https://nai.langbai.cc.example.com',429,'QUEUE_FULL','18'],
    ['https://nai.langbai.cc:8443',429,'QUEUE_FULL','18'],
    ['https://nai.langbai.cc',403,'QUEUE_FULL','18'],
    ['https://nai.langbai.cc',504,'QUEUE_TIMEOUT','18'],
    ['https://nai.langbai.cc',503,'GENERATION_UNKNOWN','18'],
    ['https://nai.langbai.cc',429,'UPSTREAM_ANLAS_INSUFFICIENT','18'],
    ['https://nai.langbai.cc',429,'QUEUE_FULL',undefined],
    ['https://nai.langbai.cc',429,'QUEUE_FULL','-1'],
    ['https://nai.langbai.cc',429,'QUEUE_FULL','1.5'],
    ['https://nai.langbai.cc',429,'QUEUE_FULL','18, 30'],
    ['https://nai.langbai.cc',429,'QUEUE_FULL','999999999999999999'],
  ])('does not infer a wait for %s/%s/%s/%s',async(origin,status,code,header)=>{
    const result=await invoke(String(origin),true,Number(status),{code},header);
    expect(result.retryAfterSeconds).toBeUndefined();
  });
});
it.each([false,true])('preserves a safe validation field at HTTP 422, stream=%s',async stream=>{
 const route='/ai/generate-image'+(stream?'-stream':'');
 const data=Buffer.from(JSON.stringify({detail:[{loc:['body','parameters','sampler'],type:'literal_error',input:'private-test-value',msg:'private-test-value'}]}));
 async function* chunks(){yield data;}
 const post=vi.mocked(axios.post).mockRejectedValue({response:{status:422,data:stream?chunks():data,headers:{'content-type':'application/json'}},config:{url:'https://relay.invalid/prefix'+route}});
 const r=await generateImage({...DEFAULT_PARAMS,width:1216,height:832,steps:28,cfgScale:5,positivePrompt:'fixture'},undefined,stream?{onPreview:()=>{}}:{});
 console.log('422 result:',r.message);
 expect(post).toHaveBeenCalledTimes(1);expect(r.failureKind).toBe('validation');expect(r.message).toContain('parameters.sampler');expect(r.message).not.toContain('private-test-value');
});
it('does not leak unrecognized relay 422 paths, input or error prose',async()=>{
 const route='/ai/generate-image'; const privateText='secret-fixture';
 vi.mocked(axios.post).mockRejectedValue({response:{status:422,data:{detail:[{loc:['body',privateText],input:privateText}],message:privateText}},config:{url:'https://relay.invalid'+route}});
 const r=await generateImage({...DEFAULT_PARAMS,positivePrompt:'fixture'});
 expect(r.message).toContain('未取得可安全显示的具体字段');expect(r.message).not.toContain(privateText);expect(axios.post).toHaveBeenCalledOnce();
});
