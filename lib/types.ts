/** Shared types for usage providers. */

/** Themed UI surface handed to providers for rendering. */
export interface Theme {
  fg(color: string, text: string): string;
}

/** One usage window (e.g. 5h / weekly / monthly). */
export interface WindowStat {
  label: string;
  /** Used percent, 0-100. */
  percent: number;
  /** Epoch ms when this window resets, if the API reports it. */
  resetAt?: number;
}

/** What a provider renders into the footer line, minus its label. */
export interface ProviderView {
  windows?: WindowStat[];
  /** Extra trailing note (plan level, currency balance, …). */
  note?: string;
}

/** Outcome of one usage call: a view, or why there is none. */
export interface ProviderResult {
  view: ProviderView | null;
  /**
   * True only when the endpoint rejected the key itself (401, expired key).
   * Another candidate key may then answer; every other failure cannot be fixed
   * by switching keys.
   */
  authFailed?: boolean;
  /** One line explaining a null `view`; surfaced by `bun run preview`. */
  reason?: string;
}

export interface Provider {
  /** Short id, also used for ~/.pi/keys/<id> key lookup. */
  id: string;
  /** pi provider ids of the active session (ctx.model.provider). */
  piProviderIds: string[];
  /** Label shown in the footer line. */
  label: string;
  /** Env var checked for the API key. */
  envVar: string;
  /** Fetch usage and report either a view or a diagnosed failure. */
  fetch(key: string): Promise<ProviderResult>;
}
