// scanline.js
//
// scanline(pixels, W, H, T) -> Array of polylines (each a flat [x0,y0,x1,y1,...])
//
// Corner bits for tile idx: bit0=BL, bit1=BR, bit2=TR, bit3=TL.
// Crossings: BL≠BR bottom, BR≠TR right, TR≠TL top, TL≠BL left.
// Path: { front: [], back: [] }; polyline = pairRev(front) ++ back.
// Slot: { path, atFront }.  State per scan row: topPaths[W] + leftPath.

(function (global) {
    'use strict';

    function scanline(pixels, W, H, T) {
        const paths = [];
        const topPaths = new Array(W).fill(null);
        let leftPath = null;

        function pairRev(arr) {
            const n = arr.length, out = new Array(n);
            for (let i = 0; i < n; i += 2) {
                out[n - 2 - i] = arr[i];
                out[n - 1 - i] = arr[i + 1];
            }
            return out;
        }
        function pairRevInto(dst, src) {
            for (let i = src.length - 2; i >= 0; i -= 2) dst.push(src[i], src[i + 1]);
        }
        function appendInto(dst, src) {
            for (let i = 0; i < src.length; i++) dst.push(src[i]);
        }
        function makePath(x1, y1, x2, y2) {
            const p = { front: [x1, y1], back: [x2, y2], dead: false };
            paths.push(p); return p;
        }
        function makeBorderPath(x, y) {
            const p = { front: [], back: [x, y], dead: false };
            paths.push(p); return p;
        }
        function extend(path, atFront, x, y) {
            if (atFront) path.front.push(x, y);
            else path.back.push(x, y);
        }
        // Mutate q1 into the merged path, kill q2.
        // Regardless of atF1/atF2: q1's other end -> P.front, q2's other end -> P.back.
        function _merge(q1, atF1, q2, atF2) {
            const f1 = q1.front, b1 = q1.back, f2 = q2.front, b2 = q2.back;
            let nf, nb;
            if (atF1) { nf = b1; nb = f1; } else { nf = f1; nb = b1; }
            if (atF2) { pairRevInto(nb, f2); appendInto(nb, b2); }
            else { pairRevInto(nb, b2); appendInto(nb, f2); }
            q1.front = nf; q1.back = nb;
            q2.dead = true;
            return q1;
        }
        function merge(L, atFL, S, atFS) {
            const fL = L.front, bL = L.back, fS = S.front, bS = S.back;
            let nf, nb;
            if (atFL) { nf = bL; nb = fL; } else { nf = fL; nb = bL; }
            if (atFS) { pairRevInto(nb, fS); appendInto(nb, bS); }
            else { pairRevInto(nb, bS); appendInto(nb, fS); }
            L.front = nf; L.back = nb;
            S.dead = true;
        }

        for (let y = 0; y < H - 1; y++) {
            leftPath = null;
            const row = y * W;
            for (let x = 0; x < W - 1; x++) {
                const p = row + x;
                const TL = pixels[p], TR = pixels[p + 1];
                const BL = pixels[p + W], BR = pixels[p + W + 1];

                const idx = (BL >= T ? 1 : 0) | (BR >= T ? 2 : 0)
                    | (TR >= T ? 4 : 0) | (TL >= T ? 8 : 0);

                if (idx === 0 || idx === 15) { topPaths[x] = null; leftPath = null; continue; }

                const bB = ((idx & 1) !== 0) !== ((idx & 2) !== 0);
                const bR = ((idx & 2) !== 0) !== ((idx & 4) !== 0);
                const bT = ((idx & 4) !== 0) !== ((idx & 8) !== 0);
                const bL = ((idx & 8) !== 0) !== ((idx & 1) !== 0);

                let topX, topY, rightX, rightY, bottomX, bottomY, leftX, leftY;
                if (bT) { const t = (T - TL) / (TR - TL); topX = x + t; topY = y; }
                if (bR) { const t = (T - TR) / (BR - TR); rightX = x + 1; rightY = y + t; }
                if (bB) { const t = (T - BL) / (BR - BL); bottomX = x + t; bottomY = y + 1; }
                if (bL) { const t = (T - TL) / (BL - TL); leftX = x; leftY = y + t; }

                let topPath = null, leftPathIn = null;
                if (bT) topPath = topPaths[x] || { path: makeBorderPath(topX, topY), atFront: false };
                if (bL) leftPathIn = leftPath || { path: makeBorderPath(leftX, leftY), atFront: false };

                let conns;
                switch (idx) {
                    case 1: conns = [['L', 'B']]; break;
                    case 2: conns = [['B', 'R']]; break;
                    case 3: conns = [['L', 'R']]; break;
                    case 4: conns = [['T', 'R']]; break;
                    case 5:
                        if (TL + TR + BL + BR >= 4 * T) conns = [['T', 'L'], ['B', 'R']];
                        else conns = [['L', 'B'], ['T', 'R']];
                        break;
                    case 6: conns = [['T', 'B']]; break;
                    case 7: conns = [['T', 'L']]; break;
                    case 8: conns = [['T', 'L']]; break;
                    case 9: conns = [['T', 'B']]; break;
                    case 10:
                        if (TL + TR + BL + BR >= 4 * T) conns = [['T', 'R'], ['B', 'L']];
                        else conns = [['T', 'L'], ['B', 'R']];
                        break;
                    case 11: conns = [['T', 'R']]; break;
                    case 12: conns = [['L', 'R']]; break;
                    case 13: conns = [['B', 'R']]; break;
                    case 14: conns = [['L', 'B']]; break;
                }

                let outTop = null, outLeft = null;
                const incoming = { T: topPath, L: leftPathIn };

                for (let ci = 0; ci < conns.length; ci++) {
                    const e1 = conns[ci][0], e2 = conns[ci][1];
                    const i1 = e1 === 'T' || e1 === 'L';
                    const i2 = e2 === 'T' || e2 === 'L';

                    if (i1 && i2) {                                     // merge
                        const s1 = incoming[e1], s2 = incoming[e2];
                        incoming[e1] = null; incoming[e2] = null;
                        if (s1.path === s2.path) continue;                // loop closure

                        const sz1 = s1.path.front.length + s1.path.back.length;
                        const sz2 = s2.path.front.length + s2.path.back.length;
                        const [L, S] = sz1 >= sz2 ? [s1, s2] : [s2, s1];

                        merge(L.path, L.atFront, S.path, S.atFront);

                        for (let j = 0; j < W; j++) {
                            if (j === x) continue;
                            const s = topPaths[j];
                            if (!s) continue;
                            if (s.path === L.path && s.atFront === !L.atFront) topPaths[j] = { path: L.path, atFront: true };
                            else if (s.path === S.path && s.atFront === !S.atFront) topPaths[j] = { path: L.path, atFront: false };
                        }
                    }
                    else if (i1 || i2) {                              // extend
                        const incEdge = i1 ? e1 : e2;
                        const outEdge = i1 ? e2 : e1;
                        const s = incoming[incEdge]; incoming[incEdge] = null;
                        const cx = outEdge === 'R' ? rightX : bottomX;
                        const cy = outEdge === 'R' ? rightY : bottomY;
                        extend(s.path, s.atFront, cx, cy);
                        if (outEdge === 'R') outLeft = { path: s.path, atFront: s.atFront };
                        else outTop = { path: s.path, atFront: s.atFront };
                    } else {                                            // spawn
                        const c1x = e1 === 'R' ? rightX : bottomX;
                        const c1y = e1 === 'R' ? rightY : bottomY;
                        const c2x = e2 === 'R' ? rightX : bottomX;
                        const c2y = e2 === 'R' ? rightY : bottomY;
                        const P = makePath(c1x, c1y, c2x, c2y);
                        if (e1 === 'R') outLeft = { path: P, atFront: true };
                        else outTop = { path: P, atFront: true };
                        if (e2 === 'R') outLeft = { path: P, atFront: false };
                        else outTop = { path: P, atFront: false };
                    }
                }

                topPaths[x] = outTop;
                leftPath = outLeft;
            }
        }

        const result = [];
        for (let i = 0; i < paths.length; i++) {
            const p = paths[i];
            if (p.dead) continue;
            const full = pairRev(p.front);
            for (let k = 0; k < p.back.length; k++) full.push(p.back[k]);
            result.push(full);
        }
        return result;
    }

    global.scanline = scanline;
})(typeof window !== 'undefined' ? window : globalThis);