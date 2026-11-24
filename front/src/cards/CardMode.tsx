// Card view of the home page: the cube's sections as tabs, one section's pages at a time as cards.
// A simple, readable alternative to the 3D cube (no three.js: this module ships in the Home chunk,
// the cube loads on demand). Cards are real links: a plain click opens the page in Home's panel,
// a middle / modified click keeps the browser's default (new tab).
import type { CSSProperties, MouseEvent } from "react";
import { useLang } from "../context/LangContext";
import { EmblemDiamond } from "../components/FaceHud";
import { tokens } from "../components/ui/styles";
import { FACE_META, type FaceId } from "../world/layout/faceFrames";
import { FACE_LAYOUT, type PadLayout } from "../world/layout/worldLayout";
import { CARD_SECTIONS, cardMeta, isPlainClick, padLabel, padSub, sectionCards } from "./cardModel";
import SectionTabs, { PANEL_ID, tabId } from "./SectionTabs";

const CSS = `
.cm-stage {
    position: absolute; inset: 0; z-index: 1;
    /* Designed to fit one screen; scrolling is only a safety net on extreme sizes. */
    overflow-y: auto; overflow-x: hidden;
    display: flex; flex-direction: column; align-items: center;
    /* Bottom: clear of the "Ask AI" launcher (bottom-right) when the stage has to scroll. */
    padding: 96px 16px 72px; box-sizing: border-box;
    background:
        radial-gradient(ellipse 70% 55% at 50% 0%, rgba(59,130,246,0.16), transparent 70%),
        radial-gradient(ellipse at 50% 40%, #0d0d2e 0%, #060612 72%);
    background-color: #060612;
    color: ${tokens.ink};
    font-family: ${tokens.font};
    animation: cm-in .2s ease both;
}
@keyframes cm-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes cm-fade { from { opacity: 0; } to { opacity: 1; } }

.cm-notice {
    margin: 0 0 16px; max-width: 640px; box-sizing: border-box;
    padding: 10px 16px; border-radius: 12px;
    border: 1px solid rgba(138,184,255,0.28); background: rgba(59,130,246,0.08);
    color: #dbe5ff; font-size: 13px; line-height: 1.45; text-align: center;
}

/* Section tabs */
.cm-tabs {
    display: flex; gap: 2px; padding: 4px; flex-shrink: 0;
    max-width: 100%; box-sizing: border-box;
    border-radius: 12px; border: 1px solid ${tokens.line};
    background: ${tokens.glass};
    backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    box-shadow: 0 8px 32px rgba(0,0,0,0.45), 0 0 22px rgba(59,130,246,0.08);
}
.cm-tab {
    height: 38px; padding: 0 14px; box-sizing: border-box;
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    border-radius: 9px; border: 1px solid transparent; background: transparent;
    color: #c9d3ee; font: inherit; font-size: 13px; font-weight: 650; letter-spacing: .2px; white-space: nowrap;
    cursor: pointer;
    transition: background .15s, border-color .15s, color .15s, box-shadow .15s;
}
.cm-tab:hover { background: rgba(255,255,255,0.05); color: #fff; }
.cm-tab[aria-selected="true"] {
    color: #fff;
    background: color-mix(in srgb, var(--c) 18%, transparent);
    border-color: color-mix(in srgb, var(--c) 60%, transparent);
    box-shadow: 0 0 16px color-mix(in srgb, var(--c) 30%, transparent);
}
.cm-tab-ico { display: flex; color: var(--c); }
.cm-tab:focus { outline: none; }
.cm-tab:focus-visible { outline: 2px solid #8ab8ff; outline-offset: 2px; }

/* Section */
.cm-panel { width: min(1040px, 100%); margin-top: 26px; animation: cm-fade .15s ease both; }
.cm-panel:focus { outline: none; }
.cm-head { display: flex; align-items: center; justify-content: center; gap: 12px; }
.cm-head-text { min-width: 0; }
.cm-head h2 {
    margin: 0; color: #fff;
    font-size: 20px; font-weight: 800; letter-spacing: 3px; text-transform: uppercase; line-height: 1.2;
    text-shadow: 0 0 14px color-mix(in srgb, var(--c) 60%, transparent);
}
.cm-head p { margin: 3px 0 0; color: #aab6d6; font-size: 13px; line-height: 1.4; }

.cm-grid {
    list-style: none; margin: 20px 0 0; padding: 0;
    display: flex; flex-wrap: wrap; justify-content: center; gap: 14px;
}
.cm-grid > li { flex: 0 1 calc((100% - 28px) / 3); min-width: 0; display: flex; }

/* Page card (same base as the /welcome cards) */
.cm-card {
    flex: 1; min-width: 0; box-sizing: border-box;
    display: flex; flex-direction: column; gap: 8px;
    padding: 16px 18px 14px;
    border-radius: 14px; border: 1px solid ${tokens.line};
    background: linear-gradient(180deg, rgba(16,20,50,0.78), rgba(8,10,26,0.78));
    box-shadow: 0 8px 28px rgba(0,0,0,0.35);
    color: inherit; text-decoration: none;
    transition: border-color .2s, box-shadow .2s, transform .2s;
}
.cm-card:hover {
    border-color: color-mix(in srgb, var(--c) 60%, transparent);
    box-shadow: 0 8px 28px rgba(0,0,0,0.35), 0 0 22px color-mix(in srgb, var(--c) 20%, transparent);
    transform: translateY(-2px);
}
.cm-card:focus { outline: none; }
.cm-card:focus-visible { outline: 2px solid #8ab8ff; outline-offset: 3px; }
.cm-card-head { display: flex; align-items: center; gap: 10px; min-width: 0; }
.cm-pad {
    width: 32px; height: 32px; border-radius: 9px; flex-shrink: 0; box-sizing: border-box;
    display: flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--c) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--c) 40%, transparent);
}
.cm-pad::after {
    content: ""; width: 10px; height: 10px; border-radius: 50%;
    background: var(--c); box-shadow: 0 0 10px var(--c);
}
.cm-tt { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
.cm-title {
    flex: 1; min-width: 0;
    color: #fff; font-size: 16px; font-weight: 700; line-height: 1.3;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.cm-meta {
    flex-shrink: 0; white-space: nowrap;
    color: #dbe5ff; font-size: 11px; font-weight: 600; letter-spacing: .3px; line-height: 1.5;
    padding: 1px 8px; border-radius: 999px; border: 1px solid rgba(138,184,255,0.28);
}
.cm-desc {
    margin: 0; color: #c9d3ee; font-size: 13.5px; line-height: 1.5; text-wrap: pretty;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
}
.cm-foot {
    margin-top: auto; padding-top: 2px;
    display: inline-flex; align-items: center; gap: 6px;
    color: #8f9bbd; font-size: 11.5px; font-weight: 600; letter-spacing: .4px;
    transition: color .2s;
}
.cm-foot svg { transition: transform .2s; }
.cm-card:hover .cm-foot { color: #c9d3ee; }
.cm-card:hover .cm-foot svg { transform: translateX(3px); }

/* Game card */
.cm-game {
    display: flex; align-items: center; gap: 18px;
    width: min(560px, 100%); margin: 20px auto 0; box-sizing: border-box;
    padding: 20px 22px;
    border-radius: 14px; border: 1px solid ${tokens.line};
    background: linear-gradient(180deg, rgba(16,20,50,0.78), rgba(8,10,26,0.78));
    box-shadow: 0 8px 28px rgba(0,0,0,0.35);
}
.cm-game-ico {
    width: 64px; height: 64px; border-radius: 16px; flex-shrink: 0; box-sizing: border-box;
    display: flex; align-items: center; justify-content: center;
    color: #e6b3f2;
    background: rgba(186,85,211,0.14); border: 1px solid rgba(186,85,211,0.45);
    box-shadow: 0 0 24px rgba(186,85,211,0.22);
}
.cm-game-body { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.cm-game-title { margin: 0; color: #fff; font-size: 18px; font-weight: 700; line-height: 1.3; }
.cm-game .cm-desc { -webkit-line-clamp: unset; display: block; }
.cm-play {
    margin-top: 4px; height: 44px; padding: 0 22px;
    display: inline-flex; align-items: center; gap: 9px;
    border-radius: 999px; border: 1px solid #ba55d3; background: #7a3196; color: #fff;
    font: inherit; font-size: 13px; font-weight: 700; letter-spacing: 1.6px; text-transform: uppercase;
    cursor: pointer;
    box-shadow: 0 0 18px rgba(186,85,211,0.35);
    transition: background .15s, box-shadow .2s;
}
.cm-play:hover { background: #8a3aa8; box-shadow: 0 0 26px rgba(186,85,211,0.55); }
.cm-play:focus { outline: none; }
.cm-play:focus-visible { outline: 2px solid #8ab8ff; outline-offset: 3px; }
.cm-note { margin: 0; color: #aab6d6; font-size: 12px; line-height: 1.4; }

/* Large screens: a little more air and larger text. */
@media (min-width: 1200px) and (min-height: 820px) {
    .cm-stage { padding-top: 104px; }
    .cm-panel { width: min(1120px, 100%); margin-top: 34px; }
    .cm-grid { margin-top: 26px; gap: 18px; }
    .cm-grid > li { flex-basis: calc((100% - 36px) / 3); }
    .cm-card { padding: 20px 22px 16px; gap: 10px; }
    .cm-pad { width: 36px; height: 36px; border-radius: 10px; }
    .cm-title { font-size: 17px; }
    .cm-desc { font-size: 14.5px; }
    .cm-game { margin-top: 26px; }
}

/* Very large screens: bigger cards, and the block starts lower so it sits near the middle
   (a fixed offset, not centring: the tabs must not move when the section changes). */
@media (min-width: 1600px) and (min-height: 1000px) {
    .cm-stage { padding-top: max(112px, calc((100vh - 700px) / 2)); }
    .cm-tab { height: 42px; padding: 0 16px; font-size: 14px; }
    .cm-panel { width: min(1280px, 100%); margin-top: 40px; }
    .cm-head h2 { font-size: 23px; }
    .cm-head p { font-size: 14.5px; }
    .cm-grid { margin-top: 30px; gap: 22px; }
    .cm-grid > li { flex-basis: calc((100% - 44px) / 3); }
    .cm-card { padding: 22px 24px 18px; gap: 11px; }
    .cm-pad { width: 40px; height: 40px; border-radius: 11px; }
    .cm-title { font-size: 18.5px; }
    .cm-meta { font-size: 12px; }
    .cm-desc { font-size: 15.5px; }
    .cm-foot { font-size: 12.5px; }
    .cm-game { width: min(640px, 100%); margin-top: 30px; }
}

/* Tablets / small laptops: room for longer descriptions (3 columns), 2 columns when tall enough. */
@media (min-width: 721px) and (max-width: 999px) and (min-height: 561px) {
    .cm-tt { flex-wrap: wrap; row-gap: 4px; }
    .cm-title { flex: 1 1 auto; }
    .cm-desc { -webkit-line-clamp: 3; }
}
@media (min-width: 721px) and (max-width: 999px) and (min-height: 561px) and (max-height: 720px) {
    .cm-panel { margin-top: 18px; }
    .cm-foot { display: none; }
}
@media (min-width: 721px) and (max-width: 999px) and (min-height: 760px) {
    .cm-grid > li { flex-basis: calc((100% - 14px) / 2); }
    .cm-desc { -webkit-line-clamp: 4; }
}

/* Short desktop / landscape (900x500, 844x390): the section header repeats the selected tab, so it
   is only kept for assistive tech; the bottom padding keeps the last cards clear of "Ask AI". */
@media (min-width: 721px) and (max-height: 560px) {
    .cm-stage { padding-top: 84px; }
    .cm-tab { height: 36px; }
    .cm-panel { margin-top: 0; }
    .cm-head {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
        overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
    }
    .cm-grid { margin-top: 14px; gap: 10px 14px; }
    .cm-card { padding: 10px 12px; gap: 6px; }
    .cm-foot { display: none; }
    .cm-game { margin-top: 14px; padding: 14px 18px; }
}
@media (min-width: 721px) and (max-height: 400px) {
    .cm-desc { -webkit-line-clamp: 1; }
}

/* Phones: section tabs become a bottom bar, cards a 2-column (3 from 600 px) grid. */
.cm-narrow.cm-stage {
    /* Opacity only: a transform would make the stage the containing block of the fixed tab bar. */
    animation-name: cm-fade;
    padding: calc(72px + env(safe-area-inset-top, 0px)) calc(8px + env(safe-area-inset-right, 0px)) calc(84px + env(safe-area-inset-bottom, 0px)) calc(8px + env(safe-area-inset-left, 0px));
}
.cm-narrow .cm-notice { margin: 0 0 10px; font-size: 12px; padding: 8px 12px; }
.cm-narrow .cm-tabs {
    position: fixed; z-index: 10;
    left: calc(8px + env(safe-area-inset-left, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    bottom: calc(8px + env(safe-area-inset-bottom, 0px));
    height: 58px; padding: 4px; gap: 2px;
}
.cm-narrow .cm-tab {
    flex: 1 1 0; min-width: 44px; height: 100%; padding: 0 4px;
    flex-direction: column; gap: 3px;
    font-size: 11px; letter-spacing: 0;
    transition: background .15s, border-color .15s, color .15s, flex-grow .2s;
}
.cm-narrow .cm-tab[aria-selected="true"] { flex-grow: 1.9; }
.cm-narrow .cm-tab-label { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.cm-narrow .cm-panel { margin-top: 0; }
.cm-narrow .cm-head { justify-content: flex-start; gap: 10px; padding: 0 56px 0 2px; min-height: 44px; }
.cm-narrow .cm-head h2 { font-size: 14px; }
.cm-narrow .cm-head p { font-size: 11.5px; margin-top: 2px; }
.cm-narrow .cm-grid { margin-top: 12px; gap: 10px; justify-content: flex-start; }
.cm-narrow .cm-grid > li { flex: 0 0 calc((100% - 10px) / 2); }
.cm-narrow .cm-card { padding: 12px; gap: 7px; border-radius: 12px; }
.cm-narrow .cm-card:hover { transform: none; }
.cm-narrow .cm-pad { width: 28px; height: 28px; border-radius: 8px; }
.cm-narrow .cm-tt { flex-direction: column; align-items: flex-start; gap: 3px; }
.cm-narrow .cm-title { font-size: 14px; flex: none; max-width: 100%; }
.cm-narrow .cm-meta { font-size: 10.5px; padding: 0 7px; }
.cm-narrow .cm-desc { font-size: 12.5px; line-height: 1.45; -webkit-line-clamp: 4; }
.cm-narrow .cm-foot { display: none; }
.cm-narrow .cm-game { flex-direction: column; text-align: center; margin-top: 12px; padding: 18px 16px; gap: 12px; }
.cm-narrow .cm-game-body { align-items: center; }
@media (min-width: 600px) {
    .cm-narrow .cm-grid > li { flex-basis: calc((100% - 20px) / 3); }
}
@media (max-width: 520px) {
    /* Unselected tabs: icon only (the label stays as the accessible name). */
    .cm-narrow .cm-tab:not([aria-selected="true"]) .cm-tab-label {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
        overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
    }
}

@media (prefers-reduced-motion: reduce) {
    .cm-stage, .cm-narrow.cm-stage, .cm-panel { animation: none; }
    .cm-card, .cm-tab, .cm-narrow .cm-tab, .cm-foot, .cm-foot svg, .cm-play { transition: none; }
    .cm-card:hover, .cm-card:hover .cm-foot svg { transform: none; }
}
`;

