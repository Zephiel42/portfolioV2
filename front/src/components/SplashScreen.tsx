// /welcome landing page: a calm identity block (diamond avatar, name, role, school, three focus
// tags, Enter) and, at the bottom, one compact card per focus area. Everything fits on one screen:
// holding a card shows its full explanation full screen until released; a tap / click / Enter
// (or a tag) opens the same view as a dialog that stays open, with the "read more" links.
// SSR-safe: nothing reads `window` during render, so the prerendered HTML matches the first client render.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLang } from "../context/LangContext";
import type { WelcomeDomain, WelcomeDomainId } from "../i18n/translations";
import { tokens } from "./ui/styles";

interface Props {
    onEnter: () => void;
    /** Rendered first inside the page (before the content in tab order) and fades out with it. */
    topRight?: ReactNode;
}

/** Per-area hue: the tag dot, the card icon and the card's highlight share it. */
const HUE: Record<WelcomeDomainId, string> = {
    infra:   "#60a5fa",
    secperf: "#a78bfa",
    ai:      "#22d3ee",
};

/** A press longer than this is a "hold" (peek until release); shorter is a tap (dialog stays open). */
const HOLD_MS = 240;

const iconProps = (size: number) => ({
    width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true,
});

function Icon({ id, size = 18 }: { id: WelcomeDomainId; size?: number }) {
    const p = iconProps(size);
    if (id === "infra") {
        // Server stack
        return (
            <svg {...p}>
                <rect x="3" y="4" width="18" height="7" rx="2" />
                <rect x="3" y="13" width="18" height="7" rx="2" />
                <path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6" />
            </svg>
        );
    }
    if (id === "secperf") {
        // Shield with a speed tick
        return (
            <svg {...p}>
                <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />
                <path d="M13 8l-3 5h4l-3 4" />
            </svg>
        );
    }
    // Spark
    return (
        <svg {...p}>
            <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
            <path d="M12 8.5l1.2 2.3 2.3 1.2-2.3 1.2L12 15.5l-1.2-2.3L8.5 12l2.3-1.2z" />
        </svg>
    );
}

