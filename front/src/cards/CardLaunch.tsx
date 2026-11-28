// Card view "Play": a short 2D lift-off shown full screen while the voyage loads, instead of passing
// by the 3D cube. Pure CSS animation (no three.js: this ships in the Home chunk). A rocket shakes on
// its pad, lights its engine and climbs out of the top while the stars stretch into streaks; Home
// fades it out (`done`) once the voyage is drawing underneath. Reduced motion: a still rocket and a
// plain fade.

import { useEffect, useState } from "react";
import { useLang } from "../context/LangContext";

/** How long the lift-off plays before the voyage may show (ms); Home waits for it. */
export const LAUNCH_MIN_MS = 1700;
export const LAUNCH_MIN_MS_REDUCED = 300;
const FADE_MS = 450;

/** Deterministic star field (same on every launch; no Math.random in render). */
const STARS = Array.from({ length: 46 }, (_, i) => {
    const h = (n: number) => {
        const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
        return x - Math.floor(x);
    };
    return { x: h(1) * 100, y: h(2) * 100, s: 1 + h(3) * 2, d: h(4) * 0.6, o: 0.35 + h(5) * 0.65 };
});

const CSS = `
.cl-root { position: absolute; inset: 0; z-index: 40; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at 50% 110%, #2a1d5c 0%, #120d2e 45%, #060612 80%); transition: opacity ${FADE_MS}ms ease; }
.cl-root.cl-done { opacity: 0; pointer-events: none; }
.cl-star { position: absolute; border-radius: 99px; background: #fff; animation: cl-warp 1.7s cubic-bezier(.55,0,.9,.4) both; }
@keyframes cl-warp {
  0%, 35% { transform: translateY(0) scaleY(1); }
  100% { transform: translateY(70vh) scaleY(26); opacity: 0.15; }
}
.cl-stage { position: relative; width: 120px; height: 220px; }
.cl-rocket { position: absolute; left: 50%; bottom: 40px; width: 64px; margin-left: -32px; color: #f3eaff;
  filter: drop-shadow(0 0 14px rgba(167,139,250,.55)); animation: cl-shake .09s linear 0s 9 alternate, cl-lift 1.25s cubic-bezier(.6,0,.85,.35) .55s both; }
@keyframes cl-shake { from { transform: translateX(-1.5px); } to { transform: translateX(1.5px); } }
@keyframes cl-lift { from { transform: translateY(0); } to { transform: translateY(-75vh); } }
.cl-flame { position: absolute; left: 50%; top: 46px; width: 18px; height: 34px; margin-left: -9px; border-radius: 50% 50% 50% 50% / 30% 30% 70% 70%;
  background: radial-gradient(ellipse at 50% 25%, #fff 0%, #9be7ff 30%, #7c3aed 65%, transparent 72%);
  transform-origin: 50% 0; animation: cl-ignite .5s ease-out both, cl-flicker .08s linear .5s infinite alternate; }
@keyframes cl-ignite { from { transform: scaleY(0); opacity: 0; } to { transform: scaleY(1.2); opacity: 1; } }
@keyframes cl-flicker { from { transform: scaleY(1.05) scaleX(.92); } to { transform: scaleY(1.45) scaleX(1.05); } }
.cl-smoke { position: absolute; left: 50%; bottom: 18px; width: 160px; height: 40px; margin-left: -80px; border-radius: 50%;
  background: radial-gradient(ellipse, rgba(196,181,253,.45), transparent 70%); animation: cl-smoke 1.4s ease-out .35s both; }
@keyframes cl-smoke { from { transform: scale(.3); opacity: 0; } 30% { opacity: 1; } to { transform: scale(2.2, 1.4); opacity: 0; } }
.cl-pad { position: absolute; left: 50%; bottom: 30px; width: 90px; height: 6px; margin-left: -45px; border-radius: 6px; background: rgba(167,139,250,.5); box-shadow: 0 0 18px rgba(167,139,250,.6); }
.cl-caption { margin-top: 18px; color: #c4b5fd; font: 700 13px/1.4 system-ui, sans-serif; letter-spacing: 3px; text-transform: uppercase; animation: cl-pulse 1.2s ease-in-out infinite alternate; }
@keyframes cl-pulse { from { opacity: .55; } to { opacity: 1; } }
.cl-flash { position: absolute; inset: 0; background: radial-gradient(circle at 50% 40%, rgba(190,220,255,.9), rgba(59,130,246,.35) 40%, transparent 75%); opacity: 0; animation: cl-flash .5s ease-in 1.35s both; pointer-events: none; }
@keyframes cl-flash { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .cl-star, .cl-rocket, .cl-flame, .cl-smoke, .cl-caption, .cl-flash { animation: none !important; }
  .cl-flame { transform: scaleY(1.2); }
}
`;

/** A rocket seen from the side, nose up (the card's rocket icon, drawn larger). */
const rocket = (
    <svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M12 2c3 2.5 4.5 6 4.5 10v4h-9v-4c0-4 1.5-7.5 4.5-10z" fill="rgba(124,58,237,.35)" />
        <circle cx="12" cy="10" r="1.8" fill="#9be7ff" stroke="none" />
        <path d="M7.5 13L5 16v3l2.5-1.5M16.5 13l2.5 3v3l-2.5-1.5" fill="rgba(167,139,250,.5)" />
    </svg>
);

export default function CardLaunch({ done }: { done: boolean }) {
    const { t } = useLang();
    // Once faded out, stop painting (the voyage runs underneath).
    const [gone, setGone] = useState(false);
    useEffect(() => {
        if (!done) {
            setGone(false);
            return;
        }
        const id = window.setTimeout(() => setGone(true), FADE_MS + 50);
        return () => window.clearTimeout(id);
    }, [done]);
    if (gone) return null;
    return (
        <div className={`cl-root${done ? " cl-done" : ""}`} aria-hidden={done || undefined}>
            <style>{CSS}</style>
            {STARS.map((s, i) => (
                <span
                    key={i}
                    className="cl-star"
                    style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, opacity: s.o, animationDelay: `${s.d * 0.3}s` }}
                />
            ))}
            <div className="cl-stage">
                <div className="cl-pad" />
                <div className="cl-smoke" />
                <div className="cl-rocket">
                    {rocket}
                    <div className="cl-flame" />
                </div>
            </div>
            <div className="cl-caption" role="status">
                {t.cards.gameLaunching}
            </div>
            <div className="cl-flash" />
        </div>
    );
}
