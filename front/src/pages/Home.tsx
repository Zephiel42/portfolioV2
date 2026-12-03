import { Suspense, lazy, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
// Type-only: the 3D world (and three.js) is a separate chunk, loaded only in cube mode (loadWorld).
import type { GameBridge, ShipPhase, WorldCanvasHandle } from "../world/react/WorldCanvas";
import { START, type PadLayout } from "../world/layout/worldLayout";
import type { FaceId } from "../world/layout/faceFrames";
import EmbeddedPanel from "../components/EmbeddedPanel";
import { CLOSE_PANEL_MESSAGE } from "../components/BackHint";
import FaceHud, { FaceList, padLabel } from "../components/FaceHud";
import TopBar from "../components/TopBar";
import ShipControls from "../components/ShipControls";
import { CardsIcon } from "../components/ModeSwitch";
import { glassPanel, iconButton, tokens } from "../components/ui/styles";
import CardMode from "../cards/CardMode";
import CardLaunch, { LAUNCH_MIN_MS, LAUNCH_MIN_MS_REDUCED } from "../cards/CardLaunch";
import CubeLoading from "../cards/CubeLoading";
import { parseSection } from "../cards/cardModel";
import { useViewMode } from "../cards/useViewMode";
import { hasWebGL } from "../cards/webgl";
import type { ViewMode } from "../cards/viewMode";
import { useLang } from "../context/LangContext";
import { useToast } from "../hooks/useToast";
import { useNarrow } from "../hooks/useNarrow";
// Only the launcher button is part of this chunk; the drawer and the AI engine load on first open.
import ChatLauncher, { type ChatOpenState } from "../assistant/ui/ChatLauncher";

const HINT_KEY = "cw.hintSeen";
let hintShownThisSession = false; // survives StrictMode remounts and blocked storage

function shouldShowHint(): boolean {
    if (hintShownThisSession) return false;
    try {
        if (localStorage.getItem(HINT_KEY) === "1") return false;
    } catch {}
    return true;
}
function markHintSeen(): void {
    hintShownThisSession = true;
    try {
        localStorage.setItem(HINT_KEY, "1");
    } catch {}
}

// The 3D world (WorldCanvas + WorldEngine + three.js): its own chunk, so the card view never downloads
// it. Kept in state rather than React.lazy: a failed chunk shows a retry instead of needing an error
// boundary. HomeGate / Welcome prefetch it when the visit will likely start in the cube.
type WorldModule = typeof import("../world/react/WorldCanvas");
type WorldComponent = WorldModule["default"];
let worldModule: Promise<WorldModule> | null = null;
let worldCached: WorldComponent | null = null;
function loadWorld(): Promise<WorldModule> {
    if (!worldModule) {
        worldModule = import("../world/react/WorldCanvas")
            .then((m) => {
                worldCached = m.default;
                return m;
            })
            .catch((err: unknown) => {
                worldModule = null; // allow a retry
                throw err;
            });
    }
    return worldModule;
}
// Cube control hover / focus: warm the 3D chunk, unless this device cannot run it.
const prefetchWorld = () => {
    if (hasWebGL()) void loadWorld().catch(() => {});
};

// "Voyage", the space flight game: its own chunk (three is already shared), fetched when the cube
// boards the ship (prefetch) or on Launch. Never rendered on the server (client state gated).
type GameModule = typeof import("../game/ui/SpaceGame");
type GameDebug = NonNullable<import("../game/ui/SpaceGame").SpaceGameProps["debug"]>;
let gameModule: Promise<GameModule> | null = null;
function loadGame(): Promise<GameModule> {
    if (!gameModule) {
        gameModule = import("../game/ui/SpaceGame").catch((err: unknown) => {
            gameModule = null; // allow a retry
            throw err;
        });
    }
    return gameModule;
}
const SpaceGame = lazy(loadGame);

/**
 * Debug entries (harmless; for screenshots and testing):
 *   ?launch        board the ship and launch at once (with the take-off)
 *   ?launch=arena  ... and skip the take-off, straight into the voyage
 *   &sector=N      start the voyage in sector N (1 departure ... 6 arrival)
 *   &demo=S        pre-simulate S seconds with the autopilot (headless browsers deliver few frames)
 *   &autopilot     keep flying hands-free (screenshots)
 *   &seed=N        fly the voyage generated from seed N instead of the curated one
 *   &quality=low|high  force the game's graphics quality
 * View entries:
 *   ?mode=cards|cube    view override for this visit (not remembered; dropped on the first switch)
 *   ?section=projects   section shown first (face id or slug: profile, experience, projects,
 *                       education, skills, game); in the cube, the face it turns to
 */
function debugParams(): { launch: boolean; game: GameDebug } {
    if (typeof location === "undefined") return { launch: false, game: {} };
    const q = new URLSearchParams(location.search);
    const num = (k: string, max: number) => {
        const v = Number(q.get(k));
        return q.has(k) && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : undefined;
    };
    const sector = num("sector", 6);
    const quality = q.get("quality");
    return {
        launch: q.has("launch"),
        game: {
            skipTakeoff: q.get("launch") === "arena",
            startSector: sector && sector >= 1 ? sector : undefined,
            demoSeconds: num("demo", 200),
            autopilot: q.has("autopilot") || undefined,
            seed: num("seed", 0xffffffff),
            quality: quality === "low" || quality === "high" ? quality : undefined,
        },
    };
}

const initialSection = (): FaceId =>
    (typeof location !== "undefined" && parseSection(new URLSearchParams(location.search).get("section"))) || START.face;

const isCoarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

/** Focus is on nothing (its control unmounted): <body>, or a detached element. */
const focusLost = () => {
    const a = document.activeElement;
    return !a || a === document.body || !a.isConnected;
};
/** After a switch that removed the focused control: hand focus to the card view's selected tab. */
const focusSectionTabIfLost = (face: FaceId) =>
    requestAnimationFrame(() => {
        if (focusLost()) document.getElementById(`cm-tab-${face}`)?.focus({ preventScroll: true });
    });

/** Card view "Play": the hidden cube engine sits above the cards (under the game and the lift-off). */
const SOLO_WORLD: CSSProperties = { zIndex: 25, background: "#060612" };

/** The AI guide's launcher is hidden for now (the assistant code stays; flip to bring it back). */
const ASSISTANT_VISIBLE = false;

const srOnly: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", margin: -1, whiteSpace: "nowrap" };

const zoomBtn = (narrow: boolean): CSSProperties => ({
    ...iconButton(narrow ? 44 : 36),
    ...glassPanel,
    borderRadius: 10,
    color: tokens.ink,
    fontSize: 20,
    lineHeight: 1,
});

/** Cube engine that never reports ready (hidden tab, stalled frame): stop covering it after this. */
const LOADER_SAFETY_MS = 8000;
/** Card view "Play": pause between the turn to the game face and the jump into the ship. */
const BOARD_DELAY_MS = 650;

export default function Home() {
    const { t, lang } = useLang();
    const narrow = useNarrow();
    const view = useViewMode();
    const cube = view.mode === "cube";
    const worldRef = useRef<WorldCanvasHandle>(null);
    const [World, setWorld] = useState<WorldComponent | null>(() => worldCached);
    const [cubeReady, setCubeReady] = useState(false);
    const [cubeError, setCubeError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    // Card view section (also where the cube turns when switching to it).
    const [section, setSection] = useState<FaceId>(initialSection);
    // Sr-only announcement of a user switch.
    const [announce, setAnnounce] = useState("");
    // What the next cube engine does once ready: turn to a face, then maybe board the ship.
    const pendingCube = useRef<{ face?: FaceId; board?: boolean } | null>(null);
    // Face the engine is turning to after onReady, until its viewFace event reports it (or another face).
    const turnTarget = useRef<FaceId | null>(null);
    const pendingInit = useRef(false);
    if (!pendingInit.current) {
        pendingInit.current = true;
        if (cube && section !== START.face) pendingCube.current = { face: section };
    }
    const boardPending = useRef(false);
    const boardTimer = useRef<number | undefined>(undefined);
    // The control that started this cube load unmounts (Play, the loader's Try again): focus the canvas once ready.
    const focusCubeOnReady = useRef(false);
    const [face, setFace] = useState<FaceId>(START.face);
    const [cubeFace, setCubeFace] = useState<FaceId>(START.face);
    const [panel, setPanel] = useState<{ label: string; path: string } | null>(null);
    const [hint, setHint] = useState(false);
    const { msg: toast, show: showToast } = useToast();
    const tRef = useRef(t);
    tRef.current = t;
    const faceRef = useRef(face);
    faceRef.current = face;
    const sectionRef = useRef(section);
    sectionRef.current = section;
    const modeRef = useRef(view.mode);
    modeRef.current = view.mode;
    const returnFocus = useRef<HTMLElement | null>(null);
    const [chat, setChat] = useState<ChatOpenState>({ open: false, sheet: false });
    // Spaceship on the game face (engine "ship" events). "boarded" shows the Launch / Exit controls.
    const [ship, setShip] = useState<ShipPhase>("none");
    // Space game running (take-off, voyage, landing). The world UI is hidden meanwhile.
    const [game, setGame] = useState<{ bridge: GameBridge; debug: GameDebug; solo: boolean } | null>(null);
    // Card view "Play": the voyage straight from the cards. The cube engine mounts hidden under a 2D
    // lift-off ("launch"), boards at once and starts in space; "flying" fades the lift-off out; when
    // the voyage ends the engine unmounts and the cards come back. Never shows the cube.
    const [solo, setSolo] = useState<"launch" | "flying" | null>(null);
    const soloRef = useRef(solo);
    soloRef.current = solo;
    const soloStart = useRef(0);
    const soloReturn = useRef<HTMLElement | null>(null);
    const [launching, setLaunching] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const debugLaunch = useRef(debugParams().launch);

    const clearBoardTimer = useCallback(() => {
        if (boardTimer.current !== undefined) window.clearTimeout(boardTimer.current);
        boardTimer.current = undefined;
    }, []);
    useEffect(() => clearBoardTimer, [clearBoardTimer]);

    // ── 3D chunk: loaded when the cube is shown ────────────────────────────
    useEffect(() => {
        if (!(cube || solo) || World) return;
        let alive = true;
        setCubeError(false);
        loadWorld()
            .then((m) => {
                if (alive) setWorld(() => m.default);
            })
            .catch((err: unknown) => {
                console.warn("[cube-world] the 3D chunk failed to load", err);
                if (!alive) return;
                if (soloRef.current) {
                    setSolo(null);
                    showToast(tRef.current.game.loadError);
                } else setCubeError(true);
            });
        return () => {
            alive = false;
        };
    }, [cube, solo, World, loadAttempt, showToast]);

    useEffect(() => {
        if (!cube || !World || cubeReady) return;
        const id = window.setTimeout(() => setCubeReady(true), LOADER_SAFETY_MS);
        return () => window.clearTimeout(id);
    }, [cube, World, cubeReady]);

    // ── Panel: open pauses the engine, close restores focus ────────────────
    const openPanel = useCallback((label: string, path: string) => {
        const active = document.activeElement;
        returnFocus.current = active instanceof HTMLElement && active !== document.body ? active : null;
        setPanel({ label, path });
    }, []);
    const closePanel = useCallback(() => {
        setPanel(null);
        const el = returnFocus.current;
        returnFocus.current = null;
        requestAnimationFrame(() => {
            if (el && el.isConnected) el.focus({ preventScroll: true });
            else if (worldRef.current) worldRef.current.focus();
            else document.getElementById(`cm-tab-${sectionRef.current}`)?.focus({ preventScroll: true });
        });
    }, []);
    const openPad = useCallback((pad: PadLayout) => openPanel(padLabel(tRef.current, pad), pad.path), [openPanel]);

    useEffect(() => {
        if (!panel) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.preventDefault();
                closePanel();
            }
        };
        // The "← back to the portfolio" link inside the panel's page asks to close it (BackHint).
        const onMessage = (e: MessageEvent) => {
            if (e.origin === window.location.origin && e.data?.type === CLOSE_PANEL_MESSAGE) closePanel();
        };
        window.addEventListener("keydown", onKey);
        window.addEventListener("message", onMessage);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("message", onMessage);
        };
    }, [panel, closePanel]);

    // ── Engine ready: pending turn / boarding, else the one-time hint ──────
    const onReady = useCallback(() => {
        // A fresh engine (first mount or a context-loss remount) starts with the cube out of the ship,
        // and any running game ends (its host saves the best score as it unmounts).
        setShip("none");
        setGame(null);
        setLaunching(false);
        setCubeReady(true);
        if (soloRef.current === "launch") {
            // Card view Play: straight aboard and away (the lift-off animation covers the cube).
            worldRef.current?.boardInstantly();
            setTimeout(() => launchRef.current(), 0);
            return;
        }
        if (soloRef.current === "flying") {
            // The engine was rebuilt mid-voyage (context loss): the voyage is gone, back to the cards.
            setSolo(null);
            return;
        }
        if (focusCubeOnReady.current) {
            focusCubeOnReady.current = false;
            requestAnimationFrame(() => {
                if (focusLost()) worldRef.current?.focus();
            });
        }
        if (debugLaunch.current) {
            debugLaunch.current = false;
            pendingCube.current = null;
            worldRef.current?.boardInstantly();
            setTimeout(() => launchRef.current(), 0);
            return;
        }
        const pending = pendingCube.current;
        pendingCube.current = null;
        if (pending) {
            if (pending.face && pending.face !== START.face) {
                turnTarget.current = pending.face;
                worldRef.current?.rotateToFace(pending.face);
            }
            if (pending.board) {
                boardPending.current = true;
                // Do not leave a stale boarding request if the turn never lands on the game face.
                clearBoardTimer();
                boardTimer.current = window.setTimeout(() => {
                    boardPending.current = false;
                    boardTimer.current = undefined;
                }, 5000);
                return; // straight into the ship: no "how to move" hint
            }
        }
        if (!shouldShowHint()) return;
        markHintSeen();
        setHint(true);
    }, [clearBoardTimer]);
    useEffect(() => {
        if (!hint) return;
        const id = setTimeout(() => setHint(false), narrow ? 9000 : 7000); // phones: one more line to read
        return () => clearTimeout(id);
    }, [hint, narrow]);

    // HUD face = the face shown to the viewer (single source of truth: the engine's viewFace event,
    // which covers HUD buttons, keys 1-6, arrows, trackball drags, auto-orient and context-loss remounts).
    const onViewFace = useCallback(
        (f: FaceId) => {
            setFace(f);
            faceRef.current = f; // read by a switch before the next render
            // The opening turn has landed, or the visitor took over (any face but the start one).
            if (turnTarget.current && (f === turnTarget.current || f !== START.face)) turnTarget.current = null;
            if (boardPending.current && f === "back") {
                boardPending.current = false;
                clearBoardTimer();
                // Same public call as the HUD's Board button (the game itself is untouched).
                boardTimer.current = window.setTimeout(() => {
                    boardTimer.current = undefined;
                    worldRef.current?.boardShip();
                }, prefersReducedMotion() ? 0 : BOARD_DELAY_MS);
            }
        },
        [clearBoardTimer],
    );
    const onCubeFace = useCallback((f: FaceId) => setCubeFace(f), []);
    const gameRef = useRef(game);
    gameRef.current = game;
    const onJumpFail = useCallback(() => {
        if (!gameRef.current) showToast(tRef.current.ui.cantReach);
    }, [showToast]);
    const goToFace = useCallback((f: FaceId) => {
        worldRef.current?.rotateToFace(f);
        setFace(f);
    }, []);

    // ── View mode ───────────────────────────────────────────────────────────
    /** Leaving the cube: the engine unmounts (GPU freed), so every cube-only state resets. */
    const resetCubeState = useCallback(() => {
        setShip("none");
        setGame(null);
        setLaunching(false);
        setLoadFailed(false);
        setHint(false);
        setCubeReady(false);
        setCubeFace(START.face);
        clearBoardTimer();
        boardPending.current = false;
        pendingCube.current = null;
        turnTarget.current = null;
    }, [clearBoardTimer]);

    const { setMode, forceCards } = view;
    /**
     * The face the visitor is on in the cube: the engine's reported face once it has drawn and turned,
     * else the face it was about to turn to (a cube left while loading or during its opening turn, or
     * failing before its first frame).
     */
    const cubeTarget = () => pendingCube.current?.face ?? turnTarget.current ?? faceRef.current;
    const switchMode = useCallback(
        (m: ViewMode, opts?: { face?: FaceId; board?: boolean }) => {
            if (m === modeRef.current) return;
            if (m === "cards") {
                const target = cubeTarget(); // the viewed face: the back face lands on the Game section
                setSection(target);
                resetCubeState();
                setMode(m);
                setAnnounce(tRef.current.cards.nowCards);
                focusSectionTabIfLost(target); // e.g. the loader's "Back to cards"
                return;
            }
            if (!setMode(m)) {
                // No WebGL: cards are forced; the switch disappears and the card view's notice (a status
                // region) says why, so no second announcement.
                setAnnounce("");
                focusSectionTabIfLost(sectionRef.current);
                return;
            }
            pendingCube.current = { face: opts?.face ?? sectionRef.current, board: !!opts?.board };
            focusCubeOnReady.current = !!opts?.board; // Play unmounts with the card view
            setCubeReady(false);
            setCubeError(false);
            setFace(START.face);
            setAnnounce(tRef.current.cards.nowCube);
        },
        [resetCubeState, setMode],
    );
    const onFatal = useCallback(
        (error: unknown) => {
            console.warn("[cube-world] falling back to the card view:", error);
            const target = cubeTarget();
            setSection(target);
            setSolo(null);
            resetCubeState();
            forceCards();
            focusSectionTabIfLost(target);
        },
        [resetCubeState, forceCards],
    );

    // ── Spaceship ───────────────────────────────────────────────────────────
    const onShip = useCallback((phase: ShipPhase) => setShip(phase), []);
    const boardShip = useCallback(() => worldRef.current?.boardShip(), []);
    const exitShip = useCallback(() => {
        worldRef.current?.exitShip();
        worldRef.current?.focus();
    }, []);
    /**
     * Launch: wait for the game chunk ("Preparing launch…"), then "boarded" -> "away" in the engine and
     * mount the game, which takes over the canvas (take-off, voyage, landing). On a load failure the
     * ship stays boarded and Launch retries. When the ship has landed the game unmounts (onGameDone)
     * and the cube is aboard again, with Launch / Exit available.
     */
    const launchGame = useCallback(async () => {
        if (gameRef.current || launching) return;
        setLaunching(true);
        setLoadFailed(false);
        try {
            await loadGame();
        } catch (err) {
            console.warn("[ship] the game chunk failed to load", err);
            setLaunching(false);
            setLoadFailed(true);
            if (soloRef.current) {
                setSolo(null);
                showToast(tRef.current.game.loadError);
            }
            return;
        }
        setLaunching(false);
        const w = worldRef.current;
        if (!w || !w.launchShip()) {
            if (soloRef.current) setSolo(null);
            return;
        }
        setChat({ open: false, sheet: false }); // the launcher unmounts during the game
        setHint(false);
        setGame({ bridge: w.getGameBridge(), debug: debugParams().game, solo: !!soloRef.current });
    }, [launching, showToast]);
    const launchRef = useRef(launchGame);
    launchRef.current = launchGame;
    const onGameDone = useCallback(() => {
        setGame(null);
        if (soloRef.current) {
            // Back to the cards: the hidden engine unmounts with every cube-only state.
            setSolo(null);
            resetCubeState();
            const back = soloReturn.current;
            soloReturn.current = null;
            requestAnimationFrame(() => {
                if (back?.isConnected) back.focus({ preventScroll: true });
                else focusSectionTabIfLost(sectionRef.current);
            });
            return;
        }
        requestAnimationFrame(() => worldRef.current?.focus());
    }, [resetCubeState]);

    /** Card view "Play" (see `solo`). */
    const playFromCards = useCallback(() => {
        if (soloRef.current || gameRef.current) return;
        const a = document.activeElement;
        soloReturn.current = a instanceof HTMLElement && a !== document.body ? a : null;
        soloStart.current = performance.now();
        setCubeReady(false);
        setCubeError(false);
        setSolo("launch");
        loadGame().catch(() => {}); // launchGame awaits the same promise
    }, []);
    // The voyage is drawing under the lift-off: let the animation finish, then fade it out.
    useEffect(() => {
        if (solo !== "launch" || !game) return;
        const min = prefersReducedMotion() ? LAUNCH_MIN_MS_REDUCED : LAUNCH_MIN_MS;
        const wait = Math.max(0, min - (performance.now() - soloStart.current)) + 350;
        const id = window.setTimeout(() => setSolo("flying"), wait);
        return () => window.clearTimeout(id);
    }, [solo, game]);

    // Prefetch the game once aboard (fire and forget; Launch awaits the same promise).
    useEffect(() => {
        if (ship === "boarded") loadGame().catch(() => {});
        if (ship !== "boarded") setLoadFailed(false);
    }, [ship]);

    // Escape while aboard = Exit, unless a panel or the assistant owns Escape.
    const aboard = ship === "boarding" || ship === "boarded";
    useEffect(() => {
        if (!aboard || panel || chat.open || game) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            e.preventDefault();
            exitShip();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [aboard, panel, chat.open, game, exitShip]);

    const openResume = () => openPanel(t.ui.quickResume, "/quick-resume");
    // Hint/toast lane: clear of the FaceHud (bottom-left, 304 px wide on desktop) and the zoom column (right);
    // on phones it sits under the top bar (the HUD owns the bottom edge, pinch replaces the zoom buttons),
    // leaving the right edge to the assistant launcher (44 px + gaps).
    const hintLane: CSSProperties = narrow
        ? { left: "calc(60px + env(safe-area-inset-left, 0px))", right: "calc(60px + env(safe-area-inset-right, 0px))", top: "calc(70px + env(safe-area-inset-top, 0px))" }
        : { left: 336, right: 68, bottom: 24 };
    // On phones the ship controls get the full width under the top bar (two buttons must fit on 320 px).
    const shipLane: CSSProperties = { ...hintLane, left: "calc(12px + env(safe-area-inset-left, 0px))", right: "calc(12px + env(safe-area-inset-right, 0px))" };
    // Ship controls take the hint lane's slot; the hint / toast moves out of their way.
    const inGame = !!game;
    const showShipControls = cube && ship === "boarded" && !inGame;
    const toastLane: CSSProperties = !showShipControls
        ? hintLane
        : narrow
          ? { ...hintLane, top: "calc(126px + env(safe-area-inset-top, 0px))" }
          : { ...hintLane, bottom: 84 };
    // The cube's HUD waits for the first frame (the loader covers the stage until then).
    const cubeUi = cube && cubeReady && !inGame;

    // While the panel is open, the world UI behind it is inert (no focus, no clicks, hidden from AT).
    const backgroundRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = backgroundRef.current;
        if (!el) return;
        if (panel || solo) el.setAttribute("inert", "");
        else el.removeAttribute("inert");
    }, [panel, solo]);

    // While the assistant's modal sheet is open, the cube UI under it is inert too (the assistant
    // stays outside this wrapper, so it keeps working).
    const worldUiRef = useRef<HTMLDivElement>(null);
    const chatModal = chat.open && chat.sheet;
    useEffect(() => {
        const el = worldUiRef.current;
        if (!el) return;
        if (chatModal) el.setAttribute("inert", "");
        else el.removeAttribute("inert");
    }, [chatModal]);

    return (
        <main className="scene-root" style={{ background: "#060612" }}>
            <h1 style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", margin: -1 }}>
                Matys Grangaud · portfolio
            </h1>

            {/* display: contents keeps the absolutely positioned children relative to <main>. */}
            <div ref={backgroundRef} style={{ display: "contents" }}>
            <div ref={worldUiRef} style={{ display: "contents" }}>
            {(cube || solo) && World && (
                <World
                    ref={worldRef}
                    style={cube ? undefined : SOLO_WORLD}
                    lang={lang}
                    paused={!!panel}
                    onReady={onReady}
                    onPadEnter={openPad}
                    onViewFace={onViewFace}
                    onFaceChange={onCubeFace}
                    onJumpFail={onJumpFail}
                    onFatal={onFatal}
                    onShip={onShip}
                />
            )}
            {cube && (
                <CubeLoading
                    done={cubeReady}
                    error={cubeError}
                    onRetry={() => {
                        focusCubeOnReady.current = true; // the retry button unmounts
                        setLoadAttempt((n) => n + 1);
                    }}
                    onCards={() => switchMode("cards")}
                />
            )}

            {/* Right after the canvas in tab order: Tab from the cube reaches Launch first. */}
            {showShipControls && (
                <ShipControls
                    narrow={narrow}
                    onLaunch={() => void launchGame()}
                    onExit={exitShip}
                    style={narrow ? shipLane : hintLane}
                    busy={launching}
                    error={loadFailed}
                />
            )}
            <div role="status" style={srOnly}>
                {!cube || inGame ? "" : ship === "boarded" ? (launching ? t.game.loading : loadFailed ? t.game.loadError : t.ui.shipAboardSr) : ship === "boarding" ? t.ui.shipBoarding : ""}
            </div>
            <div role="status" style={srOnly}>
                {announce}
            </div>

            {/* Crawlable copy of every page link (screen readers skip it in card mode: the cards are the same links). */}
            <FaceList ariaHidden={!cube} />

            {!inGame && (
                <TopBar
                    narrow={narrow}
                    onResume={openResume}
                    onInfo={() => openPanel(t.ui.aboutSite, "/info")}
                    mode={view.mode}
                    onMode={switchMode}
                    hideSwitch={view.forced}
                    onCubeIntent={prefetchWorld}
                />
            )}

            {/* After the top bar in the DOM, so the tab order follows the visual order (bar, tabs, cards). */}
            {!cube && (
                <CardMode
                    narrow={narrow}
                    section={section}
                    onSection={setSection}
                    onOpen={openPanel}
                    onPlay={playFromCards}
                    notice={view.forced ? t.cards.cubeUnavailable : undefined}
                />
            )}

            {cubeUi && <FaceHud face={face} cubeFace={cubeFace} narrow={narrow} onPad={openPad} onFace={goToFace} ship={ship} onBoard={boardShip} />}

            {cubeUi && !narrow && (
                <div
                    onPointerDown={stop}
                    style={{
                        position: "absolute",
                        zIndex: 10,
                        right: 16,
                        bottom: 16,
                        // Under the desktop drawer while it is open.
                        visibility: chat.open ? "hidden" : undefined,
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                    }}
                >
                    <button type="button" aria-label="Zoom in" style={zoomBtn(narrow)} onClick={() => worldRef.current?.zoomBy(1 / 1.15)}>
                        +
                    </button>
                    <button type="button" aria-label="Zoom out" style={zoomBtn(narrow)} onClick={() => worldRef.current?.zoomBy(1.15)}>
                        −
                    </button>
                </div>
            )}

            {(hint || toast) && cube && !inGame && (
                <div
                    style={{
                        ...toastLane,
                        position: "absolute",
                        zIndex: 20,
                        display: "flex",
                        justifyContent: "center",
                        // Never steals clicks from the HUD / zoom buttons; the hint times out on its own.
                        pointerEvents: "none",
                    }}
                >
                    <div
                        role="status"
                        style={{
                            ...glassPanel,
                            maxWidth: "100%",
                            boxSizing: "border-box",
                            textAlign: "center",
                            color: "#e8eeff",
                            padding: "9px 18px",
                            fontSize: 13,
                            border: "1px solid rgba(59,130,246,0.45)",
                            boxShadow: "0 0 22px rgba(59,130,246,0.35)",
                        }}
                    >
                        {toast ?? (isCoarsePointer() ? t.ui.hintWorldTouch : t.ui.hintWorld)}
                        {/* Phones: the Cube / Cards switch is an unlabelled icon in the bar, so say where it is. */}
                        {!toast && narrow && (
                            <span style={{ display: "block", marginTop: 4, color: "#c9d3ee" }}>
                                {t.cards.switchCue.split("{icon}").map((part, i) => (
                                    <span key={i}>
                                        {i > 0 && (
                                            <span style={{ display: "inline-flex", verticalAlign: "-3px", margin: "0 2px", color: tokens.accentSoft }}>
                                                <CardsIcon size={15} />
                                                <span style={srOnly}>{t.cards.modeCards}</span>
                                            </span>
                                        )}
                                        {part}
                                    </span>
                                ))}
                            </span>
                        )}
                    </div>
                </div>
            )}

            </div>

            {/* AI guide: inside the panel's inert wrapper, so a page opened from a citation sits on top of it. */}
            {ASSISTANT_VISIBLE && !inGame && (
                <ChatLauncher narrow={narrow} onCite={openPanel} panelOpen={!!panel} onOpenChange={setChat} placement={cube ? "cube" : "cards"} />
            )}
            </div>

            {game && (cube || solo) && (
                <Suspense fallback={null}>
                    <SpaceGame bridge={game.bridge} debug={game.debug} solo={game.solo} onDone={onGameDone} />
                </Suspense>
            )}

            {solo && <CardLaunch done={solo === "flying"} />}

            {panel && <EmbeddedPanel label={panel.label} path={panel.path} onClose={closePanel} />}
        </main>
    );
}
