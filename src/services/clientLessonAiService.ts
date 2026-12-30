import JSZip from 'jszip';
import { getGeminiApiKey } from '../hesham-exam/config/api';
import type {
  LessonSummaryDepth,
  LessonSummaryLanguage,
} from '../types';

export interface ClientLessonFileInput {
  name: string;
  mimeType: string;
  data: string; // data URL or raw base64
}

export interface ClientLessonSummaryPayload {
  files?: ClientLessonFileInput[];
  lessonText?: string;
  lessonTitle?: string;
  subject?: string;
  grade?: string;
  term?: string;
  teacherName?: string;
  language?: LessonSummaryLanguage;
  depth?: LessonSummaryDepth;
  includeFormulas?: boolean;
  includeComparison?: boolean;
  includeExamples?: boolean;
  includeQuiz?: boolean;
  extraInstructions?: string;
}

export interface ClientLessonVideoPayload {
  files?: ClientLessonFileInput[];
  lessonText?: string;
  lessonTitle?: string;
  subject?: string;
  grade?: string;
  term?: string;
  teacherName?: string;
  language?: LessonSummaryLanguage;
  sceneCount?: 'short' | 'medium' | 'long';
  pacing?: 'fast' | 'normal' | 'detailed';
  extraInstructions?: string;
}

const CLIENT_TEXT_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
];

const BLOCKED_DISCOVERY_SUBSTRINGS = [
  'embedding',
  'aqa',
  'imagen',
  'image',
  'veo',
  'lyria',
  'tts',
  'live',
  'audio',
  'video',
  'robotics',
  'computer-use',
  'gemini-1.5',
  'gemini-2.0',
  'gemini-pro',
  'gemini-3.8-flash',
];

let cachedModelDiscovery: { apiKey: string; models: string[]; ts: number } | null = null;

async function discoverClientTextModels(apiKey: string): Promise<string[]> {
  if (
    cachedModelDiscovery &&
    cachedModelDiscovery.apiKey === apiKey &&
    Date.now() - cachedModelDiscovery.ts < 5 * 60 * 1000
  ) {
    return cachedModelDiscovery.models;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return CLIENT_TEXT_MODELS;
    const data = await res.json();
    if (!Array.isArray(data?.models)) return CLIENT_TEXT_MODELS;

    const supported = data.models
      .filter(
        (m: any) =>
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m: any) => String(m?.name || '').replace(/^models\//, ''))
      .filter(
        (name: string) =>
          Boolean(name) &&
          name.startsWith('gemini') &&
          !BLOCKED_DISCOVERY_SUBSTRINGS.some((sub) => name.toLowerCase().includes(sub))
      );

    if (supported.length === 0) return CLIENT_TEXT_MODELS;

    const prioritized = CLIENT_TEXT_MODELS.filter((m) => supported.includes(m));
    const extras = supported
      .filter((m: string) => !prioritized.includes(m) && /flash|helium|hydrogen/i.test(m))
      .slice(0, 6);
    const merged = [...prioritized, ...extras];
    const finalList = merged.length > 0 ? merged : CLIENT_TEXT_MODELS;
    cachedModelDiscovery = { apiKey, models: finalList, ts: Date.now() };
    return finalList;
  } catch {
    return CLIENT_TEXT_MODELS;
  }
}

const CLIENT_TTS_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
];

const ALLOWED_TTS_VOICES = new Set([
  'Charon',
  'Puck',
  'Fenrir',
  'Orus',
  'Zephyr',
  'Aoede',
  'Kore',
  'Leda',
]);

function stripBase64Prefix(data: string): string {
  const raw = String(data || '');
  const idx = raw.indexOf(',');
  return (idx >= 0 ? raw.slice(idx + 1) : raw).replace(/\s+/g, '').trim();
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeUtf8Base64(base64: string): string {
  try {
    const bytes = base64ToUint8Array(base64);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

async function extractDocxTextClient(base64: string): Promise<string> {
  const zip = await JSZip.loadAsync(base64ToUint8Array(base64));
  const docFile = zip.file('word/document.xml');
  if (!docFile) return '';
  const xml = await docFile.async('text');
  const paragraphs = xml.split(/<\/w:p>/i);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const runs = para.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/gi) || [];
    const line = runs
      .map((r) => decodeXmlEntities(r.replace(/<[^>]+>/g, '')))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (line) lines.push(line);
  }
  return lines.join('\n').trim();
}

async function extractPptxTextClient(base64: string): Promise<string> {
  const zip = await JSZip.loadAsync(base64ToUint8Array(base64));
  const slideNames = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt((a.match(/slide(\d+)\.xml/i) || [])[1] || '0', 10);
      const nb = parseInt((b.match(/slide(\d+)\.xml/i) || [])[1] || '0', 10);
      return na - nb;
    });
  const slides: string[] = [];
  for (let i = 0; i < slideNames.length; i++) {
    const file = zip.file(slideNames[i]);
    if (!file) continue;
    const xml = await file.async('text');
    const texts = xml.match(/<a:t[^>]*>[\s\S]*?<\/a:t>/gi) || [];
    const slideBody = texts
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (slideBody) {
      slides.push(`[Slide ${i + 1}] ${slideBody}`);
    }
  }
  return slides.join('\n\n').trim();
}

