/**
 * pi-usage — per-provider plan usage on the last line of the pi footer.
 *
 * Renders one segment for the provider backing the current session, e.g.:
 *   ☁ go 5h 0% | wk 10% | mo 5% | reset 4h40m
 *
 * Only the provider matching ctx.model.provider is fetched; with a GLM
 * session the segment shows glm 5h 17% | reset 4h23m | lite instead.
 *
 * The segment always sits on the LAST footer line: pi merges every extension's
 * ctx.ui.setStatus() text into one line, so owning the bottom line means taking
 * the whole footer over with ctx.ui.setFooter() (see lib/footer.ts, which
 * rebuilds the built-in pwd/stats/model lines above it). In run modes without a
 * footer the segment falls back to the plain status line.
 *
 * Each segment is colored by its most urgent window:
 *   >=90% error, >=70% warning, otherwise success. Windows refresh
 *   every 5 minutes and after every turn. A provider that fails or
 *   has no key is skipped silently; with nothing to show the line is hidden.
 *   `bun run preview` prints which key answered, or why a provider was skipped.
 *
 * Key resolution per provider, tried in order until one answers:
 *   1. pi's own resolved auth for the session provider
 *      (ctx.modelRegistry.getApiKeyForProvider — auth.json / /login)
 *   2. ~/.pi/keys/<id>          (plain text, chmod 600)
 *   3. env <PROVIDER>_API_KEY
 *
 * A rejected key (401/403) falls through to the next candidate; any other
 * failure stops the chain, because another key cannot fix it.
 */

import type { ExtensionAPI, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { createFooter } from "./lib/footer.ts";
import { queryProvider, resolveCandidates } from "./lib/query.ts";
import type { KeyRegistry } from "./lib/query.ts";
import { renderView } from "./lib/render.ts";
import type { Provider, ProviderView, Theme } from "./lib/types.ts";
import { goProvider } from "./providers/go.ts";
import { zaiProvider } from "./providers/zai.ts";
import { deepseekProvider } from "./providers/deepseek.ts";

const REFRESH_MS = 5 * 60 * 1000;
const STATUS_ID = "pi-usage";

const PROVIDERS: Provider[] = [goProvider, zaiProvider, deepseekProvider];

/** One provider's rendered segment: its label plus what the endpoint reported. */
interface Segment {
  label: string;
  view: ProviderView;
}

/** Candidate that answered last, per provider id — tried first next refresh. */
const preferredKeys = new Map<string, string>();

/** `☁ go 5h 1% | wk 10% | reset 3h56m`, or undefined when nothing to show. */
function renderUsageLine(theme: Theme, segments: readonly Segment[]): string | undefined {
  if (segments.length === 0) return undefined;
  const dim = (s: string) => theme.fg("dim", s);
  const rendered = segments.map((s) => theme.fg("accent", s.label) + dim(" ") + renderView(theme, s.view));
  return dim("☁ ") + rendered.join(dim("  ·  "));
}

/** Fetch one segment per provider backing the current session. */
async function collectSegments(activeProvider?: string, registry?: KeyRegistry): Promise<Segment[]> {
  const segments: Segment[] = [];

  for (const p of PROVIDERS) {
    // Only show the provider backing the current session.
    if (activeProvider && !p.piProviderIds.includes(activeProvider)) continue;

    const keys = await resolveCandidates(p, registry);
    if (keys.length === 0) continue;

    const outcome = await queryProvider(p, keys, preferredKeys.get(p.id));
    if (!outcome.view || !outcome.key) {
      preferredKeys.delete(p.id);
      continue;
    }
    preferredKeys.set(p.id, outcome.key);
    segments.push({ label: p.label, view: outcome.view });
  }

  return segments;
}

export default function (pi: ExtensionAPI) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let activeProvider: string | undefined;
  let registry: KeyRegistry | undefined;
  let segments: Segment[] = [];
  /** Set while a custom footer renders the segment itself. */
  let requestRender: (() => void) | undefined;

  async function refresh(ui: ExtensionUIContext) {
    segments = await collectSegments(activeProvider, registry);
    if (requestRender) requestRender();
    // Without the custom footer (rpc/json/print modes) keep the status entry.
    else ui.setStatus(STATUS_ID, renderUsageLine(ui.theme, segments));
  }

  function startTimer(ui: ExtensionUIContext) {
    if (timer) clearInterval(timer);
    timer = setInterval(() => refresh(ui), REFRESH_MS);
  }

  pi.on("session_start", async (_event, ctx) => {
    activeProvider = ctx.model?.provider;
    registry = ctx.modelRegistry;

    // The footer owns the last line, so the segment moves there instead of into
    // the shared status line — pi-usage renders it itself in that case.
    if (ctx.mode === "tui" && ctx.ui.setFooter) {
      ctx.ui.setStatus(STATUS_ID, undefined);
      ctx.ui.setFooter((tui, theme, footerData) => {
        requestRender = () => tui.requestRender();
        return createFooter({
          ctx,
          theme,
          footerData,
          tui,
          width: { width: visibleWidth, truncate: truncateToWidth },
          usageLine: () => renderUsageLine(theme, segments),
          onDispose: () => {
            requestRender = undefined;
          },
        });
      });
    }

    await refresh(ctx.ui);
    startTimer(ctx.ui);
  });

  pi.on("turn_end", async (_event, ctx) => {
    await refresh(ctx.ui);
  });

  pi.on("model_select", async (event, ctx) => {
    activeProvider = event.model?.provider;
    registry = ctx.modelRegistry;
    await refresh(ctx.ui);
    startTimer(ctx.ui);
  });

  pi.on("session_shutdown", async () => {
    if (timer) clearInterval(timer);
    timer = null;
    requestRender = undefined;
  });
}
