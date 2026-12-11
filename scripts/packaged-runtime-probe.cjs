// Executed by the packaged Electron binary, not by a development Node process.
const {createRequire} = require('node:module');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const load = createRequire(path.join(path.resolve(process.argv[2]), 'package.json'));
(async () => {
  console.log('PACKAGED_PROBE_START',process.platform,process.arch);
  const appRoot=path.resolve(process.argv[2]);
  const bundlePath=path.join(appRoot,'dist-electron','electron','ipc','detective-scripts-bundle.json');
  if(!fs.existsSync(bundlePath))throw Error('Packaged sealed detective scripts bundle missing');
  if(fs.existsSync(path.join(appRoot+'.unpacked','dist-electron','electron','ipc','detective-scripts-bundle.json')))throw Error('Detective scripts bundle must remain sealed inside app.asar');
  const bundle=JSON.parse(fs.readFileSync(bundlePath,'utf8'));
  if(bundle.schema!==1||!bundle.scripts)throw Error('Invalid packaged detective scripts bundle');
  for(const [name,marker] of [['artist-detective-check.py','DETECTIVE_CHECK_OK:'],['artist-detective-live.py','def configure_parameters']]){
    const unpackedFile=path.join(appRoot+'.unpacked','scripts',name);
    if(!fs.existsSync(unpackedFile))throw Error('Packaged detective script missing: '+name);
    const bytes=fs.readFileSync(unpackedFile);
    if(!bytes.toString('utf8').includes(marker))throw Error('Packaged detective script marker missing: '+name);
    const entry=bundle.scripts[name];
    const hash=crypto.createHash('sha256').update(bytes).digest('hex');
    if(!entry||entry.sha256!==hash||entry.bytes!==bytes.length||!Buffer.from(entry.base64,'base64').equals(bytes))throw Error('Packaged detective script bundle mismatch: '+name);
  }
  for(const name of ['detective-models.js','detective-runtime-check.js','detective-scripts.js'])if(!fs.existsSync(path.join(appRoot,'dist-electron','electron','ipc',name)))throw Error('Packaged model management module missing: '+name);
  console.log('PACKAGED_DETECTIVE_VALIDATION_OK');
  const sharp = load('sharp');
  const png = await sharp({create:{width:3,height:2,channels:3,background:'#7047d8'}}).png().toBuffer();
  const metadata = await sharp(png).metadata();
  if (metadata.width !== 3 || metadata.height !== 2) throw Error('Packaged image codec mismatch');
  console.log('PACKAGED_SHARP_OK');
  const ort = load('onnxruntime-node'); // Loads the architecture-specific native binding.
  if (!ort.InferenceSession || !ort.Tensor) throw Error('Packaged ONNX runtime missing');
  console.log('PACKAGED_ONNX_OK');
  const transformers = load('@huggingface/transformers');
  if (typeof transformers.pipeline !== 'function') throw Error('Packaged scorer pipeline missing');
  console.log('PACKAGED_RUNTIME_OK', process.platform, process.arch, 'sharp', sharp.versions.sharp, 'PNG 3x2', 'ONNX', 'transformers');
})().catch(error => { console.error(error); process.exitCode=1; });
