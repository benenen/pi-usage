/**
 * API key candidates that do NOT come from pi itself.
 *
 * index.ts asks pi first (`ctx.modelRegistry.getApiKeyForProvider`), which
 * covers auth.json and /login including OAuth refresh. This module only holds
 * what pi cannot supply:
 *   ~/.pi/keys/<id>         plain text, chmod 600
 *   env <PROVIDER>_API_KEY
 *
 * `authJsonKeys` reads pi's credential store directly. The extension does not
 * need it (the registry already answers), but `bun run preview` has no pi
 * runtime and would otherwise report "no key" for every auth.json-only login.
 *
 * Every candidate keeps its source label so preview can name the credential
 * that answered instead of just its position.
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** One credential candidate and where it came from. */
export interface KeyCandidate {
  key: string;
  /** e.g. "pi-auth:opencode-go", "auth.json:zai", "keys/go", "env:ZAI_API_KEY". */
  source: string;
}

/** Fields pi may store a credential in, in order of preference. */
const AUTH_KEY_FIELDS = ["key", "access", "access_token", "token"] as const;

function readJson(file: string): Record<string, unknown> | null {
  try {
    if (!existsSync(file)) return null;
    const data = JSON.parse(readFileSync(file, "utf8"));
    return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Credentials auth.json holds for the given pi provider ids. */
export function authJsonKeys(ids: string[]): KeyCandidate[] {
  const data = readJson(join(homedir(), ".pi", "agent", "auth.json"));
  if (!data) return [];
  const out: KeyCandidate[] = [];
  for (const id of [...new Set(ids)]) {
    const entry = data[id];
    if (!entry || typeof entry !== "object") continue;
    // First non-empty field wins: an empty "key" must not shadow a valid "access".
    for (const field of AUTH_KEY_FIELDS) {
      const value = (entry as Record<string, unknown>)[field];
      if (typeof value === "string" && value.trim()) {
        out.push({ key: value.trim(), source: `auth.json:${id}` });
        break;
      }
    }
  }
  return out;
}

function keyFileKey(id: string): KeyCandidate | null {
  try {
    const file = join(homedir(), ".pi", "keys", id);
    if (existsSync(file)) {
      const key = readFileSync(file, "utf8").trim();
      if (key) return { key, source: `keys/${id}` };
    }
  } catch {
    /* fall through */
  }
  return null;
}

function envKey(envVar: string): KeyCandidate | null {
  const key = process.env[envVar]?.trim();
  return key ? { key, source: `env:${envVar}` } : null;
}

/** De-duplicate by key, keeping the first (most authoritative) source. */
export function dedupeCandidates(list: (KeyCandidate | null)[]): KeyCandidate[] {
  const out: KeyCandidate[] = [];
  for (const candidate of list) {
    if (!candidate) continue;
    if (out.some((seen) => seen.key === candidate.key)) continue;
    out.push(candidate);
  }
  return out;
}

/** Fallbacks for one provider: key file, then env var. */
export function fallbackKeys(id: string, envVar: string): KeyCandidate[] {
  return dedupeCandidates([keyFileKey(id), envKey(envVar)]);
}
