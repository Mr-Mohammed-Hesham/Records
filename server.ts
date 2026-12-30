import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import cors from "cors";
import JSZip from "jszip";
import { CODE_TEMPLATES } from "./src/hesham-exam/data/templates";
import { resolveExamTitleAndGrade } from "./src/hesham-exam/utils/examMetaHelper";
import { ensureExactQuestionCount } from "./src/hesham-exam/utils/questionCountHelper";

dotenv.config();

const currentDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();

const app = express();
const PORT = 3000;

// Enable robust CORS for GitHub Pages (mr-mohammed-hesham.github.io) and all cross-origin clients
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, PUT, DELETE");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Requested-With, Accept, Origin, *"
  );
  res.setHeader("Access-Control-Max-Age", "86400");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  next();
});

app.use(
  cors({
    origin: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept", "Origin"],
    credentials: true,
    maxAge: 86400,
  })
);
app.options("*", (_req, res) => {
  res.status(204).end();
});

// High limit for base64 exam images
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Handle JSON parsing errors gracefully with JSON response
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err) {
    return res.status(400).json({
      success: false,
      error: err.message || "Invalid JSON payload in request.",
    });
  }
  next();
});

// Lazy Gemini client helper
function getGeminiClient(customApiKey?: string) {
  const apiKey = (customApiKey && customApiKey.trim()) || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Module-scope audioAi client for Gemini 3.8 TTS (v1beta required)
let audioAiInstance: GoogleGenAI | null = null;
function getAudioGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the environment.");
  }
  if (!audioAiInstance) {
    audioAiInstance = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return audioAiInstance;
}

// High demand / transient error / quota check
function isTransientModelError(err: any): boolean {
  if (!err) return false;
  const status = err.status || err.code;
  const msg = (err.message || String(err)).toLowerCase();
  return (
    status === 503 ||
    status === 429 ||
    status === "UNAVAILABLE" ||
    status === "RESOURCE_EXHAUSTED" ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("quota") ||
    msg.includes("resource_exhausted") ||
    msg.includes("exceeded") ||
    msg.includes("rate-limit") ||
    msg.includes("high demand") ||
    msg.includes("spikes in demand") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("overloaded")
  );
}

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function cleanLatexSymbols(formula: string): string {
  if (!formula) return "";
  let s = String(formula);
  s = s.replace(/\\quad/g, "   ");
  s = s.replace(/\\qquad/g, "    ");
  s = s.replace(/\\[,;!]/g, " ");
  s = s.replace(/\\(text|mathrm|mathbf)\{([^}]+)\}/g, "$2");
  s = s.replace(/\\cdot/g, " · ");
  s = s.replace(/\\times/g, " × ");
  s = s.replace(/\\div/g, " ÷ ");
  s = s.replace(/\\pm/g, " ± ");
  s = s.replace(/\\approx/g, " ≈ ");
  s = s.replace(/\\neq/g, " ≠ ");
  s = s.replace(/\\leq/g, " ≤ ");
  s = s.replace(/\\geq/g, " ≥ ");
  s = s.replace(/\\to/g, " → ");
  s = s.replace(/\\infty/g, " ∞ ");
  s = s.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1 / $2)");
  s = s.replace(/\\sqrt\{([^}]+)\}/g, "√($1)");
  s = s.replace(/\\Delta/g, "Δ");
  s = s.replace(/\\theta/g, "θ");
  s = s.replace(/\\pi/g, "π");
  s = s.replace(/\\Omega/g, "Ω");
  s = s.replace(/\\mu/g, "μ");
  s = s.replace(/\\lambda/g, "λ");
  s = s.replace(/\\alpha/g, "α");
  s = s.replace(/\\beta/g, "β");
  s = s.replace(/\\Sigma/g, "∑");
  s = s.replace(/\\int/g, "∫");
  s = s.replace(/\^2\b/g, "²");
  s = s.replace(/\^3\b/g, "³");
  s = s.replace(/\^0\b/g, "⁰");
  return s.trim();
}

function formatMathInText(text: string): string {
  if (!text) return "";
  // Convert LaTeX $formula$ into clean math display span
  let res = text.replace(/\$([^$]+)\$/g, (_match, expr) => {
    const cleaned = cleanLatexSymbols(expr);
    return `<span class="math-display">$${cleaned}$</span>`;
  });
  // Convert backticked formulas
  res = res.replace(/`([^`]+)`/g, (_match, expr) => {
    const cleaned = cleanLatexSymbols(expr);
    return `<span class="math-display">$${cleaned}$</span>`;
  });
  return res;
}

function renderQuestionContent(text: string): string {
  if (!text) return "";
  return formatMathInText(text);
}

function normalizeQuestions(rawList: any[], targetCount: number, metaContext: any = {}): any[] {
  let mapped: any[] = [];
  if (Array.isArray(rawList) && rawList.length > 0) {
    mapped = rawList.map((q: any, idx: number) => {
      const num = idx + 1;
      let questionAr = q.questionAr || q.question || q.text || `مسألة علمية تطبيقية رقم ${num}`;
      let questionEn = q.questionEn || q.question || `Applied Problem #${num}`;

    // Clean any unwanted reference to the uploaded picture
    questionAr = questionAr
      .replace(/بالرجوع إلى الصورة المرفقة\s*،?/g, "")
      .replace(/بالرجوع للصورة المرفقة\s*،?/g, "")
      .replace(/في الصورة المرفقة\s*،?/g, "")
      .replace(/كما في الصورة المرفقة\s*،?/g, "")
      .replace(/وفقاً للملف المرفق\s*،?/g, "");

    questionEn = questionEn
      .replace(/referring to the attached image\s*,?/gi, "")
      .replace(/as shown in the attached image\s*,?/gi, "")
      .replace(/according to the attached file\s*,?/gi, "");

    // Integrate diagramSvg if provided separately
    if (q.diagramSvg && typeof q.diagramSvg === 'string' && q.diagramSvg.includes('<svg')) {
      if (!questionAr.includes('<svg')) {
        questionAr += `\n<div class="exam-diagram-container">${q.diagramSvg}</div>`;
      }
      if (!questionEn.includes('<svg')) {
        questionEn += `\n<div class="exam-diagram-container">${q.diagramSvg}</div>`;
      }
    }

    // Integrate tableHtml if provided separately
    if (q.tableHtml && typeof q.tableHtml === 'string' && q.tableHtml.includes('<table')) {
      if (!questionAr.includes('<table')) {
        questionAr += `\n<div class="exam-table-container">${q.tableHtml}</div>`;
      }
      if (!questionEn.includes('<table')) {
        questionEn += `\n<div class="exam-table-container">${q.tableHtml}</div>`;
      }
    }

    // Options
    let optsAr: string[] = [];
    if (Array.isArray(q.optionsAr) && q.optionsAr.length > 0) {
      optsAr = q.optionsAr.map(String);
    } else if (Array.isArray(q.options) && q.options.length > 0) {
      optsAr = q.options.map(String);
    } else {
      optsAr = ["الخيار أ", "الخيار ب", "الخيار ج", "الخيار د"];
    }

    let optsEn: string[] = [];
    if (Array.isArray(q.optionsEn) && q.optionsEn.length > 0) {
      optsEn = q.optionsEn.map(String);
    } else if (Array.isArray(q.options) && q.options.length > 0) {
      optsEn = q.options.map(String);
    } else {
      optsEn = ["Option A", "Option B", "Option C", "Option D"];
    }

    // Determine correct answer index (0..optsAr.length - 1)
    let correctIdx = 0;
    if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < optsAr.length) {
      correctIdx = q.correctIndex;
    } else if (typeof q.correctAnswer === "number" && q.correctAnswer >= 0 && q.correctAnswer < optsAr.length) {
      correctIdx = q.correctAnswer;
    } else if (typeof q.correct === "number" && q.correct >= 0 && q.correct < optsAr.length) {
      correctIdx = q.correct;
    } else if (q.correctAnswer !== undefined && q.correctAnswer !== null) {
      const trimmed = String(q.correctAnswer).trim().toLowerCase();
      const parsedNum = parseInt(trimmed, 10);
      if (!isNaN(parsedNum) && parsedNum >= 0 && parsedNum < optsAr.length) {
        correctIdx = parsedNum;
      } else if (trimmed === "a" || trimmed === "أ" || trimmed === "1") correctIdx = 0;
      else if (trimmed === "b" || trimmed === "ب" || trimmed === "2") correctIdx = 1;
      else if (trimmed === "c" || trimmed === "ج" || trimmed === "3") correctIdx = 2;
      else if (trimmed === "d" || trimmed === "د" || trimmed === "4") correctIdx = 3;
      else {
        const found = optsAr.findIndex(o => {
          const oStr = String(o || "").toLowerCase();
          return (oStr !== "" && oStr.includes(trimmed)) || (trimmed !== "" && trimmed.includes(oStr));
        });
        if (found !== -1) correctIdx = found;
      }
    }

    const explanationAr = q.explanationAr || q.explanation || "حل المسألة بخطوات رياضية وعلمية دقيقة وتطبيق القوانين المعتمدة.";
    const explanationEn = q.explanationEn || q.explanation || "Step-by-step mathematical derivation and formula application.";
    const points = q.points || Math.round(100 / Math.max(1, rawList.length));

    // Resolve question category & law/formula
    let category = q.category || "";
    let categoryLabel = "مسألة حسابية وتطبيق قانون";

    if (category === "function_and_graph" || category.includes("دالة") || category.includes("بيان") || (q.diagramSvg && typeof q.diagramSvg === "string" && q.diagramSvg.includes("<svg"))) {
      category = "function_and_graph";
      categoryLabel = "دالة وعلاقة بيانية وتناسب";
    } else if (category === "practical_and_table" || category.includes("عملي") || category.includes("جدول") || (q.tableHtml && typeof q.tableHtml === "string" && q.tableHtml.includes("<table"))) {
      category = "practical_and_table";
      categoryLabel = "تجربة عملية وجدول قياسات";
    } else if (category === "interactive_reasoning" || category.includes("تفاعلي") || category.includes("استنتاج")) {
      category = "interactive_reasoning";
      categoryLabel = "استنتاج وتطبيق تفاعلي";
    } else {
      category = "problem_and_law";
      categoryLabel = "مسألة حسابية وتطبيق قانون";
    }

    const lawOrFormula = q.lawOrFormula || q.formula || "";

    return {
      id: num,
      number: num,
      question: questionAr,
      questionAr,
      questionEn,
      type: q.type || "mcq",
      category,
      categoryLabel,
      lawOrFormula,
      options: optsAr,
      optionsAr: optsAr,
      optionsEn: optsEn,
      correctAnswer: correctIdx,
      correctIndex: correctIdx,
      explanation: explanationAr,
      explanationAr,
      explanationEn,
      points,
      diagramSvg: q.diagramSvg || null,
      tableHtml: q.tableHtml || null,
    };
  });
  }

  return ensureExactQuestionCount(mapped as any, targetCount, metaContext);
}

