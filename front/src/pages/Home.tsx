import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import ThreeEngine, {
    ThreeEngineHandle,
    SceneObject,
} from "../engine/ThreeEngine";
import OrientationGizmo, { GizmoFace, GizmoHandle } from "../engine/OrientationGizmo";
import LangButton from "../components/LangButton";
import InfoButton from "../components/InfoButton";
import EmbeddedPanel from "../components/EmbeddedPanel";
import GameHUD from "../components/game/GameHUD";
import { useLang } from "../context/LangContext";
import {
    ApiObject,
    buildObject,
    makeCrossMarker,
    makeLabel,
} from "./sceneHelpers";
import { useGame } from "./game/useGame";
import { useToast } from "../hooks/useToast";
import { useDust } from "../hooks/useDust";
import SplashScreen from "../components/SplashScreen";
import { useNarrow } from "../hooks/useNarrow";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const MAX_JUMP_RANGE = 20;
const MAX_ARC_HEIGHT = 6;
const JUMP_DURATION_MS = 900;
const BLOCK_RADIUS = 2.0; // units: can't land within this of a non-movable object
const INTERACT_RANGE = 5.0; // units: max 2D distance to interact with an object
const WORLD_BOUNDS = 24; // must stay inside the visible boundary (pillars at 25)

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface LoadedEntry {
    label: string;
    movable: boolean;
    apiId: number;
    mesh: THREE.Mesh;
    path?: string;
}

