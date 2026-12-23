const MAX_BALANCE_BODY_BYTES = 8192;
const MAX_SAFE_BALANCE_INT = Number.MAX_SAFE_INTEGER;

const HTML_START_PATTERN = /^\s*(?:<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>])/i;
const INSUFFICIENT_TEXT_PATTERN =
  /not\s+enough\s+anlas|insufficient\s+(?:balance|anlas|points?|credits?)|余额不足|积分不足|餘額不足|積分不足/i;

const REMAINING_KEYS = [
  "balance",
  "remaining",
  "remainingPoints",
  "remaining_points",
  "available",
  "availablePoints",
  "available_points",
  "currentBalance",
  "current_balance",
  "pointsLeft",
  "points_left",
  "anlas",
  "anlasBalance",
  "anlas_balance",
] as const;

const REQUIRED_KEYS = [
  "required",
  "requiredPoints",
  "required_points",
  "needed",
  "neededPoints",
  "needed_points",
  "cost",
  "price",
  "amount",
  "requiredAnlas",
  "required_anlas",
] as const;

export interface InsufficientBalanceInfo {
  isRelay: boolean;
  statusCode?: number;
  code?: string;
  remaining?: number;
  required?: number;
  message: string;
}

function safeNonNegativeInt(value: unknown): number | undefined {
  if (typeof value === "boolean" || value == null) return undefined;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || value > MAX_SAFE_BALANCE_INT) return undefined;
    const rounded = Math.round(value);
    return Math.abs(value - rounded) < 1e-6 ? rounded : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^\d{1,16}$/.test(trimmed)) return undefined;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractSafeNumber(
  records: Record<string, unknown>[],
  keys: readonly string[],
): number | undefined {
  for (const record of records) {
    for (const key of keys) {
      if (!(key in record)) continue;
      const parsed = safeNonNegativeInt(record[key]);
      if (parsed !== undefined) return parsed;
    }
  }
  return undefined;
}

function decodeBoundedText(rawBody: unknown): { text: string; object: Record<string, unknown> | null } {
  if (rawBody == null) return { text: "", object: null };
  if (typeof rawBody === "string") {
    const slice = rawBody.slice(0, MAX_BALANCE_BODY_BYTES).trim();
    return { text: slice, object: null };
  }
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(rawBody)) {
    const slice = rawBody.subarray(0, MAX_BALANCE_BODY_BYTES).toString("utf8").trim();
    return { text: slice, object: null };
  }
  if (rawBody instanceof ArrayBuffer) {
    const bytes = new Uint8Array(rawBody, 0, Math.min(rawBody.byteLength, MAX_BALANCE_BODY_BYTES));
    const slice = new TextDecoder("utf-8").decode(bytes).trim();
    return { text: slice, object: null };
  }
  if (ArrayBuffer.isView(rawBody)) {
    const bytes = new Uint8Array(
      rawBody.buffer,
      rawBody.byteOffset,
      Math.min(rawBody.byteLength, MAX_BALANCE_BODY_BYTES),
    );
    const slice = new TextDecoder("utf-8").decode(bytes).trim();
    return { text: slice, object: null };
  }
  const obj = asRecord(rawBody);
  if (obj) return { text: "", object: obj };
  return { text: "", object: null };
}

export function formatInsufficientBalanceMessage(options: {
  isRelay: boolean;
  remaining?: number;
  required?: number;
}): string {
  const base = options.isRelay
    ? "站内积分已耗尽/不足，未扣分，请前往中转站充值后再试"
    : "Anlas 余额不足，请补充后再试";
  const unit = options.isRelay ? "积分" : "Anlas";
  if (options.remaining !== undefined && options.required !== undefined) {
    return `${base}（当前剩余 ${options.remaining} ${unit}，本次需要 ${options.required} ${unit}）`;
  }
  if (options.remaining !== undefined) {
    return `${base}（当前剩余 ${options.remaining} ${unit}）`;
  }
  if (options.required !== undefined) {
    return `${base}（本次需要 ${options.required} ${unit}）`;
  }
  return base;
}

/**
 * Strictly classifies non-2xx balance/points exhaustion responses without
 * leaking raw upstream error prose, HTML pages, or credentials.
 */
