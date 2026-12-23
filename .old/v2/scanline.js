// scanline.js
(function (global) {
    'use strict';

    const PREC = 1000;        // quantize 1/1000 px for endpoint keys
    const Y_MULT = 67108864;    // 2^26 — safe up to ~67k px per axis

    function stitch(segs, n) {
        if (n === 0) return [];

        const adj = new Map();
        const kS = new Float64Array(n);
        const kE = new Float64Array(n);

        for (let i = 0; i < n; i++) {
            const o = i * 4;
            const k1 = Math.round(segs[o] * PREC) * Y_MULT + Math.round(segs[o + 1] * PREC);
            const k2 = Math.round(segs[o + 2] * PREC) * Y_MULT + Math.round(segs[o + 3] * PREC);
            kS[i] = k1;
            kE[i] = k2;

            let l = adj.get(k1);
            if (l === undefined) adj.set(k1, l = []);
            l.push(i);
            if (k2 !== k1) {
                l = adj.get(k2);
                if (l === undefined) adj.set(k2, l = []);
                l.push(i);
            }
        }

        const used = new Uint8Array(n);
        const polys = [];

        for (let i = 0; i < n; i++) {
            if (used[i]) continue;
            used[i] = 1;

            // Walk forward from end of segment i.
            const fwd = [segs[i * 4 + 2], segs[i * 4 + 3]];
            let curKey = kE[i];
            for (; ;) {
                const list = adj.get(curKey);
                if (list === undefined) break;
                let j = -1;
                for (let k = 0; k < list.length; k++) if (!used[list[k]]) { j = list[k]; break; }
                if (j === -1) break;
                used[j] = 1;
                if (kS[j] === curKey) {
                    fwd.push(segs[j * 4 + 2], segs[j * 4 + 3]);
                    curKey = kE[j];
                } else {
                    fwd.push(segs[j * 4], segs[j * 4 + 1]);
                    curKey = kS[j];
                }
            }

            // Walk backward from start of segment i.
            const back = [];
            curKey = kS[i];
            for (; ;) {
                const list = adj.get(curKey);
                if (list === undefined) break;
                let j = -1;
                for (let k = 0; k < list.length; k++) if (!used[list[k]]) { j = list[k]; break; }
                if (j === -1) break;
                used[j] = 1;
                if (kE[j] === curKey) {
                    back.push(segs[j * 4], segs[j * 4 + 1]);
                    curKey = kS[j];
                } else {
                    back.push(segs[j * 4 + 2], segs[j * 4 + 3]);
                    curKey = kE[j];
                }
            }

            const poly = new Array(back.length + 2 + fwd.length);
            let w = 0;
            for (let k = back.length - 2; k >= 0; k -= 2) { poly[w++] = back[k]; poly[w++] = back[k + 1]; }
            poly[w++] = segs[i * 4];
            poly[w++] = segs[i * 4 + 1];
            for (let k = 0; k < fwd.length; k++) poly[w++] = fwd[k];
            polys.push(poly);
        }

        return polys;
    }

    function scanline(pixels, W, H, T) {
        const Wm1 = W - 1, Hm1 = H - 1;
        let segs = new Float64Array(4096);
        let nSeg = 0;

        for (let y = 0; y < Hm1; y++) {
            // Grow once per row (max 2 segs per tile).
            const needed = (nSeg + Wm1 * 2 + 2) * 4;
            if (needed > segs.length) {
                let len = segs.length;
                while (len < needed) len *= 2;
                const ns = new Float64Array(len);
                ns.set(segs);
                segs = ns;
            }

            const row = y * W;
            for (let x = 0; x < Wm1; x++) {
                const p = row + x;
                const tl = pixels[p];
                const tr = pixels[p + 1];
                const bl = pixels[p + W];
                const br = pixels[p + W + 1];

                const idx = (tl >= T ? 1 : 0) | (tr >= T ? 2 : 0)
                    | (br >= T ? 4 : 0) | (bl >= T ? 8 : 0);
                if (idx === 0 || idx === 15) continue;

                // On a crossed edge the two endpoint values necessarily differ,
                // so no division by zero happens for the ones we actually use.
                const tTop = (T - tl) / (tr - tl);
                const tRight = (T - tr) / (br - tr);
                const tBottom = (T - bl) / (br - bl);
                const tLeft = (T - tl) / (bl - tl);

                const topX = x + tTop, topY = y;
                const rightX = x + 1, rightY = y + tRight;
                const bottomX = x + tBottom, bottomY = y + 1;
                const leftX = x, leftY = y + tLeft;

                let o = nSeg * 4;
                switch (idx) {
                    case 1:
                        segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = topX; segs[o + 3] = topY; nSeg++; break;
                    case 2:
                        segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = rightX; segs[o + 3] = rightY; nSeg++; break;
                    case 3:
                        segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = rightX; segs[o + 3] = rightY; nSeg++; break;
                    case 4:
                        segs[o] = rightX; segs[o + 1] = rightY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++; break;
                    case 5:
                        if (tl + tr + bl + br >= 4 * T) {
                            segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = rightX; segs[o + 3] = rightY; nSeg++; o += 4;
                            segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++;
                        } else {
                            segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = topX; segs[o + 3] = topY; nSeg++; o += 4;
                            segs[o] = rightX; segs[o + 1] = rightY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++;
                        }
                        break;
                    case 6:
                        segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++; break;
                    case 7:
                        segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++; break;
                    case 8:
                        segs[o] = bottomX; segs[o + 1] = bottomY; segs[o + 2] = leftX; segs[o + 3] = leftY; nSeg++; break;
                    case 9:
                        segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++; break;
                    case 10:
                        if (tl + tr + bl + br >= 4 * T) {
                            segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = leftX; segs[o + 3] = leftY; nSeg++; o += 4;
                            segs[o] = rightX; segs[o + 1] = rightY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++;
                        } else {
                            segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = rightX; segs[o + 3] = rightY; nSeg++; o += 4;
                            segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++;
                        }
                        break;
                    case 11:
                        segs[o] = rightX; segs[o + 1] = rightY; segs[o + 2] = bottomX; segs[o + 3] = bottomY; nSeg++; break;
                    case 12:
                        segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = rightX; segs[o + 3] = rightY; nSeg++; break;
                    case 13:
                        segs[o] = topX; segs[o + 1] = topY; segs[o + 2] = rightX; segs[o + 3] = rightY; nSeg++; break;
                    case 14:
                        segs[o] = leftX; segs[o + 1] = leftY; segs[o + 2] = topX; segs[o + 3] = topY; nSeg++; break;
                }
            }
        }

        return stitch(segs, nSeg);
    }

    global.scanline = scanline;
})(typeof window !== 'undefined' ? window : globalThis);