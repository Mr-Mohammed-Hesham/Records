import {
  Student,
  Exam,
  ExamResult,
  GradingScaleItem,
  ExamStructure,
  StudentStructureProgress,
} from '../types';
import { calculateStudentStats, DEFAULT_GRADING_SCALE } from './grading';
import { getEffectiveEnrollmentStatus, ENROLLMENT_STATUS_META } from './studentStatus';
import { getEffectiveStructureStatus, getStructureStatusLabel } from './structureStatus';

export type StudentReportScope = 'exams' | 'structures' | 'both';

export interface StudentStructureBriefItem {
  structureId: string;
  title: string;
  subject: string;
  grade: string;
  term: string;
  track: string;
  solvedCount: number;
  totalQuestions: number;
  completionPct: number;
  accuracyPct: number;
  statusLabel: string;
  isUrgentExam: boolean;
  daysUntilExam: number | null;
  strongQuestions: string[];
  weakQuestions: string[];
  missingQuestions: string[];
  attemptNumber: number;
  isImprovement: boolean;
  previousAccuracy?: number;
}

export interface StudentDynamicInsights {
  scope: StudentReportScope;
  lang: 'ar' | 'en';
  overallScore: number;
  hasExams: boolean;
  hasStructures: boolean;
  tier: 'outstanding' | 'very_good' | 'good' | 'acceptable' | 'needs_support' | 'no_data';
  tierLabel: string;
  headlineSummary: string;
  detailedStatusExplanation: string;
  examsNarrative: string;
  structuresNarrative: string;
  strengths: string[];
  improvementAreas: string[];
  parentGuidance: string[];
  teacherActionSummary: string;
  shortRowExplanation: string;
  examMetrics: {
    count: number;
    avgPercentage: number;
    highestPercentage: number;
    highestExamTitle: string | null;
    lowestPercentage: number;
    lowestExamTitle: string | null;
    passRate: number;
    passedCount: number;
    failedCount: number;
    retakesCount: number;
    trend: 'improving' | 'steady' | 'declining';
    trendDiff: number;
    latestPercentage: number | null;
    latestExamTitle: string | null;
    consistencySpread: number;
  };
  structureMetrics: {
    recordsCount: number;
    uniqueStructuresCount: number;
    totalQuestions: number;
    solvedCount: number;
    completionPercentage: number;
    avgAccuracyPercentage: number;
    masteredQuestionsCount: number;
    weakQuestionsCount: number;
    unsolvedQuestionsCount: number;
    retakesCount: number;
    urgentPendingCount: number;
    structureSummaries: StudentStructureBriefItem[];
  };
}

export interface CohortReportInsights {
  tier: 'strong' | 'moderate' | 'attention' | 'empty';
  headline: string;
  statusExplanation: string;
  highlights: Array<{
    label: string;
    value: string;
    tone: 'emerald' | 'amber' | 'rose' | 'indigo';
  }>;
  recommendations: string[];
  compactSummaryLine: string;
}

/**
 * Deduplicate structure progress to latest attempt per structureId for a student
 */
export function getLatestStudentStructureRecords(
  records: StudentStructureProgress[]
): StudentStructureProgress[] {
  const map = new Map<string, StudentStructureProgress>();
  records.forEach((rec) => {
    const key = `${rec.structureId}__${rec.studentDocId}`;
    const prev = map.get(key);
    const currAtt = rec.attemptNumber || 1;
    const prevAtt = prev?.attemptNumber || 1;
    if (
      !prev ||
      currAtt > prevAtt ||
      (currAtt === prevAtt &&
        new Date(rec.updatedAt || rec.date || 0).getTime() >=
          new Date(prev.updatedAt || prev.date || 0).getTime())
    ) {
      map.set(key, rec);
    }
  });
  return Array.from(map.values());
}

function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatQuestionRef(
  qNum: number,
  structMeta: ExamStructure | undefined,
  lang: 'ar' | 'en'
): string {
  const qItem = structMeta?.questions?.find((item) => item.questionNumber === qNum);
  const prefix = lang === 'ar' ? `س${qNum}` : `Q${qNum}`;
  return qItem?.title ? `${prefix} (${qItem.title})` : prefix;
}

/**
 * Build comprehensive, dynamic, parent-ready academic insights for an individual student
 * across Exams, Structures, or Both combined.
 */
