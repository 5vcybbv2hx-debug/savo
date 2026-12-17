/**
 * Beleg-Scan — läuft komplett im Browser, kein externer Dienst.
 *
 *  detectCorners(img)  → automatischer Zuschnitt-Vorschlag über Kantenerkennung
 *  warpReceipt(img, c) → Perspektivkorrektur auf ein Rechteck, Graustufen, JPEG ≤ 2000 px
 */

export const MAX_EDGE = 2000;
const DETECT_WIDTH = 420;
const SAMPLE_SIDE = 2400;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const median = values => {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/* ── Graustufen-Hilfen ───────────────────────────────────────────────────── */

function grayFromImageData(data) {
    const gray = new Float32Array(data.length / 4);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        gray[i] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
    }
    return gray;
}

function otsu(gray) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i] | 0]++;
    const total = gray.length;
    let sum = 0;
    for (let v = 0; v < 256; v++) sum += v * hist[v];
    let sumB = 0, wB = 0, best = 0, threshold = 128;
    for (let v = 0; v < 256; v++) {
        wB += hist[v];
        if (wB === 0) continue;
        const wF = total - wB;
        if (wF === 0) break;
        sumB += v * hist[v];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > best) { best = between; threshold = v; }
    }
    return threshold;
}

/* ── Linien-Fit (robust, mit Ausreißer-Trimmung) ─────────────────────────── */

function leastSquares(points, vertical) {
    const n = points.length;
    if (n < 6) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of points) {
        const a = vertical ? p.y : p.x;
        const b = vertical ? p.x : p.y;
        sx += a; sy += b; sxx += a * a; sxy += a * b;
    }
    const den = n * sxx - sx * sx;
    if (Math.abs(den) < 1e-6) return null;
    const slope = (n * sxy - sx * sy) / den;
    const intercept = (sy - slope * sx) / n;
    return { slope, intercept };
}

function fitLine(rawPoints, vertical) {
    let points = rawPoints;
    if (points.length < 6) return null;
    let fit = leastSquares(points, vertical);
    if (!fit) return null;

    for (let round = 0; round < 2; round++) {
        const residuals = points.map(p => {
            const a = vertical ? p.y : p.x;
            const b = vertical ? p.x : p.y;
            return Math.abs(b - (fit.slope * a + fit.intercept));
        });
        const limit = median(residuals) * 2.5 + 0.75;
        const kept = points.filter((_, i) => residuals[i] <= limit);
        if (kept.length < 6 || kept.length === points.length) break;
        points = kept;
        fit = leastSquares(points, vertical) || fit;
    }
    return fit;
}

/** Schnittpunkt x = av·y + bv  mit  y = ah·x + bh */
function intersect(verticalFit, horizontalFit) {
    const den = 1 - verticalFit.slope * horizontalFit.slope;
    if (Math.abs(den) < 1e-6) return null;
    const x = (verticalFit.slope * horizontalFit.intercept + verticalFit.intercept) / den;
    const y = horizontalFit.slope * x + horizontalFit.intercept;
    return { x, y };
}

const fullFrame = () => ([
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
]);

const insetFrame = () => ([
    { x: 0.02, y: 0.02 }, { x: 0.98, y: 0.02 }, { x: 0.98, y: 0.98 }, { x: 0.02, y: 0.98 },
]);

function quadArea(points) {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) / 2;
}

/**
 * Automatischer Zuschnitt-Vorschlag.
 * Sucht die hellste zusammenhängende Fläche (Beleg) und legt die vier
 * Randlinien über Kontrastkanten; Rückgabe in normalisierten Koordinaten.
 */
