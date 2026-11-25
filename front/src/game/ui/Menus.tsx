// Pause menu and game-over screen (modal dialogs).

import { pill, tokens } from "../../components/ui/styles";
import type { Lang, Translations } from "../../i18n/translations";
import type { OverStats } from "../host/GameHost";
import { Dialog, primaryBtn, secondaryBtn } from "./Dialog";
import { fmtNum, fmtTime } from "./format";

const title = { margin: "0 0 16px", fontSize: 20, fontWeight: 900, letterSpacing: 4, textTransform: "uppercase" as const };
const col = { display: "flex", flexDirection: "column" as const, gap: 10, alignItems: "stretch" };

export function PauseMenu({ t, onResume, onQuit }: { t: Translations; onResume(): void; onQuit(): void }) {
    const g = t.game;
    return (
        <Dialog label={g.paused} width={300}>
            <h2 style={title}>{g.paused}</h2>
            <div style={col}>
                <button type="button" className="cg-btn" data-autofocus style={primaryBtn} onClick={onResume} aria-keyshortcuts="Escape">
                    {g.resume}
                </button>
                <button type="button" className="cg-btn" style={secondaryBtn} onClick={onQuit}>
                    {g.backToCube}
                </button>
            </div>
        </Dialog>
    );
}

export function GameOver({ t, lang, stats, onRetry, onQuit }: { t: Translations; lang: Lang; stats: OverStats; onRetry(): void; onQuit(): void }) {
    const g = t.game;
    const row = (k: string, v: string) => (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, fontSize: 13, padding: "4px 0", borderBottom: `1px solid ${tokens.line}` }}>
            <span style={{ color: "rgba(214,224,255,0.78)" }}>{k}</span>
            <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{v}</span>
        </div>
    );
    return (
        <Dialog label={g.gameOver} width={340}>
            <h2 style={title}>{g.gameOver}</h2>
            <div style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "rgba(214,224,255,0.78)" }}>{g.score}</div>
            <div style={{ fontSize: 42, fontWeight: 900, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{fmtNum(stats.score, lang)}</div>
            <div style={{ margin: "8px 0 14px", display: "flex", justifyContent: "center", alignItems: "center", gap: 8, fontSize: 13 }}>
                <span style={{ color: "rgba(214,224,255,0.78)" }}>
                    {g.best} <b style={{ color: tokens.ink, fontVariantNumeric: "tabular-nums" }}>{fmtNum(stats.best, lang)}</b>
                </span>
                {stats.newBest && <span style={{ ...pill, height: 26, cursor: "default", color: "#fde68a", borderColor: "rgba(251,191,36,0.7)", background: "rgba(251,191,36,0.15)" }}>{g.newBest}</span>}
            </div>
            <div style={{ textAlign: "left", marginBottom: 18 }}>
                {row(g.waveReached, String(stats.wave))}
                {row(g.kills, fmtNum(stats.kills, lang))}
                {row(g.time, fmtTime(stats.time))}
                {row(g.maxCombo, String(stats.maxCombo))}
            </div>
            <div style={col}>
                <button type="button" className="cg-btn" data-autofocus style={primaryBtn} onClick={onRetry}>
                    {g.retry}
                </button>
                <button type="button" className="cg-btn" style={secondaryBtn} onClick={onQuit}>
                    {g.backToCube}
                </button>
            </div>
        </Dialog>
    );
}
