/** Shared fetch + formatting helpers. */

const TIMEOUT_MS = 10_000;

/**
 * Outcome of one HTTP call. Failures carry a reason and whether the key itself
 * was rejected, so callers can tell "bad credential" from "endpoint trouble".
 */
export type FetchResult =
  | { ok: true; body: any }
  | { ok: false; authFailed: boolean; reason: string };

/** One-line excerpt of a response body, for diagnostics. */
function brief(text: string): string {
  const s = text.replace(/\s+/g, " ").trim();
  return s.length > 100 ? `${s.slice(0, 100)}…` : s;
}

export async function getJson(url: string, key: string): Promise<FetchResult> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const reason =
      err instanceof Error && err.name === "TimeoutError"
        ? `timeout after ${TIMEOUT_MS / 1000}s`
        : `network error: ${(err as Error)?.message ?? String(err)}`;
    return { ok: false, authFailed: false, reason };
  }

  const text = await res.text().catch(() => "");
  if (!res.ok) {
    // 401 is a dead key. 403 is ambiguous — some hosts (Cloudflare in front of
    // opencode.ai) also 403 unusual clients — so treat it as key-shaped and let
    // a second candidate have a go rather than hiding the segment.
    return {
      ok: false,
      authFailed: res.status === 401 || res.status === 403,
      reason: `HTTP ${res.status}${text ? ` ${brief(text)}` : ""}`,
    };
  }

  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, authFailed: false, reason: `non-JSON response ${brief(text)}` };
  }
}

/** "reset 4h23m" style countdown, or null when missing/expired. */
export function fmtEta(resetAtMs?: number): string | null {
  if (typeof resetAtMs !== "number") return null;
  const ms = resetAtMs - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `reset ${h}h${m}m` : `reset ${m}m`;
}

export function pct(n: number | undefined): number | null {
  return typeof n === "number" ? Math.round(n) : null;
}
