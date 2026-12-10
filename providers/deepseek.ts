/** DeepSeek — GET https://api.deepseek.com/user/balance (pay-as-you-go) */

import { getJson } from "../lib/format.ts";
import type { Provider, ProviderResult } from "../lib/types.ts";

const URL_DS_BALANCE = "https://api.deepseek.com/user/balance";

async function fetchDeepseek(key: string): Promise<ProviderResult> {
  const res = await getJson(URL_DS_BALANCE, key);
  if (!res.ok) return { view: null, authFailed: res.authFailed, reason: res.reason };

  const info = res.body?.balance_infos?.[0];
  if (!info) return { view: null, reason: "no balance_infos in response" };

  const total = parseFloat(info.total_balance);
  if (Number.isNaN(total)) return { view: null, reason: `unparseable total_balance: ${info.total_balance}` };

  const symbol = info.currency === "CNY" ? "¥" : `${info.currency} `;
  return { view: { note: `${symbol}${total.toFixed(2)}` } };
}

export const deepseekProvider: Provider = {
  id: "deepseek",
  piProviderIds: ["deepseek"],
  label: "ds",
  envVar: "DEEPSEEK_API_KEY",
  fetch: fetchDeepseek,
};
