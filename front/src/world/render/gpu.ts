// What the browser says about the graphics chip, to pick a sensible starting quality.
// Only a hint: the frame-rate governor (governor.ts) corrects any wrong guess while drawing.

export type GpuClass = "software" | "weak" | "ok";

/** Software renderers: no graphics chip at all (blocklisted driver, remote desktop, VM). */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|microsoft basic|mesa offscreen|gdi generic/i;
/**
 * Old or entry-level Intel integrated graphics: HD Graphics without a number or numbered 2000-5999
 * (Sandy Bridge to Broadwell) or 400-505 (Atom / Celeron / Pentium), UHD 600 / 605 (Gemini Lake), and
 * the GMA series. Newer HD / UHD 6xx, Iris and Arc are left to the governor.
 */
const INTEL_HD = /\b(U?HD) Graphics(?: (\d{3,4}))?\b/i;
const OTHER_WEAK = /\bGMA\b|Mali-4\d\d|Adreno \(TM\) [23]\d\d|PowerVR SGX/i;

export function classifyGpu(name: string | null | undefined): GpuClass {
    if (!name) return "ok";
    if (SOFTWARE.test(name)) return "software";
    if (OTHER_WEAK.test(name)) return "weak";
    if (/\bIntel\b/i.test(name) && !/\b(Iris|Arc)\b/i.test(name)) {
        const m = INTEL_HD.exec(name);
        if (m) {
            const uhd = m[1].toUpperCase() === "UHD";
            const n = m[2] ? Number(m[2]) : NaN;
            if (Number.isNaN(n)) return uhd ? "ok" : "weak";
            if (uhd) return n === 600 || n === 605 ? "weak" : "ok";
            if (n >= 2000 && n < 6000) return "weak";
            if (n >= 400 && n <= 505) return "weak";
        }
    }
    return "ok";
}

/** The unmasked renderer string when the browser exposes it, else the masked one ("" if none). */
export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
    try {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        return typeof name === "string" ? name : "";
    } catch {
        return "";
    }
}