interface JumpState {
    from: THREE.Vector3; // XZ current pos, Y = baseY
    to: THREE.Vector3; // XZ destination, Y = baseY
    startTime: number;
    duration: number;
    arcHeight: number;
    baseY: number; // fixed ground Y for the movable object
    targetId: number;
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
export default function Home() {
    const engineRef = useRef<ThreeEngineHandle | null>(null);
    const gizmoRef  = useRef<GizmoHandle>(null);
    const loadedIdsRef = useRef<string[]>([]);
    // sceneId → entry (for mesh click lookups)
    const meshMapRef = useRef<Map<string, LoadedEntry>>(new Map());
    // movable object refs
    const movableRef = useRef<{
        id: number;
        sceneId: string;
        mesh: THREE.Mesh;
    } | null>(null);
    const movableBaseYRef = useRef<number>(1);
    const jumpRef = useRef<JumpState | null>(null);
    const pendingDestRef = useRef<THREE.Vector3 | null>(null);
    const pendingInteractRef = useRef<string | null>(null);
    // non-movable objects (for obstruction)
    const nonMovablesRef = useRef<{ mesh: THREE.Mesh; pos: THREE.Vector2 }[]>(
        [],
    );

    const activeFaceRef = useRef<GizmoFace>("front");
    const [activeFace, setActiveFace] = useState<GizmoFace>("front");
    const [showSplash, setShowSplash] = useState(true);
    const narrow = useNarrow();
    const gizmoSize = narrow ? 104 : 180;

    const game = useGame(engineRef, movableRef, activeFaceRef);
    const { spawnDust, tickDust } = useDust(engineRef);

    const { msg: toast, show: showToast } = useToast();
    const { t } = useLang();
    const tRef = useRef(t);
    tRef.current = t; // always current without adding t to every dep array

    // Stable ref for interaction logic — re-assigned each render so always captures fresh values
    const tryInteractRef = useRef<(sceneId: string) => void>(() => {});
    tryInteractRef.current = (sceneId: string) => {
        const entry = meshMapRef.current.get(sceneId);
        const movable = movableRef.current;
        if (!entry || entry.movable || !movable) return;
        const mx = movable.mesh.position.x, mz = movable.mesh.position.z;
        const dist = Math.sqrt((entry.mesh.position.x - mx) ** 2 + (entry.mesh.position.z - mz) ** 2);
        if (dist <= INTERACT_RANGE) {
            const mat = entry.mesh.material as THREE.MeshStandardMaterial;
            const orig = mat.emissiveIntensity;
            mat.emissive.set(0xffffff);
            mat.emissiveIntensity = 0.5;
            setTimeout(() => { mat.emissiveIntensity = orig; mat.emissive.set(0x000000); }, 400);
            if (entry.label === "Start Game") { game.startGame(); return; }
            if (entry.path) { setPanel({ label: entry.label, path: entry.path }); }
            else { showToast(`${tRef.current.ui.interactedWith} ${entry.label}`); }
        } else {
            showToast(`${tRef.current.ui.tooFar} (${dist.toFixed(1)} u)`);
        }
    };
    const [panel, setPanel] = useState<{ label: string; path: string } | null>(
        null,
    );
    const [faceOverlay, setFaceOverlay] = useState<{
        clipPath: string;
        transition: string;
        label: string;
    } | null>(null);

    // -------------------------------------------------------------------------
    // Per-frame animation + mini-game tick
    // -------------------------------------------------------------------------
    const onFrame = useCallback(() => {
        // ── Dust particles ──────────────────────────────────────────────────────
        tickDust();

        // ── Jump animation ──────────────────────────────────────────────────────
        const jump = jumpRef.current;
        const movable = movableRef.current;
        if (jump && movable) {
            const t = Math.min(
                (performance.now() - jump.startTime) / jump.duration,
                1,
            );
            const te = 1 - (1 - t) * (1 - t);
            movable.mesh.position.x =
                jump.from.x + (jump.to.x - jump.from.x) * te;
            movable.mesh.position.z =
                jump.from.z + (jump.to.z - jump.from.z) * te;
            movable.mesh.position.y =
                jump.baseY + Math.sin(t * Math.PI) * jump.arcHeight;
            if (t >= 1) {
                movable.mesh.position.set(jump.to.x, jump.baseY, jump.to.z);
                // Landing dust
                spawnDust(new THREE.Vector3(jump.to.x, 0, jump.to.z));
                const landed = jump;
                jumpRef.current = null;
                const pendingInteract = pendingInteractRef.current;
                if (pendingInteract) {
                    pendingInteractRef.current = null;
                    tryInteractRef.current(pendingInteract);
                }
                fetch(`/api/objects/${landed.targetId}/position`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ x: landed.to.x, z: landed.to.z }),
                }).catch(() => {});
                const pending = pendingDestRef.current;
                if (pending) {
                    pendingDestRef.current = null;
                    const fromX = landed.to.x,
                        fromZ = landed.to.z,
                        baseY = landed.baseY;
                    const dx = pending.x - fromX,
                        dz = pending.z - fromZ;
                    const dist2D = Math.sqrt(dx * dx + dz * dz);
                    if (dist2D >= 0.1) {
                        const jumpRatio =
                            Math.min(dist2D, MAX_JUMP_RANGE) / dist2D;
                        const destX = Math.max(
                            -WORLD_BOUNDS,
                            Math.min(WORLD_BOUNDS, fromX + dx * jumpRatio),
                        );
                        const destZ = Math.max(
                            -WORLD_BOUNDS,
                            Math.min(WORLD_BOUNDS, fromZ + dz * jumpRatio),
                        );
                        const clampedDist = Math.sqrt(
                            (destX - fromX) ** 2 + (destZ - fromZ) ** 2,
                        );
                        if (clampedDist >= 0.1) {
                            let blocked = false;
                            for (const nm of nonMovablesRef.current) {
                                if (
                                    Math.sqrt(
                                        (nm.pos.x - destX) ** 2 +
                                            (nm.pos.y - destZ) ** 2,
                                    ) < BLOCK_RADIUS
                                ) {
                                    blocked = true;
                                    break;
                                }
                            }
                            if (!blocked) {
                                jumpRef.current = {
                                    from: new THREE.Vector3(
                                        fromX,
                                        baseY,
                                        fromZ,
                                    ),
                                    to: new THREE.Vector3(destX, baseY, destZ),
                                    startTime: performance.now(),
                                    duration:
                                        JUMP_DURATION_MS *
                                        Math.pow(
                                            clampedDist / MAX_JUMP_RANGE,
                                            0.6,
                                        ),
                                    arcHeight:
                                        (clampedDist / MAX_JUMP_RANGE) *
                                        MAX_ARC_HEIGHT,
                                    baseY,
                                    targetId: movable.id,
                                };
                                // Takeoff dust for queued jump
                                spawnDust(new THREE.Vector3(fromX, 0, fromZ));
                            }
                        }
                    }
                }
            }
        }

