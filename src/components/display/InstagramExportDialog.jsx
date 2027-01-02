/**
 * InstagramExportDialog — Rendert eine Display-Slide im Instagram-Format
 * (Reel 9:16, Post 1:1 oder 4:5) und erlaubt Teilen/Speichern als PNG bzw. Video
 * (Web Share API → „In Fotos sichern“, Fallback: Download).
 *
 * Video-Modus: Nimmt die animierte TV-Slide (aus Display.jsx) als Video auf.
 * Die Slide wird in einem 9:16-iframe gerendert (damit vw korrekt ist) und
 * frameweise per html2canvas auf einen Canvas gezeichnet, dessen Stream
 * via MediaRecorder aufgezeichnet wird.
 *
 * KI-Video (Core.GenerateVideo) als experimentelle Zweitoption.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, Loader2, Share2, Video, Image as ImageIcon, Info, ChevronDown, Film, X } from 'lucide-react';
import { toast } from 'sonner';
import html2canvas from 'html2canvas';
import { base44 } from '@/api/base44Client';
import { Switch } from '@/components/ui/switch';
import { drawSavoWordmark, ensureSavoLogoFont } from '@/lib/savoWordmark';
import SavoLogoOverlay, { SavoWordmarkIcon } from '@/components/display/SavoLogoOverlay';
import { canShareFiles, isTouchDevice, canvasToBlob, buildExportFilename, shareOrDownloadFile } from '@/lib/shareExport';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import {
  KEYFRAMES, injectKeyframes, detectTheme,
  SlideAnnouncement, SlideEvent, SlideDrinkSpecial, SlideCountdown, SlideQRCode, SlideTonight,
} from '@/pages/Display';
import { useSlideRecorder } from '@/components/display/useSlideRecorder';
import { WallAssetContext, loadBrandWallDataUrl, waitForImages, EXPORT_FREEZE_CSS } from '@/lib/exportAssets';
import { resolveAccent } from '@/lib/accentColors';
// Schriften aus dem Bundle — der Export-iframe lädt keine externen Fonts.
import bebasLatin400 from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import bebasLatinExt400 from '@fontsource/bebas-neue/files/bebas-neue-latin-ext-400-normal.woff2?url';
import jostLatin300 from '@fontsource/jost/files/jost-latin-300-normal.woff2?url';
import jostLatinExt300 from '@fontsource/jost/files/jost-latin-ext-300-normal.woff2?url';
import jostLatin400 from '@fontsource/jost/files/jost-latin-400-normal.woff2?url';
import jostLatinExt400 from '@fontsource/jost/files/jost-latin-ext-400-normal.woff2?url';
import jostLatin500 from '@fontsource/jost/files/jost-latin-500-normal.woff2?url';
import jostLatinExt500 from '@fontsource/jost/files/jost-latin-ext-500-normal.woff2?url';
import jostLatin600 from '@fontsource/jost/files/jost-latin-600-normal.woff2?url';
import jostLatinExt600 from '@fontsource/jost/files/jost-latin-ext-600-normal.woff2?url';
import jostLatin700 from '@fontsource/jost/files/jost-latin-700-normal.woff2?url';
import jostLatinExt700 from '@fontsource/jost/files/jost-latin-ext-700-normal.woff2?url';

const LATIN_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT_RANGE = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

const FONT_FACE_CSS = [
  ['Bebas Neue', 400, bebasLatin400, LATIN_RANGE],
  ['Bebas Neue', 400, bebasLatinExt400, LATIN_EXT_RANGE],
  ['Jost', 300, jostLatin300, LATIN_RANGE],
  ['Jost', 300, jostLatinExt300, LATIN_EXT_RANGE],
  ['Jost', 400, jostLatin400, LATIN_RANGE],
  ['Jost', 400, jostLatinExt400, LATIN_EXT_RANGE],
  ['Jost', 500, jostLatin500, LATIN_RANGE],
  ['Jost', 500, jostLatinExt500, LATIN_EXT_RANGE],
  ['Jost', 600, jostLatin600, LATIN_RANGE],
  ['Jost', 600, jostLatinExt600, LATIN_EXT_RANGE],
  ['Jost', 700, jostLatin700, LATIN_RANGE],
  ['Jost', 700, jostLatinExt700, LATIN_EXT_RANGE],
].map(([family, weight, url, range]) =>
  `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url(${url}) format("woff2");unicode-range:${range};}`
).join('\n');

const FORMATS = [
  { value: 'reel',  label: 'Reel / Story', ratio: '9/16',  w: 1080, h: 1920, desc: '9:16 — Hochformat' },
  { value: 'post',  label: 'Post (quadrat)', ratio: '1/1',  w: 1080, h: 1080, desc: '1:1 — Klassischer Post' },
  { value: 'post45', label: 'Post (hoch)',  ratio: '4/5',  w: 1080, h: 1350, desc: '4:5 — Portrait-Post' },
];

const THEME_PROMPTS = {
  auto: 'cinematic bar atmosphere', germany: 'German flag colors waving',
  american_football: 'American football stadium energy', soccer: 'soccer stadium crowd',
  disco: 'disco ball spinning, colorful lights', music: 'live music stage, equalizer bars',
  party: 'confetti raining down, party celebration', cocktail: 'colorful cocktail bubbles',
  beer: 'beer bubbles rising in golden glasses', fireworks: 'fireworks exploding in night sky',
  summer: 'sunny beach vibes, warm golden light', christmas: 'snowflakes falling, cozy winter',
  halloween: 'spooky halloween atmosphere, pumpkins glowing', love: 'floating hearts, romantic lighting',
  food: 'delicious food close-ups, steam rising', default: 'elegant bar atmosphere with soft bokeh',
};

// ── Datum/Uhrzeit deutsch ──────────────────────────────────────────────────
function formatEventDate(slide) {
  if (!slide.event_date) return '';
  try {
    if (slide.event_end_date && slide.event_end_date !== slide.event_date) {
      return `${format(parseISO(slide.event_date), 'EE d. MMM', { locale: de })} – ${format(parseISO(slide.event_end_date), 'EE d. MMM', { locale: de })}`;
    }
    return format(parseISO(slide.event_date), 'EEEE, d. MMMM', { locale: de });
  } catch { return slide.event_date; }
}
function formatEventTime(slide) {
  const parts = [slide.event_time, slide.event_end_time].filter(Boolean);
  return parts.length ? parts.join(' – ') + ' Uhr' : '';
}
function getTitleFont(title) {
  const len = (title || '').length;
  if (len > 18) return '4rem'; if (len > 12) return '5rem'; if (len > 8) return '6.5rem'; return '8rem';
}
function buildMotionPrompt(slide) {
  const parts = ['Subtle cinematic motion, slow camera push-in, soft light flicker, floating particles'];
  const theme = THEME_PROMPTS[slide.background_theme] || THEME_PROMPTS.default;
  parts.push(theme);
  const d = formatEventDate(slide); if (d) parts.push(`Date: ${d}`);
  const t = formatEventTime(slide); if (t) parts.push(`Time: ${t}`);
  if (slide.location) parts.push(`Location: ${slide.location}`);
  return parts.join('. ');
}

// ════════════════════════════════════════════════════════════════════════════
// SLIDE-RENDERER (nutzt Display.jsx Komponenten — TV + Instagram)
// ════════════════════════════════════════════════════════════════════════════
// showQr: QR-Codes gehören ausschließlich in die TV-Ansicht. Im Bild-Export
// (Story/Post/4:5) bleibt der QR-Code deshalb standardmäßig ausgeblendet.
function SlideRenderer({ slide, accent, theme, aspectRatio = '9/16', showQr = false }) {
  switch (slide.slide_type) {
    case 'announcement':  return <SlideAnnouncement slide={slide} accent={accent} theme={theme} titleScale={1.3} />;
    case 'event':        return <SlideEvent slide={slide} accent={accent} theme={theme} aspectRatio={aspectRatio} showQr={showQr} />;
    case 'drink_special':return <SlideDrinkSpecial slide={slide} accent={accent} theme={theme} />;
    case 'countdown':    return <SlideCountdown slide={slide} accent={accent} theme={theme} showQr={showQr} />;
    case 'qr_code':      return <SlideQRCode slide={slide} accent={accent} theme={theme} showQr={showQr} />;
    case 'tonight':      return <SlideTonight slide={slide} accent={accent} theme={theme} />;
    default:             return <SlideAnnouncement slide={slide} accent={accent} theme={theme} />;
  }
}

function IframeSlideRenderer({ slide, accent, theme, iframeRef, width = 1080, height = 1920, aspectRatio = '9/16', wallSrc = null, showQr = false }) {
  const [portalTarget, setPortalTarget] = useState(null);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const setup = () => {
      const doc = iframe.contentDocument;
      if (!doc || !doc.body) return;
      doc.body.style.margin = '0'; doc.body.style.padding = '0';
      doc.body.style.overflow = 'hidden'; doc.body.style.background = '#050508';
      doc.body.style.width = `${width}px`; doc.body.style.height = `${height}px`;
      doc.body.style.fontFamily = '"Jost","Century Gothic",sans-serif'; doc.body.style.color = '#fff';
      const style = doc.createElement('style'); style.textContent = KEYFRAMES;
      doc.head.appendChild(style);
      // Nur bei Klasse .export-freeze aktiv: Animationen in den Endzustand
      const exportStyle = doc.createElement('style'); exportStyle.textContent = EXPORT_FREEZE_CSS;
      doc.head.appendChild(exportStyle);
      // Schriften lokal (gebündelt) — keine externen Font-Requests
      const fontStyle = doc.createElement('style');
      fontStyle.textContent = FONT_FACE_CSS;
      doc.head.appendChild(fontStyle);
      setPortalTarget(doc.body);
    };
    setup();
    iframe.addEventListener('load', setup);
    return () => iframe.removeEventListener('load', setup);
  }, [width, height, iframeRef]);

  return (
    <>
      <iframe ref={iframeRef} style={{ width, height, border: 'none', display: 'block' }} />
      {portalTarget && createPortal(
        <WallAssetContext.Provider value={wallSrc}>
          <SlideRenderer slide={slide} accent={accent} theme={theme} aspectRatio={aspectRatio} showQr={showQr} />
        </WallAssetContext.Provider>,
        portalTarget
      )}
    </>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// MAIN DIALOG
// ════════════════════════════════════════════════════════════════════════════
export default function InstagramExportDialog({ open, onOpenChange, slide }) {
  const [format, setFormat] = useState('reel');
  const [exporting, setExporting] = useState(false);
  const [mode, setMode] = useState('image');
  const [scale, setScale] = useState(0.3);
  const [kiExpanded, setKiExpanded] = useState(false);
  const [kiLoading, setKiLoading] = useState(false);
  const [kiVideoUrl, setKiVideoUrl] = useState(null);
  const [withLogo, setWithLogo] = useState(true);
  const [touchImage, setTouchImage] = useState(null);
  const [shareReady] = useState(() => canShareFiles());
  const [wallSrc, setWallSrc] = useState(null);
  const preBlobRef = useRef(null);

  const wrapperRef = useRef(null);
  const videoWrapperRef = useRef(null);
  const iframeRef = useRef(null);
  const imageIframeRef = useRef(null);
  const overlayIframeRef = useRef(null);

  const fmt = FORMATS.find(f => f.value === format);
  const recorder = useSlideRecorder({ iframeRef, duration: 10 });
  const [showPreHint, setShowPreHint] = useState(false);

  // Keyframes
  useEffect(() => {
    if (!open) return;
    injectKeyframes();
  }, [open]);

  // Steinwand als Data-URL vorladen → im Export-iframe als echtes <img> (html2canvas-fest)
  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadBrandWallDataUrl().then(url => { if (alive) setWallSrc(url); }).catch(() => {});
    return () => { alive = false; };
  }, [open]);

  // Skalierung Bild-Modus
  useEffect(() => {
    if (!open || mode !== 'image' || !wrapperRef.current) return;
    const update = () => {
      if (!wrapperRef.current) return;
      const w = wrapperRef.current.clientWidth;
      setScale(Math.min(1, Math.max(0.2, w / fmt.w)));
    };
    update();
    const ro = new ResizeObserver(update); ro.observe(wrapperRef.current);
    return () => ro.disconnect();
  }, [open, mode, fmt.w]);

  // Skalierung Video-Modus
  const [videoScale, setVideoScale] = useState(0.3);
  useEffect(() => {
    if (!open || mode !== 'video' || !videoWrapperRef.current) return;
    const update = () => {
      if (!videoWrapperRef.current) return;
      const w = videoWrapperRef.current.clientWidth;
      setVideoScale(Math.min(1, Math.max(0.2, w / 1080)));
    };
    update();
    const ro = new ResizeObserver(update); ro.observe(videoWrapperRef.current);
    return () => ro.disconnect();
  }, [open, mode]);

  // ── PNG Capture (iframe body via html2canvas, volle Auflösung) ──
  const captureCanvas = useCallback(async (targetFmt) => {
    const iframe = imageIframeRef.current || overlayIframeRef.current;
    const doc = iframe?.contentDocument;
    if (!doc?.body) return null;
    // Steinwand-Data-URL sicherstellen, damit sie als <img> im Bild landet
    if (!wallSrc) { try { await loadBrandWallDataUrl(); } catch { /* ohne Wand exportieren */ } }

    // Animationen in den Endzustand (Titel sichtbar, Glow an, Partikel gerendert)
    doc.body.classList.add('export-freeze');
    try {
      await waitForImages(doc);
      await new Promise(r => setTimeout(r, 1200));
      const canvas = await html2canvas(doc.body, {
        width: targetFmt.w, height: targetFmt.h, scale: 1,
        backgroundColor: null, useCORS: true, logging: false,
      });
      if (withLogo) {
        await ensureSavoLogoFont();
        drawSavoWordmark(canvas.getContext('2d'), canvas.width, canvas.height);
      }
      return canvas;
    } finally {
      doc.body.classList.remove('export-freeze');
    }
  }, [withLogo, wallSrc]);

  // Bild vorab rendern: so startet das Teilen ohne Wartezeit und die User-Geste bleibt gültig
  useEffect(() => {
    preBlobRef.current = null;
    setTouchImage(prev => { if (prev) URL.revokeObjectURL(prev); return null; });
    if (!open || mode !== 'image') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const canvas = await captureCanvas(fmt);
        if (cancelled || !canvas) return;
        preBlobRef.current = await canvasToBlob(canvas);
      } catch { /* beim Klick wird bei Bedarf neu gerendert */ }
    }, 900);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [open, mode, format, withLogo, captureCanvas, fmt]);

  useEffect(() => () => { if (touchImage) URL.revokeObjectURL(touchImage); }, [touchImage]);

  // ── Bild teilen / speichern ──
  const saveImage = async (targetFmt, formatKey, label) => {
    setExporting(true);
    try {
      let blob = preBlobRef.current;
      if (!blob) {
        const canvas = await captureCanvas(targetFmt);
        if (!canvas) { toast.error('Vorschau noch nicht bereit'); return; }
        blob = await canvasToBlob(canvas);
      }
      const filename = buildExportFilename(slide, formatKey, 'png');
      const result = await shareOrDownloadFile(blob, filename, { title: slide.title || 'SAVO' });

      if (result === 'shared') { toast.success('Gespeichert ✓'); return; }
      if (result === 'downloaded') {
        toast.success(`${label} gespeichert`, { description: filename });
        // Auf Touch-Geräten ohne Teilen-Support: echtes Bild zeigen, das per Long-Press gesichert wird
        if (isTouchDevice()) {
          const url = URL.createObjectURL(blob);
          setTouchImage(prev => { if (prev) URL.revokeObjectURL(prev); return url; });
        }
      }
    } catch (e) { toast.error('Export fehlgeschlagen: ' + (e?.message || 'Unbekannt')); }
    finally { setExporting(false); }
  };

  const handleDownload = () => saveImage(fmt, format, 'Bild');
  const handleDownloadOverlay = () => saveImage(FORMATS[0], 'reel', 'Overlay-Bild');

  // ── KI-Video (Core.GenerateVideo) ──
  const handleGenerateKI = async () => {
    setKiLoading(true); setKiVideoUrl(null);
    try {
      const res = await base44.integrations.Core.GenerateVideo({
        prompt: buildMotionPrompt(slide), aspect_ratio: '9:16', duration: 6, generate_audio: false,
      });
      if (res?.url) { setKiVideoUrl(res.url); toast.success('KI-Video generiert!'); }
      else toast.error('Keine Video-URL erhalten');
    } catch (e) { toast.error('KI-Video fehlgeschlagen: ' + (e?.message || 'Unbekannt')); }
    finally { setKiLoading(false); }
  };

  // ── Video teilen / speichern ──
  const saveVideo = async (url, formatKey) => {
    setExporting(true);
    try {
      const res = await fetch(url);
      const raw = await res.blob();
      const type = (raw.type || 'video/webm').split(';')[0];
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob([raw], { type });
      const filename = buildExportFilename(slide, formatKey, ext);
      const result = await shareOrDownloadFile(blob, filename, { title: slide.title || 'SAVO' });

      if (result === 'shared') toast.success('Gespeichert ✓');
      else if (result === 'downloaded') toast.success('Video gespeichert', { description: filename });
    } catch (e) { toast.error('Video-Export fehlgeschlagen: ' + (e?.message || 'Unbekannt')); }
    finally { setExporting(false); }
  };

  if (!slide) return null;

  const slideAccent = resolveAccent(slide.accent_color);
  const slideTheme = slide.background_theme && slide.background_theme !== 'auto'
    ? slide.background_theme : detectTheme(slide.title, slide.subtitle);
  const safeTitle = (slide.title || 'slide').replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 40);
  const videoExt = recorder.mimeType.includes('mp4') ? 'mp4' : 'webm';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Share2 className="w-4 h-4 text-primary" />Instagram-Export</DialogTitle>
        </DialogHeader>

        {/* Modus-Umschalter */}
        <div className="flex p-1 rounded-xl bg-secondary/50 border border-border/50 gap-1">
          <button onClick={() => setMode('image')} className={cn('flex-1 py-2 rounded-lg text-sm font-medium transition-all flex items-center justify-center gap-1.5', mode === 'image' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}>
            <ImageIcon className="w-3.5 h-3.5" /> Bild
          </button>
          <button onClick={() => setMode('video')} className={cn('flex-1 py-2 rounded-lg text-sm font-medium transition-all flex items-center justify-center gap-1.5', mode === 'video' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}>
            <Video className="w-3.5 h-3.5" /> Video
          </button>
        </div>

        {mode === 'image' ? (
          <>
            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">Format wählen</p>
              <div className="grid grid-cols-3 gap-2">
                {FORMATS.map(f => (
                  <button key={f.value} onClick={() => setFormat(f.value)} className={cn('rounded-lg border p-2.5 text-center transition-all', format === f.value ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/50')}>
                    <div className="mx-auto mb-1.5 bg-muted rounded" style={{ aspectRatio: f.ratio, width: f.ratio === '9/16' ? 18 : f.ratio === '4/5' ? 24 : 28, maxWidth: 30 }} />
                    <p className="text-[11px] font-semibold text-foreground">{f.label}</p>
                    <p className="text-[9px] text-muted-foreground">{f.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <SavoWordmarkIcon size={15} className="text-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">SAVO-Logo</p>
                  <p className="text-[10px] text-muted-foreground">Wortzeichen zentral im Bild</p>
                </div>
              </div>
              <Switch checked={withLogo} onCheckedChange={setWithLogo} />
            </div>

            {touchImage ? (
              <div className="space-y-1.5">
                <img src={touchImage} alt="Exportierte Grafik" className="w-full rounded-xl border border-border" />
                <p className="text-[11px] text-center text-foreground">Foto lang gedrückt halten → „Bild speichern“</p>
              </div>
            ) : (
              <div ref={wrapperRef} style={{ width: '100%', display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
                <div style={{ width: fmt.w * scale, height: fmt.h * scale, overflow: 'hidden', position: 'relative', borderRadius: 12, border: '1px solid var(--border)' }}>
                  <div style={{ position: 'absolute', top: 0, left: 0, width: fmt.w, height: fmt.h, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                    <IframeSlideRenderer slide={slide} accent={slideAccent} theme={slideTheme} iframeRef={imageIframeRef} width={fmt.w} height={fmt.h} aspectRatio={fmt.ratio} wallSrc={wallSrc} />
                  </div>
                  {withLogo && <SavoLogoOverlay width={fmt.w * scale} />}
                </div>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground text-center -mt-1">Vorschau skaliert · Export in voller Auflösung ({fmt.w}×{fmt.h}px)</p>
            <Button onClick={handleDownload} disabled={exporting} className="w-full gap-2">
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : shareReady ? <Share2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              {exporting ? 'Wird erstellt…' : shareReady ? 'In Fotos sichern / Teilen' : `${fmt.label} herunterladen`}
            </Button>
            {!shareReady && isTouchDevice() && (
              <p className="text-[10px] text-muted-foreground text-center">Foto lang gedrückt halten → „Bild speichern“</p>
            )}
          </>
        ) : (
          /* ── VIDEO MODUS ── */
          <div className="space-y-4">
            {/* Methoden-Indikator */}
            <div className="flex items-center gap-2 text-xs">
              {recorder.availableMethod === 'hd' ? (
                <span className="flex items-center gap-1.5 text-status-ok"><span className="w-2 h-2 rounded-full bg-status-ok/70" /> HD-Aufnahme (30 fps)</span>
              ) : recorder.availableMethod === 'fallback' ? (
                <span className="flex items-center gap-1.5 text-status-warn"><span className="w-2 h-2 rounded-full bg-status-warn/70" /> Vereinfachte Aufnahme (niedrigere Bildrate)</span>
              ) : (
                <span className="flex items-center gap-1.5 text-muted-foreground"><span className="w-2 h-2 rounded-full bg-muted-foreground" /> Nicht unterstützt</span>
              )}
            </div>

            {/* Vorab-Hinweis für HD-Aufnahme */}
            {showPreHint && (
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
                <p className="text-sm text-foreground">Gleich fragt der Browser nach der Freigabe: bitte diesen Tab wählen.</p>
                <div className="flex gap-2">
                  <Button onClick={() => { setShowPreHint(false); recorder.startRecording(); }} size="sm" className="flex-1">Verstanden, Aufnahme starten</Button>
                  <Button onClick={() => setShowPreHint(false)} variant="outline" size="sm">Abbrechen</Button>
                </div>
              </div>
            )}

            {!showPreHint && recorder.availableMethod === 'none' ? (
              /* Browser nicht unterstützt */
              <div className="space-y-3">
                <div className="rounded-xl border border-status-warn/30 bg-status-warn/5 p-3 flex gap-2">
                  <Info className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                  <p className="text-xs text-status-warn dark:text-status-warn leading-relaxed">
                    Videoaufnahme geht am besten am Computer (Chrome/Edge). Alternativ das Bild herunterladen.
                  </p>
                </div>
                <Button onClick={handleDownloadOverlay} disabled={exporting} variant="outline" className="w-full gap-2">
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : shareReady ? <Share2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                  {exporting ? 'Wird erstellt…' : shareReady ? 'Bild in Fotos sichern' : 'Bild speichern (Reel-Format)'}
                </Button>
              </div>
            ) : !showPreHint && recorder.recording ? (
              /* Aufnahme läuft */
              <div className="space-y-3">
                {recorder.activeMethod === 'fallback' && (
                  <div ref={videoWrapperRef} style={{ width: '100%', display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
                    <div style={{ width: 1080 * videoScale, height: 1920 * videoScale, overflow: 'hidden', position: 'relative', borderRadius: 12, border: '1px solid var(--border)' }}>
                      <div style={{ position: 'absolute', top: 0, left: 0, width: 1080, height: 1920, transform: `scale(${videoScale})`, transformOrigin: 'top left' }}>
                        <IframeSlideRenderer slide={slide} accent={slideAccent} theme={slideTheme} iframeRef={iframeRef} wallSrc={wallSrc} showQr />
                      </div>
                    </div>
                  </div>
                )}
                {recorder.activeMethod === 'hd' && (
                  <p className="text-xs text-muted-foreground text-center py-8">Aufnahme läuft — der Tab-Inhalt wird aufgezeichnet.</p>
                )}
                {/* Fortschrittsbalken */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Aufnahme läuft…</span>
                    <span className="font-medium text-foreground">{Math.round(recorder.progress * (recorder.activeMethod === 'hd' ? recorder.hdDuration : recorder.fallbackDuration))}s / {recorder.activeMethod === 'hd' ? recorder.hdDuration : recorder.fallbackDuration}s</span>
                  </div>
                  <div className="h-2 rounded-full bg-secondary overflow-hidden">
                    <div className="h-full bg-primary transition-all duration-100" style={{ width: `${recorder.progress * 100}%` }} />
                  </div>
                </div>
                <Button onClick={recorder.cancelRecording} variant="destructive" className="w-full gap-2">
                  <X className="w-4 h-4" /> Abbrechen
                </Button>
              </div>
            ) : !showPreHint && recorder.videoUrl ? (
              /* Video fertig */
              <div className="space-y-3">
                <div className="rounded-xl overflow-hidden border border-border bg-black flex justify-center" style={{ maxHeight: 350 }}>
                  <video src={recorder.videoUrl} controls loop playsInline className="max-h-80 rounded" style={{ aspectRatio: '9/16', height: '100%' }} />
                </div>
                <div className="flex gap-2">
                  <Button onClick={() => saveVideo(recorder.videoUrl, 'reel')} disabled={exporting} className="flex-1 gap-2">
                    {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : shareReady ? <Share2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                    {exporting ? 'Wird erstellt…' : shareReady ? 'In Fotos sichern / Teilen' : 'Video herunterladen'}
                  </Button>
                  <Button onClick={recorder.reset} variant="outline" className="gap-2">
                    <Video className="w-4 h-4" /> Neu
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground text-center">Format: .{videoExt}</p>
              </div>
            ) : !showPreHint ? (
              /* Bereit zur Aufnahme */
              <div className="space-y-3">
                <div ref={videoWrapperRef} style={{ width: '100%', display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
                  <div style={{ width: 1080 * videoScale, height: 1920 * videoScale, overflow: 'hidden', position: 'relative', borderRadius: 12, border: '1px solid var(--border)' }}>
                    <div style={{ position: 'absolute', top: 0, left: 0, width: 1080, height: 1920, transform: `scale(${videoScale})`, transformOrigin: 'top left' }}>
                      <IframeSlideRenderer slide={slide} accent={slideAccent} theme={slideTheme} iframeRef={iframeRef} wallSrc={wallSrc} showQr />
                    </div>
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground text-center">TV-Slide-Vorschau · {recorder.availableMethod === 'hd' ? recorder.hdDuration : recorder.fallbackDuration} Sekunden Aufnahme</p>
                <Button onClick={() => { if (recorder.availableMethod === 'hd') setShowPreHint(true); else recorder.startRecording(); }} className="w-full gap-2">
                  <Film className="w-4 h-4" /> Video aus TV-Slide aufnehmen
                </Button>
                <p className="text-[10px] text-muted-foreground text-center">
                  {recorder.availableMethod === 'hd'
                    ? 'Nimmt 10 Sekunden auf · Alle Texte & Animationen 1:1 wie im TV'
                    : 'Nimmt 6 Sekunden auf · Vereinfachte Aufnahme mit niedrigerer Bildrate'}
                </p>
              </div>
            ) : null}

            {/* KI-Atmosphäre (experimentell) — eingeklappt */}
            <div className="border-t border-border pt-3">
              <button onClick={() => setKiExpanded(!kiExpanded)} className="w-full flex items-center justify-between text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
                <span className="flex items-center gap-1.5"><Video className="w-3.5 h-3.5" /> KI-Atmosphäre (experimentell)</span>
                <ChevronDown className={cn('w-4 h-4 transition-transform', kiExpanded && 'rotate-180')} />
              </button>
              {kiExpanded && (
                <div className="mt-3 space-y-2.5">
                  <div className="rounded-lg border border-status-warn/30 bg-status-warn/5 p-2.5 flex gap-2">
                    <Info className="w-3.5 h-3.5 text-status-warn shrink-0 mt-0.5" />
                    <p className="text-[10px] text-status-warn dark:text-status-warn leading-relaxed">
                      KI-Videos können Texte verändern. Für verlässliche Infos das Bild oder die TV-Slide-Videoaufnahme nutzen.
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/40 border border-border/50 p-2.5 text-[11px] text-muted-foreground leading-relaxed max-h-20 overflow-y-auto">
                    {buildMotionPrompt(slide)}
                  </div>
                  {kiVideoUrl && (
                    <div className="rounded-xl overflow-hidden border border-border bg-black flex justify-center" style={{ maxHeight: 280 }}>
                      <video src={kiVideoUrl} controls loop playsInline className="max-h-72 rounded" style={{ aspectRatio: '9/16', height: '100%' }} />
                    </div>
                  )}
                  <Button onClick={handleGenerateKI} disabled={kiLoading} variant="outline" className="w-full gap-2 text-xs">
                    {kiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
                    {kiLoading ? 'KI generiert… (~60s)' : 'KI-Video generieren'}
                  </Button>
                  {kiVideoUrl && (
                    <Button onClick={() => saveVideo(kiVideoUrl, 'ki_reel')} disabled={exporting} variant="outline" className="w-full gap-2 text-xs">
                      {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} KI-Video speichern
                    </Button>
                  )}
                  <p className="text-[10px] text-muted-foreground text-center">Kostet 30 Integrations-Credits</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Hidden overlay iframe for image capture in video mode */}
        {mode === 'video' && slide && (
          <div style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 }} aria-hidden="true">
            <IframeSlideRenderer slide={slide} accent={slideAccent} theme={slideTheme} iframeRef={overlayIframeRef} width={1080} height={1920} aspectRatio="9/16" wallSrc={wallSrc} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}