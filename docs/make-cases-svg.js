#!/usr/bin/env node
'use strict';

// make-cases-svg.js — render a grid of marching-squares case tiles as an SVG file.
//
// Each entry of the case map is a 4-bit corner case (0..15):
//   bit 0 = bottom-left, bit 1 = bottom-right, bit 2 = top-right, bit 3 = top-left.
// A bit is 1 when that corner is on the "above threshold" side.
//
// Crossing points are placed at the midpoint of their edge (intersection
// parameter 0.5). No interpolation is done.
//
// Usage:
//   node make-cases-svg.js                      writes cases.svg from the built-in 4x4 map
//   node make-cases-svg.js map.json             reads the map from JSON, writes cases.svg
//   node make-cases-svg.js map.json out.svg     writes to the named file
//
// JSON input: either a 2D array of case numbers, or
//   { "map": [[...]], "options": { ... } }
//
// A map entry may be a number 0..15 or an object { "case": 5, "centerAbove": true }.
// The centerAbove flag only matters for the two ambiguous cases 5 and 10
// (all four edges crossed). When it is missing it defaults to false.
//
// Options (all optional):
//   tileSize    tile edge length in pixels          (default 100)
//   gap         space between tiles in pixels       (default 24)
//   margin      outer margin in pixels              (default 20)
//   showLabels  draw the case number in each tile   (default true)
//   legend      draw the legend band at the top     (default true)

const fs = require('fs');

// ---------------------------------------------------------------------------
// Conventions (same as scanline.js)
// ---------------------------------------------------------------------------

const BOTTOM = 1;
const RIGHT = 2;
const TOP = 4;
const LEFT = 8;

// Crossed edges for each 4-bit corner case. Complementary cases share a value.
const CROSSED_EDGES = [
    0, 9, 3, 10, 6, 15, 5, 12,
    12, 5, 15, 6, 10, 3, 9, 0,
];

// Corner position in tile coordinates (0..100) and the bit it reads.
const CORNERS = [
    { bit: 0, x: 0, y: 100 }, // bottom-left
    { bit: 1, x: 100, y: 100 }, // bottom-right
    { bit: 2, x: 100, y: 0 }, // top-right
    { bit: 3, x: 0, y: 0 }, // top-left
];

// Midpoint of each edge in tile coordinates (intersection parameter 0.5).
const EDGE_MIDPOINT = {
    [BOTTOM]: { x: 50, y: 100 },
    [RIGHT]: { x: 100, y: 50 },
    [TOP]: { x: 50, y: 0 },
    [LEFT]: { x: 0, y: 50 },
};

const EDGE_ORDER = [BOTTOM, RIGHT, TOP, LEFT];

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

// Return the list of edge pairs that the contour passes through in a tile.
// Each pair is [edgeA, edgeB] with edge values among BOTTOM/RIGHT/TOP/LEFT.
function contourSegments(caseIndex, centerAbove) {
    const mask = CROSSED_EDGES[caseIndex];
    if (mask === 0) return [];
    if (mask !== 15) {
        const first = mask & -mask;
        return [[first, mask ^ first]];
    }
    // All four edges crossed: the center value decides the pairing.
    //   pairing A: TOP-LEFT and BOTTOM-RIGHT
    //   pairing B: LEFT-BOTTOM and TOP-RIGHT
    const useA = (caseIndex === 5) === !!centerAbove;
    return useA
        ? [[TOP, LEFT], [BOTTOM, RIGHT]]
        : [[LEFT, BOTTOM], [TOP, RIGHT]];
}

// ---------------------------------------------------------------------------
// SVG helpers
// ---------------------------------------------------------------------------

const fmt = (v) => Number(v.toFixed(2));