        game.gameTick();
    }, [game.gameTick, tickDust, spawnDust]);

    // -------------------------------------------------------------------------
    // Show a temporary cross marker above a blocking object
    // -------------------------------------------------------------------------
    const showCross = useCallback((blockingMesh: THREE.Mesh) => {
        const engine = engineRef.current;
        if (!engine) return;
        const crossId = `cross-${Date.now()}`;
        const group = makeCrossMarker(blockingMesh.position);
        engine.addObject({ id: crossId, mesh: group } as SceneObject);
        setTimeout(() => engine.removeObject(crossId), 1800);
    }, []);

    // -------------------------------------------------------------------------
    // Load face objects into the scene
    // -------------------------------------------------------------------------
    const loadFace = useCallback(
        (face: GizmoFace) => {
            const engine = engineRef.current;
            if (!engine) return;

            // Persist current position before leaving this face
            const movable = movableRef.current;
            if (movable) {
                // If mid-jump, save the intended destination; otherwise save current position
                const saveX = jumpRef.current
                    ? jumpRef.current.to.x
                    : movable.mesh.position.x;
                const saveZ = jumpRef.current
                    ? jumpRef.current.to.z
                    : movable.mesh.position.z;
                fetch(`/api/objects/${movable.id}/position`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ x: saveX, z: saveZ }),
                }).catch(() => {});
            }

            // Stop game when switching away from back face
            game.stopGame(engine);

            jumpRef.current = null;
            pendingDestRef.current = null;
            pendingInteractRef.current = null;
            loadedIdsRef.current.forEach((id) => engine.removeObject(id));
            loadedIdsRef.current = [];
            meshMapRef.current = new Map();
            movableRef.current = null;
            nonMovablesRef.current = [];

            fetch(`/api/objects?face=${face}`)
                .then((r) => r.json())
                .then(async (apiObjects: ApiObject[]) => {
                    const built = await Promise.all(
                        apiObjects.map(buildObject),
                    );
                    built.forEach((object3d, i) => {
                        const obj = apiObjects[i];
                        const sceneId = `${face}-${obj.id}`;
                        const mesh = object3d as THREE.Mesh;
                        loadedIdsRef.current.push(sceneId);
                        meshMapRef.current.set(sceneId, {
                            label: obj.label,
                            movable: obj.movable,
                            apiId: obj.id,
                            mesh,
                            path: obj.path,
                        });
                        engine.addObject({ id: sceneId, mesh: object3d });

                        if (obj.movable) {
                            movableRef.current = { id: obj.id, sceneId, mesh };
                            movableBaseYRef.current = obj.y;
                        } else {
                            nonMovablesRef.current.push({
                                mesh,
                                pos: new THREE.Vector2(obj.x, obj.z),
                            });
                            if (obj.path || obj.subtitle) {
                                const labelId = `${sceneId}-label`;
                                const displayName =
                                    tRef.current.labels[obj.label] ?? obj.label;
                                const displaySub = obj.subtitle
                                    ? (tRef.current.subtitles[obj.subtitle] ?? obj.subtitle)
                                    : "";
                                const sprite = makeLabel(
                                    displayName,
                                    displaySub,
                                );
                                sprite.position.set(obj.x, obj.y + 3, obj.z);
                                engine.addObject({ id: labelId, mesh: sprite });
                                loadedIdsRef.current.push(labelId);
                                // Clicking the label behaves like clicking the cube
                                meshMapRef.current.set(labelId, {
                                    label: obj.label, movable: false,
                                    apiId: obj.id, mesh, path: obj.path,
                                });
                                if (obj.label === "Start Game") {
                                    game.startCubeRef.current = {
                                        sceneId,
                                        mesh,
                                        labelId,
                                        labelMesh: sprite,
                                    };
                                }
                            } else if (obj.label === "Start Game") {
                                game.startCubeRef.current = {
                                    sceneId,
                                    mesh,
                                    labelId: null,
                                    labelMesh: null,
                                };
                            }
                        }
                    });
                })
                .catch(() => showToast(tRef.current.ui.loadError));
        },
        [showToast, game.stopGame, game.startCubeRef],
    );

    // -------------------------------------------------------------------------
    // Engine ready
    // -------------------------------------------------------------------------
    const handleReady = useCallback(
        (engine: ThreeEngineHandle) => {
            engineRef.current = engine;
            activeFaceRef.current = "front";
            engine.setFrameCallback(onFrame);
            loadFace("front");
        },
        [onFrame, loadFace],
    );

    // -------------------------------------------------------------------------
    // Ground click → jump (with obstruction check)
    // -------------------------------------------------------------------------
    const handleGroundClick = useCallback(
        (point: THREE.Vector3) => {
            const movable = movableRef.current;
            if (!movable) return;

            // Queue destination if currently mid-air
            if (jumpRef.current) {
                pendingDestRef.current = point.clone();
                return;
            }

            // Use stored baseY (not current mesh Y which may be mid-arc)
            const baseY = movableBaseYRef.current;
            const fromX = movable.mesh.position.x;
            const fromZ = movable.mesh.position.z;

            const dx = point.x - fromX;
            const dz = point.z - fromZ;
            const dist2D = Math.sqrt(dx * dx + dz * dz);
            if (dist2D < 0.1) return;

            // Clamp to max jump range then to world boundary
            const jumpRatio = Math.min(dist2D, MAX_JUMP_RANGE) / dist2D;
            const destX = Math.max(
                -WORLD_BOUNDS,
                Math.min(WORLD_BOUNDS, fromX + dx * jumpRatio),
            );
            const destZ = Math.max(
                -WORLD_BOUNDS,
                Math.min(WORLD_BOUNDS, fromZ + dz * jumpRatio),
            );

            // Recalculate actual distance after both clamps (affects arc + duration)
            const clampedDist = Math.sqrt(
                (destX - fromX) ** 2 + (destZ - fromZ) ** 2,
            );
            if (clampedDist < 0.1) return;

            // Obstruction check: is the landing spot blocked?
            for (const nm of nonMovablesRef.current) {
                const d = Math.sqrt(
                    (nm.pos.x - destX) ** 2 + (nm.pos.y - destZ) ** 2,
                );
                if (d < BLOCK_RADIUS) {
                    showCross(nm.mesh);
                    showToast(tRef.current.ui.pathBlocked);
                    return;
                }
            }

            const to = new THREE.Vector3(destX, baseY, destZ);
            const from = new THREE.Vector3(fromX, baseY, fromZ);
            const arcHeight = (clampedDist / MAX_JUMP_RANGE) * MAX_ARC_HEIGHT;
            const duration =
                JUMP_DURATION_MS * Math.pow(clampedDist / MAX_JUMP_RANGE, 0.6);

            jumpRef.current = {
                from,
                to,
                startTime: performance.now(),
                duration,
                arcHeight,
                baseY,
                targetId: movable.id,
            };
            // Takeoff dust
            spawnDust(new THREE.Vector3(fromX, 0, fromZ));
        },
        [showCross, showToast, spawnDust],
    );

    // -------------------------------------------------------------------------
    // Mesh click → interact if nearby
    // -------------------------------------------------------------------------
    const handleMeshClick = useCallback(
        (sceneId: string, point: THREE.Vector3) => {
            const entry = meshMapRef.current.get(sceneId);
            const movable = movableRef.current;
            // Unregistered mesh (e.g. mystery box) → jump toward it
            if (!entry && movable) { handleGroundClick(point); return; }
            if (!entry || entry.movable || !movable) return;

            const mx = movable.mesh.position.x, mz = movable.mesh.position.z;
            const dist = Math.sqrt((entry.mesh.position.x - mx) ** 2 + (entry.mesh.position.z - mz) ** 2);

            if (dist <= INTERACT_RANGE) {
                tryInteractRef.current(sceneId);
            } else {
                // Jump toward the object; retry interaction on landing
                const dx = entry.mesh.position.x - mx;
                const dz = entry.mesh.position.z - mz;
                const len = Math.sqrt(dx * dx + dz * dz);
                const landX = entry.mesh.position.x - (dx / len) * (INTERACT_RANGE * 0.8);
                const landZ = entry.mesh.position.z - (dz / len) * (INTERACT_RANGE * 0.8);
                pendingInteractRef.current = sceneId;
                handleGroundClick(new THREE.Vector3(landX, 0, landZ));
            }
        },
        [handleGroundClick],
    );

    // -------------------------------------------------------------------------
    // Keyboard → jump (arrows + ZQSD/WASD)
    // -------------------------------------------------------------------------
    useEffect(() => {
        const STEP = 8;
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            const mv = movableRef.current;
            if (!mv) return;
            let dx = 0, dz = 0;
            switch (e.key) {
                case "ArrowUp":    case "z": case "Z": case "w": case "W": dz = -STEP; break;
                case "ArrowDown":  case "s": case "S":                      dz =  STEP; break;
                case "ArrowLeft":  case "q": case "Q": case "a": case "A": dx = -STEP; break;
                case "ArrowRight": case "d": case "D":                      dx =  STEP; break;
                default: return;
            }
            e.preventDefault();
            handleGroundClick(new THREE.Vector3(mv.mesh.position.x + dx, 0, mv.mesh.position.z + dz));
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [handleGroundClick]);

    // -------------------------------------------------------------------------
    // Gizmo face click → switch scene with iris transition
    // -------------------------------------------------------------------------
    const handleFaceClick = useCallback(
        (face: GizmoFace) => {
            activeFaceRef.current = face;
            setActiveFace(face);
            const label = tRef.current.faces[face] ?? face;

            // Phase 1: mount overlay clipped to nothing (invisible)
            setFaceOverlay({
                clipPath: "circle(0% at 50% 50%)",
                transition: "none",
                label,
            });

            // Phase 2: two rAFs later — animate iris closed (overlay expands)
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setFaceOverlay((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  clipPath: "circle(150% at 50% 50%)",
                                  transition:
                                      "clip-path 380ms cubic-bezier(0.85,0,0.15,1)",
                              }
                            : null,
                    );
                });
            });

            // Phase 3: switch face, then open iris
            setTimeout(() => {
                loadFace(face);
                showToast(`${tRef.current.ui.view}: ${label}`);
                setFaceOverlay((prev) =>
                    prev
                        ? {
                              ...prev,
                              clipPath: "circle(0% at 50% 50%)",
                              transition:
                                  "clip-path 500ms cubic-bezier(0.15,0,0.85,1)",
                          }
                        : null,
                );
            }, 420);

            // Phase 4: unmount overlay
            setTimeout(() => setFaceOverlay(null), 950);
        },
        [loadFace, showToast],
    );

    // -------------------------------------------------------------------------
    // Gizmo lit faces → update main scene lights
    // -------------------------------------------------------------------------
    const handleLitFaces = useCallback((lit: Set<GizmoFace>) => {
        const engine = engineRef.current;
        if (!engine) return;
        (
            ["top", "bottom", "front", "back", "left", "right"] as GizmoFace[]
        ).forEach((face) => {
            engine.setFaceLit(face, lit.has(face));
        });
    }, []);

    return (
        <main className="scene-root">
            <ThreeEngine
                onReady={handleReady}
                onGroundClick={handleGroundClick}
                onMeshClick={handleMeshClick}

                cameraBounds={25}
                style={{ width: "100%", height: "100%" }}
            />

            <OrientationGizmo
                ref={gizmoRef}
                onFaceClick={handleFaceClick}
                onLitFacesChange={handleLitFaces}
                labels={t.faces}
                size={gizmoSize}
            />

            {/* Face shortcut buttons — beside the gizmo */}
            <div style={{
                position: "absolute",
                top: narrow ? "calc(16px + env(safe-area-inset-top, 0px))" : 16,
                left: narrow
                    ? `calc(${16 + gizmoSize + 8}px + env(safe-area-inset-left, 0px))`
                    : 16 + gizmoSize + 10,
                right: narrow ? "calc(8px + env(safe-area-inset-right, 0px))" : undefined,
                display: narrow ? "flex" : "grid",
                gridTemplateColumns: narrow ? undefined : "1fr 1fr",
                flexWrap: narrow ? "nowrap" : undefined,
                alignItems: narrow ? "center" : undefined,
                gap: 5,
                overflowX: narrow ? "auto" : undefined,
                overflowY: narrow ? "hidden" : undefined,
                maxHeight: narrow ? gizmoSize : undefined,
                zIndex: 10,
                background: "rgba(8,8,20,0.60)",
                backdropFilter: "blur(6px)",
                borderRadius: 8,
                padding: 6,
                border: "1px solid rgba(68,136,255,0.15)",
            }}>
                {([
                    ["front",  "#ff6347", "255,99,71"  ], ["back",   "#ba55d3", "186,85,211" ],
                    ["left",   "#3cb371", "60,179,113" ], ["right",  "#6495ed", "100,149,237"],
                    ["bottom", "#4a7a7a", "74,122,122" ], ["top",    "#ffd700", "255,215,0"  ],
                ] as [GizmoFace, string, string][]).map(([face, color, rgb]) => (
                    <button
                        key={face}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => { gizmoRef.current?.rotateTo(face); handleFaceClick(face); }}
                        style={{
                            background: `rgba(${rgb},0.20)`,
                            border: `1px solid rgba(${rgb},0.55)`,
                            color,
                            fontSize: 10,
                            fontFamily: "sans-serif",
                            fontWeight: 700,
                            letterSpacing: 0.5,
                            textTransform: "uppercase" as const,
                            padding: narrow ? "10px 12px" : "5px 8px",
                            borderRadius: 5,
                            cursor: "pointer",
                            whiteSpace: "nowrap" as const,
                            flexShrink: narrow ? 0 : undefined,
                        }}
                    >
                        {t.faces[face]}
                    </button>
                ))}
            </div>

            {narrow && (
                <div
                    style={{
                        position: "absolute",
                        top: `calc(${16 + gizmoSize + 8}px + env(safe-area-inset-top, 0px))`,
                        left: "calc(8px + env(safe-area-inset-left, 0px))",
                        right: "calc(8px + env(safe-area-inset-right, 0px))",
                        zIndex: 10,
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 8,
                        background: "rgba(8,8,20,0.60)",
                        backdropFilter: "blur(6px)",
                        borderRadius: 10,
                        padding: "6px 8px",
                        border: "1px solid rgba(68,136,255,0.15)",
                    }}
                >
                    <button
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => setPanel({ label: t.ui.quickResume, path: "/quick-resume" })}
                        style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            color: "#fff",
                            fontSize: 16,
                            fontWeight: 700,
                            fontFamily: "sans-serif",
                            letterSpacing: 0.4,
                            cursor: "pointer",
                        }}
                    >
                        Matys Grangaud
                    </button>
                    <button
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => setPanel({ label: t.ui.quickResume, path: "/quick-resume" })}
                        style={{
                            background: "rgba(68,136,255,0.15)",
                            border: "1px solid rgba(68,136,255,0.35)",
                            color: "#6aafff",
                            fontSize: 11,
                            fontFamily: "sans-serif",
                            fontWeight: 600,
                            letterSpacing: 0.4,
                            textTransform: "uppercase",
                            padding: "8px 10px",
                            borderRadius: 6,
                            cursor: "pointer",
                        }}
                    >
                        {t.ui.quickResume}
                    </button>
                    <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                        <LangButton menuSide="right" />
                        <InfoButton onOpen={() => setPanel({ label: "Info", path: "/info" })} />
                    </div>
                </div>
            )}

            {/* Name — top right */}
            {!narrow && <div
                onPointerDown={e => e.stopPropagation()}
                onClick={() => setPanel({ label: t.ui.quickResume, path: "/quick-resume" })}
                style={{
                    position: "fixed",
                    top: 20,
                    right: 24,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-end",
                    pointerEvents: "auto",
                    userSelect: "none",
                    zIndex: 5,
                    background: "rgba(8,8,20,0.60)",
                    backdropFilter: "blur(6px)",
                    borderRadius: 10,
                    padding: "10px 14px",
                    border: "1px solid rgba(68,136,255,0.15)",
                    cursor: "pointer",
                }}
            >
                <span
                    style={{
                        color: "#ffffff",
                        fontSize: 28,
                        fontWeight: 700,
                        fontFamily: "sans-serif",
                        letterSpacing: 2,
                    }}
                >
                    Matys Grangaud
                </span>
                <span
                    style={{
                        color: "rgba(255,255,255,0.5)",
                        fontSize: 11,
                        fontWeight: 400,
                        fontFamily: "sans-serif",
                        letterSpacing: 3,
                        textTransform: "uppercase",
                        marginTop: 2,
                    }}
                >
                    portfolio
                </span>
                <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => setPanel({ label: t.ui.quickResume, path: "/quick-resume" })}
                    style={{
                        pointerEvents: "auto",
                        marginTop: 8,
                        background: "rgba(68,136,255,0.15)",
                        border: "1px solid rgba(68,136,255,0.35)",
                        color: "#6aafff",
                        fontSize: 11,
                        fontFamily: "sans-serif",
                        fontWeight: 600,
                        letterSpacing: 1,
                        textTransform: "uppercase",
                        padding: "5px 12px",
                        borderRadius: 6,
                        cursor: "pointer",
                    }}
                >
                    {t.ui.quickResume}
                </button>
            </div>}

            {/* Buttons below the gizmo */}
            {!narrow && <div
                style={{
                    position: "absolute",
                    top: 16 + gizmoSize + 8,
                    left: 16,
                    display: "flex",
                    gap: 8,
                    zIndex: 5,
                }}
            >
                <LangButton />
                <InfoButton
                    onOpen={() => setPanel({ label: "Info", path: "/info" })}
                />
            </div>}

            <div
                style={{
                    position: "fixed",
                    bottom: narrow ? "calc(12px + env(safe-area-inset-bottom, 0px))" : 16,
                    left: narrow ? "calc(12px + env(safe-area-inset-left, 0px))" : 16,
                    right: narrow ? "calc(68px + env(safe-area-inset-right, 0px))" : undefined,
                    color: "#888",
                    fontSize: 12,
                    pointerEvents: "none",
                    userSelect: "none",
                    fontFamily: "sans-serif",
                    lineHeight: 1.8,
                    zIndex: 5,
                    whiteSpace: narrow ? "nowrap" : undefined,
                    overflow: narrow ? "hidden" : undefined,
                    textOverflow: narrow ? "ellipsis" : undefined,
                }}
            >
                {activeFace === "back" ? t.ui.hintGame : t.ui.hintExplore}
            </div>

            {faceOverlay && (
                <div
                    style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 2,
                        pointerEvents: "none",
                        clipPath: faceOverlay.clipPath,
                        transition: faceOverlay.transition,
                        backgroundImage: [
                            "linear-gradient(rgba(67,97,238,0.06) 1px, transparent 1px)",
                            "linear-gradient(90deg, rgba(67,97,238,0.06) 1px, transparent 1px)",
                            "radial-gradient(ellipse at center, #0e0630 0%, #06061a 70%)",
                        ].join(", "),
                        backgroundSize: "40px 40px, 40px 40px, 100% 100%",
                        filter: "drop-shadow(0 0 18px rgba(67,97,238,0.9)) drop-shadow(0 0 6px rgba(150,180,255,0.6))",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <span
                        style={{
                            color: "#8ba8ff",
                            fontSize: narrow ? 18 : 26,
                            letterSpacing: narrow ? 2 : 6,
                            fontFamily: "sans-serif",
                            fontWeight: 700,
                            textTransform: "uppercase",
                            textShadow:
                                "0 0 20px rgba(100,140,255,0.95), 0 0 50px rgba(67,97,238,0.6)",
                        }}
                    >
                        {faceOverlay.label}
                    </span>
                </div>
            )}

            {activeFace === "back" && (
                <GameHUD
                    hp={game.gameHp}
                    score={game.gameScore}
                    bestScore={game.bestScore}
                    gameOver={game.gameOver}
                    cardChoice={game.cardChoice}
                    turretHp={game.turretHp}
                    activeBuff={game.activeBuff}
                    onRestart={() => game.setGameOver(false)}
                    onCardPick={game.pickCard}
                />
            )}

            {panel && (
                <EmbeddedPanel
                    label={panel.label}
                    path={panel.path}
                    onClose={() => setPanel(null)}
                />
            )}

            {/* Zoom buttons — bottom right */}
            <div style={{
                position: "fixed",
                bottom: narrow ? "calc(12px + env(safe-area-inset-bottom, 0px))" : 16,
                right: narrow ? "calc(12px + env(safe-area-inset-right, 0px))" : 16,
                display: "flex", flexDirection: "column", gap: 6, zIndex: 5,
            }}>
                {([["＋", -8], ["－", 8]] as [string, number][]).map(([label, delta]) => (
                    <button
                        key={label}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => engineRef.current?.zoom(delta)}
                        style={{
                            width: narrow ? 44 : 36, height: narrow ? 44 : 36, borderRadius: 8,
                            background: "rgba(20,20,50,0.85)",
                            border: "1px solid rgba(255,255,255,0.12)",
                            color: "#ccc", fontSize: 20, cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
                        }}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {showSplash && <SplashScreen onEnter={() => setShowSplash(false)} />}

            {toast && (
                <div
                    style={{
                        position: "fixed",
                        bottom: narrow ? "calc(68px + env(safe-area-inset-bottom, 0px))" : 48,
                        left: "50%",
                        transform: "translateX(-50%)",
                        maxWidth: narrow ? "calc(100% - 32px)" : undefined,
                        textAlign: narrow ? "center" : undefined,
                        background: "rgba(20,20,50,0.9)",
                        color: "#fff",
                        padding: "8px 20px",
                        borderRadius: 6,
                        fontSize: 13,
                        fontFamily: "sans-serif",
                        boxShadow: "0 2px 10px rgba(0,0,0,0.5)",
                        pointerEvents: "none",
                        zIndex: 20,
                    }}
                >
                    {toast}
                </div>
            )}
        </main>
    );
}
