// scanline.js
//
// scanline(pixels, W, H, T)
//   pixels : Uint8Array of length W*H (8-bit luminance, 0..255)
//   W, H   : image dimensions
//   T      : threshold
//
// Returns an array of polylines. Each polyline is an array of [x, y] points.

(function (global) {
    'use strict';

    // Linear interpolation of the crossing point of an edge whose endpoints
    // have values v1 and v2 (v1 and v2 straddle T).
    function interp(v1, v2, x1, y1, x2, y2, T) {
        if (v1 === v2) return [(x1 + x2) * 0.5, (y1 + y2) * 0.5];
        const t = (T - v1) / (v2 - v1);
        return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
    }

    // Chain per-tile segments into longer polylines by matching endpoints.
    function stitch(segments) {
        const PREC = 1000;
        const keyOf = (p) => Math.round(p[0] * PREC) + ',' + Math.round(p[1] * PREC);

        const adj = new Map();
        for (let i = 0; i < segments.length; i++) {
            const [a, b] = segments[i];
            const ka = keyOf(a), kb = keyOf(b);
            let la = adj.get(ka); if (!la) adj.set(ka, la = []);
            let lb = adj.get(kb); if (!lb) adj.set(kb, lb = []);
            la.push(i); lb.push(i);
        }

        const used = new Uint8Array(segments.length);
        const polylines = [];

        for (let i = 0; i < segments.length; i++) {
            if (used[i]) continue;
            used[i] = 1;

            const [a, b] = segments[i];
            const forward = [a, b];
            let fKey = keyOf(b);

            for (; ;) {                                  // extend forward
                const list = adj.get(fKey);
                let next = -1;
                if (list) for (let k = 0; k < list.length; k++)
                    if (!used[list[k]]) { next = list[k]; break; }
                if (next === -1) break;
                used[next] = 1;
                const s = segments[next];
                const other = keyOf(s[0]) === fKey ? s[1] : s[0];
                forward.push(other);
                fKey = keyOf(other);
            }

            const backward = [];
            let bKey = keyOf(a);
            for (; ;) {                                  // extend backward
                const list = adj.get(bKey);
                let next = -1;
                if (list) for (let k = 0; k < list.length; k++)
                    if (!used[list[k]]) { next = list[k]; break; }
                if (next === -1) break;
                used[next] = 1;
                const s = segments[next];
                const other = keyOf(s[0]) === bKey ? s[1] : s[0];
                backward.push(other);
                bKey = keyOf(other);
            }

            backward.reverse();
            polylines.push(backward.concat(forward));
        }

        return polylines;
    }

    function scanline(pixels, W, H, T) {
        const segments = [];

        for (let y = 0; y < H - 1; y++) {
            const row = y * W;
            const rowBelow = (y + 1) * W;

            for (let x = 0; x < W - 1; x++) {
                // The 4 pixels forming the tile
                const tl = pixels[row + x];
                const tr = pixels[row + x + 1];
                const bl = pixels[rowBelow + x];
                const br = pixels[rowBelow + x + 1];

                const idx =
                    (tl >= T ? 1 : 0) |
                    (tr >= T ? 2 : 0) |
                    (br >= T ? 4 : 0) |
                    (bl >= T ? 8 : 0);

                if (idx === 0 || idx === 15) continue;

                // Lazy edge crossing points
                let topC, rightC, bottomC, leftC;
                const getTop = () => topC ??= interp(tl, tr, x, y, x + 1, y, T);
                const getRight = () => rightC ??= interp(tr, br, x + 1, y, x + 1, y + 1, T);
                const getBottom = () => bottomC ??= interp(bl, br, x, y + 1, x + 1, y + 1, T);
                const getLeft = () => leftC ??= interp(tl, bl, x, y, x, y + 1, T);

                switch (idx) {
                    case 1: segments.push([getLeft(), getTop()]); break;
                    case 2: segments.push([getTop(), getRight()]); break;
                    case 3: segments.push([getLeft(), getRight()]); break;
                    case 4: segments.push([getRight(), getBottom()]); break;
                    case 5: {                                        // TL+BR inside (ambiguous)
                        const center = (tl + tr + bl + br) * 0.25;
                        if (center >= T) {
                            segments.push([getTop(), getRight()]);
                            segments.push([getLeft(), getBottom()]);
                        } else {
                            segments.push([getLeft(), getTop()]);
                            segments.push([getRight(), getBottom()]);
                        }
                        break;
                    }
                    case 6: segments.push([getTop(), getBottom()]); break;
                    case 7: segments.push([getLeft(), getBottom()]); break;
                    case 8: segments.push([getBottom(), getLeft()]); break;
                    case 9: segments.push([getTop(), getBottom()]); break;
                    case 10: {                                       // TR+BL inside (ambiguous)
                        const center = (tl + tr + bl + br) * 0.25;
                        if (center >= T) {
                            segments.push([getTop(), getLeft()]);
                            segments.push([getRight(), getBottom()]);
                        } else {
                            segments.push([getTop(), getRight()]);
                            segments.push([getLeft(), getBottom()]);
                        }
                        break;
                    }
                    case 11: segments.push([getRight(), getBottom()]); break;
                    case 12: segments.push([getLeft(), getRight()]); break;
                    case 13: segments.push([getTop(), getRight()]); break;
                    case 14: segments.push([getLeft(), getTop()]); break;
                }
            }
        }

        return stitch(segments);
    }

    global.scanline = scanline;
})(typeof window !== 'undefined' ? window : globalThis);