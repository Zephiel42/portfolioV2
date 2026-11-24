// WebGL support probe, shared by the entry (HomeGate / Welcome prefetch decision) and Home's view
// mode hook. React-free and memoised: the probe context is created once and released at once.

let webglCache: boolean | null = null;

/** Can this browser create a WebGL context? Probed once (memoised); false without a DOM. */
export function hasWebGL(): boolean {
    if (webglCache !== null) return webglCache;
    try {
        const canvas = document.createElement("canvas");
        const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
        webglCache = !!gl;
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
        webglCache = false;
    }
    return webglCache;
}