function generateHtmlQuestionCards(questions: any[]): string {
  return questions.map((q, idx) => {
    const optionsHtml = q.optionsAr.map((opt: string, optIdx: number) => `
          <label class="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/50 cursor-pointer transition text-xs md:text-sm bg-white">
            <input type="radio" name="q_${idx}" value="${optIdx}" onchange="selectAnswer(${idx}, ${optIdx})" class="w-4 h-4 text-teal-600 focus:ring-teal-500">
            <span class="font-medium text-slate-800">${formatMathInText(opt)}</span>
          </label>`).join("\n");

    const correctChoiceText = q.optionsAr[q.correctAnswer] || q.options[q.correctAnswer] || "";
    
    const catBadge = `
      <div class="flex flex-wrap items-center gap-1.5 mb-2.5">
        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 text-cyan-800 border border-cyan-200">
          ${q.categoryLabel || "مسألة وتطبيق قانون"}
        </span>
        ${q.lawOrFormula ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 font-mono" dir="ltr">📐 ${q.lawOrFormula}</span>` : ""}
      </div>`;

    return `
      <!-- Question Card ${idx + 1} (Pre-rendered for instant visibility) -->
      <div class="bg-white teal-border-card p-5 md:p-6 transition shadow-sm" id="question-card-${idx}">
        ${catBadge}
        <div class="flex items-start justify-between gap-3 mb-3">
          <div class="font-bold text-slate-800 text-sm md:text-base leading-relaxed w-full">
            <span class="text-teal-600 font-extrabold ml-1">(${idx + 1})</span>
            <div id="q-text-${idx}" class="inline-block w-full">${renderQuestionContent(q.questionAr || q.question)}</div>
          </div>
          <span class="px-2 py-0.5 rounded bg-teal-50 text-teal-700 text-[11px] font-bold shrink-0 border border-teal-200">
            ${q.points} درجات
          </span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3" id="q-options-${idx}">
${optionsHtml}
        </div>
        <div id="explanation-${idx}" class="hidden p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium">
          💡 <strong>الإجابة الصحيحة:</strong> <span id="q-correct-${idx}">${formatMathInText(correctChoiceText)}</span><br>
          <div class="text-slate-600 mt-1 block" id="q-expl-${idx}">${renderQuestionContent(q.explanationAr || q.explanation || "")}</div>
        </div>
      </div>`;
  }).join("\n\n");
}

function hydrateOfficialExamTemplate({
  code,
  questions,
  meta,
}: {
  code: string;
  questions: any[];
  meta: {
    examTitle: string;
    durationMinutes: number;
    questionCount: number;
    difficulty: string;
    solveQuestions: boolean;
    detectedSubject?: string;
  };
}): string {
  const totalQ = questions.length;
  const durationMins = meta.durationMinutes || 30;
  const durationSecs = durationMins * 60;

  // Calculate balanced section division
  let totalSections = 1;
  let questionsPerSection = totalQ;
  if (totalQ <= 4) {
    totalSections = 1;
    questionsPerSection = totalQ;
  } else if (totalQ <= 8) {
    totalSections = 2;
    questionsPerSection = Math.ceil(totalQ / 2);
  } else if (totalQ <= 12) {
    totalSections = 3;
    questionsPerSection = Math.ceil(totalQ / 3);
  } else if (totalQ <= 16) {
    totalSections = 4;
    questionsPerSection = Math.ceil(totalQ / 4);
  } else {
    totalSections = 5;
    questionsPerSection = Math.ceil(totalQ / 5);
  }

  const sectionTopics = [
    { ar: "المفاهيم والأساسيات", en: "Core Concepts & Fundamentals" },
    { ar: "التطبيقات والمعادلات", en: "Formulas & Applied Problems" },
    { ar: "التحليل والاستنتاج", en: "Analysis & Derivations" },
    { ar: "المسائل المتقدمة", en: "Advanced Problem Solving" },
    { ar: "التقييم الشامل", en: "Comprehensive Evaluation" },
  ];

  const sections: any[] = [];
  for (let sIdx = 0; sIdx < totalSections; sIdx++) {
    const start = sIdx * questionsPerSection;
    const end = Math.min(totalQ, (sIdx + 1) * questionsPerSection);
    const secQuestions = questions.slice(start, end);
    if (secQuestions.length === 0) continue;

    const topic = sectionTopics[sIdx % sectionTopics.length];
    sections.push({
      id: `sec${sIdx + 1}`,
      title: {
        ar: `🔹 الجزء ${sIdx + 1}: ${topic.ar}`,
        en: `🔹 Part ${sIdx + 1}: ${topic.en}`,
      },
      questions: secQuestions.map((q: any) => {
        const rawOptionsAr = (q.optionsAr && q.optionsAr.length >= 2) ? q.optionsAr : (q.options || ["أ", "ب", "ج", "د"]);
        const rawOptionsEn = (q.optionsEn && q.optionsEn.length >= 2) ? q.optionsEn : (q.options || ["A", "B", "C", "D"]);
        
        // Ensure exactly 4 options
        const paddedOptionsAr = [...rawOptionsAr];
        const paddedOptionsEn = [...rawOptionsEn];
        while (paddedOptionsAr.length < 4) {
          paddedOptionsAr.push(`خيار ${paddedOptionsAr.length + 1}`);
          paddedOptionsEn.push(`Option ${paddedOptionsEn.length + 1}`);
        }

        let correctIdx = 0;
        if (typeof q.correctAnswer === "number") {
          correctIdx = q.correctAnswer;
        } else if (typeof q.correctIndex === "number") {
          correctIdx = q.correctIndex;
        } else if (q.correctAnswer !== undefined && q.correctAnswer !== null) {
          const letter = String(q.correctAnswer).trim().toLowerCase();
          if (letter === "a" || letter === "0" || letter === "أ") correctIdx = 0;
          else if (letter === "b" || letter === "1" || letter === "ب") correctIdx = 1;
          else if (letter === "c" || letter === "2" || letter === "ج") correctIdx = 2;
          else if (letter === "d" || letter === "3" || letter === "د") correctIdx = 3;
          else {
            const foundIdx = paddedOptionsAr.findIndex((o: string) => String(o || "").includes(String(q.correctAnswer)));
            if (foundIdx >= 0) correctIdx = foundIdx;
          }
        }
        correctIdx = Math.min(paddedOptionsAr.length - 1, Math.max(0, correctIdx));

        const categoryLabel = q.categoryLabel || (q.category === "function_and_graph" ? "دالة وعلاقة بيانية وتناسب" : q.category === "practical_and_table" ? "تجربة عملية وجدول قياسات" : q.category === "interactive_reasoning" ? "استنتاج وتطبيق تفاعلي" : "مسألة حسابية وتطبيق قانون");
        const categoryClass = q.category === "interactive_reasoning" ? "q-type-interactive" : q.category === "function_and_graph" ? "q-type-graph" : "";
        const formulaBadge = q.lawOrFormula ? `<span class="q-law-pill" title="القانون الرياضي/العلمي المستخدم">📐 ${q.lawOrFormula}</span>` : "";
        const catBadgeAr = `<div class="q-meta-badges"><span class="q-category-pill ${categoryClass}">${categoryLabel}</span>${formulaBadge}</div>`;
        const catBadgeEn = `<div class="q-meta-badges"><span class="q-category-pill ${categoryClass}">${q.category || "Applied Problem"}</span>${formulaBadge}</div>`;

        let questionTextAr = formatMathInText(q.questionAr || q.question || "");
        if (!questionTextAr.includes("q-category-pill")) {
          questionTextAr = catBadgeAr + questionTextAr;
        }

        let questionTextEn = formatMathInText(q.questionEn || q.question || "");
        if (!questionTextEn.includes("q-category-pill")) {
          questionTextEn = catBadgeEn + questionTextEn;
        }

        let explanationTextAr = q.explanationAr || q.explanation || "الإجابة النموذجية المعتمدة طبقاً للخطوات";
        if (q.lawOrFormula && !explanationTextAr.includes(q.lawOrFormula)) {
          explanationTextAr = `القانون المستخدم: ${q.lawOrFormula}\n${explanationTextAr}`;
        }

        return {
          q: {
            ar: questionTextAr,
            en: questionTextEn,
          },
          options: paddedOptionsAr.slice(0, 4).map((opt: string, oIdx: number) => ({
            ar: formatMathInText(opt || ""),
            en: formatMathInText(paddedOptionsEn[oIdx] || opt || ""),
          })),
          correct: correctIdx,
          answer: {
            ar: formatMathInText(explanationTextAr),
            en: formatMathInText(q.explanationEn || q.explanation || "Standard verified solution with steps"),
          },
        };
      }),
    });
  }

  // 1. Replace originalExamData
  const examDataFormatted = `const originalExamData = ${JSON.stringify({ sections }, null, 4)};`;
  code = code.replace(/const\s+originalExamData\s*=\s*\{[\s\S]*?\n\};/, examDataFormatted);

  // 2. Update Configuration Variables
  const uniqueStorageKey = `hesham_exam_${Date.now().toString(36)}`;
  code = code.replace(/const\s+STORAGE_KEY\s*=\s*['"][^'"]*['"];/, `const STORAGE_KEY = '${uniqueStorageKey}';`);
  code = code.replace(/const\s+TOTAL_TIME\s*=\s*\d+;/, `const TOTAL_TIME = ${durationSecs};`);
  code = code.replace(/const\s+TOTAL_QUESTIONS\s*=\s*\d+;/, `const TOTAL_QUESTIONS = ${totalQ};`);
  code = code.replace(/const\s+TOTAL_SECTIONS\s*=\s*\d+;/, `const TOTAL_SECTIONS = ${sections.length};`);
  code = code.replace(/const\s+QUESTIONS_PER_SECTION\s*=\s*\d+;/, `const QUESTIONS_PER_SECTION = ${questionsPerSection};`);

  // 3. Update Title & Subject & Descriptions
  const titleAr = meta.examTitle || "امتحان تفاعلي شامل";
  const titleEn = "Interactive Exam: " + (titleAr.replace(/[^\w\s-]/g, '').trim() || "STEM Assessment");
  const subjectAr = meta.detectedSubject || "العلوم والفيزياء والتطبيقات";
  const subjectEn = "STEM Curriculum & Educational Science";

  // Replace <title>
  code = code.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(titleAr)} | Mr. Mohammed Hesham</title>`);

  // Replace Header h1
  code = code.replace(
    /(<h1[^>]*data-ar=["'])[^"']*(["'][^>]*data-en=["'])[^"']*(["'][^>]*>)([\s\S]*?)(<\/h1>)/i,
    `$1📐 ${escapeHtml(titleAr)}$2📐 ${escapeHtml(titleEn)}$3📐 ${escapeHtml(titleAr)}$5`
  );

  // Replace Header h2
  code = code.replace(
    /(<h2[^>]*data-ar=["'])[^"']*(["'][^>]*data-en=["'])[^"']*(["'][^>]*>)([\s\S]*?)(<\/h2>)/i,
    `$1${escapeHtml(subjectAr)}$2${escapeHtml(subjectEn)}$3${escapeHtml(subjectAr)}$5`
  );

  // Replace Duration in header
  code = code.replace(
    /data-ar=["']⏰ المدة: \d+ دقيقة["']\s+data-en=["']⏰ Duration: \d+ min["']/i,
    `data-ar="⏰ المدة: ${durationMins} دقيقة" data-en="⏰ Duration: ${durationMins} min"`
  );
  code = code.replace(/<span>⏰ المدة: \d+ دقيقة<\/span>/i, `<span>⏰ المدة: ${durationMins} دقيقة</span>`);

  // Replace Timer initial text
  code = code.replace(/(<span\s+id=["']timer["'][^>]*>)\s*[\d:]+\s*(<\/span>)/i, `$1${String(durationMins).padStart(2, '0')}:00$2`);

  // Replace Footer
  code = code.replace(
    /(©\s*<span\s+data-ar=["'])[^"']*(["']\s+data-en=["'])[^"']*(["']>)[^<]*(<\/span>)/i,
    `$1${escapeHtml(titleAr)}$2${escapeHtml(titleEn)}$3${escapeHtml(titleAr)}$4`
  );

  // Dynamically populate Notes/Formulas box at the top with verified formulas strictly relevant to this lesson
  let formulaBoxesHtml = "";
  const providedFormulas = Array.isArray((meta as any).keyFormulas) ? (meta as any).keyFormulas : [];

  if (providedFormulas.length > 0) {
    formulaBoxesHtml = providedFormulas.map((f: any) => {
      const title = f.titleAr || f.title || "قانون وصيغة رياضية";
      const cleaned = cleanLatexSymbols(f.formula || "");
      return `            <div class="formula-box">
                <span class="formula-title">📐 ${escapeHtml(title)}</span>
                <span class="formula-math">${formatMathInText(cleaned)}</span>
            </div>`;
    }).join("\n");
  } else {
    // Extract distinct formulas/laws present in the generated questions
    const questionLaws = Array.from(
      new Set(questions.map((q: any) => q.lawOrFormula).filter(Boolean))
    );
    if (questionLaws.length > 0) {
      formulaBoxesHtml = questionLaws.slice(0, 4).map((law: any, idx: number) => {
        const cleaned = cleanLatexSymbols(String(law));
        return `            <div class="formula-box">
                <span class="formula-title">📐 صيغة وقانون مسألة (${idx + 1})</span>
                <span class="formula-math">${formatMathInText(cleaned)}</span>
            </div>`;
      }).join("\n");
    }
  }

  if (formulaBoxesHtml) {
      const freshBox = `<!-- 📝 صيغ وقوانين أساسية للامتحان -->
    <div class="max-w-4xl mx-auto mb-6 bg-white p-4 rounded-xl shadow-md border-2 border-teal-200 no-print" id="notes-formula-box">
        <h3 class="font-bold text-lg mb-3 text-teal-700 text-center" data-ar="📐 القواعد والقوانين والصيغ الرياضية والعلمية الهامة" data-en="📐 Key Rules, Laws & Mathematical Formulas">📐 القواعد والقوانين والصيغ الرياضية والعلمية الهامة</h3>
        <div class="grid md:grid-cols-2 gap-3 text-sm" id="notes-content">
${formulaBoxesHtml}
        </div>
    </div>\n\n    <main`;

    code = code.replace(
      /<!--\s*📝\s*صيغ وقوانين أساسية للامتحان\s*-->[\s\S]*?<main/i,
      freshBox
    );
  } else {
    // Always display rules & key notes box at the top of the page based on the exam topic
    const defaultRulesHtml = `            <div class="formula-box">
                <span class="formula-title">📐 القاعدة الأساسية للدرس (${escapeHtml(titleAr)})</span>
                <span class="formula-math">${escapeHtml(subjectAr)} — تطبيق القواعد والعلاقات الأساسية للدرس</span>
            </div>
            <div class="formula-box">
                <span class="formula-title">📐 إرشادات الحل والاستنتاج</span>
                <span class="formula-math">تحليل المعطيات والرسومات البيانية والتعويض المباشر في القاعدة</span>
            </div>`;
    const fallbackBox = `<!-- 📝 صيغ وقوانين أساسية للامتحان -->
    <div class="max-w-4xl mx-auto mb-6 bg-white p-4 rounded-xl shadow-md border-2 border-teal-200 no-print" id="notes-formula-box">
        <h3 class="font-bold text-lg mb-3 text-teal-700 text-center" data-ar="📐 القواعد والقوانين والصيغ الأساسية للامتحان" data-en="📐 Key Rules, Laws & Formulas">📐 القواعد والقوانين والصيغ الأساسية للامتحان</h3>
        <div class="grid md:grid-cols-2 gap-3 text-sm" id="notes-content">
${defaultRulesHtml}
        </div>
    </div>\n\n    <main`;

    code = code.replace(
      /<!--\s*📝\s*صيغ وقوانين أساسية للامتحان\s*-->[\s\S]*?<main/i,
      fallbackBox
    );
  }

  return code;
}

function hydrateExamCodeWithQuestions({
  baseTemplate,
  generatedCode,
  questions,
  meta,
}: {
  baseTemplate: string;
  generatedCode: string;
  questions: any[];
  meta: {
    examTitle: string;
    durationMinutes: number;
    questionCount: number;
    difficulty: string;
    solveQuestions: boolean;
    detectedSubject?: string;
    keyFormulas?: any[];
  };
}): string {
  // Check if generatedCode is healthy and actually contains the questions
  const firstQText = questions.length > 0 ? (questions[0].questionAr || questions[0].question || "").slice(0, 15) : "";
  const hasHealthyGeneratedCode = 
    generatedCode && 
    generatedCode.length > 500 &&
    !generatedCode.includes("const questions = [];") &&
    !generatedCode.includes("const questions = []") &&
    !generatedCode.includes('<div class="bg-white teal-border-card p-6 md:p-8 mb-8 text-center">\n    </div>') &&
    questions.length > 0 &&
    firstQText.length > 0 &&
    generatedCode.includes(firstQText);

  // If Gemini produced healthy code with questions, use it as baseline; otherwise use baseTemplate
  let code = hasHealthyGeneratedCode ? generatedCode : baseTemplate;

  if (questions.length === 0) {
    return code;
  }

  // If code uses the Official Mohammed Hesham Exam Template (originalExamData), use dedicated hydration
  if (code.includes("originalExamData")) {
    return hydrateOfficialExamTemplate({ code, questions, meta });
  }

  // 1. Inject normalized questions JSON into `const questions = [...];`
  const questionsJson = JSON.stringify(questions, null, 2);
  const questionsJsRegex = /(const\s+questions\s*=\s*)\[[\s\S]*?\];/;
  if (questionsJsRegex.test(code)) {
    code = code.replace(questionsJsRegex, `$1${questionsJson};`);
  } else {
    const letQuestionsJsRegex = /(let\s+questions\s*=\s*)\[[\s\S]*?\];/;
    if (letQuestionsJsRegex.test(code)) {
      code = code.replace(letQuestionsJsRegex, `$1${questionsJson};`);
    }
  }

  // 2. Pre-render HTML questions into `<div id="questions-list"...></div>`
  const cardsHtml = generateHtmlQuestionCards(questions);
  const questionsListRegex = /(<div\s+id=["']questions-list["'][^>]*>)([\s\S]*?)(<\/div>)/i;
  if (questionsListRegex.test(code)) {
    code = code.replace(questionsListRegex, `$1\n${cardsHtml}\n    $3`);
  }

  // 3. Update exam title in HTML
  if (meta.examTitle) {
    const titleRegex = /(<h1\s+id=["']exam-title-display["'][^>]*>)([\s\S]*?)(<\/h1>)/i;
    if (titleRegex.test(code)) {
      code = code.replace(titleRegex, `$1\n          ${escapeHtml(meta.examTitle)}\n        $3`);
    }
    const simpleTitleRegex = /(<h1\s+id=["']exam-title["'][^>]*>)([\s\S]*?)(<\/h1>)/i;
    if (simpleTitleRegex.test(code)) {
      code = code.replace(simpleTitleRegex, `$1${escapeHtml(meta.examTitle)}$3`);
    }
    const docTitleRegex = /(<title>)([\s\S]*?)(<\/title>)/i;
    if (docTitleRegex.test(code)) {
      code = code.replace(docTitleRegex, `$1${escapeHtml(meta.examTitle)}$3`);
    }
  }

  // 4. Update timer & duration settings
  const durationMins = meta.durationMinutes || 30;
  code = code.replace(/let\s+durationMinutes\s*=\s*\d+;/, `let durationMinutes = ${durationMins};`);
  code = code.replace(/let\s+timerSeconds\s*=\s*durationMinutes\s*\*\s*60;/, `let timerSeconds = ${durationMins} * 60;`);
  
  // HTML timer displays
  code = code.replace(/(<span\s+id=["']timer["'][^>]*>)\s*\d+:\d+\s*(<\/span>)/i, `$1${String(durationMins).padStart(2, '0')}:00$2`);
  code = code.replace(/(<span\s+id=["']duration-val["'][^>]*>)[^<]*(<\/span>)/i, `$1${durationMins} دقيقة$2`);
  code = code.replace(/(<span\s+id=["']q-count-badge["'][^>]*>)[^<]*(<\/span>)/i, `$1${questions.length} أسئلة$2`);

  // 5. Restore Main Header Card if Gemini left it empty or stripped it
  const emptyHeaderCardRegex = /<div\s+class=["']bg-white\s+teal-border-card\s+p-6\s+md:p-8\s+mb-8\s+text-center["']\s*>\s*<\/div>/i;
  if (emptyHeaderCardRegex.test(code) || !code.includes("id=\"exam-title-display\"")) {
    const fullHeaderCard = `
    <!-- Main Header Card -->
    <div class="bg-white teal-border-card p-6 md:p-8 mb-8 text-center">
      <div class="flex items-center justify-center gap-2 mb-2">
        <span class="text-amber-500 text-2xl font-black">⚡</span>
        <h1 id="exam-title-display" class="text-2xl md:text-3xl font-black text-slate-800">
          ${escapeHtml(meta.examTitle || "اختبار تفاعلي جديد")}
        </h1>
      </div>
      
      <p id="exam-subtitle-display" class="text-cyan-600 font-bold text-sm md:text-base mb-1">
        ${escapeHtml(meta.examTitle || "امتحان تفاعلي")} - أسئلة وتطبيقات تفاعلية
      </p>
      
      <p id="exam-description-display" class="text-xs text-slate-500 mb-3">
        اختبار لقياس فهم واستيعاب المفاهيم مع التصحيح التفاعلي وحفظ الإجابات وإرسال النتيجة للمعلم
      </p>

      <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-50 text-teal-700 text-xs font-semibold mb-6 border border-teal-100">
        <span>💾</span>
        <span id="save-progress-hint">يتم حفظ تقدمك تلقائياً - <span id="q-count-badge">${questions.length} أسئلة</span></span>
      </div>

      <!-- Student Fields Grid (الاسم، الشعبة، التاريخ، المدة، المجموع) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs font-semibold text-slate-700 pt-4 border-t border-teal-100">
        <div class="flex items-center justify-center gap-1">
          <span id="lbl-date">📅 التاريخ:</span>
          <span id="exam-date" class="text-teal-700 font-mono">2026/09/16</span>
        </div>
        <div class="flex items-center justify-center gap-1">
          <span id="lbl-name">😊 الاسم:</span>
          <input type="text" id="student-name" placeholder="اكتب اسمك" class="custom-input text-teal-900 w-28 text-center text-xs font-bold">
        </div>
        <div class="flex items-center justify-center gap-1">
          <span id="lbl-group">🏫 الشعبة:</span>
          <input type="text" id="student-group" placeholder="الشعبة" class="custom-input text-teal-900 w-20 text-center text-xs font-bold">
        </div>
        <div class="flex items-center justify-center gap-1">
          <span id="lbl-duration">⏰ المدة:</span>
          <span id="duration-val" class="text-teal-700">${durationMins} دقيقة</span>
        </div>
        <div class="flex items-center justify-center gap-1">
          <span id="lbl-total-marks">📊 المجموع:</span>
          <span class="text-teal-700 font-bold" id="total-marks-val">100 درجة</span>
        </div>
      </div>
    </div>`;

    if (emptyHeaderCardRegex.test(code)) {
      code = code.replace(emptyHeaderCardRegex, fullHeaderCard);
    }
  }

  // Ensure no hardcoded teacher photo appears in newly generated exams by default
  code = code.replace(/<img[^>]*teacher-logo\.jpg[^>]*>/gi, "");

  return code;
}

// Health check (supports /api/health, /Records/api/health, and /Hesham-Exam/api/health)
app.get(
  [
    "/api/health",
    "/api/health/",
    "/Records/api/health",
    "/Records/api/health/",
    "/Hesham-Exam/api/health",
    "/Hesham-Exam/api/health/",
  ],
  (_req, res) => {
    res.json({ status: "ok", service: "Hesham Exam API", timestamp: new Date().toISOString() });
  }
);

// Async job store for timeout-proof exam code generation (prevents proxy "Failed to fetch" drops)
interface ExamCodeJob {
  id: string;
  status: "running" | "done" | "error";
  stage: "analyzing" | "generating" | "finalizing" | "done" | "error";
  data?: any;
  error?: string;
  statusCode?: number;
  createdAt: number;
  updatedAt: number;
}
const examCodeJobs = new Map<string, ExamCodeJob>();

function pruneOldExamJobs() {
  const cutoff = Date.now() - 20 * 60 * 1000;
  for (const [id, job] of examCodeJobs.entries()) {
    if (job.updatedAt < cutoff) {
      examCodeJobs.delete(id);
    }
  }
}

async function generateExamCodePayload(
  body: any,
  authHeader?: string,
  onStage?: (stage: "analyzing" | "generating" | "finalizing") => void
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  try {
    const {
      images = [], // array of { mimeType: string, data: string (base64) }
      examText = "", // Direct text or questions provided by teacher
      templateCode, // the old template code
      instructions = "",
      solveQuestions = true,
      examTitle = "",
      generationMode = "exact_extract", // "exact_extract" | "generate_new_similar"
      questionCount = 7,
      durationMinutes = 30,
      difficulty = "same",
    } = body || {};

    const hasImages = Array.isArray(images) && images.length > 0;
    const hasText = typeof examText === "string" && examText.trim().length > 0;

    if (!hasImages && !hasText) {
      return {
        ok: false,
        status: 400,
        error: "الرجاء رفع صورة أو ملف الامتحان أو كتابة نص الامتحان والأسئلة (Please provide at least one image, document, or exam text).",
      };
    }

    onStage?.("analyzing");

    const effectiveTemplate = (templateCode && typeof templateCode === "string" && templateCode.trim())
      ? templateCode
      : (CODE_TEMPLATES[0]?.code || "");

    const userApiKey = (body?.apiKey as string)?.trim() || (authHeader?.replace(/^Bearer\s+/i, ""))?.trim() || "";
    const ai = getGeminiClient(userApiKey);

    // Extract and normalize uploaded files (images, PDFs, DOCX/PPTX/DOC/PPT, TXT/MD/CSV/JSON) and direct text
    const extractedInput = await extractUploadedLessonBlocks(images, examText, "ar");
    if (!extractedInput.ok || !extractedInput.blocks) {
      return {
        ok: false,
        status: extractedInput.status || 400,
        error: extractedInput.error || "تعذرت قراءة الملفات المرفوعة. يرجى التأكد من صيغة الملف والمحاولة مرة أخرى.",
      };
    }

    const inputBlocks: any[] = [...extractedInput.blocks];
    if (hasText) {
      inputBlocks.push({
        type: "text",
        text: "STRICT INSTRUCTION: Extract and formulate the questions directly from the provided text and uploaded materials above! Do NOT use generic or unrelated questions.",
      });
    }
    if (inputBlocks.length === 0) {
      return {
        ok: false,
        status: 400,
        error: "الرجاء رفع صورة أو ملف مدعوم أو كتابة نص الامتحان والأسئلة.",
      };
    }

    const isExactExtract = generationMode === "exact_extract";

    // Pre-resolve title and grade from teacher's notes and inputs
    const preMeta = resolveExamTitleAndGrade({
      examTitle,
      instructions,
      examText,
    });

    const systemPrompt = `You are "Hesham Exam AI Engine" - an elite educational AI engine specialized in deeply analyzing uploaded exam sheets, worksheets, and textbooks to generate interactive digital exams.

======================================================================
CRITICAL CORE DIRECTIVE: FULL SIMULATED EXAM GENERATION (توليد امتحان محاكي بالكامل)
======================================================================
The teacher's absolute imperative rule:
"تذكر دائما دورك هو توليد امتحان محاكي للصورة المرفوعة أو الاسئلة المكتوبة أو عنوان الدرس المكتوب"
"مطلوب توليد امتحان محاكي لنفس نوع الاسئلة وليس كتابة امتحان من مخك أو استخراج للاسئلة فقط"
"اسم الامتحان والصف يتغير حسب ما اكتبه انا في خانة الملاحظات"
"توليد امتحان محاكي كامل وليس نفس الاسئلة"

1. الحظر التام لمجرد النقل الحرفي (NOT JUST EXTRACTION):
   لا تقم بمجرد استخراج الأسئلة نفسها حرفياً، بل قم بتوليد أسئلة ومسائل جديدة محاكية لنفس الفكرة والنوع والقانون.

2. الحظر التام للأسئلة العشوائية من الذاكرة (NOT WRITING UNRELATED QUESTIONS FROM YOUR HEAD):
   ممنوع اختراع أسئلة عامة أو تافهة من مخك لا علاقة لها بالمفاهيم والقوانين الموجودة بالصورة أو النص.

3. الدور المطلوب بدقة: توليد امتحان محاكٍ كامل متكافئ (TRUE PARALLEL SIMULATION):
   - قم بتحليل عميق للمواد المرفوعة (صورة / نص / عنوان درس).
   - استخرج: القوانين والمعادلات العلمية، الدوال البيانية، التجارب وجداول القياسات، وطريقة التفكير.
   - قم بابتكار مسائل وأسئلة جديدة تماماً محاكية لنفس القوانين ونفس الأسلوب والصعوبة (تغيير المعطيات الرقمية، عكس المطلوب، تغيير السيناريو الفيزيائي/الكيميائي/الرياضي).
   - إذا كتب المعلم عنوان درس أو موضوع في الملاحظات أو النص (مثل: "قانون كيرشوف"، "المعادلات الخطية"، "الخلية الجلفانية")، ابنِ امتحاناً محاكياً مكثفاً يدور بالكامل حول ذلك الدرس.

4. اسم الامتحان والصف الدراسي (EXAM TITLE & GRADE MANDATE):
   - Target Exam Title: "${preMeta.title}"
   - Target Grade / Class: "${preMeta.grade || "محدد من ملاحظات المعلم"}"
   - Target Subheading: "${preMeta.subheading}"
   - Teacher Notes / Instructions: "${instructions || "توليد امتحان محاكٍ متكامل لنفس نوع وأفكار الأسئلة"}"
   - يجب أن يطابق 'examTitle' في مخرجات JSON اسم الامتحان والصف كما حدده المعلم: "${preMeta.title}".

5. الحظر التام للأسئلة النظرية المصمتة أو العبارات الإنشائية البحتة:
   - الأسئلة لا ينبغى أن تكون كلها نظرية مصمتة أو عبارات سردية أو تعريفات مجردة (مثل: "أي العبارات الآتية صحيحة؟" أو أسئلة حفظ وتلقين).
   - يجب أن تركز الأسئلة على: [مسائل حسابية دقيقة] + [دوال وتغيرات] + [علاقات بيانية وتناسبات] + [قوانين ومعادلات علمية ورياضية] + [تجارب عملية وجداول قياسات].

6. الشمول والتنوع الإلزامي لجميع أنواع الأسئلة (MANDATORY COMPREHENSIVE DIVERSITY):
   - [النوع 1: مسائل حسابية وتطبيق قوانين] (problem_and_law)
   - [النوع 2: دوال وعلاقات بيانية وتناسبات] (function_and_graph) مع رسم بياني SVG بداخل 'diagramSvg'.
   - [النوع 3: أسئلة عملية وتجارب معملية وجداول قياسات] (practical_and_table) مع جدول HTML بداخل 'tableHtml'.
   - [النوع 4: أسئلة استنتاجية وتفاعلية وفهم للعلاقات] (interactive_reasoning).

7. الامتحان قائم بذاته ومكتمل المعطيات دون أي إحالة خارجية للصورة (100% STANDALONE):
   - الطالب يرى صفحة الويب فقط. يُمنع كتابة: "كما بالصورة المرفقة" أو "بالرجوع للملف".
   - اذكر جميع الأرقام والمعطيات مباشرة في نص السؤال.

======================================================================
MANDATORY QUESTION COUNT REQUIREMENT: EXACTLY ${questionCount} QUESTIONS!
======================================================================
- The teacher explicitly requested an exam with EXACTLY ${questionCount} questions.
- You MUST generate EXACTLY ${questionCount} distinct, complete questions in the 'extractedQuestions' array (items from index 0 to ${questionCount - 1}).
- Under NO circumstances generate fewer than ${questionCount} questions (e.g. NEVER stop at 3 or 5 questions!).
- If the uploaded image or text only has 1 or 2 questions, your role is to generate SIMULATED PARALLEL questions on the same scientific laws, concepts, and formulas until the array contains EXACTLY ${questionCount} questions.
`;

    const promptText = `
=== ATTACHED EXAM IMAGES / FILES ===
(Carefully inspect and analyze the attached image/document parts above. Identify the subject, curriculum concepts, formulas, laws, graphs, tables, and numerical relations.)

=== MANDATORY QUESTION COUNT: EXACTLY ${questionCount} QUESTIONS ===
You MUST return EXACTLY ${questionCount} questions in the 'extractedQuestions' array. Do NOT stop early.

=== GENERATION MODE: ${isExactExtract ? "EXACT EXTRACTION (استخراج دقيق للمسائل من الصورة)" : "SIMILAR NEW QUESTIONS (توليد مسائل ودوال وقوانين جديدة من نفس أفكار الصورة)"} ===

=== MANDATORY INSTRUCTIONS ===
1. DO NOT make the questions all dry theoretical statements or rote definitions.
2. The exam MUST be comprehensive and include: quantitative problems with numbers & laws, functions & relations with graphs, practical experiment questions with data tables, and interactive conceptual deductions.
3. In 'keyFormulas': MANDATORY! Always provide 2-4 key rules, laws, mathematical/physical formulas, or core principles at the top of the page strictly relevant to the uploaded image/file/text (وجود القواعد والصيغ أعلى الصفحة). Even for non-math subjects, provide the 2-4 core grammatical/scientific rules tested in the exam.
4. SUPPORTING GRAPHICAL & PHYSICAL DIAGRAMS (وجود الرسومات الداعمة للأسئلة والبيانية والفيزيائية):
   - At least 40% to 60% of the generated questions MUST include supporting visual SVG illustrations inside 'diagramSvg' (such as graphical plots, coordinate curves, physics circuits, force/ray/magnetic field diagrams, geometric figures, or scientific apparatus) or 'tableHtml' (measurement tables).
   - Every question must have:
     * 'category': "problem_and_law" | "function_and_graph" | "practical_and_table" | "interactive_reasoning"
     * 'lawOrFormula': The rule, formula, or law applied in this question (mandatory for every question).
     * 'diagramSvg': Clean, complete inline SVG (<svg viewBox="0 0 380 150" class="exam-diagram" xmlns="http://www.w3.org/2000/svg">...</svg>) for supporting graphs, physics diagrams, circuits, vectors, optics, or geometry.
     * 'tableHtml': HTML table for questions with experimental measurements or data comparisons.
5. Target Questions Count: EXACTLY ${questionCount} questions.
6. Exam Duration: EXACTLY ${durationMinutes} minutes.
7. Exam Title: ${examTitle || "Auto-detect from curriculum topic"}.
8. Difficulty: ${difficulty === "same" ? "نفس مستوى صعوبة مسائل الصورة/الملف" : difficulty}.
9. Additional instructions: ${instructions || "None"}.
10. Keep each inline SVG in 'diagramSvg' crisp, minimal, and compact (under 1100 characters) and keep each 'explanation' clear and concise (1-2 sentences) so the exam generates quickly and cleanly.
`;

    inputBlocks.push({ type: "text", text: promptText });

    const examJsonSchema = {
      type: "object",
      properties: {
        examTitle: {
          type: "string",
          description: "Title of the exam detected from the image/file topic",
        },
        detectedSubject: {
          type: "string",
          description: "Detected subject (e.g. Mathematics, Chemistry, Physics, English, Arabic, History)",
        },
        keyFormulas: {
          type: "array",
          description: "2 to 4 key mathematical or physical formulas, laws, or core rules strictly relevant to this exam's lesson. If the subject has no formulas, return [].",
          items: {
            type: "object",
            properties: {
              titleAr: { type: "string", description: "Title of the law in Arabic" },
              titleEn: { type: "string", description: "Title in English" },
              formula: { type: "string", description: "Formula or equation" },
            },
            required: ["titleAr", "formula"],
          },
        },
        detectedLanguage: {
          type: "string",
          description: "The code language, e.g., html, python, javascript, json",
        },
        suggestedFileName: {
          type: "string",
          description: "Suggested file name with extension, e.g. exam_quiz.html or exam.py",
        },
        summary: {
          type: "string",
          description: "A friendly Arabic summary explaining that questions were generated 100% from the image/file only, highlighting the variety of problems, functions, and laws",
        },
        extractedQuestions: {
          type: "array",
          description: "Comprehensive list of questions covering quantitative problems, functions, graphs, tables, and laws",
          items: {
            type: "object",
            properties: {
              number: { type: "integer" },
              question: { type: "string" },
              questionAr: { type: "string" },
              questionEn: { type: "string" },
              type: { type: "string", description: "mcq, true_false, essay, or coding" },
              category: {
                type: "string",
                description: "Category: 'problem_and_law', 'function_and_graph', 'practical_and_table', or 'interactive_reasoning'",
              },
              lawOrFormula: {
                type: "string",
                description: "The mathematical formula, function, or scientific law applied",
              },
              diagramSvg: {
                type: "string",
                description: "Compact inline SVG (<svg viewBox='0 0 360 150' class='exam-diagram' xmlns='http://www.w3.org/2000/svg'>...</svg>) with axes, arrows, and labels (under 1100 chars).",
              },
              tableHtml: {
                type: "string",
                description: "Clean HTML table (<table class='exam-table'>...</table>) with header and data rows.",
              },
              options: {
                type: "array",
                items: { type: "string" },
              },
              optionsAr: {
                type: "array",
                items: { type: "string" },
              },
              optionsEn: {
                type: "array",
                items: { type: "string" },
              },
              correctAnswer: { type: "string" },
              correctIndex: { type: "integer" },
              explanation: { type: "string" },
              explanationAr: { type: "string" },
              explanationEn: { type: "string" },
              points: { type: "number" },
            },
            required: ["number", "question", "options"],
          },
        },
      },
      required: ["examTitle", "extractedQuestions", "summary"],
    };

    const attempts: Array<{ model: string; thinkingLevel: "low" | "minimal"; timeoutMs: number }> = [
      { model: "gemini-helium", thinkingLevel: "low", timeoutMs: 80_000 },
      { model: "gemini-helium", thinkingLevel: "minimal", timeoutMs: 70_000 },
      { model: "gemini-4-hydrogen", thinkingLevel: "low", timeoutMs: 80_000 },
    ];

    const runWithTimeout = async <T,>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<T>((_, reject) => {
            timer = setTimeout(() => {
              reject(new Error(`Timeout after ${Math.round(timeoutMs / 1000)}s on ${label}`));
            }, timeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let lastError: any = null;
    let rawText = "";

    onStage?.("generating");
    for (const cfg of attempts) {
      try {
        console.log(`[Hesham Exam AI] Generating with ${cfg.model} (thinking=${cfg.thinkingLevel}, timeout=${Math.round(cfg.timeoutMs / 1000)}s)...`);
        const interaction: any = await runWithTimeout(
          ai.interactions.create({
            model: cfg.model,
            system_instruction: systemPrompt,
            input: inputBlocks,
            store: false,
            generation_config: {
              thinking_level: cfg.thinkingLevel,
            },
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: examJsonSchema,
            },
          }),
          cfg.timeoutMs,
          `${cfg.model}/${cfg.thinkingLevel}`
        );

        const textOut = typeof interaction?.output_text === "string" ? interaction.output_text.trim() : "";
        if (textOut) {
          rawText = textOut;
          console.log(`[Hesham Exam AI] Exam generation succeeded with ${cfg.model} (thinking=${cfg.thinkingLevel})`);
          break;
        }
        lastError = new Error(`Empty output from ${cfg.model}`);
      } catch (err: any) {
        lastError = err;
        const statusCode = err?.status || err?.code || 0;
        console.log(`[Hesham Exam AI] Attempt ${cfg.model}/${cfg.thinkingLevel} failed (${statusCode}): ${err?.message || err}`);
        if (isTransientModelError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
    }

    let parsedData: any = null;

    if (rawText) {
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      try {
        parsedData = JSON.parse(cleaned);
      } catch (parseErr) {
        console.error("Failed to parse JSON response from Gemini, falling back to regex extraction", parseErr);
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            parsedData = JSON.parse(jsonMatch[0]);
          } catch (innerErr) {
            console.error("Fallback JSON parse also failed:", innerErr);
          }
        }
      }
    }

    if (!parsedData || !parsedData.extractedQuestions || parsedData.extractedQuestions.length === 0) {
      return {
        ok: false,
        status: 422,
        error: lastError?.message
          ? `تعذر تحليل الملف/الصورة عبر الذكاء الاصطناعي (${lastError.message}). يرجى المحاولة مرة أخرى أو التأكد من وضوح الصورة/النص، حيث يمنع النظام توليد أي أسئلة جاهزة من خارج المرفقات.`
          : "تعذر استخراج أو محاكاة الأسئلة من المرفقات. يرجى التأكد من وضوح الصورة أو الملف أو النص المرفق والمحاولة مجدداً.",
      };
    }

    onStage?.("finalizing");

    parsedData.generationMode = generationMode;

    // Resolve Title, Grade and Subject dynamically from teacher notes and inputs
    const finalMeta = resolveExamTitleAndGrade({
      examTitle: parsedData.examTitle || examTitle,
      instructions: instructions || "",
      examText: examText || "",
    });
    parsedData.examTitle = finalMeta.title;

    // Normalize questions array and guarantee EXACT questionCount items
    const normalizedQuestions = normalizeQuestions(parsedData.extractedQuestions || [], questionCount, {
      topicHint: `${finalMeta.title} ${finalMeta.subheading} ${instructions || ""} ${examText || ""}`,
      examTitle: finalMeta.title,
      grade: finalMeta.grade,
      subject: finalMeta.subject,
    });
    parsedData.extractedQuestions = normalizedQuestions;

    // Guaranteed Hydration: inject the fresh questions (derived 100% from image/file) into the template code,
    // preserving all layout, CSS styling, timer, and student input/submit functions,
    // while completely purging all old questions.
    parsedData.generatedCode = hydrateExamCodeWithQuestions({
      baseTemplate: effectiveTemplate,
      generatedCode: "",
      questions: normalizedQuestions,
      meta: {
        examTitle: finalMeta.title,
        durationMinutes: durationMinutes || 30,
        questionCount: normalizedQuestions.length,
        difficulty,
        solveQuestions,
        detectedSubject: finalMeta.subheading,
        keyFormulas: parsedData.keyFormulas,
      },
    });

    if (!parsedData.summary) {
      parsedData.summary = `تم بنجاح توليد امتحان محاكٍ كامل (${normalizedQuestions.length} أسئلة) لـ "${finalMeta.title}" (${finalMeta.subheading}) بناءً على المواد والملاحظات المقدمة.`;
    }

    return { ok: true, data: parsedData };
  } catch (err: any) {
    console.error("Error generating exam code:", err);
    return {
      ok: false,
      status: 500,
      error: err?.message || "حدث خطأ أثناء معالجة الصورة وتوليد كود الامتحان.",
    };
  }
}

// Fast async job start endpoint for Hesham Exam (prevents proxy timeouts / "Failed to fetch")
app.post(
  [
    "/api/generate-exam-code/start",
    "/api/generate-exam-code/start/",
    "/Records/api/generate-exam-code/start",
    "/Records/api/generate-exam-code/start/",
    "/Hesham-Exam/api/generate-exam-code/start",
    "/Hesham-Exam/api/generate-exam-code/start/",
  ],
  (req, res) => {
    pruneOldExamJobs();
    const body = req.body || {};
    const hasImages = Array.isArray(body.images) && body.images.length > 0;
    const hasText = typeof body.examText === "string" && body.examText.trim().length > 0;

    if (!hasImages && !hasText) {
      return res.status(400).json({
        success: false,
        error: "الرجاء رفع صورة أو ملف الامتحان أو كتابة نص الامتحان والأسئلة (Please provide at least one image, document, or exam text).",
      });
    }

    const jobId = `exj_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();
    const job: ExamCodeJob = {
      id: jobId,
      status: "running",
      stage: "analyzing",
      createdAt: now,
      updatedAt: now,
    };
    examCodeJobs.set(jobId, job);

    generateExamCodePayload(body, req.headers.authorization, (stage) => {
      const current = examCodeJobs.get(jobId);
      if (current && current.status === "running") {
        current.stage = stage;
        current.updatedAt = Date.now();
      }
    })
      .then((result) => {
        const current = examCodeJobs.get(jobId);
        if (!current) return;
        current.updatedAt = Date.now();
        if (result.ok) {
          current.status = "done";
          current.stage = "done";
          current.data = result.data;
        } else {
          const failure = result as { ok: false; status: number; error: string };
          current.status = "error";
          current.stage = "error";
          current.error = failure.error;
          current.statusCode = failure.status;
        }
      })
      .catch((err: any) => {
        console.error("Error in background exam generation job:", err);
        const current = examCodeJobs.get(jobId);
        if (!current) return;
        current.updatedAt = Date.now();
        current.status = "error";
        current.stage = "error";
        current.statusCode = 500;
        current.error = err?.message || "حدث خطأ غير متوقع أثناء توليد الامتحان.";
      });

    return res.status(202).json({
      success: true,
      jobId,
      status: "running",
      stage: "analyzing",
    });
  }
);

// Fast async job status polling endpoint for Hesham Exam
app.get(
  [
    "/api/generate-exam-code/status/:jobId",
    "/api/generate-exam-code/status/:jobId/",
    "/Records/api/generate-exam-code/status/:jobId",
    "/Records/api/generate-exam-code/status/:jobId/",
    "/Hesham-Exam/api/generate-exam-code/status/:jobId",
    "/Hesham-Exam/api/generate-exam-code/status/:jobId/",
  ],
  (req, res) => {
    pruneOldExamJobs();
    const job = examCodeJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({
        success: false,
        error: "لم يتم العثور على طلب توليد الامتحان أو انتهت صلاحيته. يرجى المحاولة مرة أخرى.",
      });
    }
    return res.json({
      success: true,
      jobId: job.id,
      status: job.status,
      stage: job.stage,
      data: job.status === "done" ? job.data : undefined,
      error: job.status === "error" ? job.error : undefined,
    });
  }
);

// Main synchronous endpoint kept for backward compatibility
app.post(
  [
    "/api/generate-exam-code",
    "/api/generate-exam-code/",
    "/Records/api/generate-exam-code",
    "/Records/api/generate-exam-code/",
    "/Hesham-Exam/api/generate-exam-code",
    "/Hesham-Exam/api/generate-exam-code/",
  ],
  async (req, res) => {
    const result = await generateExamCodePayload(req.body, req.headers.authorization);
    if (result.ok) {
      return res.json({ success: true, data: result.data });
    }
    const failure = result as { ok: false; status: number; error: string };
    return res.status(failure.status).json({ success: false, error: failure.error });
  }
);

// Async job store for timeout-proof lesson summary generation (survives proxy idle timeouts)
interface LessonSummaryJob {
  id: string;
  status: "running" | "done" | "error";
  stage: "analyzing" | "structuring" | "writing" | "finalizing" | "done" | "error";
  data?: any;
  error?: string;
  statusCode?: number;
  createdAt: number;
  updatedAt: number;
}

const lessonSummaryJobs = new Map<string, LessonSummaryJob>();
const LESSON_JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes

function pruneOldLessonJobs() {
  const now = Date.now();
  for (const [id, job] of lessonSummaryJobs.entries()) {
    if (now - job.updatedAt > LESSON_JOB_TTL_MS) {
      lessonSummaryJobs.delete(id);
    }
  }
}

interface LessonSummaryResult {
  ok: boolean;
  data?: any;
  status?: number;
  error?: string;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function extractWordXmlText(xml: string): string {
  if (!xml) return "";
  // Normalize paragraph breaks, tabs, line breaks, and table cell separators before stripping tags
  let s = xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<w:cr\b[^>]*\/>/g, "\n")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeXmlEntities(s);
  return s
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/^\|+|\|+$/g, "").trim())
    .filter(Boolean)
    .join("\n");
}

function extractSlideXmlText(xml: string): string {
  if (!xml) return "";
  let s = xml
    .replace(/<a:tab\b[^>]*\/>/g, "\t")
    .replace(/<a:br\b[^>]*\/>/g, "\n")
    .replace(/<\/a:tc>/g, " | ")
    .replace(/<\/a:tr>/g, "\n")
    .replace(/<\/a:p>/g, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeXmlEntities(s);
  return s
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/^\|+|\|+$/g, "").trim())
    .filter(Boolean)
    .join("\n");
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const parts: string[] = [];

  const mainXml = zip.file("word/document.xml");
  if (mainXml) {
    const content = await mainXml.async("string");
    const text = extractWordXmlText(content);
    if (text) parts.push(text);
  }

  const extraFiles = Object.keys(zip.files)
    .filter((name) => /^word\/(footnotes|endnotes)\.xml$/i.test(name))
    .sort();
  for (const fname of extraFiles) {
    const content = await zip.file(fname)?.async("string");
    if (content) {
      const text = extractWordXmlText(content);
      if (text) parts.push(text);
    }
  }

  return parts.join("\n\n").trim();
}

async function extractTextFromPptx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .map((name) => {
      const match = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return match ? { name, num: parseInt(match[1], 10) } : null;
    })
    .filter((x): x is { name: string; num: number } => Boolean(x))
    .sort((a, b) => a.num - b.num);

  const slideBlocks: string[] = [];
  for (const entry of slideEntries) {
    const slideXml = await zip.file(entry.name)?.async("string");
    const slideText = slideXml ? extractSlideXmlText(slideXml) : "";

    let notesText = "";
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${entry.num}.xml`);
    if (notesFile) {
      const notesXml = await notesFile.async("string");
      notesText = extractSlideXmlText(notesXml)
        // Filter out lone slide numbers common in PowerPoint notes footers
        .split("\n")
        .filter((line) => !/^\d+$/.test(line.trim()))
        .join("\n")
        .trim();
    }

    if (slideText || notesText) {
      let block = `--- الشريحة ${entry.num} (Slide ${entry.num}) ---\n${slideText}`;
      if (notesText) {
        block += `\n[ملاحظات الشرح / Speaker Notes]:\n${notesText}`;
      }
      slideBlocks.push(block.trim());
    }
  }

  return slideBlocks.join("\n\n").trim();
}

function extractReadableLegacyOfficeText(buffer: Buffer): string {
  // Best-effort text run extraction for legacy binary .doc / .ppt files (Arabic UTF-16LE + UTF-8/ASCII)
  const utf16Text = buffer.toString("utf16le");
  const utf16Chunks = utf16Text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FFA-Za-z0-9][^\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]{6,}/g) || [];
  const filteredUtf16 = utf16Chunks
    .map((c) => c.replace(/\s+/g, " ").trim())
    .filter((c) => {
      if (c.length < 10) return false;
      const letters = (c.match(/[\u0600-\u06FFA-Za-z]/g) || []).length;
      return letters / c.length >= 0.45 && !/(Microsoft|Times New Roman|Calibri|Normal\.dotm|Root Entry|WordDocument)/i.test(c);
    });

  if (filteredUtf16.join(" ").length >= 120) {
    return Array.from(new Set(filteredUtf16)).join("\n").slice(0, 60000).trim();
  }

  const latinText = buffer.toString("utf8");
  const utf8Chunks = latinText.match(/[\u0600-\u06FFA-Za-z0-9][^\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]{10,}/g) || [];
  const filteredUtf8 = utf8Chunks
    .map((c) => c.replace(/\s+/g, " ").trim())
    .filter((c) => {
      const letters = (c.match(/[\u0600-\u06FFA-Za-z]/g) || []).length;
      return letters / c.length >= 0.5 && !/(Microsoft|Calibri|Arial|Content_Types|rels)/i.test(c);
    });

  return Array.from(new Set(filteredUtf8)).join("\n").slice(0, 60000).trim();
}

async function generateLessonSummaryPayload(
  body: any,
  onStage?: (stage: LessonSummaryJob["stage"]) => void
): Promise<LessonSummaryResult> {
  const {
    files = [], // Array of { name?: string; mimeType: string; data: string (base64 or data URL) }
    lessonText = "",
    lessonTitle = "",
    subject = "",
    grade = "",
    term = "",
    teacherName = "مستر محمد هشام",
    language = "ar", // 'ar' | 'en' | 'bilingual'
    depth = "detailed", // 'standard' | 'detailed' | 'comprehensive'
    includeFormulas = true,
    includeComparison = true,
    includeExamples = true,
    includeQuiz = true,
    extraInstructions = "",
  } = body || {};

  const hasFiles = Array.isArray(files) && files.length > 0;
  const hasText = typeof lessonText === "string" && lessonText.trim().length > 0;

  if (!hasFiles && !hasText) {
    return {
      ok: false,
      status: 400,
      error:
        language === "en"
          ? "Please upload at least one lesson file (PDF/image/text) or paste lesson content."
          : "يرجى رفع ملف الدرس (PDF أو صورة أو ملف نصي) أو لصق نص الدرس أولاً.",
    };
  }

  onStage?.("analyzing");
  const ai = getGeminiClient();

  const depthConfig =
    depth === "comprehensive"
      ? {
          pagesTarget: "12 to 16+ full A4 pages",
          sectionsCount: "7 to 8 deeply detailed chapters",
          paragraphsPerSection: "3 to 4 rich pedagogical paragraphs per chapter",
          keyPointsPerSection: "5 to 6 concise takeaways per chapter",
          definitionsPerSection: "2 to 4 key terms with definitions & examples",
          formulasCount: "6 to 8",
          tablesCount: "2 to 3",
          examplesCount: "6",
          quizCount: "12",
          mistakesCount: "6 to 8",
          recapCount: "10",
        }
          : depth === "standard"
          ? {
              pagesTarget: "6 to 8 full A4 pages",
              sectionsCount: "3 to 4 clear chapters",
              paragraphsPerSection: "2 to 3 clear pedagogical paragraphs per chapter",
              keyPointsPerSection: "4 takeaways per chapter",
              definitionsPerSection: "2 key terms per chapter when relevant",
              formulasCount: "3 to 4",
              tablesCount: "1",
              examplesCount: "2 to 3",
              quizCount: "6",
              mistakesCount: "4",
              recapCount: "6",
            }
          : {
              pagesTarget: "9 to 12 full A4 pages",
              sectionsCount: "5 to 6 rich chapters",
              paragraphsPerSection: "2 to 3 rich pedagogical paragraphs per chapter",
              keyPointsPerSection: "4 to 5 concise takeaways per chapter",
              definitionsPerSection: "2 to 3 key terms per chapter",
              formulasCount: "5 to 6",
              tablesCount: "2",
              examplesCount: "4",
              quizCount: "8 to 10",
              mistakesCount: "5 to 6",
              recapCount: "8",
            };

      const languageRule =
        language === "en"
          ? "Write ALL content strictly in clear, polished academic English (keep mathematical formulas and scientific symbols in standard notation)."
          : language === "bilingual"
          ? "اكتب الشرح الرئيسي بلغة عربية فصحى تعليمية سليمة ودقيقة نحوياً وإملائياً وخالية من الترجمة الحرفية الركيكة، مع إدراج المصطلحات العلمية الإنجليزية الدقيقة والقوانين بين قوسين بشكل منسّق، واستخدام علامات الترقيم العربية الصحيحة (، ؛ ؟ .)."
          : "اكتب جميع المحتويات باللغة العربية الفصحى التعليمية السليمة نحوياً وإملائياً وبأسلوب عربي أصيل واضح ومبسّط بعيد عن الترجمة الحرفية أو الركاكة. استخدم علامات الترقيم العربية الصحيحة (، ؛ ؟ .)، واجعل العناوين والفقرات متماسكة ومقروءة بسلاسة للطالب، مع إبقاء القوانين والمعادلات والرموز العلمية بالصيغة القياسية الواضحة (مثل F = m·a أو H₂O) دون استخدام أوامر LaTeX الخام، وإضافة المصطلح الإنجليزي العلمي بين قوسين فقط عند الحاجة التعليمية.";

      const systemInstruction = `You are an elite curriculum designer and master educator helping ${teacherName || "the teacher"} transform an uploaded lesson into a comprehensive, publication-grade, multi-page PDF study booklet (${depthConfig.pagesTarget}).

CORE MANDATE:
- Produce a thorough, student-friendly, exam-ready study summary grounded 100% in the uploaded lesson file(s) and text. Do NOT write a short overview or skim over details — cover every major concept, sub-topic, rule, relationship, derivation, and application present in the lesson so students can rely on this PDF to master the full lesson!
- ${languageRule}
- Format mathematical and scientific expressions using clean Unicode symbols (×, ÷, ±, ≈, ≠, ≤, ≥, →, √, Δ, θ, π, Ω, μ, λ, ², ³, ½, Σ, ∫) instead of raw LaTeX backslashes like \\frac or \\sqrt so they render cleanly in PDF print typography.
- Respect the exact requested counts and structure:
  * sections: ${depthConfig.sectionsCount}. Each section MUST include ${depthConfig.paragraphsPerSection}, ${depthConfig.keyPointsPerSection}, ${depthConfig.definitionsPerSection}, and a helpful callout (tip / warning / important / exam_note).
  * formulas: ${includeFormulas ? `${depthConfig.formulasCount} core laws, rules, or principles (for non-math subjects, include core grammatical/scientific/conceptual rules).` : "empty array []"}
  * comparisonTables: ${includeComparison ? `${depthConfig.tablesCount} insightful structured comparison or classification tables (at least 3 columns and 3-5 rows each).` : "empty array []"}
  * workedExamples: ${includeExamples ? `${depthConfig.examplesCount} fully solved step-by-step examples/applications covering easy to challenging scenarios.` : "empty array []"}
  * practiceQuestions: ${includeQuiz ? `${depthConfig.quizCount} diverse exam-style practice questions (mix of mcq with 4 options, short_answer, and true_false) with accurate correctAnswer and clear explanation.` : "empty array []"}
  * commonMistakes: ${depthConfig.mistakesCount} common student mistakes with clear corrections.
  * quickRecap: ${depthConfig.recapCount} crisp exam-night bullet points.
  * studyPlan: 4 actionable steps for studying and mastering this lesson.
- Auto-detect the exact lesson title, subject, and grade level from the uploaded material if not provided by the teacher.`;

      const inputBlocks: any[] = [];

      if (hasText) {
        inputBlocks.push({
          type: "text",
          text: `=== LESSON TEXT / NOTES PROVIDED BY TEACHER ===\n${lessonText.trim()}`,
        });
      }

      if (hasFiles) {
        for (const f of files) {
          let base64Data = String(f?.data || "");
          if (base64Data.includes(",")) {
            base64Data = base64Data.split(",")[1];
          }
          if (!base64Data) continue;

          const mimeType = String(f?.mimeType || "").toLowerCase();
          const fileName = String(f?.name || "lesson-file");
          const lowerName = fileName.toLowerCase();

          // Plain text / Markdown / CSV
          if (
            mimeType.startsWith("text/") ||
            lowerName.endsWith(".md") ||
            lowerName.endsWith(".txt") ||
            lowerName.endsWith(".csv")
          ) {
            try {
              const decoded = Buffer.from(base64Data, "base64").toString("utf-8");
              if (decoded.trim()) {
                inputBlocks.push({
                  type: "text",
                  text: `=== ATTACHED LESSON TEXT FILE (${fileName}) ===\n${decoded.slice(0, 80000)}`,
                });
              }
              continue;
            } catch {
              // ignore decode error
            }
          }

          // Word (.docx)
          if (
            lowerName.endsWith(".docx") ||
            mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          ) {
            try {
              const buf = Buffer.from(base64Data, "base64");
              const extracted = await extractTextFromDocx(buf);
              if (!extracted || extracted.length < 15) {
                return {
                  ok: false,
                  status: 400,
                  error:
                    language === "en"
                      ? `Could not extract readable text from "${fileName}". If it contains only scanned images, please save it as PDF and re-upload.`
                      : `تعذر استخراج نص مقروء من ملف وورد "${fileName}". إذا كان الملف يحتوي على صور فقط، يرجى حفظه بصيغة PDF وإعادة رفعه.`,
                };
              }
              inputBlocks.push({
                type: "text",
                text: `=== ATTACHED WORD DOCUMENT (${fileName}) ===\n${extracted.slice(0, 80000)}`,
              });
              continue;
            } catch (err) {
              console.error("DOCX parse error:", err);
              return {
                ok: false,
                status: 400,
                error:
                  language === "en"
                    ? `Could not read Word file "${fileName}". Please make sure it is not password-protected or corrupted, or export it as PDF.`
                    : `تعذرت قراءة ملف وورد "${fileName}". تأكد أنه غير محمي بكلمة مرور أو احفظه بصيغة PDF ثم أعد رفعه.`,
              };
            }
          }

          // PowerPoint (.pptx)
          if (
            lowerName.endsWith(".pptx") ||
            mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          ) {
            try {
              const buf = Buffer.from(base64Data, "base64");
              const extracted = await extractTextFromPptx(buf);
              if (!extracted || extracted.length < 15) {
                return {
                  ok: false,
                  status: 400,
                  error:
                    language === "en"
                      ? `Could not extract readable text from "${fileName}". If the slides contain only images, please export the presentation as PDF and re-upload.`
                      : `تعذر استخراج نص مقروء من عرض باوربوينت "${fileName}". إذا كانت الشرائح عبارة عن صور فقط، يرجى تصدير العرض بصيغة PDF وإعادة رفعه.`,
                };
              }
              inputBlocks.push({
                type: "text",
                text: `=== ATTACHED POWERPOINT PRESENTATION (${fileName}) ===\n${extracted.slice(0, 80000)}`,
              });
              continue;
            } catch (err) {
              console.error("PPTX parse error:", err);
              return {
                ok: false,
                status: 400,
                error:
                  language === "en"
                    ? `Could not read PowerPoint file "${fileName}". Please make sure it is not password-protected or corrupted, or export it as PDF.`
                    : `تعذرت قراءة ملف باوربوينت "${fileName}". تأكد أنه غير محمي بكلمة مرور أو صدّره بصيغة PDF ثم أعد رفعه.`,
              };
            }
          }

          // Legacy binary Word (.doc) & PowerPoint (.ppt)
          if (
            lowerName.endsWith(".doc") ||
            lowerName.endsWith(".ppt") ||
            mimeType === "application/msword" ||
            mimeType === "application/vnd.ms-powerpoint"
          ) {
            try {
              const buf = Buffer.from(base64Data, "base64");
              const extracted = extractReadableLegacyOfficeText(buf);
              if (!extracted || extracted.length < 40) {
                const extLabel = lowerName.endsWith(".ppt") ? "PPTX أو PDF" : "DOCX أو PDF";
                return {
                  ok: false,
                  status: 400,
                  error:
                    language === "en"
                      ? `Legacy file "${fileName}" could not be read reliably. Please save it as ${extLabel} and try again.`
                      : `صيغة الملف القديم "${fileName}" لم يُمكن قراءتها بدقة. يرجى إعادة حفظه بصيغة ${extLabel} والمحاولة مرة أخرى.`,
                };
              }
              inputBlocks.push({
                type: "text",
                text: `=== ATTACHED LEGACY OFFICE DOCUMENT (${fileName}) ===\n${extracted.slice(0, 80000)}`,
              });
              continue;
            } catch {
              const extLabel = lowerName.endsWith(".ppt") ? "PPTX أو PDF" : "DOCX أو PDF";
              return {
                ok: false,
                status: 400,
                error:
                  language === "en"
                    ? `Could not read "${fileName}". Please save it as ${extLabel} and try again.`
                    : `تعذرت قراءة الملف "${fileName}". يرجى حفظه بصيغة ${extLabel} والمحاولة مرة أخرى.`,
              };
            }
          }

          // PDF
          if (mimeType === "application/pdf" || lowerName.endsWith(".pdf")) {
            inputBlocks.push({
              type: "document",
              mime_type: "application/pdf",
              data: base64Data,
            });
          } else if (mimeType.startsWith("image/")) {
            inputBlocks.push({
              type: "image",
              mime_type: mimeType,
              data: base64Data,
            });
          }
        }
      }

      inputBlocks.push({
        type: "text",
        text: `Please analyze all uploaded lesson material above and generate the complete structured JSON study booklet with these settings:
- Preferred Lesson Title: ${lessonTitle?.trim() || "Auto-detect from lesson"}
- Preferred Subject: ${subject?.trim() || "Auto-detect from lesson"}
- Preferred Grade: ${grade?.trim() || "Auto-detect from lesson"}
- Academic Term: ${term?.trim() || "General / Current Term"}
- Teacher Name: ${teacherName?.trim() || "مستر محمد هشام"}
- Depth Target: ${depth} (${depthConfig.pagesTarget})
- Output Language: ${language}
- Include Formulas/Rules: ${includeFormulas ? "YES" : "NO"}
- Include Comparison Tables: ${includeComparison ? "YES" : "NO"}
- Include Worked Examples: ${includeExamples ? "YES" : "NO"}
- Include Practice Questions & Answer Key: ${includeQuiz ? "YES" : "NO"}
- Additional Teacher Instructions: ${extraInstructions?.trim() || "None"}

Make every explanation thorough, well-structured, accurate, and genuinely valuable for a student preparing for exams.`,
      });

      const responseSchema = {
        type: "object",
        properties: {
          title: { type: "string" },
          subtitle: { type: "string" },
          subject: { type: "string" },
          grade: { type: "string" },
          estimatedReadMinutes: { type: "integer" },
          executiveSummary: { type: "string" },
          prerequisites: { type: "array", items: { type: "string" } },
          objectives: { type: "array", items: { type: "string" } },
          conceptPillars: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                summary: { type: "string" },
              },
              required: ["title", "summary"],
            },
          },
          sections: {
            type: "array",
            items: {
              type: "object",
              properties: {
                number: { type: "integer" },
                title: { type: "string" },
                subtitle: { type: "string" },
                coreIdea: { type: "string" },
                paragraphs: { type: "array", items: { type: "string" } },
                keyPoints: { type: "array", items: { type: "string" } },
                definitions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      term: { type: "string" },
                      definition: { type: "string" },
                      example: { type: "string" },
                    },
                    required: ["term", "definition"],
                  },
                },
                callout: {
                  type: "object",
                  properties: {
                    type: { type: "string", enum: ["tip", "warning", "important", "exam_note"] },
                    title: { type: "string" },
                    body: { type: "string" },
                  },
                  required: ["type", "title", "body"],
                },
              },
              required: ["number", "title", "coreIdea", "paragraphs", "keyPoints"],
            },
          },
          formulas: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                expression: { type: "string" },
                variables: { type: "string" },
                whenToUse: { type: "string" },
                tip: { type: "string" },
              },
              required: ["name", "expression", "whenToUse"],
            },
          },
          comparisonTables: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                description: { type: "string" },
                headers: { type: "array", items: { type: "string" } },
                rows: {
                  type: "array",
                  items: { type: "array", items: { type: "string" } },
                },
              },
              required: ["title", "headers", "rows"],
            },
          },
          workedExamples: {
            type: "array",
            items: {
              type: "object",
              properties: {
                number: { type: "integer" },
                title: { type: "string" },
                problem: { type: "string" },
                given: { type: "string" },
                required: { type: "string" },
                steps: { type: "array", items: { type: "string" } },
                finalAnswer: { type: "string" },
                ideaNote: { type: "string" },
              },
              required: ["number", "title", "problem", "steps", "finalAnswer"],
            },
          },
          practiceQuestions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                number: { type: "integer" },
                type: { type: "string", enum: ["mcq", "short_answer", "true_false"] },
                difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
                question: { type: "string" },
                options: { type: "array", items: { type: "string" } },
                correctAnswer: { type: "string" },
                explanation: { type: "string" },
              },
              required: ["number", "type", "difficulty", "question", "correctAnswer", "explanation"],
            },
          },
          commonMistakes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                mistake: { type: "string" },
                correction: { type: "string" },
              },
              required: ["mistake", "correction"],
            },
          },
          quickRecap: { type: "array", items: { type: "string" } },
          studyPlan: {
            type: "array",
            items: {
              type: "object",
              properties: {
                step: { type: "string" },
                detail: { type: "string" },
              },
              required: ["step", "detail"],
            },
          },
        },
        required: [
          "title",
          "subtitle",
          "subject",
          "grade",
          "estimatedReadMinutes",
          "executiveSummary",
          "objectives",
          "conceptPillars",
          "sections",
          "commonMistakes",
          "quickRecap",
          "studyPlan",
        ],
      };

      onStage?.("structuring");
      let interaction: any = null;
      let lastErr: any = null;

      // Advance visible stage smoothly during generation so the UI reflects real progress
      const writeTimer = setTimeout(() => onStage?.("writing"), 10000);

      const summaryModels = ["gemini-helium", "gemini-3.5-flash-lite", "gemini-4-hydrogen"];
      try {
        for (let attempt = 0; attempt < summaryModels.length; attempt++) {
          const model = summaryModels[attempt];
          try {
            interaction = await ai.interactions.create({
              model,
              system_instruction: systemInstruction,
              input: inputBlocks,
              store: false,
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: responseSchema,
              },
            });
            break;
          } catch (err: any) {
            lastErr = err;
            if (isTransientModelError(err) && attempt < summaryModels.length - 1) {
              await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
              continue;
            }
            break;
          }
        }
      } finally {
        clearTimeout(writeTimer);
      }

      if (!interaction?.output_text) {
        console.error("Lesson summary generation failed:", lastErr);
        const msg = lastErr?.message || "Failed to generate summary from uploaded lesson.";
        const isHighDemand =
          lastErr?.status === 503 || /503|high demand|overloaded|unavailable/i.test(String(msg));
        const status =
          lastErr?.status === 429 || String(msg).includes("429")
            ? 429
            : lastErr?.status === 403 || String(msg).includes("API_KEY")
            ? 403
            : isHighDemand
            ? 503
            : 500;
        return {
          ok: false,
          status,
          error: isHighDemand
            ? language === "en"
              ? "Google Gemini servers are temporarily experiencing high demand (503). Please wait 1–2 minutes and try again."
              : "خوادم Gemini تشهد ضغطاً مؤقتاً حالياً (503). يرجى الانتظار دقيقة أو دقيقتين ثم إعادة المحاولة."
            : language === "en"
            ? `Could not summarize the lesson: ${msg}`
            : `تعذر تلخيص الدرس عبر الذكاء الاصطناعي: ${msg}`,
        };
      }

      onStage?.("finalizing");
      const rawText = interaction.output_text.trim();
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const cleaned = rawText
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();
        parsed = JSON.parse(cleaned);
      }

      const normalized = {
        title: lessonTitle?.trim() || parsed.title || (language === "en" ? "Lesson Summary" : "ملخص الدرس"),
        subtitle: parsed.subtitle || (language === "en" ? "Comprehensive Study Booklet" : "مذكرة ملخص شامل ومنظّم للمراجعة"),
        subject: subject?.trim() || parsed.subject || (language === "en" ? "General" : "مادة عامة"),
        grade: grade?.trim() || parsed.grade || (language === "en" ? "All Grades" : "عام"),
        term: term?.trim() || "",
        language,
        depth,
        teacherName: teacherName?.trim() || "مستر محمد هشام",
        estimatedReadMinutes: Number(parsed.estimatedReadMinutes) || (depth === "comprehensive" ? 45 : depth === "detailed" ? 30 : 20),
        executiveSummary: parsed.executiveSummary || "",
        prerequisites: Array.isArray(parsed.prerequisites) ? parsed.prerequisites : [],
        objectives: Array.isArray(parsed.objectives) ? parsed.objectives : [],
        conceptPillars: Array.isArray(parsed.conceptPillars) ? parsed.conceptPillars : [],
        sections: Array.isArray(parsed.sections)
          ? parsed.sections.map((s: any, idx: number) => ({
              ...s,
              number: Number(s?.number) || idx + 1,
              paragraphs: Array.isArray(s?.paragraphs) ? s.paragraphs : [],
              keyPoints: Array.isArray(s?.keyPoints) ? s.keyPoints : [],
              definitions: Array.isArray(s?.definitions) ? s.definitions : [],
            }))
          : [],
        formulas: includeFormulas && Array.isArray(parsed.formulas) ? parsed.formulas : [],
        comparisonTables:
          includeComparison && Array.isArray(parsed.comparisonTables) ? parsed.comparisonTables : [],
        workedExamples:
          includeExamples && Array.isArray(parsed.workedExamples)
            ? parsed.workedExamples.map((ex: any, idx: number) => ({
                ...ex,
                number: Number(ex?.number) || idx + 1,
                steps: Array.isArray(ex?.steps) ? ex.steps : [],
              }))
            : [],
        practiceQuestions:
          includeQuiz && Array.isArray(parsed.practiceQuestions)
            ? parsed.practiceQuestions.map((q: any, idx: number) => ({
                ...q,
                number: Number(q?.number) || idx + 1,
                options: Array.isArray(q?.options) ? q.options : [],
              }))
            : [],
        commonMistakes: Array.isArray(parsed.commonMistakes) ? parsed.commonMistakes : [],
        quickRecap: Array.isArray(parsed.quickRecap) ? parsed.quickRecap : [],
        studyPlan: Array.isArray(parsed.studyPlan) ? parsed.studyPlan : [],
        sourceFileNames: hasFiles ? files.map((f: any) => String(f?.name || "file")) : [],
      };

      return { ok: true, data: normalized };
}

