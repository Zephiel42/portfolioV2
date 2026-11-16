import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import type { GizmoFace } from "./types";

export type { GizmoFace };

export interface GizmoHandle {
    rotateTo: (face: GizmoFace) => void;
}

interface Props {
    onFaceClick?:       (face: GizmoFace) => void;
    onLitFacesChange?:  (lit: Set<GizmoFace>) => void;
    labels?:            Partial<Record<GizmoFace, string>>;
    size?:              number;
}

// BoxGeometry face order: +x=0, -x=1, +y=2, -y=3, +z=4, -z=5
const FACE_META: { face: GizmoFace; normal: THREE.Vector3; bg: string; fg: string }[] = [
    { face: "right",  normal: new THREE.Vector3( 1,  0,  0), bg: "#6495ed", fg: "#fff" },
    { face: "left",   normal: new THREE.Vector3(-1,  0,  0), bg: "#3cb371", fg: "#fff" },
    { face: "top",    normal: new THREE.Vector3( 0,  1,  0), bg: "#ffd700", fg: "#222" },
    { face: "bottom", normal: new THREE.Vector3( 0, -1,  0), bg: "#4a7a7a", fg: "#fff" },
    { face: "front",  normal: new THREE.Vector3( 0,  0,  1), bg: "#ff6347", fg: "#fff" },
    { face: "back",   normal: new THREE.Vector3( 0,  0, -1), bg: "#ba55d3", fg: "#fff" },
];

// Camera sits at (0,0,4) looking at origin — these quats make each face point toward camera
const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const TARGET_QUATS: Record<GizmoFace, THREE.Quaternion> = {
    front:  new THREE.Quaternion(),
    back:   new THREE.Quaternion().setFromAxisAngle(Y,  Math.PI),
    right:  new THREE.Quaternion().setFromAxisAngle(Y, -Math.PI / 2),
    left:   new THREE.Quaternion().setFromAxisAngle(Y,  Math.PI / 2),
    top:    new THREE.Quaternion().setFromAxisAngle(X,  Math.PI / 2),
    bottom: new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2),
};

// Direction the gizmo light comes from (matches gizmo's DirectionalLight position)
const LIGHT_DIR = new THREE.Vector3(3, 5, 3).normalize();

const TEX_SIZE = 256;

function makeFaceTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
    const S = TEX_SIZE;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const ctx = c.getContext("2d")!;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, S - 10, S - 10);

    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const words = text.split(" ");
    const lines: string[] =
        words.length <= 1 ? [text] :
        words.length === 2 ? words :
        [words.slice(0, Math.ceil(words.length / 2)).join(" "),
         words.slice(Math.ceil(words.length / 2)).join(" ")];

    const lineH = lines.length > 1 ? S * 0.28 : 0;
    lines.forEach((line, i) => {
        let fs = Math.floor(S * 0.22);
        ctx.font = `bold ${fs}px sans-serif`;
        while (ctx.measureText(line).width > S * 0.84 && fs > 10) {
            fs -= 1;
            ctx.font = `bold ${fs}px sans-serif`;
        }
        const y = S / 2 + (i - (lines.length - 1) / 2) * lineH;
        ctx.fillText(line, S / 2, y);
    });

    return new THREE.CanvasTexture(c);
}