export function detectCorners(img) {
    try {
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) return insetFrame();

        const sw = Math.min(DETECT_WIDTH, natW);
        const sh = Math.max(1, Math.round(sw * natH / natW));
        const canvas = document.createElement('canvas');
        canvas.width = sw; canvas.height = sh;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, sw, sh);
        const { data } = ctx.getImageData(0, 0, sw, sh);
        const gray = grayFromImageData(data);

        const threshold = otsu(gray);
        const bright = new Uint8Array(sw * sh);
        let brightCount = 0;
        for (let i = 0; i < gray.length; i++) {
            if (gray[i] > threshold) { bright[i] = 1; brightCount++; }
        }
        const brightShare = brightCount / bright.length;
        // Kein klarer Beleg im Bild (alles hell oder alles dunkel) → Rechteck-Vorschlag
        if (brightShare < 0.08 || brightShare > 0.97) return insetFrame();

        const minRun = Math.max(3, Math.round(sw * 0.012));
        const hasRun = (start, step) => {
            for (let k = 0; k < minRun; k++) {
                const idx = start + step * k;
                if (idx < 0 || idx >= bright.length || !bright[idx]) return false;
            }
            return true;
        };

        const leftPoints = [], rightPoints = [], topPoints = [], bottomPoints = [];

        const rowFrom = Math.round(sh * 0.06);
        const rowTo = Math.round(sh * 0.94);
        for (let y = rowFrom; y < rowTo; y++) {
            const row = y * sw;
            for (let x = 0; x <= sw - minRun; x++) {
                if (hasRun(row + x, 1)) { leftPoints.push({ x, y }); break; }
            }
            for (let x = sw - 1; x >= minRun - 1; x--) {
                if (hasRun(row + x, -1)) { rightPoints.push({ x, y }); break; }
            }
        }

        const colFrom = Math.round(sw * 0.06);
        const colTo = Math.round(sw * 0.94);
        for (let x = colFrom; x < colTo; x++) {
            for (let y = 0; y <= sh - minRun; y++) {
                if (hasRun(y * sw + x, sw)) { topPoints.push({ x, y }); break; }
            }
            for (let y = sh - 1; y >= minRun - 1; y--) {
                if (hasRun(y * sw + x, -sw)) { bottomPoints.push({ x, y }); break; }
            }
        }

        const left = fitLine(leftPoints, true);
        const right = fitLine(rightPoints, true);
        const top = fitLine(topPoints, false);
        const bottom = fitLine(bottomPoints, false);
        if (!left || !right || !top || !bottom) return insetFrame();

        const corners = [
            intersect(left, top),
            intersect(right, top),
            intersect(right, bottom),
            intersect(left, bottom),
        ];
        if (corners.some(c => !c)) return insetFrame();

        const normalized = corners.map(c => ({ x: c.x / sw, y: c.y / sh }));
        const inside = normalized.every(c =>
            c.x > -0.03 && c.x < 1.03 && c.y > -0.03 && c.y < 1.03
        );
        if (!inside) return insetFrame();
        // Plausibel? Beleg muss mindestens 12 % des Bildes füllen.
        if (quadArea(normalized) < 0.12) return insetFrame();

        return normalized.map(c => ({ x: clamp(c.x, 0, 1), y: clamp(c.y, 0, 1) }));
    } catch {
        return insetFrame();
    }
}

/* ── Perspektivkorrektur ─────────────────────────────────────────────────── */

function solveLinear(A, b) {
    const n = b.length;
    for (let i = 0; i < n; i++) {
        let pivot = i;
        for (let r = i + 1; r < n; r++) {
            if (Math.abs(A[r][i]) > Math.abs(A[pivot][i])) pivot = r;
        }
        if (Math.abs(A[pivot][i]) < 1e-12) return null;
        if (pivot !== i) {
            [A[i], A[pivot]] = [A[pivot], A[i]];
            [b[i], b[pivot]] = [b[pivot], b[i]];
        }
        for (let r = i + 1; r < n; r++) {
            const factor = A[r][i] / A[i][i];
            if (!factor) continue;
            for (let c = i; c < n; c++) A[r][c] -= factor * A[i][c];
            b[r] -= factor * b[i];
        }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        let sum = b[i];
        for (let c = i + 1; c < n; c++) sum -= A[i][c] * x[c];
        x[i] = sum / A[i][i];
    }
    return x;
}