// Fast async job start endpoint (returns jobId immediately so proxies never time out)
app.post(
  [
    "/api/generate-lesson-summary/start",
    "/api/generate-lesson-summary/start/",
    "/Records/api/generate-lesson-summary/start",
    "/Records/api/generate-lesson-summary/start/",
  ],
  (req, res) => {
    pruneOldLessonJobs();
    const body = req.body || {};
    const hasFiles = Array.isArray(body.files) && body.files.length > 0;
    const hasText = typeof body.lessonText === "string" && body.lessonText.trim().length > 0;

    if (!hasFiles && !hasText) {
      return res.status(400).json({
        success: false,
        error:
          body.language === "en"
            ? "Please upload at least one lesson file (PDF/image/text) or paste lesson content."
            : "يرجى رفع ملف الدرس (PDF أو صورة أو ملف نصي) أو لصق نص الدرس أولاً.",
      });
    }

    const jobId = `lsj_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();
    const job: LessonSummaryJob = {
      id: jobId,
      status: "running",
      stage: "analyzing",
      createdAt: now,
      updatedAt: now,
    };
    lessonSummaryJobs.set(jobId, job);

    // Run generation in background without blocking the HTTP response
    generateLessonSummaryPayload(body, (stage) => {
      const current = lessonSummaryJobs.get(jobId);
      if (current && current.status === "running") {
        current.stage = stage;
        current.updatedAt = Date.now();
      }
    })
      .then((result) => {
        const current = lessonSummaryJobs.get(jobId);
        if (!current) return;
        current.updatedAt = Date.now();
        if (result.ok) {
          current.status = "done";
          current.stage = "done";
          current.data = result.data;
        } else {
          current.status = "error";
          current.stage = "error";
          current.error = result.error;
          current.statusCode = result.status;
        }
      })
      .catch((err: any) => {
        console.error("Error in background lesson summary job:", err);
        const current = lessonSummaryJobs.get(jobId);
        if (!current) return;
        current.updatedAt = Date.now();
        current.status = "error";
        current.stage = "error";
        current.statusCode = 500;
        current.error = err?.message || "حدث خطأ غير متوقع أثناء إعداد ملخص الدرس.";
      });

    return res.status(202).json({
      success: true,
      jobId,
      status: "running",
      stage: "analyzing",
    });
  }
);

// Fast async job status polling endpoint
app.get(
  [
    "/api/generate-lesson-summary/status/:jobId",
    "/api/generate-lesson-summary/status/:jobId/",
    "/Records/api/generate-lesson-summary/status/:jobId",
    "/Records/api/generate-lesson-summary/status/:jobId/",
  ],
  (req, res) => {
    pruneOldLessonJobs();
    const job = lessonSummaryJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({
        success: false,
        error: "لم يتم العثور على طلب التلخيص أو انتهت صلاحيته. يرجى إعادة المحاولة.",
      });
    }
    return res.json({
      success: true,
      jobId: job.id,
      status: job.status,
      stage: job.stage,
      data: job.status === "done" ? job.data : undefined,
      error: job.status === "error" ? job.error : undefined,
      statusCode: job.statusCode,
    });
  }
);

// Synchronous lesson summary endpoint (kept for backwards compatibility)
app.post(
  [
    "/api/generate-lesson-summary",
    "/api/generate-lesson-summary/",
    "/Records/api/generate-lesson-summary",
    "/Records/api/generate-lesson-summary/",
  ],
  async (req, res) => {
    try {
      const result = await generateLessonSummaryPayload(req.body);
      if (result.ok) {
        return res.json({ success: true, data: result.data });
      }
      return res.status(result.status || 500).json({ success: false, error: result.error || "تعذر إعداد ملخص الدرس." });
    } catch (err: any) {
      console.error("Error in /api/generate-lesson-summary:", err);
      return res.status(500).json({
        success: false,
        error: err?.message || "حدث خطأ غير متوقع أثناء إعداد ملخص الدرس.",
      });
    }
  }
);

// =========================================================
// LESSON EXPLAINER MOTION VIDEO SCRIPT (async job queue)
// =========================================================

interface LessonVideoJob {
  id: string;
  status: "running" | "done" | "error";
  stage: "analyzing" | "scripting" | "designing" | "finalizing" | "done" | "error";
  data?: any;
  error?: string;
  statusCode?: number;
  createdAt: number;
  updatedAt: number;
}

const lessonVideoJobs = new Map<string, LessonVideoJob>();

function pruneOldLessonVideoJobs() {
  const now = Date.now();
  for (const [id, job] of lessonVideoJobs.entries()) {
    if (now - job.updatedAt > LESSON_JOB_TTL_MS) {
      lessonVideoJobs.delete(id);
    }
  }
}

async function extractUploadedLessonBlocks(
  files: any[],
  lessonText: string,
  language: string
): Promise<{ ok: boolean; blocks?: any[]; status?: number; error?: string }> {
  const inputBlocks: any[] = [];
  const hasText = typeof lessonText === "string" && lessonText.trim().length > 0;
  const hasFiles = Array.isArray(files) && files.length > 0;

  if (hasText) {
    inputBlocks.push({
      type: "text",
      text: `=== LESSON TEXT / NOTES PROVIDED BY TEACHER ===\n${lessonText.trim().slice(0, 80000)}`,
    });
  }

  if (hasFiles) {
    for (const f of files) {
      let base64Data = String(f?.data || "");
      if (base64Data.includes(",")) {
        base64Data = base64Data.split(",")[1];
      }
      if (!base64Data) continue;

      const mimeType = String(f?.mimeType || "").toLowerCase();
      const fileName = String(f?.name || "lesson-file");
      const lowerName = fileName.toLowerCase();

      if (
        mimeType.startsWith("text/") ||
        mimeType === "application/json" ||
        lowerName.endsWith(".md") ||
        lowerName.endsWith(".txt") ||
        lowerName.endsWith(".csv") ||
        lowerName.endsWith(".json")
      ) {
        try {
          const decoded = Buffer.from(base64Data, "base64").toString("utf-8");
          if (decoded.trim()) {
            inputBlocks.push({
              type: "text",
              text: `=== ATTACHED LESSON TEXT FILE (${fileName}) ===\n${decoded.slice(0, 80000)}`,
            });
          }
          continue;
        } catch {
          // skip
        }
      }

      if (
        lowerName.endsWith(".docx") ||
        mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      ) {
        try {
          const buf = Buffer.from(base64Data, "base64");
          const extracted = await extractTextFromDocx(buf);
          if (!extracted || extracted.length < 15) {
            return {
              ok: false,
              status: 400,
              error:
                language === "en"
                  ? `Could not extract readable text from "${fileName}". If it contains only scanned images, please save it as PDF and re-upload.`
                  : `تعذر استخراج نص مقروء من ملف وورد "${fileName}". إذا كان يحتوي على صور فقط، يرجى حفظه بصيغة PDF وإعادة رفعه.`,
            };
          }
          inputBlocks.push({
            type: "text",
            text: `=== ATTACHED WORD DOCUMENT (${fileName}) ===\n${extracted.slice(0, 80000)}`,
          });
          continue;
        } catch {
          return {
            ok: false,
            status: 400,
            error:
              language === "en"
                ? `Could not read Word file "${fileName}". Please export it as PDF and re-upload.`
                : `تعذرت قراءة ملف وورد "${fileName}". تأكد أنه غير محمي بكلمة مرور أو احفظه بصيغة PDF ثم أعد رفعه.`,
          };
        }
      }

      if (
        lowerName.endsWith(".pptx") ||
        mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
      ) {
        try {
          const buf = Buffer.from(base64Data, "base64");
          const extracted = await extractTextFromPptx(buf);
          if (!extracted || extracted.length < 15) {
            return {
              ok: false,
              status: 400,
              error:
                language === "en"
                  ? `Could not extract readable text from "${fileName}". Please export the slides as PDF and re-upload.`
                  : `تعذر استخراج نص مقروء من عرض باوربوينت "${fileName}". يرجى تصدير العرض بصيغة PDF وإعادة رفعه.`,
            };
          }
          inputBlocks.push({
            type: "text",
            text: `=== ATTACHED POWERPOINT PRESENTATION (${fileName}) ===\n${extracted.slice(0, 80000)}`,
          });
          continue;
        } catch {
          return {
            ok: false,
            status: 400,
            error:
              language === "en"
                ? `Could not read PowerPoint file "${fileName}". Please export it as PDF and re-upload.`
                : `تعذرت قراءة ملف باوربوينت "${fileName}". صدّره بصيغة PDF ثم أعد رفعه.`,
          };
        }
      }

      if (
        lowerName.endsWith(".doc") ||
        lowerName.endsWith(".ppt") ||
        mimeType === "application/msword" ||
        mimeType === "application/vnd.ms-powerpoint"
      ) {
        try {
          const buf = Buffer.from(base64Data, "base64");
          const extracted = extractReadableLegacyOfficeText(buf);
          if (!extracted || extracted.length < 40) {
            const extLabel = lowerName.endsWith(".ppt") ? "PPTX أو PDF" : "DOCX أو PDF";
            return {
              ok: false,
              status: 400,
              error:
                language === "en"
                  ? `Legacy file "${fileName}" could not be read reliably. Please save it as ${extLabel}.`
                  : `صيغة الملف القديم "${fileName}" لم يُمكن قراءتها بدقة. يرجى حفظه بصيغة ${extLabel} والمحاولة مجدداً.`,
            };
          }
          inputBlocks.push({
            type: "text",
            text: `=== ATTACHED LEGACY OFFICE DOCUMENT (${fileName}) ===\n${extracted.slice(0, 80000)}`,
          });
          continue;
        } catch {
          return {
            ok: false,
            status: 400,
            error:
              language === "en"
                ? `Could not read "${fileName}". Please convert it to PDF.`
                : `تعذرت قراءة الملف "${fileName}". يرجى تحويله إلى PDF والمحاولة مجدداً.`,
          };
        }
      }

      if (mimeType === "application/pdf" || lowerName.endsWith(".pdf")) {
        inputBlocks.push({
          type: "document",
          mime_type: "application/pdf",
          data: base64Data,
        });
      } else if (mimeType.startsWith("image/")) {
        inputBlocks.push({
          type: "image",
          mime_type: mimeType,
          data: base64Data,
        });
      }
    }
  }

  return { ok: true, blocks: inputBlocks };
}

async function generateLessonVideoPayload(
  body: any,
  onStage?: (stage: LessonVideoJob["stage"]) => void
): Promise<LessonSummaryResult> {
  const {
    files = [],
    lessonText = "",
    lessonTitle = "",
    subject = "",
    grade = "",
    term = "",
    teacherName = "مستر محمد هشام",
    language = "ar",
    sceneCount = "medium", // 'short' (6-7) | 'medium' (9-11) | 'long' (13-16)
    pacing = "normal", // 'fast' | 'normal' | 'detailed'
    extraInstructions = "",
  } = body || {};

  const hasFiles = Array.isArray(files) && files.length > 0;
  const hasText = typeof lessonText === "string" && lessonText.trim().length > 0;

  if (!hasFiles && !hasText) {
    return {
      ok: false,
      status: 400,
      error:
        language === "en"
          ? "Please upload a lesson file (PDF/Word/PowerPoint/image) or paste lesson content."
          : "يرجى رفع ملف الدرس (PDF أو وورد أو باوربوينت أو صورة) أو لصق نص الدرس أولاً.",
    };
  }

  onStage?.("analyzing");
  const extracted = await extractUploadedLessonBlocks(files, lessonText, language);
  if (!extracted.ok || !extracted.blocks || extracted.blocks.length === 0) {
    return {
      ok: false,
      status: extracted.status || 400,
      error:
        extracted.error ||
        (language === "en"
          ? "No readable lesson content was found."
          : "لم يتم العثور على محتوى مقروء داخل الملف المرفوع."),
    };
  }

  const ai = getGeminiClient();

  const targetScenes =
    sceneCount === "short"
      ? "6 to 7 punchy visual motion scenes"
      : sceneCount === "long"
      ? "13 to 16 rich, thorough motion scenes"
      : "9 to 11 well-paced motion scenes";

  const defaultDur = pacing === "fast" ? 7 : pacing === "detailed" ? 12 : 9;

  const languageRule =
    language === "en"
      ? "Write ALL slide titles, bullets, speakerNotes, and callouts in crisp, engaging academic English. Keep mathematical formulas in clean standard Unicode notation."
      : language === "bilingual"
      ? "اكتب عناوين ونقاط المشاهد ونص الشرح (speakerNotes) بلغة عربية فصحى سلسة وواضحة ومباشرة مناسبة للعرض المرئي والشرح الصوتي، مع إدراج المصطلح العلمي الإنجليزي بين قوسين فقط عند الحاجة، واستخدام علامات الترقيم العربية الصحيحة."
      : "اكتب جميع النصوص المرئية على المشاهد ونص الشرح الصوتي (speakerNotes) بلغة عربية فصحى تعليمية سلسة وجذابة وواضحة جداً ومناسبة للنطق أثناء الشرح للطلاب، مع تجنّب الحشو والفقرات الطويلة على الشاشة، واستخدام علامات الترقيم العربية الصحيحة (، ؛ ؟ .)، مع إبقاء القوانين والرموز الرياضية بصيغة Unicode واضحة ونظيفة دون أوامر LaTeX خام.";

  const systemInstruction = `You are a master educational motion-graphics director and storyboard writer helping ${teacherName || "the teacher"} turn an uploaded lesson into an animated explainer video deck they will present and record voiceover on.

CRITICAL MOTION-VIDEO DESIGN RULES:
1. Ground 100% of scenes strictly in the uploaded lesson content! Cover every key idea, rule, example, and takeaway.
2. ${languageRule}
3. Target length: ${targetScenes}.
4. Every scene MUST be visually clean and scannable for a motion video slide (NOT a wall of text!):
   - title: short, punchy headline (3 to 8 words max).
   - subtitle: short clarifying line (optional, max 12 words).
   - badge: short 1-3 word scene label (e.g., "مقدمة الدرس", "القانون الأساسي", "خطوات الحل", "مقارنة", "مثال محلول", "سؤال سريع", "خلاصة الدرس").
   - bullets: 2 to 4 crisp, short kinetic points (each under 14 words so they look gorgeous when animated one by one on a 16:9 / 9:16 canvas!).
   - speakerNotes: 2 to 4 natural, conversational teacher-script sentences written for the teacher to read aloud while presenting this scene (the teleprompter!).
5. Use varied scene kinds in a compelling teaching arc:
   - Scene 1 MUST be kind "title" (opening cover slide).
   - Include "objectives" (learning goals).
   - Mix "concepts", "formula" (whenever formulas/rules/laws exist — set the ` + "`formula`" + ` and ` + "`formulaNote`" + ` fields), "steps" (sequential process or derivation), "comparison" (fill the ` + "`comparison`" + ` object with leftTitle, leftItems, rightTitle, rightItems when comparing 2 ideas), "example" (solved problem with steps in bullets and final answer in answerText), and "quiz" (quick student check question with answer in answerText!).
   - Final scene MUST be kind "recap" (memorable summary takeaways).
6. Format mathematical and scientific symbols with clean Unicode (×, ÷, ±, ≈, ≠, ≤, ≥, →, √, Δ, θ, π, Ω, μ, λ, ², ³, ½, Σ, ∫) — NEVER raw LaTeX backslashes.
7. Set transition for variety across "slide", "fade", "zoom", "wipe". Set durationSec around ${defaultDur} seconds (range 6 to 18 seconds depending on content density).
8. STRICT VISUAL RELEVANCE RULE — Default visualType to "none"! ONLY choose a diagram ("atom", "circuit", "wave", "graph", "forces", "orbit", "dna", "beaker", "geometry", "chart", "timeline", "globe", "magnet") when that EXACT animated diagram directly illustrates THIS specific scene's subject, question, or explanation (for example: "circuit" ONLY for electric circuits/Ohm's law/resistors/current; "geometry" ONLY for triangles/angles/Pythagoras; "dna" ONLY for DNA/genes/chromosomes; "beaker" ONLY for chemical reactions/solutions/acids-bases; "timeline" ONLY for real dated historical events; "globe" ONLY for real geography/earth/continents/climate). NEVER add decorative/generic drawings (avoid "lightbulb" and "brain") and ALWAYS use "none" for: "comparison", "objectives", "recap", language/grammar/literature/religious/philosophy lessons, verbal definitions, or quiz questions where a science/math diagram does not directly help solve the question. When visualType is "none", leave visualCaption empty/omitted. When visualType is not "none", add a very short visualCaption (2 to 5 words) describing exactly what the diagram shows for this scene.`;

  const inputBlocks = [
    ...extracted.blocks,
    {
      type: "text",
      text: `Create the complete animated motion-video storyboard JSON for this lesson using:
- Preferred Title: ${lessonTitle?.trim() || "Auto-detect from lesson"}
- Preferred Subject: ${subject?.trim() || "Auto-detect from lesson"}
- Preferred Grade: ${grade?.trim() || "Auto-detect from lesson"}
- Academic Term: ${term?.trim() || "General"}
- Teacher Name: ${teacherName?.trim() || "مستر محمد هشام"}
- Output Language: ${language}
- Target Scenes: ${targetScenes}
- Default Pacing: ~${defaultDur}s per scene
- Extra Teacher Instructions: ${extraInstructions?.trim() || "None"}`,
    },
  ];

  const responseSchema = {
    type: "object",
    properties: {
      title: { type: "string" },
      subtitle: { type: "string" },
      subject: { type: "string" },
      grade: { type: "string" },
      scenes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            number: { type: "integer" },
            kind: {
              type: "string",
              enum: [
                "title",
                "objectives",
                "concepts",
                "formula",
                "steps",
                "comparison",
                "example",
                "quiz",
                "recap",
              ],
            },
            badge: { type: "string" },
            title: { type: "string" },
            subtitle: { type: "string" },
            bullets: { type: "array", items: { type: "string" } },
            formula: { type: "string" },
            formulaNote: { type: "string" },
            comparison: {
              type: "object",
              properties: {
                leftTitle: { type: "string" },
                leftItems: { type: "array", items: { type: "string" } },
                rightTitle: { type: "string" },
                rightItems: { type: "array", items: { type: "string" } },
              },
              required: ["leftTitle", "leftItems", "rightTitle", "rightItems"],
            },
            answerText: { type: "string" },
            callout: { type: "string" },
            speakerNotes: { type: "string" },
            durationSec: { type: "integer" },
            transition: { type: "string", enum: ["slide", "fade", "zoom", "wipe"] },
            visualType: {
              type: "string",
              enum: [
                "auto",
                "none",
                "atom",
                "circuit",
                "wave",
                "graph",
                "forces",
                "orbit",
                "dna",
                "beaker",
                "geometry",
                "chart",
                "timeline",
                "globe",
                "magnet",
              ],
            },
            visualCaption: { type: "string" },
          },
          required: ["number", "kind", "title", "bullets", "speakerNotes", "durationSec"],
        },
      },
    },
    required: ["title", "subtitle", "subject", "grade", "scenes"],
  };

  onStage?.("scripting");
  const designTimer = setTimeout(() => onStage?.("designing"), 9000);
  let interaction: any = null;
  let lastErr: any = null;

  const videoModels = ["gemini-helium", "gemini-3.5-flash-lite", "gemini-4-hydrogen"];
  try {
    for (let attempt = 0; attempt < videoModels.length; attempt++) {
      const model = videoModels[attempt];
      try {
        interaction = await ai.interactions.create({
          model,
          system_instruction: systemInstruction,
          input: inputBlocks,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: responseSchema,
          },
        });
        break;
      } catch (err: any) {
        lastErr = err;
        if (isTransientModelError(err) && attempt < videoModels.length - 1) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        break;
      }
    }
  } finally {
    clearTimeout(designTimer);
  }

  if (!interaction?.output_text) {
    console.error("Lesson video script generation failed:", lastErr);
    const msg = lastErr?.message || "Failed to generate video storyboard.";
    const isHighDemand =
      lastErr?.status === 503 || /503|high demand|overloaded|unavailable/i.test(String(msg));
    const status =
      lastErr?.status === 429 || String(msg).includes("429")
        ? 429
        : lastErr?.status === 403 || String(msg).includes("API_KEY")
        ? 403
        : isHighDemand
        ? 503
        : 500;
    return {
      ok: false,
      status,
      error: isHighDemand
        ? language === "en"
          ? "Google Gemini servers are temporarily experiencing high demand (503). Please wait 1–2 minutes and try again."
          : "خوادم Gemini تشهد ضغطاً مؤقتاً حالياً (503). يرجى الانتظار دقيقة أو دقيقتين ثم إعادة المحاولة."
        : language === "en"
        ? `Could not build the motion video scenes: ${msg}`
        : `تعذر تجهيز مشاهد فيديو الشرح عبر الذكاء الاصطناعي: ${msg}`,
    };
  }

  onStage?.("finalizing");
  const rawText = interaction.output_text.trim();
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    parsed = JSON.parse(cleaned);
  }

  const transitions = ["slide", "fade", "zoom", "wipe"];
  const validKinds = new Set([
    "title",
    "objectives",
    "concepts",
    "formula",
    "steps",
    "comparison",
    "example",
    "quiz",
    "recap",
  ]);

  const validVisualTypes = new Set([
    "auto",
    "none",
    "atom",
    "circuit",
    "wave",
    "graph",
    "forces",
    "orbit",
    "dna",
    "beaker",
    "geometry",
    "chart",
    "timeline",
    "globe",
    "magnet",
  ]);

  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const scenes = rawScenes.map((s: any, idx: number) => {
    const kind = validKinds.has(s?.kind) ? s.kind : idx === 0 ? "title" : "concepts";
    const dur = Math.min(25, Math.max(5, Math.round(Number(s?.durationSec) || defaultDur)));
    const scene: any = {
      id: `sc_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      number: idx + 1,
      kind,
      badge: s?.badge ? String(s.badge).trim() : undefined,
      title: String(s?.title || (language === "en" ? `Scene ${idx + 1}` : `المشهد ${idx + 1}`)).trim(),
      subtitle: s?.subtitle ? String(s.subtitle).trim() : undefined,
      bullets: Array.isArray(s?.bullets)
        ? s.bullets.map((b: any) => String(b || "").trim()).filter(Boolean).slice(0, 6)
        : [],
      formula: s?.formula ? String(s.formula).trim() : undefined,
      formulaNote: s?.formulaNote ? String(s.formulaNote).trim() : undefined,
      answerText: s?.answerText ? String(s.answerText).trim() : undefined,
      callout: s?.callout ? String(s.callout).trim() : undefined,
      speakerNotes: String(s?.speakerNotes || "").trim(),
      durationSec: dur,
      transition: transitions.includes(s?.transition)
        ? s.transition
        : transitions[idx % transitions.length],
      visualType: (() => {
        if (kind === "comparison" || kind === "objectives" || kind === "recap") return "none";
        if (validVisualTypes.has(s?.visualType)) {
          if (s.visualType === "lightbulb" || s.visualType === "brain") return "none";
          return s.visualType;
        }
        return "none";
      })(),
      visualCaption:
        s?.visualType &&
        s.visualType !== "none" &&
        s.visualType !== "lightbulb" &&
        s.visualType !== "brain" &&
        kind !== "comparison" &&
        kind !== "objectives" &&
        kind !== "recap" &&
        s?.visualCaption
          ? String(s.visualCaption).trim().slice(0, 60)
          : undefined,
    };

    if (
      s?.comparison &&
      typeof s.comparison === "object" &&
      Array.isArray(s.comparison.leftItems) &&
      Array.isArray(s.comparison.rightItems)
    ) {
      scene.comparison = {
        leftTitle: String(s.comparison.leftTitle || (language === "en" ? "First" : "الجانب الأول")),
        leftItems: s.comparison.leftItems.map((x: any) => String(x || "").trim()).filter(Boolean).slice(0, 5),
        rightTitle: String(s.comparison.rightTitle || (language === "en" ? "Second" : "الجانب الثاني")),
        rightItems: s.comparison.rightItems.map((x: any) => String(x || "").trim()).filter(Boolean).slice(0, 5),
      };
    }

    return scene;
  });

  if (scenes.length === 0) {
    return {
      ok: false,
      status: 500,
      error:
        language === "en"
          ? "No scenes were generated. Please try again with clearer lesson content."
          : "لم يتم توليد مشاهد من الملف المرفوع. يرجى المحاولة مرة أخرى بنص أوضح.",
    };
  }

  return {
    ok: true,
    data: {
      title: lessonTitle?.trim() || parsed.title || (language === "en" ? "Lesson Explainer Video" : "فيديو شرح الدرس"),
      subtitle: parsed.subtitle || (language === "en" ? "Interactive Animated Lesson" : "شرح مرئي تفاعلي بالرسوم المتحركة"),
      subject: subject?.trim() || parsed.subject || (language === "en" ? "General" : "مادة عامة"),
      grade: grade?.trim() || parsed.grade || (language === "en" ? "All Grades" : "عام"),
      term: term?.trim() || "",
      language,
      teacherName: teacherName?.trim() || "مستر محمد هشام",
      sourceFileNames: hasFiles ? files.map((f: any) => String(f?.name || "file")) : [],
      scenes,
    },
  };
}

