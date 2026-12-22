import type { Annotation, StrokeAnnotation, StrokePoint, TextAnnotation } from '../types';

export interface InkPreset {
  id: string;
  label: string;
  color: string;
}

export const PEN_COLORS: InkPreset[] = [
  { id: 'sumi', label: 'Sumi Black', color: '#1c1917' },
  { id: 'hanko', label: 'Vermilion Red', color: '#c83226' },
  { id: 'indigo', label: 'Indigo Blue', color: '#1e40af' },
  { id: 'matcha', label: 'Forest Green', color: '#166534' },
  { id: 'plum', label: 'Plum', color: '#7e22ce' },
];

export const HIGHLIGHTER_COLORS: InkPreset[] = [
  { id: 'amber', label: 'Amber', color: '#facc15' },
  { id: 'sakura', label: 'Sakura Pink', color: '#fb7185' },
  { id: 'mint', label: 'Mint Green', color: '#4ade80' },
  { id: 'sky', label: 'Sky Blue', color: '#38bdf8' },
];

export const PEN_WIDTHS = [
  { id: 'xs', label: 'Extra fine', value: 0.0018, dotPx: 4 },
  { id: 'sm', label: 'Fine', value: 0.003, dotPx: 6 },
  { id: 'md', label: 'Medium', value: 0.0052, dotPx: 9 },
  { id: 'lg', label: 'Bold', value: 0.009, dotPx: 13 },
];

export const HIGHLIGHTER_WIDTHS = [
  { id: 'sm', label: 'Narrow', value: 0.018, dotPx: 8 },
  { id: 'md', label: 'Standard', value: 0.028, dotPx: 12 },
  { id: 'lg', label: 'Wide', value: 0.042, dotPx: 16 },
];