// Elements of one tile, using absolute coordinates.
function _tileElements(entry, ox, oy, scale, options) {
    const X = (x) => fmt(ox + x * scale);
    const Y = (y) => fmt(oy + y * scale);
    const S = (v) => fmt(v * scale);

    const { caseIndex, centerAbove } = entry;
    const mask = CROSSED_EDGES[caseIndex];
    const parts = [];

    // Tile body.
    parts.push(`<rect x="${X(0)}" y="${Y(0)}" width="${S(100)}" height="${S(100)}" fill="#ffc000" stroke="#000" stroke-width="${S(1.5)}"/>`);

    // Contour lines.
    for (const [edge1, edge2] of contourSegments(caseIndex, centerAbove)) {
        const a = EDGE_MIDPOINT[edge1];
        const b = EDGE_MIDPOINT[edge2];
        parts.push(`<line x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" stroke="#f06020" stroke-width="${S(4.5)}" stroke-linecap="round"/>`);
    }

    // Edge crossings at the midpoint of each crossed edge.
    for (const edge of EDGE_ORDER) {
        if (!(mask & edge)) continue;
        const p = EDGE_MIDPOINT[edge];
        const cx = X(p.x), cy = Y(p.y), r = 6 * scale;
        parts.push(`<polygon points="${fmt(cx - r)},${cy} ${cx},${fmt(cy - r)} ${fmt(cx + r)},${cy} ${cx},${fmt(cy + r)}" fill="#fff" stroke="#000" stroke-width="${S(1.5)}"/>`);
    }

    // Center dot, only shown for the ambiguous cases (mask 15).
    if (mask === 15) {
        parts.push(`<circle cx="${X(50)}" cy="${Y(50)}" r="${S(4.5)}" fill="${centerAbove ? '#00c000' : '#fff'}" stroke="#000" stroke-width="${S(1.5)}"/>`);
    }

    // Corner circles: green when the corner is above T, white when below.
    for (const corner of CORNERS) {
        const above = (caseIndex >> corner.bit) & 1;
        parts.push(`<circle cx="${X(corner.x)}" cy="${Y(corner.y)}" r="${S(5)}" fill="${above ? '#00c000' : '#fff'}" stroke="#000" stroke-width="${S(1.5)}"/>`);
    }

    // Case number on top, with a halo so it stays readable over lines.
    if (options.showLabels) {
        parts.push(`<text x="${X(50)}" y="${Y(61)}" font-size="${S(30)}" text-anchor="middle" fill="#000" stroke="#ffc000" stroke-width="${S(6)}" paint-order="stroke">${caseIndex}</text>`);
    }

    return parts;
}

// Elements of one tile in the tile's local frame (0..100), no scaling.
function __tileElements(entry, options) {
    const { caseIndex, centerAbove } = entry;
    const mask = CROSSED_EDGES[caseIndex];
    const parts = [];

    // Tile body.
    parts.push(`<rect width="100" height="100" fill="#ffc000" stroke="#000" stroke-width="1.5"/>`);

    // Contour lines through edge midpoints.
    for (const [edge1, edge2] of contourSegments(caseIndex, centerAbove)) {
        const a = EDGE_MIDPOINT[edge1];
        const b = EDGE_MIDPOINT[edge2];
        parts.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#f06020" stroke-width="4.5" stroke-linecap="round"/>`);
    }

    // Edge crossings at the midpoints of crossed edges.
    for (const edge of EDGE_ORDER) {
        if (!(mask & edge)) continue;
        const p = EDGE_MIDPOINT[edge];
        parts.push(`<polygon points="${p.x - 6},${p.y} ${p.x},${p.y - 6} ${p.x + 6},${p.y} ${p.x},${p.y + 6}" fill="#fff" stroke="#000" stroke-width="1.5"/>`);
    }

    // Center dot for the ambiguous cases.
    if (mask === 15) {
        parts.push(`<circle cx="50" cy="50" r="4.5" fill="${centerAbove ? '#00c000' : '#fff'}" stroke="#000" stroke-width="1.5"/>`);
    }

    // Corners.
    for (const corner of CORNERS) {
        const above = (caseIndex >> corner.bit) & 1;
        parts.push(`<circle cx="${corner.x}" cy="${corner.y}" r="5" fill="${above ? '#00c000' : '#fff'}" stroke="#000" stroke-width="1.5"/>`);
    }

    // Case number.
    if (options.showLabels) {
        parts.push(`<text x="50" y="61" font-size="30" text-anchor="middle" fill="#000" stroke="#ffc000" stroke-width="6" paint-order="stroke">${caseIndex}</text>`);
    }

    return parts;
}

