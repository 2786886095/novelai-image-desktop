import {describe,it,expect} from "vitest";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import {processableImage,validateImage,isWebp} from "./image-codec";

describe('WebP processing boundary',()=>{
  for (const name of ['lossy','lossless','alpha','animated']) it(`decodes ${name} WebP to a complete static PNG`,async()=>{
    const input=fs.readFileSync(path.resolve('shared/image-input-fixtures',name+'.webp'));
    const before=Buffer.from(input),output=await processableImage(input);
    const meta=await sharp(output).metadata();
    expect(meta.format).toBe('png');expect([meta.width,meta.height]).toEqual([96,64]);
    expect(await validateImage(input)).toMatchObject({width:96,height:64,extension:'webp'});
    expect(input).toEqual(before);expect(isWebp(output)).toBe(false);
    if(name==='alpha') expect((await sharp(output).stats()).isOpaque).toBe(false);
  });
  it.each([2,3,4,5,6,7,8])('uses display pixels for JPEG orientation %i without changing the file',async orientation=>{
    const pixels=Buffer.from([255,0,0, 0,255,0, 0,0,255, 0,0,0, 150,100,70, 255,255,255]);
    const jpeg=await sharp(pixels,{raw:{width:3,height:2,channels:3}}).jpeg({chromaSubsampling:'4:4:4'})
      .withMetadata({orientation}).toBuffer();
    const output=await processableImage(jpeg);
    const meta=await sharp(output).metadata();
    expect([meta.width,meta.height]).toEqual(orientation>=5?[2,3]:[3,2]);
    expect(meta.orientation).toBeUndefined();
    expect(await sharp(output).raw().toBuffer()).toEqual(await sharp(jpeg).rotate().raw().toBuffer());
    expect((await sharp(jpeg).metadata()).orientation).toBe(orientation);
  });
  it('rejects corrupt WebP and preserves already processable bytes',async()=>{
    const corrupt=Buffer.from('RIFF0000WEBPinvalid');
    await expect(processableImage(corrupt)).rejects.toThrow();
    await expect(validateImage(corrupt)).rejects.toThrow();
    const png=await sharp({create:{width:2,height:2,channels:4,background:'white'}}).png().toBuffer();
    expect(await processableImage(png)).toBe(png);
  });
});

it('workbench import and submitted pixel buffer use identical upright dimensions',async()=>{
  const {loadImageFromPath,readWorkbenchImage}=await import('./nai');
  const {tmpdir}=await import('node:os');
  const dir=fs.mkdtempSync(path.join(tmpdir(),'orientation-test-'));
  try {
    const file=path.join(dir,'camera.jpg');
    const jpeg=await sharp({create:{width:24,height:12,channels:3,background:'blue'}})
      .jpeg().withMetadata({orientation:6}).toBuffer();fs.writeFileSync(file,jpeg);
    const opened=await loadImageFromPath(file);expect(opened.image).toMatchObject({width:12,height:24});
    const sent=await readWorkbenchImage(file);expect(sent.image).toMatchObject({width:12,height:24});
    expect(await sharp(sent.buffer).metadata()).toMatchObject({width:12,height:24,format:'png'});
    expect(fs.readFileSync(file)).toEqual(jpeg);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
