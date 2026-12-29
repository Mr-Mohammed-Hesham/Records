/**
 * Hesham Exam API Configuration
 * 
 * Determines the correct backend endpoint:
 * - If user configured a custom backend URL (stored in localStorage): uses that.
 * - If VITE_API_URL is set at build time: uses that.
 * - When running in local dev or AI Studio container: uses relative path /api/*.
 * - When running on GitHub Pages without a custom backend: uses Standalone Client Engine
 *   (bypassing private dev container CORS blocks).
 */

export const CUSTOM_BACKEND_STORAGE_KEY = "hesham_custom_backend_url";
export const GEMINI_API_KEY_STORAGE_KEY = "hesham_gemini_api_key";

export function getGeminiApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const custom = localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || "";
    if (custom.trim()) return custom.trim();
  } catch {}
  return (import.meta.env.VITE_GEMINI_API_KEY || "").trim();
}

export function setGeminiApiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    if (!key || !key.trim()) {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } else {
      localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key.trim());
    }
  } catch (err) {
    console.warn("Failed to update Gemini API key:", err);
  }
}

export function getCustomBackendUrl(): string {
  if (typeof window === "undefined") return "";
  try {
    const saved = (localStorage.getItem(CUSTOM_BACKEND_STORAGE_KEY) || "").trim();
    if (!saved) return "";

    // Automatically purge internal dev container URLs which cannot accept external CORS,
    // and purge GitHub Pages URLs (GitHub Pages is static hosting with NO backend API)
    if (
      saved.includes("ais-dev-") ||
      saved.includes("-dev-") ||
      saved.includes("googleusercontent.com") ||
      saved.includes("github.io") ||
      saved === window.location.origin ||
      saved === window.location.href ||
      saved.includes(window.location.hostname)
    ) {
      localStorage.removeItem(CUSTOM_BACKEND_STORAGE_KEY);
      return "";
    }
    return saved.replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function setCustomBackendUrl(url: string): void {
  if (typeof window === "undefined") return;
  try {
    if (!url || !url.trim()) {
      localStorage.removeItem(CUSTOM_BACKEND_STORAGE_KEY);
    } else {
      const clean = url.trim().replace(/\/$/, "");
      if (
        clean.includes("ais-dev-") ||
        clean.includes("-dev-") ||
        clean.includes("googleusercontent.com") ||
        clean.includes("github.io") ||
        clean === window.location.origin
      ) {
        // Do not allow setting internal dev URLs or static frontend hosts as backend
        localStorage.removeItem(CUSTOM_BACKEND_STORAGE_KEY);
      } else {
        localStorage.setItem(CUSTOM_BACKEND_STORAGE_KEY, clean);
      }
    }
  } catch (err) {
    console.warn("Failed to update custom backend URL:", err);
  }
}

export function isRunningOnGitHubPages(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.hostname.includes("github.io");
}

export function isExternalOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const host = (window.location?.hostname || "").toLowerCase();
  // Any origin outside the direct container host
  return (
    host.includes("github.io") ||
    (!host.includes("localhost") &&
      !host.includes("127.0.0.1") &&
      !host.includes("europe-west2.run.app") &&
      !host.includes("run.app") &&
      !host.includes("google.com"))
  );
}

export function getApiBaseUrl(): string {
  // 1. User-specified custom backend URL (e.g. deployed Cloud Run or custom server)
  const customUrl = getCustomBackendUrl();
  if (customUrl) {
    return customUrl;
  }

  // 2. Build-time environment variable (ignore if it's an internal dev URL on external origin)
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && typeof envUrl === "string" && envUrl.trim()) {
    const trimmed = envUrl.trim().replace(/\/$/, "");
    if (isExternalOrigin() && (trimmed.includes("ais-dev-") || trimmed.includes("run.app"))) {
      return "";
    }
    return trimmed;
  }

  // 3. For local dev / AI Studio container, return empty for relative path
  return "";
}

