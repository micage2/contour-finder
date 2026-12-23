// =========================================================================
// Conventions
// -------------------------------------------------------------------------
// Corners of a tile, clockwise from bottom-left:
//   bit 0 = bottom-left   (BL)
//   bit 1 = bottom-right  (BR)
//   bit 2 = top-right     (TR)
//   bit 3 = top-left      (TL)
// A bit is 1 if the corner's pixel value is >= T.
//
// Edges, by bit:
//   BOTTOM = 1  (BL -- BR)
//   RIGHT  = 2  (BR -- TR)
//   TOP    = 4  (TR -- TL)
//   LEFT   = 8  (TL -- BL)
//
// TOP and LEFT are incoming edges: their references come from tiles
// already processed (the tile above, or the tile to the left).
// BOTTOM and RIGHT are outgoing edges: their references are stored
// for tiles not yet processed.
// =========================================================================
const BOTTOM = 1;
const RIGHT = 2;
const TOP = 4;
const LEFT = 8;
const INCOMING = TOP | LEFT;

// Which edges of a tile are crossed, indexed by the 4-bit corner case.
// Complementary cases share the same value:
//   1 ↔ 14, 2 ↔ 13, 3 ↔ 12, 4 ↔ 11, 6 ↔ 9, 7 ↔ 8.
// Cases 0 and 15 have no crossings.
// Cases 5 and 10 have all four edges crossed (mask 15); their edge
// pairing is resolved separately using the tile's center value.
const CROSSED_EDGES = new Uint8Array([
    0, 9, 3, 10, 6, 15, 5, 12,
    12, 5, 15, 6, 10, 3, 9, 0
]);

// =========================================================================
// Edge references
// -------------------------------------------------------------------------
// When a contour crosses a tile edge, the edge holds a "reference" to
// one end of a path. The reference is a signed integer:
//   +(pathIndex + 1)  ->  the path's front end is on this edge
//   -(pathIndex + 1)  ->  the path's back end is on this edge
//   0                 ->  no path on this edge
//
// References live in two places:
//   top[x]  - one reference per image column, for the top edge of
//             tile (x, y). Written by tile (x, y)'s bottom edge,
//             read by tile (x, y+1)'s top edge.
//   leftRef - reference for the left edge of the current tile.
//             Written by the previous tile's right edge, cleared at
//             the start of each row because no path enters from the
//             image's left border.
// =========================================================================

// =========================================================================
// Path
// -------------------------------------------------------------------------
// A path stores its points in two flat arrays:
//   frontPoints - the front half, stored in reverse order so that the
//                 front end is always at the last index
//   backPoints  - the back half, stored in normal order so that the
//                 back end is always at the last index
//
// Output polyline:  reverse(frontPoints) ++ backPoints
//
// frontInTop / backInTop record the top[] index where the path's
// front / back end is currently referenced, or -1 if that end is not
// referenced in top[] (for example, if it is at the left edge, at an
// image border, or the two ends have just been connected together).
// Recording these allows a merge to update the affected top[] entries
// directly without searching the whole array.
// =========================================================================
class Path {
    constructor(frontPoints, backPoints) {
        this.frontPoints = frontPoints;
        this.backPoints = backPoints;
        this.frontInTop = -1;
        this.backInTop = -1;
        this.dead = false;
    }

    // Total number of coordinates in both arrays.
    size() {
        return this.frontPoints.length + this.backPoints.length;
    }

    // Add a point to the indicated end of the path.
    extend(atFront, x, y) {
        if (atFront) this.frontPoints.push(x, y);
        else this.backPoints.push(x, y);
    }

