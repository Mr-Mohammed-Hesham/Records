import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  UploadCloud,
  FileText,
  Image as ImageIcon,
  X,
  Sparkles,
  Download,
  Printer,
  Trash2,
  Eye,
  Search,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Palette,
  Layers,
  AlertCircle,
  Loader2,
  FolderOpen,
  Edit3,
  Save,
  Plus,
  Building2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Sparkle,
} from 'lucide-react';
import type {
  LessonCoverImageMode,
  LessonLogoChoice,
  LessonLogoPosition,
  LessonPdfThemeId,
  LessonSummaryData,
  LessonSummaryDepth,
  LessonSummaryLanguage,
  TeacherSettings,
} from '../types';
import { ACADEMIC_TERMS } from '../services/firebase';
import { API_ROUTES, fetchApiWithFallback, getGeminiApiKey } from '../hesham-exam/config/api';
import { ApiConfigModal } from '../hesham-exam/components/ApiConfigModal';
import { generateLessonSummaryWithClientGemini } from '../services/clientLessonAiService';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  LESSON_PDF_THEMES,
  buildLessonPdfPages,
  exportA4ElementsToPdf,
} from '../utils/lessonPdf';
import {
  DESIGNED_COVER_SENTINEL,
  LessonPdfPageRenderer,
  resolveSummaryCoverInfo,
} from './LessonPdfPageRenderer';
import { ConfirmModal } from './ConfirmModal';
import { useLanguage, translateGrade, translateSubject, translateTerm } from '../utils/i18n';

interface UploadedLessonFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  data: string; // data URL
}

interface LessonSummariesViewProps {
  settings: TeacherSettings;
  savedSummaries: LessonSummaryData[];
  onSaveSummary: (summary: LessonSummaryData) => Promise<LessonSummaryData>;
  onDeleteSummary: (summaryId: string) => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const MAX_TOTAL_BYTES = 18 * 1024 * 1024; // 18MB guard for JSON upload
const MAX_LOGO_BYTES = 500 * 1024; // 500KB guard so Firestore docs stay compact
const ALLOWED_EXTS = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.md',
  '.csv',
];
const LOGO_PREFS_STORAGE_KEY = 'mmh_lesson_pdf_logo_prefs_v1';

interface SavedLogoPrefs {
  logoChoice: LessonLogoChoice;
  logoPosition: LessonLogoPosition;
  customLogoDataUrl: string;
}

function loadLogoPrefs(): SavedLogoPrefs {
  try {
    const raw = localStorage.getItem(LOGO_PREFS_STORAGE_KEY);
    if (!raw) return { logoChoice: 'institute', logoPosition: 'auto', customLogoDataUrl: '' };
    const parsed = JSON.parse(raw) as Partial<SavedLogoPrefs>;
    const validChoice: LessonLogoChoice =
      parsed.logoChoice === 'institute' ||
      parsed.logoChoice === 'teacher' ||
      parsed.logoChoice === 'custom' ||
      parsed.logoChoice === 'none'
        ? parsed.logoChoice
        : 'institute';
    const validPos: LessonLogoPosition =
      parsed.logoPosition === 'auto' ||
      parsed.logoPosition === 'right' ||
      parsed.logoPosition === 'left' ||
      parsed.logoPosition === 'center'
        ? parsed.logoPosition
        : 'auto';
    return {
      logoChoice: validChoice,
      logoPosition: validPos,
      customLogoDataUrl: typeof parsed.customLogoDataUrl === 'string' ? parsed.customLogoDataUrl : '',
    };
  } catch {
    return { logoChoice: 'institute', logoPosition: 'auto', customLogoDataUrl: '' };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

async function compressImageDataUrl(dataUrl: string, maxDim = 1600, quality = 0.82): Promise<{ dataUrl: string; mimeType: string; approxBytes: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl, mimeType: 'image/jpeg', approxBytes: Math.round(dataUrl.length * 0.75) });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        const usedCompressed = compressed.length < dataUrl.length;
        const originalMime = (dataUrl.match(/^data:([^;]+);/) || [])[1] || 'image/jpeg';
        resolve({
          dataUrl: usedCompressed ? compressed : dataUrl,
          mimeType: usedCompressed ? 'image/jpeg' : originalMime,
          approxBytes: Math.round((usedCompressed ? compressed.length : dataUrl.length) * 0.75),
        });
      } catch {
        resolve({ dataUrl, mimeType: 'image/jpeg', approxBytes: Math.round(dataUrl.length * 0.75) });
      }
    };
    img.onerror = () => resolve({ dataUrl, mimeType: 'image/jpeg', approxBytes: Math.round(dataUrl.length * 0.75) });
    img.src = dataUrl;
  });
}

