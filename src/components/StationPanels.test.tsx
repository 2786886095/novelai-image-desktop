import {expect,it,vi} from "vitest";
import {renderToStaticMarkup as render} from "react-dom/server";
import {RelayRetryRow,StationPriceCard} from "./StationPanels";
import {desktopUiText} from "../i18n";
import {visibleAnlasQuote} from "../anlas-billing";
it("renders the actual countdown and unlocks only manual retry at its deadline",()=>{
  const retry=vi.fn();vi.useFakeTimers();
  try {
    const wait={until:Date.now()+18000,retry};
    expect(render(<RelayRetryRow wait={wait} runButton={<button disabled>{desktopUiText("zh-CN","generate.run")}</button>}/>)).toMatch(/剩余等待时间.*?role="timer">00:18.*?<button[^>]*disabled=""[^>]*>重试<\/button>/);
    vi.advanceTimersByTime(1000);
    expect(render(<RelayRetryRow wait={wait} runButton={<button disabled>{desktopUiText("zh-CN","generate.run")}</button>}/>)).toContain('role="timer">00:17');
    vi.advanceTimersByTime(17000);
    const html=render(<RelayRetryRow wait={wait} runButton={<button disabled>{desktopUiText("zh-CN","generate.run")}</button>}/>);
    expect(html).toContain('class="btn btn-primary run-row-btn"');
    expect(html).toContain('role="timer">00:00');
    expect(html).toContain("现在可以手动重试");expect(html).toMatch(/class="relay-generation-actions"><button disabled="">生成<\/button><button(?![^>]*disabled)[^>]*>重试<\/button>/);
    expect(retry).not.toHaveBeenCalled();
  }finally{vi.useRealTimers();}
});
it("shows station units and never paints a stale or failed quote as a price",()=>{
  const quote={ok:true,billingContext:"langbai-points" as const,amount:430,perRequestPoints:215,message:"",accountId:"a"};
  const card=(q:typeof quote|null)=>render(<StationPriceCard config={{action:"t2i",model:"nai-diffusion-5-full",width:1024,height:1024,steps:28,refs:3,vibes:0}} quote={q} count={2} language="zh-CN" loading={false} retry={()=>{}}/>);
  expect(card(quote)).toContain("费用预览");
  expect(card(quote)).toContain("<summary>报价明细</summary>");
  expect(card(quote)).toContain("1024 × 1024 · 28 步");
  expect(card(quote)).toContain("精准 3 · 氛围 0");
  expect(card(quote)).toContain("V5 Full · 文生图");
  expect(card(quote)).toContain("nai.langbai.cc");
  expect(card(quote)).toContain('class="cost-primary"');
  expect(card(quote)).toContain("预计消耗 430 站内积分");expect(card(quote)).toContain("每张 215 积分 × 2 张");
  expect(card({...quote,amount:0,perRequestPoints:0})).toContain("预计消耗 0 站内积分");
  expect(visibleAnlasQuote({key:"old",quote},"new","a")).toBeNull();
  const html=card(null);expect(html).toContain("暂未取得报价");expect(html).toContain("重新询价");expect(html).not.toMatch(/Anlas|430|0 站内积分/);
});
