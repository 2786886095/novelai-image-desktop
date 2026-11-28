import {it,expect} from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';
import React from 'react';

// Run the actual card effect with a controlled IPC boundary and deterministic timer.
it.each([true,false])('refreshes an unchanged draft only for station accounts (%s)',async station=>{
const source=fs.readFileSync(new URL('./App.tsx',import.meta.url),'utf8'), ast=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='FeatureCostCard')!;
const js=ts.transpileModule(decl.getText(ast),{compilerOptions:{jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022}}).outputText;
type Tick=()=>void;
let interval:Tick|undefined, initial!:Tick, cleanup!:Tick,price=35,calls=0;
const shown:(number|string)[]=[];
const win=Object.assign(new EventTarget(),{naiDesktop:{quoteAnlas:async()=>{calls++;if(price<0)throw Error('unavailable');return {ok:true,amount:price,accountId:'a'}}},setTimeout:(fn:Tick)=>(initial=fn,1),setInterval:(fn:Tick)=>(interval=fn,2),clearTimeout(){},clearInterval(){}});
const doc=Object.assign(new EventTarget(),{visibilityState:'visible',hidden:false});
const st={account:{accountId:'a',hasToken:true},settings:{naiPointsAccount:station},params:{width:832,height:1216,model:'nai-diffusion-5-full',steps:28},i2iParams:{},batchCount:1,vibeImages:[],preciseReferences:[]};
const globals={React,useAppStore:(fn:(s:typeof st)=>unknown)=>fn(st),useState:(v:unknown)=>[v,(value:{quote?:{amount?:number}}|null)=>{if(value?.quote)shown.push(value.quote.amount ?? 'unavailable')}],useCallback:(fn:unknown)=>fn,useEffect:(fn:()=>Tick)=>{cleanup=fn()},anlasBillingDisplay:()=>({}),estimateOpusUsagePercent:()=>null,isNAIV5Model:()=>false,clsx:()=>"",desktopUiText:()=>"",desktopUiFormat:()=>"",visibleAnlasQuote:()=>null,effectiveNAIEffortParams:(p:unknown)=>p,StationPriceCard:()=>null,window:win,document:doc};
const render=new Function(...Object.keys(globals),js+';return FeatureCostCard;')(...Object.values(globals));

 render({feature:'generate'}); initial(); await new Promise<void>(resolve=>setImmediate(resolve));
 expect(shown).toEqual([35]);
 price=49;
 if (station) {
   doc.visibilityState='hidden'; interval!(); expect(calls).toBe(1);
   doc.visibilityState='visible'; interval!(); interval!(); await new Promise<void>(resolve=>setImmediate(resolve));
   expect(shown).toEqual([35,49]); expect(calls).toBe(2);
   price=-1; interval!(); await new Promise<void>(resolve=>setImmediate(resolve));
   expect(shown[shown.length-1]).toBe('unavailable');
   price=0; interval!(); await new Promise<void>(resolve=>setImmediate(resolve)); expect(shown[shown.length-1]).toBe(0);
 } else { expect(interval).toBeUndefined(); }
 cleanup();
});