const domId = (path: string) => path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

interface Props {
    narrow: boolean;
    section: FaceId;
    onSection: (face: FaceId) => void;
    /** Opens a page in Home's embedded panel. */
    onOpen: (label: string, path: string) => void;
    /** Game card: switch to the cube, turn to the game face and board the ship. */
    onPlay: () => void;
    /** Shown above the tabs when the cube is unavailable (cards forced). */
    notice?: string;
}

export default function CardMode({ narrow, section, onSection, onOpen, onPlay, notice }: Props) {
    const { t, lang } = useLang();
    const accent = FACE_META[section].bg;
    const pads = sectionCards(section);

    return (
        <div className={`cm-stage${narrow ? " cm-narrow" : ""}`} lang={lang}>
            <style>{CSS}</style>
            {notice && (
                <p role="status" className="cm-notice">
                    {notice}
                </p>
            )}
            <SectionTabs sections={CARD_SECTIONS} value={section} onChange={onSection} narrow={narrow} />
            <section
                key={section}
                role="tabpanel"
                id={PANEL_ID}
                aria-labelledby={tabId(section)}
                className="cm-panel"
                style={{ "--c": accent } as CSSProperties}
            >
                <header className="cm-head">
                    <EmblemDiamond face={section} size={narrow ? 36 : 44} />
                    <div className="cm-head-text">
                        <h2>{t.faces[section]}</h2>
                        <p>{t.faceHints[section]}</p>
                    </div>
                </header>
                {FACE_LAYOUT[section].game ? (
                    <GameCard onPlay={notice ? undefined : onPlay} />
                ) : (
                    <ul className="cm-grid">
                        {pads.map((pad) => (
                            <li key={pad.id}>
                                <PageCard pad={pad} onOpen={onOpen} />
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}

function PageCard({ pad, onOpen }: { pad: PadLayout; onOpen: (label: string, path: string) => void }) {
    const { t } = useLang();
    const id = domId(pad.path);
    const label = padLabel(t, pad);
    const meta = cardMeta(padSub(t, pad));
    const desc = t.cards.desc[pad.path];
    const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
        if (!isPlainClick(e)) return; // new tab / window: the browser's default
        e.preventDefault();
        onOpen(label, pad.path);
    };
    return (
        <a
            className="cm-card"
            href={pad.path}
            aria-haspopup="dialog"
            aria-labelledby={`cm-t-${id}`}
            aria-describedby={[meta && `cm-m-${id}`, desc && `cm-d-${id}`].filter(Boolean).join(" ") || undefined}
            style={{ "--c": pad.color } as CSSProperties}
            onClick={onClick}
        >
            <span className="cm-card-head">
                <span className="cm-pad" aria-hidden="true" />
                <span className="cm-tt">
                    <span id={`cm-t-${id}`} className="cm-title">
                        {label}
                    </span>
                    {meta && (
                        <span id={`cm-m-${id}`} className="cm-meta">
                            {meta}
                        </span>
                    )}
                </span>
            </span>
            {desc && (
                <span id={`cm-d-${id}`} className="cm-desc">
                    {desc}
                </span>
            )}
            <span className="cm-foot" aria-hidden="true">
                {t.cards.open}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
            </span>
        </a>
    );
}

function GameCard({ onPlay }: { onPlay?: () => void }) {
    const { t } = useLang();
    return (
        <div className="cm-game">
            <span className="cm-game-ico" aria-hidden="true">
                {/* A little rocket (the header already shows the section's gamepad emblem). */}
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false">
                    <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
                    <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
                    <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
                    <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
                </svg>
            </span>
            <div className="cm-game-body">
                <h3 className="cm-game-title">{t.cards.gameTitle}</h3>
                <p className="cm-desc">{t.cards.gameDesc}</p>
                {onPlay && (
                    <>
                        <button type="button" className="cm-play" onClick={onPlay}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
                                <path d="M8 5.5v13l10.5-6.5z" />
                            </svg>
                            {t.cards.gamePlay}
                        </button>
                        <p className="cm-note">{t.cards.gameNote}</p>
                    </>
                )}
            </div>
        </div>
    );
}