// Connections around the ring of edge midpoints: all four possible
// contour segments through the tile.
const RING = [[TOP, LEFT], [LEFT, BOTTOM], [BOTTOM, RIGHT], [RIGHT, TOP]];

function tileElements(entry, options) {
    const { caseIndex, centerAbove } = entry;
    const mask = CROSSED_EDGES[caseIndex];
    const parts = [];

    parts.push(`<rect width="100" height="100" fill="#ffc000" stroke="#000" stroke-width="1.5"/>`);

    if (mask === 15 && centerAbove === undefined) {
        // Ambiguous case, center side not given: draw all four possible
        // connections dashed. Either pairing is one of the two opposite pairs.
        for (const [edge1, edge2] of RING) {
            const a = EDGE_MIDPOINT[edge1];
            const b = EDGE_MIDPOINT[edge2];
            parts.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#f06020" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/>`);
        }
    } else {
        // Decided pairing (or unambiguous case): solid lines.
        for (const [edge1, edge2] of contourSegments(caseIndex, centerAbove)) {
            const a = EDGE_MIDPOINT[edge1];
            const b = EDGE_MIDPOINT[edge2];
            parts.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#f06020" stroke-width="4.5" stroke-linecap="round"/>`);
        }
    }

    for (const edge of EDGE_ORDER) {
        if (!(mask & edge)) continue;
        const p = EDGE_MIDPOINT[edge];
        parts.push(`<polygon points="${p.x - 6},${p.y} ${p.x},${p.y - 6} ${p.x + 6},${p.y} ${p.x},${p.y + 6}" fill="#fff" stroke="#000" stroke-width="1.5"/>`);
    }

    // Center dot only when the center side is given.
    if (mask === 15 && centerAbove !== undefined) {
        parts.push(`<circle cx="50" cy="50" r="4.5" fill="${centerAbove ? '#00c000' : '#fff'}" stroke="#000" stroke-width="1.5"/>`);
    }

    for (const corner of CORNERS) {
        const above = (caseIndex >> corner.bit) & 1;
        parts.push(`<circle cx="${corner.x}" cy="${corner.y}" r="5" fill="${above ? '#00c000' : '#fff'}" stroke="#000" stroke-width="1.5"/>`);
    }

    if (options.showLabels) {
        parts.push(`<text x="50" y="61" font-size="30" text-anchor="middle" fill="#000" stroke="#ffc000" stroke-width="6" paint-order="stroke">${caseIndex}</text>`);
    }

    return parts;
}

// Legend line items, drawn at the given top-left position.
function _legendItems(ox, oy) {
    return [
        `<circle cx="${ox + 8}" cy="${oy}" r="5" fill="#00c000" stroke="#000" stroke-width="1.5"/>`,
        `<text x="${ox + 20}" y="${oy + 5}" font-size="13" fill="#000">corner \u2265 T</text>`,
        `<circle cx="${ox + 118}" cy="${oy}" r="5" fill="#fff" stroke="#000" stroke-width="1.5"/>`,
        `<text x="${ox + 130}" y="${oy + 5}" font-size="13" fill="#000">corner &lt; T</text>`,
        `<polygon points="${ox + 229},${oy} ${ox + 235},${oy - 6} ${ox + 241},${oy} ${ox + 235},${oy + 6}" fill="#fff" stroke="#000" stroke-width="1.5"/>`,
        `<text x="${ox + 249}" y="${oy + 5}" font-size="13" fill="#000">edge crossing</text>`,
        `<line x1="${ox + 345}" y1="${oy}" x2="${ox + 371}" y2="${oy}" stroke="#f06020" stroke-width="4.5" stroke-linecap="round"/>`,
        `<text x="${ox + 379}" y="${oy + 5}" font-size="13" fill="#000">tile contour</text>`,
    ];
}

