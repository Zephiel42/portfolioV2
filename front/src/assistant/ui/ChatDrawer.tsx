// The assistant drawer (desktop: right side panel; phone: bottom sheet). Lazy-loaded on first open.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useLang } from "../../context/LangContext";
import { alpha, glassPanel, iconButton, pill, tokens } from "../../components/ui/styles";
import { formatMB, MODELS, fallbackFor, type ModelSize } from "../config";
import { parseCitations, type Segment } from "../citations";
import type { Lang } from "../knowledge/types";
import { kb, KNOWN_PATHS, session, useSession, type SessionState, type UiMessage } from "../session";
import { FALLBACK_PAGES, STRINGS, type Strings } from "./strings";

interface Props {
    /** Bottom-sheet layout (phones, short landscape screens); modal, with a scrim. */
    sheet: boolean;
    /** Short viewport (landscape phone): the sheet takes the full height. */
    short: boolean;
    onClose: () => void;
    onCite: (label: string, path: string) => void;
    /** The embedded panel is open above the drawer: Escape is the panel's. */
    suspended: boolean;
}

const stopProp = (e: { stopPropagation(): void }) => e.stopPropagation();

const srOnly: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", margin: -1 };

const primaryBtn: CSSProperties = {
    ...pill,
    background: tokens.accent,
    color: "#fff",
    border: `1px solid ${tokens.accent}`,
    boxShadow: "0 0 18px rgba(59,130,246,0.45)",
    height: 38,
};
const ghostBtn: CSSProperties = { ...pill, height: 34 };
const linkBtn: CSSProperties = {
    background: "none",
    border: "none",
    padding: 0,
    color: tokens.muted,
    fontSize: 12,
    textDecoration: "underline",
    cursor: "pointer",
    fontFamily: tokens.font,
};
const chip: CSSProperties = {
    display: "inline-block", // (not flex) so long titles end with an ellipsis
    maxWidth: "100%",
    boxSizing: "border-box",
    verticalAlign: "baseline",
    background: alpha(tokens.accent, 0.16),
    border: `1px solid ${alpha(tokens.accent, 0.55)}`,
    color: tokens.accentSoft,
    borderRadius: 999,
    padding: "1px 9px",
    margin: "0 2px",
    fontSize: 12,
    lineHeight: "18px",
    cursor: "pointer",
    fontFamily: tokens.font,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
};
const p: CSSProperties = { margin: "0 0 10px", fontSize: 13.5, lineHeight: 1.55, color: tokens.ink };
const muted: CSSProperties = { ...p, color: tokens.muted, fontSize: 12.5 };

function pageTitle(path: string, lang: Lang): string {
    return kb.pages[path]?.[lang] || path;
}

function PageChip({ path, lang, s, onCite }: { path: string; lang: Lang; s: Strings; onCite: Props["onCite"] }) {
    const title = pageTitle(path, lang);
    return (
        <button type="button" style={chip} onClick={() => onCite(title, path)} title={s.openPage(title)} aria-label={s.openPage(title)}>
            <span aria-hidden="true" style={{ marginRight: 4 }}>↗</span>
            {title}
        </button>
    );
}

/** Text with **bold** support; everything else stays plain (no HTML from the model is ever rendered). */
function RichText({ text }: { text: string }) {
    const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
    return (
        <>
            {parts.map((part, i) =>
                part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
            )}
        </>
    );
}