export function detectInsufficientBalance(
  statusCode: number | undefined,
  rawBody: unknown,
  options: { isRelay: boolean },
): InsufficientBalanceInfo | null {
  if (statusCode !== undefined && statusCode >= 200 && statusCode < 300) {
    return null;
  }
  const { text, object: directObject } = decodeBoundedText(rawBody);
  const isHtml = Boolean(text && HTML_START_PATTERN.test(text));

  let parsedObject: Record<string, unknown> | null = directObject;
  if (!parsedObject && text && !isHtml) {
    try {
      parsedObject = asRecord(JSON.parse(text));
    } catch {
      parsedObject = null;
    }
  }

  let code: string | undefined;
  let remaining: number | undefined;
  let required: number | undefined;
  let matched = false;

  if (parsedObject) {
    const errorObj = asRecord(parsedObject.error);
    const dataObj = asRecord(parsedObject.data);
    const detailsObj = asRecord(parsedObject.details);
    const errorDetailsObj = asRecord(errorObj?.details);
    const rawCode = errorObj?.code ?? parsedObject.code;
    if (typeof rawCode === "string" && rawCode.trim()) {
      code = rawCode.trim().toUpperCase();
    }
    // Preserve station upstream capacity rejection contract (not user balance).
    if (code === "UPSTREAM_ANLAS_INSUFFICIENT") {
      return null;
    }
    const records = [parsedObject, errorObj, detailsObj, errorDetailsObj, dataObj].filter(
      (item): item is Record<string, unknown> => item !== null,
    );
    remaining = extractSafeNumber(records, REMAINING_KEYS);
    required = extractSafeNumber(records, REQUIRED_KEYS);

    if (code === "INSUFFICIENT_BALANCE") {
      matched = true;
    } else {
      const candidates = [
        errorObj?.message,
        parsedObject.message,
        parsedObject.detail,
        typeof parsedObject.error === "string" ? parsedObject.error : undefined,
      ];
      for (const candidate of candidates) {
        if (typeof candidate === "string" && INSUFFICIENT_TEXT_PATTERN.test(candidate)) {
          matched = true;
          break;
        }
      }
    }
  } else if (text && !isHtml && INSUFFICIENT_TEXT_PATTERN.test(text)) {
    matched = true;
  }

  if (statusCode === 402) {
    matched = true;
  }

  if (!matched) return null;

  return {
    isRelay: options.isRelay,
    ...(statusCode !== undefined ? { statusCode } : {}),
    ...(code ? { code } : {}),
    ...(remaining !== undefined ? { remaining } : {}),
    ...(required !== undefined ? { required } : {}),
    message: formatInsufficientBalanceMessage({
      isRelay: options.isRelay,
      remaining,
      required,
    }),
  };
}

export function isInsufficientBalanceResult(
  result?: {
    failureKind?: string;
    statusCode?: number;
    insufficientBalance?: boolean;
  } | null,
): boolean {
  if (!result) return false;
  return (
    result.insufficientBalance === true ||
    result.failureKind === "balance" ||
    result.statusCode === 402
  );
}

/** Returns a safe HTTPS origin for opening a relay's recharge page. */
export function safeRelayRechargeUrl(
  ...candidates: Array<string | null | undefined>
): string | undefined {
  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
        continue;
      }
      const host = parsed.hostname.toLowerCase();
      if (host === "novelai.net" || host.endsWith(".novelai.net")) continue;
      return parsed.origin;
    } catch {
      continue;
    }
  }
  return undefined;
}

export interface BalanceUiCopy {
  relayExhaustedTitle: string;
  officialExhaustedTitle: string;
  relayZeroTitle: string;
  officialZeroTitle: string;
  relayBelowQuoteTitle: string;
  officialBelowQuoteTitle: string;
  relayUnit: string;
  officialUnit: string;
  remainingLabel: string;
  requiredLabel: string;
  unknown: string;
  rechargeShort: string;
  rechargeRelay: string;
  accountSettings: string;
  refreshBalance: string;
  refreshing: string;
  dismissLabel: string;
  closeLabel: string;
  gotIt: string;
  proactiveBody: (balance: number, required: number | undefined, isRelay: boolean) => string;
  stationLowBalanceHint: (balance: number) => string;
}

