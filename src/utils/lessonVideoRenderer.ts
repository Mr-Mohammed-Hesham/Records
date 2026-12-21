import type {
  LessonLogoChoice,
  LessonLogoPosition,
  LessonSummaryData,
  LessonVideoAspectRatio,
  LessonVideoProject,
  LessonVideoScene,
  LessonVideoThemeId,
} from '../types';
import { drawAnimatedVisualCard, inferVisualType } from './lessonVideoVisuals';

export interface VideoThemePalette {
  id: LessonVideoThemeId;
  labelAr: string;
  labelEn: string;
  bgStart: string;
  bgEnd: string;
  surface: string;
  surfaceBorder: string;
  surfaceStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  secondary: string;
  gridColor: string;
  particleColor: string;
  answerBg: string;
  answerBorder: string;
  answerText: string;
  isLight: boolean;
}

export const VIDEO_THEMES: Record<LessonVideoThemeId, VideoThemePalette> = {
  navy_gold: {
    id: 'navy_gold',
    labelAr: 'كحلي وذهبي',
    labelEn: 'Navy & Gold',
    bgStart: '#0b162c',
    bgEnd: '#14264a',
    surface: 'rgba(255, 255, 255, 0.065)',
    surfaceBorder: 'rgba(245, 191, 66, 0.28)',
    surfaceStrong: 'rgba(245, 191, 66, 0.14)',
    textPrimary: '#f8fafc',
    textSecondary: '#dce6f5',
    textMuted: '#94a9c9',
    accent: '#f5b82e',
    accentSoft: 'rgba(245, 184, 46, 0.16)',
    accentText: '#0b162c',
    secondary: '#38bdf8',
    gridColor: 'rgba(255, 255, 255, 0.04)',
    particleColor: 'rgba(245, 184, 46, 0.18)',
    answerBg: 'rgba(16, 185, 129, 0.16)',
    answerBorder: 'rgba(52, 211, 153, 0.5)',
    answerText: '#a7f3d0',
    isLight: false,
  },
  chalkboard: {
    id: 'chalkboard',
    labelAr: 'سبورة خضراء',
    labelEn: 'Chalkboard',
    bgStart: '#14312a',
    bgEnd: '#0d221d',
    surface: 'rgba(255, 255, 255, 0.06)',
    surfaceBorder: 'rgba(248, 250, 252, 0.22)',
    surfaceStrong: 'rgba(253, 224, 71, 0.14)',
    textPrimary: '#f6faf7',
    textSecondary: '#d8e8df',
    textMuted: '#9dbab0',
    accent: '#facc15',
    accentSoft: 'rgba(250, 204, 21, 0.18)',
    accentText: '#0d221d',
    secondary: '#5eead4',
    gridColor: 'rgba(255, 255, 255, 0.035)',
    particleColor: 'rgba(254, 249, 195, 0.16)',
    answerBg: 'rgba(45, 212, 191, 0.16)',
    answerBorder: 'rgba(94, 234, 212, 0.55)',
    answerText: '#ccfbf1',
    isLight: false,
  },
  studio_dark: {
    id: 'studio_dark',
    labelAr: 'استوديو داكن',
    labelEn: 'Modern Dark',
    bgStart: '#0f172a',
    bgEnd: '#1e293b',
    surface: 'rgba(255, 255, 255, 0.06)',
    surfaceBorder: 'rgba(148, 163, 184, 0.24)',
    surfaceStrong: 'rgba(56, 189, 248, 0.14)',
    textPrimary: '#f8fafc',
    textSecondary: '#e2e8f0',
    textMuted: '#94a3b8',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.18)',
    accentText: '#0f172a',
    secondary: '#f59e0b',
    gridColor: 'rgba(148, 163, 184, 0.06)',
    particleColor: 'rgba(56, 189, 248, 0.18)',
    answerBg: 'rgba(16, 185, 129, 0.18)',
    answerBorder: 'rgba(52, 211, 153, 0.55)',
    answerText: '#a7f3d0',
    isLight: false,
  },
  clean_light: {
    id: 'clean_light',
    labelAr: 'لوح أبيض',
    labelEn: 'Whiteboard',
    bgStart: '#f8fafc',
    bgEnd: '#eef2f7',
    surface: 'rgba(255, 255, 255, 0.92)',
    surfaceBorder: 'rgba(15, 23, 42, 0.11)',
    surfaceStrong: 'rgba(2, 132, 199, 0.09)',
    textPrimary: '#0f172a',
    textSecondary: '#334155',
    textMuted: '#64748b',
    accent: '#0284c7',
    accentSoft: 'rgba(2, 132, 199, 0.11)',
    accentText: '#ffffff',
    secondary: '#d97706',
    gridColor: 'rgba(15, 23, 42, 0.045)',
    particleColor: 'rgba(2, 132, 199, 0.1)',
    answerBg: 'rgba(5, 150, 105, 0.1)',
    answerBorder: 'rgba(5, 150, 105, 0.45)',
    answerText: '#065f46',
    isLight: true,
  },
  emerald_lab: {
    id: 'emerald_lab',
    labelAr: 'مختبر زمردي',
    labelEn: 'Emerald Lab',
    bgStart: '#062c2b',
    bgEnd: '#0b443e',
    surface: 'rgba(255, 255, 255, 0.065)',
    surfaceBorder: 'rgba(52, 211, 153, 0.28)',
    surfaceStrong: 'rgba(52, 211, 153, 0.15)',
    textPrimary: '#ecfdf5',
    textSecondary: '#d1fae5',
    textMuted: '#86efac',
    accent: '#34d399',
    accentSoft: 'rgba(52, 211, 153, 0.18)',
    accentText: '#062c2b',
    secondary: '#fbbf24',
    gridColor: 'rgba(209, 250, 229, 0.045)',
    particleColor: 'rgba(52, 211, 153, 0.18)',
    answerBg: 'rgba(251, 191, 36, 0.16)',
    answerBorder: 'rgba(251, 191, 36, 0.55)',
    answerText: '#fef3c7',
    isLight: false,
  },
};

