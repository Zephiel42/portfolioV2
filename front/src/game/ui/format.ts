// Small formatting helpers for the game UI (no React, no three).

import type { Lang } from "../../i18n/translations";

const formatters = new Map<Lang, Intl.NumberFormat>();

/** Locale number format (FR uses a narrow no-break space as the thousands separator). */
export function fmtNum(n: number, lang: Lang): string {
    let f = formatters.get(lang);
    if (!f) {
        f = new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 0 });
        formatters.set(lang, f);
    }
    return f.format(Math.round(n));
}

/** mm:ss */
export function fmtTime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "{x}" interpolation. */
export function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}
