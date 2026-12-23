import {useEffect, useState, type ReactNode} from "react";
import {useAppStore} from "../store";
import { balanceUiText } from "../balance-error";
import { desktopUiText, desktopUiFormat } from "../i18n";
import type {AnlasQuoteResult} from "../types";

export function StationPriceCard({quote,count,loading,retry,language,config,balance}:{config?:{action:"t2i"|"i2i";model:string;width:number;height:number;steps:number;refs:number;vibes:number};quote:AnlasQuoteResult|null;count:number;loading:boolean;retry:()=>void;language?:string;balance?:number}) {
  const priced = quote?.ok && quote.billingContext === "langbai-points" && quote.perRequestPoints !== undefined;
  const effectiveBalance = typeof balance === "number" ? balance : quote?.balance;
  const lowBalance = typeof effectiveBalance === "number" && (
    (priced && quote.perRequestPoints! > 0 && effectiveBalance < quote.perRequestPoints!) ||
    (effectiveBalance <= 0 && (!priced || quote.perRequestPoints! > 0))
  );
  const t = (key:string) => desktopUiText(language,key);
  const model = config?.model.replace(/^nai-diffusion-(\d+)(?:-(\d+))?-(full|curated)(-medium)?$/, (_,major,minor,kind,medium) =>
    `V${major}${minor ? "."+minor : ""} ${kind==="full" ? "Full" : "Curated"}${medium ? " · Medium" : ""}`);
  return <div className={`cost-row cost-card station-cost${lowBalance ? " cost-warn" : ""}`}>
    <div><span>{t("cost.previewTitle")}</span></div>
    <strong className="cost-primary" role="status">{priced ? desktopUiFormat(language,"relay.points",{amount:quote.amount}) : t(loading?"cost.loading":"relay.noPrice")}</strong>
    {priced && count > 1 && <small className="cost-balance">{desktopUiFormat(language,"relay.perImage",{amount:quote.perRequestPoints,count})}</small>}
    {lowBalance && <small className="cost-balance cost-warn-text" role="alert">{balanceUiText(language).stationLowBalanceHint(effectiveBalance)}</small>}
    {config && <details className="cost-balance station-cost-detail">
      <summary>{t("station.detail")}</summary>
      <dl>
        <dt>{t("settings.modelName")}</dt><dd title={config.model}>{model} · {t("station."+config.action)}</dd>
        <dt>{t("station.format")}</dt><dd>{config.width} × {config.height} · {desktopUiFormat(language,"station.steps",{n:config.steps})}</dd>
        {(config.refs>0 || config.vibes>0) && <><dt>{t("station.refs")}</dt><dd>{desktopUiFormat(language,"station.refCounts",{refs:config.refs,vibes:config.vibes})}</dd></>}
      </dl>
      <small>{t("station.syncNote")}</small>
    </details>}
    {!priced && !loading && <button type="button" className="btn btn-sm" onClick={retry}>{t("station.requote")}</button>}
  </div>;
}
export function RelayRetryRow({wait,runButton}:{runButton: ReactNode; wait: NonNullable<ReturnType<typeof useAppStore.getState>["relayWait"]>}) {
  const language = useAppStore(s=>s.settings?.language);
  const paused = useAppStore(s=>s.queuePaused);
  const [now,setNow] = useState(Date.now);
  useEffect(()=>{
    const update = () => { const n=Date.now(); setNow(n); if(n>=wait.until) clearInterval(timer); };
    const timer=setInterval(update,250); update(); return ()=>clearInterval(timer);
  },[wait]);
  const seconds = Math.max(0, Math.ceil((wait.until-now)/1000));
  const pad = (n:number) => String(n).padStart(2,"0");
  const time = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60];
  const countdown = (time[0] ? time : time.slice(1)).map(pad).join(":");
  return <div className="relay-retry-row">
    <div className="relay-clock-line"><span>{desktopUiText(language,seconds?"relay.timeLeft":"relay.timeEnded")}</span>
      <strong className="relay-clock" role="timer">{countdown}</strong></div>
    <span role="status">{desktopUiText(language,seconds?"relay.notSent":paused?"relay.resumeFirst":"relay.ready")}</span>
    <small>{desktopUiText(language,"station.manual")}</small>
    <div className="relay-generation-actions">{runButton}
      <button type="button" className={seconds>0 || paused ? "btn btn-secondary run-row-btn" : "btn btn-primary run-row-btn"} disabled={seconds>0 || paused} onClick={wait.retry}>{desktopUiText(language,"relay.retry")}</button>
    </div>
  </div>;
}