export interface AnnotationPoint {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface AnnotationStroke {
  tool: 'pen' | 'highlighter' | 'rect' | 'arrow';
  color: string;
  size: number;
  points: AnnotationPoint[];
}

export interface LaserTrailPoint {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  time: number; // performance.now()
}

export type WebcamCorner = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

export interface SceneRenderState {
  project: LessonVideoProject;
  scene: LessonVideoScene;
  sceneIndex: number;
  totalScenes: number;
  sceneElapsedMs: number; // time since entering current scene
  globalTimeMs: number; // continuous clock for ambient particles
  revealedCount: number; // how many bullets/steps are revealed
  showAnswer: boolean; // reveal answerText for quiz/example
  overallProgress: number; // 0..1 across whole presentation
  logoImage: HTMLImageElement | null;
  customVisualImage?: HTMLImageElement | null;
  strokes: AnnotationStroke[];
  activeStroke: AnnotationStroke | null;
  laserTrail: LaserTrailPoint[];
  webcamVideo?: HTMLVideoElement | null;
  webcamCorner?: WebcamCorner;
}

export function getCanvasDimensions(aspectRatio: LessonVideoAspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '9:16'
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

export function getMaxStepsForScene(scene: LessonVideoScene): number {
  if (scene.kind === 'comparison' && scene.comparison) {
    return Math.max(scene.comparison.leftItems.length, scene.comparison.rightItems.length, 1);
  }
  const base = scene.bullets.length;
  const answerExtra = scene.answerText && (scene.kind === 'quiz' || scene.kind === 'example') ? 1 : 0;
  return Math.max(1, base + answerExtra);
}

let fontsLoadedPromise: Promise<void> | null = null;
export function ensureVideoFontsLoaded(): Promise<void> {
  if (fontsLoadedPromise) return fontsLoadedPromise;
  fontsLoadedPromise = (async () => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    const weights = ['400', '600', '700', '800', '900'];
    await Promise.allSettled(
      weights.map((w) => document.fonts.load(`${w} 32px Cairo`))
    );
    await document.fonts.ready;
  })();
  return fontsLoadedPromise;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        // pack remaining carefully on last line
        break;
      }
    }
  }
  const usedWords = lines.join(' ').split(' ').filter(Boolean).length;
  const remaining = words.slice(usedWords).join(' ').trim();
  if (remaining) {
    let last = remaining;
    while (ctx.measureText(last).width > maxWidth && last.length > 6) {
      last = last.slice(0, -4).trim() + '…';
    }
    lines.push(last);
  } else if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
  align: CanvasTextAlign,
  isRtl: boolean
) {
  ctx.textAlign = align;
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  lines.forEach((line, i) => {
    ctx.fillText(line, x, y + i * lineHeight);
  });
}

function drawAmbientBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: VideoThemePalette,
  globalTimeMs: number
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, theme.bgStart);
  grad.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural grid
  const gridSize = 64;
  ctx.strokeStyle = theme.gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 0; gx <= w; gx += gridSize) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = 0; gy <= h; gy += gridSize) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
  ctx.stroke();

  // Two gentle drifting ambient orbs (motion-graphics warmth)
  const t = globalTimeMs * 0.00035;
  const orbs = [
    {
      x: w * (0.18 + Math.sin(t) * 0.06),
      y: h * (0.22 + Math.cos(t * 1.1) * 0.05),
      r: Math.max(w, h) * 0.28,
    },
    {
      x: w * (0.82 + Math.cos(t * 0.9) * 0.05),
      y: h * (0.78 + Math.sin(t * 1.2) * 0.06),
      r: Math.max(w, h) * 0.3,
    },
  ];
  for (const orb of orbs) {
    const rGrad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
    rGrad.addColorStop(0, theme.particleColor);
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rGrad;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle drifting floating dots
  ctx.fillStyle = theme.particleColor;
  for (let i = 0; i < 12; i++) {
    const seed = i * 137.5;
    const px = ((seed * 19 + globalTimeMs * (0.008 + (i % 3) * 0.003)) % (w + 60)) - 30;
    const py = ((seed * 11 + Math.sin(globalTimeMs * 0.0008 + i) * 18) % h + h) % h;
    const pr = 2 + (i % 3) * 1.2;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLogoMark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isPortrait: boolean,
  isRtl: boolean,
  logoImage: HTMLImageElement | null,
  logoPosition: LessonLogoPosition = 'auto',
  logoSize: 'sm' | 'md' | 'lg' = 'md',
  logoBgPlate = true,
  theme: VideoThemePalette
) {
  if (!logoImage || !logoImage.complete || logoImage.naturalWidth === 0) return;
  const sizeScale = logoSize === 'sm' ? 0.8 : logoSize === 'lg' ? 1.32 : 1.0;
  const maxH = (isPortrait ? 52 : 48) * sizeScale;
  const maxW = (isPortrait ? 132 : 128) * sizeScale;
  const ratio = logoImage.naturalWidth / Math.max(1, logoImage.naturalHeight);
  let drawH = maxH;
  let drawW = drawH * ratio;
  if (drawW > maxW) {
    drawW = maxW;
    drawH = drawW / ratio;
  }

  const padX = isPortrait ? 38 : 50;
  const topY = isPortrait ? 30 : 24;
  let x = padX;
  if (logoPosition === 'center') {
    x = (w - drawW) / 2;
  } else if (logoPosition === 'right') {
    x = w - padX - drawW;
  } else if (logoPosition === 'left') {
    x = padX;
  } else {
    // auto: opposite corner of text start
    x = isRtl ? padX : w - padX - drawW;
  }

  ctx.save();
  if (logoBgPlate) {
    roundRectPath(ctx, x - 8, topY - 6, drawW + 16, drawH + 12, 12);
    ctx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.94)';
    ctx.fill();
  }
  ctx.drawImage(logoImage, x, topY, drawW, drawH);
  ctx.restore();
}

