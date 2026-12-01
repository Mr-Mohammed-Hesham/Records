import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  FileSpreadsheet,
  Printer,
  Award,
  TrendingUp,
  GraduationCap,
  Smartphone,
  Monitor,
  BarChart3,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Home,
  BookOpen,
} from 'lucide-react';
import {
  Student,
  ExamResult,
  TeacherSettings,
  ExamStructure,
  StudentStructureProgress,
} from '../types';
import { calculateStudentStats } from '../utils/grading';
import {
  exportSingleStudentUnifiedReport,
  getSavedExcelPreferences,
  saveExcelPreferences,
} from '../utils/excel';
import {
  StudentReportScope,
  generateStudentDynamicInsights,
  getLatestStudentStructureRecords,
} from '../utils/academicInsights';
import { getEffectiveEnrollmentStatus, ENROLLMENT_STATUS_META } from '../utils/studentStatus';
import {
  useLanguage,
  translateGrade,
  translateSubject,
  translateTerm,
  translateTrack,
} from '../utils/i18n';
import { DynamicGradesChart } from './DynamicGradesChart';
import { AttachmentModal } from './AttachmentModal';
import { AttachmentThumbnail } from './AttachmentThumbnail';

interface StudentAcademicReportModalProps {
  student: Student;
  results: ExamResult[];
  settings: TeacherSettings;
  structures?: ExamStructure[];
  structureProgress?: StudentStructureProgress[];
  initialScope?: StudentReportScope;
  onClose: () => void;
}