/**
 * Draw a single stroke with smooth quadratic curves and subtle pressure variation.
 */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeAnnotation,
  width: number,
  height: number
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = stroke.tool === 'highlighter' ? 'round' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.globalAlpha = stroke.opacity;
  if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'multiply';
  }

  const baseWidth = Math.max(1, stroke.width * width);

  if (pts.length === 1) {
    const p = pts[0];
    const r = Math.max(0.8, (baseWidth * (0.55 + p.p * 0.65)) / 2);
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Highlighter looks cleaner and more even as a single continuous path so alpha doesn't double up at segments
  if (stroke.tool === 'highlighter' || pts.length < 3) {
    ctx.lineWidth = baseWidth;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * width, pts[0].y * height);
    for (let i = 1; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const mx = ((curr.x + next.x) / 2) * width;
      const my = ((curr.y + next.y) / 2) * height;
      ctx.quadraticCurveTo(curr.x * width, curr.y * height, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Pen: check if pressure actually varies (stylus vs mouse)
  let minP = 1;
  let maxP = 0;
  for (const pt of pts) {
    if (pt.p < minP) minP = pt.p;
    if (pt.p > maxP) maxP = pt.p;
  }
  const hasRealPressure = maxP - minP > 0.08;

  if (!hasRealPressure) {
    ctx.lineWidth = baseWidth;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * width, pts[0].y * height);
    for (let i = 1; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const mx = ((curr.x + next.x) / 2) * width;
      const my = ((curr.y + next.y) / 2) * height;
      ctx.quadraticCurveTo(curr.x * width, curr.y * height, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Stylus pressure-sensitive segments using smooth midpoint interpolation
  let prevX = pts[0].x * width;
  let prevY = pts[0].y * height;

  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const mx = ((curr.x + next.x) / 2) * width;
    const my = ((curr.y + next.y) / 2) * height;
    const pressureFactor = 0.45 + curr.p * 0.9;
    ctx.lineWidth = Math.max(0.75, baseWidth * pressureFactor);
    ctx.beginPath();
    ctx.moveTo(prevX, prevY);
    ctx.quadraticCurveTo(curr.x * width, curr.y * height, mx, my);
    ctx.stroke();
    prevX = mx;
    prevY = my;
  }

  const last = pts[pts.length - 1];
  ctx.lineWidth = Math.max(0.75, baseWidth * (0.45 + last.p * 0.9));
  ctx.beginPath();
  ctx.moveTo(prevX, prevY);
  ctx.lineTo(last.x * width, last.y * height);
  ctx.stroke();
  ctx.restore();
}

export function renderAnnotationsToCanvas(
  ctx: CanvasRenderingContext2D,
  annotations: Annotation[],
  width: number,
  height: number,
  /** Also draws the notes, as they look on a page this many CSS pixels wide. */
  options?: { textAtWidth: number }
): void {
  ctx.clearRect(0, 0, width, height);

  // Draw highlighters first so pen ink stays crisp on top
  for (const ann of annotations) {
    if (ann.type === 'stroke' && ann.tool === 'highlighter') {
      drawStroke(ctx, ann, width, height);
    }
  }
  for (const ann of annotations) {
    if (ann.type === 'stroke' && ann.tool === 'pen') {
      drawStroke(ctx, ann, width, height);
    }
  }
  if (options) {
    for (const ann of annotations) {
      if (ann.type === 'text') {
        drawTextAnnotation(ctx, ann, width, height, options.textAtWidth);
      }
    }
  }
}

export const NOTE_LINE_HEIGHT = 1.38;
/** Space around a note's text, in CSS pixels: Tailwind's px-1 py-0.5. */
const NOTE_PADDING = { x: 4, y: 2 };

/** Size and room of a note on a page shown `displayWidth` CSS pixels wide. */
export function noteLayout(note: TextAnnotation, displayWidth: number, onAnswerSheet = false) {
  const centered = note.anchor === 'center';
  const room = centered
    ? Math.max(152, 2 * Math.min(note.x, 1 - note.x) * displayWidth)
    : (1 - note.x - 0.02) * displayWidth;
  return {
    fontSize: Math.max(11, note.fontSize * (onAnswerSheet ? Math.max(550, displayWidth) : displayWidth)),
    room,
    maxWidth: onAnswerSheet ? room : Math.max(140, room),
  };
}

/** Breaks a note into the lines the browser shows, Japanese line-breaking rules included. */
function wrapNote(text: string, font: string, maxWidth: number): { lines: string[]; width: number } {
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;width:max-content;max-width:${maxWidth}px;white-space:pre-wrap;overflow-wrap:break-word;font:${font}`;
  box.style.lineHeight = String(NOTE_LINE_HEIGHT);
  const content = document.createTextNode(text);
  box.append(content);
  document.body.append(box);
  const lines: string[] = [];
  const range = document.createRange();
  let lineBottom = -Infinity;
  for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (segment === '\n' || segment === '\r\n') {
      if (lineBottom === Infinity || lines.length === 0) lines.push('');
      lineBottom = Infinity;
      continue;
    }
    range.setStart(content, index);
    range.setEnd(content, index + segment.length);
    const rect = range.getBoundingClientRect();
    const middle = (rect.top + rect.bottom) / 2;
    if (lineBottom === Infinity || lines.length === 0 || middle > lineBottom) lines.push('');
    lines[lines.length - 1] += segment;
    lineBottom = rect.bottom;
  }
  const { width } = box.getBoundingClientRect();
  box.remove();
  return { lines, width };
}

/** Draws a note as it looks on a page shown `displayWidth` CSS pixels wide. */
export function drawTextAnnotation(
  ctx: CanvasRenderingContext2D,
  note: TextAnnotation,
  width: number,
  height: number,
  displayWidth: number,
): void {
  if (!note.text.trim()) return;
  const scale = width / displayWidth;
  const { fontSize, maxWidth } = noteLayout(note, displayWidth);
  const font = `500 ${fontSize}px "Inter", "Noto Sans JP", system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  const { lines, width: textWidth } = wrapNote(note.text, font, maxWidth - 2 * NOTE_PADDING.x);
  const lineHeight = fontSize * NOTE_LINE_HEIGHT;

  ctx.save();
  ctx.scale(scale, scale);
  ctx.font = font;
  ctx.fillStyle = note.color;
  ctx.textBaseline = 'alphabetic';

  let left = note.x * displayWidth;
  let top = (note.y * height) / scale;
  if (note.anchor === 'center') left -= textWidth / 2 + NOTE_PADDING.x;
  if (note.anchor) top -= (lines.length * lineHeight) / 2 + NOTE_PADDING.y;
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = ctx.measureText('');
  const baseline = (lineHeight - ascent - descent) / 2 + ascent;
  lines.forEach((line, index) => {
    ctx.fillText(line, left + NOTE_PADDING.x, top + NOTE_PADDING.y + index * lineHeight + baseline);
  });
  ctx.restore();
}

function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

/**
 * Returns true if the normalized point (x, y) intersects the given stroke within eraserRadius.
 */
export function hitTestStroke(
  stroke: StrokeAnnotation,
  x: number,
  y: number,
  aspectRatio: number,
  eraserRadius = 0.016
): boolean {
  // Compare in aspect-corrected space so vertical & horizontal hit radius feel identical
  const px = x;
  const py = y * aspectRatio;
  const threshold = eraserRadius + stroke.width * 0.5;
  const threshSq = threshold * threshold;
  const pts: StrokePoint[] = stroke.points;

  if (pts.length === 0) return false;
  if (pts.length === 1) {
    const dx = px - pts[0].x;
    const dy = py - pts[0].y * aspectRatio;
    return dx * dx + dy * dy <= threshSq;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dSq = distToSegmentSq(px, py, a.x, a.y * aspectRatio, b.x, b.y * aspectRatio);
    if (dSq <= threshSq) return true;
  }
  return false;
}
