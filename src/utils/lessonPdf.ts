import { getFontEmbedCSS, toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type {
  LessonPdfThemeId,
  LessonSummaryData,
  LessonSummaryExample,
  LessonSummaryFormula,
  LessonSummaryQuestion,
  LessonSummarySection,
  LessonSummaryTable,
  LessonSummaryTerm,
} from '../types';

/* =========================================================
   A4 PAGE DIMENSIONS (96 DPI reference for DOM capture)
   ========================================================= */
export const A4_WIDTH_PX = 794;
export const A4_HEIGHT_PX = 1123;

/* =========================================================
   PDF THEMES (Live-selectable before downloading PDF)
   ========================================================= */
export interface LessonPdfTheme {
  id: LessonPdfThemeId;
  nameAr: string;
  nameEn: string;
  primary: string;
  primaryDark: string;
  accent: string;
  accentSoft: string;
  surfaceSoft: string;
  border: string;
  textPrimary: string;
  coverBg: string;
  coverText: string;
  coverMuted: string;
  isPrintClean?: boolean;
}

export const LESSON_PDF_THEMES: Record<LessonPdfThemeId, LessonPdfTheme> = {
  navy_gold: {
    id: 'navy_gold',
    nameAr: 'كحلي وذهبي أكاديمي',
    nameEn: 'Academic Navy & Gold',
    primary: '#0f172a',
    primaryDark: '#020617',
    accent: '#d97706',
    accentSoft: '#fef3c7',
    surfaceSoft: '#f8fafc',
    border: '#cbd5e1',
    textPrimary: '#0f172a',
    coverBg: 'linear-gradient(155deg, #0b1120 0%, #172554 55%, #1e293b 100%)',
    coverText: '#f8fafc',
    coverMuted: '#cbd5e1',
  },
  emerald_science: {
    id: 'emerald_science',
    nameAr: 'زمردي علمي هادئ',
    nameEn: 'Emerald Science',
    primary: '#065f46',
    primaryDark: '#064e3b',
    accent: '#0d9488',
    accentSoft: '#ccfbf1',
    surfaceSoft: '#f0fdf9',
    border: '#99f6e4',
    textPrimary: '#0f172a',
    coverBg: 'linear-gradient(155deg, #022c22 0%, #065f46 58%, #0f766e 100%)',
    coverText: '#f0fdfa',
    coverMuted: '#99f6e4',
  },
  royal_indigo: {
    id: 'royal_indigo',
    nameAr: 'أرجواني ملكي حديث',
    nameEn: 'Royal Indigo',
    primary: '#312e81',
    primaryDark: '#1e1b4b',
    accent: '#4f46e5',
    accentSoft: '#e0e7ff',
    surfaceSoft: '#f5f7ff',
    border: '#c7d2fe',
    textPrimary: '#0f172a',
    coverBg: 'linear-gradient(155deg, #1e1b4b 0%, #3730a3 58%, #4338ca 100%)',
    coverText: '#eef2ff',
    coverMuted: '#c7d2fe',
  },
  print_clean: {
    id: 'print_clean',
    nameAr: 'كلاسيكي موفر للحبر',
    nameEn: 'Print-Friendly Clean',
    primary: '#1e293b',
    primaryDark: '#0f172a',
    accent: '#334155',
    accentSoft: '#f1f5f9',
    surfaceSoft: '#ffffff',
    border: '#94a3b8',
    textPrimary: '#0f172a',
    coverBg: '#ffffff',
    coverText: '#0f172a',
    coverMuted: '#475569',
    isPrintClean: true,
  },
};

/* =========================================================
   DISCRETE A4 PAGE MODEL FOR ZERO-CLIP PAGINATION
   ========================================================= */
export type LessonPdfPage =
  | { kind: 'cover'; pageNumber: number }
  | { kind: 'toc'; pageNumber: number; tocItems: Array<{ label: string; pageNumber: number; badge?: string }> }
  | {
      kind: 'section';
      pageNumber: number;
      section: LessonSummarySection;
      isContinuation?: boolean;
      partIndex?: number;
      totalParts?: number;
    }
  | {
      kind: 'formulas';
      pageNumber: number;
      formulas: LessonSummaryFormula[];
      chunkIndex: number;
      totalChunks: number;
    }
  | {
      kind: 'tables';
      pageNumber: number;
      tables: LessonSummaryTable[];
      chunkIndex: number;
      totalChunks: number;
    }
  | {
      kind: 'examples';
      pageNumber: number;
      examples: LessonSummaryExample[];
      chunkIndex: number;
      totalChunks: number;
    }
  | {
      kind: 'questions';
      pageNumber: number;
      questions: LessonSummaryQuestion[];
      chunkIndex: number;
      totalChunks: number;
    }
  | {
      kind: 'answers';
      pageNumber: number;
      questions: LessonSummaryQuestion[];
      chunkIndex: number;
      totalChunks: number;
    }
  | { kind: 'revision'; pageNumber: number };

function chunkArray<T>(items: T[], size: number): T[][] {
  if (!items || items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Splits a very rich lesson section cleanly across multiple A4 pages
 * so zero paragraphs, bullets, or glossary cards ever clip at the bottom.
 */
function splitSectionIntoPageParts(section: LessonSummarySection): LessonSummarySection[] {
  const paragraphs = section.paragraphs || [];
  const keyPoints = section.keyPoints || [];
  const definitions = section.definitions || [];
  const textWeight =
    paragraphs.reduce((acc, p) => acc + p.length, 0) +
    keyPoints.reduce((acc, k) => acc + k.length, 0) +
    definitions.reduce((acc, d) => acc + d.term.length + d.definition.length + (d.example?.length || 0), 0);

  // If section comfortably fits on one generous A4 page, keep it intact
  if (
    textWeight <= 2100 &&
    paragraphs.length <= 4 &&
    keyPoints.length <= 6 &&
    definitions.length <= 4
  ) {
    return [section];
  }

  // Otherwise split gracefully across 2+ pages
  const parts: LessonSummarySection[] = [];
  const firstParagraphs = paragraphs.slice(0, Math.min(3, paragraphs.length));
  const restParagraphs = paragraphs.slice(firstParagraphs.length);
  const firstKeyPoints = keyPoints.slice(0, Math.min(4, keyPoints.length));
  const restKeyPoints = keyPoints.slice(firstKeyPoints.length);
  const firstDefs: LessonSummaryTerm[] =
    restParagraphs.length === 0 && restKeyPoints.length === 0 ? definitions.slice(0, 2) : [];
  const restDefs = definitions.slice(firstDefs.length);

  parts.push({
    ...section,
    paragraphs: firstParagraphs,
    keyPoints: firstKeyPoints,
    definitions: firstDefs,
    callout: restParagraphs.length === 0 && restKeyPoints.length === 0 && restDefs.length === 0 ? section.callout : undefined,
  });

  if (restParagraphs.length > 0 || restKeyPoints.length > 0 || restDefs.length > 0 || section.callout) {
    const defChunks = restDefs.length > 4 ? chunkArray(restDefs, 4) : [restDefs];
    defChunks.forEach((dChunk, idx) => {
      const isLast = idx === defChunks.length - 1;
      parts.push({
        number: section.number,
        title: section.title,
        subtitle: section.subtitle,
        coreIdea: '',
        paragraphs: idx === 0 ? restParagraphs : [],
        keyPoints: idx === 0 ? restKeyPoints : [],
        definitions: dChunk,
        callout: isLast ? section.callout : undefined,
      });
    });
  }

  return parts;
}

/**
 * Builds the ordered list of explicit A4 pages with exact auto-calculated TOC page numbers.
 */
export function buildLessonPdfPages(data: LessonSummaryData): LessonPdfPage[] {
  const isEn = data.language === 'en';
  const pages: LessonPdfPage[] = [];
  const tocItems: Array<{ label: string; pageNumber: number; badge?: string }> = [];

  // Page 1: Cover
  pages.push({ kind: 'cover', pageNumber: 1 });

  // Page 2: TOC & Roadmap (placeholder tocItems filled after page numbering)
  const tocPage: LessonPdfPage = { kind: 'toc', pageNumber: 2, tocItems: [] };
  pages.push(tocPage);

  // Content Chapters (Sections)
  (data.sections || []).forEach((sec) => {
    const startPage = pages.length + 1;
    tocItems.push({
      label: `${sec.number}. ${sec.title}`,
      pageNumber: startPage,
      badge: isEn ? 'Chapter' : 'محور',
    });

    const parts = splitSectionIntoPageParts(sec);
    parts.forEach((part, idx) => {
      pages.push({
        kind: 'section',
        pageNumber: pages.length + 1,
        section: part,
        isContinuation: idx > 0,
        partIndex: idx + 1,
        totalParts: parts.length,
      });
    });
  });

  // Key Laws & Formulas Sheet
  const formulaChunks = chunkArray(data.formulas || [], 4);
  formulaChunks.forEach((chunk, idx) => {
    if (idx === 0) {
      tocItems.push({
        label: isEn ? 'Key Laws, Rules & Formulas Sheet' : 'ورقة القوانين والقواعد والصيغ الأساسية',
        pageNumber: pages.length + 1,
        badge: isEn ? 'Formulas' : 'قوانين',
      });
    }
    pages.push({
      kind: 'formulas',
      pageNumber: pages.length + 1,
      formulas: chunk,
      chunkIndex: idx,
      totalChunks: formulaChunks.length,
    });
  });

  // Comparison & Summary Tables
  const tableChunks = chunkArray(data.comparisonTables || [], 2);
  tableChunks.forEach((chunk, idx) => {
    if (idx === 0) {
      tocItems.push({
        label: isEn ? 'Comparison & Summary Tables' : 'جداول المقارنات والتلخيص المنظّم',
        pageNumber: pages.length + 1,
        badge: isEn ? 'Tables' : 'مقارنة',
      });
    }
    pages.push({
      kind: 'tables',
      pageNumber: pages.length + 1,
      tables: chunk,
      chunkIndex: idx,
      totalChunks: tableChunks.length,
    });
  });

  // Worked Examples (2 per A4 page for crisp step-by-step readability)
  const exampleChunks = chunkArray(data.workedExamples || [], 2);
  exampleChunks.forEach((chunk, idx) => {
    if (idx === 0) {
      tocItems.push({
        label: isEn ? 'Step-by-Step Worked Examples' : 'أمثلة ومسائل محلولة بالخطوات التفصيلية',
        pageNumber: pages.length + 1,
        badge: isEn ? 'Examples' : 'تطبيق',
      });
    }
    pages.push({
      kind: 'examples',
      pageNumber: pages.length + 1,
      examples: chunk,
      chunkIndex: idx,
      totalChunks: exampleChunks.length,
    });
  });

  // Practice Questions (4 per page to leave breathing room for thinking & marking)
  const questionChunks = chunkArray(data.practiceQuestions || [], 4);
  questionChunks.forEach((chunk, idx) => {
    if (idx === 0) {
      tocItems.push({
        label: isEn ? 'Exam-Style Practice Question Bank' : 'بنك أسئلة تدريبية شاملة على الدرس',
        pageNumber: pages.length + 1,
        badge: isEn ? 'Quiz' : 'تدريب',
      });
    }
    pages.push({
      kind: 'questions',
      pageNumber: pages.length + 1,
      questions: chunk,
      chunkIndex: idx,
      totalChunks: questionChunks.length,
    });
  });

  // Model Answer Key (6 per page)
  const answerChunks = chunkArray(data.practiceQuestions || [], 6);
  answerChunks.forEach((chunk, idx) => {
    if (idx === 0) {
      tocItems.push({
        label: isEn ? 'Model Answer Key & Explanations' : 'نموذج الإجابة النموذجي والشرح',
        pageNumber: pages.length + 1,
        badge: isEn ? 'Answers' : 'الحلول',
      });
    }
    pages.push({
      kind: 'answers',
      pageNumber: pages.length + 1,
      questions: chunk,
      chunkIndex: idx,
      totalChunks: answerChunks.length,
    });
  });

  // Final Revision Cheat Sheet
  tocItems.push({
    label: isEn ? 'Exam-Night Cheat Sheet & Common Mistakes' : 'ورقة المراجعة السريعة ليلة الامتحان والأخطاء الشائعة',
    pageNumber: pages.length + 1,
    badge: isEn ? 'Review' : 'مراجعة',
  });
  pages.push({ kind: 'revision', pageNumber: pages.length + 1 });

  tocPage.tocItems = tocItems;
  return pages;
}

/**
 * Exports an array of A4 DOM elements (794x1123px each) directly into a crisp
 * multi-page A4 PDF file download with 100% intact Arabic shaping & styling.
 */
export async function exportA4ElementsToPdf(params: {
  pageElements: HTMLElement[];
  fileName: string;
  onProgress?: (current: number, total: number) => void;
}): Promise<void> {
  const { pageElements, fileName, onProgress } = params;
  if (!pageElements || pageElements.length === 0) {
    throw new Error('No pages available to export.');
  }

  // Explicitly load Arabic Cairo weights before rasterizing so glyphs never fall back or disconnect
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await Promise.allSettled([
        document.fonts.load("400 14px 'Cairo'"),
        document.fonts.load("600 14px 'Cairo'"),
        document.fonts.load("700 14px 'Cairo'"),
        document.fonts.load("800 18px 'Cairo'"),
        document.fonts.load("900 28px 'Cairo'"),
      ]);
      if (document.fonts.ready) {
        await document.fonts.ready;
      }
    } catch {
      // proceed anyway
    }
  }

  // Pre-embed font CSS once across all pages for crisp Arabic rendering & faster export
  let fontEmbedCSS: string | undefined;
  try {
    fontEmbedCSS = await getFontEmbedCSS(pageElements[0]);
  } catch {
    fontEmbedCSS = undefined;
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  for (let i = 0; i < pageElements.length; i++) {
    onProgress?.(i + 1, pageElements.length);
    const el = pageElements[i];

    // Give browser one frame to settle fonts/images on large documents
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const dataUrl = await toJpeg(el, {
      width: A4_WIDTH_PX,
      height: A4_HEIGHT_PX,
      pixelRatio: 2,
      quality: 0.92,
      backgroundColor: '#ffffff',
      cacheBust: false,
      ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
      style: {
        transform: 'none',
        margin: '0',
      },
    });

    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(dataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  }

  const safeFileName = (fileName || 'Lesson_Summary')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);

  pdf.save(safeFileName.endsWith('.pdf') ? safeFileName : `${safeFileName}.pdf`);
}
