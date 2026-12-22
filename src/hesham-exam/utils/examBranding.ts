export interface SavedCustomExamLogo {
  id: string;
  label: string;
  dataUrl: string;
  active: boolean;
}

export interface ExamBrandingConfig {
  // Built-in ready logos (always available with 1 click, no re-upload needed)
  useBuiltinCenterLogo: boolean;
  useBuiltinTeacherLogo: boolean;
  // Optional custom logos uploaded from device (saved permanently in localStorage)
  customLogos: SavedCustomExamLogo[];
  // Optional center name text
  centerName?: string;
}

const BRANDING_STORAGE_KEY = "hesham_exam_branding_v2";
const LEGACY_BRANDING_STORAGE_KEY = "hesham_exam_branding_v1";

export function getBuiltinLogoUrls(): { center: string; teacher: string } {
  const baseRaw = (import.meta.env.BASE_URL || "/").toString();
  const base = baseRaw.endsWith("/") ? baseRaw : `${baseRaw}/`;
  return {
    center: `${base}the-way-institute-logo.svg`,
    teacher: `${base}teacher-logo.jpg`,
  };
}

export const DEFAULT_EXAM_BRANDING: ExamBrandingConfig = {
  useBuiltinCenterLogo: false,
  useBuiltinTeacherLogo: false,
  customLogos: [],
  centerName: "",
};

// In-memory cache of inlined built-in logos (so downloaded/printed HTML stays 100% self-contained)
const builtinDataUrlCache = new Map<string, string>();

export async function preloadBuiltinLogoDataUrl(url: string): Promise<string> {
  if (!url || typeof window === "undefined") return url;
  if (builtinDataUrlCache.has(url)) {
    return builtinDataUrlCache.get(url)!;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || url));
      reader.onerror = () => resolve(url);
      reader.readAsDataURL(blob);
    });
    builtinDataUrlCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    return url;
  }
}

export function loadExamBranding(): ExamBrandingConfig {
  if (typeof window === "undefined") return { ...DEFAULT_EXAM_BRANDING };
  try {
    const rawV2 = localStorage.getItem(BRANDING_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const customLogos: SavedCustomExamLogo[] = Array.isArray(parsed?.customLogos)
        ? parsed.customLogos.filter(
            (l: any) => l && typeof l.id === "string" && typeof l.dataUrl === "string" && l.dataUrl
          )
        : [];
      return {
        useBuiltinCenterLogo: Boolean(parsed?.useBuiltinCenterLogo),
        useBuiltinTeacherLogo: Boolean(parsed?.useBuiltinTeacherLogo),
        customLogos,
        centerName: typeof parsed?.centerName === "string" ? parsed.centerName : "",
      };
    }

    // One-time seamless migration from v1 uploaded logos so user doesn't lose them
    const rawV1 = localStorage.getItem(LEGACY_BRANDING_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1);
      const migrated: SavedCustomExamLogo[] = [];
      if (parsed?.centerLogoDataUrl) {
        migrated.push({
          id: "migrated_center",
          label: "لوجو المركز",
          dataUrl: parsed.centerLogoDataUrl,
          active: parsed.showCenterLogo !== false,
        });
      }
      if (parsed?.teacherLogoDataUrl) {
        migrated.push({
          id: "migrated_teacher",
          label: "لوجو المعلم",
          dataUrl: parsed.teacherLogoDataUrl,
          active: parsed.showTeacherLogo !== false,
        });
      }
      return {
        useBuiltinCenterLogo: false,
        useBuiltinTeacherLogo: false,
        customLogos: migrated,
        centerName: typeof parsed?.centerName === "string" ? parsed.centerName : "",
      };
    }

    return { ...DEFAULT_EXAM_BRANDING };
  } catch {
    return { ...DEFAULT_EXAM_BRANDING };
  }
}

export function saveExamBranding(config: ExamBrandingConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors for very large logos
  }
}

/**
 * Reads an uploaded logo image file as a compact data URL while preserving
 * PNG/WebP/SVG transparency (never converting transparent logos to black JPEG).
 */
