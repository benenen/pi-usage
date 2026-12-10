/**
 * Candidate-key resolution + retry policy, shared by the extension and
 * `bun run preview`.
 */

import { authJsonKeys, dedupeCandidates, fallbackKeys } from "./keys.ts";
import type { KeyCandidate } from "./keys.ts";
import type { Provider, ProviderResult, ProviderView } from "./types.ts";

/** The part of ctx.modelRegistry used for key resolution. */
export interface KeyRegistry {
  getApiKeyForProvider(provider: string): Promise<string | undefined>;
}

/** Every candidate for a provider: pi's own auth first, then file/env. */
export async function resolveCandidates(
  p: Provider,
  registry?: KeyRegistry,
): Promise<KeyCandidate[]> {
  const fromPi: KeyCandidate[] = [];
  if (registry) {
    for (const pid of p.piProviderIds) {
      try {
        const key = await registry.getApiKeyForProvider(pid);
        if (key?.trim()) fromPi.push({ key: key.trim(), source: `pi-auth:${pid}` });
      } catch {
        /* try the next pi provider id */
      }
    }
  }
  return dedupeCandidates([...fromPi, ...fallbackKeys(p.id, p.envVar)]);
}

/**
 * Candidates without a pi runtime — `bun run preview`. Reads auth.json
 * directly, which is what the registry would have answered.
 */
export function localCandidates(p: Provider): KeyCandidate[] {
  return dedupeCandidates([...authJsonKeys(p.piProviderIds), ...fallbackKeys(p.id, p.envVar)]);
}

export interface QueryOutcome {
  view: ProviderView | null;
  /** Candidate that answered, when a view came back. */
  key?: string;
  /** Source label of the candidate that answered. */
  source?: string;
  /** Why nothing rendered — one line, already attributed to a source. */
  reason?: string;
}

/**
 * Ask one provider for its usage, trying candidate keys in order.
 *
 * A rejected key moves on to the next candidate; every other failure (endpoint
 * down, account without a plan, unparseable payload) stops the chain, because
 * a different key cannot fix it.
 *
 * `preferredKey` is the candidate that answered last time — trying it first
 * skips dead credentials sitting above it in the chain.
 */
export async function queryProvider(
  p: Provider,
  keys: KeyCandidate[],
  preferredKey?: string,
): Promise<QueryOutcome> {
  const ordered = preferredKey
    ? [...keys.filter((c) => c.key === preferredKey), ...keys.filter((c) => c.key !== preferredKey)]
    : keys;

  let reason = "no candidate key";
  for (const candidate of ordered) {
    let result: ProviderResult;
    try {
      result = await p.fetch(candidate.key);
    } catch (err) {
      result = { view: null, reason: `threw: ${(err as Error)?.message ?? String(err)}` };
    }
    if (result.view) return { view: result.view, key: candidate.key, source: candidate.source };
    reason = `${candidate.source}: ${result.reason ?? "no view"}`;
    if (!result.authFailed) return { view: null, reason };
  }
  return { view: null, reason };
}