function drawTopChrome(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: SceneRenderState,
  theme: VideoThemePalette,
  isRtl: boolean,
  isPortrait: boolean
) {
  const padX = isPortrait ? 40 : 56;
  const topY = isPortrait ? 48 : 42;
  const { project, scene, sceneIndex, totalScenes } = state;

  // Logo (if enabled)
  if (project.showLogo !== false && project.logoChoice !== 'none') {
    drawLogoMark(
      ctx,
      w,
      h,
      isPortrait,
      isRtl,
      state.logoImage,
      project.logoPosition || 'auto',
      project.logoSize || 'md',
      project.logoBgPlate !== false,
      theme
    );
  }

  // Quiet scene metadata line (only on non-title slides)
  if (scene.kind !== 'title') {
    ctx.save();
    ctx.font = `700 ${isPortrait ? 20 : 18}px Cairo, sans-serif`;
    ctx.fillStyle = theme.textMuted;
    ctx.textBaseline = 'middle';
    const metaParts = [project.subject, project.grade].filter(Boolean);
    const metaText = metaParts.join('  ·  ');
    const anchorX = isRtl ? w - padX : padX;
    const align: CanvasTextAlign = isRtl ? 'right' : 'left';
    ctx.textAlign = align;
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    if (project.logoPosition === 'center' && project.showLogo !== false && project.logoChoice !== 'none' && state.logoImage) {
      // Shift below center logo if needed
      ctx.fillText(metaText, anchorX, topY + (project.logoSize === 'lg' ? 68 : 52));
    } else {
      ctx.fillText(metaText, anchorX, topY + 12);
    }
    ctx.restore();
  }

  // Bottom progress bar + scene counter
  const barH = 6;
  const barY = h - barH;
  ctx.fillStyle = theme.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.1)';
  ctx.fillRect(0, barY, w, barH);
  const progressW = Math.max(0, Math.min(1, state.overallProgress)) * w;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(isRtl ? w - progressW : 0, barY, progressW, barH);

  // Subtle footer line above progress bar
  const footerY = h - 26;
  ctx.save();
  ctx.font = `600 ${isPortrait ? 18 : 16}px Cairo, sans-serif`;
  ctx.fillStyle = theme.textMuted;
  ctx.textBaseline = 'middle';

  const footerParts = [project.teacherName || 'مستر محمد هشام', project.placeName?.trim()].filter(Boolean);
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.fillText(
    footerParts.join('  ·  '),
    isRtl ? w - padX : padX,
    footerY
  );

  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.direction = 'ltr';
  ctx.fillText(
    `${sceneIndex + 1} / ${totalScenes}`,
    isRtl ? padX : w - padX,
    footerY
  );
  ctx.restore();
}

function drawSubtitleBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: LessonVideoScene,
  theme: VideoThemePalette,
  isRtl: boolean,
  isPortrait: boolean,
  hasWebcam: boolean
) {
  const raw = String(scene.speakerNotes || '').replace(/[•★✓]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return;

  ctx.save();
  const fontSize = isPortrait ? 20 : 19;
  ctx.font = `700 ${fontSize}px Cairo, sans-serif`;
  const sideMargin = isPortrait ? 34 : hasWebcam ? 225 : 96;
  const maxBarW = Math.max(240, w - sideMargin * 2);
  const lines = wrapTextLines(ctx, raw, maxBarW - 40, 2);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const lineH = fontSize + 9;
  const barH = lines.length * lineH + 18;
  const barW = Math.min(
    maxBarW,
    Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44
  );
  const barX = (w - barW) / 2;
  const barY = h - (isPortrait ? 58 : 50) - barH;

  roundRectPath(ctx, barX, barY, barW, barH, 14);
  ctx.fillStyle = theme.isLight ? 'rgba(15,23,42,0.82)' : 'rgba(2,6,23,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  const startY = barY + barH / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, startY + i * lineH);
  });
  ctx.restore();
}

function drawAnnotationLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strokes: AnnotationStroke[],
  activeStroke: AnnotationStroke | null,
  laserTrail: LaserTrailPoint[]
) {
  const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;
  for (const stroke of allStrokes) {
    if (!stroke.points || stroke.points.length === 0) continue;
    ctx.save();
    if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = stroke.size * 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = stroke.color;
    } else {
      ctx.globalAlpha = 1;
      ctx.lineWidth = stroke.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = stroke.color;
    }

    if (stroke.tool === 'rect' && stroke.points.length >= 2) {
      const p0 = stroke.points[0];
      const p1 = stroke.points[stroke.points.length - 1];
      const rx = Math.min(p0.x, p1.x) * w;
      const ry = Math.min(p0.y, p1.y) * h;
      const rw = Math.abs(p1.x - p0.x) * w;
      const rh = Math.abs(p1.y - p0.y) * h;
      ctx.strokeRect(rx, ry, rw, rh);
    } else if (stroke.tool === 'arrow' && stroke.points.length >= 2) {
      const p0 = stroke.points[0];
      const p1 = stroke.points[stroke.points.length - 1];
      const x1 = p0.x * w;
      const y1 = p0.y * h;
      const x2 = p1.x * w;
      const y2 = p1.y * h;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(16, stroke.size * 4);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle - Math.PI / 6),
        y2 - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle + Math.PI / 6),
        y2 - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      if (stroke.points.length === 1) {
        ctx.lineTo(stroke.points[0].x * w + 0.5, stroke.points[0].y * h + 0.5);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Fading glowing laser pointer trail
  if (laserTrail.length > 0) {
    const now = performance.now();
    const maxAge = 650;
    const valid = laserTrail.filter((p) => now - p.time < maxAge);
    for (let i = 1; i < valid.length; i++) {
      const pPrev = valid[i - 1];
      const pCurr = valid[i];
      const alpha = Math.max(0, 1 - (now - pCurr.time) / maxAge);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 0.8})`;
      ctx.lineWidth = 4 + alpha * 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pPrev.x * w, pPrev.y * h);
      ctx.lineTo(pCurr.x * w, pCurr.y * h);
      ctx.stroke();
      ctx.restore();
    }
    const tip = valid[valid.length - 1];
    if (tip) {
      const alpha = Math.max(0, 1 - (now - tip.time) / maxAge);
      ctx.save();
      const gx = tip.x * w;
      const gy = tip.y * h;
      const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 24);
      glow.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      glow.addColorStop(0.28, `rgba(239, 68, 68, ${alpha * 0.95})`);
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gx, gy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawWebcamBubble(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isPortrait: boolean,
  video: HTMLVideoElement | null | undefined,
  corner: WebcamCorner = 'bottom-left',
  theme: VideoThemePalette
) {
  if (!video || video.readyState < 2 || video.videoWidth === 0) return;
  const size = isPortrait ? 150 : 164;
  const marginX = isPortrait ? 34 : 38;
  const marginTop = isPortrait ? 102 : 84;
  const marginBottom = isPortrait ? 60 : 54;

  const cx = corner.includes('right') ? w - marginX - size / 2 : marginX + size / 2;
  const cy = corner.includes('top') ? marginTop + size / 2 : h - marginBottom - size / 2;

  ctx.save();
  // Outer shadow ring
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2 + 4, 0, Math.PI * 2);
  ctx.fillStyle = theme.accent;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Clip circle and draw mirrored cover-crop webcam frame
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.clip();

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const side = Math.min(vw, vh);
  const sx = (vw - side) / 2;
  const sy = (vh - side) / 2;

  ctx.translate(cx, cy);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, side, side, -size / 2, -size / 2, size, size);
  ctx.restore();
}

export function renderLessonVideoFrame(
  ctx: CanvasRenderingContext2D,
  state: SceneRenderState
): void {
  const { project, scene, sceneElapsedMs, globalTimeMs, revealedCount, showAnswer } = state;
  const isPortrait = project.aspectRatio === '9:16';
  const { width: w, height: h } = getCanvasDimensions(project.aspectRatio);
  const isRtl = project.language !== 'en';
  const theme = VIDEO_THEMES[project.themeId] || VIDEO_THEMES.navy_gold;

  ctx.save();
  // Clear & animated ambient background
  drawAmbientBackground(ctx, w, h, theme, globalTimeMs);

  // Scene enter transition (first 550ms)
  const enterT = easeOutCubic(sceneElapsedMs / 550);
  const transition = scene.transition || 'slide';

  ctx.save();
  if (enterT < 1) {
    if (transition === 'fade') {
      ctx.globalAlpha = enterT;
    } else if (transition === 'zoom') {
      const scale = 0.93 + 0.07 * enterT;
      ctx.globalAlpha = enterT;
      ctx.translate(w / 2, h / 2);
      ctx.scale(scale, scale);
      ctx.translate(-w / 2, -h / 2);
    } else if (transition === 'wipe') {
      ctx.beginPath();
      const clipW = w * enterT;
      ctx.rect(isRtl ? w - clipW : 0, 0, clipW, h);
      ctx.clip();
    } else {
      // slide
      const offsetX = (isRtl ? -1 : 1) * (1 - enterT) * 56;
      ctx.globalAlpha = Math.max(0.15, enterT);
      ctx.translate(offsetX, 0);
    }
  }

  const padX = isPortrait ? 48 : 74;
  const contentW = w - padX * 2;
  const align: CanvasTextAlign = isRtl ? 'right' : 'left';
  const anchorX = isRtl ? w - padX : padX;

  if (scene.kind === 'title') {
    // HERO TITLE COVER SLIDE
    const titleT = easeOutCubic((sceneElapsedMs - 60) / 500);
    const centerX = w / 2;
    const resolvedTitleVisual = inferVisualType(scene, project.subject);
    const showTitleVisual = resolvedTitleVisual !== 'none';
    const baseY = showTitleVisual
      ? (isPortrait ? h * 0.43 : h * 0.41)
      : (isPortrait ? h * 0.34 : h * 0.31);

    // Optional animated visual hero badge above the title
    if (showTitleVisual) {
      const vW = isPortrait ? 310 : 280;
      const vH = isPortrait ? 210 : 178;
      const vY = isPortrait ? h * 0.13 : h * 0.085;
      ctx.save();
      ctx.globalAlpha = Math.max(0.15, titleT);
      drawAnimatedVisualCard(
        ctx,
        centerX - vW / 2,
        vY,
        vW,
        vH,
        resolvedTitleVisual,
        globalTimeMs,
        theme,
        state.customVisualImage || null,
        undefined,
        isRtl
      );
      ctx.restore();
    }

    // Accent bar expanding from center
    const barW = (isPortrait ? 130 : 160) * titleT;
    ctx.fillStyle = theme.accent;
    roundRectPath(ctx, centerX - barW / 2, baseY - 58, barW, 7, 4);
    ctx.fill();

    // Kicker text
    ctx.font = `700 ${isPortrait ? 24 : 22}px Cairo, sans-serif`;
    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    const kicker = [scene.badge || (isRtl ? 'درس تعليمي تفاعلي' : 'Interactive Lesson'), project.subject, project.grade]
      .filter(Boolean)
      .join('  ·  ');
    ctx.fillText(kicker, centerX, baseY - 24);

    // Big Main Headline
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, titleT);
    ctx.translate(0, (1 - titleT) * 20);
    ctx.font = `900 ${isPortrait ? 50 : 58}px Cairo, sans-serif`;
    ctx.fillStyle = theme.textPrimary;
    const titleLines = wrapTextLines(ctx, scene.title || project.title, contentW * 0.94, 3);
    const tLineH = isPortrait ? 68 : 76;
    drawTextBlock(ctx, titleLines, centerX, baseY + 38, tLineH, 'center', isRtl);

    // Subtitle
    const afterTitleY = baseY + 38 + titleLines.length * tLineH + 10;
    if (scene.subtitle || project.subtitle) {
      ctx.font = `600 ${isPortrait ? 26 : 25}px Cairo, sans-serif`;
      ctx.fillStyle = theme.textSecondary;
      const subLines = wrapTextLines(
        ctx,
        scene.subtitle || project.subtitle,
        contentW * 0.86,
        2
      );
      drawTextBlock(ctx, subLines, centerX, afterTitleY, isPortrait ? 38 : 36, 'center', isRtl);
    }
    ctx.restore();

    // Clean teacher card at bottom center
    const cardY = isPortrait ? h * 0.77 : h * 0.77;
    const cardW = isPortrait ? contentW * 0.86 : 480;
    const cardH = isPortrait ? 100 : 80;
    roundRectPath(ctx, centerX - cardW / 2, cardY, cardW, cardH, 20);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `800 ${isPortrait ? 25 : 23}px Cairo, sans-serif`;
    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = 'center';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.fillText(project.teacherName || 'مستر محمد هشام', centerX, cardY + cardH * 0.38);

    ctx.font = `600 ${isPortrait ? 19 : 16}px Cairo, sans-serif`;
    ctx.fillStyle = theme.textMuted;
    const countLabel = isRtl
      ? [
          project.placeName?.trim(),
          `${state.totalScenes} مشاهد متحركة`,
          project.term,
        ]
          .filter(Boolean)
          .join('  ·  ')
      : [
          project.placeName?.trim(),
          `${state.totalScenes} animated scenes`,
          project.term,
        ]
          .filter(Boolean)
          .join('  ·  ');
    ctx.fillText(countLabel, centerX, cardY + cardH * 0.72);
  } else {
    // STANDARD MOTION CONTENT SLIDES
    let cursorY = isPortrait ? 132 : 108;

    // Scene label kicker
    ctx.font = `800 ${isPortrait ? 22 : 19}px Cairo, sans-serif`;
    ctx.fillStyle = theme.accent;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    const badgeLabel =
      scene.badge ||
      (scene.kind === 'formula'
        ? isRtl ? 'القانون الأساسي' : 'Core Formula'
        : scene.kind === 'example'
        ? isRtl ? 'مثال محلول' : 'Worked Example'
        : scene.kind === 'quiz'
        ? isRtl ? 'سؤال سريع' : 'Quick Check'
        : scene.kind === 'comparison'
        ? isRtl ? 'مقارنة منظمة' : 'Comparison'
        : scene.kind === 'steps'
        ? isRtl ? 'خطوات متسلسلة' : 'Step by Step'
        : scene.kind === 'objectives'
        ? isRtl ? 'أهداف الدرس' : 'Learning Objectives'
        : scene.kind === 'recap'
        ? isRtl ? 'خلاصة الدرس' : 'Key Takeaways'
        : isRtl ? 'المفهوم الأساسي' : 'Key Concept');

    ctx.fillText(badgeLabel, anchorX, cursorY);
    cursorY += isPortrait ? 38 : 34;

    // Animated Scene Title
    const titleT = easeOutCubic((sceneElapsedMs - 50) / 420);
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, titleT);
    ctx.font = `900 ${isPortrait ? 40 : 42}px Cairo, sans-serif`;
    ctx.fillStyle = theme.textPrimary;
    const tLines = wrapTextLines(ctx, scene.title, contentW, 2);
    const tLH = isPortrait ? 56 : 56;
    drawTextBlock(ctx, tLines, anchorX, cursorY + 20, tLH, align, isRtl);
    cursorY += tLines.length * tLH + 14;

    // Animated expanding accent underline
    const lineW = (isPortrait ? 130 : 150) * titleT;
    ctx.fillStyle = theme.accent;
    roundRectPath(
      ctx,
      isRtl ? anchorX - lineW : anchorX,
      cursorY - 8,
      lineW,
      5,
      3
    );
    ctx.fill();
    cursorY += isPortrait ? 22 : 18;

    // Optional subtitle
    if (scene.subtitle) {
      ctx.font = `600 ${isPortrait ? 23 : 21}px Cairo, sans-serif`;
      ctx.fillStyle = theme.textSecondary;
      const subLines = wrapTextLines(ctx, scene.subtitle, contentW, 2);
      drawTextBlock(ctx, subLines, anchorX, cursorY + 8, isPortrait ? 34 : 30, align, isRtl);
      cursorY += subLines.length * (isPortrait ? 34 : 30) + 18;
    }
    ctx.restore();

    const maxBottomY = h - (isPortrait ? 86 : 74);

    // Formula Spotlight Card (if formula exists)
    if (scene.formula) {
      const fBoxH = scene.formulaNote ? (isPortrait ? 150 : 126) : isPortrait ? 112 : 96;
      const fT = easeOutCubic((sceneElapsedMs - 140) / 450);
      ctx.save();
      ctx.globalAlpha = Math.max(0.1, fT);
      roundRectPath(ctx, padX, cursorY, contentW, fBoxH, 20);
      ctx.fillStyle = theme.surfaceStrong;
      ctx.fill();
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.font = `800 ${isPortrait ? 38 : 40}px Cairo, "IBM Plex Mono", sans-serif`;
      ctx.fillStyle = theme.textPrimary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      const fLines = wrapTextLines(ctx, scene.formula, contentW - 56, 2);
      const fy = scene.formulaNote ? cursorY + fBoxH * 0.37 : cursorY + fBoxH * 0.5;
      fLines.forEach((fl, fi) => {
        ctx.fillText(fl, w / 2, fy + fi * 44 - ((fLines.length - 1) * 22));
      });

      if (scene.formulaNote) {
        ctx.font = `600 ${isPortrait ? 20 : 19}px Cairo, sans-serif`;
        ctx.fillStyle = theme.textSecondary;
        ctx.direction = isRtl ? 'rtl' : 'ltr';
        const noteLines = wrapTextLines(ctx, scene.formulaNote, contentW - 56, 1);
        ctx.fillText(noteLines[0] || '', w / 2, cursorY + fBoxH * 0.78);
      }
      ctx.restore();
      cursorY += fBoxH + 22;
    }

    // COMPARISON 2-COLUMN LAYOUT
    if (scene.kind === 'comparison' && scene.comparison) {
      const comp = scene.comparison;
      const gap = 24;
      const cols = isPortrait ? 1 : 2;
      const colW = cols === 2 ? (contentW - gap) / 2 : contentW;
      const availH = maxBottomY - cursorY - 12;
      const colH = cols === 2 ? Math.min(availH, 390) : Math.min((availH - gap) / 2, 340);

      const sides = [
        { title: comp.leftTitle, items: comp.leftItems, color: theme.accent, x: isRtl ? padX + colW + gap : padX, y: cursorY },
        {
          title: comp.rightTitle,
          items: comp.rightItems,
          color: theme.secondary,
          x: cols === 2 ? (isRtl ? padX : padX + colW + gap) : padX,
          y: cols === 2 ? cursorY : cursorY + colH + gap,
        },
      ];

      for (const side of sides) {
        roundRectPath(ctx, side.x, side.y, colW, colH, 20);
        ctx.fillStyle = theme.surface;
        ctx.fill();
        ctx.strokeStyle = theme.surfaceBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Top accent bar inside column card
        ctx.fillStyle = side.color;
        roundRectPath(ctx, side.x + 20, side.y + 18, colW - 40, 5, 3);
        ctx.fill();

        // Column Title
        ctx.font = `800 ${isPortrait ? 26 : 25}px Cairo, sans-serif`;
        ctx.fillStyle = side.color;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.direction = isRtl ? 'rtl' : 'ltr';
        ctx.fillText(side.title, isRtl ? side.x + colW - 26 : side.x + 26, side.y + 52);

        let iy = side.y + 92;
        const itemStep = Math.min(68, (colH - 108) / Math.max(1, side.items.length));
        side.items.forEach((item, idx) => {
          const isVisible = idx < revealedCount;
          if (!isVisible) return;
          ctx.font = `600 ${isPortrait ? 22 : 21}px Cairo, sans-serif`;
          ctx.fillStyle = theme.textPrimary;
          const lines = wrapTextLines(ctx, `•  ${item}`, colW - 52, 2);
          drawTextBlock(
            ctx,
            lines,
            isRtl ? side.x + colW - 26 : side.x + 26,
            iy,
            isPortrait ? 30 : 28,
            align,
            isRtl
          );
          iy += Math.max(itemStep, lines.length * 29 + 12);
        });
      }
    } else {
      // BULLETS / STEPS / CONCEPTS / QUIZ / EXAMPLE / RECAP
      // Optional animated educational illustration card (split layout in 16:9, compact top card in 9:16)
      const resolvedVisual = inferVisualType(scene, project.subject);
      const showVisualCard = resolvedVisual !== 'none';
      const hasAnswer = Boolean(scene.answerText && (scene.kind === 'quiz' || scene.kind === 'example'));
      const answerReserve = hasAnswer ? (isPortrait ? 124 : 102) : 0;
      const calloutReserve = scene.callout && !hasAnswer ? 56 : 0;

      let colX = padX;
      let colW = contentW;
      let colAnchorX = anchorX;
      let listStartY = cursorY;

      if (showVisualCard) {
        const vEnterT = easeOutCubic((sceneElapsedMs - 120) / 480);
        if (isPortrait) {
          // Stacked top visual banner in 9:16 portrait video
          const vH = scene.formula ? 210 : 252;
          ctx.save();
          ctx.globalAlpha = Math.max(0.15, vEnterT);
          ctx.translate(0, (1 - vEnterT) * 14);
          drawAnimatedVisualCard(
            ctx,
            padX,
            cursorY,
            contentW,
            vH,
            resolvedVisual,
            globalTimeMs,
            theme,
            state.customVisualImage || null,
            scene.visualCaption,
            isRtl
          );
          ctx.restore();
          listStartY = cursorY + vH + 20;
        } else {
          // Side-by-side split layout in 16:9 landscape video
          const splitGap = 28;
          const visualW = Math.round(contentW * 0.37);
          colW = contentW - visualW - splitGap;
          colX = isRtl ? padX + visualW + splitGap : padX;
          colAnchorX = isRtl ? colX + colW : colX;
          const visualX = isRtl ? padX : padX + colW + splitGap;
          const visualH = Math.max(200, Math.min(390, maxBottomY - cursorY - 12));
          const visualY = cursorY + Math.max(0, (maxBottomY - cursorY - 12 - visualH) * 0.35);

          ctx.save();
          ctx.globalAlpha = Math.max(0.15, vEnterT);
          ctx.translate((isRtl ? -1 : 1) * (1 - vEnterT) * 20, 0);
          drawAnimatedVisualCard(
            ctx,
            visualX,
            visualY,
            visualW,
            visualH,
            resolvedVisual,
            globalTimeMs,
            theme,
            state.customVisualImage || null,
            scene.visualCaption,
            isRtl
          );
          ctx.restore();
        }
      }

      const bullets = scene.bullets || [];
      const availH = Math.max(120, maxBottomY - listStartY - answerReserve - calloutReserve);
      const count = Math.max(1, bullets.length);
      const rowGap = isPortrait ? 14 : 13;
      const cardH = Math.min(isPortrait ? 104 : 84, (availH - rowGap * (count - 1)) / count);

      // Step timeline vertical connector line
      if (scene.kind === 'steps' && bullets.length > 1) {
        const lineX = isRtl ? colAnchorX - 24 : colAnchorX + 24;
        ctx.save();
        ctx.strokeStyle = theme.accentSoft;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lineX, listStartY + cardH / 2);
        ctx.lineTo(lineX, listStartY + (count - 1) * (cardH + rowGap) + cardH / 2);
        ctx.stroke();
        ctx.restore();
      }

      bullets.forEach((bullet, idx) => {
        const visible = idx < revealedCount;
        if (!visible) return;
        const rowY = listStartY + idx * (cardH + rowGap);

        ctx.save();
        roundRectPath(ctx, colX, rowY, colW, cardH, 16);
        ctx.fillStyle = theme.surface;
        ctx.fill();
        ctx.strokeStyle = theme.surfaceBorder;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Numbered/icon indicator circle
        const badgeR = isPortrait ? 19 : 18;
        const badgeCx = isRtl ? colX + colW - 32 : colX + 32;
        const badgeCy = rowY + cardH / 2;
        ctx.beginPath();
        ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
        ctx.fillStyle = theme.accent;
        ctx.fill();

        ctx.font = `900 ${isPortrait ? 18 : 17}px Cairo, sans-serif`;
        ctx.fillStyle = theme.accentText;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        const marker = scene.kind === 'recap' || scene.kind === 'objectives' ? '✓' : String(idx + 1);
        ctx.fillText(marker, badgeCx, badgeCy + 1);

        // Bullet text
        const textFont = showVisualCard ? (isPortrait ? 22 : 21) : (isPortrait ? 25 : 24);
        ctx.font = `700 ${textFont}px Cairo, sans-serif`;
        ctx.fillStyle = theme.textPrimary;
        ctx.textBaseline = 'middle';
        const textW = colW - 86;
        const bLines = wrapTextLines(ctx, bullet, textW, 2);
        const bLH = showVisualCard ? (isPortrait ? 30 : 28) : (isPortrait ? 34 : 31);
        const startTextY = badgeCy - ((bLines.length - 1) * bLH) / 2;
        const textX = isRtl ? colX + colW - 64 : colX + 64;
        drawTextBlock(ctx, bLines, textX, startTextY, bLH, align, isRtl);
        ctx.restore();
      });

      const afterBulletsY = listStartY + bullets.length * (cardH + rowGap) + 6;

      // Revealed Answer Box (for quiz or worked example)
      if (hasAnswer && showAnswer && scene.answerText) {
        const aH = isPortrait ? 96 : 82;
        const aY = Math.min(afterBulletsY, maxBottomY - aH - 6);
        roundRectPath(ctx, colX, aY, colW, aH, 18);
        ctx.fillStyle = theme.answerBg;
        ctx.fill();
        ctx.strokeStyle = theme.answerBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = `800 ${showVisualCard ? 21 : isPortrait ? 24 : 23}px Cairo, sans-serif`;
        ctx.fillStyle = theme.answerText;
        ctx.textBaseline = 'middle';
        const labelPrefix =
          scene.kind === 'quiz'
            ? isRtl ? 'الإجابة الصحيحة: ' : 'Answer: '
            : isRtl ? 'الناتج النهائي: ' : 'Final Answer: ';
        const aLines = wrapTextLines(ctx, `${labelPrefix}${scene.answerText}`, colW - 44, 2);
        drawTextBlock(
          ctx,
          aLines,
          colAnchorX + (isRtl ? -22 : 22),
          aY + aH / 2 - ((aLines.length - 1) * 14),
          29,
          align,
          isRtl
        );
      } else if (hasAnswer && !showAnswer && scene.kind === 'quiz') {
        const hintY = Math.min(afterBulletsY + 12, maxBottomY - 46);
        ctx.font = `700 ${isPortrait ? 19 : 18}px Cairo, sans-serif`;
        ctx.fillStyle = theme.textMuted;
        ctx.textAlign = 'center';
        ctx.direction = isRtl ? 'rtl' : 'ltr';
        ctx.fillText(
          isRtl ? 'اضغط التالي لإظهار الإجابة الصحيحة' : 'Press Next to reveal the answer',
          colX + colW / 2,
          hintY
        );
      } else if (scene.callout) {
        const cY = Math.min(afterBulletsY + 10, maxBottomY - 36);
        ctx.font = `700 ${showVisualCard ? 18 : isPortrait ? 20 : 19}px Cairo, sans-serif`;
        ctx.fillStyle = theme.secondary;
        ctx.textAlign = align;
        ctx.direction = isRtl ? 'rtl' : 'ltr';
        const cLines = wrapTextLines(ctx, `★  ${scene.callout}`, colW, 1);
        ctx.fillText(cLines[0] || '', colAnchorX, cY);
      }
    }
  }

  ctx.restore(); // end transition transform

  // Persistent chrome (logo, footer, progress bar)
  drawTopChrome(ctx, w, h, state, theme, isRtl, isPortrait);

  // Optional bottom caption/subtitle bar (syncs with scene speakerNotes)
  if (project.showSubtitles && scene.kind !== 'title') {
    drawSubtitleBar(ctx, w, h, scene, theme, isRtl, isPortrait, Boolean(state.webcamVideo));
  }

  // Webcam PiP bubble (drawn under annotations so teacher can even point around it cleanly)
  if (state.webcamVideo) {
    drawWebcamBubble(ctx, w, h, isPortrait, state.webcamVideo, state.webcamCorner, theme);
  }

  // Live drawing strokes + laser pointer
  drawAnnotationLayer(ctx, w, h, state.strokes, state.activeStroke, state.laserTrail);

  ctx.restore();
}

export function buildVideoProjectFromSummary(
  summary: LessonSummaryData,
  teacherName?: string
): Omit<LessonVideoProject, 'id' | 'createdAt' | 'updatedAt'> {
  const scenes: LessonVideoScene[] = [];
  const makeId = (idx: number) => `sc_sum_${Date.now()}_${idx}`;
  const isEn = summary.language === 'en';

  // 1. Cover title scene
  scenes.push({
    id: makeId(scenes.length),
    number: scenes.length + 1,
    kind: 'title',
    badge: isEn ? 'Lesson Video' : 'فيديو شرح الدرس',
    title: summary.title,
    subtitle: summary.subtitle || summary.executiveSummary.slice(0, 90),
    bullets: [],
    speakerNotes: isEn
      ? `Welcome students! Today we will explore ${summary.title}. ${summary.executiveSummary}`
      : `أهلاً بكم طلابي الأعزاء! سنشرح اليوم درس «${summary.title}» بطريقة مبسطة ومنظمة. ${summary.executiveSummary}`,
    durationSec: 8,
    transition: 'fade',
  });

  // 2. Objectives
  if (summary.objectives && summary.objectives.length > 0) {
    scenes.push({
      id: makeId(scenes.length),
      number: scenes.length + 1,
      kind: 'objectives',
      badge: isEn ? 'Learning Objectives' : 'أهداف الدرس',
      title: isEn ? 'What You Will Master Today' : 'ماذا سنتعلّم في هذا الدرس؟',
      bullets: summary.objectives.slice(0, 4),
      speakerNotes: isEn
        ? `By the end of this lesson, you will be able to: ${summary.objectives.slice(0, 4).join('. ')}.`
        : `في نهاية هذا الفيديو ستكون قادراً على فهم وتطبيق النقاط التالية: ${summary.objectives.slice(0, 4).join('، ')}.`,
      durationSec: 9,
      transition: 'slide',
    });
  }

  // 3. Key Sections
  (summary.sections || []).slice(0, 5).forEach((sec, sIdx) => {
    scenes.push({
      id: makeId(scenes.length),
      number: scenes.length + 1,
      kind: 'concepts',
      badge: isEn ? `Part ${sec.number}` : `المحور ${sec.number}`,
      title: sec.title,
      subtitle: sec.coreIdea?.slice(0, 95),
      bullets: (sec.keyPoints || []).slice(0, 4),
      callout: sec.callout?.body?.slice(0, 85),
      speakerNotes: [sec.coreIdea, ...(sec.paragraphs || []).slice(0, 1)].filter(Boolean).join(' '),
      durationSec: 11,
      transition: sIdx % 2 === 0 ? 'slide' : 'wipe',
    });
  });

  // 4. Formulas
  (summary.formulas || []).slice(0, 2).forEach((f) => {
    scenes.push({
      id: makeId(scenes.length),
      number: scenes.length + 1,
      kind: 'formula',
      badge: isEn ? 'Key Law' : 'قانون وقاعدة',
      title: f.name,
      formula: f.expression,
      formulaNote: f.variables || f.whenToUse,
      bullets: [f.whenToUse, f.tip].filter(Boolean) as string[],
      speakerNotes: isEn
        ? `Let us focus on ${f.name}: ${f.expression}. Use it when: ${f.whenToUse}.`
        : `نركّز هنا على قاعدة ${f.name}. نستخدمها عندما: ${f.whenToUse}. ${f.tip || ''}`,
      durationSec: 10,
      transition: 'zoom',
    });
  });

  // 5. Worked example
  (summary.workedExamples || []).slice(0, 2).forEach((ex) => {
    scenes.push({
      id: makeId(scenes.length),
      number: scenes.length + 1,
      kind: 'example',
      badge: isEn ? `Example ${ex.number}` : `مثال محلول ${ex.number}`,
      title: ex.title,
      subtitle: ex.problem?.slice(0, 100),
      bullets: (ex.steps || []).slice(0, 4),
      answerText: ex.finalAnswer,
      speakerNotes: isEn
        ? `Let us solve: ${ex.problem}. Follow the steps carefully to reach ${ex.finalAnswer}.`
        : `لنحل معاً هذا المثال خطوة بخطوة: ${ex.problem}. وفي النهاية نحصل على الناتج ${ex.finalAnswer}.`,
      durationSec: 13,
      transition: 'slide',
    });
  });

  // 6. Quick quiz
  const q = summary.practiceQuestions?.[0];
  if (q) {
    scenes.push({
      id: makeId(scenes.length),
      number: scenes.length + 1,
      kind: 'quiz',
      badge: isEn ? 'Quick Check' : 'سؤال سريع',
      title: q.question.slice(0, 95),
      bullets: q.options && q.options.length > 0 ? q.options.slice(0, 4) : [],
      answerText: q.correctAnswer,
      speakerNotes: isEn
        ? `Pause for a moment and try answering: ${q.question}. The right answer is ${q.correctAnswer}. ${q.explanation}`
        : `حاول الإجابة عن هذا السؤال قبل عرض الحل. الإجابة الصحيحة هي: ${q.correctAnswer}. ${q.explanation}`,
      durationSec: 10,
      transition: 'fade',
    });
  }

  // 7. Recap
  scenes.push({
    id: makeId(scenes.length),
    number: scenes.length + 1,
    kind: 'recap',
    badge: isEn ? 'Lesson Recap' : 'خلاصة الدرس',
    title: isEn ? 'Remember These Key Points' : 'أهم النقاط التي يجب تذكّرها',
    bullets: (summary.quickRecap || summary.objectives || []).slice(0, 4),
    callout: isEn ? 'Great work! Practice these points before the exam.' : 'بالتوفيق في دراستك — راجع هذه النقاط قبل الاختبار!',
    speakerNotes: isEn
      ? `To wrap up, keep these main points in mind as you practice.`
      : `في ختام شرحنا اليوم، تذكّر دائماً هذه النقاط الأساسية عند المراجعة وحل التدريبات.`,
    durationSec: 9,
    transition: 'zoom',
  });

  const resolvedLogoChoice: LessonLogoChoice = summary.logoChoice || (summary.showLogo === false ? 'none' : 'institute');

  return {
    title: summary.title,
    subtitle: summary.subtitle || '',
    subject: summary.subject,
    grade: summary.grade,
    term: summary.term || '',
    teacherName: teacherName || summary.teacherName || 'مستر محمد هشام',
    language: summary.language || 'ar',
    themeId: 'navy_gold',
    aspectRatio: '16:9',
    showLogo: resolvedLogoChoice !== 'none',
    logoChoice: resolvedLogoChoice,
    logoPosition: summary.logoPosition || 'auto',
    customLogoDataUrl: summary.customLogoDataUrl,
    sourceFileNames: summary.sourceFileNames || [],
    scenes,
  };
}