export function generateStudentDynamicInsights(params: {
  student: Student;
  results: ExamResult[];
  structureProgress?: StudentStructureProgress[];
  structures?: ExamStructure[];
  gradingScale?: GradingScaleItem[];
  scope?: StudentReportScope;
  lang?: 'ar' | 'en';
}): StudentDynamicInsights {
  const {
    student,
    results,
    structureProgress = [],
    structures = [],
    gradingScale = DEFAULT_GRADING_SCALE,
    scope = 'both',
    lang = 'ar',
  } = params;
  const isAr = lang === 'ar';

  const stats = calculateStudentStats(results, gradingScale);
  const sortedResults = [...results].sort(
    (a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime()
  );

  // Exam metrics
  const passedCount = sortedResults.filter((r) => r.passed).length;
  const failedCount = sortedResults.length - passedCount;
  const failedExams = sortedResults.filter((r) => !r.passed);
  const lowScoringExams = sortedResults.filter((r) => r.percentage < 70 && r.passed);
  const excellentExams = sortedResults.filter((r) => r.percentage >= 88);

  let highestExamTitle: string | null = null;
  let lowestExamTitle: string | null = null;
  if (sortedResults.length > 0) {
    const byPctDesc = [...sortedResults].sort((a, b) => b.percentage - a.percentage);
    highestExamTitle = byPctDesc[0].examTitle;
    lowestExamTitle = byPctDesc[byPctDesc.length - 1].examTitle;
  }

  let trendDiff = 0;
  if (sortedResults.length >= 2) {
    const recentSlice = sortedResults.slice(-Math.min(3, sortedResults.length));
    const pastSlice = sortedResults.slice(0, Math.max(1, sortedResults.length - recentSlice.length));
    const recentAvg = recentSlice.reduce((a, b) => a + b.percentage, 0) / recentSlice.length;
    const pastAvg = pastSlice.reduce((a, b) => a + b.percentage, 0) / pastSlice.length;
    trendDiff = Math.round((recentAvg - pastAvg) * 10) / 10;
  }

  const consistencySpread =
    sortedResults.length >= 2
      ? Math.round((stats.highestPercentage - stats.lowestPercentage) * 10) / 10
      : 0;

  // Structure metrics
  const structMap = new Map(structures.map((s) => [s.id, s]));
  const latestStructures = getLatestStudentStructureRecords(structureProgress);

  let totalQuestions = 0;
  let solvedCount = 0;
  let masteredQuestionsCount = 0;
  let weakQuestionsCount = 0;
  let unsolvedQuestionsCount = 0;
  let urgentPendingCount = 0;
  const structureRetakesCount = structureProgress.filter(
    (sp) => Boolean(sp.isImprovement) || (sp.attemptNumber !== undefined && sp.attemptNumber > 1)
  ).length;

  const structureSummaries: StudentStructureBriefItem[] = latestStructures.map((rec) => {
    const structMeta = structMap.get(rec.structureId);
    const qTotal = Math.max(1, rec.totalQuestions || structMeta?.totalQuestions || 1);
    const strongQuestions: string[] = [];
    const weakQuestions: string[] = [];
    const missingQuestions: string[] = [];

    for (let q = 1; q <= qTotal; q++) {
      const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
      const qLabel = formatQuestionRef(q, structMeta, lang);
      if (!qs || !qs.solved) {
        unsolvedQuestionsCount += 1;
        missingQuestions.push(qLabel);
      } else {
        const acc = Number(qs.accuracyPercentage) || 0;
        if (acc >= 85) {
          masteredQuestionsCount += 1;
          strongQuestions.push(`${qLabel}: ${acc}%`);
        } else if (acc < 70) {
          weakQuestionsCount += 1;
          weakQuestions.push(`${qLabel}: ${acc}%`);
        }
      }
    }

    totalQuestions += rec.totalQuestions || qTotal;
    solvedCount += rec.solvedCount || 0;

    const effectiveStatus = getEffectiveStructureStatus(structMeta);
    const daysLeft = getDaysUntil(structMeta?.examDate);
    const isUrgentExam =
      effectiveStatus !== 'completed' &&
      daysLeft !== null &&
      daysLeft >= 0 &&
      daysLeft <= 7 &&
      (rec.completionPercentage || 0) < 100;
    if (isUrgentExam) urgentPendingCount += 1;

    return {
      structureId: rec.structureId,
      title: rec.structureTitle,
      subject: rec.subject,
      grade: rec.grade,
      term: rec.term,
      track: rec.track,
      solvedCount: rec.solvedCount,
      totalQuestions: rec.totalQuestions || qTotal,
      completionPct: rec.completionPercentage,
      accuracyPct: rec.overallAccuracyPercentage,
      statusLabel: getStructureStatusLabel(structMeta, true, lang),
      isUrgentExam,
      daysUntilExam: daysLeft,
      strongQuestions,
      weakQuestions,
      missingQuestions,
      attemptNumber: rec.attemptNumber || 1,
      isImprovement: Boolean(rec.isImprovement) || (rec.attemptNumber || 1) > 1,
      previousAccuracy: rec.previousAccuracy,
    };
  });

  const avgCompletionPercentage =
    latestStructures.length > 0
      ? Math.round(
          latestStructures.reduce((acc, r) => acc + (r.completionPercentage || 0), 0) /
            latestStructures.length
        )
      : 0;
  const avgStructureAccuracyPercentage =
    latestStructures.length > 0
      ? Math.round(
          latestStructures.reduce((acc, r) => acc + (r.overallAccuracyPercentage || 0), 0) /
            latestStructures.length
        )
      : 0;

  const hasExams = sortedResults.length > 0;
  const hasStructures = latestStructures.length > 0;

  // Overall score respecting requested scope
  let overallScore = 0;
  if (scope === 'exams') {
    overallScore = hasExams ? Math.round(stats.averagePercentage) : 0;
  } else if (scope === 'structures') {
    overallScore = hasStructures
      ? Math.round(avgStructureAccuracyPercentage * 0.7 + avgCompletionPercentage * 0.3)
      : 0;
  } else {
    // 'both'
    if (hasExams && hasStructures) {
      const structComposite = avgStructureAccuracyPercentage * 0.7 + avgCompletionPercentage * 0.3;
      overallScore = Math.round(stats.averagePercentage * 0.6 + structComposite * 0.4);
    } else if (hasExams) {
      overallScore = Math.round(stats.averagePercentage);
    } else if (hasStructures) {
      overallScore = Math.round(avgStructureAccuracyPercentage * 0.7 + avgCompletionPercentage * 0.3);
    }
  }

  const hasDataForScope =
    (scope === 'exams' && hasExams) ||
    (scope === 'structures' && hasStructures) ||
    (scope === 'both' && (hasExams || hasStructures));

  let tier: StudentDynamicInsights['tier'] = 'no_data';
  if (hasDataForScope) {
    if (overallScore >= 90) tier = 'outstanding';
    else if (overallScore >= 80) tier = 'very_good';
    else if (overallScore >= 70) tier = 'good';
    else if (overallScore >= 60) tier = 'acceptable';
    else tier = 'needs_support';
  }

  const tierLabel = isAr
    ? {
        outstanding: 'متفوق ومتميز جداً',
        very_good: 'جيد جداً ومستقر',
        good: 'جيد وقابل للتطوير',
        acceptable: 'مقبول ويحتاج تكثيف متابعة',
        needs_support: 'يحتاج إلى خطة دعم عاجلة',
        no_data: 'لم تُرصد بيانات كافية بعد',
      }[tier]
    : {
        outstanding: 'Outstanding & Distinction',
        very_good: 'Very Good & Consistent',
        good: 'Good with Growth Potential',
        acceptable: 'Satisfactory (Needs Closer Follow-up)',
        needs_support: 'Needs Immediate Support Plan',
        no_data: 'Insufficient Data Recorded',
      }[tier];

  const enrollmentStatus = getEffectiveEnrollmentStatus(student);
  const enrollmentLabel = isAr
    ? ENROLLMENT_STATUS_META[enrollmentStatus]?.label || 'ملف فعال'
    : ENROLLMENT_STATUS_META[enrollmentStatus]?.labelEn || 'Active File';

  // Narratives
  const examsNarrative = !hasExams
    ? isAr
      ? `لا توجد امتحانات مرصودة للطالب ${student.name} ضمن هذا النطاق حتى الآن.`
      : `No exam scores have been recorded for ${student.name} within this period.`
    : isAr
    ? `خاض الطالب ${stats.totalExams} ${stats.totalExams === 1 ? 'امتحان' : 'امتحانات'} بمتوسط عام ${stats.averagePercentage}% ونسبة نجاح ${stats.passRate}% (${passedCount} ناجح من ${stats.totalExams}). أعلى نتيجة كانت ${stats.highestPercentage}% في «${highestExamTitle}»${
        sortedResults.length > 1 ? ` وأدنى نتيجة ${stats.lowestPercentage}% في «${lowestExamTitle}»` : ''
      }.${
        (stats.improvementsCount || 0) > 0
          ? ` كما أنجز ${stats.improvementsCount} محاولة تحسين لرفع درجاته.`
          : sortedResults.length >= 2
          ? trendDiff >= 5
            ? ` يُظهر المسار الأخير تحسناً واضحاً بمقدار +${trendDiff}% مقارنة بالبداية.`
            : trendDiff <= -5
            ? ` يُلاحظ تراجع مؤخر بمقدار ${Math.abs(trendDiff)}% يستدعي مراجعة المهارات الأخيرة.`
            : ` الأداء حافظ على استقرار نسبي بفارق تشتت ${consistencySpread}%.`
          : ''
      }`
    : `${student.name} completed ${stats.totalExams} exam(s) with an overall average of ${stats.averagePercentage}% and a ${stats.passRate}% pass rate (${passedCount}/${stats.totalExams} passed). Highest achievement was ${stats.highestPercentage}% in "${highestExamTitle}"${
        sortedResults.length > 1 ? ` and lowest was ${stats.lowestPercentage}% in "${lowestExamTitle}"` : ''
      }.${
        (stats.improvementsCount || 0) > 0
          ? ` Completed ${stats.improvementsCount} score improvement attempt(s).`
          : sortedResults.length >= 2
          ? trendDiff >= 5
            ? ` Recent scores show strong upward momentum (+${trendDiff}%).`
            : trendDiff <= -5
            ? ` Recent scores show a dip of ${Math.abs(trendDiff)}% requiring targeted revision.`
            : ` Performance remained fairly steady (${consistencySpread}% spread).`
          : ''
      }`;

  const structuresNarrative = !hasStructures
    ? isAr
      ? `لا توجد سجلات مرصودة للطالب في قسم الهياكل حتى الآن.`
      : `No structure tracking records logged for this student yet.`
    : isAr
    ? `تمت متابعة ${latestStructures.length} ${latestStructures.length === 1 ? 'هيكل' : 'هياكل'} بإنجاز ${solvedCount} من أصل ${totalQuestions} سؤال (نسبة الإتمام ${avgCompletionPercentage}%) وبمتوسط صحة إجابات ${avgStructureAccuracyPercentage}%. أتقن الطالب ${masteredQuestionsCount} سؤال بدرجة ≥85%${
        weakQuestionsCount > 0 ? `، بينما يحتاج لتقوية ${weakQuestionsCount} سؤال دقته أقل من 70%` : ''
      }${unsolvedQuestionsCount > 0 ? `، ويتبقى ${unsolvedQuestionsCount} سؤال لم يُحل بعد.` : '، وقد أنجز جميع الأسئلة المطلوبة.'}${
        structureRetakesCount > 0 ? ` قام بـ ${structureRetakesCount} محاولة تحسين داخل الهياكل.` : ''
      }`
    : `Tracked across ${latestStructures.length} structure(s) with ${solvedCount}/${totalQuestions} questions solved (${avgCompletionPercentage}% completion) and ${avgStructureAccuracyPercentage}% average accuracy. Mastered ${masteredQuestionsCount} question(s) at ≥85%${
        weakQuestionsCount > 0 ? `, with ${weakQuestionsCount} question(s) below 70% needing reinforcement` : ''
      }${unsolvedQuestionsCount > 0 ? ` and ${unsolvedQuestionsCount} remaining unsolved.` : ' with full question completion.'}${
        structureRetakesCount > 0 ? ` Logged ${structureRetakesCount} structure retake improvement(s).` : ''
      }`;

  // Headline & Detailed Explanation
  const headlineSummary = !hasDataForScope
    ? isAr
      ? `ملف الطالب (${enrollmentLabel}) لا يحتوي على بيانات في النطاق المحدد حالياً.`
      : `Student profile (${enrollmentLabel}) currently has no records in the selected report scope.`
    : scope === 'exams'
    ? isAr
      ? `حالة الطالب في الامتحانات: «${tierLabel}» بمتوسط ${stats.averagePercentage}% ونسبة نجاح ${stats.passRate}%.`
      : `Exam Standing: "${tierLabel}" with a ${stats.averagePercentage}% average and ${stats.passRate}% pass rate.`
    : scope === 'structures'
    ? isAr
      ? `حالة الطالب في الهياكل: «${tierLabel}» بإنجاز ${avgCompletionPercentage}% ومتوسط صحة ${avgStructureAccuracyPercentage}%.`
      : `Structures Standing: "${tierLabel}" with ${avgCompletionPercentage}% completion and ${avgStructureAccuracyPercentage}% accuracy.`
    : isAr
    ? `التقييم المتكامل للطالب: «${tierLabel}» بمؤشر أداء عام ${overallScore}%${
        hasExams ? ` (متوسط الامتحانات ${stats.averagePercentage}%` : ''
      }${hasExams && hasStructures ? ` • صحة الهياكل ${avgStructureAccuracyPercentage}% وإنجازها ${avgCompletionPercentage}%)` : hasExams ? ')' : ` (صحة الهياكل ${avgStructureAccuracyPercentage}% وإنجازها ${avgCompletionPercentage}%)`
      }.`
    : `Integrated Standing: "${tierLabel}" at ${overallScore}% overall index${
        hasExams ? ` (Exams Avg ${stats.averagePercentage}%` : ''
      }${hasExams && hasStructures ? ` • Structures ${avgStructureAccuracyPercentage}% accuracy / ${avgCompletionPercentage}% solved)` : hasExams ? ')' : ` (Structures ${avgStructureAccuracyPercentage}% accuracy / ${avgCompletionPercentage}% solved)`
      }.`;

  const detailedParts: string[] = [];
  if (!hasDataForScope) {
    detailedParts.push(
      isAr
        ? `لا تتوفر تقييمات مسجلة في القسم المحدد (${scope === 'exams' ? 'الامتحانات' : scope === 'structures' ? 'الهياكل' : 'الامتحانات والهياكل'}) لعرض التحليل الكامل.`
        : `No records are currently logged in the selected scope to generate a full diagnostic.`
    );
  } else {
    detailedParts.push(
      isAr
        ? `الوضع الأكاديمي الحالي للطالب ${student.name} (${enrollmentLabel}): يُصنَّف في مستوى «${tierLabel}» بنسبة أداء إجمالية ${overallScore}%.`
        : `Current Academic Profile for ${student.name} (${enrollmentLabel}): Rated "${tierLabel}" with a ${overallScore}% composite performance index.`
    );
    if ((scope === 'exams' || scope === 'both') && hasExams) {
      detailedParts.push(examsNarrative);
    }
    if ((scope === 'structures' || scope === 'both') && hasStructures) {
      detailedParts.push(structuresNarrative);
    }
    if (scope === 'both' && hasExams && hasStructures) {
      const gap = Math.round(avgStructureAccuracyPercentage - stats.averagePercentage);
      if (gap >= 12) {
        detailedParts.push(
          isAr
            ? `ملاحظة تحليلية: دقة الطالب في حل أسئلة الهياكل التدريبية (${avgStructureAccuracyPercentage}%) أعلى بـ +${gap}% من متوسطه في الامتحانات (${stats.averagePercentage}%)، ما يعني أنه يفهم المادة عند التطبيق المتدرج لكنه يحتاج تدريباً على سرعة الحل وإدارة وقت الاختبار.`
            : `Diagnostic Note: Structure practice accuracy (${avgStructureAccuracyPercentage}%) exceeds exam average (${stats.averagePercentage}%) by +${gap}%, indicating solid conceptual grasp that would benefit from timed exam simulation.`
        );
      } else if (gap <= -12) {
        detailedParts.push(
          isAr
            ? `ملاحظة تحليلية: يتفوق الطالب في الامتحانات (${stats.averagePercentage}%) مقارنة بدقة الهياكل (${avgStructureAccuracyPercentage}%)، لذا يُنصح بالانتظام في حل أسئلة الهيكل أولاً بأول قبل موعد الاختبار.`
            : `Diagnostic Note: Exam scores (${stats.averagePercentage}%) outpace structure accuracy (${avgStructureAccuracyPercentage}%); regular structure question practice will further lock in top grades.`
        );
      } else {
        detailedParts.push(
          isAr
            ? `ملاحظة تحليلية: هناك توازن وتناغم واضح بين تحصيل الطالب في الامتحانات (${stats.averagePercentage}%) وإتقانه لأسئلة الهياكل (${avgStructureAccuracyPercentage}%).`
            : `Diagnostic Note: Strong alignment between exam performance (${stats.averagePercentage}%) and structure practice (${avgStructureAccuracyPercentage}%).`
        );
      }
    }
  }

  // Strengths
  const strengths: string[] = [];
  if (scope === 'exams' || scope === 'both') {
    if (excellentExams.length > 0 && highestExamTitle) {
      strengths.push(
        isAr
          ? `تميز واضح في ${excellentExams.length} ${excellentExams.length === 1 ? 'امتحان' : 'امتحانات'} (≥88%)، أبرزها «${highestExamTitle}» بنسبة ${stats.highestPercentage}%.`
          : `Strong excellence in ${excellentExams.length} exam(s) (≥88%), led by "${highestExamTitle}" at ${stats.highestPercentage}%.`
      );
    } else if (hasExams && highestExamTitle && stats.highestPercentage >= 75) {
      strengths.push(
        isAr
          ? `أعلى مستوى مسجل في «${highestExamTitle}» بنسبة ${stats.highestPercentage}%.`
          : `Peak recorded exam score of ${stats.highestPercentage}% in "${highestExamTitle}".`
      );
    }
    if (hasExams && stats.passRate === 100) {
      strengths.push(
        isAr
          ? `نسبة نجاح كاملة (100%) في جميع الامتحانات المسجلة (${stats.totalExams} امتحانات).`
          : `100% pass rate across all ${stats.totalExams} recorded exams.`
      );
    }
    if ((stats.improvementsCount || 0) > 0) {
      strengths.push(
        isAr
          ? `روح مثابرة عالية بإنجاز ${stats.improvementsCount} محاولة تحسين للدرجات.`
          : `High perseverance shown by completing ${stats.improvementsCount} exam improvement retake(s).`
      );
    } else if (trendDiff >= 5) {
      strengths.push(
        isAr
          ? `منحنى تطور تصاعدي في الامتحانات الأخيرة بمقدار +${trendDiff}%.`
          : `Positive upward exam score trajectory of +${trendDiff}% in recent tests.`
      );
    }
  }

  if (scope === 'structures' || scope === 'both') {
    if (avgCompletionPercentage >= 85 && hasStructures) {
      strengths.push(
        isAr
          ? `التزام مرتفع بحل أسئلة الهياكل بنسبة إنجاز ${avgCompletionPercentage}% (${solvedCount}/${totalQuestions} سؤال).`
          : `Strong structure completion consistency at ${avgCompletionPercentage}% (${solvedCount}/${totalQuestions} questions).`
      );
    }
    if (masteredQuestionsCount > 0) {
      const topStruct = structureSummaries.find((s) => s.strongQuestions.length > 0);
      const sampleQs = topStruct ? topStruct.strongQuestions.slice(0, 4).join('، ') : '';
      strengths.push(
        isAr
          ? `إتقان ${masteredQuestionsCount} سؤال في الهياكل بنسبة ≥85%${sampleQs ? ` (مثل ${sampleQs})` : ''}.`
          : `Mastered ${masteredQuestionsCount} structure question(s) at ≥85%${sampleQs ? ` (e.g. ${sampleQs})` : ''}.`
      );
    }
    if (structureRetakesCount > 0) {
      strengths.push(
        isAr
          ? `مراجعة وتحسين الإجابات عبر ${structureRetakesCount} محاولة إعادة في قسم الهياكل.`
          : `Active revision through ${structureRetakesCount} structure retake improvement(s).`
      );
    }
  }

  if (strengths.length === 0 && hasDataForScope) {
    strengths.push(
      isAr
        ? `مشاركة الطالب الفعلية وانتظامه في المتابعة (${enrollmentLabel}) تتيح بناء تقدم سريع مع التكثيف.`
        : `Active participation (${enrollmentLabel}) provides a solid foundation for rapid improvement.`
    );
  }

  // Improvement Areas
  const improvementAreas: string[] = [];
  if (scope === 'exams' || scope === 'both') {
    if (failedExams.length > 0) {
      const names = failedExams
        .slice(-3)
        .map((r) => `${r.examTitle} (${r.percentage}%)`)
        .join(isAr ? '، ' : ', ');
      improvementAreas.push(
        isAr
          ? `تعثر في ${failedExams.length} ${failedExams.length === 1 ? 'امتحان' : 'امتحانات'} دون حد النجاح: ${names}.`
          : `Below pass threshold in ${failedExams.length} exam(s): ${names}.`
      );
    } else if (lowScoringExams.length > 0) {
      const names = lowScoringExams
        .slice(-3)
        .map((r) => `${r.examTitle} (${r.percentage}%)`)
        .join(isAr ? '، ' : ', ');
      improvementAreas.push(
        isAr
          ? `درجات قريبة من الحد الأدنى (<70%) تحتاج تعزيزاً: ${names}.`
          : `Borderline exam scores (<70%) needing reinforcement: ${names}.`
      );
    }
    if (trendDiff <= -5 && sortedResults.length >= 2) {
      improvementAreas.push(
        isAr
          ? `انخفاض الأداء في الاختبارات الأخيرة بمقدار ${Math.abs(trendDiff)}% مقارنة بالبداية.`
          : `Recent exam score decline of ${Math.abs(trendDiff)}% compared to earlier assessments.`
      );
    }
  }

  if (scope === 'structures' || scope === 'both') {
    structureSummaries.forEach((s) => {
      if (s.weakQuestions.length > 0) {
        improvementAreas.push(
          isAr
            ? `هيكل «${s.title}»: يحتاج مراجعة في ${s.weakQuestions.length} أسئلة منخفضة الدقة (${s.weakQuestions.slice(0, 5).join('، ')}${s.weakQuestions.length > 5 ? '...' : ''}).`
            : `Structure "${s.title}": needs review on ${s.weakQuestions.length} lower-accuracy question(s) (${s.weakQuestions.slice(0, 5).join(', ')}).`
        );
      }
      if (s.missingQuestions.length > 0) {
        improvementAreas.push(
          isAr
            ? `هيكل «${s.title}»: متبقٍ ${s.missingQuestions.length} سؤال غير محلول (${s.missingQuestions.slice(0, 6).join('، ')}${s.missingQuestions.length > 6 ? '...' : ''})${
                s.isUrgentExam && s.daysUntilExam !== null
                  ? ` — تنبيه: موعد الامتحان خلال ${s.daysUntilExam === 0 ? 'اليوم' : `${s.daysUntilExam} أيام`}!`
                  : ''
              }`
            : `Structure "${s.title}": ${s.missingQuestions.length} unsolved question(s) remaining (${s.missingQuestions.slice(0, 6).join(', ')})${
                s.isUrgentExam && s.daysUntilExam !== null
                  ? ` — Urgent: Exam in ${s.daysUntilExam} day(s)!`
                  : ''
              }`
        );
      }
    });
  }

  // Parent Guidance
  const parentGuidance: string[] = [];
  if (!hasDataForScope) {
    parentGuidance.push(
      isAr
        ? `يُنصح ببدء رصد اختبارات أو هياكل الطالب بانتظام لإصدار خطة متابعة دقيقة لولي الأمر.`
        : `Begin logging exams or structure exercises regularly to unlock personalized parent recommendations.`
    );
  } else {
    if (tier === 'outstanding' || tier === 'very_good') {
      parentGuidance.push(
        isAr
          ? `تقدير وتشجيع الطالب في المنزل على مستواه المميز (${overallScore}%)، مع إشراكه في مسائل تحدٍ وإثراء إضافية للحفاظ على الصدارة.`
          : `Celebrate ${student.name}'s strong achievement (${overallScore}%) at home and encourage enrichment/challenge problems to sustain peak readiness.`
      );
    } else if (tier === 'good') {
      parentGuidance.push(
        isAr
          ? `مستوى الطالب مطمئن (${overallScore}%) ويمكن رفعه سريعاً لفئة الامتياز عبر تخصيص 20–30 دقيقة مراجعة بعد كل حصة لحل الأسئلة الأقل دقة.`
          : `Performance is solid (${overallScore}%) and ready to reach distinction with 20–30 minutes of post-lesson review targeting lower-scoring items.`
      );
    } else {
      parentGuidance.push(
        isAr
          ? `يحتاج الطالب متابعة أسرية منتظمة وجدول مذاكرة أسبوعي مُنظَّم، مع التركيز على تأسيس المفاهيم الأساسية قبل الاختبار القادم بالتنسيق المباشر مع مستر محمد هشام.`
          : `Recommend a structured weekly study routine at home focusing on core fundamentals alongside direct follow-up with Mr. Mohamed Hesham.`
      );
    }

    if ((scope === 'structures' || scope === 'both') && unsolvedQuestionsCount > 0) {
      const urgentItems = structureSummaries.filter((s) => s.missingQuestions.length > 0);
      const firstStruct = urgentItems[0];
      parentGuidance.push(
        isAr
          ? `متابعة إتمام الأسئلة المتبقية في ${urgentItems.length === 1 ? `هيكل «${firstStruct.title}»` : `${urgentItems.length} هياكل`} (${unsolvedQuestionsCount} سؤال لم يُحل) لضمان الجاهزية الكاملة قبل موعد الامتحان.`
          : `Ensure completion of the ${unsolvedQuestionsCount} remaining unsolved structure question(s) (${firstStruct.title}) ahead of the upcoming exam.`
      );
    }

    if ((scope === 'structures' || scope === 'both') && weakQuestionsCount > 0) {
      parentGuidance.push(
        isAr
          ? `إعادة حل الأسئلة التي تقل نسبة صحتها عن 70% (${weakQuestionsCount} سؤال) وطلب محاولة تحسين لها لرفع المتوسط الفعلي.`
          : `Have the student re-practice the ${weakQuestionsCount} structure question(s) below 70% accuracy and submit a retake attempt.`
      );
    }

    if ((scope === 'exams' || scope === 'both') && (failedExams.length > 0 || lowScoringExams.length > 0)) {
      const targetExamName = failedExams[0]?.examTitle || lowScoringExams[0]?.examTitle || '';
      parentGuidance.push(
        isAr
          ? `مراجعة أخطاء امتحان «${targetExamName}» وحل نموذج محاكٍ له مع المعلم قبل التقييم القادم.`
          : `Review mistakes from "${targetExamName}" with the teacher and complete a practice drill before the next test.`
      );
    }
  }

  // Concise teacher & row summaries (replacing static trendMessage)
  const teacherActionSummary = !hasDataForScope
    ? isAr
      ? 'لا توجد بيانات مرصودة في النطاق المحدد'
      : 'No records in selected scope'
    : isAr
    ? `${tierLabel} (${overallScore}%) — ${
        scope === 'structures'
          ? `إنجاز ${avgCompletionPercentage}%، صحة ${avgStructureAccuracyPercentage}%${weakQuestionsCount > 0 ? `، يحتاج دعم في ${weakQuestionsCount} أسئلة` : ''}${unsolvedQuestionsCount > 0 ? `، متبقي ${unsolvedQuestionsCount} س` : ''}`
          : scope === 'exams'
          ? `متوسط ${stats.averagePercentage}% (${stats.totalExams} امتحانات، نجاح ${stats.passRate}%)${
              trendDiff >= 5 ? `، تحسن +${trendDiff}%` : trendDiff <= -5 ? `، تراجع -${Math.abs(trendDiff)}%` : ''
            }`
          : `${hasExams ? `امتحانات ${stats.averagePercentage}% (${stats.totalExams})` : 'بدون امتحانات'} | ${
              hasStructures ? `هياكل ${avgStructureAccuracyPercentage}% صحة / ${avgCompletionPercentage}% إنجاز` : 'بدون هياكل'
            }${unsolvedQuestionsCount > 0 ? ` • متبقي ${unsolvedQuestionsCount} س` : ''}`
      }`
    : `${tierLabel} (${overallScore}%) — ${
        scope === 'structures'
          ? `${avgCompletionPercentage}% solved, ${avgStructureAccuracyPercentage}% accuracy`
          : scope === 'exams'
          ? `${stats.averagePercentage}% avg (${stats.totalExams} exams, ${stats.passRate}% pass)`
          : `Exams ${stats.averagePercentage}% | Structures ${avgStructureAccuracyPercentage}%`
      }`;

  const shortRowParts: string[] = [];
  if (hasExams && (scope === 'exams' || scope === 'both')) {
    const trendChip =
      (stats.improvementsCount || 0) > 0
        ? isAr
          ? `${stats.improvementsCount} تحسين`
          : `${stats.improvementsCount} retake`
        : trendDiff >= 5
        ? `+${trendDiff}% ↑`
        : trendDiff <= -5
        ? `-${Math.abs(trendDiff)}% ↓`
        : isAr
        ? 'مستقر'
        : 'Steady';
    shortRowParts.push(
      isAr
        ? `${tierLabel}: ${stats.averagePercentage}% (${trendChip})${failedCount > 0 ? ` • ${failedCount} رسوب` : ''}`
        : `${tierLabel}: ${stats.averagePercentage}% (${trendChip})${failedCount > 0 ? ` • ${failedCount} failed` : ''}`
    );
  }
  if (hasStructures && (scope === 'structures' || scope === 'both')) {
    shortRowParts.push(
      isAr
        ? `الهياكل: إنجاز ${avgCompletionPercentage}% / صحة ${avgStructureAccuracyPercentage}%${unsolvedQuestionsCount > 0 ? ` (متبقي ${unsolvedQuestionsCount} س)` : ''}`
        : `Structures: ${avgCompletionPercentage}% solved / ${avgStructureAccuracyPercentage}% acc`
    );
  }
  const shortRowExplanation =
    shortRowParts.length > 0
      ? shortRowParts.join(' | ')
      : isAr
      ? 'لم تُرصد درجات أو هياكل بعد — يُنصح ببدء التقييم'
      : 'No scores or structures recorded yet';

  return {
    scope,
    lang,
    overallScore,
    hasExams,
    hasStructures,
    tier,
    tierLabel,
    headlineSummary,
    detailedStatusExplanation: detailedParts.join(' '),
    examsNarrative,
    structuresNarrative,
    strengths,
    improvementAreas,
    parentGuidance,
    teacherActionSummary,
    shortRowExplanation,
    examMetrics: {
      count: stats.totalExams,
      avgPercentage: stats.averagePercentage,
      highestPercentage: stats.highestPercentage,
      highestExamTitle,
      lowestPercentage: stats.lowestPercentage,
      lowestExamTitle,
      passRate: stats.passRate,
      passedCount,
      failedCount,
      retakesCount: stats.improvementsCount || 0,
      trend: stats.trend,
      trendDiff,
      latestPercentage: stats.latestPercentage,
      latestExamTitle: stats.latestExamTitle,
      consistencySpread,
    },
    structureMetrics: {
      recordsCount: structureProgress.length,
      uniqueStructuresCount: latestStructures.length,
      totalQuestions,
      solvedCount,
      completionPercentage: avgCompletionPercentage,
      avgAccuracyPercentage: avgStructureAccuracyPercentage,
      masteredQuestionsCount,
      weakQuestionsCount,
      unsolvedQuestionsCount,
      retakesCount: structureRetakesCount,
      urgentPendingCount,
      structureSummaries,
    },
  };
}

/**
 * Generate cohort-level dynamic status explanation & action takeaways
 * for multi-student reports, single-exam reports, grade/group reports, comparisons, and structures reports.
 */
export function generateCohortReportInsights(params: {
  mode:
    | 'all_students'
    | 'single_exam'
    | 'by_grade'
    | 'by_group'
    | 'completed_course'
    | 'exam_comparison'
    | 'structures';
  contextLabel?: string;
  students?: Student[];
  results?: ExamResult[];
  exams?: Exam[];
  targetExam?: Exam;
  structureProgress?: StudentStructureProgress[];
  structures?: ExamStructure[];
  gradingScale?: GradingScaleItem[];
  lang?: 'ar' | 'en';
}): CohortReportInsights {
  const {
    mode,
    contextLabel = '',
    students = [],
    results = [],
    exams = [],
    targetExam,
    structureProgress = [],
    structures = [],
    gradingScale = DEFAULT_GRADING_SCALE,
    lang = 'ar',
  } = params;
  const isAr = lang === 'ar';

  if (mode === 'structures') {
    const latest = getLatestStudentStructureRecords(structureProgress);
    if (latest.length === 0 && structures.length === 0) {
      return {
        tier: 'empty',
        headline: isAr ? 'لا توجد سجلات هياكل ضمن الفلاتر المحددة' : 'No structure records match current filters',
        statusExplanation: isAr
          ? 'اختر هيكلاً أو قم برصد حلول الطلاب في تبويب «قسم الهياكل» لعرض التحليل الديناميكي ونسب الإتقان.'
          : 'Select a structure or record student progress in the Structures section to unlock dynamic analytics.',
        highlights: [],
        recommendations: [],
        compactSummaryLine: isAr ? 'لا توجد بيانات هياكل بعد' : 'No structure data yet',
      };
    }

    const avgComp =
      latest.length > 0
        ? Math.round(latest.reduce((a, b) => a + (b.completionPercentage || 0), 0) / latest.length)
        : 0;
    const avgAcc =
      latest.length > 0
        ? Math.round(
            latest.reduce((a, b) => a + (b.overallAccuracyPercentage || 0), 0) / latest.length
          )
        : 0;
    const fullyCompleted = latest.filter((r) => (r.completionPercentage || 0) >= 100).length;
    const struggling = latest.filter(
      (r) => (r.overallAccuracyPercentage || 0) < 70 || (r.completionPercentage || 0) < 50
    ).length;

    // Identify hardest questions across selected structures
    const qBuckets = new Map<string, { label: string; sum: number; cnt: number }>();
    const structMap = new Map(structures.map((s) => [s.id, s]));
    latest.forEach((rec) => {
      const sMeta = structMap.get(rec.structureId);
      (rec.questionScores || []).forEach((qs) => {
        if (qs.solved) {
          const key = `${rec.structureId}__${qs.questionNumber}`;
          const prev = qBuckets.get(key) || {
            label: `${rec.structureTitle} (${formatQuestionRef(qs.questionNumber, sMeta, lang)})`,
            sum: 0,
            cnt: 0,
          };
          prev.sum += Number(qs.accuracyPercentage) || 0;
          prev.cnt += 1;
          qBuckets.set(key, prev);
        }
      });
    });
    const sortedWeakQs = Array.from(qBuckets.values())
      .map((q) => ({ label: q.label, avg: Math.round(q.sum / q.cnt) }))
      .filter((q) => q.avg < 75)
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 3);

    const tier: CohortReportInsights['tier'] =
      avgAcc >= 80 && avgComp >= 75 ? 'strong' : avgAcc >= 65 ? 'moderate' : 'attention';

    const headline = isAr
      ? `الحالة العامة للهياكل (${structures.length} هيكل): متوسط الإنجاز ${avgComp}% ومتوسط الصحة ${avgAcc}%`
      : `Structures Overview (${structures.length} structure(s)): ${avgComp}% avg completion & ${avgAcc}% avg accuracy`;

    const explanationParts: string[] = [
      isAr
        ? `تم رصد ${latest.length} سجل طالب عبر ${structures.length} هيكل: أتمّ ${fullyCompleted} طالب 100% من الأسئلة المطلوبة، بينما يحتاج ${struggling} طالب لمتابعة إضافية (إنجاز <50% أو صحة <70%).`
        : `${latest.length} student record(s) tracked across ${structures.length} structure(s): ${fullyCompleted} fully completed all questions while ${struggling} need closer support (<50% solved or <70% accuracy).`,
    ];
    if (sortedWeakQs.length > 0) {
      explanationParts.push(
        isAr
          ? `أكثر الأسئلة احتياجاً للمراجعة الجماعية في الصف: ${sortedWeakQs.map((q) => `${q.label} (${q.avg}%)`).join('، ')}.`
          : `Lowest class-wide question averages needing group review: ${sortedWeakQs.map((q) => `${q.label} (${q.avg}%)`).join(', ')}.`
      );
    } else if (latest.length > 0) {
      explanationParts.push(
        isAr
          ? `متوسطات إتقان الأسئلة مرتفعة ومطمئنة عبر جميع بنود الهيكل المرصودة.`
          : `Question mastery averages remain consistently strong across all tracked questions.`
      );
    }

    const recommendations: string[] = [];
    if (sortedWeakQs.length > 0) {
      recommendations.push(
        isAr
          ? `تخصيص فقرة مراجعة سريعة لشرح ${sortedWeakQs[0].label} قبل الامتحان القادم.`
          : `Dedicate a quick class review to ${sortedWeakQs[0].label} before the upcoming exam.`
      );
    }
    if (struggling > 0) {
      recommendations.push(
        isAr
          ? `إرسال تذكير للطلبة المتأخرين (${struggling} طالب) لاستكمال الأسئلة المتبقية وإعادة حل الأسئلة الضعيفة.`
          : `Send a reminder to the ${struggling} lagging student(s) to finish remaining questions and retake weak ones.`
      );
    }

    return {
      tier,
      headline,
      statusExplanation: explanationParts.join(' '),
      highlights: [
        { label: isAr ? 'متوسط الإنجاز' : 'Avg Solved', value: `${avgComp}%`, tone: avgComp >= 75 ? 'emerald' : 'amber' },
        { label: isAr ? 'متوسط الصحة' : 'Avg Accuracy', value: `${avgAcc}%`, tone: avgAcc >= 80 ? 'emerald' : avgAcc >= 65 ? 'amber' : 'rose' },
        { label: isAr ? 'مكتمل 100%' : '100% Complete', value: `${fullyCompleted}`, tone: 'indigo' },
        { label: isAr ? 'يحتاج متابعة' : 'Need Support', value: `${struggling}`, tone: struggling > 0 ? 'rose' : 'emerald' },
      ],
      recommendations,
      compactSummaryLine: explanationParts.join(' '),
    };
  }

  if (mode === 'single_exam' && targetExam) {
    if (results.length === 0) {
      return {
        tier: 'empty',
        headline: isAr ? `لا توجد درجات مسجلة لامتحان «${targetExam.title}» حتى الآن` : `No scores recorded yet for "${targetExam.title}"`,
        statusExplanation: isAr
          ? `رصد نتائج الطلاب في هذا الامتحان سيُظهر فوراً تحليل النجاح وشرائح الدرجات وأبرز المحتاجين للدعم.`
          : `Recording student scores for this exam will immediately generate pass-rate analysis and diagnostic insights.`,
        highlights: [],
        recommendations: [],
        compactSummaryLine: isAr ? 'لا توجد نتائج مسجلة' : 'No scores recorded',
      };
    }

    const avg = Math.round(results.reduce((a, b) => a + b.percentage, 0) / results.length);
    const passed = results.filter((r) => r.passed).length;
    const failed = results.length - passed;
    const passRate = Math.round((passed / results.length) * 100);
    const topResults = [...results].sort((a, b) => b.percentage - a.percentage);
    const excellenceCount = results.filter((r) => r.percentage >= 85).length;
    const retakesCount = results.filter((r) => r.isImprovement || (r.attemptNumber || 1) > 1).length;

    const tier: CohortReportInsights['tier'] =
      passRate >= 85 && avg >= 78 ? 'strong' : passRate >= 65 ? 'moderate' : 'attention';

    const headline = isAr
      ? `إفادة امتحان «${targetExam.title}»: متوسط عام ${avg}% ونسبة نجاح ${passRate}% (${passed}/${results.length})`
      : `Exam Brief "${targetExam.title}": ${avg}% average & ${passRate}% pass rate (${passed}/${results.length})`;

    const explanationParts = [
      isAr
        ? `تقدّم ${results.length} طالب لهذا الاختبار: حقق ${excellenceCount} طالب مستوى امتياز (≥85%) وتصدّر القائمة «${topResults[0].studentName}» بنسبة ${topResults[0].percentage}%، بينما تعثر ${failed} ${failed === 1 ? 'طالب' : 'طلاب'} دون درجة النجاح (${targetExam.passScore}/${targetExam.totalScore}).`
        : `${results.length} student(s) completed this exam: ${excellenceCount} achieved excellence (≥85%) led by "${topResults[0].studentName}" (${topResults[0].percentage}%), while ${failed} scored below the pass mark (${targetExam.passScore}/${targetExam.totalScore}).`,
    ];
    if (retakesCount > 0) {
      explanationParts.push(
        isAr
          ? `يتضمن الكشف ${retakesCount} محاولة تحسين مسجلة.`
          : `Includes ${retakesCount} recorded improvement retake(s).`
      );
    }

    const recommendations: string[] = [];
    if (failed > 0) {
      const failedNames = topResults
        .filter((r) => !r.passed)
        .slice(-3)
        .map((r) => r.studentName)
        .join(isAr ? '، ' : ', ');
      recommendations.push(
        isAr
          ? `جدولة حصة مراجعة أو امتحان تحسين للطلبة المتعثرين (${failedNames}).`
          : `Schedule a remedial review or retake for students needing support (${failedNames}).`
      );
    }
    if (passRate >= 90 && avg >= 85) {
      recommendations.push(
        isAr
          ? `نتائج متميزة جداً — يُوصى بتكريم المتفوقين عبر لوحة الشرف والانتقال لمهارات متقدمة.`
          : `Outstanding exam outcomes — recognize top achievers on the Honor Board and advance to challenge topics.`
      );
    }

    return {
      tier,
      headline,
      statusExplanation: explanationParts.join(' '),
      highlights: [
        { label: isAr ? 'المتوسط العام' : 'Average', value: `${avg}%`, tone: avg >= 80 ? 'emerald' : avg >= 65 ? 'amber' : 'rose' },
        { label: isAr ? 'نسبة النجاح' : 'Pass Rate', value: `${passRate}%`, tone: passRate >= 80 ? 'emerald' : 'amber' },
        { label: isAr ? 'المتفوقون ≥85%' : 'Top ≥85%', value: `${excellenceCount}`, tone: 'indigo' },
        { label: isAr ? 'دون النجاح' : 'Below Pass', value: `${failed}`, tone: failed > 0 ? 'rose' : 'emerald' },
      ],
      recommendations,
      compactSummaryLine: explanationParts.join(' '),
    };
  }

  if (mode === 'exam_comparison') {
    if (exams.length < 2) {
      return {
        tier: 'empty',
        headline: isAr ? 'حدد امتحانين على الأقل لإجراء مقارنة الأداء الديناميكية' : 'Select at least 2 exams for dynamic comparison',
        statusExplanation: isAr
          ? 'سيتم حساب الفارق في المتوسطات ونسب النجاح واتجاه تقدم الدفعة تلقائياً فور تحديد امتحانين.'
          : 'Average deltas, pass-rate shifts, and cohort momentum will compute automatically once two exams are selected.',
        highlights: [],
        recommendations: [],
        compactSummaryLine: '',
      };
    }

    const sortedByDate = [...exams].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const examStats = sortedByDate.map((ex) => {
      const res = results.filter((r) => r.examId === ex.id);
      const avg = res.length > 0 ? Math.round(res.reduce((a, b) => a + b.percentage, 0) / res.length) : 0;
      const passRate = res.length > 0 ? Math.round((res.filter((r) => r.passed).length / res.length) * 100) : 0;
      return { ex, count: res.length, avg, passRate };
    });

    const first = examStats[0];
    const last = examStats[examStats.length - 1];
    const avgShift = last.avg - first.avg;
    const passShift = last.passRate - first.passRate;
    const best = [...examStats].sort((a, b) => b.avg - a.avg)[0];
    const hardest = [...examStats].sort((a, b) => a.avg - b.avg)[0];

    const tier: CohortReportInsights['tier'] =
      avgShift >= 3 ? 'strong' : avgShift <= -5 ? 'attention' : 'moderate';

    const headline = isAr
      ? `مقارنة ${examStats.length} امتحانات: تغيّر المتوسط ${avgShift >= 0 ? `+${avgShift}%` : `${avgShift}%`} ونسبة النجاح ${passShift >= 0 ? `+${passShift}%` : `${passShift}%`}`
      : `Comparison of ${examStats.length} Exams: Avg shift ${avgShift >= 0 ? `+${avgShift}%` : `${avgShift}%`}, Pass rate ${passShift >= 0 ? `+${passShift}%` : `${passShift}%`}`;

    const explanation = isAr
      ? `تحسن/تغيّر مستوى الدفعة من «${first.ex.title}» (${first.avg}% متوسط، ${first.passRate}% نجاح) إلى «${last.ex.title}» (${last.avg}% متوسط، ${last.passRate}% نجاح). أعلى أداء عام سُجّل في «${best.ex.title}» (${best.avg}%) وأكثر الاختبارات صعوبة كان «${hardest.ex.title}» (${hardest.avg}%).`
      : `Cohort shifted from "${first.ex.title}" (${first.avg}% avg, ${first.passRate}% pass) to "${last.ex.title}" (${last.avg}% avg, ${last.passRate}% pass). Highest performance occurred in "${best.ex.title}" (${best.avg}%), while "${hardest.ex.title}" was most challenging (${hardest.avg}%).`;

    return {
      tier,
      headline,
      statusExplanation: explanation,
      highlights: [
        { label: isAr ? 'التحول بالمتوسط' : 'Avg Shift', value: `${avgShift >= 0 ? '+' : ''}${avgShift}%`, tone: avgShift >= 0 ? 'emerald' : 'rose' },
        { label: isAr ? 'التحول بالنجاح' : 'Pass Shift', value: `${passShift >= 0 ? '+' : ''}${passShift}%`, tone: passShift >= 0 ? 'emerald' : 'rose' },
        { label: isAr ? 'الأعلى متوسطاً' : 'Highest Avg', value: `${best.avg}%`, tone: 'indigo' },
        { label: isAr ? 'الأصعب' : 'Challenging', value: `${hardest.avg}%`, tone: 'amber' },
      ],
      recommendations: avgShift < 0
        ? [
            isAr
              ? `يُنصح بمراجعة موضوعات «${hardest.ex.title}» التي سببت انخفاض المتوسط الأخير.`
              : `Revisit topics from "${hardest.ex.title}" where the recent dip occurred.`,
          ]
        : [
            isAr
              ? `مسار تصاعدي ممتاز للدفعة — استمر بنفس وتيرة التقييم والدعم.`
              : `Strong cohort growth trend — maintain current pacing and feedback.`,
          ],
      compactSummaryLine: explanation,
    };
  }

  // Generic cohort ('all_students', 'by_grade', 'by_group', 'completed_course')
  if (students.length === 0) {
    return {
      tier: 'empty',
      headline: isAr ? 'لا يوجد طلاب ضمن الفلاتر الحالية' : 'No students match current filters',
      statusExplanation: isAr
        ? 'عدّل فلاتر الصف أو الشعبة أو حالة الملف لعرض التحليل الأكاديمي التفاعلي للدفعة.'
        : 'Adjust grade, group, or file status filters to view cohort analytics.',
      highlights: [],
      recommendations: [],
      compactSummaryLine: isAr ? 'لا يوجد طلاب مطابقون' : 'No matching students',
    };
  }

  const perStudent = students.map((st) => {
    const res = results.filter((r) => r.studentDocId === st.id);
    const stStats = calculateStudentStats(res, gradingScale);
    return { student: st, stats: stStats };
  });

  const withExams = perStudent.filter((item) => item.stats.totalExams > 0);
  const withoutExams = perStudent.length - withExams.length;
  const cohortAvg =
    withExams.length > 0
      ? Math.round(withExams.reduce((a, b) => a + b.stats.averagePercentage, 0) / withExams.length)
      : 0;
  const excellentCnt = withExams.filter((x) => x.stats.status === 'ممتاز').length;
  const goodCnt = withExams.filter((x) => x.stats.status === 'جيد').length;
  const supportCnt = withExams.filter((x) => x.stats.status === 'يحتاج متابعة').length;
  const decliningCnt = withExams.filter((x) => x.stats.trend === 'declining').length;
  const improvingCnt = withExams.filter((x) => x.stats.trend === 'improving').length;

  const sortedTop = [...withExams].sort((a, b) => b.stats.averagePercentage - a.stats.averagePercentage);
  const tier: CohortReportInsights['tier'] =
    withExams.length === 0
      ? 'moderate'
      : cohortAvg >= 82 && supportCnt <= Math.ceil(withExams.length * 0.15)
      ? 'strong'
      : cohortAvg >= 68
      ? 'moderate'
      : 'attention';

  const labelSuffix = contextLabel ? ` (${contextLabel})` : '';
  const headline = isAr
    ? `إفادة الحالة العامة${labelSuffix}: ${students.length} طالب • المتوسط العام ${cohortAvg}%`
    : `Cohort Status Brief${labelSuffix}: ${students.length} students • ${cohortAvg}% overall avg`;

  const explanationParts: string[] = [];
  if (withExams.length === 0) {
    explanationParts.push(
      isAr
        ? `يضم التقرير ${students.length} طالب لم تُرصد لهم امتحانات ضمن الفترة/الفلاتر المحددة بعد.`
        : `Includes ${students.length} student(s) with no exam results logged yet in this period.`
    );
  } else {
    explanationParts.push(
      isAr
        ? `من أصل ${students.length} طالب (${withExams.length} لديهم نتائج امتحانات${withoutExams > 0 ? ` و${withoutExams} بدون رصد` : ''}): حقق ${excellentCnt} طالب مستوى «ممتاز» (≥85%) و${goodCnt} «جيد» و${supportCnt} «يحتاج متابعة».`
        : `Out of ${students.length} student(s) (${withExams.length} tested${withoutExams > 0 ? `, ${withoutExams} pending scores` : ''}): ${excellentCnt} are "Excellent" (≥85%), ${goodCnt} "Good", and ${supportCnt} "Needs Follow-up".`
    );
    if (sortedTop.length > 0) {
      explanationParts.push(
        isAr
          ? `يتصدّر الترتيب «${sortedTop[0].student.name}» بمتوسط ${sortedTop[0].stats.averagePercentage}%${
              improvingCnt > 0 ? `، وهناك ${improvingCnt} طالب في مسار تحسّن ملحوظ` : ''
            }${decliningCnt > 0 ? ` بينما تراجع أداء ${decliningCnt} طالب مؤخراً` : ''}.`
          : `Top performer is "${sortedTop[0].student.name}" (${sortedTop[0].stats.averagePercentage}%)${
              improvingCnt > 0 ? `, with ${improvingCnt} improving` : ''
            }${decliningCnt > 0 ? ` and ${decliningCnt} showing a recent dip` : ''}.`
      );
    }
  }

  const recommendations: string[] = [];
  if (supportCnt > 0) {
    const names = sortedTop
      .filter((x) => x.stats.status === 'يحتاج متابعة')
      .slice(-3)
      .map((x) => `${x.student.name} (${x.stats.averagePercentage}%)`)
      .join(isAr ? '، ' : ', ');
    recommendations.push(
      isAr
        ? `أولوية المتابعة الفردية لـ ${supportCnt} طالب: ${names}.`
        : `Prioritize individual follow-up for ${supportCnt} student(s): ${names}.`
    );
  }
  if (withoutExams > 0) {
    recommendations.push(
      isAr
        ? `استكمال رصد درجات ${withoutExams} طالب لم تُضف لهم نتائج في هذا النطاق.`
        : `Complete grade logging for ${withoutExams} student(s) missing scores in this period.`
    );
  }
  if (excellentCnt > 0 && recommendations.length === 0) {
    recommendations.push(
      isAr
        ? `مستوى متميز ومتوازن — يمكن ترشيح الأوائل للوحة الشرف وتصعيد مستوى التحديات.`
        : `Well-balanced high performance — consider featuring top students on the Honor Board.`
      );
  }

  return {
    tier,
    headline,
    statusExplanation: explanationParts.join(' '),
    highlights: [
      { label: isAr ? 'متوسط الدفعة' : 'Cohort Avg', value: `${cohortAvg}%`, tone: cohortAvg >= 80 ? 'emerald' : cohortAvg >= 68 ? 'amber' : 'rose' },
      { label: isAr ? 'ممتاز ≥85%' : 'Excellent', value: `${excellentCnt}`, tone: 'emerald' },
      { label: isAr ? 'في تحسن' : 'Improving', value: `${improvingCnt}`, tone: 'indigo' },
      { label: isAr ? 'يحتاج متابعة' : 'Need Support', value: `${supportCnt}`, tone: supportCnt > 0 ? 'rose' : 'emerald' },
    ],
    recommendations,
    compactSummaryLine: explanationParts.join(' '),
  };
}