    // Join this path with another path. The two active ends (the ends
    // referenced by the current tile) meet at the tile and are no
    // longer separate ends. After the operation:
    //   this path's new front end = this path's old inactive end
    //   this path's new back end  = other path's old inactive end
    // The other path is marked dead.
    merge(other, thisActiveAtFront, otherActiveAtFront) {
        const fThis = this.frontPoints, bThis = this.backPoints;
        const fOth = other.frontPoints, bOth = other.backPoints;

        const newFront = thisActiveAtFront ? bThis : fThis;
        const newBack = thisActiveAtFront ? fThis : bThis;

        // Walk the other path from its active end to its inactive end and
        // append its points to newBack.
        if (otherActiveAtFront) {
            for (let k = fOth.length - 2; k >= 0; k -= 2) newBack.push(fOth[k], fOth[k + 1]);
            for (let k = 0; k < bOth.length; k++) newBack.push(bOth[k]);
        } else {
            for (let k = bOth.length - 2; k >= 0; k -= 2) newBack.push(bOth[k], bOth[k + 1]);
            for (let k = 0; k < fOth.length; k++) newBack.push(fOth[k]);
        }

        this.frontPoints = newFront;
        this.backPoints = newBack;
        other.dead = true;
    }

    // Return the path as one flat array [x0, y0, x1, y1, ...].
    toFlat() {
        const out = [];
        for (let k = this.frontPoints.length - 2; k >= 0; k -= 2) out.push(this.frontPoints[k], this.frontPoints[k + 1]);
        for (let k = 0; k < this.backPoints.length; k++) out.push(this.backPoints[k]);
        return out;
    }
}

// =========================================================================
// scanline(pixels, W, H, T)
// -------------------------------------------------------------------------
// Extract contour lines from an 8-bit greyscale image at threshold T.
//   pixels - Uint8Array of length W*H, row-major (pixels[y*W + x]).
// Returns an array of polylines; each polyline is a flat array
// [x0, y0, x1, y1, ...].
//
// Tiles are visited row by row, left to right. Each tile reads its
// incoming edge references (top and left) from already-processed
// tiles and writes its outgoing edge references (bottom and right)
// for tiles that will come later.
// =========================================================================
const ASYMPTOTIC_DECIDER = !0;

