// Run with no argument to compare both clients to the current public home page.
// For a reproducible check, pass a previously saved nax.moe HTML file.
import fs from 'node:fs/promises';
const home=process.argv[2] ? await fs.readFile(process.argv[2],'utf8') : await (async()=>{
 const r=await fetch('https://nax.moe/',{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('NAX HTTP '+r.status);return r.text();
})();
const remote=new Set([...home.matchAll(/href=["'](?:\.\/)?\?gallery=([a-z0-9.-]+-v[0-9]+(?:\.[0-9]+)?)["']/gi)].map(m=>m[1]));
if(!remote.size)throw Error('Could not read model galleries from NAX; do not treat this as an empty site.');
for(const file of ['src/nax-gallery.ts','mobile/lib/screens/nax_gallery_screen.dart']){
 const src=await fs.readFile(new URL('../'+file,import.meta.url),'utf8');
 const local=new Set([...src.matchAll(/^\s*[[(]["']V[\d.]+["'],\s*["'][^"']+["'],\s*["']([^"']+)["'][\])],?/gm)].map(m=>m[1]));
 const missing=[...remote].filter(id=>!local.has(id)),obsolete=[...local].filter(id=>!remote.has(id));
 console.log(JSON.stringify({file,upstream:remote.size,local:local.size,missing,obsolete}));
 if(missing.length||obsolete.length)process.exitCode=1;
}
