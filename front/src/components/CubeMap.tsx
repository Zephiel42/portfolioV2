// Mini cube map: the 6 faces laid out as a cube net (cross). Each tile shows its emblem;
// the viewed face glows and the face the little cube stands on carries a dot.
import { useLang } from "../context/LangContext";
import { FACE_IDS, FACE_META, type FaceId } from "../world/layout/faceFrames";
import { FACE_EMBLEM } from "../world/render/emblems";
import Emblem from "./Emblem";
import { alpha, tokens } from "./ui/styles";

/** Grid cell (column, row) of each face in the net. */
const NET: Readonly<Record<FaceId, readonly [number, number]>> = {
    top: [2, 1],
    left: [1, 2],
    front: [2, 2],
    right: [3, 2],
    back: [4, 2],
    bottom: [2, 3],
};

interface CubeMapProps {
    viewFace: FaceId;
    cubeFace: FaceId;
    onFace: (face: FaceId) => void;
    tile?: number;
}

export default function CubeMap({ viewFace, cubeFace, onFace, tile = 30 }: CubeMapProps) {
    const { t } = useLang();
    return (
        <div
            role="group"
            aria-label="Cube"
            style={{
                display: "grid",
                gridTemplateColumns: `repeat(4, ${tile}px)`,
                gridTemplateRows: `repeat(3, ${tile}px)`,
                gap: 3,
                flexShrink: 0,
            }}
        >
            {FACE_IDS.map((f, i) => {
                const [col, row] = NET[f];
                const c = FACE_META[f].bg;
                const active = f === viewFace;
                return (
                    <button
                        key={f}
                        type="button"
                        aria-pressed={active}
                        aria-label={`${t.faces[f]} (${i + 1})`}
                        title={`${t.faces[f]} · ${i + 1}`}
                        onClick={() => onFace(f)}
                        style={{
                            gridColumn: col,
                            gridRow: row,
                            position: "relative",
                            padding: 0,
                            borderRadius: 6,
                            border: `1px solid ${alpha(c, active ? 1 : 0.45)}`,
                            background: active ? alpha(c, 0.35) : alpha(c, 0.1),
                            boxShadow: active ? `0 0 12px ${alpha(c, 0.7)}` : undefined,
                            color: active ? "#fff" : c,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            transition: "background 0.15s, box-shadow 0.15s",
                        }}
                    >
                        <Emblem id={FACE_EMBLEM[f]} size={Math.round(tile * 0.58)} />
                        {f === cubeFace && (
                            <span
                                aria-hidden="true"
                                style={{
                                    position: "absolute",
                                    right: 2,
                                    top: 2,
                                    width: 6,
                                    height: 6,
                                    borderRadius: 2,
                                    background: tokens.ink,
                                    boxShadow: `0 0 6px ${tokens.accent}`,
                                }}
                            />
                        )}
                    </button>
                );
            })}
        </div>
    );
}
