// Text label sprites (moved from pages/sceneHelpers.ts makeLabel).

import * as THREE from "three";

/** World units per canvas pixel at scale 1 (the old flat scene used 5.8/512). */
const WORLD_PX = 5.8 / 512;

/**
 * Rounded "name / subtitle" label drawn on a canvas, as a sprite.
 * `scale` multiplies the world size (1 = size used by the old flat scene).
 * The caller owns the sprite's material and texture (dispose both).
 */
export function makeLabel(name: string, subtitle: string, scale = 1): THREE.Sprite {
    const NAME_FS = 30;
    // The subtitle stays readable once the label is scaled down on a phone.
    const SUB_FS = 24;
    const PAD_X = 36;
    const PAD_Y = 14;

    const tmp = document.createElement("canvas").getContext("2d")!;
    tmp.font = `bold ${NAME_FS}px sans-serif`;
    const nameW = tmp.measureText(name).width;
    tmp.font = `${SUB_FS}px sans-serif`;
    const subW = subtitle ? tmp.measureText(subtitle).width : 0;

    const W = Math.ceil(Math.max(nameW, subW) + PAD_X * 2);
    const H = subtitle ? NAME_FS + SUB_FS + PAD_Y * 3 : NAME_FS + PAD_Y * 2;

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;

    const r = 10;
    ctx.fillStyle = "rgba(8, 8, 24, 0.88)";
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(W - r, 0);
    ctx.quadraticCurveTo(W, 0, W, r);
    ctx.lineTo(W, H - r);
    ctx.quadraticCurveTo(W, H, W - r, H);
    ctx.lineTo(r, H);
    ctx.quadraticCurveTo(0, H, 0, H - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(120, 160, 255, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = `bold ${NAME_FS}px sans-serif`;
    ctx.fillText(name, W / 2, PAD_Y);

    if (subtitle) {
        ctx.fillStyle = "rgba(190, 210, 255, 0.88)";
        ctx.font = `${SUB_FS}px sans-serif`;
        ctx.fillText(subtitle, W / 2, PAD_Y + NAME_FS + PAD_Y * 0.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(W * WORLD_PX * scale, H * WORLD_PX * scale, 1);
    return sprite;
}

/** Dispose a sprite made by makeLabel. */
export function disposeLabel(sprite: THREE.Sprite): void {
    sprite.material.map?.dispose();
    sprite.material.dispose();
    sprite.removeFromParent();
}
