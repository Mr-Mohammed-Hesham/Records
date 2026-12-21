import type { LessonVideoScene, LessonVideoVisualType } from '../types';
import type { VideoThemePalette } from './lessonVideoRenderer';

export interface VisualTypeOption {
  value: LessonVideoVisualType;
  ar: string;
  en: string;
}

export const VISUAL_TYPE_OPTIONS: VisualTypeOption[] = [
  { value: 'auto', ar: 'تلقائي (عند التطابق الدقيق فقط)', en: 'Auto (exact match only)' },
  { value: 'none', ar: 'بدون رسم متحرك (نص فقط)', en: 'None (clean text only)' },
  { value: 'atom', ar: 'نموذج ذري وإلكترونات', en: 'Atom & Electrons' },
  { value: 'circuit', ar: 'دائرة كهربائية وتيار', en: 'Electric Circuit' },
  { value: 'wave', ar: 'موجة وتردد متحرك', en: 'Animated Wave' },
  { value: 'graph', ar: 'دالة ومنحنى بياني', en: 'Function Graph' },
  { value: 'forces', ar: 'قوى ومتجهات حركة', en: 'Force Vectors' },
  { value: 'orbit', ar: 'حركة دائرية ومدارات', en: 'Solar / Orbit' },
  { value: 'dna', ar: 'حمض نووي (DNA)', en: 'DNA Helix' },
  { value: 'beaker', ar: 'تفاعل كيميائي وفقاعات', en: 'Chemistry Beaker' },
  { value: 'geometry', ar: 'مثلث وزوايا هندسية', en: 'Geometry Triangle' },
  { value: 'chart', ar: 'أعمدة بيانية متصاعدة', en: 'Animated Bar Chart' },
  { value: 'timeline', ar: 'خط زمني وتتابع', en: 'Timeline Flow' },
  { value: 'globe', ar: 'كرة أرضية دوّارة', en: 'Rotating Globe' },
  { value: 'magnet', ar: 'مجال مغناطيسي', en: 'Magnetic Field' },
  { value: 'lightbulb', ar: 'فكرة ومفهوم مضيء', en: 'Idea / Concept' },
  { value: 'brain', ar: 'شبكة تعلم وربط', en: 'Neural / Mind Map' },
  { value: 'custom', ar: 'صورة مخصصة من جهازك', en: 'Custom Image' },
];

const NON_DIAGRAM_SUBJECT_RE =
  /لغة عربية|اللغة العربية|عربي|نحو|صرف|بلاغة|أدب|نصوص|إملاء|قراءة|تعبير|قرآن|تفسير|حديث|فقه|سيرة|توحيد|تربية إسلامية|تربية دينية|دين|مسيحي|إنجليزي|انجليزي|اللغة الإنجليزية|فرنسي|ألماني|إسباني|فلسفة|منطق|علم نفس|علم اجتماع|english|grammar|literature|poetry|vocab|vocabulary|reading|writing|essay|spelling|french|spanish|german|arabic|religion|islamic|quran|philosophy|psychology|sociology/i;

const HISTORY_GEO_SUBJECT_RE =
  /تاريخ|جغراف|دراسات اجتماعية|حاضر|history|geography|social studies/i;

