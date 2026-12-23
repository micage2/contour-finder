(function (global) {
    'use strict';

    const CONNS = [
        [], [1, 3], [3, 2], [1, 2], [0, 2], null, [0, 3], [0, 1],
        [0, 1], [0, 3], null, [0, 2], [1, 2], [3, 2], [1, 3], []
    ];
    const C5H = [0, 1, 3, 2], C5L = [1, 3, 0, 2];
    const C10H = [0, 2, 3, 1], C10L = [0, 1, 3, 2];

    function scanline(pixels, W, H, T) {
        const paths = [];
        const top = new Int32Array(W);
        let left = 0;

        for (let y = 0; y < H - 1; y++) {
            left = 0;
            const row = y * W;
            for (let x = 0; x < W - 1; x++) {
                const p = row + x;
                const TL = pixels[p], TR = pixels[p + 1];
                const BL = pixels[p + W], BR = pixels[p + W + 1];
                const idx = (BL >= T ? 1 : 0) | (BR >= T ? 2 : 0)
                    | (TR >= T ? 4 : 0) | (TL >= T ? 8 : 0);
                if (idx === 0 || idx === 15) { top[x] = 0; left = 0; continue; }

                const bB = ((idx & 1) !== 0) !== ((idx & 2) !== 0);
                const bR = ((idx & 2) !== 0) !== ((idx & 4) !== 0);
                const bT = ((idx & 4) !== 0) !== ((idx & 8) !== 0);
                const bL = ((idx & 8) !== 0) !== ((idx & 1) !== 0);

                let tx, ty, rx, ry, bx, by, lx, ly;
                if (bT) { const t = (T - TL) / (TR - TL); tx = x + t; ty = y; }
                if (bR) { const t = (T - TR) / (BR - TR); rx = x + 1; ry = y + t; }
                if (bB) { const t = (T - BL) / (BR - BL); bx = x + t; by = y + 1; }
                if (bL) { const t = (T - TL) / (BL - TL); lx = x; ly = y + t; }

                let tIn = bT ? top[x] : 0;
                if (bT && !tIn) {
                    paths.push({ front: [], back: [tx, ty], frontSlot: -1, backSlot: -1, dead: false });
                    tIn = -paths.length;
                }
                let lIn = bL ? left : 0;
                if (bL && !lIn) {
                    paths.push({ front: [], back: [lx, ly], frontSlot: -1, backSlot: -1, dead: false });
                    lIn = -paths.length;
                }

                let tOut = 0, lOut = 0;
                const conns = idx === 5 ? ((TL + TR + BL + BR >= 4 * T) ? C5H : C5L)
                    : idx === 10 ? ((TL + TR + BL + BR >= 4 * T) ? C10H : C10L)
                        : CONNS[idx];

                for (let i = 0; i < conns.length; i += 2) {
                    const e1 = conns[i], e2 = conns[i + 1];
                    const in1 = e1 < 2, in2 = e2 < 2;

                    const s1 = in1 ? (e1 === 0 ? tIn : lIn) : 0;
                    const s2 = in2 ? (e2 === 0 ? tIn : lIn) : 0;
                    if (in1) { if (e1 === 0) tIn = 0; else lIn = 0; }
                    if (in2) { if (e2 === 0) tIn = 0; else lIn = 0; }

                    if (!s1 && !s2) {
                        const c1x = e1 === 2 ? rx : bx, c1y = e1 === 2 ? ry : by;
                        const c2x = e2 === 2 ? rx : bx, c2y = e2 === 2 ? ry : by;
                        const pIdx = paths.length;
                        paths.push({ front: [c1x, c1y], back: [c2x, c2y], frontSlot: -1, backSlot: -1, dead: false });
                        if (e1 === 2) lOut = pIdx + 1; else if (e1 === 3) tOut = pIdx + 1;
                        if (e2 === 2) lOut = -(pIdx + 1); else if (e2 === 3) tOut = -(pIdx + 1);
                    } else if (!s1) {
                        const pIdx = Math.abs(s2) - 1, atF = s2 > 0;
                        const path = paths[pIdx];
                        if (e1 === 2) {
                            if (atF) path.front.push(rx, ry); else path.back.push(rx, ry);
                            lOut = s2;
                        } else if (e1 === 3) {
                            if (atF) path.front.push(bx, by); else path.back.push(bx, by);
                            tOut = s2;
                        }
                    } else if (!s2) {
                        const pIdx = Math.abs(s1) - 1, atF = s1 > 0;
                        const path = paths[pIdx];
                        if (e2 === 2) {
                            if (atF) path.front.push(rx, ry); else path.back.push(rx, ry);
                            lOut = s1;
                        } else if (e2 === 3) {
                            if (atF) path.front.push(bx, by); else path.back.push(bx, by);
                            tOut = s1;
                        }
                    } else {
                        const i1 = Math.abs(s1) - 1, i2 = Math.abs(s2) - 1;
                        if (i1 === i2) {                                  // loop closure
                            const P = paths[i1];
                            P.frontSlot = -1;
                            P.backSlot = -1;
                            continue;
                        }
                        const atF1 = s1 > 0, atF2 = s2 > 0;
                        const P1 = paths[i1], P2 = paths[i2];
                        const sz1 = P1.front.length + P1.back.length;
                        const sz2 = P2.front.length + P2.back.length;
                        let Li, atFL, Si, atFS, L, S;
                        if (sz1 >= sz2) { Li = i1; atFL = atF1; Si = i2; atFS = atF2; L = P1; S = P2; }
                        else { Li = i2; atFL = atF2; Si = i1; atFS = atF1; L = P2; S = P1; }

                        // O(1) repoint: locate the two inactive ends via tracking
                        const jL = atFL ? L.backSlot : L.frontSlot;
                        const jS = atFS ? S.backSlot : S.frontSlot;

                        const fL = L.front, bL_ = L.back, fS = S.front, bS = S.back;
                        let nf, nb;
                        if (atFL) { nf = bL_; nb = fL; } else { nf = fL; nb = bL_; }
                        if (atFS) {
                            for (let k = fS.length - 2; k >= 0; k -= 2) nb.push(fS[k], fS[k + 1]);
                            for (let k = 0; k < bS.length; k++) nb.push(bS[k]);
                        } else {
                            for (let k = bS.length - 2; k >= 0; k -= 2) nb.push(bS[k], bS[k + 1]);
                            for (let k = 0; k < fS.length; k++) nb.push(fS[k]);
                        }
                        L.front = nf; L.back = nb; S.dead = true;

                        if (atFL && jL >= 0) top[jL] = Li + 1;
                        if (jS >= 0) top[jS] = -(Li + 1);

                        L.frontSlot = jL;
                        L.backSlot = jS;
                    }
                }

                top[x] = tOut;
                left = lOut;

                // Update tracking for output slots
                if (tOut) {
                    const pIdx = Math.abs(tOut) - 1;
                    if (tOut > 0) paths[pIdx].frontSlot = x;
                    else paths[pIdx].backSlot = x;
                }
                if (lOut) {
                    const pIdx = Math.abs(lOut) - 1;
                    if (lOut > 0) paths[pIdx].frontSlot = -1;
                    else paths[pIdx].backSlot = -1;
                }
            }
        }

        const result = [];
        for (const p of paths) {
            if (p.dead) continue;
            const out = [];
            for (let k = p.front.length - 2; k >= 0; k -= 2) out.push(p.front[k], p.front[k + 1]);
            for (let k = 0; k < p.back.length; k++) out.push(p.back[k]);
            result.push(out);
        }
        return result;
    }

    global.scanline = scanline;
})(typeof window !== 'undefined' ? window : globalThis);