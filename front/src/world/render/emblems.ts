// Face emblems: stroke icons on a 24x24 grid (round caps / joins, stroke width ~1.8).
// Pure data (no three.js, no DOM), shared by the painted face art (Path2D) and the HUD (<svg>).

import type { FaceId } from "../layout/faceFrames";

export type EmblemId = "profile" | "education" | "experience" | "projects" | "skills" | "game";

/** Each emblem is a list of SVG path strings (stroked, never filled). */
export const EMBLEMS: Readonly<Record<EmblemId, readonly string[]>> = {
    // A person.
    profile: ["M12 12.5a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4z", "M4 21c.6-4.1 3.8-6.2 8-6.2s7.4 2.1 8 6.2"],
    // A graduation cap with its tassel.
    education: ["M2 9.2 12 4.5l10 4.7-10 4.7z", "M6.2 11.3v4.6c3.3 2.6 8.3 2.6 11.6 0v-4.6", "M22 9.2v5.6"],
    // A briefcase.
    experience: ["M3.5 8h17v11.5h-17z", "M8.5 8V5.5h7V8", "M3.5 13h17", "M11 13v2h2v-2"],
    // Code brackets with a slash.
    projects: ["M8 7.5 3.5 12 8 16.5", "M16 7.5l4.5 4.5-4.5 4.5", "M13.8 5 10.2 19"],
    // A wrench.
    skills: [
        "M14.7 6.3a4 4 0 0 0 5 5L20 11.6a5 5 0 0 1-6.1 1.9L6.6 20.8a1.9 1.9 0 0 1-2.7-2.7l7.3-7.3A5 5 0 0 1 13.1 4.6l.3-.3a4 4 0 0 0 1.3 2z",
    ],
    // A gamepad.
    game: [
        "M7 8h10a4.5 4.5 0 0 1 4.5 4.5v.8a3.7 3.7 0 0 1-6.6 2.3L14 14.5h-4l-.9 1.1a3.7 3.7 0 0 1-6.6-2.3v-.8A4.5 4.5 0 0 1 7 8z",
        "M7.5 10.5v3.4",
        "M5.8 12.2h3.4",
        "M15.6 11.2h.01",
        "M17.8 13.2h.01",
    ],
};

export const FACE_EMBLEM: Readonly<Record<FaceId, EmblemId>> = {
    front: "profile",
    top: "education",
    left: "experience",
    right: "projects",
    bottom: "skills",
    back: "game",
};