function scanline(pixels, W, H, T) {
    const paths = [];
    const top = new Int32Array(W);      // one reference per column
    let leftRef = 0;                     // reference for the current left edge
    const edgeList = new Uint8Array(4);  // reused array of edge bits for the current tile, in pairs

    for (let y = 0; y < H - 1; y++) {
        leftRef = 0;
        const rowStart = y * W;

        for (let x = 0; x < W - 1; x++) {
            const p = rowStart + x;
            const TL = pixels[p];
            const TR = pixels[p + 1];
            const BL = pixels[p + W];
            const BR = pixels[p + W + 1];

            // 4-bit corner case index.
            const caseIndex = (BL >= T ? 1 : 0) | (BR >= T ? 2 : 0)
                | (TR >= T ? 4 : 0) | (TL >= T ? 8 : 0);

            // Which edges of this tile are crossed.
            const crossedEdges = CROSSED_EDGES[caseIndex];
            if (crossedEdges === 0) {
                top[x] = 0;
                leftRef = 0;
                continue;
            }

            // Build the list of edge pairs to connect. Each pair is two
            // edges that a contour passes through inside this tile.
            let edgeCount;
            if (crossedEdges === 15) {
                // All four edges crossed. Use the average of the four corners
                // to decide which of the two possible pairings applies.
                //   case 5  = BL and TR are on the same side of T
                //   case 10 = BR and TL are on the same side of T
                // When the center is on the same side as the two diagonal
                // corners, those corners are joined through the center and
                // the other two are separated.

                let centerAboveT;
                if (ASYMPTOTIC_DECIDER) {
                    // Nielson & Hamann (1991),
                    // "The Asymptotic Decider: Removing the Ambiguity in Marching Cubes"
                    // a = f(1,0) - f(0,0), b = f(0,1) - f(0,0), c = f(0,0) - f(1,0) - f(0,1) + f(1,1)
                    const a = BR - BL, b = TL - BL;
                    // const c = BL - BR - TL + TR;
                    const c = TR - TL - a;
                    const saddle_value = c > 1e-3 ? BL - a*b/c : (TL + TR + BL + BR) >> 2;
                    centerAboveT = saddle_value >= T;
                }
                else {
                    centerAboveT = (TL + TR + BL + BR) >= 4 * T;
                }

                edgeCount = 4;
                if ((caseIndex === 5) === centerAboveT) {
                    edgeList[0] = TOP; edgeList[1] = LEFT;
                    edgeList[2] = BOTTOM; edgeList[3] = RIGHT;
                } else {
                    edgeList[0] = LEFT; edgeList[1] = BOTTOM;
                    edgeList[2] = TOP; edgeList[3] = RIGHT;
                }
            } else {
                // Two edges crossed: split the mask into its two bits.
                const firstEdge = crossedEdges & -crossedEdges;
                edgeList[0] = firstEdge;
                edgeList[1] = crossedEdges ^ firstEdge;
                edgeCount = 2;
            }

            // Outgoing crossing coordinates. Division by zero cannot occur
            // for a crossed edge because its two corner values differ.
            const rightX = x + 1;
            const rightY = y + (T - TR) / (BR - TR);
            const bottomX = x + (T - BL) / (BR - BL);
            const bottomY = y + 1;

            // Read the incoming references. A zero reference on an incoming
            // edge means the edge is at the image border (top or left side
            // of the image): no tile before this one produced a reference,
            // so start a new path at the border crossing.
            let incomingTop = (crossedEdges & TOP) ? top[x] : 0;
            let incomingLeft = (crossedEdges & LEFT) ? leftRef : 0;

            if ((crossedEdges & TOP) && !incomingTop) {
                const borderX = x + (T - TL) / (TR - TL);
                const pathIndex = paths.length;
                paths.push(new Path([], [borderX, y]));
                incomingTop = -(pathIndex + 1);
            }
            if ((crossedEdges & LEFT) && !incomingLeft) {
                const borderY = y + (T - TL) / (BL - TL);
                const pathIndex = paths.length;
                paths.push(new Path([], [x, borderY]));
                incomingLeft = -(pathIndex + 1);
            }

            // Outgoing references for the next row and the next tile.
            let outgoingTop = 0;
            let outgoingLeft = 0;

            // Process each edge pair.
            for (let pairIndex = 0; pairIndex < edgeCount; pairIndex += 2) {
                const edge1 = edgeList[pairIndex];
                const edge2 = edgeList[pairIndex + 1];
                const edge1IsIncoming = (edge1 & INCOMING) !== 0;
                const edge2IsIncoming = (edge2 & INCOMING) !== 0;

                // Read the incoming references (if any). Clear the local
                // variables afterwards so that a second pair in an ambiguous
                // case cannot reuse the same reference.
                const ref1 = edge1IsIncoming ? (edge1 === TOP ? incomingTop : incomingLeft) : 0;
                const ref2 = edge2IsIncoming ? (edge2 === TOP ? incomingTop : incomingLeft) : 0;
                if (edge1IsIncoming) { if (edge1 === TOP) incomingTop = 0; else incomingLeft = 0; }
                if (edge2IsIncoming) { if (edge2 === TOP) incomingTop = 0; else incomingLeft = 0; }

                if (!ref1 && !ref2) {
                    // Both edges outgoing: start a new path through the tile.
                    const x1 = edge1 === RIGHT ? rightX : bottomX;
                    const y1 = edge1 === RIGHT ? rightY : bottomY;
                    const x2 = edge2 === RIGHT ? rightX : bottomX;
                    const y2 = edge2 === RIGHT ? rightY : bottomY;
                    const pathIndex = paths.length;
                    paths.push(new Path([x1, y1], [x2, y2]));
                    if (edge1 === RIGHT) outgoingLeft = (pathIndex + 1);
                    else outgoingTop = (pathIndex + 1);
                    if (edge2 === RIGHT) outgoingLeft = -(pathIndex + 1);
                    else outgoingTop = -(pathIndex + 1);

                } else if (!ref1) {
                    // edge1 is outgoing, ref2 is incoming: extend ref2's path to edge1.
                    const cx = edge1 === RIGHT ? rightX : bottomX;
                    const cy = edge1 === RIGHT ? rightY : bottomY;
                    const pathIndex = Math.abs(ref2) - 1;
                    paths[pathIndex].extend(ref2 > 0, cx, cy);
                    if (edge1 === RIGHT) outgoingLeft = ref2;
                    else outgoingTop = ref2;

                } else if (!ref2) {
                    // edge2 is outgoing, ref1 is incoming: extend ref1's path to edge2.
                    const cx = edge2 === RIGHT ? rightX : bottomX;
                    const cy = edge2 === RIGHT ? rightY : bottomY;
                    const pathIndex = Math.abs(ref1) - 1;
                    paths[pathIndex].extend(ref1 > 0, cx, cy);
                    if (edge2 === RIGHT) outgoingLeft = ref1;
                    else outgoingTop = ref1;

                } else {
                    // Both edges incoming and both hold references: merge the
                    // two paths, or close the loop if they are the same path.
                    const pathIndex1 = Math.abs(ref1) - 1;
                    const pathIndex2 = Math.abs(ref2) - 1;

                    if (pathIndex1 === pathIndex2) {
                        // Same path on both incoming edges: the loop closes here.
                        // Both ends are connected and the path is complete.
                        paths[pathIndex1].frontInTop = -1;
                        paths[pathIndex1].backInTop = -1;
                        continue;
                    }

                    // Merge the smaller path into the larger one. This keeps
                    // the total copying work at O(points * log(paths)) even
                    // when many merges involve one long path.
                    const ref1AtFront = ref1 > 0;
                    const ref2AtFront = ref2 > 0;
                    const path1 = paths[pathIndex1], path2 = paths[pathIndex2];
                    let largerIndex, largerEndAtFront, smallerEndAtFront, larger, smaller;
                    if (path1.size() >= path2.size()) {
                        largerIndex = pathIndex1;
                        largerEndAtFront = ref1AtFront;
                        smallerEndAtFront = ref2AtFront;
                        larger = path1; smaller = path2;
                    } else {
                        largerIndex = pathIndex2;
                        largerEndAtFront = ref2AtFront;
                        smallerEndAtFront = ref1AtFront;
                        larger = path2; smaller = path1;
                    }

                    // Find the top[] indices where the inactive ends live.
                    const largerOtherTop = largerEndAtFront ? larger.backInTop : larger.frontInTop;
                    const smallerOtherTop = smallerEndAtFront ? smaller.backInTop : smaller.frontInTop;

                    larger.merge(smaller, largerEndAtFront, smallerEndAtFront);

                    // After the merge:
                    //   larger's old inactive end is now its front end
                    //   smaller's old inactive end is now larger's back end
                    if (largerEndAtFront && largerOtherTop >= 0) top[largerOtherTop] = (largerIndex + 1);
                    if (smallerOtherTop >= 0) top[smallerOtherTop] = -(largerIndex + 1);

                    larger.frontInTop = largerOtherTop;
                    larger.backInTop = smallerOtherTop;
                }
            }

            // Store outgoing references for the next row and the next tile.
            top[x] = outgoingTop;
            leftRef = outgoingLeft;

            // Update the path fields that track where each end is referenced.
            if (outgoingTop) {
                const pathIndex = Math.abs(outgoingTop) - 1;
                if (outgoingTop > 0) paths[pathIndex].frontInTop = x;
                else paths[pathIndex].backInTop = x;
            }
            if (outgoingLeft) {
                const pathIndex = Math.abs(outgoingLeft) - 1;
                // The left edge has no top[] entry: mark as untracked there.
                if (outgoingLeft > 0) paths[pathIndex].frontInTop = -1;
                else paths[pathIndex].backInTop = -1;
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