export function getLocalApiPrefix(): string {
  const base = (import.meta.env.BASE_URL || "/").toString();
  return base.endsWith("/Records/") ? "/Records" : "";
}

export function getApiBaseCandidates(): string[] {
  const externalBase = getApiBaseUrl();
  if (externalBase) {
    return [externalBase];
  }

  const localPrefix = getLocalApiPrefix();
  const candidates: string[] = [];

  if (typeof window !== "undefined") {
    const pathname = window.location.pathname || "/";
    if (pathname.startsWith("/Records")) {
      candidates.push("/Records", "");
    } else if (pathname.startsWith("/Hesham-Exam")) {
      candidates.push("/Hesham-Exam", "");
    }
  }

  candidates.push(localPrefix, localPrefix === "/Records" ? "" : "/Records");
  return Array.from(new Set(candidates));
}

export async function fetchApiWithFallback(
  apiPath: string,
  init: RequestInit,
  options?: { retryOnNetworkError?: boolean; retryDelayMs?: number }
): Promise<{ response: Response; base: string }> {
  const normalizedPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const bases = getApiBaseCandidates();
  const retryOnNetworkError = options?.retryOnNetworkError ?? false;
  const retryDelayMs = options?.retryDelayMs ?? 1200;

  let lastResult: { response: Response; base: string } | null = null;
  let lastNetworkError: any = null;

  for (const base of bases) {
    const url = `${base}${normalizedPath}`;
    let res: Response | null = null;
    const maxAttempts = retryOnNetworkError ? 2 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        res = await fetch(url, init);
        lastNetworkError = null;
        break;
      } catch (err) {
        lastNetworkError = err;
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, retryDelayMs));
        }
      }
    }

    if (!res) {
      continue;
    }

    lastResult = { response: res, base };
    if (res.status !== 404 && res.status !== 405) {
      return lastResult;
    }
  }

  if (lastResult) {
    return lastResult;
  }

  throw lastNetworkError || new TypeError("Failed to fetch");
}

function resolveApiUrl(apiPath: string): string {
  const normalizedPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const customUrl = getCustomBackendUrl();
  if (customUrl) {
    return `${customUrl}${normalizedPath}`;
  }
  const envUrl = getApiBaseUrl();
  if (envUrl) {
    return `${envUrl}${normalizedPath}`;
  }
  return `${getLocalApiPrefix()}${normalizedPath}`;
}

export const API_ROUTES = {
  shouldUseClientEngineDirectly: (): boolean => {
    const customUrl = getCustomBackendUrl();
    const envUrl = getApiBaseUrl();
    // On external sites without a working backend API, use client/direct engine
    return (isRunningOnGitHubPages() || isExternalOrigin()) && !customUrl && !envUrl;
  },
  generateExamCodeStart: () => resolveApiUrl("/api/generate-exam-code/start"),
  generateExamCodeStatus: (jobId: string) =>
    resolveApiUrl(`/api/generate-exam-code/status/${encodeURIComponent(jobId)}`),
  generateExamCode: () => resolveApiUrl("/api/generate-exam-code"),
  generateLessonSummaryStart: () => resolveApiUrl("/api/generate-lesson-summary/start"),
  generateLessonSummaryStatus: (jobId: string) =>
    resolveApiUrl(`/api/generate-lesson-summary/status/${encodeURIComponent(jobId)}`),
  generateLessonSummary: () => resolveApiUrl("/api/generate-lesson-summary"),
  generateLessonVideoStart: () => resolveApiUrl("/api/generate-lesson-video/start"),
  generateLessonVideoStatus: (jobId: string) =>
    resolveApiUrl(`/api/generate-lesson-video/status/${encodeURIComponent(jobId)}`),
  lessonVideoTts: () => resolveApiUrl("/api/lesson-video/tts"),
  health: () => resolveApiUrl("/api/health"),
};
