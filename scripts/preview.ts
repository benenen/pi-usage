/**
 * Render the footer line in a terminal without pi.
 * Exercises the exact same providers, key candidates, retry policy and
 * renderer as the extension, and explains every provider it had to skip.
 *
 * Without a pi runtime this reads ~/.pi/agent/auth.json directly for the
 * credentials ctx.modelRegistry would have supplied.
 */

import { localCandidates, queryProvider } from "../lib/query.ts";
import { renderView } from "../lib/render.ts";
import type { Provider, Theme } from "../lib/types.ts";
import { goProvider } from "../providers/go.ts";
import { zaiProvider } from "../providers/zai.ts";
import { deepseekProvider } from "../providers/deepseek.ts";

const PROVIDERS: Provider[] = [goProvider, zaiProvider, deepseekProvider];

/** No-op theme: the preview prints plain text. */
const noTheme: Theme = { fg: (_color: string, text: string) => text };

const segments: string[] = [];
// When run inside pi, only show the provider of the active session
// (mirrors the extension; omit PI_PROVIDER to preview every provider).
const activeProvider = process.env.PI_PROVIDER;

function checkedSources(p: Provider): string {
  return [`auth.json:${p.piProviderIds.join("|")}`, `keys/${p.id}`, `env:${p.envVar}`].join(", ");
}

for (const p of PROVIDERS) {
  if (activeProvider && !p.piProviderIds.includes(activeProvider)) continue;

  const keys = localCandidates(p);
  if (keys.length === 0) {
    console.error(`[skip] ${p.id}: no key (checked ${checkedSources(p)})`);
    continue;
  }

  const outcome = await queryProvider(p, keys);
  if (!outcome.view) {
    console.error(`[skip] ${p.id}: ${outcome.reason} (${keys.length} candidate key(s))`);
    continue;
  }

  console.error(`[ok]   ${p.id}: ${outcome.source}`);
  segments.push(`${p.label} ${renderView(noTheme, outcome.view)}`);
}

console.log(segments.length ? `☁ ${segments.join("  ·  ")}` : "(nothing to show)");