const CSS = `
.wl-root {
    position: fixed; inset: 0; z-index: 1000;
    /* Designed to fit one screen; scrolling only kicks in on extreme sizes so nothing is cut off. */
    overflow-y: auto; overflow-x: hidden;
    background:
        radial-gradient(ellipse 70% 55% at 50% 0%, rgba(59,130,246,0.16), transparent 70%),
        radial-gradient(ellipse at 50% 40%, #0d0d2e 0%, #060612 72%);
    background-color: #060612;
    color: ${tokens.ink};
    font-family: ${tokens.font};
    transition: opacity .35s ease;
}
.wl-root.wl-exit { opacity: 0; pointer-events: none; }
.wl-main {
    min-height: 100%;
    display: flex; flex-direction: column; align-items: center;
    padding: calc(28px + env(safe-area-inset-top, 0px)) 16px calc(20px + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
}

/* Identity */
.wl-hero {
    flex: 1 0 auto;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center;
    padding: 0 0 20px;
    animation: wl-up .6s ease both;
}
.wl-avatar {
    width: 70px; height: 70px; margin: 10px 0 22px;
    transform: rotate(45deg); overflow: hidden; position: relative;
    border-radius: 12px;
    border: 1.5px solid ${tokens.accent};
    background: #0b1030;
    box-shadow: 0 0 0 6px rgba(59,130,246,0.08), 0 0 32px rgba(59,130,246,0.45);
}
.wl-avatar img {
    position: absolute; left: -21%; top: -21%; width: 142%; height: 142%;
    object-fit: cover; transform: rotate(-45deg);
}
.wl-name {
    margin: 0; color: #fff;
    font-size: clamp(28px, 4.2vw, 40px); font-weight: 700; letter-spacing: .5px; line-height: 1.15;
}
.wl-role {
    margin: 10px 0 0; color: ${tokens.accentSoft};
    font-size: 12px; font-weight: 700; letter-spacing: 3.5px; text-transform: uppercase;
}
.wl-school { margin: 8px 0 0; color: #aab6d6; font-size: 14px; line-height: 1.5; text-wrap: balance; }
.wl-school-short { display: none; }

.wl-tags {
    list-style: none; margin: 18px 0 0; padding: 0;
    display: flex; flex-wrap: wrap; justify-content: center; gap: 8px;
}
.wl-tag {
    display: inline-flex; align-items: center; gap: 8px;
    min-height: 34px; padding: 0 14px;
    border-radius: 999px;
    border: 1px solid rgba(138,184,255,0.28);
    background: rgba(59,130,246,0.08);
    color: #dbe5ff; font: inherit; font-size: 13px; font-weight: 600; letter-spacing: .3px;
    cursor: pointer;
    transition: background .15s, border-color .15s;
}
.wl-tag:hover { background: rgba(59,130,246,0.18); border-color: rgba(138,184,255,0.55); }
.wl-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }

.wl-enter {
    margin-top: 24px;
    display: inline-flex; align-items: center; gap: 10px;
    padding: 0 34px; height: 50px;
    border: none; border-radius: 999px;
    background: #2563eb; color: #fff;
    font: inherit; font-size: 14px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase;
    cursor: pointer;
    box-shadow: 0 8px 28px rgba(37,99,235,0.35), inset 0 1px 0 rgba(255,255,255,0.15);
    transition: background .15s, box-shadow .2s, transform .15s;
}
.wl-enter:hover { background: #1d4ed8; box-shadow: 0 10px 36px rgba(37,99,235,0.55), inset 0 1px 0 rgba(255,255,255,0.15); }
.wl-enter:active { transform: translateY(1px); }
.wl-enter svg { transition: transform .15s; }
.wl-enter:hover svg { transform: translateX(3px); }

/* Compact cards */
.wl-areas { width: min(1120px, 100%); animation: wl-up .6s .15s ease both; }
.wl-areas-title {
    display: flex; align-items: center; gap: 14px;
    margin: 0 0 12px; color: #aab6d6;
    font-size: 12px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase;
}
.wl-areas-title::before, .wl-areas-title::after {
    content: ""; flex: 1; height: 1px; background: ${tokens.line};
}
.wl-grid {
    list-style: none; margin: 0; padding: 0;
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px;
}
.wl-card {
    width: 100%; height: 100%; box-sizing: border-box;
    display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
    padding: 16px 18px 14px;
    border-radius: 14px;
    border: 1px solid ${tokens.line};
    background: linear-gradient(180deg, rgba(16,20,50,0.78), rgba(8,10,26,0.78));
    box-shadow: 0 8px 28px rgba(0,0,0,0.35);
    color: inherit; font: inherit; text-align: left;
    cursor: pointer;
    /* Long-press must not select text, open the iOS callout or start a browser gesture. */
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    touch-action: none;
    transition: border-color .2s, box-shadow .2s, transform .2s;
}
.wl-card:hover { border-color: color-mix(in srgb, var(--hue) 55%, transparent); }
.wl-card.wl-pressing { transform: scale(.98); border-color: var(--hue); }
.wl-card-head { display: flex; align-items: center; gap: 10px; }
.wl-icon {
    width: 32px; height: 32px; border-radius: 9px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    color: var(--hue);
    background: color-mix(in srgb, var(--hue) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--hue) 35%, transparent);
}
.wl-card-title { color: #fff; font-size: 16px; font-weight: 700; line-height: 1.3; text-wrap: balance; }
.wl-card-hook { color: #c9d3ee; font-size: 13.5px; line-height: 1.5; text-wrap: pretty; }
.wl-card-hint {
    margin-top: auto; padding-top: 2px;
    display: inline-flex; align-items: center; gap: 6px;
    color: #8f9bbd; font-size: 11.5px; font-weight: 600; letter-spacing: .4px;
}
.wl-card-hint svg { color: var(--hue); }

/* Full-screen view */
.wl-sheet-backdrop {
    position: fixed; inset: 0; z-index: 1002;
    display: flex; align-items: center; justify-content: center;
    padding: calc(16px + env(safe-area-inset-top, 0px)) 16px calc(16px + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
    background: rgba(3,4,14,0.78);
    backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    animation: wl-fade .18s ease both;
}
.wl-sheet-backdrop.wl-peek { pointer-events: none; }
.wl-sheet {
    position: relative;
    width: min(680px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box;
    padding: 28px 30px 24px;
    border-radius: 18px;
    border: 1px solid var(--hue);
    background: linear-gradient(180deg, rgba(18,22,56,0.97), rgba(8,10,26,0.97));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--hue) 40%, transparent), 0 24px 80px rgba(0,0,0,0.6),
        0 0 60px color-mix(in srgb, var(--hue) 22%, transparent);
    animation: wl-zoom .22s cubic-bezier(.2,.8,.2,1) both;
}
.wl-sheet .wl-icon { width: 44px; height: 44px; border-radius: 12px; }
.wl-sheet h3 { margin: 0; color: #fff; font-size: clamp(20px, 3vw, 26px); font-weight: 700; line-height: 1.25; }
.wl-sheet-hook { margin: 14px 0 16px; color: #dbe3fb; font-size: 16px; line-height: 1.55; text-wrap: pretty; }
.wl-points { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.wl-points li {
    position: relative; padding-left: 16px;
    color: #b8c3e2; font-size: 14.5px; line-height: 1.6; text-wrap: pretty;
}
.wl-points li::before {
    content: ""; position: absolute; left: 0; top: .66em;
    width: 6px; height: 6px; border-radius: 1px; transform: rotate(45deg);
    background: var(--hue); opacity: .85;
}
.wl-points strong { color: #eef2ff; font-weight: 600; }
.wl-stack { list-style: none; margin: 16px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.wl-stack li {
    padding: 3px 10px; border-radius: 999px;
    font-size: 12px; font-weight: 600; letter-spacing: .2px;
    color: color-mix(in srgb, var(--hue) 70%, #fff);
    background: color-mix(in srgb, var(--hue) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--hue) 32%, transparent);
}
.wl-links {
    margin-top: 18px; padding-top: 14px; border-top: 1px solid ${tokens.line};
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px;
}
.wl-links-label { color: #8f9bbd; font-size: 12.5px; }
.wl-link {
    color: ${tokens.accentSoft}; font-size: 14px; font-weight: 600; text-decoration: none;
    display: inline-flex; align-items: center; gap: 4px; padding: 4px 0;
    border-bottom: 1px solid transparent;
}
.wl-link:hover { border-bottom-color: currentColor; }
.wl-close {
    position: absolute; top: 14px; right: 14px;
    width: 36px; height: 36px; border-radius: 10px;
    border: 1px solid ${tokens.line}; background: rgba(255,255,255,0.04);
    color: #dbe3fb; font-size: 20px; line-height: 1; cursor: pointer;
}
.wl-close:hover { background: rgba(255,255,255,0.1); }
.wl-release {
    margin-top: 16px; text-align: center;
    color: #8f9bbd; font-size: 12px; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase;
}

/* Focus */
.wl-tag:focus-visible, .wl-link:focus-visible, .wl-close:focus-visible {
    outline: 2px solid ${tokens.accentSoft}; outline-offset: 3px; border-radius: 6px;
}
.wl-tag:focus-visible { border-radius: 999px; }
.wl-close:focus-visible { border-radius: 10px; }
.wl-enter:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.wl-card:focus { outline: none; }
.wl-card:focus-visible { outline: 2px solid var(--hue); outline-offset: 3px; }

@keyframes wl-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes wl-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes wl-zoom { from { opacity: 0; transform: scale(.94) translateY(8px); } to { opacity: 1; transform: none; } }

/* Phones: the three cards become small tiles side by side (icon, title, hint). */
@media (max-width: 760px) {
    .wl-grid { gap: 8px; }
    .wl-card { align-items: center; text-align: center; padding: 12px 8px 10px; gap: 6px; }
    .wl-card .wl-card-head { flex-direction: column; gap: 6px; }
    .wl-card-title { font-size: 13px; }
    .wl-card-hook { display: none; }
    .wl-card-hint { font-size: 10.5px; letter-spacing: .2px; }
    .wl-card-hint svg { display: none; }
    .wl-sheet { padding: 24px 20px 20px; }
    .wl-sheet-hook { font-size: 15px; }
    .wl-points { gap: 8px; }
    .wl-points li { font-size: 13.5px; line-height: 1.55; }
    .wl-sheet-hook { margin: 12px 0 14px; }
    .wl-stack { margin-top: 14px; gap: 5px; }
    .wl-stack li { font-size: 11.5px; }
    .wl-links { margin-top: 14px; padding-top: 12px; }
}
@media (max-width: 560px) {
    .wl-main { padding-top: calc(60px + env(safe-area-inset-top, 0px)); }
    .wl-avatar { width: 60px; height: 60px; margin: 8px 0 18px; }
    .wl-school-long { display: none; }
    .wl-school-short { display: inline; }
    .wl-enter { width: 100%; max-width: 320px; justify-content: center; margin-top: 20px; }
}
/* Short screens (landscape phones, small laptops): tighten the identity block. */
@media (max-height: 700px) {
    .wl-avatar { width: 54px; height: 54px; margin: 6px 0 14px; }
    .wl-tags { margin-top: 12px; }
    .wl-enter { margin-top: 16px; height: 46px; }
    .wl-hero { padding-bottom: 14px; }
    .wl-areas-title { margin-bottom: 8px; }
}
@media (max-height: 520px) {
    .wl-main { padding-top: calc(14px + env(safe-area-inset-top, 0px)); padding-bottom: 12px; }
    .wl-avatar, .wl-school { display: none; }
    .wl-name { font-size: 24px; }
    .wl-card-hook { display: none; }
    .wl-card { padding: 10px 12px; }
}
.wl-top { position: fixed; top: calc(14px + env(safe-area-inset-top, 0px)); right: 14px; z-index: 1001; }
@media (prefers-reduced-motion: reduce) {
    .wl-hero, .wl-areas, .wl-sheet-backdrop, .wl-sheet { animation: none; }
    .wl-root, .wl-card, .wl-tag, .wl-enter, .wl-enter svg { transition: none; }
    .wl-card.wl-pressing { transform: none; }
}
`;