function legendItems(ox, oy, hasAmbiguous) {
    const items = [
        `<circle cx="${ox + 8}" cy="${oy}" r="5" fill="#00c000" stroke="#000" stroke-width="1.5"/>`,
        `<text x="${ox + 20}" y="${oy + 5}" font-size="13" fill="#888">corner \u2265 T</text>`,
        `<circle cx="${ox + 118}" cy="${oy}" r="5" fill="#fff" stroke="#000" stroke-width="1.5"/>`,
        `<text x="${ox + 130}" y="${oy + 5}" font-size="13" fill="#888">corner &lt; T</text>`,
        `<polygon points="${ox + 229},${oy} ${ox + 235},${oy - 6} ${ox + 241},${oy} ${ox + 235},${oy + 6}" fill="#fff" stroke="#000" stroke-width="1.5"/>`,
        `<text x="${ox + 249}" y="${oy + 5}" font-size="13" fill="#888">edge crossing</text>`,
        `<line x1="${ox + 345}" y1="${oy}" x2="${ox + 371}" y2="${oy}" stroke="#f06020" stroke-width="4.5" stroke-linecap="round"/>`,
        `<text x="${ox + 379}" y="${oy + 5}" font-size="13" fill="#888">tile contour</text>`,
    ];
    if (hasAmbiguous) {
        const y2 = oy + 24;
        items.push(`<line x1="${ox + 8}" y1="${y2}" x2="${ox + 34}" y2="${y2}" stroke="#f06020" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/>`);
        items.push(`<text x="${ox + 42}" y="${y2 + 5}" font-size="13" fill="#000">ambiguous: center side not specified</text>`);
    }
    return items;
}

// ---------------------------------------------------------------------------
// Case map rendering
// ---------------------------------------------------------------------------

function _normalizeEntry(entry) {
    if (typeof entry === 'number') {
        if (!Number.isInteger(entry) || entry < 0 || entry > 15) {
            throw new Error(`Case number out of range: ${entry}`);
        }
        return { caseIndex: entry, centerAbove: false };
    }
    if (entry && typeof entry === 'object') {
        const caseIndex = entry.case !== undefined ? entry.case : entry.caseIndex;
        if (!Number.isInteger(caseIndex) || caseIndex < 0 || caseIndex > 15) {
            throw new Error(`Invalid case entry: ${JSON.stringify(entry)}`);
        }
        return { caseIndex, centerAbove: !!entry.centerAbove };
    }
    throw new Error(`Invalid case entry: ${JSON.stringify(entry)}`);
}

function normalizeEntry(entry) {
    if (typeof entry === 'number') {
        if (!Number.isInteger(entry) || entry < 0 || entry > 15) {
            throw new Error(`Case number out of range: ${entry}`);
        }
        return { caseIndex: entry, centerAbove: undefined };
    }
    if (entry && typeof entry === 'object') {
        const caseIndex = entry.case !== undefined ? entry.case : entry.caseIndex;
        if (!Number.isInteger(caseIndex) || caseIndex < 0 || caseIndex > 15) {
            throw new Error(`Invalid case entry: ${JSON.stringify(entry)}`);
        }
        return {
            caseIndex,
            centerAbove: entry.centerAbove === undefined ? undefined : !!entry.centerAbove,
        };
    }
    throw new Error(`Invalid case entry: ${JSON.stringify(entry)}`);
}

