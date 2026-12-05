import {it,expect} from 'vitest';import {normalizeNovelAiEndpoint} from './nai-endpoint';
it('accepts operation URL from issue #6 without duplicating the generation route',()=>expect(normalizeNovelAiEndpoint('https://image.novelai.net/ai/generate-image/','https://image.novelai.net')).toBe('https://image.novelai.net'));
it('keeps intermediary prefixes and default base URLs',()=>{
 expect(normalizeNovelAiEndpoint('https://proxy.example/nai/ai/generate-image','')).toBe('https://proxy.example/nai');
 expect(normalizeNovelAiEndpoint('','https://api.novelai.net')).toBe('https://api.novelai.net');
 expect(normalizeNovelAiEndpoint('https://proxy.example/v1','')).toBe('https://proxy.example/v1');
});

it('requires a complete credential destination without implicit URL repairs',async()=>{
 const {naiCredentialEndpoint}=await import('./nai-endpoint');
 for(const value of [null,{},'',' ','/prefix','//host','https:host','https:////host','https://host/%zz','http://remote.invalid','https://user@host','https://host/p?q','https://host/login'])
  expect(naiCredentialEndpoint(value)).toBeUndefined();
 expect(naiCredentialEndpoint(' https://relay.invalid:443/prefix ')?.origin).toBe('https://relay.invalid');
 expect(naiCredentialEndpoint('http://127.0.0.1:8000/native')?.port).toBe('8000');
});