const BALANCE_UI_COPY: Record<string, BalanceUiCopy> = {
  "zh-CN": {
    relayExhaustedTitle: "站内积分已耗尽（未扣分）",
    officialExhaustedTitle: "Anlas 余额不足",
    relayZeroTitle: "当前站内积分为 0",
    officialZeroTitle: "当前 Anlas 余额为 0",
    relayBelowQuoteTitle: "站内积分不足单次报价",
    officialBelowQuoteTitle: "Anlas 余额不足单次报价",
    relayUnit: "积分",
    officialUnit: "Anlas",
    remainingLabel: "当前剩余",
    requiredLabel: "本次需要",
    unknown: "未知",
    rechargeShort: "前往充值",
    rechargeRelay: "前往中转站充值",
    accountSettings: "账户设置",
    refreshBalance: "刷新余额",
    refreshing: "刷新中…",
    dismissLabel: "关闭余额提示",
    closeLabel: "关闭",
    gotIt: "知道了",
    proactiveBody: (balance, required, isRelay) => {
      const unit = isRelay ? "积分" : "Anlas";
      const tail = isRelay ? "请先前往中转站充值后再试。" : "请先补充 Anlas 后再试。";
      return required !== undefined && required > 0
        ? `当前剩余 ${balance} ${unit}，本次单张需 ${required} ${unit}，${tail}`
        : `当前剩余 ${balance} ${unit}，${tail}`;
    },
    stationLowBalanceHint: (balance) =>
      `当前剩余 ${balance} 积分，不足以完成单次生成，请前往中转站充值后再试`,
  },
  "zh-TW": {
    relayExhaustedTitle: "站內點數已用完（未扣點）",
    officialExhaustedTitle: "Anlas 餘額不足",
    relayZeroTitle: "目前站內點數為 0",
    officialZeroTitle: "目前 Anlas 餘額為 0",
    relayBelowQuoteTitle: "站內點數低於單次報價",
    officialBelowQuoteTitle: "Anlas 餘額低於單次報價",
    relayUnit: "點數",
    officialUnit: "Anlas",
    remainingLabel: "目前剩餘",
    requiredLabel: "本次需要",
    unknown: "未知",
    rechargeShort: "前往儲值",
    rechargeRelay: "前往中轉站儲值",
    accountSettings: "帳戶設定",
    refreshBalance: "重新整理餘額",
    refreshing: "重新整理中…",
    dismissLabel: "關閉餘額提示",
    closeLabel: "關閉",
    gotIt: "知道了",
    proactiveBody: (balance, required, isRelay) => {
      const unit = isRelay ? "點數" : "Anlas";
      const tail = isRelay ? "請先前往中轉站儲值後再試。" : "請先補充 Anlas 後再試。";
      return required !== undefined && required > 0
        ? `目前剩餘 ${balance} ${unit}，本次單張需 ${required} ${unit}，${tail}`
        : `目前剩餘 ${balance} ${unit}，${tail}`;
    },
    stationLowBalanceHint: (balance) =>
      `目前剩餘 ${balance} 點數，不足以完成單次生成，請前往中轉站儲值後再試`,
  },
  "en-US": {
    relayExhaustedTitle: "Relay points depleted (not charged)",
    officialExhaustedTitle: "Insufficient Anlas balance",
    relayZeroTitle: "Relay balance is 0",
    officialZeroTitle: "Anlas balance is 0",
    relayBelowQuoteTitle: "Relay points below single-image quote",
    officialBelowQuoteTitle: "Anlas balance below single-image quote",
    relayUnit: "pts",
    officialUnit: "Anlas",
    remainingLabel: "Remaining",
    requiredLabel: "Required",
    unknown: "Unknown",
    rechargeShort: "Top up",
    rechargeRelay: "Open relay top-up",
    accountSettings: "Accounts",
    refreshBalance: "Refresh",
    refreshing: "Refreshing…",
    dismissLabel: "Dismiss balance notice",
    closeLabel: "Close",
    gotIt: "Got it",
    proactiveBody: (balance, required, isRelay) => {
      const unit = isRelay ? "pts" : "Anlas";
      const tail = isRelay ? "Please top up on the relay site first." : "Please add Anlas before retrying.";
      return required !== undefined && required > 0
        ? `Remaining ${balance} ${unit}; single generation needs ${required} ${unit}. ${tail}`
        : `Remaining ${balance} ${unit}. ${tail}`;
    },
    stationLowBalanceHint: (balance) =>
      `Remaining ${balance} pts is not enough for a single generation. Please top up on the relay site.`,
  },
  "ja-JP": {
    relayExhaustedTitle: "サイト内ポイントが不足しています（未消費）",
    officialExhaustedTitle: "Anlas 残高が不足しています",
    relayZeroTitle: "現在のポイント残高は 0 です",
    officialZeroTitle: "現在の Anlas 残高は 0 です",
    relayBelowQuoteTitle: "ポイント残高が1回の見積もりを下回っています",
    officialBelowQuoteTitle: "Anlas 残高が1回の見積もりを下回っています",
    relayUnit: "pt",
    officialUnit: "Anlas",
    remainingLabel: "現在の残高",
    requiredLabel: "必要数",
    unknown: "不明",
    rechargeShort: "チャージ",
    rechargeRelay: "中継サイトでチャージ",
    accountSettings: "アカウント設定",
    refreshBalance: "残高を更新",
    refreshing: "更新中…",
    dismissLabel: "残高通知を閉じる",
    closeLabel: "閉じる",
    gotIt: "了解",
    proactiveBody: (balance, required, isRelay) => {
      const unit = isRelay ? "pt" : "Anlas";
      const tail = isRelay ? "中継サイトでチャージしてから再試行してください。" : "Anlas を補充してから再試行してください。";
      return required !== undefined && required > 0
        ? `現在の残高 ${balance} ${unit}（1回あたり ${required} ${unit} 必要）。${tail}`
        : `現在の残高 ${balance} ${unit}。${tail}`;
    },
    stationLowBalanceHint: (balance) =>
      `現在の残高 ${balance} pt では生成できません。中継サイトでチャージしてください。`,
  },
  "ko-KR": {
    relayExhaustedTitle: "사이트 포인트가 소진되었습니다(미차감)",
    officialExhaustedTitle: "Anlas 잔액이 부족합니다",
    relayZeroTitle: "현재 포인트 잔액이 0입니다",
    officialZeroTitle: "현재 Anlas 잔액이 0입니다",
    relayBelowQuoteTitle: "포인트 잔액이 1회 견적보다 적습니다",
    officialBelowQuoteTitle: "Anlas 잔액이 1회 견적보다 적습니다",
    relayUnit: "포인트",
    officialUnit: "Anlas",
    remainingLabel: "현재 잔액",
    requiredLabel: "필요 수량",
    unknown: "알 수 없음",
    rechargeShort: "충전하기",
    rechargeRelay: "중계 사이트에서 충전",
    accountSettings: "계정 설정",
    refreshBalance: "잔액 새로고침",
    refreshing: "새로고침 중…",
    dismissLabel: "잔액 알림 닫기",
    closeLabel: "닫기",
    gotIt: "확인",
    proactiveBody: (balance, required, isRelay) => {
      const unit = isRelay ? "포인트" : "Anlas";
      const tail = isRelay ? "중계 사이트에서 충전 후 다시 시도하세요." : "Anlas를 충전한 후 다시 시도하세요.";
      return required !== undefined && required > 0
        ? `현재 잔액 ${balance} ${unit}, 1회 생성에 ${required} ${unit} 필요. ${tail}`
        : `현재 잔액 ${balance} ${unit}. ${tail}`;
    },
    stationLowBalanceHint: (balance) =>
      `현재 잔액 ${balance} 포인트로 생성할 수 없습니다. 중계 사이트에서 충전 후 다시 시도하세요.`,
  },
};

export function balanceUiText(language?: string): BalanceUiCopy {
  if (!language) return BALANCE_UI_COPY["zh-CN"];
  return BALANCE_UI_COPY[language] ?? BALANCE_UI_COPY["zh-CN"];
}
