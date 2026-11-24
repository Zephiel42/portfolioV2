// Home view mode state: the initial mode (URL override, last choice, WebGL support), the user's
// switch (persisted) and the forced fallback when the 3D engine fails.
import { useCallback, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { parseMode, readStoredMode, resolveInitialMode, writeStoredMode, type ViewMode } from "./viewMode";
import { hasWebGL } from "./webgl";

export interface ViewModeState {
    mode: ViewMode;
    /** Cards because the cube cannot run here (no WebGL, or the engine failed): the switch is hidden. */
    forced: boolean;
    /**
     * User choice: persisted, and drops a ?mode= override from the URL. Returns false when it was not
     * applied (the cube asked for on a device without WebGL: cards are forced instead).
     */
    setMode: (mode: ViewMode) => boolean;
    /** Engine failure: cards for this page view, not persisted. */
    forceCards: () => void;
}

export function useViewMode(): ViewModeState {
    const [params, setParams] = useSearchParams();
    // "/" is not prerendered (client-only render, no hydration), so reading storage in the initializer
    // gives the right first paint with no flash. If Home is ever server-rendered, move this to an effect.
    const [state, setState] = useState(() =>
        resolveInitialMode({
            param: parseMode(params.get("mode")),
            stored: readStoredMode(),
            launch: params.has("launch"),
            webgl: hasWebGL,
        }),
    );
    const paramsRef = useRef(params);
    paramsRef.current = params;

    const forceCards = useCallback(() => setState({ mode: "cards", forced: true }), []);

    const setMode = useCallback(
        (mode: ViewMode): boolean => {
            if (mode === "cube" && !hasWebGL()) {
                forceCards();
                return false;
            }
            writeStoredMode(mode);
            setState({ mode, forced: false });
            if (paramsRef.current.has("mode")) {
                setParams(
                    (prev) => {
                        const next = new URLSearchParams(prev);
                        next.delete("mode");
                        return next;
                    },
                    { replace: true },
                );
            }
            return true;
        },
        [forceCards, setParams],
    );

    return { mode: state.mode, forced: state.forced, setMode, forceCards };
}