function Answer({ msg, lang, s, onCite }: { msg: UiMessage; lang: Lang; s: Strings; onCite: Props["onCite"] }) {
    const parsed = useMemo(() => parseCitations(msg.text, KNOWN_PATHS, { streaming: msg.streaming }), [msg.text, msg.streaming]);
    const related = msg.sources.filter((x) => !parsed.cited.includes(x)).slice(0, 3);
    return (
        <>
            <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {parsed.segments.map((seg: Segment, i) =>
                    seg.type === "text" ? <RichText key={i} text={seg.text} /> : <PageChip key={i} path={seg.path} lang={lang} s={s} onCite={onCite} />,
                )}
                {msg.streaming && !msg.text && <span style={{ color: tokens.muted }}>{s.thinking}</span>}
                {msg.streaming && (
                    <span aria-hidden="true" style={{ display: "inline-block", width: 7, height: 14, marginLeft: 2, verticalAlign: "text-bottom", background: tokens.accentSoft, animation: "asstBlink 1s steps(2) infinite" }} />
                )}
                {msg.interrupted && <span style={{ color: tokens.muted }}> {s.interrupted}</span>}
                {msg.truncated && <span style={{ color: tokens.muted }}> {s.truncated}</span>}
                {msg.failed && <span style={{ color: "#ff9b9b" }}> {s.failed}</span>}
            </div>
            {!msg.streaming && (parsed.cited.length > 0 || related.length > 0) && (
                <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                    <span style={{ fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: tokens.muted, marginRight: 2 }}>
                        {parsed.cited.length > 0 ? s.sources : s.related}
                    </span>
                    {(parsed.cited.length > 0 ? parsed.cited : related).map((path) => (
                        <PageChip key={path} path={path} lang={lang} s={s} onCite={onCite} />
                    ))}
                </div>
            )}
        </>
    );
}

function plainAnswer(msg: UiMessage, lang: Lang): string {
    return parseCitations(msg.text, KNOWN_PATHS)
        .segments.map((seg) => (seg.type === "text" ? seg.text : `(${pageTitle(seg.path, lang)})`))
        .join("")
        .replace(/\*\*/g, "");
}

function PageLinks({ lang, s, onCite }: { lang: Lang; s: Strings; onCite: Props["onCite"] }) {
    return (
        <>
            <p style={muted}>{s.browseInstead}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {FALLBACK_PAGES.filter((x) => KNOWN_PATHS.has(x)).map((path) => (
                    <PageChip key={path} path={path} lang={lang} s={s} onCite={onCite} />
                ))}
            </div>
        </>
    );
}