/** Homographie Ziel-Rechteck → Quell-Viereck */
function homography(rect, quad) {
    const A = [], b = [];
    rect.forEach((p, i) => {
        const q = quad[i];
        A.push([p.x, p.y, 1, 0, 0, 0, -p.x * q.x, -p.y * q.x]); b.push(q.x);
        A.push([0, 0, 0, p.x, p.y, 1, -p.x * q.y, -p.y * q.y]); b.push(q.y);
    });
    return solveLinear(A, b);
}

function autoLevels(gray) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i] | 0]++;
    const total = gray.length;
    let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.02) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * 0.02) { hi = v; break; } }
    if (hi - lo < 24) return;
    const k = 255 / (hi - lo);
    for (let i = 0; i < gray.length; i++) gray[i] = clamp((gray[i] - lo) * k, 0, 255);
}

function sampleGray(img) {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, SAMPLE_SIDE / Math.max(natW, natH));
    const sw = Math.max(1, Math.round(natW * scale));
    const sh = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = sw; canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, sw, sh);
    const { data } = ctx.getImageData(0, 0, sw, sh);
    return { gray: grayFromImageData(data), sw, sh };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Begradigt den Beleg auf ein Rechteck in Graustufen.
 * corners: normalisiert [{x,y} × 4] in Reihenfolge oben-links, oben-rechts,
 * unten-rechts, unten-links.
 */
export async function warpReceipt(img, corners, maxEdge = MAX_EDGE) {
    const { gray, sw, sh } = sampleGray(img);
    const pts = (corners?.length === 4 ? corners : fullFrame()).map(c => ({
        x: clamp(c.x, 0, 1) * sw,
        y: clamp(c.y, 0, 1) * sh,
    }));

    let outW = Math.max(distance(pts[0], pts[1]), distance(pts[3], pts[2]));
    let outH = Math.max(distance(pts[0], pts[3]), distance(pts[1], pts[2]));
    const scale = Math.min(1, maxEdge / Math.max(outW, outH, 1));
    outW = Math.max(160, Math.round(outW * scale));
    outH = Math.max(160, Math.round(outH * scale));

    const rect = [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }];
    const h = homography(rect, pts);
    if (!h) return null;

    const out = new Uint8ClampedArray(outW * outH);
    for (let y = 0; y < outH; y++) {
        for (let x = 0; x < outW; x++) {
            const den = h[6] * x + h[7] * y + 1;
            const sx = (h[0] * x + h[1] * y + h[2]) / den;
            const sy = (h[3] * x + h[4] * y + h[5]) / den;
            const index = y * outW + x;
            if (!(sx >= 0 && sy >= 0 && sx <= sw - 1 && sy <= sh - 1)) {
                out[index] = 255;
                continue;
            }
            const x0 = sx | 0;
            const y0 = sy | 0;
            const x1 = Math.min(sw - 1, x0 + 1);
            const y1 = Math.min(sh - 1, y0 + 1);
            const fx = sx - x0;
            const fy = sy - y0;
            out[index] =
                gray[y0 * sw + x0] * (1 - fx) * (1 - fy) +
                gray[y0 * sw + x1] * fx * (1 - fy) +
                gray[y1 * sw + x0] * (1 - fx) * fy +
                gray[y1 * sw + x1] * fx * fy;
        }
    }
    autoLevels(out);

    const canvas = document.createElement('canvas');
    canvas.width = outW; canvas.height = outH;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(outW, outH);
    for (let i = 0, p = 0; i < out.length; i++, p += 4) {
        const v = out[i];
        image.data[p] = v;
        image.data[p + 1] = v;
        image.data[p + 2] = v;
        image.data[p + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) return null;
    return { blob, width: outW, height: outH };
}

/** Bild aus Datei laden (mit Object-URL, die wieder freigegeben wird). */
export function loadImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht geladen werden')); };
        img.src = url;
    });
}

export const scanFileName = () => `beleg-${Date.now()}.jpg`;