const reducedMotion = () =>
    typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

type Open = { id: WelcomeDomainId; mode: "peek" | "dialog" } | null;

const FOCUSABLE = "a[href], button:not([disabled])";

function Sheet({ domain, mode, onClose }: { domain: WelcomeDomain; mode: "peek" | "dialog"; onClose: () => void }) {
    const { t } = useLang();
    const w = t.welcome;
    const ref = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const dialog = mode === "dialog";

    useEffect(() => {
        if (dialog) closeRef.current?.focus({ preventScroll: true });
    }, [dialog]);

    // Keep Tab inside the dialog.
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === "Escape") {
            e.preventDefault();
            onClose();
            return;
        }
        if (e.key !== "Tab" || !ref.current) return;
        const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    };

    return (
        <div
            className={`wl-sheet-backdrop${dialog ? "" : " wl-peek"}`}
            onClick={dialog ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
        >
            <div
                ref={ref}
                className="wl-sheet"
                role="dialog"
                aria-modal={dialog ? "true" : undefined}
                aria-labelledby={`wl-sheet-${domain.id}`}
                onKeyDown={dialog ? onKeyDown : undefined}
                style={{ ["--hue" as string]: HUE[domain.id] }}
            >
                {dialog && (
                    <button ref={closeRef} type="button" className="wl-close" onClick={onClose} aria-label={w.close} title={w.close}>
                        ×
                    </button>
                )}
                <div className="wl-card-head">
                    <span className="wl-icon"><Icon id={domain.id} size={22} /></span>
                    <h3 id={`wl-sheet-${domain.id}`}>{domain.tag}</h3>
                </div>
                <p className="wl-sheet-hook">{domain.hook}</p>
                <ul className="wl-points">
                    {domain.bullets.map(([lead, rest]) => (
                        <li key={lead}><strong>{lead}</strong> {rest}</li>
                    ))}
                </ul>
                <ul className="wl-stack" aria-label={w.stackLabel}>
                    {domain.stack.map(s => <li key={s}>{s}</li>)}
                </ul>
                <div className="wl-links">
                    <span className="wl-links-label">{w.linksLabel}</span>
                    {domain.links.map(l => (
                        <Link key={l.to} className="wl-link" to={l.to} tabIndex={dialog ? undefined : -1}>
                            {l.label}
                            <span aria-hidden="true">→</span>
                        </Link>
                    ))}
                </div>
                {!dialog && <p className="wl-release" aria-hidden="true">{w.releaseHint}</p>}
            </div>
        </div>
    );
}

