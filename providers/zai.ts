/**
 * ZAI / GLM Coding Plan — GET {base}/api/monitor/usage/quota/limit
 *
 * The endpoint ZCode's usage panel calls (found in ZCode.app's bundle).
 * Both open.bigmodel.cn and api.z.ai serve it and accept the same key.
 *
 * Response: { code: 200, data: { level, limits: [...] } } where each limit:
 *   { type, unit, number, usage, currentValue, remaining, percentage, nextResetTime }
 * Window length is (unit, number): unit 3 + number 5 = 5h, unit 6 = weekly.
 * An account without a coding plan answers { code: 500, msg: "当前用户不存在coding plan" };
 * that is an account problem, not a key problem.
 */

import { getJson, pct } from "../lib/format.ts";
import type { Provider, ProviderResult, WindowStat } from "../lib/types.ts";

const URLS = [
  "https://open.bigmodel.cn/api/monitor/usage/quota/limit",
  "https://api.z.ai/api/monitor/usage/quota/limit",
];

function windowLabel(l: { unit?: number; number?: number }): string | null {
  if (l.unit === 3 && l.number === 5) return "5h";
  if (l.unit === 6) return "wk";
  return null; // skip unknown window shapes
}

async function fetchZai(key: string): Promise<ProviderResult> {
  let reason = "no endpoint answered";

  for (const url of URLS) {
    const host = new URL(url).host;
    const res = await getJson(url, key);
    if (!res.ok) {
      reason = `${host}: ${res.reason}`;
      // Rejected key: stop here, the caller may have a better candidate.
      if (res.authFailed) return { view: null, authFailed: true, reason };
      continue; // host-specific trouble, try the other one
    }

    const data = res.body;
    const limits = data?.data?.limits;
    if (!Array.isArray(limits) || limits.length === 0) {
      // e.g. { code: 500, msg: "当前用户不存在coding plan" }
      reason = `${host}: ${data?.msg ?? "no limits in response"}`;
      continue;
    }

    const windows: WindowStat[] = [];
    for (const l of limits) {
      const label = windowLabel(l);
      const percent = pct(l?.percentage);
      if (!label || percent === null) continue;
      windows.push({ label, percent, resetAt: l.nextResetTime });
    }
    if (windows.length === 0) {
      reason = `${host}: no recognised window shape`;
      continue;
    }

    const level = typeof data.data.level === "string" ? data.data.level.trim() : "";
    return { view: { windows, note: level || undefined } };
  }

  return { view: null, reason };
}

export const zaiProvider: Provider = {
  id: "zai",
  // Global ("zai") and China ("zai-coding-cn") coding plans; both
  // endpoints serve the same usage API and accept the same key.
  piProviderIds: ["zai", "zai-coding-cn"],
  label: "glm",
  envVar: "ZAI_API_KEY",
  fetch: fetchZai,
};