function Setup({ st, s, lang, onCite }: { st: SessionState; s: Strings; lang: Lang; onCite: Props["onCite"] }) {
    const cap = st.capability;
    if (st.phase === "checking" || !cap) return <p style={muted}>{s.checking}</p>;

    if (st.phase === "unsupported" && !cap.ok) {
        return (
            <section aria-labelledby="asst-unsupported">
                <h3 id="asst-unsupported" style={{ ...p, fontWeight: 700 }}>{s.unsupportedTitle}</h3>
                <p style={p}>{s.unsupported[cap.reason]}</p>
                <PageLinks lang={lang} s={s} onCite={onCite} />
            </section>
        );
    }
    if (!cap.ok || !st.spec) return null;
    const spec = st.spec;

    const sizeOption = (size: ModelSize) => {
        const m = MODELS.find((x) => x.size === size && x.f16 === spec.f16)!;
        const checked = spec.size === size;
        return (
            <label
                key={size}
                style={{
                    flex: 1,
                    minWidth: 0,
                    display: "block",
                    cursor: "pointer",
                    padding: "8px 10px",
                    borderRadius: 10,
                    border: `1px solid ${checked ? tokens.accent : tokens.line}`,
                    background: checked ? alpha(tokens.accent, 0.14) : "transparent",
                    fontSize: 12.5,
                    color: tokens.ink,
                }}
            >
                <input type="radio" name="asst-size" checked={checked} onChange={() => void session.selectSize(size)} style={{ marginRight: 6, accentColor: tokens.accent }} />
                <strong>{size === "1.5B" ? s.standard : s.light}</strong> · {formatMB(m.downloadBytes, lang)}
                {cap.recommended === size && <span style={{ display: "block", color: tokens.accentSoft, fontSize: 11, marginTop: 2 }}>{s.recommended}</span>}
            </label>
        );
    };

    // Same key in the idle and unavailable views: switching size can move between them, and the
    // keyed fieldset (with the focused radio) is kept instead of remounted.
    const sizes = (
        <fieldset key="asst-sizes" style={{ border: "none", padding: 0, margin: "0 0 12px" }}>
            <legend style={{ ...muted, marginBottom: 6 }}>{s.modelChoice}</legend>
            <div style={{ display: "flex", gap: 8 }}>{(["1.5B", "0.5B"] as ModelSize[]).map(sizeOption)}</div>
        </fieldset>
    );

    if (st.phase === "unavailable") {
        return (
            <section key="asst-setup" aria-labelledby="asst-unavailable" aria-busy={st.refreshing}>
                <h3 id="asst-unavailable" style={{ ...p, fontWeight: 700 }}>{s.unavailableTitle}</h3>
                <p style={p}>{s.unavailable}</p>
                {sizes}
                <PageLinks lang={lang} s={s} onCite={onCite} />
            </section>
        );
    }

    if (st.phase === "loading") {
        const pct = Math.round(st.progress.value * 100);
        return (
            <section>
                <p style={p}>{st.cached ? s.loadingCached : s.loading}</p>
                <div
                    role="progressbar"
                    aria-label={s.progressLabel}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    aria-valuetext={`${pct}%`}
                    style={{ height: 8, borderRadius: 99, background: alpha(tokens.accent, 0.15), overflow: "hidden", border: `1px solid ${tokens.line}` }}
                >
                    <div style={{ width: `${pct}%`, height: "100%", background: tokens.accent, boxShadow: `0 0 12px ${tokens.accent}`, transition: "width 0.3s" }} />
                </div>
                <p style={{ ...muted, marginTop: 8, display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{pct}%</span>
                    {!st.cached && <span>≈ {formatMB(st.progress.value * spec.downloadBytes, lang)} / {formatMB(spec.downloadBytes, lang)}</span>}
                </p>
                <p style={{ ...muted, fontSize: 11, overflowWrap: "anywhere" }}>{st.progress.text}</p>
                <button type="button" style={ghostBtn} onClick={() => session.cancelLoad()} data-autofocus>
                    {s.cancel}
                </button>
            </section>
        );
    }

    if (st.phase === "error" && st.error) {
        const fb = fallbackFor(spec);
        return (
            <section role="alert">
                <h3 style={{ ...p, fontWeight: 700 }}>{s.errorTitle}</h3>
                <p style={p}>{s.errors[st.error.kind] ?? s.errors.generic}</p>
                <p style={{ ...muted, fontSize: 11, overflowWrap: "anywhere" }}>{st.error.detail}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                    <button type="button" style={primaryBtn} onClick={() => void session.retry()} data-autofocus>
                        {s.retry}
                    </button>
                    {fb && (st.error.kind === "gpu-memory" || st.error.kind === "gpu" || st.error.kind === "storage") && (
                        <button type="button" style={ghostBtn} onClick={() => void session.switchToLighter()}>
                            {s.tryLighter(formatMB(fb.downloadBytes, lang))}
                        </button>
                    )}
                </div>
                <PageLinks lang={lang} s={s} onCite={onCite} />
            </section>
        );
    }

    // idle
    const lowStorage = !st.cached && st.freeBytes !== null && st.freeBytes < spec.downloadBytes * 1.1;
    return (
        <section key="asst-setup" aria-busy={st.refreshing}>
            <p style={p}>{s.intro}</p>
            {sizes}
            {st.cached ? (
                <p style={{ ...p, color: "#7ee2b8" }}>{s.cachedNote}</p>
            ) : (
                <p style={{ ...p, padding: "8px 10px", borderRadius: 10, border: "1px solid rgba(255,200,90,0.45)", background: "rgba(255,200,90,0.08)" }}>
                    {s.sizeWarning(formatMB(spec.downloadBytes, lang))}
                </p>
            )}
            {lowStorage && <p style={{ ...p, color: "#ffc35a" }}>{s.lowStorage(formatMB(st.freeBytes!, lang))}</p>}
            <p style={muted}>{s.privacy}</p>
            <button type="button" style={{ ...primaryBtn, opacity: st.refreshing ? 0.6 : 1 }} disabled={st.refreshing} onClick={() => void session.start()} data-autofocus>
                {st.cached ? s.startCached : s.start}
            </button>
        </section>
    );
}

export default function ChatDrawer({ sheet, short, onClose, onCite, suspended }: Props) {
    const { lang } = useLang();
    const s = STRINGS[lang];
    const st = useSession();
    const rootRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const [draft, setDraft] = useState("");
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [notice, setNotice] = useState("");
    const [live, setLive] = useState("");

    const chatting = st.phase === "ready" || st.phase === "generating";

    /** Puts focus back inside the drawer after the focused control disappeared (clear, delete). */
    const refocus = () =>
        requestAnimationFrame(() => {
            const root = rootRef.current;
            if (!root || (document.activeElement && root.contains(document.activeElement) && document.activeElement !== root)) return;
            (inputRef.current ?? root.querySelector<HTMLElement>("[data-autofocus]") ?? root).focus({ preventScroll: true });
        });

    useEffect(() => {
        void session.init();
    }, []);

    // Focus: move into the drawer on open and whenever the view changes (Start -> chat, etc.).
    useEffect(() => {
        const id = requestAnimationFrame(() => {
            const root = rootRef.current;
            if (!root || (document.activeElement && root.contains(document.activeElement) && document.activeElement !== root)) return;
            const target = chatting ? inputRef.current : root.querySelector<HTMLElement>("[data-autofocus]") ?? root;
            target?.focus({ preventScroll: true });
        });
        return () => cancelAnimationFrame(id);
    }, [st.phase, chatting]);

    // Escape closes the drawer, unless the page panel above it is open (it closes first).
    const suspendedRef = useRef(suspended);
    suspendedRef.current = suspended;
    useEffect(() => {
        const onKey = (e: globalThis.KeyboardEvent) => {
            // Escape also cancels an IME composition: that one is not for us.
            if (e.key !== "Escape" || e.isComposing || e.keyCode === 229 || suspendedRef.current || e.defaultPrevented) return;
            e.preventDefault();
            onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    // Keep the newest message in view while the user is near the bottom.
    const last = st.messages[st.messages.length - 1];
    useLayoutEffect(() => {
        const el = listRef.current;
        if (!el) return;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
    }, [st.messages.length, last?.text]);

    // Screen readers: one announcement when an answer starts and one per finished answer, keyed on
    // the message id so fixed replies (never streamed) are announced too. Token-by-token updates
    // would be unusable. Messages already there when the drawer (re)opens are not re-read.
    const announcedId = useRef<number | null>(last?.role === "assistant" && !last.streaming ? last.id : null);
    const thinkingId = useRef<number | null>(null);
    useEffect(() => {
        if (!last || last.role !== "assistant") return;
        if (last.streaming) {
            if (thinkingId.current !== last.id) {
                thinkingId.current = last.id;
                setLive(s.thinking);
            }
            return;
        }
        if (announcedId.current === last.id) return;
        announcedId.current = last.id;
        const status = last.failed ? s.failed : last.interrupted ? s.interrupted : last.truncated ? s.truncated : "";
        setLive([s.answerReady, plainAnswer(last, lang), status].filter(Boolean).join(" "));
    }, [last, lang, s]);

    const send = (text: string) => {
        if (st.phase !== "ready" || !text.trim()) return;
        void session.ask(text, lang);
        setDraft("");
        setNotice("");
    };
    const onSubmit = (e: FormEvent) => {
        e.preventDefault();
        send(draft);
    };
    const onInputKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(draft);
        }
    };

    const onDelete = async () => {
        if (!confirmDelete) {
            setConfirmDelete(true);
            return;
        }
        setConfirmDelete(false);
        await session.deleteModel();
        setNotice(s.deleted);
        setLive(s.deleted);
        refocus(); // the delete link is gone now
    };
    const onClear = () => {
        session.clear();
        setLive("");
        refocus(); // the clear button unmounts with the last message
    };

    const frame: CSSProperties = sheet
        ? {
              left: 0,
              right: 0,
              bottom: 0,
              // Short landscape screens: the whole height, or the conversation gets ~100 px.
              ...(short ? { top: "calc(8px + env(safe-area-inset-top, 0px))" } : { height: "min(85dvh, 680px)" }),
              borderRadius: "16px 16px 0 0",
              paddingBottom: "env(safe-area-inset-bottom, 0px)",
              paddingLeft: "env(safe-area-inset-left, 0px)",
              paddingRight: "env(safe-area-inset-right, 0px)",
          }
        : // Leave the face HUD (bottom-left, 16 + 304 px) uncovered.
          { top: 92, right: 16, bottom: 16, width: "min(400px, calc(100vw - 368px))" };

    const canDelete = st.cached && st.phase !== "loading" && st.phase !== "generating" && st.phase !== "checking";

    let body: ReactNode;
    if (chatting) {
        body = (
            <>
                {st.messages.length === 0 && (
                    <div>
                        <p style={p}>{s.intro}</p>
                        <p style={{ ...muted, textTransform: "uppercase", letterSpacing: 1.2, fontSize: 11 }}>{s.starterTitle}</p>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                            {s.starters.map((q) => (
                                <button key={q} type="button" onClick={() => send(q)} disabled={st.phase !== "ready"} style={{ ...ghostBtn, textTransform: "none", letterSpacing: 0, fontSize: 12.5, fontWeight: 500, height: "auto", minHeight: 32, whiteSpace: "normal", textAlign: "left", padding: "6px 12px" }}>
                                    {q}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                {st.messages.map((m) => (
                    <div
                        key={m.id}
                        style={{
                            alignSelf: m.role === "user" ? "flex-end" : "stretch",
                            maxWidth: m.role === "user" ? "85%" : "100%",
                            background: m.role === "user" ? alpha(tokens.accent, 0.22) : "rgba(255,255,255,0.04)",
                            border: `1px solid ${m.role === "user" ? alpha(tokens.accent, 0.45) : tokens.line}`,
                            borderRadius: 12,
                            padding: "8px 12px",
                            fontSize: 13.5,
                            lineHeight: 1.55,
                        }}
                    >
                        <span style={srOnly}>{m.role === "user" ? s.you : s.guide}: </span>
                        {m.role === "user" ? <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</div> : <Answer msg={m} lang={lang} s={s} onCite={onCite} />}
                    </div>
                ))}
            </>
        );
    } else {
        body = <Setup st={st} s={s} lang={lang} onCite={onCite} />;
    }

    return (
        <>
        {sheet && (
            // Modal sheet: the cube UI behind is inert (Home), a tap outside closes.
            <div
                aria-hidden="true"
                onClick={onClose}
                onPointerDown={stopProp}
                onWheel={stopProp}
                style={{ position: "absolute", inset: 0, zIndex: 199, background: "rgba(3,4,12,0.55)" }}
            />
        )}
        <div
            ref={rootRef}
            data-asst=""
            data-phase={st.phase}
            data-tps={st.lastTokensPerSecond ?? undefined}
            role="dialog"
            aria-modal={sheet ? "true" : "false"}
            aria-labelledby="asst-title"
            tabIndex={-1}
            onPointerDown={stopProp}
            onWheel={stopProp}
            style={{
                ...glassPanel,
                background: "rgba(8,10,26,0.9)",
                position: "absolute",
                zIndex: 200,
                display: "flex",
                flexDirection: "column",
                boxSizing: "border-box",
                overflow: "hidden",
                outline: "none",
                animation: sheet ? "asstUp 0.2s ease" : "asstIn 0.2s ease",
                ...frame,
            }}
        >
            <style>{`
                @keyframes asstIn { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
                @keyframes asstUp { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
                @keyframes asstBlink { to { opacity: 0; } }
                @media (prefers-reduced-motion: reduce) { [data-asst], [data-asst] * { animation: none !important; } }
            `}</style>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 12px 10px 16px", borderBottom: `1px solid ${tokens.line}` }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 id="asst-title" style={{ margin: 0, fontSize: 14, fontWeight: 800, letterSpacing: 2.4, textTransform: "uppercase", color: "#fff", textShadow: "0 0 14px rgba(59,130,246,0.55)" }}>
                        {s.title}
                    </h2>
                    <div style={{ color: tokens.muted, fontSize: 11.5, marginTop: 2 }}>
                        {s.subtitle}
                        {st.spec && (chatting || st.phase === "loading") ? ` · Qwen2.5 ${st.spec.size}` : ""}
                    </div>
                </div>
                {chatting && st.messages.length > 0 && (
                    <button type="button" onClick={onClear} disabled={st.phase === "generating"} aria-label={s.clear} title={s.clear} style={{ ...iconButton(32), opacity: st.phase === "generating" ? 0.5 : 1 }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                        </svg>
                    </button>
                )}
                <button type="button" onClick={onClose} aria-label={s.close} title={s.close} style={{ ...iconButton(32), fontSize: 18, lineHeight: 1 }}>
                    ×
                </button>
            </div>

            {/* Body */}
            <div
                ref={listRef}
                role={chatting ? "log" : undefined}
                aria-live="off"
                style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}
            >
                {body}
            </div>

            {/* Composer */}
            {chatting && (
                <form onSubmit={onSubmit} style={{ display: "flex", gap: 8, alignItems: "flex-end", padding: "10px 12px", borderTop: `1px solid ${tokens.line}` }}>
                    <label htmlFor="asst-input" style={srOnly}>
                        {s.placeholder}
                    </label>
                    <textarea
                        id="asst-input"
                        ref={inputRef}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={onInputKey}
                        placeholder={s.placeholder}
                        rows={1}
                        maxLength={500}
                        style={{
                            flex: 1,
                            resize: "none",
                            minHeight: 38,
                            maxHeight: 110,
                            fieldSizing: "content",
                            boxSizing: "border-box",
                            padding: "9px 12px",
                            borderRadius: 10,
                            border: `1px solid ${tokens.line}`,
                            background: "rgba(20,26,60,0.6)",
                            color: tokens.ink,
                            fontFamily: tokens.font,
                            fontSize: sheet ? 16 : 13.5, // 16 px avoids iOS zoom on focus
                            outline: "none",
                        } as CSSProperties}
                    />
                    {st.phase === "generating" ? (
                        <button type="button" onClick={() => session.stop()} style={{ ...ghostBtn, height: 38 }}>
                            {s.stop}
                        </button>
                    ) : (
                        <button type="submit" disabled={!draft.trim()} style={{ ...primaryBtn, opacity: draft.trim() ? 1 : 0.5 }}>
                            {s.send}
                        </button>
                    )}
                </form>
            )}

            {/* Footer */}
            <div style={{ padding: "6px 16px 10px", display: "flex", flexWrap: "wrap", gap: "4px 12px", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ color: tokens.muted, fontSize: 11 }}>{chatting ? s.disclaimer : notice}</span>
                {canDelete && (
                    <button type="button" style={{ ...linkBtn, color: confirmDelete ? "#ff9b9b" : tokens.muted }} onClick={() => void onDelete()} onBlur={() => setConfirmDelete(false)}>
                        {confirmDelete ? s.confirmDelete : s.deleteModel}
                    </button>
                )}
            </div>

            <div aria-live="polite" style={srOnly}>
                {live}
            </div>
        </div>
        </>
    );
}