export default function SplashScreen({ onEnter, topRight }: Props) {
    const { t, lang } = useLang();
    const w = t.welcome;
    const [exiting, setExiting] = useState(false);
    const [open, setOpen] = useState<Open>(null);
    const [pressing, setPressing] = useState<WelcomeDomainId | null>(null);
    const exitTimer = useRef<number | null>(null);
    const holdTimer = useRef<number | null>(null);
    const held = useRef(false);
    /** The click that follows a hold's release must not reopen the card as a dialog. */
    const swallowClick = useRef(false);
    const returnFocus = useRef<HTMLElement | null>(null);
    const mainRef = useRef<HTMLElement>(null);
    const topRef = useRef<HTMLElement>(null);

    const clearHold = () => {
        if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
        holdTimer.current = null;
    };
    useEffect(() => () => {
        clearHold();
        if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    }, []);

    const handleEnter = () => {
        if (exiting) return;
        if (reducedMotion()) { onEnter(); return; }
        setExiting(true);
        exitTimer.current = window.setTimeout(onEnter, 350);
    };

    const openDialog = (id: WelcomeDomainId, from: HTMLElement | null) => {
        returnFocus.current = from;
        setOpen({ id, mode: "dialog" });
    };
    const closeDialog = useCallback(() => {
        setOpen(null);
        const el = returnFocus.current;
        returnFocus.current = null;
        requestAnimationFrame(() => el?.focus({ preventScroll: true }));
    }, []);

    // The page behind an open dialog is inert (no focus, hidden from assistive tech).
    const dialogOpen = open?.mode === "dialog";
    useEffect(() => {
        for (const el of [mainRef.current, topRef.current]) {
            if (!el) continue;
            if (dialogOpen) el.setAttribute("inert", "");
            else el.removeAttribute("inert");
        }
    }, [dialogOpen]);

    // ── Hold to peek ───────────────────────────────────────────────────────
    const onPointerDown = (e: PointerEvent<HTMLButtonElement>, id: WelcomeDomainId) => {
        if (e.button !== 0 || open) return;
        // A hold whose release produced no click must not swallow this new press's click.
        swallowClick.current = false;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        held.current = false;
        setPressing(id);
        clearHold();
        holdTimer.current = window.setTimeout(() => {
            held.current = true;
            setOpen({ id, mode: "peek" });
        }, HOLD_MS);
    };
    const endPress = () => {
        clearHold();
        setPressing(null);
        if (held.current) {
            held.current = false;
            swallowClick.current = true;
            setOpen(o => (o?.mode === "peek" ? null : o));
        }
    };
    const onCardClick = (id: WelcomeDomainId, el: HTMLButtonElement) => {
        if (swallowClick.current) {
            swallowClick.current = false;
            return;
        }
        openDialog(id, el);
    };

    const openDomain = open ? w.domains.find(d => d.id === open.id) : undefined;

    return (
        <div className={`wl-root${exiting ? " wl-exit" : ""}`} lang={lang}>
            <style>{CSS}</style>
            {topRight && <header ref={topRef} className="wl-top">{topRight}</header>}
            <main ref={mainRef} className="wl-main">
                <section className="wl-hero" aria-labelledby="wl-name">
                    <div className="wl-avatar">
                        <img src="/profil/profilPick.jpg" alt="" width={104} height={104} />
                    </div>
                    <h1 id="wl-name" className="wl-name">Matys Grangaud</h1>
                    <p className="wl-role">{w.role}</p>
                    <p className="wl-school">
                        <span className="wl-school-long">{w.school}</span>
                        <span className="wl-school-short">{w.schoolShort}</span>
                    </p>

                    <ul className="wl-tags" aria-label={w.tagsLabel}>
                        {w.domains.map(d => (
                            <li key={d.id}>
                                <button
                                    type="button"
                                    className="wl-tag"
                                    aria-haspopup="dialog"
                                    onClick={e => openDialog(d.id, e.currentTarget)}
                                >
                                    <span className="wl-dot" style={{ background: HUE[d.id] }} aria-hidden="true" />
                                    {d.tag}
                                </button>
                            </li>
                        ))}
                    </ul>

                    <button type="button" className="wl-enter" onClick={handleEnter}>
                        {w.enter}
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 12h14M13 6l6 6-6 6" />
                        </svg>
                    </button>
                </section>

                <section className="wl-areas" aria-labelledby="wl-areas-title">
                    <h2 id="wl-areas-title" className="wl-areas-title">{w.cardsHeading}</h2>
                    <ul className="wl-grid">
                        {w.domains.map(d => (
                            <li key={d.id}>
                                <button
                                    type="button"
                                    className={`wl-card${pressing === d.id ? " wl-pressing" : ""}`}
                                    style={{ ["--hue" as string]: HUE[d.id] }}
                                    aria-haspopup="dialog"
                                    aria-describedby={`wl-${d.id}-hook`}
                                    onPointerDown={e => onPointerDown(e, d.id)}
                                    onPointerUp={endPress}
                                    onPointerCancel={endPress}
                                    onLostPointerCapture={endPress}
                                    onContextMenu={e => e.preventDefault()}
                                    onClick={e => onCardClick(d.id, e.currentTarget)}
                                >
                                    <span className="wl-card-head">
                                        <span className="wl-icon"><Icon id={d.id} /></span>
                                        <span className="wl-card-title">{d.tag}</span>
                                    </span>
                                    <span id={`wl-${d.id}-hook`} className="wl-card-hook">{d.hook}</span>
                                    <span className="wl-card-hint" aria-hidden="true">
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                                        </svg>
                                        {w.holdHint}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            </main>

            {open && openDomain && <Sheet domain={openDomain} mode={open.mode} onClose={closeDialog} />}
        </div>
    );
}