const OrientationGizmo = forwardRef<GizmoHandle, Props>(function OrientationGizmo(
    { onFaceClick, onLitFacesChange, labels, size = 120 },
    ref,
) {
    const mountRef         = useRef<HTMLDivElement>(null);
    const materialsRef     = useRef<THREE.MeshStandardMaterial[]>([]);
    const litCallbackRef   = useRef(onLitFacesChange);
    litCallbackRef.current = onLitFacesChange;

    // Shared mutable refs accessible from both useEffect and useImperativeHandle
    const cubeRef       = useRef<THREE.Mesh | null>(null);
    const targetQuatRef = useRef<THREE.Quaternion | null>(null);

    useImperativeHandle(ref, () => ({
        rotateTo: (face: GizmoFace) => {
            targetQuatRef.current = TARGET_QUATS[face].clone();
        },
    }), []);

    // Main effect: build scene once (only recreates on size / onFaceClick change)
    useEffect(() => {
        const mount = mountRef.current;
        if (!mount) return;

        const scene  = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
        camera.position.set(0, 0, 4);
        camera.lookAt(0, 0, 0);

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setSize(size, size);
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setClearColor(0x000000, 0);
        mount.appendChild(renderer.domElement);

        scene.add(new THREE.AmbientLight(0xffffff, 1.2));
        const dir = new THREE.DirectionalLight(0xffffff, 1.0);
        dir.position.set(3, 5, 3);
        scene.add(dir);

        const materials = FACE_META.map(({ face, bg, fg }) =>
            new THREE.MeshStandardMaterial({
                map: makeFaceTexture(labels?.[face] ?? face, bg, fg),
            })
        );
        materialsRef.current = materials;

        const cube = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), materials);
        cube.rotation.set(0.4, 0.6, 0);
        scene.add(cube);
        cubeRef.current = cube;

        let frameId = 0;
        let prevLitKey = "";

        const animate = () => {
            frameId = requestAnimationFrame(animate);

            // Smooth rotation toward target face
            const tq = targetQuatRef.current;
            if (tq) {
                cube.quaternion.slerp(tq, 0.1);
                if (cube.quaternion.angleTo(tq) < 0.005) {
                    cube.quaternion.copy(tq);
                    targetQuatRef.current = null;
                }
            }

            renderer.render(scene, camera);

            // Compute which faces are lit by checking normals against light direction
            const litFaces = new Set<GizmoFace>();
            FACE_META.forEach(({ face, normal }) => {
                const worldNormal = normal.clone().applyQuaternion(cube.quaternion);
                if (worldNormal.dot(LIGHT_DIR) > 0) litFaces.add(face);
            });

            const litKey = Array.from(litFaces).sort().join(",");
            if (litKey !== prevLitKey) {
                prevLitKey = litKey;
                litCallbackRef.current?.(litFaces);
            }
        };
        animate();

        const drag = { active: false, lastX: 0, lastY: 0, startX: 0, startY: 0, moved: false };

        let hoveredIndex = -1;
        const highlightFace = (idx: number) => {
            if (hoveredIndex === idx) return;
            if (hoveredIndex !== -1) {
                materials[hoveredIndex].emissive.set(0x000000);
                materials[hoveredIndex].emissiveIntensity = 0;
            }
            hoveredIndex = idx;
            if (idx !== -1) {
                materials[idx].emissive.set(0xffffff);
                materials[idx].emissiveIntensity = 0.25;
            }
        };

        const faceAt = (clientX: number, clientY: number): number => {
            const rect = mount.getBoundingClientRect();
            const ndc  = new THREE.Vector2(
                ((clientX - rect.left) / rect.width) *  2 - 1,
                ((clientY - rect.top)  / rect.height) * -2 + 1,
            );
            const ray = new THREE.Raycaster();
            ray.setFromCamera(ndc, camera);
            const hits = ray.intersectObject(cube);
            return hits.length ? (hits[0].face?.materialIndex ?? -1) : -1;
        };

        const applyDrag = (clientX: number, clientY: number) => {
            const dx = (clientX - drag.lastX) * 0.01;
            const dy = (clientY - drag.lastY) * 0.01;
            const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx);
            const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy);
            cube.quaternion.premultiply(qY).premultiply(qX);
            drag.lastX = clientX;
            drag.lastY = clientY;
            const tdx = clientX - drag.startX;
            const tdy = clientY - drag.startY;
            if (tdx * tdx + tdy * tdy > 16) drag.moved = true;
        };

        const onMouseDown = (e: MouseEvent) => {
            e.stopPropagation();
            drag.active = true;
            drag.lastX  = drag.startX = e.clientX;
            drag.lastY  = drag.startY = e.clientY;
            drag.moved  = false;
        };

        const onWindowMouseMove = (e: MouseEvent) => {
            if (!drag.active) return;
            applyDrag(e.clientX, e.clientY);
        };

        const onMouseMove  = (e: MouseEvent) => { if (!drag.active) highlightFace(faceAt(e.clientX, e.clientY)); };
        const onMouseLeave = () => { if (!drag.active) highlightFace(-1); };

        const onWindowMouseUp = (e: MouseEvent) => {
            if (!drag.active) return;
            if (!drag.moved) {
                const idx = faceAt(e.clientX, e.clientY);
                if (idx !== -1 && onFaceClick) onFaceClick(FACE_META[idx].face);
            }
            drag.active = false;
            highlightFace(-1);
        };

        const onTouchStart = (e: TouchEvent) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.touches.length !== 1) {
                drag.active = false;
                return;
            }
            const t = e.touches[0];
            drag.active = true;
            drag.lastX = drag.startX = t.clientX;
            drag.lastY = drag.startY = t.clientY;
            drag.moved = false;
        };

        const onTouchMove = (e: TouchEvent) => {
            if (!drag.active || e.touches.length !== 1) return;
            e.preventDefault();
            e.stopPropagation();
            const t = e.touches[0];
            applyDrag(t.clientX, t.clientY);
        };

        const onTouchEnd = (e: TouchEvent) => {
            if (e.touches.length > 0) return;
            if (!drag.active) return;
            e.preventDefault();
            if (!drag.moved) {
                const t = e.changedTouches[0];
                if (t) {
                    const idx = faceAt(t.clientX, t.clientY);
                    if (idx !== -1 && onFaceClick) onFaceClick(FACE_META[idx].face);
                }
            }
            drag.active = false;
            highlightFace(-1);
        };

        mount.addEventListener("mousedown",  onMouseDown);
        mount.addEventListener("mousemove",  onMouseMove);
        mount.addEventListener("mouseleave", onMouseLeave);
        mount.addEventListener("wheel", e => e.stopPropagation(), { passive: true });
        window.addEventListener("mousemove", onWindowMouseMove);
        window.addEventListener("mouseup",   onWindowMouseUp);
        mount.addEventListener("touchstart", onTouchStart, { passive: false });
        mount.addEventListener("touchmove",  onTouchMove,  { passive: false });
        mount.addEventListener("touchend",   onTouchEnd);

        return () => {
            cancelAnimationFrame(frameId);
            cubeRef.current = null;
            mount.removeEventListener("mousedown",  onMouseDown);
            mount.removeEventListener("mousemove",  onMouseMove);
            mount.removeEventListener("mouseleave", onMouseLeave);
            window.removeEventListener("mousemove", onWindowMouseMove);
            window.removeEventListener("mouseup",   onWindowMouseUp);
            mount.removeEventListener("touchstart", onTouchStart);
            mount.removeEventListener("touchmove",  onTouchMove);
            mount.removeEventListener("touchend",   onTouchEnd);
            renderer.dispose();
            if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
        };
    }, [onFaceClick, size]); // labels and onLitFacesChange intentionally excluded: handled via refs

    // Texture-only update when labels change (no scene rebuild needed)
    useEffect(() => {
        if (!materialsRef.current.length) return;
        FACE_META.forEach(({ face, bg, fg }, i) => {
            const mat = materialsRef.current[i];
            if (!mat) return;
            mat.map?.dispose();
            mat.map = makeFaceTexture(labels?.[face] ?? face, bg, fg);
            mat.needsUpdate = true;
        });
    }, [labels]);

    return (
        <div
            ref={mountRef}
            style={{
                position: "absolute",
                top: "calc(16px + env(safe-area-inset-top, 0px))",
                left: "calc(16px + env(safe-area-inset-left, 0px))",
                width: size, height: size,
                cursor: "grab", borderRadius: 8, overflow: "hidden",
                touchAction: "none",
                boxShadow: "0 2px 12px rgba(0,0,0,0.5)",
                background: "rgba(20,20,40,0.45)",
                backdropFilter: "blur(4px)", zIndex: 10,
            }}
        />
    );
});

export default OrientationGizmo;
