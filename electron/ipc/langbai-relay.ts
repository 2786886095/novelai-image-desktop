/** Never trust a substring, another port, or an unbound legacy endpoint. */
export function isLangbaiRelay(account?: {method: string; imageBaseUrl?: string; relayProtocol?: string}, url = account?.imageBaseUrl) {
  if (account?.method !== "relay" || account.relayProtocol === "openai-images" || !url) return false;
  try { return new URL(url).origin === "https://nai.langbai.cc" && new URL(account.imageBaseUrl!).origin === "https://nai.langbai.cc"; } catch { return false; }
}

export function preSubmissionDelay(status: number, header: unknown, raw: unknown) {
  if (status !== 429 && status !== 503 || typeof header !== "string" || !/^\d+$/.test(header)) return;
  const seconds = Number(header);
  if (!Number.isSafeInteger(seconds * 1000 + Date.now())) return;
  try {
    const body = Buffer.isBuffer(raw) ? raw.toString("utf8") : raw instanceof ArrayBuffer ? Buffer.from(raw).toString("utf8") : raw;
    const parsed = typeof body === "string" ? JSON.parse(body) : body;
    const code = parsed?.error?.code;
    if (status === 429 ? code === "QUEUE_FULL" || code === "QUEUE_TIMEOUT" : code === "UPSTREAM_ANLAS_INSUFFICIENT") return seconds;
  } catch { /* Non-JSON, truncated, or ambiguous responses are ordinary failures. */ }
}