app.post(
  [
    "/api/generate-lesson-video/start",
    "/api/generate-lesson-video/start/",
    "/Records/api/generate-lesson-video/start",
    "/Records/api/generate-lesson-video/start/",
  ],
  (req, res) => {
    pruneOldLessonVideoJobs();
    const body = req.body || {};
    const hasFiles = Array.isArray(body.files) && body.files.length > 0;
    const hasText = typeof body.lessonText === "string" && body.lessonText.trim().length > 0;

    if (!hasFiles && !hasText) {
      return res.status(400).json({
        success: false,
        error:
          body.language === "en"
            ? "Please upload a lesson file or paste lesson content."
            : "يرجى رفع ملف الدرس أو لصق نص الدرس أولاً.",
      });
    }

    const jobId = `lvj_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();
    const job: LessonVideoJob = {
      id: jobId,
      status: "running",
      stage: "analyzing",
      createdAt: now,
      updatedAt: now,
    };
    lessonVideoJobs.set(jobId, job);

    generateLessonVideoPayload(body, (stage) => {
      const current = lessonVideoJobs.get(jobId);
      if (current && current.status === "running") {
        current.stage = stage;
        current.updatedAt = Date.now();
      }
    })
      .then((result) => {
        const current = lessonVideoJobs.get(jobId);
        if (!current) return;
        current.updatedAt = Date.now();
        if (result.ok) {
          current.status = "done";
          current.stage = "done";
          current.data = result.data;
        } else {
          current.status = "error";
          current.stage = "error";
          current.error = result.error;
          current.statusCode = result.status;
        }
      })
      .catch((err: any) => {
        console.error("Error in background lesson video job:", err);
        const current = lessonVideoJobs.get(jobId);
        if (!current) return;
        current.updatedAt = Date.now();
        current.status = "error";
        current.stage = "error";
        current.statusCode = 500;
        current.error = err?.message || "حدث خطأ غير متوقع أثناء إعداد مشاهد الفيديو.";
      });

    return res.status(202).json({
      success: true,
      jobId,
      status: "running",
      stage: "analyzing",
    });
  }
);

app.get(
  [
    "/api/generate-lesson-video/status/:jobId",
    "/api/generate-lesson-video/status/:jobId/",
    "/Records/api/generate-lesson-video/status/:jobId",
    "/Records/api/generate-lesson-video/status/:jobId/",
  ],
  (req, res) => {
    pruneOldLessonVideoJobs();
    const job = lessonVideoJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({
        success: false,
        error: "لم يتم العثور على طلب تجهيز الفيديو أو انتهت صلاحيته. يرجى إعادة المحاولة.",
      });
    }
    return res.json({
      success: true,
      jobId: job.id,
      status: job.status,
      stage: job.stage,
      data: job.status === "done" ? job.data : undefined,
      error: job.status === "error" ? job.error : undefined,
      statusCode: job.statusCode,
    });
  }
);

// Generate spoken narration audio (WAV) for a single lesson video scene via gemini-3.8-flash-lite-tts
const ALLOWED_TTS_VOICES = new Set(["Charon", "Puck", "Fenrir", "Kore", "Zephyr"]);
app.post(
  [
    "/api/lesson-video/tts",
    "/api/lesson-video/tts/",
    "/Records/api/lesson-video/tts",
    "/Records/api/lesson-video/tts/",
  ],
  async (req, res) => {
    try {
      const { text = "", language = "ar", voice = "Charon", style = "" } = req.body || {};
      const cleanText = String(text || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 2200);

      if (!cleanText) {
        return res.status(400).json({
          success: false,
          error:
            language === "en"
              ? "Scene text is empty — nothing to narrate."
              : "نص الشرح فارغ — لا يوجد نص لتحويله إلى صوت.",
        });
      }

      const safeVoice = ALLOWED_TTS_VOICES.has(String(voice)) ? String(voice) : "Charon";
      const isEnglish = language === "en";
      const speechLang = isEnglish ? "en-US" : "ar-EG";
      const speechStyle =
        String(style || "").trim() ||
        (isEnglish
          ? "Warm, clear, engaging teacher explaining a lesson smoothly to students."
          : "معلّم واضح وهادئ وودود يشرح الدرس للطلاب بنبرة تعليمية جذابة وبسيطة.");

      const audioAi = getAudioGeminiClient();
      let interaction: any = null;
      let lastErr: any = null;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          interaction = await audioAi.interactions.create({
            model: "gemini-3.8-flash-lite-tts",
            input: [
              {
                type: "text",
                text: cleanText,
                annotations: [
                  {
                    type: "speech_metadata",
                    style: speechStyle,
                  },
                ],
              },
            ],
            response_format: { type: "audio" },
            generation_config: {
              speech_config: [
                {
                  language: speechLang,
                  voice: safeVoice,
                },
              ],
            },
            store: false,
          });
          break;
        } catch (err: any) {
          lastErr = err;
          if (isTransientModelError(err) && attempt < 2) {
            await new Promise((r) => setTimeout(r, 1200 * Math.pow(2, attempt)));
            continue;
          }
          break;
        }
      }

      const audio = interaction?.output_audio;
      if (!audio?.data) {
        console.error("TTS generation returned no audio:", lastErr);
        const msg = lastErr?.message || "No audio returned from speech model.";
        const status =
          lastErr?.status === 429 || String(msg).includes("429")
            ? 429
            : lastErr?.status === 403 || String(msg).includes("API_KEY")
            ? 403
            : 500;
        return res.status(status).json({
          success: false,
          error: isEnglish
            ? `Could not generate voice narration: ${msg}`
            : `تعذر توليد صوت الشرح: ${msg}`,
        });
      }

      return res.json({
        success: true,
        mimeType: audio.mime_type || "audio/wav",
        data: audio.data,
        voice: safeVoice,
      });
    } catch (err: any) {
      console.error("TTS route error:", err);
      return res.status(500).json({
        success: false,
        error: err?.message || "تعذر توليد صوت الشرح.",
      });
    }
  }
);

// Explicit JSON 404 for any unhandled API routes
app.all(["/api/*", "/Records/api/*", "/Hesham-Exam/api/*"], (_req, res) => {
  res.status(404).json({
    success: false,
    error: "API endpoint not found",
  });
});

// Global error handler guaranteeing JSON responses
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Uncaught server error:", err);
  res.status(err.status || 500).json({
    success: false,
    error: err?.message || "Internal server error occurred.",
  });
});

// Vite middleware / production serving
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // Serve root, /Records, and /Hesham-Exam prefixes for compatibility
    app.use("/Records", express.static(distPath));
    app.use("/Hesham-Exam", express.static(distPath));
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Hesham Exam server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

export { app };
export default app;
