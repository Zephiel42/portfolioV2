// Covers the stage while the 3D chunk downloads and the engine draws its first frame; fades out on
// ready. On a chunk load failure it offers a retry or a way back to the card view.
import { useLang } from "../context/LangContext";
import { tokens } from "../components/ui/styles";

const CSS = `
.cl-root {
    position: absolute; inset: 0; z-index: 5;
    display: flex; align-items: center; justify-content: center;
    background: #060612; color: ${tokens.ink}; font-family: ${tokens.font};
    transition: opacity .25s ease, visibility 0s linear 0s;
}
.cl-root.cl-done { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .25s ease, visibility 0s linear .25s; }
/* Fast loads never flash the text: it only appears after a short delay. */
.cl-box { display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; padding: 0 16px; animation: cl-in .2s .35s ease both; }
.cl-error .cl-box { animation: none; }
.cl-text { margin: 0; color: #c9d3ee; font-size: 14px; line-height: 1.45; }
.cl-ring {
    width: 20px; height: 20px; border-radius: 50%; box-sizing: border-box;
    border: 2px solid rgba(138,184,255,0.25); border-top-color: #8ab8ff;
    animation: cl-spin .9s linear infinite;
}
.cl-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.cl-btn {
    height: 40px; padding: 0 18px; border-radius: 999px;
    border: 1px solid rgba(59,130,246,0.5); background: rgba(59,130,246,0.14); color: #dbe5ff;
    font: inherit; font-size: 12px; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase;
    cursor: pointer;
}
.cl-btn:hover { background: rgba(59,130,246,0.26); }
.cl-btn:focus { outline: none; }
.cl-btn:focus-visible { outline: 2px solid #8ab8ff; outline-offset: 3px; }
@keyframes cl-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes cl-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
    .cl-root, .cl-root.cl-done { transition: none; }
    .cl-ring { animation: none; }
}
`;

interface Props {
    /** Engine ready: fade out (stays mounted, hidden, while the cube is shown). */
    done: boolean;
    error: boolean;
    onRetry: () => void;
    onCards: () => void;
}

export default function CubeLoading({ done, error, onRetry, onCards }: Props) {
    const { t } = useLang();
    const cls = `cl-root${done && !error ? " cl-done" : ""}${error ? " cl-error" : ""}`;
    return (
        <div className={cls} aria-hidden={done && !error ? true : undefined}>
            <style>{CSS}</style>
            <div className="cl-box">
                {/* Only while loading: a hidden ring would keep spinning beside the WebGL loop. */}
                {!error && !done && <span className="cl-ring" aria-hidden="true" />}
                <p role="status" className="cl-text">
                    {done && !error ? "" : error ? t.cards.cubeError : t.cards.loadingCube}
                </p>
                {error && (
                    <div className="cl-actions">
                        <button type="button" className="cl-btn" onClick={onRetry}>
                            {t.cards.retry}
                        </button>
                        <button type="button" className="cl-btn" onClick={onCards}>
                            {t.cards.backToCards}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
