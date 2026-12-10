/** Footer-line renderer shared by the extension and the preview scripts. */

import { fmtEta } from "./format.ts";
import type { ProviderView, Theme } from "./types.ts";

/** "5h 17% | wk 17% | reset 4h23m | lite" for one provider's view. */
export function renderView(theme: Theme, view: ProviderView): string {
  const dim = (s: string) => theme.fg("dim", s);
  const parts: string[] = [];

  for (const w of view.windows ?? []) {
    const color = w.percent >= 90 ? "error" : w.percent >= 70 ? "warning" : "success";
    parts.push(theme.fg(color, `${w.label} ${w.percent}%`));
  }

  const etas = (view.windows ?? []).map((w) => fmtEta(w.resetAt)).filter((e): e is string => !!e);
  if (etas.length > 0) parts.push(dim(etas[0]));

  if (view.note) parts.push(dim(view.note));

  return parts.join(dim(" | "));
}