function parseJsonResponseText(raw: string): any {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    throw new Error('Could not parse JSON returned by Gemini.');
  }
}

async function extractClientLessonParts(
  files: ClientLessonFileInput[],
  lessonText: string,
  language: LessonSummaryLanguage
): Promise<any[]> {
  const parts: any[] = [];

  if (lessonText && lessonText.trim()) {
    parts.push({
      text: `=== LESSON TEXT PROVIDED BY TEACHER ===\n${lessonText.trim().slice(0, 80000)}`,
    });
  }

  for (const file of files) {
    const fileName = String(file?.name || 'file');
    const lowerName = fileName.toLowerCase();
    const mimeType = String(file?.mimeType || '').toLowerCase();
    const base64Data = stripBase64Prefix(file?.data || '');
    if (!base64Data) continue;

    // Text-like files
    if (
      mimeType.startsWith('text/') ||
      mimeType === 'application/json' ||
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.md') ||
      lowerName.endsWith('.csv') ||
      lowerName.endsWith('.json')
    ) {
      const decoded = decodeUtf8Base64(base64Data).trim();
      if (decoded) {
        parts.push({
          text: `=== ATTACHED LESSON TEXT FILE (${fileName}) ===\n${decoded.slice(0, 80000)}`,
        });
      }
      continue;
    }

    // Word (.docx)
    if (
      lowerName.endsWith('.docx') ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      try {
        const extracted = await extractDocxTextClient(base64Data);
        if (!extracted || extracted.length < 15) {
          throw new Error(
            language === 'en'
              ? `Could not extract readable text from "${fileName}". Save it as PDF and re-upload.`
              : `تعذر استخراج نص مقروء من ملف وورد "${fileName}". احفظه بصيغة PDF وأعد رفعه.`
          );
        }
        parts.push({
          text: `=== ATTACHED WORD DOCUMENT (${fileName}) ===\n${extracted.slice(0, 80000)}`,
        });
        continue;
      } catch (err: any) {
        if (err?.message?.includes(fileName)) throw err;
        throw new Error(
          language === 'en'
            ? `Could not read Word file "${fileName}". Save it as PDF and re-upload.`
            : `تعذرت قراءة ملف وورد "${fileName}". احفظه بصيغة PDF وأعد رفعه.`
        );
      }
    }

    // PowerPoint (.pptx)
    if (
      lowerName.endsWith('.pptx') ||
      mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      try {
        const extracted = await extractPptxTextClient(base64Data);
        if (!extracted || extracted.length < 15) {
          throw new Error(
            language === 'en'
              ? `Could not extract readable text from "${fileName}". Export it as PDF and re-upload.`
              : `تعذر استخراج نص مقروء من عرض باوربوينت "${fileName}". صدّره بصيغة PDF وأعد رفعه.`
          );
        }
        parts.push({
          text: `=== ATTACHED POWERPOINT PRESENTATION (${fileName}) ===\n${extracted.slice(0, 80000)}`,
        });
        continue;
      } catch (err: any) {
        if (err?.message?.includes(fileName)) throw err;
        throw new Error(
          language === 'en'
            ? `Could not read PowerPoint file "${fileName}". Export it as PDF and re-upload.`
            : `تعذرت قراءة ملف باوربوينت "${fileName}". صدّره بصيغة PDF وأعد رفعه.`
        );
      }
    }

    // Legacy .doc / .ppt warning
    if (
      lowerName.endsWith('.doc') ||
      lowerName.endsWith('.ppt') ||
      mimeType === 'application/msword' ||
      mimeType === 'application/vnd.ms-powerpoint'
    ) {
      const targetExt = lowerName.endsWith('.ppt') ? 'PPTX / PDF' : 'DOCX / PDF';
      throw new Error(
        language === 'en'
          ? `Legacy file "${fileName}" is not supported in browser mode. Please re-save it as ${targetExt}.`
          : `صيغة الملف القديم "${fileName}" غير مدعومة في الوضع المباشر. يرجى حفظه بصيغة ${targetExt} وإعادة رفعه.`
      );
    }

    // PDF & images
    if (mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: base64Data,
        },
      });
    } else if (mimeType.startsWith('image/')) {
      parts.push({
        inlineData: {
          mimeType: mimeType || 'image/jpeg',
          data: base64Data,
        },
      });
    }
  }

  return parts;
}