export const StudentAcademicReportModal: React.FC<StudentAcademicReportModalProps> = ({
  student,
  results,
  settings,
  structures = [],
  structureProgress = [],
  initialScope,
  onClose,
}) => {
  const { lang, dir, tr } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null);
  const [inspectAttachmentResult, setInspectAttachmentResult] = useState<ExamResult | null>(null);
  const savedExcelPrefs = getSavedExcelPreferences();
  const [excelLayoutMode, setExcelLayoutMode] = useState<'mobile' | 'desktop'>(
    savedExcelPrefs.layoutMode
  );
  const [excelIncludeChart, setExcelIncludeChart] = useState<boolean>(
    savedExcelPrefs.includeChart
  );

  const [reportScope, setReportScope] = useState<StudentReportScope>(() => {
    if (initialScope) return initialScope;
    if (results.length === 0 && structureProgress.length > 0) return 'structures';
    return 'both';
  });

  // Logo display toggle state (supports including or excluding logo in report)
  const [showLogo, setShowLogo] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('mh_report_show_logo');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const handleToggleLogo = () => {
    const nextVal = !showLogo;
    setShowLogo(nextVal);
    try {
      localStorage.setItem('mh_report_show_logo', String(nextVal));
    } catch {
      // ignore
    }
  };

  const stats = useMemo(
    () => calculateStudentStats(results, settings.gradingScale),
    [results, settings.gradingScale]
  );
  const enrollmentStatus = getEffectiveEnrollmentStatus(student);
  const statusMeta = ENROLLMENT_STATUS_META[enrollmentStatus];

  const sortedResults = useMemo(
    () =>
      [...results].sort(
        (a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime()
      ),
    [results]
  );

  const latestStructureRecords = useMemo(
    () => getLatestStudentStructureRecords(structureProgress),
    [structureProgress]
  );

  const structureMetaMap = useMemo(
    () => new Map(structures.map((s) => [s.id, s])),
    [structures]
  );

  const insights = useMemo(
    () =>
      generateStudentDynamicInsights({
        student,
        results: sortedResults,
        structureProgress,
        structures,
        gradingScale: settings.gradingScale,
        scope: reportScope,
        lang,
      }),
    [student, sortedResults, structureProgress, structures, settings.gradingScale, reportScope, lang]
  );

  const chartData = useMemo(
    () =>
      sortedResults.map((r) => ({
        id: r.id,
        name: r.examTitle,
        value: r.percentage,
        secondaryValue: `${r.score}/${r.totalScore}`,
        date: r.examDate,
        rating: r.gradeRating,
      })),
    [sortedResults]
  );

  const structureChartData = useMemo(
    () =>
      latestStructureRecords.map((rec) => ({
        id: rec.id,
        name: rec.structureTitle,
        value: rec.overallAccuracyPercentage,
        secondaryValue: `${rec.solvedCount}/${rec.totalQuestions} (${rec.completionPercentage}%)`,
        date: rec.date || '',
        rating: `${rec.completionPercentage}% ${tr('إنجاز', 'Done')}`,
      })),
    [latestStructureRecords, lang]
  );

  const scopeLabel =
    reportScope === 'exams'
      ? tr('الامتحانات فقط', 'Exams Only')
      : reportScope === 'structures'
      ? tr('قسم الهياكل فقط', 'Structures Only')
      : tr('التقرير الشامل (الامتحانات + الهياكل)', 'Comprehensive (Exams + Structures)');

  const handleExportSelectedExcel = () => {
    saveExcelPreferences({
      layoutMode: excelLayoutMode,
      includeChart: excelIncludeChart,
      includeLogoHeader: showLogo,
      reportScope,
    });
    exportSingleStudentUnifiedReport({
      student,
      results: sortedResults,
      structureProgress,
      structures,
      gradingScale: settings.gradingScale,
      scope: reportScope,
      options: {
        layoutMode: excelLayoutMode,
        includeChart: excelIncludeChart,
        includeLogoHeader: showLogo,
        reportScope,
      },
    });
  };

  const handlePrint = () => {
    window.print();
  };

  const formatAcademicStatus = (status: string) => {
    if (lang === 'ar') return status;
    if (status === 'ممتاز') return 'Excellent';
    if (status === 'جيد') return 'Good';
    if (status === 'يحتاج متابعة') return 'Needs Follow-up';
    return status;
  };

  const tierColors: Record<string, string> = {
    excellent:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
    good: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40',
    average: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
    needs_support: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40',
    no_data: 'bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  };

  const showExamsSection = reportScope === 'exams' || reportScope === 'both';
  const showStructuresSection = reportScope === 'structures' || reportScope === 'both';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-hidden print:p-0 print:bg-white"
      onClick={onClose}
    >
      <div
        id="student-academic-report-modal"
        dir={dir}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-4xl w-full flex flex-col max-h-[92dvh] sm:max-h-[92vh] shadow-2xl border border-slate-200 dark:border-slate-800 text-start overflow-hidden animate-in fade-in zoom-in-95 duration-200 print:shadow-none print:border-none print:max-h-none print:w-full"
      >
        {/* Modal Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 print:hidden">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-white text-base sm:text-lg">
                {tr('التقرير الأكاديمي الديناميكي وإفادة ولي الأمر', 'Dynamic Student Report & Parent Brief')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  'اختر محتوى التقرير (الامتحانات، الهياكل، أو كلاهما) مع شرح تفصيلي لحالة الطالب',
                  'Choose report scope (Exams, Structures, or Both) with full performance insights'
                )}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scope Selector Bar (Print Hidden) */}
        <div className="shrink-0 px-4 sm:px-7 py-3 bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
          <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-amber-500" />
            <span>{tr('تحديد محتوى التقرير والتصدير:', 'Report & Export Content Scope:')}</span>
          </span>

          <div className="inline-flex flex-wrap items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => setReportScope('exams')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                reportScope === 'exams'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>{tr('الامتحانات فقط', 'Exams Only')}</span>
              <span className="px-1.5 py-0.2 rounded-md text-[10px] font-mono bg-black/10 dark:bg-white/10">
                {sortedResults.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setReportScope('structures')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                reportScope === 'structures'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{tr('الهيكل فقط', 'Structures Only')}</span>
              <span className="px-1.5 py-0.2 rounded-md text-[10px] font-mono bg-black/10 dark:bg-white/10">
                {latestStructureRecords.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setReportScope('both')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                reportScope === 'both'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{tr('كلاهما (الامتحانات + الهياكل)', 'Both (Exams + Structures)')}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Printable Report Body */}
        <div ref={printRef} className="flex-1 overflow-y-auto p-4 sm:p-7 space-y-6">
          {/* Header Card: Student Identity & Scope Banner */}
          <div className="bg-gradient-to-l from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-md border border-slate-700/50 print:bg-white print:text-black print:border-b-2 print:border-black print:rounded-none print:p-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {showLogo && (
                  <div className="shrink-0 w-20 h-14 sm:w-24 sm:h-16 rounded-xl overflow-hidden border border-amber-500/40 shadow-md bg-black/40 print:border-black">
                    <img
                      src={`${import.meta.env.BASE_URL}teacher-logo.jpg`}
                      alt={tr('شعار الهوية', 'Teacher Logo')}
                      className="w-full h-full object-cover"
                      crossOrigin="anonymous"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.src.endsWith('/teacher-logo.jpg')) {
                          target.src = '/teacher-logo.jpg';
                        }
                      }}
                    />
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                      {tr('تقرير الأداء الأكاديمي', 'Academic Performance Report')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/10 text-amber-200 border border-white/15 print:text-black print:border-slate-400">
                      {scopeLabel}
                    </span>
                  </div>
                  <h1 className="text-2xl font-black text-white print:text-black">
                    {student.name}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2.5 mt-2 text-xs text-slate-300 print:text-slate-700">
                    <span className="bg-slate-800/80 print:bg-slate-100 px-3 py-1 rounded-lg border border-slate-700 print:border-slate-300 font-bold">
                      {tr('الصف الدراسي:', 'Grade:')} {translateGrade(student.grade, lang)}
                    </span>
                    <span className="bg-amber-500/20 text-amber-300 print:bg-slate-100 print:text-black px-3 py-1 rounded-lg border border-amber-500/40 font-bold">
                      {tr('حالة الملف:', 'File Status:')}{' '}
                      {lang === 'en' ? statusMeta.labelEn : statusMeta.label}
                    </span>
                    {student.subject && (
                      <span className="bg-slate-800/80 print:bg-slate-100 px-3 py-1 rounded-lg border border-slate-700 print:border-slate-300 font-bold">
                        {tr('المادة:', 'Subject:')} {translateSubject(student.subject, lang)}
                      </span>
                    )}
                    {student.group && (
                      <span className="bg-slate-800/80 print:bg-slate-100 px-3 py-1 rounded-lg border border-slate-700 print:border-slate-300">
                        {tr('الشعبة:', 'Section:')} {student.group}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-end sm:text-start shrink-0 border-t sm:border-t-0 sm:border-s border-slate-700/80 sm:ps-5 pt-3 sm:pt-0">
                <span className="text-[11px] text-slate-400 block">
                  {tr('سجلات الأستاذ', 'Educator Records')}
                </span>
                <span className="text-sm font-black text-amber-400 print:text-black">
                  Mr. Mohamed Hesham
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'ar-EG', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Dynamic Parent Brief & Full Status Explanation */}
          <div className="rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-gradient-to-br from-amber-50/70 via-white to-slate-50 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 dark:border-slate-700/80 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                    {tr(
                      'الإفادة التفصيلية لولي الأمر وشرح حالة الطالب',
                      'Dynamic Parent Brief & Full Status Explanation'
                    )}
                  </h4>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                    {insights.headlineSummary}
                  </p>
                </div>
              </div>

              <span
                className={`px-3 py-1 rounded-xl text-xs font-black border font-mono ${
                  tierColors[insights.tier] || tierColors.no_data
                }`}
              >
                {insights.overallScore}% — {insights.tierLabel}
              </span>
            </div>

            <div className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              <p className="font-semibold">{insights.detailedStatusExplanation}</p>
              {reportScope === 'both' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 text-xs">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                    <span className="font-extrabold text-amber-700 dark:text-amber-400 block mb-1">
                      📝 {tr('ملخص أداء الامتحانات:', 'Exams Performance Summary:')}
                    </span>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {insights.examsNarrative}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                    <span className="font-extrabold text-indigo-700 dark:text-indigo-400 block mb-1">
                      📐 {tr('ملخص أداء قسم الهياكل:', 'Structures Performance Summary:')}
                    </span>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {insights.structuresNarrative}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {/* Strengths */}
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/50 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{tr('نقاط القوة والإنجاز', 'Strengths & Achievements')}</span>
                </div>
                <ul className="space-y-1 text-[11px] text-emerald-900 dark:text-emerald-200 list-disc ps-4">
                  {insights.strengths.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              {/* Areas Needing Support */}
              <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-800/50 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{tr('نقاط تحتاج دعماً ومراجعة', 'Areas Needing Support')}</span>
                </div>
                {insights.improvementAreas.length === 0 ? (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                    {tr(
                      'لا توجد نقاط تعثر حرجة حالياً — أداء الطالب مستقر ومبشّر.',
                      'No critical weak spots currently — student progress is steady.'
                    )}
                  </p>
                ) : (
                  <ul className="space-y-1 text-[11px] text-rose-900 dark:text-rose-200 list-disc ps-4">
                    {insights.improvementAreas.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Parent Actionable Guidance */}
              <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-800/50 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-sky-800 dark:text-sky-300">
                  <Home className="w-4 h-4 shrink-0" />
                  <span>{tr('توصيات عملية لولي الأمر', 'Parent Action Plan')}</span>
                </div>
                <ul className="space-y-1 text-[11px] text-sky-900 dark:text-sky-200 list-disc ps-4">
                  {insights.parentGuidance.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            {student.notes && (
              <p className="pt-2 border-t border-amber-200/60 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">
                  {tr('ملاحظات المعلم الخاصة:', 'Private Teacher Notes:')}{' '}
                </strong>
                {student.notes}
              </p>
            )}
          </div>

          {/* EXAMS SECTION */}
          {showExamsSection && (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500" />
                  <span>{tr('أولاً: قسم الامتحانات والتقييمات', 'Section 1: Exams & Assessments')}</span>
                </h4>
                <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                  {sortedResults.length} {tr('امتحان', 'exams')}
                </span>
              </div>

              {/* Academic Overview Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 dark:bg-slate-800/80 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 text-center">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    {tr('عدد الامتحانات', 'Exams Count')}
                  </span>
                  <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                    {stats.totalExams}
                  </span>
                </div>

                <div className="bg-amber-500/10 dark:bg-amber-500/15 p-3.5 rounded-2xl border border-amber-500/20 text-center">
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 block mb-1">
                    {tr('المتوسط العام', 'Overall Average')}
                  </span>
                  <span className="text-2xl font-black text-amber-600 dark:text-amber-400 font-mono">
                    {stats.averagePercentage}%
                  </span>
                </div>

                <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 text-center">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block mb-1">
                    {tr('نسبة النجاح', 'Pass Rate')}
                  </span>
                  <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    {stats.passRate}%
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/80 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 text-center">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    {tr('التقييم العام', 'Overall Rating')}
                  </span>
                  <span className="text-base font-black text-slate-900 dark:text-white block mt-1">
                    {formatAcademicStatus(stats.status)}
                  </span>
                </div>
              </div>

              {/* Interactive Chart Switcher in Modal */}
              {chartData.length > 0 && (
                <DynamicGradesChart
                  data={chartData}
                  mode="percentage"
                  storageKey="mh_academic_modal_chart_type_v1"
                  title={tr(
                    'الرسم البياني لتطور درجات الطالب وتوزيع التقديرات',
                    'Student Score Progression & Grade Distribution Chart'
                  )}
                  subtitle={tr(
                    'يمكنك التبديل بين الأعمدة أو الدائرة أو المنحنى أو الشكل الشبكي',
                    'Switch between bar, pie, area, or radar chart views'
                  )}
                  height={230}
                />
              )}

              {/* Individual Exam Results Table */}
              {sortedResults.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 text-xs">
                  {tr(
                    'لم يتم تسجيل أي درجات امتحانات لهذا الطالب حتى الآن',
                    'No exam scores recorded for this student yet'
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-700/80 rounded-2xl">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-3 px-3.5">{tr('اسم الامتحان', 'Exam Title')}</th>
                        <th className="py-3 px-3 text-center">{tr('التاريخ', 'Date')}</th>
                        <th className="py-3 px-3 text-center">{tr('الدرجة', 'Score')}</th>
                        <th className="py-3 px-3 text-center">{tr('النسبة', 'Percentage')}</th>
                        <th className="py-3 px-3 text-center">{tr('التقدير', 'Grade')}</th>
                        <th className="py-3 px-3 text-center">{tr('النتيجة', 'Result')}</th>
                        <th className="py-3 px-3.5">{tr('ملاحظات الامتحان', 'Exam Notes')}</th>
                        <th className="py-3 px-3 text-center print:hidden">{tr('إثبات', 'Proof')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {sortedResults.map((r) => (
                        <tr
                          key={r.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white">
                            {r.examTitle}
                            {(r.isImprovement || (r.attemptNumber && r.attemptNumber > 1)) && (
                              <span className="ms-1.5 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px]">
                                {tr(`تحسين م${r.attemptNumber || 2}`, `Retake #${r.attemptNumber || 2}`)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                            {r.examDate}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-800 dark:text-slate-100">
                            {r.score}{' '}
                            <span className="text-slate-400 dark:text-slate-500 font-normal">
                              / {r.totalScore}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-amber-600 dark:text-amber-400">
                            {r.percentage}%
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              {r.gradeRating}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                r.passed
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50'
                                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50'
                              }`}
                            >
                              {r.passed ? tr('ناجح', 'Passed') : tr('راسب', 'Failed')}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-slate-500 dark:text-slate-400 text-[11px]">
                            {r.notes || '-'}
                          </td>
                          <td className="py-3 px-3 text-center print:hidden">
                            <div className="flex items-center justify-center">
                              <AttachmentThumbnail
                                attachment={r.attachment}
                                size="sm"
                                readOnly={true}
                                tooltipPrefix={`${tr('امتحان:', 'Exam:')} ${r.examTitle}`}
                                onClick={() => setInspectAttachmentResult(r)}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* STRUCTURES SECTION */}
          {showStructuresSection && (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-500" />
                  <span>
                    {reportScope === 'both'
                      ? tr('ثانياً: قسم الهياكل وإتقان الأسئلة', 'Section 2: Structures & Question Mastery')
                      : tr('قسم الهياكل وإتقان الأسئلة', 'Structures & Question Mastery')}
                  </span>
                </h4>
                <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {insights.structureMetrics.uniqueStructuresCount} {tr('هيكل', 'structures')}
                </span>
              </div>

              {/* Structures KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 dark:bg-slate-800/80 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 text-center">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    {tr('الهياكل المسجلة', 'Structures Count')}
                  </span>
                  <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                    {insights.structureMetrics.uniqueStructuresCount}
                  </span>
                </div>

                <div className="bg-indigo-500/10 dark:bg-indigo-500/15 p-3.5 rounded-2xl border border-indigo-500/20 text-center">
                  <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 block mb-1">
                    {tr('الأسئلة المحلولة', 'Solved Questions')}
                  </span>
                  <span className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono">
                    {insights.structureMetrics.solvedCount} / {insights.structureMetrics.totalQuestions}
                  </span>
                </div>

                <div className="bg-amber-500/10 dark:bg-amber-500/15 p-3.5 rounded-2xl border border-amber-500/20 text-center">
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 block mb-1">
                    {tr('متوسط الإنجاز', 'Avg Completion')}
                  </span>
                  <span className="text-2xl font-black text-amber-600 dark:text-amber-400 font-mono">
                    {insights.structureMetrics.completionPercentage}%
                  </span>
                </div>

                <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 text-center">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block mb-1">
                    {tr('متوسط الصحة والإتقان', 'Avg Accuracy')}
                  </span>
                  <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    {insights.structureMetrics.avgAccuracyPercentage}%
                  </span>
                </div>
              </div>

              {structureChartData.length > 0 && (
                <DynamicGradesChart
                  data={structureChartData}
                  mode="percentage"
                  storageKey="mh_structure_modal_chart_type_v1"
                  title={tr(
                    'الرسم البياني لنسب صحة وإتقان الهياكل',
                    'Structures Accuracy & Completion Chart'
                  )}
                  subtitle={tr(
                    'مقارنة نسبة الإتقان في كل هيكل تدريبي',
                    'Accuracy comparison across recorded structures'
                  )}
                  height={210}
                />
              )}

              {latestStructureRecords.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 text-xs">
                  {tr(
                    'لم يتم تسجيل أي بيانات هياكل لهذا الطالب حتى الآن',
                    'No structures recorded for this student yet'
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {insights.structureMetrics.items.map((item) => {
                    const rec = latestStructureRecords.find(
                      (r) => r.structureId === item.structureId
                    );
                    const meta = structureMetaMap.get(item.structureId);
                    if (!rec) return null;
                    return (
                      <div
                        key={rec.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-black text-slate-900 dark:text-white text-sm">
                                {rec.structureTitle}
                              </span>
                              {item.isUrgentExam && item.daysUntilExam !== null && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-300">
                                  {tr(
                                    item.daysUntilExam === 0
                                      ? 'امتحان اليوم!'
                                      : `الامتحان خلال ${item.daysUntilExam} يوم`,
                                    item.daysUntilExam === 0
                                      ? 'Exam Today!'
                                      : `Exam in ${item.daysUntilExam}d`
                                  )}
                                </span>
                              )}
                              {item.attemptNumber > 1 && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                                  {tr(`محاولة ${item.attemptNumber}`, `Attempt ${item.attemptNumber}`)}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {translateGrade(rec.grade, lang)} • {translateTerm(rec.term, lang)} •{' '}
                              {translateTrack(rec.track, lang)} • {translateSubject(rec.subject, lang)}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 font-mono text-xs">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold">
                              {rec.solvedCount}/{rec.totalQuestions} ({rec.completionPercentage}%)
                            </span>
                            <span
                              className={`px-2.5 py-1 rounded-lg font-black ${
                                rec.overallAccuracyPercentage >= 85
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : rec.overallAccuracyPercentage >= 65
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                              }`}
                            >
                              {tr('صحة:', 'Acc:')} {rec.overallAccuracyPercentage}%
                            </span>
                          </div>
                        </div>

                        {/* Question Pills */}
                        <div className="flex flex-wrap gap-1.5 font-mono tabular-nums">
                          {Array.from(
                            {
                              length: Math.max(
                                1,
                                rec.totalQuestions || rec.questionScores?.length || 1
                              ),
                            },
                            (_, i) => i + 1
                          ).map((qNum) => {
                            const qs = (rec.questionScores || []).find(
                              (x) => x.questionNumber === qNum
                            );
                            const qTitle = meta?.questions?.find(
                              (x) => x.questionNumber === qNum
                            )?.title;
                            const solved = Boolean(qs && qs.solved);
                            const pct = solved ? Number(qs?.accuracyPercentage) || 0 : 0;
                            return (
                              <span
                                key={qNum}
                                title={qTitle || `${tr('سؤال', 'Question')} ${qNum}`}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                                  !solved
                                    ? 'bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                                    : pct >= 85
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                    : pct >= 70
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                }`}
                              >
                                {tr('س', 'Q')}
                                {qNum}: {solved ? `${pct}%` : tr('لم يُحل', 'Open')}
                              </span>
                            );
                          })}
                        </div>

                        {(item.weakQuestions.length > 0 || item.missingQuestions.length > 0) && (
                          <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                            {item.weakQuestions.length > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 font-bold">
                                ⚠ {tr('يحتاج مراجعة (<70%):', 'Needs review (<70%):')}{' '}
                                {item.weakQuestions
                                  .map((w) => `${tr('س', 'Q')}${w.qNum} (${w.pct}%)`)
                                  .join('، ')}
                              </span>
                            )}
                            {item.missingQuestions.length > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-bold">
                                📌 {tr('متبقي بدون حل:', 'Remaining unsolved:')}{' '}
                                {item.missingQuestions
                                  .slice(0, 8)
                                  .map((q) => `${tr('س', 'Q')}${q}`)
                                  .join('، ')}
                                {item.missingQuestions.length > 8
                                  ? ` (+${item.missingQuestions.length - 8})`
                                  : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="shrink-0 p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-safe print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportSelectedExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 dark:bg-emerald-500 dark:hover:bg-emerald-400 border border-emerald-500 rounded-xl transition-all cursor-pointer shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>
                {tr(`تصدير Excel (${scopeLabel})`, `Export Excel (${scopeLabel})`)}
              </span>
            </button>

            {/* Quick Excel Mobile / Desktop & Chart Toggles */}
            <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px]">
              <button
                type="button"
                onClick={() => setExcelLayoutMode('mobile')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                  excelLayoutMode === 'mobile'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title={tr('مقاس متناسق مع شاشة الهاتف', 'Compact mobile-friendly layout')}
              >
                <Smartphone className="w-3 h-3" />
                <span>{tr('وضع الهاتف', 'Mobile')}</span>
              </button>
              <button
                type="button"
                onClick={() => setExcelLayoutMode('desktop')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                  excelLayoutMode === 'desktop'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title={tr('مقاس واسع للكمبيوتر', 'Wide desktop layout')}
              >
                <Monitor className="w-3 h-3" />
                <span>{tr('كمبيوتر', 'Desktop')}</span>
              </button>
              <button
                type="button"
                onClick={() => setExcelIncludeChart(!excelIncludeChart)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                  excelIncludeChart
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title={tr(
                  'تضمين الرسم البياني للدرجات في شيت الإكسيل',
                  'Include grade chart in Excel sheet'
                )}
              >
                <BarChart3 className="w-3 h-3" />
                <span>
                  {excelIncludeChart ? tr('بالمخطط ✔', 'With Chart ✔') : tr('بدون مخطط', 'No Chart')}
                </span>
              </button>
            </div>

            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              {tr('طباعة / PDF', 'Print / PDF')}
            </button>

            <button
              type="button"
              onClick={handleToggleLogo}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                showLogo
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                  : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>
                {showLogo
                  ? tr('🖼️ اللوجو مفعّل ✔', '🖼️ Logo Included ✔')
                  : tr('🖼️ بدون لوجو', '🖼️ Without Logo')}
              </span>
            </button>
          </div>

          <button
            onClick={onClose}
            className="px-5 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            {tr('إغلاق', 'Close')}
          </button>
        </div>
      </div>

      {inspectAttachmentResult && (
        <AttachmentModal
          isOpen={!!inspectAttachmentResult}
          readOnly={true}
          title={tr('معاينة إثبات ومرفق مصداقية الامتحان', 'Preview Exam Verification Attachment')}
          subtitle={`${tr('طالب:', 'Student:')} ${student.name} | ${tr('امتحان:', 'Exam:')} ${
            inspectAttachmentResult.examTitle
          } | ${tr('الدرجة:', 'Score:')} ${inspectAttachmentResult.score}/${
            inspectAttachmentResult.totalScore
          }`}
          attachment={inspectAttachmentResult.attachment || null}
          onClose={() => setInspectAttachmentResult(null)}
        />
      )}
    </div>
  );
};
