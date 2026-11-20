// SVG rendering of a face emblem (same paths as the painted face art).
import { EMBLEMS, type EmblemId } from "../world/render/emblems";

export default function Emblem({ id, size = 18, color = "currentColor", strokeWidth = 1.8 }: {
    id: EmblemId;
    size?: number;
    color?: string;
    strokeWidth?: number;
}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
            style={{ display: "block", flexShrink: 0 }}
        >
            {EMBLEMS[id].map((d) => (
                <path key={d} d={d} />
            ))}
        </svg>
    );
}