export function readAndOptimizeLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      return reject(new Error("يرجى اختيار ملف صورة صالح (PNG / JPG / WEBP / SVG)."));
    }
    if (file.size > 3 * 1024 * 1024) {
      return reject(new Error("حجم صورة الشعار كبير جداً (الحد الأقصى 3 ميجابايت)."));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذرت قراءة ملف الصورة."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (file.type === "image/svg+xml") {
        return resolve(dataUrl);
      }

      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxDim = 480;
        let { width, height } = img;
        if (width <= maxDim && height <= maxDim && file.size <= 350 * 1024) {
          return resolve(dataUrl);
        }
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0, width, height);

        if (file.type === "image/png" || file.type === "image/webp") {
          const outMime = file.type === "image/webp" ? "image/webp" : "image/png";
          resolve(canvas.toDataURL(outMime));
        } else {
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function escapeHtmlAttr(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function resolveAbsoluteAssetUrl(url: string): string {
  if (!url) return "";
  if (builtinDataUrlCache.has(url)) {
    return builtinDataUrlCache.get(url)!;
  }
  if (url.startsWith("data:") || url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  if (typeof window !== "undefined") {
    return `${window.location.origin}${url.startsWith("/") ? url : `/${url}`}`;
  }
  return url;
}

function buildLogoBoxInnerHtml(branding: ExamBrandingConfig): { innerHtml: string; hasAny: boolean } {
  const parts: string[] = [];
  const builtins = getBuiltinLogoUrls();
  const cleanCenterName = (branding.centerName || "").trim();

  if (branding.useBuiltinCenterLogo) {
    const src = resolveAbsoluteAssetUrl(builtins.center);
    parts.push(
      `<div class="flex flex-col items-center gap-1">` +
        `<img src="${escapeHtmlAttr(src)}" alt="${escapeHtmlAttr(cleanCenterName || "شعار المكان")}" class="h-14 sm:h-16 max-w-[200px] object-contain rounded-lg" />` +
        (cleanCenterName
          ? `<span class="text-xs font-bold text-slate-700">${escapeHtmlAttr(cleanCenterName)}</span>`
          : "") +
      `</div>`
    );
  } else if (cleanCenterName) {
    parts.push(
      `<div class="px-3 py-1 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm font-bold text-teal-800">${escapeHtmlAttr(cleanCenterName)}</div>`
    );
  }

  for (const logo of branding.customLogos || []) {
    if (!logo.active || !logo.dataUrl) continue;
    parts.push(
      `<div class="flex flex-col items-center gap-1">` +
        `<img src="${escapeHtmlAttr(logo.dataUrl)}" alt="${escapeHtmlAttr(logo.label || "شعار مخصص")}" class="h-14 sm:h-16 max-w-[200px] object-contain rounded-lg" />` +
      `</div>`
    );
  }

  if (branding.useBuiltinTeacherLogo) {
    const src = resolveAbsoluteAssetUrl(builtins.teacher);
    parts.push(
      `<div class="flex flex-col items-center gap-1">` +
        `<img src="${escapeHtmlAttr(src)}" alt="شعار المعلم" class="h-14 sm:h-16 w-14 sm:w-16 object-cover rounded-xl border border-teal-200 shadow-sm" />` +
      `</div>`
    );
  }

  return {
    innerHtml: parts.join("\n        "),
    hasAny: parts.length > 0,
  };
}

/**
 * Strips any legacy hardcoded teacher-logo.jpg tags from exam HTML
 * and injects only the logos the teacher explicitly activated (built-in or custom).
 */
export function applyBrandingToExamHtml(html: string, branding: ExamBrandingConfig): string {
  if (!html || typeof html !== "string") return html;

  let updated = html;

  // 1. Remove any legacy hardcoded teacher-logo.jpg <img> tags anywhere outside our marked box
  updated = updated.replace(
    /<!--\s*exam-logo-box-start\s*-->[\s\S]*?<!--\s*exam-logo-box-end\s*-->/gi,
    `<div id="exam-logo-box"></div>`
  );
  updated = updated.replace(/<img[^>]*teacher-logo\.jpg[^>]*>/gi, "");

  // 2. Build clean branding HTML from active selections
  const { innerHtml, hasAny } = buildLogoBoxInnerHtml(branding);
  const newBoxClass = hasAny
    ? "flex flex-wrap items-center justify-center gap-4 sm:gap-6 mb-4 pb-3 border-b border-slate-100"
    : "hidden flex-wrap items-center justify-center gap-4 sm:gap-6 mb-4";

  const logoBoxReplacement = hasAny
    ? `<div id="exam-logo-box" class="${newBoxClass}">\n        ${innerHtml}\n      </div>`
    : `<div id="exam-logo-box" class="${newBoxClass}"></div>`;

  const wrappedReplacement = `<!-- exam-logo-box-start -->\n      ${logoBoxReplacement}\n      <!-- exam-logo-box-end -->`;

  const logoBoxRegex = /<div\s+id=["']exam-logo-box["'][^>]*>[\s\S]*?<\/div>/i;
  if (logoBoxRegex.test(updated)) {
    return updated.replace(logoBoxRegex, wrappedReplacement);
  }

  // Fallback for older saved exams without #exam-logo-box
  const headerTagRegex = /(<header[^>]*>)/i;
  if (headerTagRegex.test(updated)) {
    return updated.replace(headerTagRegex, `$1\n      ${wrappedReplacement}`);
  }

  const cardRegex = /(<div\s+class=["']bg-white\s+teal-border-card[^"']*["'][^>]*>)/i;
  if (cardRegex.test(updated)) {
    return updated.replace(cardRegex, `$1\n      ${wrappedReplacement}`);
  }

  return updated;
}
