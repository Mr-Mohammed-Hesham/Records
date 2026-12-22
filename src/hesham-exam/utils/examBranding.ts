export interface ExamBrandingConfig {
  centerLogoDataUrl?: string;
  teacherLogoDataUrl?: string;
  centerName?: string;
  showCenterLogo: boolean;
  showTeacherLogo: boolean;
}

const BRANDING_STORAGE_KEY = "hesham_exam_branding_v1";

export const DEFAULT_EXAM_BRANDING: ExamBrandingConfig = {
  centerLogoDataUrl: "",
  teacherLogoDataUrl: "",
  centerName: "",
  showCenterLogo: true,
  showTeacherLogo: true,
};

export function loadExamBranding(): ExamBrandingConfig {
  if (typeof window === "undefined") return { ...DEFAULT_EXAM_BRANDING };
  try {
    const raw = localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EXAM_BRANDING };
    const parsed = JSON.parse(raw);
    return {
      centerLogoDataUrl: typeof parsed?.centerLogoDataUrl === "string" ? parsed.centerLogoDataUrl : "",
      teacherLogoDataUrl: typeof parsed?.teacherLogoDataUrl === "string" ? parsed.teacherLogoDataUrl : "",
      centerName: typeof parsed?.centerName === "string" ? parsed.centerName : "",
      showCenterLogo: parsed?.showCenterLogo !== false,
      showTeacherLogo: parsed?.showTeacherLogo !== false,
    };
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

function buildLogoBoxInnerHtml(branding: ExamBrandingConfig): { innerHtml: string; hasAny: boolean } {
  const parts: string[] = [];
  const centerUrl = branding.showCenterLogo && branding.centerLogoDataUrl ? branding.centerLogoDataUrl : "";
  const teacherUrl = branding.showTeacherLogo && branding.teacherLogoDataUrl ? branding.teacherLogoDataUrl : "";
  const cleanCenterName = (branding.centerName || "").trim();

  if (centerUrl) {
    parts.push(
      `<div class="flex flex-col items-center gap-1">` +
        `<img src="${escapeHtmlAttr(centerUrl)}" alt="${escapeHtmlAttr(cleanCenterName || "شعار المركز التدريبي")}" class="h-14 sm:h-16 max-w-[180px] object-contain rounded-lg" />` +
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

  if (teacherUrl) {
    parts.push(
      `<div class="flex flex-col items-center gap-1">` +
        `<img src="${escapeHtmlAttr(teacherUrl)}" alt="شعار المعلم" class="h-14 sm:h-16 max-w-[180px] object-contain rounded-lg" />` +
      `</div>`
    );
  }

  return {
    innerHtml: parts.join("\n        "),
    hasAny: parts.length > 0,
  };
}

/**
 * Strips any legacy hardcoded teacher photo (`teacher-logo.jpg`) from exam HTML
 * and injects the configured training center logo and/or teacher logo cleanly.
 */
export function applyBrandingToExamHtml(html: string, branding: ExamBrandingConfig): string {
  if (!html || typeof html !== "string") return html;

  let updated = html;

  // 1. Remove any legacy hardcoded teacher-logo.jpg <img> tags anywhere inside exam HTML
  updated = updated.replace(/<img[^>]*teacher-logo\.jpg[^>]*>/gi, "");

  // 2. Build clean branding HTML
  const { innerHtml, hasAny } = buildLogoBoxInnerHtml(branding);
  const newBoxClass = hasAny
    ? "flex flex-wrap items-center justify-center gap-4 sm:gap-6 mb-4 pb-3 border-b border-slate-100"
    : "hidden flex-wrap items-center justify-center gap-4 sm:gap-6 mb-4";

  const logoBoxReplacement = hasAny
    ? `<div id="exam-logo-box" class="${newBoxClass}">\n        ${innerHtml}\n      </div>`
    : `<div id="exam-logo-box" class="${newBoxClass}"></div>`;

  // 3. Replace existing #exam-logo-box (handles nested inner divs cleanly via marker replacement)
  const logoBoxRegex =
    /<div\s+id=["']exam-logo-box["'][^>]*>([\s\S]*?)<\/div>(\s*<!--\s*end-exam-logo-box\s*-->)?/i;

  // Match full block delimited by end comment if present (supports nested center/teacher divs)
  const markedBoxRegex =
    /<!--\s*exam-logo-box-start\s*-->[\s\S]*?<!--\s*exam-logo-box-end\s*-->/i;

  const wrappedReplacement = `<!-- exam-logo-box-start -->\n      ${logoBoxReplacement}\n      <!-- exam-logo-box-end -->`;

  if (markedBoxRegex.test(updated)) {
    return updated.replace(markedBoxRegex, wrappedReplacement);
  }

  if (logoBoxRegex.test(updated)) {
    return updated.replace(logoBoxRegex, wrappedReplacement);
  }

  // 4. Fallback: if exam HTML lacks #exam-logo-box (e.g. older saved exam), inject right after <header ...> or Main Header Card opening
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
