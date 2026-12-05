import {expect, it, vi} from 'vitest';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {mcpSearch} from './mcp-client';
import {desktopWorkersBusy, resetDesktopWorkers, shutdownDesktopWorkers} from './desktop-worker-lifetime';
vi.mock('./proxy', () => ({proxyConfig: () => ({proxy:false})}));

// Exercise an actual .cmd -> server -> detached grandchild, including a
// server that disappears before the client can take a process-tree snapshot.
it.runIf(process.platform === 'win32').each(['success','root-exit','abort','shutdown','timeout'])(
  'owns only its stdio process tree on %s', async mode => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp owned tree-'));
    const sentinel = spawn(process.execPath,['-e','setTimeout(()=>{},45000)'],{windowsHide:true,stdio:'ignore'});
    const server = path.join(dir,'fixture.cjs'), command = path.join(dir,'launch.cmd');
    const record = path.join(dir,'pids.json');
    try {
      fs.writeFileSync(command, '@echo off\r\n"'+process.execPath+'" "'+server+'"\r\n');
      fs.writeFileSync(server, [
        "const fs=require('fs'), rl=require('readline').createInterface({input:process.stdin});",
        "const kid=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},40000)'],{windowsHide:true,detached:true,stdio:'ignore'});kid.unref();",
        "fs.writeFileSync("+JSON.stringify(record)+",JSON.stringify([process.pid,kid.pid]));",
        "if ("+JSON.stringify(mode)+"==='root-exit') process.exit(7);",
        "if ("+JSON.stringify(mode)+"==='success') rl.on('line',line=>{const b=JSON.parse(line);if(!b.id)return;",
        "const result=b.method==='initialize'?{}:b.method==='tools/list'?{tools:[{name:'search',inputSchema:{properties:{q:{type:'string'}}}}]}:{content:[{text:'ok'}]};",
        // Send more than a Windows pipe buffer; don't reply until drained.
        "process.stderr.write(Buffer.alloc(2*1024*1024,65),()=>process.stdout.write(JSON.stringify({id:b.id,result})+'\\n'));});",
      ].join('\n'));
      const abort = new AbortController();
      const result = mcpSearch({type:'stdio',command,args:'',url:'',apiKey:'',tool:'search'},'fixture',1,abort.signal)
        .then(value=>({value,error:''}), e=>({value:'',error:String(e)}));
      await vi.waitFor(()=>expect(fs.existsSync(record)).toBe(true),{timeout:7500});
      if(mode==='abort') abort.abort();
      if(mode==='shutdown') await shutdownDesktopWorkers();
      const {value,error} = await result;
      if(mode==='success') expect(value).toBe('ok');
      else expect(error).toMatch(mode==='timeout'?/超时/:mode==='root-exit'?/退出/:/取消/);
      const pids = JSON.parse(fs.readFileSync(record,'utf8')) as number[];
      await vi.waitFor(()=>{for(const pid of pids) expect(()=>process.kill(pid,0)).toThrow();});
      expect(desktopWorkersBusy()).toBe(false);
      expect(sentinel.exitCode).toBeNull();
      expect(()=>process.kill(sentinel.pid!,0)).not.toThrow();
    } finally {
      resetDesktopWorkers(); sentinel.kill();
      fs.rmSync(dir,{recursive:true,force:true});
    }
  },35000);