function _renderCaseMap(map, options = {}) {
    const opts = {
        tileSize: 100,
        gap: 24,
        margin: 20,
        showLabels: true,
        legend: true,
        ...options,
    };

    const rows = map.length;
    const cols = rows ? Math.max(...map.map((row) => row.length)) : 0;
    const scale = opts.tileSize / 100;
    const legendHeight = opts.legend ? 34 : 0;

    const width = opts.margin * 2 + cols * opts.tileSize + Math.max(0, cols - 1) * opts.gap;
    const height = opts.margin * 2 + legendHeight + rows * opts.tileSize + Math.max(0, rows - 1) * opts.gap;

    const lines = [];
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif">`);

    if (opts.legend) {
        lines.push('  <g>');
        for (const item of legendItems(opts.margin, opts.margin + 12)) lines.push('    ' + item);
        lines.push('  </g>');
    }

    // for (let r = 0; r < rows; r++) {
    //     for (let c = 0; c < map[r].length; c++) {
    //         const entry = normalizeEntry(map[r][c]);
    //         const ox = opts.margin + c * (opts.tileSize + opts.gap);
    //         const oy = opts.margin + legendHeight + r * (opts.tileSize + opts.gap);

    //         lines.push(`  <!-- case ${entry.caseIndex} -->`);
    //         lines.push('  <g>');
    //         for (const item of tileElements(entry, ox, oy, scale, opts)) lines.push('    ' + item);
    //         lines.push('  </g>');
    //     }
    // }

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < map[r].length; c++) {
            const entry = normalizeEntry(map[r][c]);
            const ox = opts.margin + c * (opts.tileSize + opts.gap);
            const oy = opts.margin + legendHeight + r * (opts.tileSize + opts.gap);

            lines.push(`  <!-- case ${entry.caseIndex} -->`);
            lines.push(`  <g transform="translate(${ox} ${oy}) scale(${scale})">`);
            for (const item of tileElements(entry, opts)) lines.push('    ' + item);
            lines.push('  </g>');
        }
    }

    lines.push('</svg>');
    return lines.join('\n') + '\n';
}

function renderCaseMap(map, options = {}) {
    const opts = { tileSize: 100, gap: 24, margin: 20, showLabels: true, legend: true, ...options };

    // Normalize all entries once.
    const grid = map.map((row) => row.map(normalizeEntry));
    const rows = grid.length;
    const cols = rows ? Math.max(...grid.map((row) => row.length)) : 0;

    const hasAmbiguous = grid.some((row) => row.some(
        (e) => CROSSED_EDGES[e.caseIndex] === 15 && e.centerAbove === undefined));

    const scale = opts.tileSize / 100;
    const legendHeight = opts.legend ? (hasAmbiguous ? 60 : 34) : 0;

    const width = opts.margin * 2 + cols * opts.tileSize + Math.max(0, cols - 1) * opts.gap;
    const height = opts.margin * 2 + legendHeight + rows * opts.tileSize + Math.max(0, rows - 1) * opts.gap;

    const lines = [];
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif">`);

    if (opts.legend) {
        lines.push('  <g>');
        for (const item of legendItems(opts.margin, opts.margin + 12, hasAmbiguous)) lines.push('    ' + item);
        lines.push('  </g>');
    }

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < grid[r].length; c++) {
            const entry = grid[r][c];
            const ox = opts.margin + c * (opts.tileSize + opts.gap);
            const oy = opts.margin + legendHeight + r * (opts.tileSize + opts.gap);

            lines.push(`  <!-- case ${entry.caseIndex}${entry.centerAbove === undefined ? '' : `, center ${entry.centerAbove ? '≥' : '<'} T`} -->`);
            lines.push(`  <g transform="translate(${ox} ${oy}) scale(${scale})">`);
            for (const item of tileElements(entry, opts)) lines.push('    ' + item);
            lines.push('  </g>');
        }
    }

    lines.push('</svg>');
    return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------

const DEMO_MAP = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [8, 9, 10, 11],
    [12, 13, 14, 15],
];

function main() {
    const [inputPath, outputPath = 'cases.svg'] = process.argv.slice(2);

    let map = DEMO_MAP;
    let options = {};

    if (inputPath) {
        const data = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
        if (Array.isArray(data)) {
            map = data;
        } else {
            map = data.map;
            options = data.options || {};
        }
    }

    const svg = renderCaseMap(map, options);
    fs.writeFileSync(outputPath, svg, 'utf8');
    console.log(`Wrote ${outputPath} (${map.length} rows)`);
}

if (require.main === module) main();

module.exports = { renderCaseMap, contourSegments, normalizeEntry, CROSSED_EDGES };