// Small formatting helpers for the Voyage UI (no React, no three: vitest-tested).

import type { Lang } from "../../i18n/translations";

const numbers = new Map<Lang, Intl.NumberFormat>();
const percents = new Map<Lang, Intl.NumberFormat>();

const locale = (lang: Lang): string => (lang === "fr" ? "fr-FR" : "en-US");

/** Locale number format (FR uses a narrow no-break space as the thousands separator). */
export function fmtNum(n: number, lang: Lang): string {
    let f = numbers.get(lang);
    if (!f) {
        f = new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 0 });
        numbers.set(lang, f);
    }
    return f.format(Math.round(Number.isFinite(n) ? n : 0));
}

/**
 * Progress 0..1 as a whole percentage, rounded DOWN (a ship lost at 99.6 % did not make it to
 * 100 %). Locale spacing: "64%" in English, "64 %" (no-break space) in French.
 */
export function fmtPercent(k: number, lang: Lang): string {
    let f = percents.get(lang);
    if (!f) {
        f = new Intl.NumberFormat(locale(lang), { style: "percent", maximumFractionDigits: 0 });
        percents.set(lang, f);
    }
    const v = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 0;
    return f.format(Math.floor(v * 100 + 1e-9) / 100);
}

/** m:ss */
export function fmtTime(seconds: number): string {
    const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "{x}" interpolation (unknown placeholders are left as they are). */
export function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}

/** "Sector 3 · Asteroid belt" (index is 0-based). */
export function sectorTitle(template: string, index: number, name: string): string {
    return `${fill(template, { n: index + 1 })} · ${name}`;
}

/** SVG ring of radius r showing `frac` (0..1) left: [dasharray, dashoffset]. */
export function ringDash(frac: number, r: number): [number, number] {
    const c = 2 * Math.PI * r;
    const k = Number.isFinite(frac) ? Math.min(1, Math.max(0, frac)) : 0;
    return [c, c * (1 - k)];
}

/** Crystal counter: "128 / 342" (locale digits). */
export function fmtCount(n: number, total: number, lang: Lang): string {
    return `${fmtNum(n, lang)} / ${fmtNum(total, lang)}`;
}

/** "{n} of 3 stars", in the singular for one star (the French plural otherwise reads "1 étoiles"). */
export function starsText(g: { stars: string; starsOne: string }, n: number): string {
    return n === 1 ? g.starsOne : fill(g.stars, { n });
}
