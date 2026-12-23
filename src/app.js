import SVG from "./svg.js"
import {scanline} from "./scanline.js"

(async function () {
    'use strict';

    // const IMG_SRC = 'assets/desert.jpg';
    const IMG_SRC = 'assets/taxi.jpg';
    // const IMG_SRC = 'assets/park.jpg';
    // const IMG_SRC = 'assets/granada-half.png';

    // ---- helpers ----------------------------------------------------------

    function loadImage(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Failed to load ' + src));
            img.src = src;
        });
    }

    // RGB 8-bit -> 8-bit luminance (Rec. 601)
    function rgbToGreyscale(imageData) {
        const { width, height, data } = imageData;
        const grey = new Uint8Array(width * height);
        for (let i = 0, n = width * height; i < n; i++) {
            const r = data[i * 4];
            const g = data[i * 4 + 1];
            const b = data[i * 4 + 2];
            grey[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        }
        return grey;
    }

    function renderCanvas(canvas, grey, W, H) {
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        const id = ctx.createImageData(W, H);
        const out = id.data;
        for (let i = 0, n = W * H; i < n; i++) {
            const v = grey[i];
            out[i * 4] = v;
            out[i * 4 + 1] = v;
            out[i * 4 + 2] = v;
            out[i * 4 + 3] = 255;
        }
        ctx.putImageData(id, 0, 0);
    }

    // ---- main -------------------------------------------------------------

    async function main() {
        const canvas = document.getElementById('image-canvas');
        const svgPanel = document.getElementById('svg-panel');
        const status = document.getElementById('status');
        const thresholdInput = document.getElementById('threshold');
        const thresholdValue = document.getElementById('threshold-value');

        let img;
        try {
            img = await loadImage(IMG_SRC);
        } catch (err) {
            status.textContent = `Could not load ${IMG_SRC} — put an image file next to index.html.`;
            console.error(err);
            return;
        }

        const W = img.width;
        const H = img.height;

        // Draw the image to an offscreen canvas to read its pixels.
        const tmp = document.createElement('canvas');
        tmp.width = W;
        tmp.height = H;
        const tctx = tmp.getContext('2d');
        tctx.drawImage(img, 0, 0);
        const imageData = tctx.getImageData(0, 0, W, H);

        // 1) Convert RGB → 8-bit luminance greyscale.
        const grey = rgbToGreyscale(imageData);

        // 2) Show the greyscale image on the left canvas.
        renderCanvas(canvas, grey, W, H);

        // 3) Run the contour scan and render polylines into the SVG.
        const svg = new SVG({ id: "svg-canvas", width: W, height: H });
        svgPanel.appendChild(svg.doc);

        const stats = [];
        function runScan(T) {
            const t0 = performance.now();
            const contours = scanline(grey, W, H, T);
            const dt = performance.now() - t0;

            svg.clear();

            for (const poly of contours) {
                if (poly.length < 4) continue;
                let pts = '';
                for (let i = 0; i < poly.length; i += 2) {
                    pts += (i ? ' ' : '') + poly[i].toFixed(2) + ',' + poly[i + 1].toFixed(2);
                }
                svg.createPolyLine({points: pts});
            }

            status.textContent =
            `Image ${W}×${H} · T=${T} · polylines=${contours.length} · scan=${dt.toFixed(1)} ms`;
        }

        function runScanStats() {
            for (let i =  0; i < 256; i++) {
                const t0 = performance.now();
                const contours = scanline(grey, W, H, i);
                const dt = performance.now() - t0;
                stats[i] = {
                    numContours: contours.length,
                    dt: dt.toFixed(2),
                    ratio: (contours.length/dt).toFixed(2)
                };
            }

            const points = stats.map((v, i) => `${i * 4},${v.ratio}`).join(' ');
            svg.createPolyLine({points});

            console.log(stats);
        }

        thresholdInput.addEventListener('input', () => {
            const T = parseInt(thresholdInput.value, 10);
            thresholdValue.textContent = T;
            runScan(T);
        });

        runScan(parseInt(thresholdInput.value, 10));
    }

    main();
})();