async function parseJsonSafe(response: Response): Promise<any> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const LessonSummariesView: React.FC<LessonSummariesViewProps> = ({
  settings,
  savedSummaries,
  onSaveSummary,
  onDeleteSummary,
  onNotify,
}) => {
  const { lang, dir, tr } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureContainerRef = useRef<HTMLDivElement | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [activeTab, setActiveTab] = useState<'create' | 'library'>('create');

  // Upload & lesson inputs
  const [uploadedFiles, setUploadedFiles] = useState<UploadedLessonFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [lessonText, setLessonText] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [subject, setSubject] = useState(settings.defaultSubject || '');
  const [grade, setGrade] = useState('');
  const [term, setTerm] = useState('');
  const [teacherName, setTeacherName] = useState(settings.teacherName || 'مستر محمد هشام');
  const [depth, setDepth] = useState<LessonSummaryDepth>('detailed');
  const [outputLang, setOutputLang] = useState<LessonSummaryLanguage>(lang === 'en' ? 'en' : 'ar');
  const [includeFormulas, setIncludeFormulas] = useState(true);
  const [includeComparison, setIncludeComparison] = useState(true);
  const [includeExamples, setIncludeExamples] = useState(true);
  const [includeQuiz, setIncludeQuiz] = useState(true);
  const [extraInstructions, setExtraInstructions] = useState('');
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const [initialLogoPrefs] = useState<SavedLogoPrefs>(() => loadLogoPrefs());
  const [logoChoice, setLogoChoice] = useState<LessonLogoChoice>(initialLogoPrefs.logoChoice);
  const [logoPosition, setLogoPosition] = useState<LessonLogoPosition>(initialLogoPrefs.logoPosition);
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string>(initialLogoPrefs.customLogoDataUrl);
  const [coverImageDataUrl, setCoverImageDataUrl] = useState<string>('');
  const [coverImageMode, setCoverImageMode] = useState<LessonCoverImageMode>('background');
  const [themeId, setThemeId] = useState<LessonPdfThemeId>('navy_gold');

  // Persist logo preferences for new summaries
  useEffect(() => {
    try {
      localStorage.setItem(
        LOGO_PREFS_STORAGE_KEY,
        JSON.stringify({ logoChoice, logoPosition, customLogoDataUrl })
      );
    } catch {
      // Ignore storage quota errors for oversized custom logos
    }
  }, [logoChoice, logoPosition, customLogoDataUrl]);

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isApiConfigOpen, setIsApiConfigOpen] = useState(false);

  // Active preview summary
  const [activeSummary, setActiveSummary] = useState<LessonSummaryData | null>(null);
  const [previewMode, setPreviewMode] = useState<'single' | 'all'>('single');
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [previewScale, setPreviewScale] = useState<number>(0.68);
  const [isEditingMeta, setIsEditingMeta] = useState(false);

  // PDF Export state
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number } | null>(null);
  const [exportTargetSummary, setExportTargetSummary] = useState<LessonSummaryData | null>(null);

  // Library filters
  const [librarySearch, setLibrarySearch] = useState('');
  const [librarySubjectFilter, setLibrarySubjectFilter] = useState('الكل');
  const [summaryToDelete, setSummaryToDelete] = useState<LessonSummaryData | null>(null);

  // Responsive default preview zoom
  useEffect(() => {
    const updateScale = () => {
      const w = window.innerWidth;
      if (w < 460) setPreviewScale(0.42);
      else if (w < 640) setPreviewScale(0.5);
      else if (w < 1024) setPreviewScale(0.62);
      else setPreviewScale(0.72);
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  // Build pages for active preview summary
  const activePages = useMemo(() => {
    if (!activeSummary) return [];
    return buildLessonPdfPages(activeSummary);
  }, [activeSummary]);

  const exportPages = useMemo(() => {
    if (!exportTargetSummary) return [];
    return buildLessonPdfPages(exportTargetSummary);
  }, [exportTargetSummary]);

  useEffect(() => {
    if (currentPageIdx >= activePages.length && activePages.length > 0) {
      setCurrentPageIdx(activePages.length - 1);
    }
  }, [activePages.length, currentPageIdx]);

  // Execute PDF download once off-screen export target mounts
  useEffect(() => {
    if (!exportTargetSummary || !isExportingPdf) return;
    let cancelled = false;

    const runExport = async () => {
      // Allow React to mount all unscaled A4 page elements cleanly
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      if (cancelled) return;

      const container = captureContainerRef.current;
      if (!container) {
        setIsExportingPdf(false);
        setExportTargetSummary(null);
        setExportProgress(null);
        return;
      }

      const nodes = Array.from(container.querySelectorAll('[data-pdf-page="true"]')) as HTMLElement[];
      if (nodes.length === 0) {
        setIsExportingPdf(false);
        setExportTargetSummary(null);
        setExportProgress(null);
        return;
      }

      try {
        await exportA4ElementsToPdf({
          pageElements: nodes,
          fileName: `${exportTargetSummary.title}_${exportTargetSummary.grade || 'Summary'}.pdf`,
          onProgress: (current, total) => {
            if (!cancelled) setExportProgress({ current, total });
          },
        });
        onNotify?.(
          tr(
            `تم تحميل ملف PDF بنجاح (${nodes.length} صفحة)!`,
            `PDF downloaded successfully (${nodes.length} pages)!`
          ),
          'success'
        );
      } catch (err: any) {
        console.error('PDF export error:', err);
        onNotify?.(
          tr(
            `حدث خطأ أثناء تجهيز ملف PDF: ${err?.message || ''}`,
            `Failed to generate PDF: ${err?.message || ''}`
          ),
          'error'
        );
      } finally {
        if (!cancelled) {
          setIsExportingPdf(false);
          setExportTargetSummary(null);
          setExportProgress(null);
        }
      }
    };

    runExport();
    return () => {
      cancelled = true;
    };
  }, [exportTargetSummary, isExportingPdf, onNotify, tr]);

  const handleFilesAdded = async (fileList: FileList | File[]) => {
    setErrorMessage(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const currentSize = uploadedFiles.reduce((acc, f) => acc + f.size, 0);
    let addedSize = 0;
    const newItems: UploadedLessonFile[] = [];

    for (const file of incoming) {
      const lower = file.name.toLowerCase();
      const hasAllowedExt = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
      const hasAllowedMime =
        file.type === 'application/pdf' ||
        file.type === 'application/msword' ||
        file.type === 'application/vnd.ms-powerpoint' ||
        file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        file.type.startsWith('image/') ||
        file.type.startsWith('text/');

      if (!hasAllowedExt && !hasAllowedMime) {
        onNotify?.(
          tr(
            `الملف "${file.name}" غير مدعوم. ارفع PDF أو Word أو PowerPoint أو صور أو ملف نصي.`,
            `File "${file.name}" is not supported. Upload PDF, Word, PowerPoint, images, or text.`
          ),
          'error'
        );
        continue;
      }

      const isCompressibleImage =
        (file.type.startsWith('image/') && file.type !== 'image/svg+xml') ||
        /\.(png|jpe?g|webp)$/i.test(lower);

      if (!isCompressibleImage && currentSize + addedSize + file.size > MAX_TOTAL_BYTES) {
        onNotify?.(
          tr(
            'تجاوز حجم الملفات الحد الأقصى المسموح (18 ميجابايت). يرجى ضغط الملف أو تقليل عدد الملفات.',
            'Total file size exceeds 18MB limit. Please compress or remove some files.'
          ),
          'error'
        );
        break;
      }

      try {
        let data = await readFileAsDataUrl(file);
        let mimeType =
          file.type ||
          (lower.endsWith('.pdf')
            ? 'application/pdf'
            : lower.endsWith('.docx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : lower.endsWith('.doc')
            ? 'application/msword'
            : lower.endsWith('.pptx')
            ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            : lower.endsWith('.ppt')
            ? 'application/vnd.ms-powerpoint'
            : lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')
            ? 'text/plain'
            : 'image/jpeg');
        let finalSize = file.size;

        // Compress large images client-side so uploads stay fast and within proxy limits
        if (mimeType.startsWith('image/') && mimeType !== 'image/svg+xml' && file.size > 700 * 1024) {
          const compressed = await compressImageDataUrl(data, 1600, 0.82);
          data = compressed.dataUrl;
          finalSize = compressed.approxBytes;
          mimeType = compressed.mimeType;
        }

        if (currentSize + addedSize + finalSize > MAX_TOTAL_BYTES) {
          onNotify?.(
            tr(
              'تجاوز حجم الملفات الحد الأقصى المسموح (18 ميجابايت). يرجى ضغط الملف أو تقليل عدد الصور.',
              'Total file size exceeds 18MB limit. Please compress or remove some files.'
            ),
            'error'
          );
          break;
        }

        newItems.push({
          id: `f_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          mimeType,
          size: finalSize,
          data,
        });
        addedSize += finalSize;
      } catch {
        onNotify?.(
          tr(`تعذرت قراءة الملف "${file.name}".`, `Could not read "${file.name}".`),
          'error'
        );
      }
    }

    if (newItems.length > 0) {
      setUploadedFiles((prev) => [...prev, ...newItems]);
      if (!lessonTitle.trim()) {
        const firstClean = newItems[0].name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim();
        if (firstClean.length >= 3 && firstClean.length <= 80) {
          setLessonTitle(firstClean);
        }
      }
    }
  };

  const handleRemoveFile = (id: string) => {
    setUploadedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleGenerate = async () => {
    if (uploadedFiles.length === 0 && !lessonText.trim()) {
      setErrorMessage(
        tr(
          'يرجى رفع ملف الدرس (PDF / صور / نص) أو لصق محتوى الدرس أولاً.',
          'Please upload a lesson file (PDF/images/text) or paste lesson text first.'
        )
      );
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);
    setGenerationStage(
      tr('جاري رفع الملفات وبدء تحليل الدرس...', 'Uploading files and starting lesson analysis...')
    );

    const stageMessages: Record<string, string> = {
      analyzing: tr('جاري قراءة وتحليل ملفات الدرس...', 'Reading and analyzing uploaded lesson files...'),
      structuring: tr(
        'جاري استخراج المفاهيم والقوانين وتنظيم المحاور التفصيلية...',
        'Extracting core concepts, formulas, and structuring chapters...'
      ),
      writing: tr(
        'جاري كتابة الأمثلة المحلولة والأسئلة التدريبية ونموذج الإجابة...',
        'Writing worked examples, practice questions, and answer key...'
      ),
      finalizing: tr(
        'جاري مراجعة التنسيق وتجهيز صفحات A4...',
        'Formatting and paginating the A4 booklet...'
      ),
    };

    try {
      const requestBody = JSON.stringify({
        files: uploadedFiles.map((f) => ({
          name: f.name,
          mimeType: f.mimeType,
          data: f.data,
        })),
        lessonText,
        lessonTitle,
        subject,
        grade,
        term,
        teacherName,
        language: outputLang,
        depth,
        includeFormulas,
        includeComparison,
        includeExamples,
        includeQuiz,
        extraInstructions,
      });

      const clientApiKey = getGeminiApiKey();
      const shouldGoDirect = API_ROUTES.shouldUseClientEngineDirectly() && Boolean(clientApiKey);
      let resultData: any = null;

      const runClientFallback = async () =>
        generateLessonSummaryWithClientGemini(
          {
            files: uploadedFiles.map((f) => ({
              name: f.name,
              mimeType: f.mimeType,
              data: f.data,
            })),
            lessonText,
            lessonTitle,
            subject,
            grade,
            term,
            teacherName,
            language: outputLang,
            depth,
            includeFormulas,
            includeComparison,
            includeExamples,
            includeQuiz,
            extraInstructions,
          },
          (stage) => {
            if (isMountedRef.current && stageMessages[stage]) {
              setGenerationStage(stageMessages[stage]);
            }
          }
        );

      if (shouldGoDirect) {
        resultData = await runClientFallback();
      } else {
        // Step 1: Start background job (tries /Records/api/* and /api/* automatically on 404/405)
        const { response: startResponse, base: matchedBase } = await fetchApiWithFallback(
          '/api/generate-lesson-summary/start',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
          },
          { retryOnNetworkError: true, retryDelayMs: 1200 }
        );

        const startPayload = await parseJsonSafe(startResponse);

        if (startResponse.status === 405) {
          if (clientApiKey) {
            resultData = await runClientFallback();
          } else {
            throw new Error(
              tr(
                'لتشغيل تلخيص الدروس خارج وضع المعاينة (في التطبيق المثبت)، افتح «منصة الامتحانات» واضغط زر «الربط و Gemini» ثم أدخل مفتاح Gemini API مرة واحدة وسيعمل التلخيص والفيديو تلقائياً.',
                'To use lesson summaries in the installed/external app, open the Exam Platform, click "API & Gemini", and save your Gemini API key once.'
              )
            );
          }
        } else if (startResponse.status === 404) {
          // Fallback for older server instances without async job endpoints
          const fallbackRes = await fetchApiWithFallback('/api/generate-lesson-summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
          });
          const syncResponse = fallbackRes.response;
          const syncPayload = await parseJsonSafe(syncResponse);
          if (syncResponse.status === 405) {
            if (clientApiKey) {
              resultData = await runClientFallback();
            } else {
              throw new Error(
                tr(
                  'لتشغيل تلخيص الدروس خارج وضع المعاينة (في التطبيق المثبت)، افتح «منصة الامتحانات» واضغط زر «الربط و Gemini» ثم أدخل مفتاح Gemini API مرة واحدة.',
                  'To use lesson summaries in the installed/external app, open the Exam Platform, click "API & Gemini", and save your Gemini API key once.'
                )
              );
            }
          } else {
            if (!syncResponse.ok || !syncPayload?.success || !syncPayload?.data) {
              throw new Error(
                syncPayload?.error ||
                  tr('تعذر إعداد ملخص الدرس. يرجى المحاولة مرة أخرى.', 'Failed to generate lesson summary. Please try again.')
              );
            }
            resultData = syncPayload.data;
          }
        } else {
          if (!startResponse.ok || !startPayload?.success || !startPayload?.jobId) {
            throw new Error(
              startPayload?.error ||
                tr('تعذر بدء عملية تلخيص الدرس. يرجى المحاولة مرة أخرى.', 'Failed to start lesson summary job. Please try again.')
            );
          }

          // Step 2: Poll job status on the exact base that accepted /start
          const jobId = startPayload.jobId as string;
          const statusEndpoint = `${matchedBase}/api/generate-lesson-summary/status/${encodeURIComponent(jobId)}`;

        const startedAt = Date.now();
        const MAX_WAIT_MS = 4 * 60 * 1000; // 4 minutes safety ceiling
        let consecutiveNetworkErrors = 0;

        while (isMountedRef.current) {
          if (Date.now() - startedAt > MAX_WAIT_MS) {
            throw new Error(
              tr(
                'استغرق تجهيز الملخص وقتاً أطول من المعتاد. يرجى تقليل حجم الملف أو اختيار عمق «قياسي/مفصّل» والمحاولة مرة أخرى.',
                'Summary generation took longer than expected. Try a smaller file or Standard/Detailed depth.'
              )
            );
          }

          await new Promise((r) => setTimeout(r, 2200));
          if (!isMountedRef.current) return;

          let pollRes: Response;
          try {
            pollRes = await fetch(statusEndpoint, { method: 'GET', cache: 'no-store' });
            consecutiveNetworkErrors = 0;
          } catch (netErr) {
            consecutiveNetworkErrors += 1;
            if (consecutiveNetworkErrors >= 6) {
              throw netErr;
            }
            await new Promise((r) => setTimeout(r, 1000 * consecutiveNetworkErrors));
            continue;
          }

          if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504) {
            consecutiveNetworkErrors += 1;
            if (consecutiveNetworkErrors >= 6) {
              throw new Error(
                tr(
                  'انقطع الاتصال بالخادم مؤقتاً. يرجى المحاولة مرة أخرى بعد لحظات.',
                  'Server connection was interrupted. Please try again shortly.'
                )
              );
            }
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }

          const pollPayload = await parseJsonSafe(pollRes);
          if (!pollRes.ok || !pollPayload?.success) {
            throw new Error(
              pollPayload?.error ||
                tr('تعذر متابعة حالة تلخيص الدرس.', 'Could not check summary generation status.')
            );
          }

          if (pollPayload.stage && stageMessages[pollPayload.stage]) {
            setGenerationStage(stageMessages[pollPayload.stage]);
          }

          if (pollPayload.status === 'done' && pollPayload.data) {
            resultData = pollPayload.data;
            break;
          }

          if (pollPayload.status === 'error') {
            throw new Error(
              pollPayload.error ||
                tr('تعذر إعداد ملخص الدرس. يرجى المحاولة مرة أخرى.', 'Failed to generate lesson summary. Please try again.')
            );
          }
        }
        }
      }

      if (!resultData || !isMountedRef.current) return;

      const now = new Date().toISOString();
      const raw: LessonSummaryData = {
        ...resultData,
        id: `sum_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        themeId,
        showLogo: logoChoice !== 'none',
        logoChoice,
        logoPosition,
        ...(logoChoice === 'custom' && customLogoDataUrl ? { customLogoDataUrl } : {}),
        ...(coverImageDataUrl ? { coverImageDataUrl } : {}),
        coverImageMode,
        createdAt: now,
        updatedAt: now,
      };
      const builtPages = buildLessonPdfPages(raw);
      raw.pageCount = builtPages.length;

      setActiveSummary(raw);
      setCurrentPageIdx(0);
      setIsEditingMeta(false);

      // Save automatically to library (Firestore + local cache)
      await onSaveSummary(raw);

      onNotify?.(
        tr(
          `تم إعداد ملخص الدرس بنجاح في ${builtPages.length} صفحة A4 جاهزة للتحميل!`,
          `Summary created successfully (${builtPages.length} A4 pages ready to download)!`
        ),
        'success'
      );
    } catch (err: any) {
      console.error('Lesson summary error:', err);
      const isNetworkFailure =
        err?.name === 'TypeError' && /failed to fetch|networkerror|load failed/i.test(err?.message || '');
      const friendlyMsg = isNetworkFailure
        ? tr(
            'تعذر الاتصال بالخادم أثناء إرسال الملف أو استقبال النتيجة. جرّب تقليل حجم الملف المرفوع (أو تقسيم PDF الكبير) أو أعد المحاولة بعد لحظات.',
            'Could not reach the server while uploading or fetching the summary. Try a smaller file or retry in a moment.'
          )
        : err?.message ||
          tr('حدث خطأ أثناء الاتصال بالخادم لتلخيص الدرس.', 'Error while generating lesson summary.');
      if (isMountedRef.current) {
        setErrorMessage(friendlyMsg);
      }
    } finally {
      if (isMountedRef.current) {
        setIsGenerating(false);
        setGenerationStage('');
      }
    }
  };

  const handleTriggerPdfDownload = (target?: LessonSummaryData) => {
    const chosen = target || activeSummary;
    if (!chosen || isExportingPdf) return;
    setExportTargetSummary(chosen);
    setExportProgress({ current: 0, total: buildLessonPdfPages(chosen).length });
    setIsExportingPdf(true);
  };

  const handleThemeChange = (nextTheme: LessonPdfThemeId) => {
    setThemeId(nextTheme);
    if (activeSummary) {
      const updated = { ...activeSummary, themeId: nextTheme, updatedAt: new Date().toISOString() };
      setActiveSummary(updated);
      onSaveSummary(updated).catch(() => {});
    }
  };

  const applyLogoUpdate = (patch: {
    logoChoice?: LessonLogoChoice;
    logoPosition?: LessonLogoPosition;
    customLogoDataUrl?: string;
  }) => {
    const nextChoice = patch.logoChoice ?? logoChoice;
    const nextPos = patch.logoPosition ?? logoPosition;
    const nextCustom = patch.customLogoDataUrl !== undefined ? patch.customLogoDataUrl : customLogoDataUrl;

    if (patch.logoChoice !== undefined) setLogoChoice(nextChoice);
    if (patch.logoPosition !== undefined) setLogoPosition(nextPos);
    if (patch.customLogoDataUrl !== undefined) setCustomLogoDataUrl(nextCustom);

    if (activeSummary) {
      const updated: LessonSummaryData = {
        ...activeSummary,
        showLogo: nextChoice !== 'none',
        logoChoice: nextChoice,
        logoPosition: nextPos,
        customLogoDataUrl: nextChoice === 'custom' && nextCustom ? nextCustom : undefined,
        updatedAt: new Date().toISOString(),
      };
      setActiveSummary(updated);
      onSaveSummary(updated).catch(() => {});
    }
  };

  const handleCustomLogoUpload = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.(
        tr('يرجى اختيار ملف صورة (PNG / JPG / SVG / WEBP).', 'Please select an image file (PNG / JPG / SVG / WEBP).'),
        'error'
      );
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      onNotify?.(
        tr(
          'حجم الشعار كبير (الحد الأقصى 500 كيلوبايت) لضمان سرعة الحفظ والتصدير.',
          'Logo image is too large (max 500 KB) to keep saving and exporting fast.'
        ),
        'error'
      );
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      applyLogoUpdate({ logoChoice: 'custom', customLogoDataUrl: dataUrl });
      onNotify?.(tr('تم تحميل شعار المكان بنجاح.', 'Workplace logo uploaded.'), 'success');
    } catch {
      onNotify?.(tr('تعذرت قراءة صورة الشعار.', 'Could not read logo image.'), 'error');
    }
  };

  const normalizedBaseUrl = (import.meta.env.BASE_URL || '/').endsWith('/')
    ? import.meta.env.BASE_URL || '/'
    : `${import.meta.env.BASE_URL}/`;

  const renderLogoControlPanel = (compact = false) => {
    const logoOptions: Array<{ id: LessonLogoChoice; label: string; thumb?: string }> = [
      {
        id: 'institute',
        label: tr('THE WAY (الشرف)', 'THE WAY'),
        thumb: `${normalizedBaseUrl}the-way-institute-logo.svg`,
      },
      {
        id: 'teacher',
        label: tr('شعار الأستاذ', 'Teacher'),
        thumb: `${normalizedBaseUrl}teacher-logo.jpg`,
      },
      {
        id: 'custom',
        label: tr('شعار مخصص', 'Custom'),
        thumb: customLogoDataUrl || undefined,
      },
      {
        id: 'none',
        label: tr('بدون شعار', 'No Logo'),
      },
    ];

    const positionOptions: Array<{ id: LessonLogoPosition; label: string; icon: React.ReactNode }> = [
      { id: 'auto', label: tr('تلقائي', 'Auto'), icon: <Sparkle className="w-3.5 h-3.5" /> },
      { id: 'right', label: tr('يمين', 'Right'), icon: <AlignRight className="w-3.5 h-3.5" /> },
      { id: 'center', label: tr('وسط', 'Center'), icon: <AlignCenter className="w-3.5 h-3.5" /> },
      { id: 'left', label: tr('يسار', 'Left'), icon: <AlignLeft className="w-3.5 h-3.5" /> },
    ];

    return (
      <div className={compact ? 'space-y-2' : 'pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-amber-500" />
            <span>{tr('شعار المكان أعلى الصفحات:', 'Header Workplace Logo:')}</span>
          </label>
          <input
            ref={logoFileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              handleCustomLogoUpload(f);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => logoFileInputRef.current?.click()}
              className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
            >
              {customLogoDataUrl ? tr('تغيير الشعار المرفوع', 'Change Logo') : tr('رفع صورة شعار', 'Upload Logo')}
            </button>
            {customLogoDataUrl && (
              <button
                type="button"
                onClick={() => {
                  applyLogoUpdate({ logoChoice: 'none', customLogoDataUrl: '' });
                  onNotify?.(tr('تم حذف الشعار المخصص.', 'Custom logo deleted.'), 'info');
                }}
                className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                {tr('حذف الشعار', 'Delete Logo')}
              </button>
            )}
          </div>
        </div>

        <div className={compact ? 'flex flex-wrap items-center gap-1.5' : 'grid grid-cols-2 gap-2'}>
          {logoOptions.map((opt) => {
            const selected = logoChoice === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  if (opt.id === 'custom' && !customLogoDataUrl) {
                    applyLogoUpdate({ logoChoice: 'custom' });
                    logoFileInputRef.current?.click();
                  } else {
                    applyLogoUpdate({ logoChoice: opt.id });
                  }
                }}
                className={`inline-flex items-center gap-1.5 ${
                  compact ? 'px-2.5 py-1.5 rounded-xl text-[11px]' : 'p-2 rounded-xl text-[11px]'
                } font-bold border transition cursor-pointer ${
                  selected
                    ? 'border-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-300 ring-1 ring-amber-500/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt.thumb ? (
                  <img
                    src={opt.thumb}
                    alt=""
                    className={`rounded-md bg-white border border-slate-200 shrink-0 ${
                      opt.id === 'teacher' ? 'w-5 h-5 object-cover' : 'w-7 h-5 object-contain p-0.5'
                    }`}
                  />
                ) : (
                  <span className="w-5 h-5 rounded-md bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0 text-[10px]">
                    {opt.id === 'custom' ? '+' : '—'}
                  </span>
                )}
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>

        {logoChoice !== 'none' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 me-1">
              {tr('موضع الشعار:', 'Position:')}
            </span>
            <div className="inline-flex flex-wrap bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl gap-0.5 max-w-full">
              {positionOptions.map((pos) => {
                const selected = logoPosition === pos.id;
                return (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => applyLogoUpdate({ logoPosition: pos.id })}
                    title={
                      pos.id === 'auto'
                        ? tr('تلقائي حسب لغة النص والمكان الفارغ', 'Auto based on text language & empty corner')
                        : pos.label
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      selected
                        ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {pos.icon}
                    <span>{pos.label}</span>
                  </button>
                );
              })}
            </div>
            {logoPosition === 'auto' && !compact && (
              <span className="text-[10.5px] text-slate-400">
                {tr('يسار للعربي، يمين للإنجليزي', 'Left for Arabic, Right for English')}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  const applyCoverImageUpdate = (patch: {
    coverImageDataUrl?: string;
    coverImageMode?: LessonCoverImageMode;
  }) => {
    const nextImg = patch.coverImageDataUrl !== undefined ? patch.coverImageDataUrl : coverImageDataUrl;
    const nextMode = patch.coverImageMode ?? coverImageMode;

    if (patch.coverImageDataUrl !== undefined) setCoverImageDataUrl(nextImg);
    if (patch.coverImageMode !== undefined) setCoverImageMode(nextMode);

    if (activeSummary) {
      const updated: LessonSummaryData = {
        ...activeSummary,
        coverImageDataUrl: nextImg || undefined,
        coverImageMode: nextImg === DESIGNED_COVER_SENTINEL ? undefined : nextMode,
        updatedAt: new Date().toISOString(),
      };
      setActiveSummary(updated);
      onSaveSummary(updated).catch(() => {});
    }
  };

  const handleCoverImageUpload = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.(
        tr('يرجى اختيار ملف صورة للغلاف (PNG / JPG / WEBP).', 'Please select an image file for the cover (PNG / JPG / WEBP).'),
        'error'
      );
      return;
    }
    try {
      const rawUrl = await readFileAsDataUrl(file);
      // Compress smoothly to keep Firestore documents fast and well under 1MB
      let result = await compressImageDataUrl(rawUrl, 1400, 0.84);
      if (result.dataUrl.length > 680 * 1024) {
        result = await compressImageDataUrl(rawUrl, 1100, 0.72);
      }
      if (result.dataUrl.length > 820 * 1024) {
        result = await compressImageDataUrl(rawUrl, 900, 0.62);
      }
      applyCoverImageUpdate({ coverImageDataUrl: result.dataUrl, coverImageMode: 'full' });
      if (activeSummary) {
        setCurrentPageIdx(0);
      }
      onNotify?.(
        tr('تم تعيين الصورة كغلاف للمذكرة بنجاح!', 'Cover image applied to the booklet!'),
        'success'
      );
    } catch {
      onNotify?.(
        tr('تعذرت قراءة صورة الغلاف.', 'Could not read the cover image.'),
        'error'
      );
    }
  };

  const renderCoverImageControlPanel = (compact = false) => {
    const coverInfo = resolveSummaryCoverInfo(coverImageDataUrl);
    const hasCustomCover = !coverInfo.isDefault && !coverInfo.isDesigned;
    const modeOptions: Array<{ id: LessonCoverImageMode; label: string }> = coverInfo.isDefault
      ? [
          { id: 'background', label: tr('مع عنوان الدرس داخل الإطار', 'With Title in Frame') },
          { id: 'full', label: tr('بدون نص (جاهز للطباعة)', 'Plain Cover (Print)') },
        ]
      : [
          { id: 'full', label: tr('غلاف كامل بالصورة', 'Full Cover') },
          { id: 'background', label: tr('خلفية مع النص', 'Background + Title') },
          { id: 'banner', label: tr('صورة داخل الغلاف', 'Banner Inside') },
        ];

    return (
      <div className={compact ? 'space-y-2' : 'pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-amber-500" />
            <span>{tr('غلاف المذكرة:', 'Booklet Cover:')}</span>
            {coverInfo.isDefault && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                {tr('افتراضي', 'Default')}
              </span>
            )}
          </label>
          <input
            ref={coverFileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              handleCoverImageUpload(f);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => coverFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold transition cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{hasCustomCover ? tr('تغيير الغلاف من الجهاز', 'Change from Device') : tr('اختيار غلاف آخر من الجهاز', 'Choose Cover from Device')}</span>
            </button>
            {!coverInfo.isDefault && (
              <button
                type="button"
                onClick={() => {
                  applyCoverImageUpdate({ coverImageDataUrl: '', coverImageMode: 'background' });
                  if (activeSummary) setCurrentPageIdx(0);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition cursor-pointer"
              >
                {tr('استعادة الافتراضي', 'Reset Default')}
              </button>
            )}
            {!coverInfo.isDesigned && (
              <button
                type="button"
                onClick={() => {
                  applyCoverImageUpdate({ coverImageDataUrl: DESIGNED_COVER_SENTINEL });
                  if (activeSummary) setCurrentPageIdx(0);
                }}
                className="text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:underline px-1 cursor-pointer"
              >
                {tr('غلاف ملون', 'Colored Cover')}
              </button>
            )}
          </div>
        </div>

        {coverInfo.url && (
          <div className={`flex ${compact ? 'flex-wrap items-center gap-2.5' : 'items-center gap-3 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700'}`}>
            <img
              src={coverInfo.url}
              alt="Cover preview"
              className={`w-12 h-16 rounded-lg border border-slate-300 dark:border-slate-600 shadow-xs shrink-0 bg-white ${
                coverInfo.isDefault ? 'object-contain' : 'object-cover'
              }`}
            />
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {coverInfo.isDefault
                  ? tr('طريقة عرض الغلاف الافتراضي:', 'Default Cover Display:')
                  : tr('طريقة عرض صورة الغلاف:', 'Cover Display Style:')}
              </span>
              <div className="flex flex-wrap gap-1">
                {modeOptions.map((m) => {
                  const selected = coverImageMode === m.id || (coverInfo.isDefault && m.id === 'background' && coverImageMode !== 'full');
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        applyCoverImageUpdate({ coverImageMode: m.id });
                        if (activeSummary) setCurrentPageIdx(0);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        selected
                          ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-amber-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const handleSaveMetaEdits = async () => {
    if (!activeSummary) return;
    const updated: LessonSummaryData = {
      ...activeSummary,
      pageCount: activePages.length,
      updatedAt: new Date().toISOString(),
    };
    setActiveSummary(updated);
    await onSaveSummary(updated);
    setIsEditingMeta(false);
    onNotify?.(tr('تم حفظ تعديلات الغلاف والتفاصيل.', 'Summary details saved.'), 'success');
  };

  const handleStartFresh = () => {
    setActiveSummary(null);
    setUploadedFiles([]);
    setLessonText('');
    setLessonTitle('');
    setExtraInstructions('');
    setCoverImageDataUrl('');
    setCoverImageMode('background');
    setErrorMessage(null);
    setCurrentPageIdx(0);
    setActiveTab('create');
  };

  const librarySubjects = useMemo(() => {
    const set = new Set<string>();
    savedSummaries.forEach((s) => {
      if (s.subject) set.add(s.subject);
    });
    return Array.from(set);
  }, [savedSummaries]);

  const filteredLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return [...savedSummaries]
      .filter((s) => {
        if (librarySubjectFilter !== 'الكل' && s.subject !== librarySubjectFilter) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          (s.subject || '').toLowerCase().includes(q) ||
          (s.grade || '').toLowerCase().includes(q) ||
          (s.subtitle || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [savedSummaries, librarySearch, librarySubjectFilter]);

  const depthOptions: Array<{
    id: LessonSummaryDepth;
    title: string;
    pages: string;
    desc: string;
    recommended?: boolean;
  }> = [
    {
      id: 'standard',
      title: tr('ملخص قياسي', 'Standard'),
      pages: tr('6 – 8 صفحات', '6–8 Pages'),
      desc: tr('محاور واضحة، قوانين، مقارنة، أمثلة وأسئلة سريعة', 'Clear chapters, rules, table, examples & quick quiz'),
    },
    {
      id: 'detailed',
      title: tr('ملخص مفصّل وموسّع', 'Detailed'),
      pages: tr('9 – 12 صفحة', '9–12 Pages'),
      desc: tr('شرح معمّق، تعريفات، جداول، أمثلة خطوة بخطوة وبنك أسئلة', 'Deep explanations, glossary, tables, worked examples & quiz'),
      recommended: true,
    },
    {
      id: 'comprehensive',
      title: tr('مذكرة شاملة كاملة', 'Comprehensive'),
      pages: tr('12 – 16+ صفحة', '12–16+ Pages'),
      desc: tr('تغطية كاملة لكل تفاصيل الدرس وحالاته مع بنك أسئلة كامل', 'Full textbook-style booklet covering every edge case & full bank'),
    },
  ];

  const availableSubjects = useMemo(() => {
    const set = new Set<string>(settings.subjects || []);
    return Array.from(set);
  }, [settings.subjects]);

  return (
    <div dir={dir} className="space-y-6 pb-20 lg:pb-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {tr('ملخصات الدروس PDF', 'Lesson Summaries PDF Studio')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {tr(
                'ارفع ملف الدرس (PDF أو صور أو نص) لتحويله إلى مذكرة ملخصة ومرتّبة بعدد صفحات كبير جاهزة للتحميل والطباعة.',
                'Upload any lesson (PDF, images, or notes) to generate a comprehensive multi-page A4 PDF study booklet ready to download.'
              )}
            </p>
          </div>
        </div>

        {/* Tab Toggle */}
        <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              activeTab === 'create'
                ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>{tr('إنشاء ملخص جديد', 'New Summary')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              activeTab === 'library'
                ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            <span>
              {tr('مكتبة الملخصات', 'Saved Library')} ({savedSummaries.length})
            </span>
          </button>
        </div>
      </div>

      {/* =========================================================
          CREATE TAB
          ========================================================= */}
      {activeTab === 'create' && (
        <div className="space-y-6">
          {/* Show Upload Builder when no active summary (or allow collapsing back to form) */}
          {!activeSummary && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Left/Main Column: Upload + Direct Text */}
              <div className="xl:col-span-7 space-y-5">
                {/* Upload Dropzone */}
                <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <UploadCloud className="w-5 h-5 text-amber-500" />
                      <span>{tr('1. رفع ملف أو صور الدرس', '1. Upload Lesson File or Images')}</span>
                    </h3>
                    <span className="text-[11px] font-bold text-slate-400">
                      PDF • Word • PowerPoint • PNG • JPG • TXT
                    </span>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      if (e.dataTransfer.files?.length) {
                        handleFilesAdded(e.dataTransfer.files);
                      }
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center cursor-pointer transition-all ${
                      isDragging
                        ? 'border-amber-500 bg-amber-500/10 scale-[1.01]'
                        : 'border-slate-300 dark:border-slate-700 hover:border-amber-500/70 hover:bg-amber-50/40 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,application/pdf,application/msword,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/*,text/plain"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          handleFilesAdded(e.target.files);
                          e.target.value = '';
                        }
                      }}
                    />
                    <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                      <UploadCloud className="w-7 h-7" />
                    </div>
                    <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                      {tr('اضغط لاختيار ملفات الدرس أو اسحبها هنا', 'Click to choose lesson files or drag & drop here')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {tr(
                        'يمكنك رفع PDF أو ملف Word أو عرض PowerPoint أو صور صفحات الكتاب أو نص (حتى 18 ميجابايت)',
                        'Upload PDF, Word (.doc/.docx), PowerPoint (.ppt/.pptx), textbook photos, or text notes (up to 18 MB)'
                      )}
                    </p>
                  </div>

                  {/* Uploaded Files List */}
                  {uploadedFiles.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                        <span>
                          {tr('الملفات المرفوعة:', 'Uploaded Files:')} ({uploadedFiles.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setUploadedFiles([])}
                          className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          {tr('مسح الكل', 'Clear All')}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {uploadedFiles.map((f) => {
                          const lowerName = f.name.toLowerCase();
                          const isPdf = f.mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
                          const isWord =
                            lowerName.endsWith('.docx') ||
                            lowerName.endsWith('.doc') ||
                            f.mimeType === 'application/msword' ||
                            f.mimeType.includes('wordprocessingml');
                          const isPpt =
                            lowerName.endsWith('.pptx') ||
                            lowerName.endsWith('.ppt') ||
                            f.mimeType === 'application/vnd.ms-powerpoint' ||
                            f.mimeType.includes('presentationml');
                          const isImg = f.mimeType.startsWith('image/');
                          return (
                            <div
                              key={f.id}
                              className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isImg ? (
                                  <img
                                    src={f.data}
                                    alt={f.name}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                  />
                                ) : isWord ? (
                                  <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-blue-600/15 text-blue-700 dark:text-blue-400 font-black text-xs">
                                    W
                                  </div>
                                ) : isPpt ? (
                                  <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-orange-500/15 text-orange-700 dark:text-orange-400 font-black text-xs">
                                    P
                                  </div>
                                ) : (
                                  <div
                                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                                      isPdf
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                                    }`}
                                  >
                                    {isPdf ? <FileText className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {f.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                    {formatBytes(f.size)}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveFile(f.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer shrink-0"
                                title={tr('إزالة الملف', 'Remove file')}
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Direct Text Input */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      {tr(
                        'أو الصق نص الدرس / الملاحظات مباشرة (اختياري مع الملف أو بدونه):',
                        'Or paste lesson text / notes directly (optional alongside or without files):'
                      )}
                    </label>
                    <textarea
                      rows={5}
                      value={lessonText}
                      onChange={(e) => setLessonText(e.target.value)}
                      placeholder={tr(
                        'الصق محتوى الدرس، الشرح، القوانين، أو نقاط الفصل هنا...',
                        'Paste lesson content, explanations, laws, or chapter notes here...'
                      )}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs sm:text-sm leading-relaxed focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {/* Metadata & Extra Instructions */}
                <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Edit3 className="w-5 h-5 text-indigo-500" />
                    <span>{tr('2. بيانات غلاف المذكرة وتوجيهات التلخيص', '2. Booklet Metadata & Instructions')}</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {tr('عنوان الدرس (اختياري — يُكتشف تلقائياً إن تُرك فارغاً):', 'Lesson Title (auto-detected if left blank):')}
                      </label>
                      <input
                        type="text"
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        placeholder={tr('مثال: قوانين نيوتن للحركة / الدوال المثلثية', 'e.g., Newton’s Laws of Motion')}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs sm:text-sm font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {tr('المادة الدراسية:', 'Subject:')}
                      </label>
                      <input
                        list="lesson-summary-subjects"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder={tr('مثال: الفيزياء / الرياضيات', 'e.g., Physics / Math')}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none focus:border-amber-500"
                      />
                      <datalist id="lesson-summary-subjects">
                        {availableSubjects.map((s) => (
                          <option key={s} value={s}>
                            {translateSubject(s, lang)}
                          </option>
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {tr('الصف الدراسي:', 'Grade Level:')}
                      </label>
                      <input
                        list="lesson-summary-grades"
                        value={grade}
                        onChange={(e) => setGrade(e.target.value)}
                        placeholder={tr('يُكتشف تلقائياً أو اختر صفاً', 'Auto-detect or select grade')}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none focus:border-amber-500"
                      />
                      <datalist id="lesson-summary-grades">
                        {(settings.grades || []).map((g) => (
                          <option key={g} value={g}>
                            {translateGrade(g, lang)}
                          </option>
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {tr('الفصل الدراسي:', 'Term:')}
                      </label>
                      <select
                        value={term}
                        onChange={(e) => setTerm(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold cursor-pointer"
                      >
                        <option value="">{tr('عام / غير محدد', 'General / Unspecified')}</option>
                        {ACADEMIC_TERMS.map((t) => (
                          <option key={t} value={t}>
                            {translateTerm(t, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {tr('اسم المعلم في الغلاف والتذييل:', 'Teacher Name (Cover & Footer):')}
                      </label>
                      <input
                        type="text"
                        value={teacherName}
                        onChange={(e) => setTeacherName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {tr('ملاحظات أو تعليمات إضافية للتلخيص (اختياري):', 'Extra Instructions (Optional):')}
                      </label>
                      <textarea
                        rows={2}
                        value={extraInstructions}
                        onChange={(e) => setExtraInstructions(e.target.value)}
                        placeholder={tr(
                          'مثال: ركز على حل مسائل الرسم البياني، واذكر التحويلات بين الوحدات بوضوح...',
                          'e.g., Focus on graph problems and unit conversions...'
                        )}
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Depth, Language, Content Sections, Theme & Generate Button */}
              <div className="xl:col-span-5 space-y-5">
                {/* Depth / Target Pages */}
                <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3.5">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Layers className="w-5 h-5 text-emerald-500" />
                    <span>{tr('3. حجم وعمق الملخص (عدد الصفحات)', '3. Booklet Depth & Page Count')}</span>
                  </h3>

                  <div className="space-y-2">
                    {depthOptions.map((opt) => {
                      const selected = depth === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDepth(opt.id)}
                          className={`w-full p-3.5 rounded-2xl border text-start transition cursor-pointer flex items-start justify-between gap-2 ${
                            selected
                              ? 'bg-amber-500/10 border-amber-500 ring-1 ring-amber-500/30'
                              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                                {opt.title}
                              </span>
                              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-300">
                                {opt.pages}
                              </span>
                              {opt.recommended && (
                                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                  {tr('موصى به', 'Recommended')}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              {opt.desc}
                            </p>
                          </div>
                          <CheckCircle2
                            className={`w-5 h-5 shrink-0 mt-0.5 ${
                              selected ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Output Language */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">
                      {tr('لغة ملف PDF:', 'PDF Output Language:')}
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'ar' as const, label: tr('العربية', 'Arabic') },
                        { id: 'en' as const, label: 'English' },
                        { id: 'bilingual' as const, label: tr('عربي + مصطلحات EN', 'Arabic + EN Terms') },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setOutputLang(item.id)}
                          className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                            outputLang === item.id
                              ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-slate-900 dark:border-amber-500'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Included Sections */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      {tr('أقسام المذكرة الإضافية:', 'Included Sections:')}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        {
                          checked: includeFormulas,
                          toggle: setIncludeFormulas,
                          label: tr('القوانين والقواعد', 'Formulas & Rules'),
                        },
                        {
                          checked: includeComparison,
                          toggle: setIncludeComparison,
                          label: tr('جداول المقارنات', 'Comparison Tables'),
                        },
                        {
                          checked: includeExamples,
                          toggle: setIncludeExamples,
                          label: tr('أمثلة محلولة بالخطوات', 'Worked Examples'),
                        },
                        {
                          checked: includeQuiz,
                          toggle: setIncludeQuiz,
                          label: tr('بنك أسئلة + نموذج إجابة', 'Quiz & Answer Key'),
                        },
                      ].map((sec, idx) => (
                        <label
                          key={idx}
                          className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={sec.checked}
                            onChange={(e) => sec.toggle(e.target.checked)}
                            className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                          />
                          <span>{sec.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* PDF Design Theme */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Palette className="w-4 h-4 text-amber-500" />
                      <span>{tr('تصميم وألوان صفحات PDF:', 'PDF Visual Theme:')}</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.values(LESSON_PDF_THEMES).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setThemeId(t.id)}
                          className={`p-2 rounded-xl border text-start flex items-center gap-2 transition cursor-pointer ${
                            themeId === t.id
                              ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/30'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded-md border border-slate-300 shrink-0"
                            style={{ background: t.coverBg }}
                          />
                          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                            {lang === 'en' ? t.nameEn : t.nameAr}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Workplace Logo & Position Selector */}
                  {renderLogoControlPanel(false)}

                  {/* Custom Cover Image Uploader */}
                  {renderCoverImageControlPanel(false)}

                  {/* Error Message */}
                  {errorMessage && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold space-y-2.5">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                      </div>
                      {/Gemini|الربط|405/i.test(errorMessage) && (
                        <button
                          type="button"
                          onClick={() => setIsApiConfigOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{tr('فتح الربط المباشر الآن', 'Open Direct Connection Now')}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Generate CTA */}
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={isGenerating || (uploadedFiles.length === 0 && !lessonText.trim())}
                    className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>{tr('جاري إعداد المذكرة...', 'Generating Booklet...')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5" />
                        <span>{tr('تلخيص الدرس وتحضير ملف PDF', 'Summarize & Build PDF Booklet')}</span>
                      </>
                    )}
                  </button>

                  {isGenerating && (
                    <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200 space-y-1.5">
                      <div className="font-extrabold flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                        <span>{generationStage}</span>
                      </div>
                      <p className="text-[11px] opacity-80">
                        {tr(
                          'يستغرق إعداد المذكرات الكبيرة (9–16 صفحة) حوالي 20 إلى 50 ثانية لضمان جودة الشرح والأمثلة والأسئلة.',
                          'Comprehensive booklets (9–16 pages) usually take 20–50 seconds for thorough explanations and exercises.'
                        )}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =========================================================
              INTERACTIVE A4 PDF STUDIO PREVIEW (after generation or opening from library)
              ========================================================= */}
          {activeSummary && (
            <div className="space-y-5">
              {/* Studio Control Bar */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                        {activePages.length} {tr('صفحة A4 جاهزة', 'A4 Pages Ready')}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {[activeSummary.subject, activeSummary.grade].filter(Boolean).join(' • ')}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-xl font-black text-slate-900 dark:text-white truncate">
                      {activeSummary.title}
                    </h3>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTriggerPdfDownload(activeSummary)}
                      disabled={isExportingPdf}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs sm:text-sm font-black shadow-md shadow-emerald-600/20 cursor-pointer transition disabled:opacity-60"
                    >
                      {isExportingPdf ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {exportProgress
                              ? tr(
                                  `جاري التصدير (${exportProgress.current}/${exportProgress.total})...`,
                                  `Exporting (${exportProgress.current}/${exportProgress.total})...`
                                )
                              : tr('جاري تجهيز PDF...', 'Building PDF...')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          <span>
                            {tr(`تحميل PDF (${activePages.length} صفحة)`, `Download PDF (${activePages.length} pp)`)}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer transition"
                      title={tr('طباعة أو حفظ PDF متجه عبر المتصفح', 'Print or save vector PDF via browser')}
                    >
                      <Printer className="w-4 h-4" />
                      <span className="hidden sm:inline">{tr('طباعة', 'Print')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsEditingMeta((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition border ${
                        isEditingMeta
                          ? 'bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-300'
                          : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>{tr('تعديل الغلاف', 'Edit Cover')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleStartFresh}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold cursor-pointer transition"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{tr('ملخص درس آخر', 'New Lesson')}</span>
                    </button>
                  </div>
                </div>

                {/* Inline Cover Editor */}
                {isEditingMeta && (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('العنوان الرئيسي', 'Title')}
                      </label>
                      <input
                        type="text"
                        value={activeSummary.title}
                        onChange={(e) => setActiveSummary({ ...activeSummary, title: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('العنوان الفرعي', 'Subtitle')}
                      </label>
                      <input
                        type="text"
                        value={activeSummary.subtitle}
                        onChange={(e) => setActiveSummary({ ...activeSummary, subtitle: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('المادة', 'Subject')}
                      </label>
                      <input
                        type="text"
                        value={activeSummary.subject}
                        onChange={(e) => setActiveSummary({ ...activeSummary, subject: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('الصف', 'Grade')}
                      </label>
                      <input
                        type="text"
                        value={activeSummary.grade}
                        onChange={(e) => setActiveSummary({ ...activeSummary, grade: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('اسم المعلم', 'Teacher Name')}
                      </label>
                      <input
                        type="text"
                        value={activeSummary.teacherName}
                        onChange={(e) => setActiveSummary({ ...activeSummary, teacherName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={handleSaveMetaEdits}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        <Save className="w-4 h-4" />
                        <span>{tr('حفظ التعديل', 'Save')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Export Progress Bar */}
                {isExportingPdf && exportProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <span>
                        {tr(
                          `جاري تجهيز الصفحة ${exportProgress.current} من ${exportProgress.total} بجودة طباعة عالية...`,
                          `Rendering page ${exportProgress.current} of ${exportProgress.total} in print quality...`
                        )}
                      </span>
                      <span className="font-mono">
                        {Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
                        style={{
                          width: `${Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Theme Switcher + View Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Palette className="w-4 h-4 text-slate-400 me-1" />
                    {Object.values(LESSON_PDF_THEMES).map((t) => {
                      const active = (activeSummary.themeId || 'navy_gold') === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleThemeChange(t.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                            active
                              ? 'border-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-slate-300"
                            style={{ background: t.coverBg }}
                          />
                          <span>{lang === 'en' ? t.nameEn : t.nameAr}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('single')}
                        className={`px-3 py-1 rounded-lg font-bold cursor-pointer transition ${
                          previewMode === 'single'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tr('صفحة واحدة', 'Single Page')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('all')}
                        className={`px-3 py-1 rounded-lg font-bold cursor-pointer transition ${
                          previewMode === 'all'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tr('كل الصفحات', 'All Pages')}
                      </button>
                    </div>

                    <select
                      value={previewScale}
                      onChange={(e) => setPreviewScale(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <option value={0.42}>42%</option>
                      <option value={0.5}>50%</option>
                      <option value={0.62}>62%</option>
                      <option value={0.72}>72%</option>
                      <option value={0.85}>85%</option>
                      <option value={1}>100%</option>
                    </select>
                  </div>
                </div>

                {/* Live Workplace Logo & Position Switcher */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  {renderLogoControlPanel(true)}
                </div>

                {/* Live Cover Image Control */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  {renderCoverImageControlPanel(true)}
                </div>
              </div>

              {/* Single-Page Navigator */}
              {previewMode === 'single' && activePages.length > 0 && (
                <div className="flex flex-col items-center gap-4">
                  <div className="flex flex-wrap items-center justify-center gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                      disabled={currentPageIdx === 0}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      {dir === 'rtl' ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
                    </button>

                    <div className="flex items-center gap-1 overflow-x-auto max-w-[65vw] sm:max-w-[50vw] no-scrollbar">
                      {activePages.map((pg, idx) => (
                        <button
                          key={pg.pageNumber}
                          type="button"
                          onClick={() => setCurrentPageIdx(idx)}
                          className={`min-w-[30px] h-7 px-2 rounded-lg text-xs font-mono font-bold cursor-pointer transition ${
                            idx === currentPageIdx
                              ? 'bg-amber-500 text-slate-950 shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {pg.pageNumber}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setCurrentPageIdx((i) => Math.min(activePages.length - 1, i + 1))}
                      disabled={currentPageIdx >= activePages.length - 1}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      {dir === 'rtl' ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                    </button>
                  </div>

                  {/* Scaled Preview Frame */}
                  <div className="w-full overflow-x-auto flex justify-center pb-2">
                    <div
                      style={{
                        width: `${Math.round(A4_WIDTH_PX * previewScale)}px`,
                        height: `${Math.round(A4_HEIGHT_PX * previewScale)}px`,
                        position: 'relative',
                        flexShrink: 0,
                      }}
                      className="shadow-2xl rounded-sm overflow-hidden border border-slate-300 dark:border-slate-700 bg-white"
                    >
                      <div
                        style={{
                          transform: `scale(${previewScale})`,
                          transformOrigin: 'top left',
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: `${A4_WIDTH_PX}px`,
                          height: `${A4_HEIGHT_PX}px`,
                        }}
                      >
                        <LessonPdfPageRenderer
                          data={activeSummary}
                          page={activePages[currentPageIdx]}
                          totalPages={activePages.length}
                          logoUrl={settings.customLogoUrl}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* All-Pages Vertical Gallery */}
              {previewMode === 'all' && (
                <div className="flex flex-col items-center gap-6 overflow-x-auto pb-4">
                  {activePages.map((pg) => (
                    <div key={pg.pageNumber} className="flex flex-col items-center gap-1.5">
                      <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                        {tr(`صفحة ${pg.pageNumber} من ${activePages.length}`, `Page ${pg.pageNumber} of ${activePages.length}`)}
                      </span>
                      <div
                        style={{
                          width: `${Math.round(A4_WIDTH_PX * previewScale)}px`,
                          height: `${Math.round(A4_HEIGHT_PX * previewScale)}px`,
                          position: 'relative',
                          flexShrink: 0,
                        }}
                        className="shadow-xl rounded-sm overflow-hidden border border-slate-300 dark:border-slate-700 bg-white"
                      >
                        <div
                          style={{
                            transform: `scale(${previewScale})`,
                            transformOrigin: 'top left',
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: `${A4_WIDTH_PX}px`,
                            height: `${A4_HEIGHT_PX}px`,
                          }}
                        >
                          <LessonPdfPageRenderer
                            data={activeSummary}
                            page={pg}
                            totalPages={activePages.length}
                            logoUrl={settings.customLogoUrl}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =========================================================
          SAVED LIBRARY TAB
          ========================================================= */}
      {activeTab === 'library' && (
        <div className="space-y-5">
          {/* Search & Filter */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-3 pointer-events-none" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder={tr('ابحث بعنوان الدرس أو المادة أو الصف...', 'Search by lesson title, subject, or grade...')}
                className="w-full ps-9 pe-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={librarySubjectFilter}
              onChange={(e) => setLibrarySubjectFilter(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="الكل">{tr('كل المواد', 'All Subjects')}</option>
              {librarySubjects.map((s) => (
                <option key={s} value={s}>
                  {translateSubject(s, lang)}
                </option>
              ))}
            </select>
          </div>

          {filteredLibrary.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
              <BookOpen className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
              <h4 className="text-base font-black text-slate-700 dark:text-slate-200">
                {tr('لا توجد ملخصات محفوظة بعد', 'No saved summaries yet')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'ابدأ برفع درس من تبويب «إنشاء ملخص جديد» وسيُحفظ هنا تلقائياً لتتمكن من معاينته وتحميله في أي وقت.',
                  'Upload a lesson from "New Summary" and it will appear here automatically for re-downloading anytime.'
                )}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{tr('إنشاء أول ملخص الآن', 'Create First Summary')}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredLibrary.map((sum) => {
                const count = sum.pageCount || buildLessonPdfPages(sum).length;
                const theme = LESSON_PDF_THEMES[sum.themeId || 'navy_gold'] || LESSON_PDF_THEMES.navy_gold;
                return (
                  <div
                    key={sum.id}
                    className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col justify-between"
                  >
                    {(() => {
                      const cardCover = resolveSummaryCoverInfo(sum.coverImageDataUrl);
                      if (cardCover.url) {
                        return (
                          <div className={`h-24 w-full relative overflow-hidden ${cardCover.isDefault ? 'bg-white border-b border-slate-100 dark:border-slate-800' : 'bg-slate-200 dark:bg-slate-800'}`}>
                            <img
                              src={cardCover.url}
                              alt={sum.title}
                              className={`w-full h-full ${cardCover.isDefault ? 'object-contain' : 'object-cover'}`}
                            />
                            {!cardCover.isDefault && (
                              <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/40 to-transparent" />
                            )}
                          </div>
                        );
                      }
                      return (
                        <div
                          className="h-2.5 w-full"
                          style={{ background: theme.isPrintClean ? theme.primary : theme.coverBg }}
                        />
                      );
                    })()}
                    <div className="p-5 space-y-3 flex-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-black px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300">
                          {count} {tr('صفحة', 'pp')}
                        </span>
                        <span className="text-slate-400 font-mono">
                          {new Date(sum.createdAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG')}
                        </span>
                      </div>
                      <div>
                        <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base line-clamp-2">
                          {sum.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {sum.subtitle}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                        {sum.subject && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {sum.subject}
                          </span>
                        )}
                        {sum.grade && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {sum.grade}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                          {sum.sections?.length || 0} {tr('محاور', 'ch')}
                        </span>
                        {(sum.practiceQuestions?.length || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                            {sum.practiceQuestions.length} {tr('سؤال', 'Q')}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSummary(sum);
                            setThemeId(sum.themeId || 'navy_gold');
                            setLogoChoice(sum.showLogo === false ? 'none' : sum.logoChoice || 'institute');
                            setLogoPosition(sum.logoPosition || 'auto');
                            if (sum.customLogoDataUrl) {
                              setCustomLogoDataUrl(sum.customLogoDataUrl);
                            }
                            setCoverImageDataUrl(sum.coverImageDataUrl || '');
                            setCoverImageMode(
                              sum.coverImageMode ||
                                (sum.coverImageDataUrl && sum.coverImageDataUrl !== DESIGNED_COVER_SENTINEL
                                  ? 'full'
                                  : 'background')
                            );
                            setCurrentPageIdx(0);
                            setActiveTab('create');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-amber-500 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{tr('معاينة', 'Preview')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTriggerPdfDownload(sum)}
                          disabled={isExportingPdf}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSummaryToDelete(sum)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                        title={tr('حذف الملخص', 'Delete summary')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Off-screen unscaled A4 capture container for crisp PDF export */}
      {isExportingPdf && exportTargetSummary && (
        <div
          ref={captureContainerRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-12000px',
            top: 0,
            width: `${A4_WIDTH_PX}px`,
            pointerEvents: 'none',
            zIndex: -1,
            backgroundColor: '#ffffff',
          }}
        >
          {exportPages.map((pg) => (
            <div key={pg.pageNumber} data-pdf-page="true">
              <LessonPdfPageRenderer
                data={exportTargetSummary}
                page={pg}
                totalPages={exportPages.length}
                logoUrl={settings.customLogoUrl}
              />
            </div>
          ))}
        </div>
      )}

      {/* Dedicated Printable A4 Container (visible ONLY in window.print()) */}
      {activeSummary && (
        <div className="hidden print:block lesson-pdf-print-root">
          {activePages.map((pg) => (
            <div
              key={pg.pageNumber}
              style={{
                pageBreakAfter: pg.pageNumber < activePages.length ? 'always' : 'auto',
                breakAfter: pg.pageNumber < activePages.length ? 'page' : 'auto',
              }}
            >
              <LessonPdfPageRenderer
                data={activeSummary}
                page={pg}
                totalPages={activePages.length}
                logoUrl={settings.customLogoUrl}
              />
            </div>
          ))}
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(summaryToDelete)}
        title={tr('تأكيد حذف الملخص', 'Confirm Delete Summary')}
        message={tr(
          `هل أنت متأكد من حذف ملخص "${summaryToDelete?.title || ''}" نهائياً من مكتبتك؟ لا يمكن التراجع عن هذا الإجراء.`,
          `Are you sure you want to permanently delete "${summaryToDelete?.title || ''}" from your library? This cannot be undone.`
        )}
        confirmText={tr('نعم، حذف نهائياً', 'Delete Permanently')}
        cancelText={tr('إلغاء', 'Cancel')}
        isDestructive
        onClose={() => setSummaryToDelete(null)}
        onConfirm={async () => {
          if (!summaryToDelete) return;
          const delId = summaryToDelete.id;
          setSummaryToDelete(null);
          await onDeleteSummary(delId);
          if (activeSummary?.id === delId) {
            setActiveSummary(null);
          }
          onNotify?.(tr('تم حذف الملخص من المكتبة.', 'Summary deleted from library.'), 'info');
        }}
      />

      <ApiConfigModal
        isOpen={isApiConfigOpen}
        onClose={() => setIsApiConfigOpen(false)}
        onSaved={() => {
          setErrorMessage(null);
          onNotify?.(
            tr(
              'تم حفظ الربط بنجاح! اضغط الآن على زر التلخيص لتشغيل الميزة مباشرة.',
              'Connection saved! Click Generate Summary now.'
            ),
            'success'
          );
        }}
      />
    </div>
  );
};
