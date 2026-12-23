
const CONNS = [
    [], [1, 3], [3, 2], [1, 2], [0, 2], null, [0, 3], [0, 1],
    [0, 1], [0, 3], null, [0, 2], [1, 2], [3, 2], [1, 3], []
];
const C5H = [0, 1, 3, 2], C5L = [1, 3, 0, 2];
const C10H = [0, 2, 3, 1], C10L = [0, 1, 3, 2];

// Path: two flat arrays, 'front' reversed when read, 'back' forward.
// Polyline = pairRev(front) ++ back.
// Active-end sign: positive slot = front end, negative = back end.
class Path {
    constructor(front, back) {
        this.front = front;
        this.back = back;
        this.frontSlot = -1;   // top[] index where front end lives, or -1
        this.backSlot = -1;
        this.dead = false;
    }

    extend(atFront, x, y) {
        if (atFront) this.front.push(x, y);
        else this.back.push(x, y);
    }

    // Merge S into this. Active ends meet at the tile.
    // this's active end is front iff atFL; S's active end is front iff atFS.
    // After: this's new front = this's old inactive end,
    //        this's new back  = S's   old inactive end.
    merge(S, atFL, atFS) {
        const fL = this.front, bL = this.back;
        const fS = S.front, bS = S.back;
        const nf = atFL ? bL : fL;
        const nb = atFL ? fL : bL;
        if (atFS) {
            for (let k = fS.length - 2; k >= 0; k -= 2) nb.push(fS[k], fS[k + 1]);
            for (let k = 0; k < bS.length; k++) nb.push(bS[k]);
        } else {
            for (let k = bS.length - 2; k >= 0; k -= 2) nb.push(bS[k], bS[k + 1]);
            for (let k = 0; k < fS.length; k++) nb.push(fS[k]);
        }
        this.front = nf;
        this.back = nb;
        S.dead = true; // eaten by merge
    }

    size() { return this.front.length + this.back.length; }

    toFlat() {
        const n = this.front.length + this.back.length;
        const out = new Array(n);
        let i = 0;
        for (let k = this.front.length - 2; k >= 0; k -= 2) {
            out[i++] = this.front[k]; out[i++] = this.front[k + 1];
        }
        for (let k = 0; k < this.back.length; k++) out[i++] = this.back[k];
        return out;
    }
}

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

            // 4-bit case value, bit set = above equal threshold
            const idx = (BL >= T ? 1 : 0) | (BR >= T ? 2 : 0)
                | (TR >= T ? 4 : 0) | (TL >= T ? 8 : 0);

            // skip non-segment tiles
            if (idx === 0 || idx === 15) { top[x] = 0; left = 0; continue; }

            // edge connectors
            const bB = ((idx & 1) !== 0) !== ((idx & 2) !== 0);
            const bR = ((idx & 2) !== 0) !== ((idx & 4) !== 0);
            const bT = ((idx & 4) !== 0) !== ((idx & 8) !== 0);
            const bL = ((idx & 8) !== 0) !== ((idx & 1) !== 0);

            // Outgoing crossings: always needed when crossed (their coord
            // goes into a path). One division each.
            const tR = bR ? (T - TR) / (BR - TR) : 0;
            const tB = bB ? (T - BL) / (BR - BL) : 0;

            // Incoming crossings: only need a coordinate at border spawn.
            let tIn = bT ? top[x] : 0;
            if (bT && !tIn) {
                const t = (T - TL) / (TR - TL);
                const pIdx = paths.length;
                paths.push(new Path([], [x + t, y]));
                tIn = -(pIdx + 1);
            }
            let lIn = bL ? left : 0;
            if (bL && !lIn) {
                const t = (T - TL) / (BL - TL);
                const pIdx = paths.length;
                paths.push(new Path([], [x, y + t]));
                lIn = -(pIdx + 1);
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

                // Both outgoing: spawn
                if (!s1 && !s2) {
                    const c1x = e1 === 2 ? x + 1 : x + tB;
                    const c1y = e1 === 2 ? y + tR : y + 1;
                    const c2x = e2 === 2 ? x + 1 : x + tB;
                    const c2y = e2 === 2 ? y + tR : y + 1;
                    const pIdx = paths.length;
                    paths.push(new Path([c1x, c1y], [c2x, c2y]));
                    if (e1 === 2) lOut = pIdx + 1; else if (e1 === 3) tOut = pIdx + 1;
                    if (e2 === 2) lOut = -(pIdx + 1); else if (e2 === 3) tOut = -(pIdx + 1);
                }
                // e1 outgoing, extend s2 to it
                else if (!s1) {
                    const c1x = e1 === 2 ? x + 1 : x + tB;
                    const c1y = e1 === 2 ? y + tR : y + 1;
                    const pIdx = Math.abs(s2) - 1, atF = s2 > 0;
                    paths[pIdx].extend(atF, c1x, c1y);
                    if (e1 === 2) lOut = s2; else if (e1 === 3) tOut = s2;
                }
                // e2 outgoing, extend s1 to it
                else if (!s2) {
                    const c2x = e2 === 2 ? x + 1 : x + tB;
                    const c2y = e2 === 2 ? y + tR : y + 1;
                    const pIdx = Math.abs(s1) - 1, atF = s1 > 0;
                    paths[pIdx].extend(atF, c2x, c2y);
                    if (e2 === 2) lOut = s1; else if (e2 === 3) tOut = s1;
                }
                // Both incoming with slots: merge
                else {
                    const i1 = Math.abs(s1) - 1, i2 = Math.abs(s2) - 1;
                    if (i1 === i2) {
                        paths[i1].frontSlot = -1;
                        paths[i1].backSlot = -1;
                        continue;
                    }
                    const atF1 = s1 > 0, atF2 = s2 > 0;
                    const P1 = paths[i1], P2 = paths[i2];
                    let Li, atFL, atFS, L, S;
                    if (P1.size() >= P2.size()) {
                        Li = i1; atFL = atF1; atFS = atF2; L = P1; S = P2;
                    } else {
                        Li = i2; atFL = atF2; atFS = atF1; L = P2; S = P1;
                    }

                    const jL = atFL ? L.backSlot : L.frontSlot;
                    const jS = atFS ? S.backSlot : S.frontSlot;

                    L.merge(S, atFL, atFS);

                    if (atFL && jL >= 0) top[jL] = Li + 1;
                    if (jS >= 0) top[jS] = -(Li + 1);

                    L.frontSlot = jL;
                    L.backSlot = jS;
                }
            }

            top[x] = tOut;
            left = lOut;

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
        if (!p.dead) result.push(p.toFlat());
    }
    return result;
}

export { scanline };