export function inferVisualType(
  scene: LessonVideoScene,
  subject = ''
): Exclude<LessonVideoVisualType, 'auto'> {
  // Always honor an explicit teacher/model choice other than 'auto'
  if (scene.visualType && scene.visualType !== 'auto') {
    if (scene.visualType === 'custom' && !scene.visualImageDataUrl) {
      return 'none';
    }
    return scene.visualType;
  }

  // Custom uploaded image always shows
  if (scene.visualImageDataUrl) return 'custom';

  // Keep comparison, objectives, and recap slides clean without decorative filler
  if (
    scene.kind === 'comparison' ||
    scene.kind === 'objectives' ||
    scene.kind === 'recap'
  ) {
    return 'none';
  }

  const subjectText = (subject || '').trim().toLowerCase();
  const isNonDiagramSubject = NON_DIAGRAM_SUBJECT_RE.test(subjectText);

  // For language, literature, religion, philosophy, etc., never auto-insert scientific/math drawings
  if (isNonDiagramSubject) {
    return 'none';
  }

  // Match strictly against the scene's own content (title, subtitle, formula, bullets, answerText)
  // so unrelated slides inside a science/math deck stay clean instead of showing mismatched drawings.
  const sceneText = [
    scene.title,
    scene.subtitle || '',
    scene.formula || '',
    (scene.bullets || []).join(' '),
    scene.answerText || '',
  ]
    .join(' ')
    .toLowerCase();

  if (sceneText.trim().length < 4) return 'none';

  const isHistoryOrGeo = HISTORY_GEO_SUBJECT_RE.test(subjectText);

  // Strict domain-specific matching (no vague generic keywords or fallbacks)
  const rules: Array<{
    type: Exclude<LessonVideoVisualType, 'auto' | 'none' | 'custom'>;
    allowInHistoryGeo?: boolean;
    patterns: RegExp[];
  }> = [
    {
      type: 'circuit',
      patterns: [
        /دائرة كهربائية|دوائر كهربائية|شدة التيار|فرق الجهد|مقاومة كهربائية|قانون أوم|كيرشوف|مكثف كهربائي|بطارية|توصيل على التوالي|توصيل على التوازي/i,
        /\b(electric circuit|ohm'?s law|kirchhoff|resistor|voltage|ammeter|voltmeter|capacitance|capacitor|series circuit|parallel circuit|i\s*=\s*v\s*\/\s*r|v\s*=\s*i\s*[·*×]?\s*r)\b/i,
      ],
    },
    {
      type: 'magnet',
      patterns: [
        /مجال مغناطيسي|الفيض المغناطيسي|حث كهرومغناطيسي|ملف لولبي|قاعدة فاراداي|قوة لورنتز|قطب شمالي|قطب جنوبي/i,
        /\b(magnetic field|magnetic flux|electromagnetic induction|solenoid|faraday'?s law|lorentz force|north pole|south pole)\b/i,
      ],
    },
    {
      type: 'atom',
      patterns: [
        /نموذج ذري|تركيب الذرة|الذرة|الإلكترون|إلكترونات|بروتون|نيوترون|مدارات طاقة|مستويات الطاقة|العدد الذري|التوزيع الإلكتروني/i,
        /\b(atomic model|atomic structure|electron cloud|proton|neutron|nucleus|atomic number|orbital|bohr model|quantum number)\b/i,
      ],
    },
    {
      type: 'dna',
      patterns: [
        /حمض نووي|الحمض النووي|شريط dna|اللولب المزدوج|كروموسوم|الشفرة الوراثية|تضاعف dna|الهندسة الوراثية/i,
        /\b(dna|double helix|chromosome|nucleotide|rna|genetic code|base pair|adenine|guanine|cytosine|thymine)\b/i,
      ],
    },
    {
      type: 'beaker',
      patterns: [
        /تفاعل كيميائي|تفاعلات كيميائية|معادلة كيميائية|محلول حمضي|محلول قاعدي|أحماض وقواعد|معايرة|درجة الحموضة|رقم هيدروجيني|مذيب ومذاب|دورق|تصاعد غاز/i,
        /\b(chemical reaction|chemical equation|acid[- ]base|titration|ph scale|molarity|beaker|flask|precipitate|exothermic|endothermic|solute|solvent)\b/i,
      ],
    },
    {
      type: 'wave',
      patterns: [
        /موجة مستعرضة|موجة طولية|الطول الموجي|سعة الموجة|تردد الموجة|موجات صوتية|موجات ضوئية|تداخل الموجات|حيود|انكسار الضوء|انعكاس الضوء|حركة توافقية/i,
        /\b(wavelength|wave frequency|transverse wave|longitudinal wave|amplitude|sound wave|light wave|electromagnetic wave|interference|diffraction|sine wave|harmonic motion)\b/i,
      ],
    },
    {
      type: 'orbit',
      patterns: [
        /مدار الكوكب|حركة الكواكب|المجموعة الشمسية|النظام الشمسي|قانون الجذب العام|جاذبية كونية|أقمار صناعية|كيبلر|حركة دائرية منتظمة/i,
        /\b(solar system|planetary orbit|orbital velocity|kepler'?s law|satellite orbit|centripetal force|universal gravitation|uniform circular motion)\b/i,
      ],
    },
    {
      type: 'forces',
      patterns: [
        /محصلة القوى|قانون نيوتن|قوة الاحتكاك|قوة الشد|تحليل القوى|متجه القوة|قوى متوازنة|مخطط الجسم الحر|رد الفعل|كمية الحركة/i,
        /\b(newton'?s (first|second|third|law)|net force|free[- ]body diagram|friction force|tension force|force vector|normal force|f\s*=\s*m\s*[·*×]?\s*a)\b/i,
      ],
    },
    {
      type: 'geometry',
      patterns: [
        /مثلث قائم|نظرية فيثاغورس|الوتر|مجموع زوايا المثلث|مثلث متساوي|زاوية قائمة|زاوية حادة|زاوية منفرجة|جيب الزاوية|جيب التمام|مساحة المثلث|حساب الزوايا/i,
        /\b(pythagorean|right triangle|hypotenuse|acute angle|obtuse angle|area of a triangle|sine rule|cosine rule|interior angles|trigonometry|triangle)\b/i,
      ],
    },
    {
      type: 'graph',
      patterns: [
        /تمثيل بياني|رسم بياني للدالة|الدالة الخطية|الدالة التربيعية|ميل المستقيم|نقطة التقاطع|المحور السيني|المحور الصادي|منحنى الدالة|المشتقة الأولى|التكامل المحدد/i,
        /\b(coordinate plane|x[- ]axis|y[- ]axis|linear function|quadratic function|parabola|slope[- ]intercept|y\s*=\s*mx|graph the function|derivative curve|cartesian)\b/i,
      ],
    },
    {
      type: 'chart',
      allowInHistoryGeo: true,
      patterns: [
        /رسم بياني بالأعمدة|الأعمدة البيانية|توزيع تكراري|مدرج تكراري|مقارنة إحصائية|النسب المئوية للبيانات|متوسط حسابي للبيانات|معدل النمو/i,
        /\b(bar chart|histogram|frequency distribution|data comparison|statistical distribution|growth rate|bar graph)\b/i,
      ],
    },
    {
      type: 'globe',
      allowInHistoryGeo: true,
      patterns: [
        /خطوط الطول|دوائر العرض|خط الاستواء|الكرة الأرضية|القارات السبع|المحيطات الكبرى|الأقاليم المناخية|دوران الأرض|الغلاف الجوي|الموقع الجغرافي/i,
        /\b(latitude|longitude|equator|hemisphere|continents|major oceans|earth'?s rotation|climate zones|tectonic plates|world map)\b/i,
      ],
    },
    {
      type: 'timeline',
      allowInHistoryGeo: true,
      patterns: [
        /خط زمني|تسلسل زمني|تسلسل تاريخي|العصور التاريخية|عصور قديمة|عصور وسطى|ثورة \d{4}|معركة \d{4}|عام \d{3,4}\s*[مـهـ]?/i,
        /\b(timeline|chronological order|historical era|century|bc|ad|bce|ce|\b1[0-9]{3}\b|\b20[0-2][0-9]\b)\b/i,
      ],
    },
  ];

  // For timeline matches, require at least two historical year/era cues or explicit timeline phrasing
  // to avoid triggering on a random year mentioned once in passing.
  for (const rule of rules) {
    if (isHistoryOrGeo && !rule.allowInHistoryGeo) continue;
    const matched = rule.patterns.some((p) => p.test(sceneText));
    if (!matched) continue;

    if (rule.type === 'timeline') {
      const explicitTimeline = /خط زمني|تسلسل زمني|تسلسل تاريخي|timeline|chronological/i.test(sceneText);
      const yearHits = (sceneText.match(/\b(1[0-9]{3}|20[0-2][0-9])\b/g) || []).length;
      if (!explicitTimeline && yearHits < 2) continue;
    }

    return rule.type;
  }

  // No exact, genuinely relevant animated diagram found — keep the slide clean without filler visuals
  return 'none';
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawAnimatedVisualCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  visualType: Exclude<LessonVideoVisualType, 'auto' | 'none'>,
  timeMs: number,
  theme: VideoThemePalette,
  customImage: HTMLImageElement | null,
  caption?: string,
  isRtl = true
): void {
  const t = timeMs * 0.001; // seconds

  ctx.save();
  // Framed visual stage card
  roundRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.94)' : 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.strokeStyle = theme.surfaceBorder;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Subtle corner glow inside visual card
  const cx = x + w / 2;
  const captionH = caption ? 38 : 0;
  const innerH = h - captionH;
  const cy = y + innerH / 2;
  const radius = Math.min(w, innerH) * 0.36;

  ctx.save();
  roundRect(ctx, x + 2, y + 2, w - 4, innerH - 4, 20);
  ctx.clip();

  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius * 1.9);
  glow.addColorStop(0, theme.accentSoft);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, innerH);

  // Subtle dot grid inside illustration box
  ctx.fillStyle = theme.gridColor;
  for (let gx = x + 24; gx < x + w - 16; gx += 28) {
    for (let gy = y + 24; gy < y + innerH - 16; gy += 28) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (visualType === 'custom' && customImage && customImage.complete && customImage.naturalWidth > 0) {
    // Smooth Ken Burns animated pan & zoom for custom uploaded image
    const zoom = 1.04 + Math.sin(t * 0.55) * 0.045;
    const panX = Math.sin(t * 0.4) * (w * 0.02);
    const panY = Math.cos(t * 0.35) * (innerH * 0.015);
    const imgRatio = customImage.naturalWidth / Math.max(1, customImage.naturalHeight);
    const boxRatio = w / Math.max(1, innerH);
    let drawW = w;
    let drawH = innerH;
    if (imgRatio > boxRatio) {
      drawH = innerH;
      drawW = drawH * imgRatio;
    } else {
      drawW = w;
      drawH = drawW / imgRatio;
    }
    drawW *= zoom;
    drawH *= zoom;
    ctx.drawImage(
      customImage,
      cx - drawW / 2 + panX,
      cy - drawH / 2 + panY,
      drawW,
      drawH
    );
  } else {
    switch (visualType) {
      case 'atom':
        drawAtom(ctx, cx, cy, radius, t, theme);
        break;
      case 'circuit':
        drawCircuit(ctx, cx, cy, w * 0.72, innerH * 0.58, t, theme);
        break;
      case 'wave':
        drawWave(ctx, x + w * 0.09, cy, w * 0.82, innerH * 0.46, t, theme);
        break;
      case 'graph':
        drawGraph(ctx, cx, cy, w * 0.74, innerH * 0.68, t, theme);
        break;
      case 'forces':
        drawForces(ctx, cx, cy, radius, t, theme);
        break;
      case 'orbit':
        drawOrbit(ctx, cx, cy, radius, t, theme);
        break;
      case 'dna':
        drawDna(ctx, cx, cy, w * 0.34, innerH * 0.72, t, theme);
        break;
      case 'beaker':
        drawBeaker(ctx, cx, cy, radius, t, theme);
        break;
      case 'geometry':
        drawGeometry(ctx, cx, cy, radius, t, theme);
        break;
      case 'chart':
        drawChart(ctx, cx, cy, w * 0.72, innerH * 0.6, t, theme);
        break;
      case 'timeline':
        drawTimeline(ctx, cx, cy, w * 0.74, innerH * 0.5, t, theme, isRtl);
        break;
      case 'globe':
        drawGlobe(ctx, cx, cy, radius * 0.92, t, theme);
        break;
      case 'magnet':
        drawMagnet(ctx, cx, cy, radius, t, theme);
        break;
      case 'brain':
        drawBrain(ctx, cx, cy, radius, t, theme);
        break;
      case 'lightbulb':
      default:
        drawLightbulb(ctx, cx, cy, radius, t, theme);
        break;
    }
  }

  ctx.restore();

  if (caption) {
    ctx.font = '700 16px Cairo, sans-serif';
    ctx.fillStyle = theme.textMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.fillText(caption.slice(0, 48), cx, y + innerH + captionH / 2 - 2);
  }

  ctx.restore();
}

function drawAtom(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  const tilts = [0, Math.PI / 3, (2 * Math.PI) / 3];
  tilts.forEach((tilt, idx) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt + t * 0.12 * (idx % 2 === 0 ? 1 : -1));
    ctx.strokeStyle = idx === 0 ? theme.accent : theme.secondary;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Moving electron
    const ang = t * (1.9 + idx * 0.45) + idx * 2.1;
    const ex = Math.cos(ang) * r * 1.15;
    const ey = Math.sin(ang) * r * 0.42;
    ctx.globalAlpha = 1;
    ctx.fillStyle = idx === 0 ? theme.accent : theme.secondary;
    ctx.beginPath();
    ctx.arc(ex, ey, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2, ey - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Pulsing nucleus
  const pulse = 1 + Math.sin(t * 3) * 0.08;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.45;
  ctx.stroke();
}

function drawCircuit(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, bh: number, t: number, theme: VideoThemePalette) {
  const x0 = cx - bw / 2;
  const y0 = cy - bh / 2;
  const x1 = cx + bw / 2;
  const y1 = cy + bh / 2;

  ctx.save();
  ctx.strokeStyle = theme.textSecondary;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  roundRect(ctx, x0, y0, bw, bh, 18);
  ctx.stroke();

  // Animated charge dots traveling clockwise around the loop
  const perim = 2 * (bw + bh);
  const dotCount = 12;
  for (let i = 0; i < dotCount; i++) {
    const dist = ((i / dotCount) * perim + t * 90) % perim;
    let dx = x0;
    let dy = y0;
    if (dist < bw) {
      dx = x0 + dist;
      dy = y0;
    } else if (dist < bw + bh) {
      dx = x1;
      dy = y0 + (dist - bw);
    } else if (dist < 2 * bw + bh) {
      dx = x1 - (dist - bw - bh);
      dy = y1;
    } else {
      dx = x0;
      dy = y1 - (dist - 2 * bw - bh);
    }
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(dx, dy, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Resistor zigzag on top
  ctx.fillStyle = theme.isLight ? '#f8fafc' : theme.bgStart;
  ctx.fillRect(cx - 46, y0 - 16, 92, 32);
  ctx.strokeStyle = theme.secondary;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 44, y0);
  for (let i = 0; i < 6; i++) {
    ctx.lineTo(cx - 32 + i * 13, y0 + (i % 2 === 0 ? -13 : 13));
  }
  ctx.lineTo(cx + 44, y0);
  ctx.stroke();

  // Glowing bulb on bottom
  const glow = 0.55 + Math.sin(t * 4) * 0.25;
  ctx.fillStyle = theme.isLight ? '#f8fafc' : theme.bgStart;
  ctx.beginPath();
  ctx.arc(cx, y1, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.fillStyle = `rgba(250, 204, 21, ${glow})`;
  ctx.beginPath();
  ctx.arc(cx, y1, 14, 0, Math.PI * 2);
  ctx.fill();

  // Battery on left side
  ctx.fillStyle = theme.isLight ? '#f8fafc' : theme.bgStart;
  ctx.fillRect(x0 - 18, cy - 22, 36, 44);
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x0 - 20, cy - 8);
  ctx.lineTo(x0 + 20, cy - 8);
  ctx.stroke();
  ctx.strokeStyle = theme.textPrimary;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x0 - 10, cy + 8);
  ctx.lineTo(x0 + 10, cy + 8);
  ctx.stroke();

  ctx.restore();
}

function drawWave(ctx: CanvasRenderingContext2D, x: number, cy: number, w: number, amp: number, t: number, theme: VideoThemePalette) {
  ctx.save();
  // Baseline axis
  ctx.strokeStyle = theme.textMuted;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x, cy);
  ctx.lineTo(x + w, cy);
  ctx.stroke();
  ctx.setLineDash([]);

  // Primary animated sine wave
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const px = x + (i / 120) * w;
    const py = cy + Math.sin((i / 120) * Math.PI * 4 - t * 3.2) * (amp * 0.62);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Secondary phase harmonic wave
  ctx.strokeStyle = theme.secondary;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const px = x + (i / 120) * w;
    const py = cy + Math.cos((i / 120) * Math.PI * 4 - t * 2.1) * (amp * 0.34);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Floating oscillating particle riding wave
  const rideFrac = 0.5;
  const rx = x + w * rideFrac;
  const ry = cy + Math.sin(rideFrac * Math.PI * 4 - t * 3.2) * (amp * 0.62);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.secondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rx, cy);
  ctx.lineTo(rx, ry);
  ctx.stroke();
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(rx, ry, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGraph(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, bh: number, t: number, theme: VideoThemePalette) {
  const x0 = cx - bw / 2;
  const y0 = cy - bh / 2;
  ctx.save();
  // Axes
  ctx.strokeStyle = theme.textMuted;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x0, cy + bh * 0.32);
  ctx.lineTo(x0 + bw, cy + bh * 0.32);
  ctx.moveTo(x0 + 24, y0 + bh);
  ctx.lineTo(x0 + 24, y0);
  ctx.stroke();

  // Curve y = parabola + soft breathing
  const samples = 80;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const px = x0 + 24 + u * (bw - 32);
    const py = cy + bh * 0.32 - Math.pow(u, 1.45) * (bh * 0.72) + Math.sin(u * Math.PI * 2 + t * 1.4) * 14;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Moving tracker dot on the curve
  const u = (t * 0.25) % 1;
  const dotX = x0 + 24 + u * (bw - 32);
  const dotY = cy + bh * 0.32 - Math.pow(u, 1.45) * (bh * 0.72) + Math.sin(u * Math.PI * 2 + t * 1.4) * 14;
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = theme.secondary;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(dotX, cy + bh * 0.32);
  ctx.lineTo(dotX, dotY);
  ctx.lineTo(x0 + 24, dotY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = theme.secondary;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, width = 5) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const hl = 15;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - hl * Math.cos(ang - 0.5), y2 - hl * Math.sin(ang - 0.5));
  ctx.lineTo(x2 - hl * Math.cos(ang + 0.5), y2 - hl * Math.sin(ang + 0.5));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawForces(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  const bob = Math.sin(t * 2.4) * 8;
  const box = r * 0.62;
  roundRect(ctx, cx - box / 2 + bob * 0.5, cy - box / 2, box, box, 12);
  ctx.fillStyle = theme.surfaceStrong;
  ctx.fill();
  ctx.strokeStyle = theme.textPrimary;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = '800 22px Cairo, sans-serif';
  ctx.fillStyle = theme.textPrimary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'ltr';
  ctx.fillText('m', cx + bob * 0.5, cy);

  const pulse = Math.sin(t * 2.8) * 14;
  drawArrow(ctx, cx + box / 2 + bob * 0.5, cy, cx + r * 1.15 + pulse, cy, theme.accent, 5);
  drawArrow(ctx, cx - box / 2 + bob * 0.5, cy, cx - r * 0.95 + pulse * 0.4, cy, theme.secondary, 4.5);
  drawArrow(ctx, cx + bob * 0.5, cy - box / 2, cx + bob * 0.5, cy - r * 0.95, '#34d399', 4);
  drawArrow(ctx, cx + bob * 0.5, cy + box / 2, cx + bob * 0.5, cy + r * 0.95, '#f87171', 4);
}

function drawOrbit(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  // Glowing sun center
  const sunGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 0.45);
  sunGlow.addColorStop(0, '#fde047');
  sunGlow.addColorStop(0.5, theme.accent);
  sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
  ctx.fill();

  const rings = [0.62, 0.98];
  rings.forEach((mult, idx) => {
    const rr = r * mult;
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const ang = t * (idx === 0 ? 1.5 : 0.75) + idx * 2;
    const px = cx + Math.cos(ang) * rr;
    const py = cy + Math.sin(ang) * rr;
    ctx.fillStyle = idx === 0 ? theme.secondary : theme.accent;
    ctx.beginPath();
    ctx.arc(px, py, idx === 0 ? 9 : 13, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawDna(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, t: number, theme: VideoThemePalette) {
  const rungs = 12;
  const top = cy - h / 2;
  for (let i = 0; i < rungs; i++) {
    const frac = i / (rungs - 1);
    const py = top + frac * h;
    const phase = frac * Math.PI * 3 + t * 2.1;
    const x1 = cx + Math.sin(phase) * (w * 0.65);
    const x2 = cx - Math.sin(phase) * (w * 0.65);

    ctx.strokeStyle = theme.textMuted;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, py);
    ctx.lineTo(x2, py);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(x1, py, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.secondary;
    ctx.beginPath();
    ctx.arc(x2, py, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBeaker(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  const bw = r * 1.15;
  const bh = r * 1.35;
  const bx = cx - bw / 2;
  const by = cy - bh / 2;

  // Liquid fill animated wave
  ctx.save();
  roundRect(ctx, bx + 4, by + bh * 0.38, bw - 8, bh * 0.62 - 4, 14);
  ctx.clip();
  ctx.fillStyle = theme.secondary;
  ctx.globalAlpha = 0.36;
  ctx.beginPath();
  ctx.moveTo(bx, by + bh);
  for (let i = 0; i <= 24; i++) {
    const lx = bx + (i / 24) * bw;
    const ly = by + bh * 0.44 + Math.sin(i * 0.6 + t * 3.5) * 6;
    ctx.lineTo(lx, ly);
  }
  ctx.lineTo(bx + bw, by + bh);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Rising reaction bubbles
  for (let i = 0; i < 9; i++) {
    const life = (t * 0.6 + i * 0.14) % 1;
    const bxPos = cx + Math.sin(i * 2.3 + t * 2) * (bw * 0.28);
    const byPos = by + bh * 0.88 - life * (bh * 0.86);
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 1 - life * 0.85;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bxPos, byPos, 4 + (i % 3) * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Glass outline
  ctx.strokeStyle = theme.textPrimary;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(bx - 6, by);
  ctx.lineTo(bx, by + 10);
  ctx.lineTo(bx, by + bh - 16);
  ctx.quadraticCurveTo(bx, by + bh, bx + 16, by + bh);
  ctx.lineTo(bx + bw - 16, by + bh);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw, by + bh - 16);
  ctx.lineTo(bx + bw, by + 10);
  ctx.lineTo(bx + bw + 6, by);
  ctx.stroke();
}

function drawGeometry(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  const pulse = 1 + Math.sin(t * 2) * 0.04;
  const aX = cx - r * 0.82 * pulse;
  const aY = cy + r * 0.62 * pulse;
  const bX = cx + r * 0.82 * pulse;
  const bY = aY;
  const cX = aX;
  const cY = cy - r * 0.72 * pulse;

  ctx.fillStyle = theme.accentSoft;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(aX, aY);
  ctx.lineTo(bX, bY);
  ctx.lineTo(cX, cY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right angle marker
  ctx.strokeStyle = theme.secondary;
  ctx.lineWidth = 3;
  ctx.strokeRect(aX, aY - 22, 22, 22);

  // Corner labels
  ctx.font = '800 20px Cairo, sans-serif';
  ctx.fillStyle = theme.textPrimary;
  ctx.textAlign = 'center';
  ctx.direction = 'ltr';
  ctx.fillText('a', aX - 18, (aY + cY) / 2);
  ctx.fillText('b', (aX + bX) / 2, aY + 24);
  ctx.fillText('c', (bX + cX) / 2 + 16, (bY + cY) / 2 - 10);
}

function drawChart(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, bh: number, t: number, theme: VideoThemePalette) {
  const bars = [0.42, 0.72, 0.56, 0.9, 0.68];
  const gap = 14;
  const barW = (bw - gap * (bars.length - 1)) / bars.length;
  const baseY = cy + bh / 2;
  const startX = cx - bw / 2;

  ctx.strokeStyle = theme.textMuted;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(startX - 8, baseY);
  ctx.lineTo(startX + bw + 8, baseY);
  ctx.stroke();

  bars.forEach((hFrac, idx) => {
    const wave = Math.sin(t * 2 + idx * 0.9) * 0.08;
    const drawH = Math.max(18, (hFrac + wave) * bh * 0.88);
    const bx = startX + idx * (barW + gap);
    const by = baseY - drawH;
    roundRect(ctx, bx, by, barW, drawH, 8);
    ctx.fillStyle = idx % 2 === 0 ? theme.accent : theme.secondary;
    ctx.fill();
  });
}

function drawTimeline(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, _bh: number, t: number, theme: VideoThemePalette, isRtl: boolean) {
  const nodes = 4;
  const startX = cx - bw / 2;
  const activeFloat = ((t * 0.8) % nodes);

  ctx.strokeStyle = theme.surfaceBorder;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(startX, cy);
  ctx.lineTo(startX + bw, cy);
  ctx.stroke();

  for (let i = 0; i < nodes; i++) {
    const frac = i / (nodes - 1);
    const nx = isRtl ? startX + bw - frac * bw : startX + frac * bw;
    const isLit = Math.abs(activeFloat - i) < 0.7;
    ctx.fillStyle = isLit ? theme.accent : theme.surfaceStrong;
    ctx.strokeStyle = isLit ? '#ffffff' : theme.secondary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(nx, cy, isLit ? 22 : 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 18px Cairo, sans-serif';
    ctx.fillStyle = isLit ? theme.accentText : theme.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'ltr';
    ctx.fillText(String(i + 1), nx, cy + 1);
  }
}

function drawGlobe(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  ctx.strokeStyle = theme.secondary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Latitude lines
  [-0.5, 0, 0.5].forEach((lat) => {
    const ly = cy + lat * r;
    const lw = Math.sqrt(Math.max(0, 1 - lat * lat)) * r;
    ctx.beginPath();
    ctx.ellipse(cx, ly, lw, lw * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Rotating longitude ellipses
  for (let i = 0; i < 3; i++) {
    const spin = Math.cos(t * 0.7 + (i * Math.PI) / 3);
    ctx.strokeStyle = i === 0 ? theme.accent : theme.secondary;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(4, Math.abs(spin) * r), r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawMagnet(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  // Pulsing field arcs
  for (let i = 0; i < 3; i++) {
    const expand = ((t * 0.7 + i * 0.33) % 1) * 0.5 + 0.55;
    ctx.strokeStyle = theme.secondary;
    ctx.globalAlpha = 1 - expand * 0.65;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.15, r * 0.72 * expand, r * 0.45 * expand, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // U-shape magnet arms
  ctx.lineWidth = 24;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(cx, cy + 12, r * 0.46, Math.PI * 0.5, Math.PI * 1.15);
  ctx.stroke();
  ctx.strokeStyle = '#3b82f6';
  ctx.beginPath();
  ctx.arc(cx, cy + 12, r * 0.46, -Math.PI * 0.15, Math.PI * 0.5);
  ctx.stroke();
}

function drawBrain(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  const pts = [
    { x: cx, y: cy - r * 0.62 },
    { x: cx - r * 0.66, y: cy - r * 0.22 },
    { x: cx + r * 0.66, y: cy - r * 0.22 },
    { x: cx - r * 0.5, y: cy + r * 0.48 },
    { x: cx + r * 0.5, y: cy + r * 0.48 },
    { x: cx, y: cy + r * 0.08 },
  ];
  const edges = [
    [0, 1], [0, 2], [0, 5], [1, 5], [2, 5], [3, 5], [4, 5], [1, 3], [2, 4], [3, 4],
  ];

  ctx.strokeStyle = theme.surfaceBorder;
  ctx.lineWidth = 2.5;
  edges.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(pts[a].x, pts[a].y);
    ctx.lineTo(pts[b].x, pts[b].y);
    ctx.stroke();
  });

  pts.forEach((p, idx) => {
    const glow = 0.65 + 0.35 * Math.sin(t * 2.8 + idx * 1.1);
    ctx.fillStyle = idx === 5 ? theme.accent : theme.secondary;
    ctx.globalAlpha = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, idx === 5 ? 16 : 11, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawLightbulb(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number, theme: VideoThemePalette) {
  const pulse = 1 + Math.sin(t * 3) * 0.1;
  // Rays
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 + t * 0.25;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r * 0.62, cy - r * 0.1 + Math.sin(ang) * r * 0.62);
    ctx.lineTo(cx + Math.cos(ang) * r * 0.88 * pulse, cy - r * 0.1 + Math.sin(ang) * r * 0.88 * pulse);
    ctx.stroke();
  }

  // Bulb sphere
  ctx.fillStyle = theme.accentSoft;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.1, r * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Base cap
  roundRect(ctx, cx - r * 0.2, cy + r * 0.3, r * 0.4, r * 0.24, 6);
  ctx.fillStyle = theme.secondary;
  ctx.fill();
}