async function callClientGeminiJson(
  apiKey: string,
  systemInstruction: string,
  parts: any[],
  maxOutputTokens = 16384,
  language: LessonSummaryLanguage = 'ar'
): Promise<any> {
  const candidateModels = await discoverClientTextModels(apiKey);
  let lastError: Error | null = null;
  let sawHighDemand = false;
  let sawRateLimit = false;
  let sawNetworkError = false;

  const isRetryableError = (status: number, msg: string) =>
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    status === 429 ||
    /high demand|overloaded|unavailable|temporarily|try again/i.test(msg);

  const sendModelRequest = async (model: string, includeTemperature: boolean) => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const generationConfig: Record<string, any> = {
      responseMimeType: 'application/json',
      maxOutputTokens,
    };
    if (includeTemperature) {
      generationConfig.temperature = 0.35;
    }

    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        generationConfig,
      }),
    });
  };

  const maxPasses = 2;
  for (let pass = 0; pass < maxPasses; pass++) {
    if (pass > 0) {
      await new Promise((r) => setTimeout(r, 2200));
    }

    let retryableThisPass = 0;

    for (const model of candidateModels) {
      try {
        const omitTemp = /^gemini-(helium|4-)/i.test(model);
        let response = await sendModelRequest(model, !omitTemp);

        // Retry once without temperature if a model rejects the sampling parameter
        if (!response.ok && response.status === 400 && !omitTemp) {
          const checkJson = await response.clone().json().catch(() => ({}));
          const checkMsg = String(checkJson?.error?.message || '');
          if (/temperature/i.test(checkMsg)) {
            response = await sendModelRequest(model, false);
          }
        }

        if (!response.ok) {
          let errMsg = `HTTP ${response.status}`;
          try {
            const errJson = await response.json();
            errMsg = errJson?.error?.message || errMsg;
          } catch {}
          lastError = new Error(errMsg);

          if (response.status === 400 && /api key|invalid key/i.test(errMsg)) {
            throw lastError;
          }
          if (response.status === 403 && /api key|permission/i.test(errMsg)) {
            throw lastError;
          }

          if (response.status === 404) {
            continue;
          }

          if (response.status === 429) {
            sawRateLimit = true;
            retryableThisPass++;
            await new Promise((r) => setTimeout(r, 900 + pass * 500));
            continue;
          }

          if (isRetryableError(response.status, errMsg)) {
            sawHighDemand = true;
            retryableThisPass++;
            await new Promise((r) => setTimeout(r, 800 + pass * 500));
            continue;
          }

          continue;
        }

        const data = await response.json();
        const rawText =
          data?.candidates?.[0]?.content?.parts
            ?.map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
            .join('') || '';

        if (!rawText.trim()) {
          lastError = new Error(`Empty response from ${model}`);
          retryableThisPass++;
          continue;
        }

        return parseJsonResponseText(rawText);
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (/api key|invalid key/i.test(lastError.message)) {
          throw lastError;
        }
        sawNetworkError = true;
        retryableThisPass++;
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    if (retryableThisPass === 0) break;
  }

  if (sawHighDemand) {
    throw new Error(
      language === 'en'
        ? 'Google Gemini servers are currently experiencing temporary high demand (503). All backup models are busy right now — please wait 1–2 minutes and try again.'
        : 'خوادم Gemini تشهد ضغطاً مؤقتاً حالياً (خطأ 503) على جميع المحركات الاحتياطية في هذه اللحظة. هذا عطل مؤقت من خوادم جوجل وليس من التطبيق أو بياناتك — يرجى الانتظار دقيقة أو دقيقتين ثم الضغط مرة أخرى.'
    );
  }
  if (sawRateLimit) {
    throw new Error(
      language === 'en'
        ? 'API rate limit reached (429). Please wait a moment and try again, or check your Gemini API key quota.'
        : 'تم الوصول للحد المؤقت لاستخدام مفتاح Gemini API (خطأ 429). انتظر قليلاً ثم أعد المحاولة أو تحقق من حصة المفتاح.'
    );
  }
  if (sawNetworkError && !lastError?.message) {
    throw new Error(
      language === 'en'
        ? 'Network connection issue while contacting Gemini. Please check your internet and retry.'
        : 'حدث انقطاع مؤقت في الاتصال بخوادم Gemini. تأكد من الإنترنت وحاول مرة أخرى.'
    );
  }

  throw lastError || new Error(
    language === 'en'
      ? 'Failed to generate content from Gemini API.'
      : 'تعذر توليد المحتوى من Gemini API حالياً. يرجى المحاولة مرة أخرى.'
  );
}

function pcm16ToWavBase64(pcmBase64: string, sampleRate = 24000, numChannels = 1): string {
  const pcmBytes = base64ToUint8Array(pcmBase64);
  const blockAlign = numChannels * 2;
  const byteRate = sampleRate * blockAlign;
  const buffer = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.length, true);

  new Uint8Array(buffer, 44).set(pcmBytes);

  const outBytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < outBytes.length; i += chunkSize) {
    binary += String.fromCharCode(...outBytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function generateLessonSummaryWithClientGemini(
  payload: ClientLessonSummaryPayload,
  onStage?: (stage: 'analyzing' | 'structuring' | 'writing' | 'finalizing') => void
): Promise<any> {
  const apiKey = getGeminiApiKey();
  const language: LessonSummaryLanguage = payload.language || 'ar';
  if (!apiKey) {
    throw new Error(
      language === 'en'
        ? 'No Gemini API key is configured on this device. Open Exam Platform -> "API & Gemini" to add your key once.'
        : 'لم يتم العثور على مفتاح Gemini API على هذا الجهاز. افتح منصة الامتحانات ثم زر «الربط و Gemini» وأدخل المفتاح مرة واحدة ليتم تفعيل التلخيص والفيديو تلقائياً خارج المعاينة.'
    );
  }

  const {
    files = [],
    lessonText = '',
    lessonTitle = '',
    subject = '',
    grade = '',
    term = '',
    teacherName = 'مستر محمد هشام',
    depth = 'detailed',
    includeFormulas = true,
    includeComparison = true,
    includeExamples = true,
    includeQuiz = true,
    extraInstructions = '',
  } = payload;

  onStage?.('analyzing');
  const parts = await extractClientLessonParts(files, lessonText, language);
  if (parts.length === 0) {
    throw new Error(
      language === 'en'
        ? 'No readable lesson content was found.'
        : 'لم يتم العثور على محتوى مقروء داخل الملف أو النص.'
    );
  }

  const depthConfig =
    depth === 'standard'
      ? {
          pagesTarget: '6 to 8 well-structured A4 pages',
          sections: '3 to 4 focused sections',
          examples: '2 worked examples',
          quiz: '6 practice questions',
        }
      : depth === 'comprehensive'
      ? {
          pagesTarget: '12 to 18 rich, thorough A4 pages',
          sections: '6 to 8 deep, detailed sections',
          examples: '5 to 6 worked examples',
          quiz: '12 to 15 practice questions',
        }
      : {
          pagesTarget: '9 to 13 detailed A4 pages',
          sections: '4 to 6 thorough sections',
          examples: '3 to 4 worked examples',
          quiz: '8 to 10 practice questions',
        };

  const langRule =
    language === 'en'
      ? 'Write ALL text in clear, academic, engaging English.'
      : language === 'bilingual'
      ? 'اكتب الشرح بعربية فصحى تعليمية واضحة مع إدراج المصطلح العلمي الإنجليزي بين قوسين عند الحاجة، واستخدم علامات الترقيم العربية الصحيحة.'
      : 'اكتب جميع العناوين والشرح والأمثلة والأسئلة بلغة عربية فصحى تعليمية واضحة وسلسة ومنظمة جداً، مع إبقاء القوانين والرموز الرياضية بصيغة Unicode نظيفة دون أوامر LaTeX خام.';

  const systemInstruction = `You are a master educational curriculum author preparing a printable A4 study booklet for ${teacherName}.
RULES:
1. Ground 100% of the booklet strictly in the uploaded lesson files/text.
2. ${langRule}
3. Target depth: ${depthConfig.pagesTarget}, ${depthConfig.sections}, ${includeExamples ? depthConfig.examples : '0 examples'}, ${includeQuiz ? depthConfig.quiz : '0 quiz questions'}.
4. Use clean Unicode math symbols (×, ÷, ±, ≈, ≠, ≤, ≥, →, √, Δ, θ, π, Ω, μ, λ, ², ³) — NEVER raw LaTeX backslashes.
5. Return ONLY a valid JSON object matching this exact structure:
{
  "title": "string",
  "subtitle": "string",
  "subject": "string",
  "grade": "string",
  "estimatedReadMinutes": number,
  "executiveSummary": "string",
  "prerequisites": ["string"],
  "objectives": ["string"],
  "conceptPillars": [{"title": "string", "summary": "string"}],
  "sections": [{
    "number": number,
    "title": "string",
    "subtitle": "string",
    "coreIdea": "string",
    "paragraphs": ["string"],
    "keyPoints": ["string"],
    "definitions": [{"term": "string", "definition": "string", "example": "string"}],
    "callout": {"type": "tip|warning|important|exam_note", "title": "string", "body": "string"}
  }],
  "formulas": [{"name": "string", "expression": "string", "variables": "string", "whenToUse": "string", "tip": "string"}],
  "comparisonTables": [{"title": "string", "description": "string", "headers": ["string"], "rows": [["string"]]}],
  "workedExamples": [{"number": number, "title": "string", "problem": "string", "given": "string", "required": "string", "steps": ["string"], "finalAnswer": "string", "ideaNote": "string"}],
  "practiceQuestions": [{"number": number, "type": "mcq|short_answer|true_false", "difficulty": "easy|medium|hard", "question": "string", "options": ["string"], "correctAnswer": "string", "explanation": "string"}],
  "commonMistakes": [{"mistake": "string", "correction": "string"}],
  "quickRecap": ["string"],
  "studyPlan": [{"step": "string", "detail": "string"}]
}`;

  parts.push({
    text: `Generate the complete structured JSON study booklet with:
- Preferred Lesson Title: ${lessonTitle.trim() || 'Auto-detect from lesson'}
- Preferred Subject: ${subject.trim() || 'Auto-detect from lesson'}
- Preferred Grade: ${grade.trim() || 'Auto-detect from lesson'}
- Academic Term: ${term.trim() || 'General'}
- Teacher Name: ${teacherName.trim() || 'مستر محمد هشام'}
- Output Language: ${language}
- Depth Target: ${depth} (${depthConfig.pagesTarget})
- Include Formulas: ${includeFormulas ? 'YES' : 'NO'}
- Include Comparison Tables: ${includeComparison ? 'YES' : 'NO'}
- Include Worked Examples: ${includeExamples ? 'YES' : 'NO'}
- Include Practice Questions: ${includeQuiz ? 'YES' : 'NO'}
- Extra Instructions: ${extraInstructions.trim() || 'None'}`,
  });

  onStage?.('structuring');
  const writeTimer = setTimeout(() => onStage?.('writing'), 6000);
  let parsed: any;
  try {
    parsed = await callClientGeminiJson(apiKey, systemInstruction, parts, 16384, language);
  } finally {
    clearTimeout(writeTimer);
  }

  onStage?.('finalizing');
  return {
    title: lessonTitle.trim() || parsed?.title || (language === 'en' ? 'Lesson Summary' : 'ملخص الدرس'),
    subtitle:
      parsed?.subtitle ||
      (language === 'en' ? 'Comprehensive Study Booklet' : 'مذكرة ملخص شامل ومنظّم للمراجعة'),
    subject: subject.trim() || parsed?.subject || (language === 'en' ? 'General' : 'مادة عامة'),
    grade: grade.trim() || parsed?.grade || (language === 'en' ? 'All Grades' : 'عام'),
    term: term.trim() || '',
    language,
    depth,
    teacherName: teacherName.trim() || 'مستر محمد هشام',
    estimatedReadMinutes:
      Number(parsed?.estimatedReadMinutes) ||
      (depth === 'comprehensive' ? 45 : depth === 'detailed' ? 30 : 20),
    executiveSummary: String(parsed?.executiveSummary || ''),
    prerequisites: Array.isArray(parsed?.prerequisites) ? parsed.prerequisites : [],
    objectives: Array.isArray(parsed?.objectives) ? parsed.objectives : [],
    conceptPillars: Array.isArray(parsed?.conceptPillars) ? parsed.conceptPillars : [],
    sections: Array.isArray(parsed?.sections)
      ? parsed.sections.map((s: any, idx: number) => ({
          ...s,
          number: Number(s?.number) || idx + 1,
          paragraphs: Array.isArray(s?.paragraphs) ? s.paragraphs : [],
          keyPoints: Array.isArray(s?.keyPoints) ? s.keyPoints : [],
          definitions: Array.isArray(s?.definitions) ? s.definitions : [],
        }))
      : [],
    formulas: includeFormulas && Array.isArray(parsed?.formulas) ? parsed.formulas : [],
    comparisonTables:
      includeComparison && Array.isArray(parsed?.comparisonTables) ? parsed.comparisonTables : [],
    workedExamples:
      includeExamples && Array.isArray(parsed?.workedExamples)
        ? parsed.workedExamples.map((ex: any, idx: number) => ({
            ...ex,
            number: Number(ex?.number) || idx + 1,
            steps: Array.isArray(ex?.steps) ? ex.steps : [],
          }))
        : [],
    practiceQuestions:
      includeQuiz && Array.isArray(parsed?.practiceQuestions)
        ? parsed.practiceQuestions.map((q: any, idx: number) => ({
            ...q,
            number: Number(q?.number) || idx + 1,
            options: Array.isArray(q?.options) ? q.options : [],
          }))
        : [],
    commonMistakes: Array.isArray(parsed?.commonMistakes) ? parsed.commonMistakes : [],
    quickRecap: Array.isArray(parsed?.quickRecap) ? parsed.quickRecap : [],
    studyPlan: Array.isArray(parsed?.studyPlan) ? parsed.studyPlan : [],
    sourceFileNames: files.length > 0 ? files.map((f) => String(f?.name || 'file')) : [],
  };
}

export async function generateLessonVideoWithClientGemini(
  payload: ClientLessonVideoPayload,
  onStage?: (stage: 'scripting' | 'designing' | 'finalizing') => void
): Promise<any> {
  const apiKey = getGeminiApiKey();
  const language: LessonSummaryLanguage = payload.language || 'ar';
  if (!apiKey) {
    throw new Error(
      language === 'en'
        ? 'No Gemini API key is configured on this device. Open Exam Platform -> "API & Gemini" to add your key once.'
        : 'لم يتم العثور على مفتاح Gemini API على هذا الجهاز. افتح منصة الامتحانات ثم زر «الربط و Gemini» وأدخل المفتاح مرة واحدة ليتم التوليد تلقائياً خارج المعاينة.'
    );
  }

  const {
    files = [],
    lessonText = '',
    lessonTitle = '',
    subject = '',
    grade = '',
    term = '',
    teacherName = 'مستر محمد هشام',
    sceneCount = 'medium',
    pacing = 'normal',
    extraInstructions = '',
  } = payload;

  const parts = await extractClientLessonParts(files, lessonText, language);
  if (parts.length === 0) {
    throw new Error(
      language === 'en'
        ? 'No readable lesson content was found.'
        : 'لم يتم العثور على محتوى مقروء داخل الملف أو النص.'
    );
  }

  const targetScenes =
    sceneCount === 'short'
      ? '6 to 7 punchy visual motion scenes'
      : sceneCount === 'long'
      ? '13 to 16 rich, thorough motion scenes'
      : '9 to 11 well-paced motion scenes';
  const defaultDur = pacing === 'fast' ? 7 : pacing === 'detailed' ? 12 : 9;

  const langRule =
    language === 'en'
      ? 'Write ALL slide titles, bullets, speakerNotes, and callouts in crisp, engaging academic English.'
      : language === 'bilingual'
      ? 'اكتب عناوين ونقاط المشاهد ونص الشرح (speakerNotes) بلغة عربية فصحى سلسة وواضحة مع إدراج المصطلح العلمي الإنجليزي بين قوسين عند الحاجة.'
      : 'اكتب جميع النصوص المرئية على المشاهد ونص الشرح الصوتي (speakerNotes) بلغة عربية فصحى تعليمية سلسة وجذابة وواضحة جداً، مع إبقاء القوانين بصيغة Unicode نظيفة دون LaTeX.';

  const systemInstruction = `You are a master educational motion-graphics director preparing an animated explainer video deck for ${teacherName}.
RULES:
1. Ground 100% of scenes strictly in the uploaded lesson content.
2. ${langRule}
3. Target length: ${targetScenes}.
4. Scene 1 MUST have kind "title", final scene MUST have kind "recap". Mix "objectives", "concepts", "formula", "steps", "comparison", "example", "quiz".
5. Keep bullets short (2 to 4 points, under 14 words each) and speakerNotes natural (2 to 4 spoken sentences).
6. Default visualType to "none". Only use ("atom","circuit","wave","graph","forces","orbit","dna","beaker","geometry","chart","timeline","globe","magnet") when that EXACT diagram directly illustrates the scene.
7. Return ONLY valid JSON matching:
{
  "title": "string",
  "subtitle": "string",
  "subject": "string",
  "grade": "string",
  "scenes": [{
    "number": number,
    "kind": "title|objectives|concepts|formula|steps|comparison|example|quiz|recap",
    "badge": "string",
    "title": "string",
    "subtitle": "string",
    "bullets": ["string"],
    "formula": "string",
    "formulaNote": "string",
    "comparison": {"leftTitle": "string", "leftItems": ["string"], "rightTitle": "string", "rightItems": ["string"]},
    "answerText": "string",
    "callout": "string",
    "speakerNotes": "string",
    "durationSec": number,
    "transition": "slide|fade|zoom|wipe",
    "visualType": "none|atom|circuit|wave|graph|forces|orbit|dna|beaker|geometry|chart|timeline|globe|magnet",
    "visualCaption": "string"
  }]
}`;

  parts.push({
    text: `Create the complete animated motion-video storyboard JSON using:
- Preferred Title: ${lessonTitle.trim() || 'Auto-detect from lesson'}
- Preferred Subject: ${subject.trim() || 'Auto-detect from lesson'}
- Preferred Grade: ${grade.trim() || 'Auto-detect from lesson'}
- Academic Term: ${term.trim() || 'General'}
- Teacher Name: ${teacherName.trim() || 'مستر محمد هشام'}
- Output Language: ${language}
- Target Scenes: ${targetScenes}
- Default Pacing: ~${defaultDur}s per scene
- Extra Instructions: ${extraInstructions.trim() || 'None'}`,
  });

  onStage?.('scripting');
  const designTimer = setTimeout(() => onStage?.('designing'), 6000);
  let parsed: any;
  try {
    parsed = await callClientGeminiJson(apiKey, systemInstruction, parts, 12288, language);
  } finally {
    clearTimeout(designTimer);
  }

  onStage?.('finalizing');
  const transitions = ['slide', 'fade', 'zoom', 'wipe'];
  const validKinds = new Set([
    'title',
    'objectives',
    'concepts',
    'formula',
    'steps',
    'comparison',
    'example',
    'quiz',
    'recap',
  ]);
  const validVisualTypes = new Set([
    'auto',
    'none',
    'atom',
    'circuit',
    'wave',
    'graph',
    'forces',
    'orbit',
    'dna',
    'beaker',
    'geometry',
    'chart',
    'timeline',
    'globe',
    'magnet',
  ]);

  const rawScenes = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
  const scenes = rawScenes.map((s: any, idx: number) => {
    const kind = validKinds.has(s?.kind) ? s.kind : idx === 0 ? 'title' : 'concepts';
    const dur = Math.min(25, Math.max(5, Math.round(Number(s?.durationSec) || defaultDur)));
    const scene: any = {
      id: `sc_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      number: idx + 1,
      kind,
      badge: s?.badge ? String(s.badge).trim() : undefined,
      title: String(s?.title || (language === 'en' ? `Scene ${idx + 1}` : `المشهد ${idx + 1}`)).trim(),
      subtitle: s?.subtitle ? String(s.subtitle).trim() : undefined,
      bullets: Array.isArray(s?.bullets)
        ? s.bullets.map((b: any) => String(b || '').trim()).filter(Boolean).slice(0, 6)
        : [],
      formula: s?.formula ? String(s.formula).trim() : undefined,
      formulaNote: s?.formulaNote ? String(s.formulaNote).trim() : undefined,
      answerText: s?.answerText ? String(s.answerText).trim() : undefined,
      callout: s?.callout ? String(s.callout).trim() : undefined,
      speakerNotes: String(s?.speakerNotes || '').trim(),
      durationSec: dur,
      transition: transitions.includes(s?.transition)
        ? s.transition
        : transitions[idx % transitions.length],
      visualType:
        kind === 'comparison' || kind === 'objectives' || kind === 'recap'
          ? 'none'
          : validVisualTypes.has(s?.visualType)
          ? s.visualType
          : 'none',
      visualCaption:
        s?.visualType &&
        s.visualType !== 'none' &&
        kind !== 'comparison' &&
        kind !== 'objectives' &&
        kind !== 'recap' &&
        s?.visualCaption
          ? String(s.visualCaption).trim().slice(0, 60)
          : undefined,
    };

    if (
      s?.comparison &&
      typeof s.comparison === 'object' &&
      Array.isArray(s.comparison.leftItems) &&
      Array.isArray(s.comparison.rightItems)
    ) {
      scene.comparison = {
        leftTitle: String(s.comparison.leftTitle || (language === 'en' ? 'First' : 'الجانب الأول')),
        leftItems: s.comparison.leftItems.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 5),
        rightTitle: String(s.comparison.rightTitle || (language === 'en' ? 'Second' : 'الجانب الثاني')),
        rightItems: s.comparison.rightItems.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 5),
      };
    }

    return scene;
  });

  if (scenes.length === 0) {
    throw new Error(
      language === 'en'
        ? 'No scenes were generated. Please try again with clearer lesson content.'
        : 'لم يتم توليد مشاهد من الملف المرفوع. يرجى المحاولة مرة أخرى بنص أوضح.'
    );
  }

  return {
    title: lessonTitle.trim() || parsed?.title || (language === 'en' ? 'Lesson Explainer Video' : 'فيديو شرح الدرس'),
    subtitle:
      parsed?.subtitle ||
      (language === 'en' ? 'Interactive Animated Lesson' : 'شرح مرئي تفاعلي بالرسوم المتحركة'),
    subject: subject.trim() || parsed?.subject || (language === 'en' ? 'General' : 'مادة عامة'),
    grade: grade.trim() || parsed?.grade || (language === 'en' ? 'All Grades' : 'عام'),
    term: term.trim() || '',
    language,
    teacherName: teacherName.trim() || 'مستر محمد هشام',
    sourceFileNames: files.length > 0 ? files.map((f) => String(f?.name || 'file')) : [],
    scenes,
  };
}

export async function generateLessonTtsWithClientGemini(params: {
  text: string;
  language?: string;
  voice?: string;
}): Promise<{ data: string; mimeType: string; voice: string }> {
  const apiKey = getGeminiApiKey();
  const isEnglish = params.language === 'en';
  if (!apiKey) {
    throw new Error(
      isEnglish
        ? 'No Gemini API key configured. Open Exam Platform -> "API & Gemini" to add your key once.'
        : 'لم يتم العثور على مفتاح Gemini API على هذا الجهاز. افتح منصة الامتحانات ثم زر «الربط و Gemini» وأدخل المفتاح مرة واحدة، أو اختر الوضع الصامت.'
    );
  }

  const cleanText = String(params.text || '').replace(/\s+/g, ' ').trim().slice(0, 2200);
  if (!cleanText) {
    throw new Error(
      isEnglish ? 'Scene text is empty.' : 'نص الشرح فارغ — لا يوجد نص لتحويله إلى صوت.'
    );
  }

  const safeVoice = ALLOWED_TTS_VOICES.has(String(params.voice)) ? String(params.voice) : 'Charon';
  const promptText = isEnglish
    ? `Read the following lesson explanation aloud warmly and clearly like an engaging teacher:\n\n${cleanText}`
    : `اقرأ شرح الدرس التالي بصوت معلّم واضح وهادئ وودود بنبرة تعليمية جذابة وبسيطة:\n\n${cleanText}`;

  let lastErr: Error | null = null;
  for (const model of CLIENT_TTS_MODELS) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice },
              },
            },
          },
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        lastErr = new Error(errJson?.error?.message || `HTTP ${res.status}`);
        continue;
      }

      const data = await res.json();
      const inlineAudio =
        data?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data)?.inlineData;
      if (!inlineAudio?.data) {
        lastErr = new Error('No audio returned from speech model.');
        continue;
      }

      const mime = String(inlineAudio.mimeType || 'audio/wav');
      if (mime.toLowerCase().includes('l16') || mime.toLowerCase().includes('pcm')) {
        const rateMatch = mime.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
        return {
          data: pcm16ToWavBase64(inlineAudio.data, sampleRate, 1),
          mimeType: 'audio/wav',
          voice: safeVoice,
        };
      }

      return {
        data: inlineAudio.data,
        mimeType: mime,
        voice: safeVoice,
      };
    } catch (err: any) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastErr || new Error(isEnglish ? 'Failed to generate narration.' : 'تعذر توليد صوت الشرح.');
}
