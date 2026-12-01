import * as XLSX from 'xlsx';
import {
  Student,
  Exam,
  ExamResult,
  StudentStats,
  TeacherSettings,
  ExamStructure,
  StudentStructureProgress,
  OvertimeEntry,
  OvertimeMonthlyConfig,
  TeacherTask,
  TeacherNote,
  TeacherTaskCategory,
  TeacherTaskPriority,
} from '../types';
import { calculateStudentStats } from './grading';
import { getEffectiveEnrollmentStatus, ENROLLMENT_STATUS_META, getEffectiveEnrollmentNote } from './studentStatus';
import {
  StructureStatusFilter,
  getEffectiveStructureStatus,
  getStructureStatusLabel,
  getStructureCompletionFilterLabel,
} from './structureStatus';

import {
  StudentReportScope,
  StudentDynamicInsights,
  generateStudentDynamicInsights,
  generateCohortReportInsights,
} from './academicInsights';

export type { StudentReportScope };

export interface ExcelLayoutAndChartOptions {
  includeChart?: boolean;       // تضمين الرسم البياني للدرجات في التقرير (افتراضي: true)
  layoutMode?: 'mobile' | 'desktop'; // وضع الهاتف المحمول (مدمج ومتناسق) أو الوضع المكتبي الواسع
  chartType?: 'bars_and_columns' | 'bars_only' | 'distribution' | 'both' | 'bars' | 'columns';
  includeLogoHeader?: boolean;  // إمكانية إضافة أو عدم إضافة ترويسة وهوية الشعار (افتراضي: true)
  reportScope?: StudentReportScope; // 'exams' | 'structures' | 'both'
}

const EXCEL_PREFS_KEY = 'mh_excel_export_config_v1';

export function getSavedExcelPreferences(): Required<ExcelLayoutAndChartOptions> {
  try {
    const raw = localStorage.getItem(EXCEL_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        includeChart: parsed.includeChart !== undefined ? Boolean(parsed.includeChart) : true,
        layoutMode: parsed.layoutMode === 'desktop' ? 'desktop' : 'mobile',
        chartType: parsed.chartType || 'bars_and_columns',
        includeLogoHeader: parsed.includeLogoHeader !== undefined ? Boolean(parsed.includeLogoHeader) : true,
        reportScope:
          parsed.reportScope === 'exams' || parsed.reportScope === 'structures' || parsed.reportScope === 'both'
            ? parsed.reportScope
            : 'both',
      };
    }
  } catch {
    // ignore
  }
  return {
    includeChart: true,
    layoutMode: 'mobile',
    chartType: 'bars_and_columns',
    includeLogoHeader: true,
    reportScope: 'both',
  };
}

export const loadExcelPreferences = getSavedExcelPreferences;

export function saveExcelPreferences(prefs: Partial<ExcelLayoutAndChartOptions>): void {
  try {
    const current = getSavedExcelPreferences();
    localStorage.setItem(EXCEL_PREFS_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {
    // ignore
  }
}

/**
 * توليد شريط بياني بصري متناسق مع شاشات الهاتف والكمبيوتر داخل خلية الإكسيل
 */
function buildVisualScoreBar(percentage: number, isMobile: boolean): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const totalSegments = isMobile ? 10 : 15;
  const filledCount = Math.round((clamped / 100) * totalSegments);
  const emptyCount = Math.max(0, totalSegments - filledCount);

  let fillChar = '🟩';
  if (clamped >= 90) fillChar = '🟩';
  else if (clamped >= 80) fillChar = '🟦';
  else if (clamped >= 70) fillChar = '🟨';
  else if (clamped >= 60) fillChar = '🟧';
  else fillChar = '🟥';

  const bar = fillChar.repeat(filledCount) + '⬜'.repeat(emptyCount);
  return `${bar} ${clamped}%`;
}

/**
 * تطبيق إعدادات الاتجاه من اليمين لليسار (RTL) وارتفاعات الصفوف والمسافات المريحة للقراءة على الهاتف
 */
function applyWorksheetFormatting(
  ws: XLSX.WorkSheet,
  totalRows: number,
  colWidths: number[],
  merges: XLSX.Range[] = [],
  isMobile: boolean = true
) {
  // تفعيل اتجاه الشيت من اليمين إلى اليسار (RTL)
  (ws as any)['!views'] = [{ rightToLeft: true, showGridLines: true }];

  // ضبط عرض الأعمدة مع مراعاة المساحات
  ws['!cols'] = colWidths.map((w) => ({ wch: w }));

  // ضبط ارتفاع الصفوف لإعطاء مساحات مريحة للعين خاصة على شاشة الهاتف
  const rowsConfig: Array<{ hpt: number }> = [];
  for (let r = 0; r < totalRows; r++) {
    if (r === 0) {
      rowsConfig.push({ hpt: isMobile ? 30 : 34 }); // العنوان الرئيسي
    } else {
      rowsConfig.push({ hpt: isMobile ? 23 : 25 }); // صفوف البيانات المريحة
    }
  }
  ws['!rows'] = rowsConfig;

  if (merges.length > 0) {
    ws['!merges'] = merges;
  }

  // إعدادات الصفحة للطباعة والمشاركة كـ PDF من الهاتف
  ws['!margins'] = {
    left: 0.4,
    right: 0.4,
    top: 0.5,
    bottom: 0.5,
    header: 0.3,
    footer: 0.3,
  };
}

/**
 * بناء قسم الرسم البياني للدرجات (أشرطة أفقية + أعمدة رأسية + توزيع تقديرات) لإدراجه في التقرير
 */
function buildStudentChartRows(
  results: ExamResult[],
  isMobile: boolean,
  chartType: 'bars_and_columns' | 'bars_only' | 'distribution' | 'both' | 'bars' | 'columns' = 'bars_and_columns'
): any[][] {
  if (results.length === 0) {
    return [
      ['📊 الرسم البياني لتطور الدرجات', 'لا توجد امتحانات مسجلة بعد لرسم المخطط البياني'],
      [''],
    ];
  }

  const sorted = [...results].sort(
    (a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime()
  );

  const rows: any[][] = [];

  // 1. مخطط الأشرطة البيانية لتطور درجات الامتحانات
  rows.push(['📊 أولاً: الرسم البياني لتطور درجات الامتحانات عبر الزمن', '', '', '']);
  rows.push([
    'الامتحان والتاريخ',
    'الدرجة',
    'المؤشر البياني للنسبة المئوية (0% ⟵ 100%)',
    'التقدير واتجاه الأداء',
  ]);

  sorted.forEach((r, idx) => {
    const prev = idx > 0 ? sorted[idx - 1].percentage : null;
    let trendLabel = '⏺ بداية الرصد';
    if (prev !== null) {
      const diff = r.percentage - prev;
      if (diff > 2) trendLabel = `▲ تحسن (+${diff}%)`;
      else if (diff < -2) trendLabel = `▼ تراجع (${diff}%)`;
      else trendLabel = '▬ مستوى مستقر';
    }

    rows.push([
      `${r.examTitle} (${r.examDate ? r.examDate.slice(5) : '-'})`,
      `${r.score} / ${r.totalScore}`,
      buildVisualScoreBar(r.percentage, isMobile),
      `${r.gradeRating} | ${trendLabel}`,
    ]);
  });

  rows.push(['']);

  // 2. مخطط الأعمدة الرأسي داخل الشيت (إذا تم اختيار أعمدة وكان عدد الامتحانات مناسباً لعرض الشاشة)
  if ((chartType === 'bars_and_columns' || chartType === 'both' || chartType === 'columns') && sorted.length >= 2) {
    const maxCols = isMobile ? Math.min(sorted.length, 5) : Math.min(sorted.length, 8);
    const chartExams = sorted.slice(-maxCols);

    rows.push(['📈 ثانياً: مخطط الأعمدة الرأسي لآخر الامتحانات', '', '', '']);
    const levels = [100, 80, 60, 40, 20];
    levels.forEach((lvl) => {
      const lvlRow: any[] = [`مستوى ${lvl}%`];
      chartExams.forEach((ex) => {
        if (ex.percentage >= lvl) {
          lvlRow.push(ex.percentage >= 85 ? '   🟩🟩   ' : ex.percentage >= 65 ? '   🟦🟦   ' : '   🟨🟨   ');
        } else if (ex.percentage >= lvl - 10) {
          lvlRow.push('   ▄▄▄▄   ');
        } else {
          lvlRow.push('    ..    ');
        }
      });
      rows.push(lvlRow);
    });

    rows.push(['النسبة %', ...chartExams.map((e) => `${e.percentage}% (${e.score}/${e.totalScore})`)]);
    rows.push(['اسم الامتحان', ...chartExams.map((e) => e.examTitle)]);
    rows.push(['']);
  }

  // 3. جدول ومخطط التوزيع الدائري/النسبي للتقديرات
  const ratingCounts = [
    { label: 'ممتاز (90% فأعلى)', count: sorted.filter((r) => r.percentage >= 90).length, icon: '🟩' },
    { label: 'جيد جداً (80% - 89%)', count: sorted.filter((r) => r.percentage >= 80 && r.percentage < 90).length, icon: '🟦' },
    { label: 'جيد (70% - 79%)', count: sorted.filter((r) => r.percentage >= 70 && r.percentage < 80).length, icon: '🟨' },
    { label: 'مقبول (60% - 69%)', count: sorted.filter((r) => r.percentage >= 60 && r.percentage < 70).length, icon: '🟧' },
    { label: 'يحتاج تحسين (<60%)', count: sorted.filter((r) => r.percentage < 60).length, icon: '🟥' },
  ];

  rows.push(['🍩 ثالثاً: توزيع التقديرات ونسب السيطرة الأكاديمية', '', '', '']);
  rows.push(['الفئة والتقدير', 'عدد الامتحانات', 'التمثيل البياني للحصة النسبية', 'النسبة من إجمالي الامتحانات']);

  ratingCounts.forEach((band) => {
    const sharePercent = sorted.length > 0 ? Math.round((band.count / sorted.length) * 100) : 0;
    const blocks = Math.round((sharePercent / 100) * 10);
    const visualShare = band.icon.repeat(blocks) + '⬜'.repeat(Math.max(0, 10 - blocks));
    rows.push([
      band.label,
      `${band.count} امتحان`,
      `${visualShare} ${sharePercent}%`,
      sharePercent > 0 ? `${sharePercent}% من النتائج` : 'لا يوجد',
    ]);
  });

  rows.push(['']);
  return rows;
}

/**
 * تصدير التقرير الأكاديمي لطالب واحد مع دعم كامل للرسم البياني وتنسيق الهاتف المحمول أو الكمبيوتر
 */
export function exportSingleStudentAcademicReport(
  student: Student,
  results: ExamResult[],
  stats: StudentStats,
  customOptions?: ExcelLayoutAndChartOptions
) {
  const prefs = { ...getSavedExcelPreferences(), ...customOptions };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;

  const wb = XLSX.utils.book_new();
  const statusId = getEffectiveEnrollmentStatus(student);
  const statusLabel = ENROLLMENT_STATUS_META[statusId]?.label || 'ملف فعال';
  const statusNote = getEffectiveEnrollmentNote(student);

  const sortedResults = [...results].sort(
    (a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime()
  );

  const insights = generateStudentDynamicInsights({
    student,
    results: sortedResults,
    scope: 'exams',
    lang: 'ar',
  });

  if (isMobile) {
    // ═══════════════════════════════════════════════════════════════════
    // وضع الهاتف المحمول (4 أعمدة متناسقة جداً لا تحتاج لتمرير أفقي)
    // ═══════════════════════════════════════════════════════════════════
    const mainReportTitle = prefs.includeLogoHeader !== false
      ? '📋 تقرير الأداء الأكاديمي للطالب - سجلات مستر محمد هشام (شعار الهوية المعتمد)'
      : '📋 تقرير الأداء الأكاديمي للطالب';

    const sheetRows: any[][] = [
      [mainReportTitle, '', '', ''],
      ['تاريخ الاستخراج:', new Date().toLocaleDateString('ar-EG'), 'وضع العرض:', '📱 متوافق مع الهاتف والطباعة'],
      [''],
      ['👤 أولاً: البيانات الأساسية للطالب', '', '', ''],
      ['اسم الطالب:', student.name, 'كود الطالب:', student.studentId],
      ['الصف الدراسي:', student.grade, 'المسار / الفصل:', `${student.track || 'عام'} - ${student.term || 'الفصل الأول'}`],
      ['المادة الدراسية:', student.subject || 'عام', 'المجموعة:', student.group || '-'],
      ['حالة ملف الطالب:', statusLabel, 'ملاحظة الحالة:', statusNote || 'منتظم'],
      [''],
      ['📈 ثانياً: ملخص المؤشرات الأكاديمية', '', '', ''],
      ['عدد الامتحانات:', `${stats.totalExams} امتحان`, 'المتوسط العام:', `${stats.averagePercentage}% (${stats.averageScore})`],
      ['أعلى نسبة محققة:', `${stats.highestPercentage}% (${stats.highestScore})`, 'نسبة النجاح:', `${stats.passRate}%`],
      ['التقييم العام:', `${stats.status} — ${insights.tierLabel}`, 'اتجاه المستوى:', stats.trend === 'improving' ? '📈 في تحسن مستمر' : stats.trend === 'declining' ? '📉 يحتاج متابعة' : '📊 مستوى ثابت'],
      [''],
      ['💡 ثالثاً: الإفادة التفصيلية وشرح الحالة لولي الأمر', '', '', ''],
      ['الخلاصة التنفيذية:', insights.headlineSummary, '', ''],
      ['شرح الحالة الأكاديمية:', insights.detailedStatusExplanation, '', ''],
      ['نقاط القوة والإنجاز:', insights.strengths.join(' • ') || '-', '', ''],
      ['نقاط تحتاج دعماً ومراجعة:', insights.improvementAreas.length > 0 ? insights.improvementAreas.join(' • ') : 'لا توجد نقاط تعثر حرجة حالياً', '', ''],
      ['توصيات لولي الأمر:', insights.parentGuidance.join(' • ') || '-', '', ''],
      [''],
    ];

    if (includeChart) {
      const chartRows = buildStudentChartRows(sortedResults, true, prefs.chartType);
      sheetRows.push(...chartRows);
    }

    sheetRows.push(['📝 سجل درجات الامتحانات التفصيلي', '', '', '']);
    sheetRows.push([
      'الامتحان والتاريخ',
      'الدرجة والنسبة %',
      'التقدير والنتيجة',
      'المؤشر البصري والملاحظات',
    ]);

    if (sortedResults.length === 0) {
      sheetRows.push(['لا توجد نتائج امتحانات مسجلة لهذا الطالب حتى الآن', '-', '-', '-']);
    } else {
      sortedResults.forEach((r) => {
        sheetRows.push([
          `${r.examTitle} (${r.examDate})`,
          `${r.score} / ${r.totalScore} (${r.percentage}%)`,
          `${r.gradeRating} - ${r.passed ? 'ناجح ✔' : 'راسب ✖'}`,
          `${buildVisualScoreBar(r.percentage, true)}${r.notes ? ` | ${r.notes}` : ''}`,
        ]);
      });
    }

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    applyWorksheetFormatting(
      ws,
      sheetRows.length,
      [30, 22, 30, 32],
      [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
        { s: { r: 3, c: 0 }, e: { r: 3, c: 3 } },
        { s: { r: 9, c: 0 }, e: { r: 9, c: 3 } },
        { s: { r: 14, c: 0 }, e: { r: 14, c: 3 } },
        { s: { r: 15, c: 1 }, e: { r: 15, c: 3 } },
        { s: { r: 16, c: 1 }, e: { r: 16, c: 3 } },
        { s: { r: 17, c: 1 }, e: { r: 17, c: 3 } },
        { s: { r: 18, c: 1 }, e: { r: 18, c: 3 } },
        { s: { r: 19, c: 1 }, e: { r: 19, c: 3 } },
      ],
      true
    );

    XLSX.utils.book_append_sheet(wb, ws, 'تقرير الطالب');
  } else {
    // ═══════════════════════════════════════════════════════════════════
    // الوضع المكتبي الواسع (8 أعمدة مفصلة للشاشات الكبيرة والطباعة)
    // ═══════════════════════════════════════════════════════════════════
    const mainDesktopTitle = prefs.includeLogoHeader !== false
      ? 'تقرير الأداء الأكاديمي الشامل للطالب - سجلات مستر محمد هشام (شعار الهوية المعتمد)'
      : 'تقرير الأداء الأكاديمي الشامل للطالب';

    const headerData: any[][] = [
      [mainDesktopTitle, '', '', '', '', '', '', ''],
      ['تاريخ استخراج التقرير:', new Date().toLocaleDateString('ar-EG'), 'حالة ملف الطالب:', statusLabel, 'كود الطالب:', student.studentId, '', ''],
      [''],
      ['بيانات الطالب الأساسية', '', '', '', '', '', '', ''],
      ['اسم الطالب:', student.name, 'الصف الدراسي:', student.grade, 'المادة الدراسية:', student.subject || 'عام', 'المجموعة:', student.group || '-'],
      [''],
      ['ملخص المؤشرات الأكاديمية', '', '', '', '', '', '', ''],
      ['إجمالي الامتحانات:', stats.totalExams, 'المتوسط العام:', `${stats.averagePercentage}%`, 'نسبة النجاح:', `${stats.passRate}%`, 'التقييم العام:', `${stats.status} (${insights.tierLabel})`],
      ['أعلى نسبة محققة:', `${stats.highestPercentage}% (${stats.highestScore})`, 'متوسط الدرجات:', stats.averageScore, 'ملاحظة الملف:', statusNote || '-', '', ''],
      ['الخلاصة التنفيذية:', insights.headlineSummary, '', '', '', '', '', ''],
      ['شرح الحالة الأكاديمية التفصيلي:', insights.detailedStatusExplanation, '', '', '', '', '', ''],
      ['أبرز نقاط القوة:', insights.strengths.join(' • ') || '-', '', '', '', '', '', ''],
      ['نقاط تحتاج دعماً ومراجعة:', insights.improvementAreas.length > 0 ? insights.improvementAreas.join(' • ') : 'لا توجد نقاط تعثر حرجة', '', '', '', '', '', ''],
      ['إفادة وتوصيات ولي الأمر:', insights.parentGuidance.join(' • ') || '-', '', '', '', '', '', ''],
      [''],
    ];

    if (includeChart) {
      headerData.push(...buildStudentChartRows(sortedResults, false, prefs.chartType));
    }

    headerData.push(['تفاصيل درجات الامتحانات على حدة', '', '', '', '', '', '', '']);

    const tableHeader = [
      'اسم الامتحان',
      'تاريخ الامتحان',
      'درجة الامتحان',
      'الدرجة الكلية',
      'النسبة المئوية %',
      'الرسم البياني للدرجة',
      'التقدير والنتيجة',
      'ملاحظات الامتحان',
    ];

    const examRows = sortedResults.map((r) => [
      r.examTitle,
      r.examDate,
      r.score,
      r.totalScore,
      `${r.percentage}%`,
      buildVisualScoreBar(r.percentage, false),
      `${r.gradeRating} (${r.passed ? 'ناجح' : 'راسب'})`,
      r.notes || '-',
    ]);

    const allRows = [...headerData, tableHeader, ...examRows];
    const wsReport = XLSX.utils.aoa_to_sheet(allRows);

    applyWorksheetFormatting(
      wsReport,
      allRows.length,
      [28, 16, 15, 15, 16, 28, 20, 32],
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }],
      false
    );

    XLSX.utils.book_append_sheet(wb, wsReport, 'التقرير الأكاديمي');
  }

  // إضافة شيت مستقل للرسم البياني التفصيلي عند تفعيل خيار الرسم البياني
  if (includeChart && sortedResults.length > 0) {
    const chartSheetRows = [
      [`📊 لوحة الرسم البياني وتطور الدرجات - الطالب: ${student.name}`, '', '', ''],
      [`الصف: ${student.grade} | المتوسط العام: ${stats.averagePercentage}% | عدد الامتحانات: ${stats.totalExams}`, '', '', ''],
      [''],
      ...buildStudentChartRows(sortedResults, isMobile, 'bars_and_columns'),
    ];
    const wsChart = XLSX.utils.aoa_to_sheet(chartSheetRows);
    applyWorksheetFormatting(
      wsChart,
      chartSheetRows.length,
      [28, 18, 32, 28],
      [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
      ],
      isMobile
    );
    XLSX.utils.book_append_sheet(wb, wsChart, 'الرسم البياني للدرجات');
  }

  const safeName = student.name.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
  XLSX.writeFile(wb, `التقرير_الأكاديمي_${safeName}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

/**
 * Backward-compatible single student export
 */
export function exportSingleStudentExcel(
  student: Student,
  results: ExamResult[],
  stats: StudentStats,
  options?: ExcelLayoutAndChartOptions
) {
  exportSingleStudentAcademicReport(student, results, stats, options);
}

export interface ExportFilterOptions extends ExcelLayoutAndChartOptions {
  startDate?: string;
  endDate?: string;
  grade?: string;
  subject?: string;
  group?: string;
  term?: string; // 'الكل' | 'الفصل الأول' | 'الفصل الثاني' | 'الفصل الثالث'
  enrollmentStatus?: string; // 'الكل' | 'active' | 'exclude_completed' | 'completed' | 'paused' | 'withdrawn'
  excludeCompletedFiles?: boolean; // استبعاد الطلبة منتهي الملف صراحة
  studentIds?: string[]; // تحديد طالب محدد أو قائمة طلاب محددين (بـ id)
  studentLimit?: number; // تحديد عدد معين من الطلاب للتصدير
  filterLabel?: string; // تسمية مخصصة لنطاق التقرير
}

/**
 * تصدير التقارير الأكاديمية المخصصة مع الرسم البياني ومراعاة مقاسات الشيت والهاتف
 */
export function exportCustomAcademicExcel(
  students: Student[],
  exams: Exam[],
  allResults: ExamResult[],
  options: ExportFilterOptions = {},
  gradingScale?: TeacherSettings['gradingScale']
) {
  const prefs = { ...getSavedExcelPreferences(), ...options };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;

  const wb = XLSX.utils.book_new();

  // 1. Filter students
  let filteredStudents = [...students];
  if (options.grade && options.grade !== 'الكل') {
    filteredStudents = filteredStudents.filter((s) => s.grade === options.grade);
  }
  if (options.subject && options.subject !== 'الكل') {
    filteredStudents = filteredStudents.filter(
      (s) => s.subject === options.subject || (Array.isArray(s.subjects) && s.subjects.includes(options.subject!))
    );
  }
  if (options.group && options.group !== 'الكل') {
    filteredStudents = filteredStudents.filter((s) => s.group === options.group);
  }
  // فلترة حسب الفصل الدراسي (الترم)
  if (options.term && options.term !== 'الكل') {
    filteredStudents = filteredStudents.filter((s) => !s.term || s.term === options.term);
  }
  // فلترة حسب حالة ملف الطالب بالكورس
  if (options.enrollmentStatus && options.enrollmentStatus !== 'الكل') {
    if (options.enrollmentStatus === 'exclude_completed') {
      filteredStudents = filteredStudents.filter(
        (s) => getEffectiveEnrollmentStatus(s) !== 'completed'
      );
    } else {
      filteredStudents = filteredStudents.filter(
        (s) => getEffectiveEnrollmentStatus(s) === options.enrollmentStatus
      );
    }
  }
  if (options.excludeCompletedFiles) {
    filteredStudents = filteredStudents.filter(
      (s) => getEffectiveEnrollmentStatus(s) !== 'completed'
    );
  }
  // فلترة حسب طلاب محددين أو عدد معين من الطلاب
  if (options.studentIds && options.studentIds.length > 0) {
    const allowedIds = new Set(options.studentIds);
    filteredStudents = filteredStudents.filter((s) => allowedIds.has(s.id));
  }
  if (options.studentLimit && options.studentLimit > 0) {
    filteredStudents = filteredStudents.slice(0, options.studentLimit);
  }

  const validStudentIds = new Set(filteredStudents.map((s) => s.id));
  const examMap = new Map(exams.map((e) => [e.id, e]));

  // 2. Filter results by date, students & term
  let filteredResults = allResults.filter((r) => validStudentIds.has(r.studentDocId));
  if (options.startDate) {
    filteredResults = filteredResults.filter((r) => r.examDate >= options.startDate!);
  }
  if (options.endDate) {
    filteredResults = filteredResults.filter((r) => r.examDate <= options.endDate!);
  }
  // إذا تم تحديد فصل دراسي معين، عزل الامتحانات والنتائج التابعة لهذا الفصل فقط
  if (options.term && options.term !== 'الكل') {
    filteredResults = filteredResults.filter((r) => {
      const exam = examMap.get(r.examId);
      if (exam && exam.term) {
        return exam.term === options.term;
      }
      return true;
    });
  }

  const periodLabel =
    options.startDate || options.endDate
      ? `الفترة: ${options.startDate || 'البداية'} إلى ${options.endDate || 'الآن'}`
      : 'كافة الفترات';

  const termLabel = options.term && options.term !== 'الكل' ? options.term : 'كافة الفصول';
  const statusLabel =
    options.enrollmentStatus === 'exclude_completed' || options.excludeCompletedFiles
      ? 'الطلاب الفعالين (استبعاد منتهي الكورس)'
      : options.enrollmentStatus && options.enrollmentStatus !== 'الكل'
      ? ENROLLMENT_STATUS_META[options.enrollmentStatus as any]?.label || options.enrollmentStatus
      : 'كافة الحالات';

  // --- SHEET 1: ملخص أداء الطلاب والرسم البياني العام ---
  const customReportTitle = prefs.includeLogoHeader !== false
    ? '📊 تقرير الأداء الأكاديمي الشامل للطلاب - Mr Mohammed Hesham (شعار الهوية المعتمد)'
    : '📊 تقرير الأداء الأكاديمي الشامل للطلاب';

  const studentScopeLabel =
    options.studentIds && options.studentIds.length === 1 && filteredStudents[0]
      ? `طالب محدد: ${filteredStudents[0].name}`
      : options.studentIds && options.studentIds.length > 1
      ? `${filteredStudents.length} طلاب محددين`
      : options.studentLimit && options.studentLimit > 0
      ? `أول ${filteredStudents.length} طالب`
      : `كل المطابقين (${filteredStudents.length} طالب)`;

  const cohortInsight = generateCohortReportInsights({
    mode: options.grade && options.grade !== 'الكل' ? 'by_grade' : options.group && options.group !== 'الكل' ? 'by_group' : 'all_students',
    contextLabel:
      options.grade && options.grade !== 'الكل'
        ? options.grade
        : options.group && options.group !== 'الكل'
        ? options.group
        : undefined,
    students: filteredStudents,
    results: filteredResults,
    gradingScale,
    lang: 'ar',
  });

  const filterSummary: any[][] = [
    [customReportTitle, '', '', '', '', ''],
    ['تاريخ الاستخراج:', new Date().toLocaleDateString('ar-EG'), 'نطاق التقرير:', options.filterLabel || periodLabel, 'وضع التنسيق:', isMobile ? '📱 وضع الهاتف المدمج' : '💻 الوضع المكتبي'],
    ['الصف المحدد:', options.grade || 'كافة الصفوف', 'المادة المحددة:', options.subject || 'كافة المواد', 'الفصل الدراسي (الترم):', termLabel],
    ['حالة ملفات الطلاب:', statusLabel, 'نطاق الطلاب:', studentScopeLabel, 'عدد النتائج:', `${filteredResults.length} نتيجة`],
    ['💡 الإفادة العامة وشرح الحالة:', cohortInsight.headline, '', '', '', ''],
    ['تحليل الوضع العام للدفعة:', cohortInsight.statusExplanation, '', '', '', ''],
    ...(cohortInsight.recommendations.length > 0
      ? [['توصيات المتابعة:', cohortInsight.recommendations.join(' • '), '', '', '', '']]
      : []),
    [''],
  ];

  const summaryHeader = isMobile
    ? [
        'م',
        'اسم الطالب والصف',
        'حالة الملف',
        'الامتحانات والمتوسط %',
        'الرسم البياني للمستوى العام',
        'الإفادة الديناميكية وشرح الحالة',
      ]
    : [
        'م',
        'اسم الطالب',
        'الصف الدراسي',
        'حالة الملف بالكورس',
        'عدد الامتحانات',
        'المتوسط العام %',
        'الرسم البياني للمتوسط',
        'نسبة النجاح %',
        'التقييم العام',
        'الإفادة الديناميكية وشرح الحالة والتوصية',
      ];

  const summaryRows = filteredStudents.map((st, idx) => {
    const stResults = filteredResults.filter((r) => r.studentDocId === st.id);
    const stats = calculateStudentStats(stResults, gradingScale);
    const stStatus = ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(st)]?.shortLabel || 'فعال';
    const stInsight = generateStudentDynamicInsights({
      student: st,
      results: stResults,
      gradingScale,
      scope: 'exams',
      lang: 'ar',
    });

    if (isMobile) {
      return [
        idx + 1,
        `${st.name} (${st.grade})`,
        stStatus,
        `${stats.totalExams} امتحانات | ${stats.averagePercentage}%`,
        stats.totalExams > 0 ? buildVisualScoreBar(stats.averagePercentage, true) : 'لا توجد امتحانات',
        stInsight.shortRowExplanation,
      ];
    }

    return [
      idx + 1,
      st.name,
      st.grade,
      stStatus,
      stats.totalExams,
      `${stats.averagePercentage}%`,
      stats.totalExams > 0 ? buildVisualScoreBar(stats.averagePercentage, false) : 'لا توجد امتحانات',
      `${stats.passRate}%`,
      `${stats.status} (${stInsight.tierLabel})`,
      stInsight.detailedStatusExplanation,
    ];
  });

  const allSummaryRows = [...filterSummary, summaryHeader, ...summaryRows];
  const wsSummary = XLSX.utils.aoa_to_sheet(allSummaryRows);
  applyWorksheetFormatting(
    wsSummary,
    allSummaryRows.length,
    isMobile ? [5, 26, 14, 20, 26, 42] : [6, 25, 18, 16, 14, 16, 28, 14, 20, 56],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 4, c: 1 }, e: { r: 4, c: 5 } },
      { s: { r: 5, c: 1 }, e: { r: 5, c: 5 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsSummary, 'ملخص أداء الطلاب');

  // --- SHEET 2: تقارير الطلاب المفصلة مع الرسم البياني لكل طالب ---
  const detailedReportRows: any[][] = [
    ['📋 التقارير الأكاديمية المفصلة والرسوم البيانية للطلاب', '', '', ''],
    ['(مصممة بمساحات مريحة للقراءة على الهاتف والكمبيوتر شاملة الإفادة التفصيلية لولي الأمر)', '', '', ''],
    [''],
  ];

  filteredStudents.forEach((st, idx) => {
    const stResults = filteredResults
      .filter((r) => r.studentDocId === st.id)
      .sort((a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime());
    const stats = calculateStudentStats(stResults, gradingScale);
    const stStatus = ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(st)]?.label || 'ملف فعال';
    const stInsight = generateStudentDynamicInsights({
      student: st,
      results: stResults,
      gradingScale,
      scope: 'exams',
      lang: 'ar',
    });

    detailedReportRows.push([
      `══════ [ ${idx + 1}. الطالب: ${st.name} ] ══════`,
      `الصف: ${st.grade}`,
      `حالة الملف: ${stStatus}`,
      `المتوسط: ${stats.averagePercentage}%`,
    ]);
    detailedReportRows.push([
      `عدد الامتحانات: ${stats.totalExams}`,
      `نسبة النجاح: ${stats.passRate}%`,
      `التقييم: ${stInsight.tierLabel}`,
      `المادة: ${st.subject || 'عام'}`,
    ]);
    detailedReportRows.push(['شرح الحالة الأكاديمية:', stInsight.detailedStatusExplanation, '', '']);
    if (stInsight.strengths.length > 0) {
      detailedReportRows.push(['نقاط القوة:', stInsight.strengths.join(' • '), '', '']);
    }
    if (stInsight.improvementAreas.length > 0) {
      detailedReportRows.push(['نقاط تحتاج متابعة:', stInsight.improvementAreas.join(' • '), '', '']);
    }
    detailedReportRows.push(['توصية ولي الأمر:', stInsight.parentGuidance.join(' • ') || '-', '', '']);

    if (includeChart && stResults.length > 0) {
      detailedReportRows.push([
        'الامتحان والتاريخ',
        'الدرجة والنسبة %',
        'الرسم البياني للدرجة (0% ⟵ 100%)',
        'التقدير والملاحظات',
      ]);
      stResults.forEach((r) => {
        detailedReportRows.push([
          `${r.examTitle} (${r.examDate})`,
          `${r.score} / ${r.totalScore} (${r.percentage}%)`,
          buildVisualScoreBar(r.percentage, isMobile),
          `${r.gradeRating} (${r.passed ? 'ناجح' : 'راسب'})${r.notes ? ` - ${r.notes}` : ''}`,
        ]);
      });
    } else if (stResults.length === 0) {
      detailedReportRows.push(['لا توجد امتحانات مسجلة لهذا الطالب خلال هذه الفترة', '-', '-', '-']);
    } else {
      detailedReportRows.push(['اسم الامتحان', 'التاريخ', 'الدرجة والنسبة', 'التقدير والملاحظات']);
      stResults.forEach((r) => {
        detailedReportRows.push([
          r.examTitle,
          r.examDate,
          `${r.score}/${r.totalScore} (${r.percentage}%)`,
          `${r.gradeRating} | ${r.notes || '-'}`,
        ]);
      });
    }

    detailedReportRows.push(['']);
  });

  const wsDetailed = XLSX.utils.aoa_to_sheet(detailedReportRows);
  applyWorksheetFormatting(
    wsDetailed,
    detailedReportRows.length,
    [30, 28, 30, 32],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsDetailed, 'تقارير الطلاب المفصلة');

  const gradeTag = options.grade && options.grade !== 'الكل' ? `_${options.grade.replace(/\s+/g, '_')}` : '';
  const subjTag = options.subject && options.subject !== 'الكل' ? `_${options.subject.replace(/\s+/g, '_')}` : '';
  const termTag = options.term && options.term !== 'الكل' ? `_${options.term.replace(/\s+/g, '_')}` : '';
  const statusTag =
    options.enrollmentStatus === 'exclude_completed' || options.excludeCompletedFiles
      ? '_الطلبة_الفعالين'
      : options.enrollmentStatus === 'completed'
      ? '_منتهي_الكورس'
      : options.enrollmentStatus === 'withdrawn'
      ? '_المنقطعين'
      : '';
  const dateTag =
    options.startDate || options.endDate
      ? `_من_${options.startDate || 'البداية'}_إلى_${options.endDate || 'الآن'}`
      : '';

  const countTag =
    options.studentIds && options.studentIds.length === 1 && filteredStudents[0]
      ? `_${filteredStudents[0].name.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_')}`
      : (options.studentIds && options.studentIds.length > 0) || (options.studentLimit && options.studentLimit > 0)
      ? `_${filteredStudents.length}_طالب`
      : '';

  const fileName = `تقارير_الطلاب_الأكاديمية${termTag}${statusTag}${gradeTag}${subjTag}${countTag}${dateTag}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

/**
 * تصدير قائمة خاصة بالطلبة الذين انتهى الكورس لهم مع إحصائياتهم والرسوم البيانية
 */
export function exportCompletedCourseStudentsExcel(
  students: Student[],
  allResults: ExamResult[],
  settings?: TeacherSettings,
  customOptions?: ExportFilterOptions
) {
  const prefs = { ...getSavedExcelPreferences(), ...customOptions };
  const completedStudents = students.filter(
    (s) => getEffectiveEnrollmentStatus(s) === 'completed'
  );
  exportCustomAcademicExcel(
    completedStudents.length > 0 ? completedStudents : students,
    [],
    allResults,
    {
      enrollmentStatus: completedStudents.length > 0 ? 'completed' : 'الكل',
      includeChart: prefs.includeChart,
      layoutMode: prefs.layoutMode,
      includeLogoHeader: prefs.includeLogoHeader,
      studentIds: customOptions?.studentIds,
      studentLimit: customOptions?.studentLimit,
    },
    settings?.gradingScale
  );
}

export const exportCompletedStudentsExcel = exportCompletedCourseStudentsExcel;

/**
 * Export all students comprehensive workbook with 4 sheets
 */
export function exportAllDataExcel(
  students: Student[],
  exams: Exam[],
  allResults: ExamResult[],
  settings?: TeacherSettings,
  customOptions?: ExportFilterOptions
) {
  const prefs = { ...getSavedExcelPreferences(), ...customOptions };
  const isMobile = prefs.layoutMode === 'mobile';
  const wb = XLSX.utils.book_new();

  let targetStudents = [...students];
  if (customOptions?.studentIds && customOptions.studentIds.length > 0) {
    const allowedIds = new Set(customOptions.studentIds);
    targetStudents = targetStudents.filter((s) => allowedIds.has(s.id));
  }
  if (customOptions?.studentLimit && customOptions.studentLimit > 0) {
    targetStudents = targetStudents.slice(0, customOptions.studentLimit);
  }
  const allowedStudentIdsSet = new Set(targetStudents.map((s) => s.id));
  const targetResults =
    (customOptions?.studentIds && customOptions.studentIds.length > 0) ||
    (customOptions?.studentLimit && customOptions.studentLimit > 0)
      ? allResults.filter((r) => allowedStudentIdsSet.has(r.studentDocId))
      : allResults;

  // Sheet 1: Students
  const studentsHeader = [
    'الرقم التعريفي ID',
    'اسم الطالب',
    'حالة ملف الطالب بالكورس',
    'ملاحظة حالة الملف',
    'الصف الدراسي',
    'المجموعة / الفصل',
    'المادة',
    'المدرسة',
    'هاتف الطالب',
    'هاتف ولي الأمر',
    'تاريخ التسجيل',
    'ملاحظات',
  ];
  const studentsRows = targetStudents.map((s) => {
    const stStatus = ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(s)]?.label || 'ملف فعال';
    const stNote = getEffectiveEnrollmentNote(s);
    return [
      s.studentId,
      s.name,
      stStatus,
      stNote || '-',
      s.grade,
      s.group,
      s.subject,
      s.school || '',
      s.phone || '',
      s.parentPhone || '',
      s.createdAt ? new Date(s.createdAt).toLocaleDateString('ar-EG') : '',
      s.notes || '',
    ];
  });
  const wsStudents = XLSX.utils.aoa_to_sheet([studentsHeader, ...studentsRows]);
  applyWorksheetFormatting(
    wsStudents,
    studentsRows.length + 1,
    [15, 25, 22, 24, 20, 16, 16, 20, 16, 16, 16, 30],
    [],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsStudents, 'قائمة الطلاب وحالاتهم');

  // Sheet 2: Exam Results with Visual Bars
  const resultsHeader = [
    'اسم الطالب',
    'معرف الطالب',
    'اسم الامتحان',
    'تاريخ الامتحان',
    'الدرجة',
    'الدرجة الكلية',
    'النسبة المئوية',
    'المؤشر البياني للدرجة',
    'التقدير',
    'الحالة',
    'ملاحظات',
  ];
  const resultsRows = targetResults.map((r) => {
    const st = targetStudents.find((s) => s.id === r.studentDocId) || students.find((s) => s.id === r.studentDocId);
    return [
      r.studentName,
      st ? st.studentId : '',
      r.examTitle,
      r.examDate,
      r.score,
      r.totalScore,
      `${r.percentage}%`,
      buildVisualScoreBar(r.percentage, isMobile),
      r.gradeRating,
      r.passed ? 'ناجح' : 'راسب',
      r.notes || '',
    ];
  });
  const wsResults = XLSX.utils.aoa_to_sheet([resultsHeader, ...resultsRows]);
  applyWorksheetFormatting(
    wsResults,
    resultsRows.length + 1,
    [24, 14, 24, 15, 12, 12, 14, 28, 16, 12, 30],
    [],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsResults, 'نتائج الامتحانات والرسوم');

  // Sheet 3: Exams
  const examsHeader = [
    'اسم الامتحان',
    'المادة',
    'الصف الدراسي',
    'المجموعة',
    'تاريخ الامتحان',
    'نوع الامتحان',
    'الدرجة الكلية',
    'درجة النجاح',
    'ملاحظات',
  ];
  const examsRows = exams.map((e) => [
    e.title,
    e.subject,
    e.grade,
    e.group,
    e.date,
    e.type,
    e.totalScore,
    e.passScore,
    e.notes || '',
  ]);
  const wsExams = XLSX.utils.aoa_to_sheet([examsHeader, ...examsRows]);
  applyWorksheetFormatting(
    wsExams,
    examsRows.length + 1,
    [26, 16, 20, 16, 15, 15, 14, 14, 30],
    [],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsExams, 'الامتحانات');

  // Sheet 4: Statistics & Visual Chart with Dynamic Status Explanations
  const allDataCohort = generateCohortReportInsights({
    mode: 'all_students',
    students: targetStudents,
    results: targetResults,
    gradingScale: settings?.gradingScale,
    lang: 'ar',
  });

  const statsBannerRows: any[][] = [
    ['💡 الإفادة العامة وشرح الحالة لكافة السجلات:', allDataCohort.headline, '', '', '', '', '', '', '', ''],
    ['تحليل الحالة التفصيلي للدفعة:', allDataCohort.statusExplanation, '', '', '', '', '', '', '', ''],
    [''],
  ];

  const statsHeader = [
    'اسم الطالب',
    'حالة الملف بالكورس',
    'الصف',
    'عدد الامتحانات',
    'متوسط النسبة %',
    'الرسم البياني للمستوى العام',
    'أعلى نسبة %',
    'نسبة النجاح %',
    'الحالة العامة',
    'الإفادة الديناميكية وشرح حالة الطالب',
  ];
  const statsRows = targetStudents.map((s) => {
    const stResults = targetResults.filter((r) => r.studentDocId === s.id);
    const stats = calculateStudentStats(stResults, settings?.gradingScale);
    const stStatus = ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(s)]?.shortLabel || 'فعال';
    const stInsight = generateStudentDynamicInsights({
      student: s,
      results: stResults,
      gradingScale: settings?.gradingScale,
      scope: 'exams',
      lang: 'ar',
    });
    return [
      s.name,
      stStatus,
      s.grade,
      stats.totalExams,
      `${stats.averagePercentage}%`,
      stats.totalExams > 0 ? buildVisualScoreBar(stats.averagePercentage, isMobile) : 'بدون امتحانات',
      `${stats.highestPercentage}%`,
      `${stats.passRate}%`,
      `${stats.status} (${stInsight.tierLabel})`,
      stInsight.shortRowExplanation,
    ];
  });
  const allStatsSheetRows = [...statsBannerRows, statsHeader, ...statsRows];
  const wsStats = XLSX.utils.aoa_to_sheet(allStatsSheetRows);
  applyWorksheetFormatting(
    wsStats,
    allStatsSheetRows.length,
    [25, 16, 20, 14, 15, 28, 14, 14, 20, 48],
    [
      { s: { r: 0, c: 1 }, e: { r: 0, c: 9 } },
      { s: { r: 1, c: 1 }, e: { r: 1, c: 9 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsStats, 'الإحصائيات والرسوم البيانية');

  XLSX.writeFile(wb, `سجلات_مستر_محمد_هشام_الشاملة_${new Date().toISOString().split('T')[0]}.xlsx`);
}

/**
 * تصدير نتائج امتحان معين مع الرسم البياني لتوزيع الدرجات وتنسيق الهاتف
 */
export function exportExamResultsExcel(
  exam: Exam,
  results: ExamResult[],
  students: Student[],
  customOptions?: ExportFilterOptions
) {
  const prefs = { ...getSavedExcelPreferences(), ...customOptions };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;

  let filteredResults = [...results];
  if (customOptions?.studentIds && customOptions.studentIds.length > 0) {
    const allowedIds = new Set(customOptions.studentIds);
    filteredResults = filteredResults.filter((r) => allowedIds.has(r.studentDocId));
  }
  if (customOptions?.studentLimit && customOptions.studentLimit > 0) {
    const keptStudentIds = new Set<string>();
    filteredResults.forEach((r) => {
      if (keptStudentIds.size < customOptions.studentLimit!) {
        keptStudentIds.add(r.studentDocId);
      }
    });
    filteredResults = filteredResults.filter((r) => keptStudentIds.has(r.studentDocId));
  }

  const wb = XLSX.utils.book_new();
  const examInsight = generateCohortReportInsights({
    mode: 'single_exam',
    targetExam: exam,
    results: filteredResults,
    students,
    lang: 'ar',
  });
  const examAvgPct =
    filteredResults.length > 0
      ? Math.round(filteredResults.reduce((a, b) => a + b.percentage, 0) / filteredResults.length)
      : 0;

  const examInfo: any[][] = [
    [`📊 تقرير نتائج امتحان: ${exam.title} - سجلات مستر محمد هشام`, '', '', ''],
    ['المادة:', exam.subject, 'الصف الدراسي:', exam.grade],
    ['التاريخ:', exam.date, 'الدرجة الكلية / النجاح:', `${exam.totalScore} (النجاح من ${exam.passScore})`],
    ['عدد النتائج المصدرة:', `${filteredResults.length} نتيجة`, 'المتوسط ونسبة النجاح:', filteredResults.length > 0 ? `${examAvgPct}% متوسط | ${Math.round((filteredResults.filter((r) => r.passed).length / filteredResults.length) * 100)}% نجاح` : '0%'],
    ['💡 الإفادة التحليلية للامتحان:', examInsight.headline, '', ''],
    ['شرح الحالة العامة للنتائج:', examInsight.statusExplanation, '', ''],
    ...(examInsight.recommendations.length > 0
      ? [['توصية المتابعة:', examInsight.recommendations.join(' • '), '', '']]
      : []),
    [''],
  ];

  if (includeChart && filteredResults.length > 0) {
    const bands = [
      { label: 'ممتاز (90% - 100%)', count: filteredResults.filter((r) => r.percentage >= 90).length, icon: '🟩' },
      { label: 'جيد جداً (80% - 89%)', count: filteredResults.filter((r) => r.percentage >= 80 && r.percentage < 90).length, icon: '🟦' },
      { label: 'جيد (70% - 79%)', count: filteredResults.filter((r) => r.percentage >= 70 && r.percentage < 80).length, icon: '🟨' },
      { label: 'مقبول (60% - 69%)', count: filteredResults.filter((r) => r.percentage >= 60 && r.percentage < 70).length, icon: '🟧' },
      { label: 'يحتاج تحسين (<60%)', count: filteredResults.filter((r) => r.percentage < 60).length, icon: '🟥' },
    ];

    examInfo.push(['📈 الرسم البياني لتوزيع شرائح درجات الطلاب في الامتحان', '', '', '']);
    examInfo.push(['شريحة التقدير', 'عدد الطلاب', 'المخطط البياني للتوزيع', 'النسبة المئوية من الطلاب']);

    bands.forEach((b) => {
      const pct = Math.round((b.count / filteredResults.length) * 100);
      const blocks = Math.round((pct / 100) * 10);
      examInfo.push([
        b.label,
        `${b.count} طالب`,
        `${b.icon.repeat(blocks)}${'⬜'.repeat(Math.max(0, 10 - blocks))} ${pct}%`,
        `${pct}%`,
      ]);
    });
    examInfo.push(['']);
  }

  const tableHeader = isMobile
    ? ['م', 'اسم الطالب', 'الدرجة والنسبة %', 'التحليل والرسم البياني']
    : [
        'م',
        'اسم الطالب',
        'الرقم التعريفي ID',
        'نوع المحاولة / التحسين',
        'الدرجة',
        'الدرجة الكلية',
        'النسبة المئوية',
        'الرسم البياني للدرجة',
        'التقدير والحالة',
        'الإفادة وشرح حالة الطالب',
      ];

  const tableRows = filteredResults.map((r, idx) => {
    const student = students.find((s) => s.id === r.studentDocId);
    const attemptText =
      r.attemptLabel || (r.isImprovement ? `تحسين (محاولة ${r.attemptNumber || 2})` : 'المحاولة الأساسية');
    const diffFromAvg = Math.round(r.percentage - examAvgPct);
    const dynamicRowStatus = r.passed
      ? r.percentage >= 90
        ? `أداء متفوق (${diffFromAvg >= 0 ? `+${diffFromAvg}%` : `${diffFromAvg}%`} عن المتوسط)`
        : `اجتاز الامتحان بنجاح (${diffFromAvg >= 0 ? `فوق المتوسط بـ +${diffFromAvg}%` : `أقل من المتوسط بـ ${Math.abs(diffFromAvg)}%`})`
      : `دون حد النجاح بـ ${Math.max(0, exam.passScore - r.score)} درجة — يحتاج مراجعة وتحسين`;
    const noteCell = r.notes ? `${dynamicRowStatus} | ملاحظة: ${r.notes}` : dynamicRowStatus;

    if (isMobile) {
      return [
        idx + 1,
        r.studentName,
        `${r.score} / ${r.totalScore} (${r.percentage}%)`,
        `${buildVisualScoreBar(r.percentage, true)} | ${r.gradeRating} — ${dynamicRowStatus}`,
      ];
    }

    return [
      idx + 1,
      r.studentName,
      student ? student.studentId : '-',
      attemptText,
      r.score,
      r.totalScore,
      `${r.percentage}%`,
      buildVisualScoreBar(r.percentage, false),
      `${r.gradeRating} (${r.passed ? 'ناجح' : 'راسب'})`,
      noteCell,
    ];
  });

  const allRows = [...examInfo, tableHeader, ...tableRows];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  applyWorksheetFormatting(
    ws,
    allRows.length,
    isMobile ? [6, 26, 20, 44] : [6, 25, 15, 20, 12, 12, 15, 28, 20, 44],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
      { s: { r: 4, c: 1 }, e: { r: 4, c: 3 } },
      { s: { r: 5, c: 1 }, e: { r: 5, c: 3 } },
    ],
    isMobile
  );

  XLSX.utils.book_append_sheet(wb, ws, 'نتائج الامتحان');

  const safeTitle = exam.title.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
  XLSX.writeFile(wb, `نتائج_امتحان_${safeTitle}_${exam.date}.xlsx`);
}

function getStructureAccuracyRating(percentage: number): string {
  if (percentage >= 90) return 'ممتاز (A+)';
  if (percentage >= 80) return 'جيد جداً (B)';
  if (percentage >= 70) return 'جيد (C)';
  if (percentage >= 60) return 'مقبول (D)';
  return 'يحتاج تحسين (F)';
}

function getStructurePerformanceNote(
  solvedCount: number,
  totalQuestions: number,
  overallAccuracy: number,
  notes?: string
): string {
  if (notes && notes.trim()) return notes.trim();
  if (solvedCount === 0) return 'لم يبدأ الطالب حل أسئلة هذا الهيكل بعد';
  if (overallAccuracy >= 90 && solvedCount >= totalQuestions) {
    return 'إتقان ممتاز وشامل لجميع أسئلة الهيكل';
  }
  if (overallAccuracy >= 80) {
    return solvedCount < totalQuestions
      ? `مستوى جيد جداً في الأسئلة المحلولة (${solvedCount}/${totalQuestions}) ويُنصح باستكمال الباقي`
      : 'مستوى جيد جداً في أسئلة الهيكل';
  }
  if (overallAccuracy >= 65) {
    return 'مستوى جيد ويُنصح بمراجعة الأسئلة التي تقل نسبتها عن 70%';
  }
  return 'يحتاج متابعة ومراجعة شاملة لأسئلة الهيكل';
}

/**
 * بناء قسم الرسم البياني للهياكل ونسب صحة كل سؤال (أشرطة أفقية + أعمدة رأسية + توزيع تقديرات)
 * بنفس تكنيك buildStudentChartRows للتقارير الأكاديمية
 */
function buildStructureChartRows(
  structures: ExamStructure[],
  progressRecords: StudentStructureProgress[],
  isMobile: boolean,
  chartType: 'bars_and_columns' | 'bars_only' | 'distribution' | 'both' | 'bars' | 'columns' = 'bars_and_columns'
): any[][] {
  if (progressRecords.length === 0) {
    return [
      ['📊 الرسم البياني للهياكل ونسب صحة الأسئلة', 'لا توجد سجلات طلاب مرصودة بعد لرسم المخطط البياني'],
      [''],
    ];
  }

  const rows: any[][] = [];
  const structMap = new Map(structures.map((s) => [s.id, s]));
  const involvedStructIds = Array.from(new Set(progressRecords.map((p) => p.structureId)));
  const activeStructures = involvedStructIds
    .map((id) => structMap.get(id))
    .filter((s): s is ExamStructure => Boolean(s));

  const fallbackStructs: ExamStructure[] =
    activeStructures.length > 0
      ? activeStructures
      : structures.length > 0
      ? structures
      : [];

  const isColumnsEnabled =
    chartType === 'bars_and_columns' || chartType === 'both' || chartType === 'columns';
  const showBars = chartType !== 'distribution';

  // تجميع بيانات كل سؤال لكل هيكل (اعتماد أحدث محاولة لكل طالب ولكل هيكل لمنع تكرار الحساب)
  const latestMap = new Map<string, StudentStructureProgress>();
  progressRecords.forEach((rec) => {
    const key = `${rec.structureId}__${rec.studentDocId}`;
    const existing = latestMap.get(key);
    const currAtt = rec.attemptNumber || 1;
    const prevAtt = existing?.attemptNumber || 1;
    if (
      !existing ||
      currAtt > prevAtt ||
      (currAtt === prevAtt &&
        new Date(rec.updatedAt || rec.date || 0).getTime() >=
          new Date(existing.updatedAt || existing.date || 0).getTime())
    ) {
      latestMap.set(key, rec);
    }
  });
  const effectiveProgressRecords = Array.from(latestMap.values());

  interface QuestionChartEntry {
    label: string;
    shortLabel: string;
    solvedInfo: string;
    avgAccuracy: number;
    rating: string;
  }

  const allQuestionEntries: QuestionChartEntry[] = [];
  const allSolvedQuestionAccuracies: number[] = [];

  effectiveProgressRecords.forEach((rec) => {
    (rec.questionScores || []).forEach((qs) => {
      if (qs.solved) {
        allSolvedQuestionAccuracies.push(Number(qs.accuracyPercentage) || 0);
      }
    });
  });

  if (fallbackStructs.length > 0) {
    fallbackStructs.forEach((struct) => {
      const structProgress = effectiveProgressRecords.filter((p) => p.structureId === struct.id);
      if (structProgress.length === 0) return;
      const qCount = Math.max(1, struct.totalQuestions || struct.questions?.length || 1);
      for (let q = 1; q <= qCount; q++) {
        const qItem = struct.questions?.find((item) => item.questionNumber === q);
        const solvedEntries = structProgress
          .map((p) => (p.questionScores || []).find((qs) => qs.questionNumber === q))
          .filter((qs): qs is NonNullable<typeof qs> => Boolean(qs && qs.solved));
        const avg =
          solvedEntries.length > 0
            ? Math.round(
                solvedEntries.reduce((acc, item) => acc + (Number(item.accuracyPercentage) || 0), 0) /
                  solvedEntries.length
              )
            : 0;
        allQuestionEntries.push({
          label: `${struct.title} — ${qItem?.title ? `س${q} (${qItem.title})` : `سؤال ${q}`}`,
          shortLabel: `س${q}`,
          solvedInfo: `${solvedEntries.length} / ${structProgress.length} طالب`,
          avgAccuracy: avg,
          rating: solvedEntries.length > 0 ? getStructureAccuracyRating(avg) : 'لم يُحل بعد',
        });
      }
    });
  } else {
    effectiveProgressRecords.forEach((rec) => {
      const qCount = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);
      for (let q = 1; q <= qCount; q++) {
        const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
        const acc = qs && qs.solved ? Number(qs.accuracyPercentage) || 0 : 0;
        allQuestionEntries.push({
          label: `${rec.structureTitle} — سؤال ${q}`,
          shortLabel: `س${q}`,
          solvedInfo: qs && qs.solved ? 'تم الحل' : 'لم يُحل',
          avgAccuracy: acc,
          rating: qs && qs.solved ? getStructureAccuracyRating(acc) : 'لم يُحل بعد',
        });
      }
    });
  }

  // 1. مخطط الأشرطة البيانية لمتوسط صحة كل سؤال أو لكل هيكل
  if (showBars) {
    rows.push(['📊 أولاً: الرسم البياني لنسب صحة أسئلة الهياكل', '', '', '']);
    rows.push([
      'الهيكل والسؤال',
      'نسبة الحل / الطلاب',
      'المؤشر البياني لنسبة الصحة (0% ⟵ 100%)',
      'التقدير ومستوى الإتقان',
    ]);

    if (allQuestionEntries.length === 0) {
      effectiveProgressRecords.forEach((rec) => {
        rows.push([
          `${rec.structureTitle} (${rec.studentName})`,
          `${rec.solvedCount} / ${rec.totalQuestions}`,
          buildVisualScoreBar(rec.overallAccuracyPercentage, isMobile),
          getStructureAccuracyRating(rec.overallAccuracyPercentage),
        ]);
      });
    } else {
      allQuestionEntries.forEach((entry) => {
        rows.push([
          entry.label,
          entry.solvedInfo,
          buildVisualScoreBar(entry.avgAccuracy, isMobile),
          `${entry.avgAccuracy}% | ${entry.rating}`,
        ]);
      });
    }
    rows.push(['']);
  }

  // 2. مخطط الأعمدة الرأسي داخل الشيت
  if (isColumnsEnabled && allQuestionEntries.length >= 2) {
    const maxCols = isMobile
      ? Math.min(allQuestionEntries.length, 5)
      : Math.min(allQuestionEntries.length, 8);
    const chartEntries = allQuestionEntries.slice(0, maxCols);

    rows.push(['📈 ثانياً: مخطط الأعمدة الرأسي لنسب صحة أسئلة الهياكل', '', '', '']);
    const levels = [100, 80, 60, 40, 20];
    levels.forEach((lvl) => {
      const lvlRow: any[] = [`مستوى ${lvl}%`];
      chartEntries.forEach((qEntry) => {
        if (qEntry.avgAccuracy >= lvl) {
          lvlRow.push(
            qEntry.avgAccuracy >= 85 ? '   🟩🟩   ' : qEntry.avgAccuracy >= 65 ? '   🟦🟦   ' : '   🟨🟨   '
          );
        } else if (qEntry.avgAccuracy >= lvl - 10) {
          lvlRow.push('   ▄▄▄▄   ');
        } else {
          lvlRow.push('    ..    ');
        }
      });
      rows.push(lvlRow);
    });

    rows.push(['متوسط الصحة %', ...chartEntries.map((e) => `${e.avgAccuracy}%`)]);
    rows.push(['رقم السؤال', ...chartEntries.map((e) => e.shortLabel)]);
    rows.push(['']);
  }

  // 3. جدول ومخطط التوزيع النسبي لإتقان الأسئلة المحلولة
  const samplePool =
    allSolvedQuestionAccuracies.length > 0
      ? allSolvedQuestionAccuracies
      : effectiveProgressRecords.map((p) => p.overallAccuracyPercentage);

  const ratingCounts = [
    { label: 'ممتاز (90% فأعلى)', count: samplePool.filter((v) => v >= 90).length, icon: '🟩' },
    { label: 'جيد جداً (80% - 89%)', count: samplePool.filter((v) => v >= 80 && v < 90).length, icon: '🟦' },
    { label: 'جيد (70% - 79%)', count: samplePool.filter((v) => v >= 70 && v < 80).length, icon: '🟨' },
    { label: 'مقبول (60% - 69%)', count: samplePool.filter((v) => v >= 60 && v < 70).length, icon: '🟧' },
    { label: 'يحتاج تحسين (<60%)', count: samplePool.filter((v) => v < 60).length, icon: '🟥' },
  ];

  rows.push(['🍩 ثالثاً: توزيع تقديرات ونسب إتقان الأسئلة في الهياكل', '', '', '']);
  rows.push(['الفئة والتقدير', 'عدد الأسئلة المحلولة', 'التمثيل البياني للحصة النسبية', 'النسبة من الإجمالي']);

  ratingCounts.forEach((band) => {
    const sharePercent = samplePool.length > 0 ? Math.round((band.count / samplePool.length) * 100) : 0;
    const blocks = Math.round((sharePercent / 100) * 10);
    const visualShare = band.icon.repeat(blocks) + '⬜'.repeat(Math.max(0, 10 - blocks));
    rows.push([
      band.label,
      `${band.count} سؤال`,
      `${visualShare} ${sharePercent}%`,
      sharePercent > 0 ? `${sharePercent}% من الإجابات` : 'لا يوجد',
    ]);
  });

  rows.push(['']);
  return rows;
}

/**
 * مساعد لتنسيق بيانات محاولة التحسين على مستوى الطالب والهيكل
 */
function formatStructureAttemptSummary(rec: StudentStructureProgress): string {
  const isImp = Boolean(rec.isImprovement || (rec.attemptNumber && rec.attemptNumber > 1));
  const baseLabel =
    rec.attemptLabel || (isImp ? `تحسين (محاولة ${rec.attemptNumber || 2})` : 'المحاولة الأساسية');
  const qImpCount = (rec.questionScores || []).filter(
    (qs) => qs.isImprovement || (qs.attemptNumber && qs.attemptNumber > 1)
  ).length;

  const parts = [baseLabel];
  if (isImp && rec.previousAccuracy !== undefined) {
    const diff = rec.overallAccuracyPercentage - rec.previousAccuracy;
    parts.push(`السابقة: ${rec.previousAccuracy}% (${diff >= 0 ? '+' : ''}${diff}%${diff > 0 ? ' ↑' : ''})`);
  }
  if (qImpCount > 0) {
    parts.push(`${qImpCount} سؤال محسّن`);
  }
  return parts.join(' | ');
}

/**
 * مساعد لتنسيق نسبة صحة السؤال الفردي مع علامة التحسين إن وجدت
 */
function formatQuestionScoreWithImprovement(
  qs: NonNullable<StudentStructureProgress['questionScores']>[number] | undefined
): string {
  if (!qs || !qs.solved) return 'غير محلول بعد';
  const pct = Number(qs.accuracyPercentage) || 0;
  const rating = getStructureAccuracyRating(pct);
  const isQImp = Boolean(qs.isImprovement || (qs.attemptNumber && qs.attemptNumber > 1));
  if (!isQImp) {
    return `${pct}% (${rating})`;
  }
  if (qs.previousAccuracy !== undefined) {
    const diff = pct - qs.previousAccuracy;
    const sign = diff > 0 ? `+${diff}% ↑` : `${diff}%`;
    return `${pct}% (تحسين م${qs.attemptNumber || 2} من ${qs.previousAccuracy}% ${sign}) — ${rating}`;
  }
  return `${pct}% (تحسين م${qs.attemptNumber || 2} ↑) — ${rating}`;
}

/**
 * تجميع أحدث محاولة لكل طالب ولكل هيكل لإحصائيات الإكسيل
 */
function getLatestStructureProgressRecords(
  records: StudentStructureProgress[]
): StudentStructureProgress[] {
  const map = new Map<string, StudentStructureProgress>();
  records.forEach((rec) => {
    const key = `${rec.structureId}__${rec.studentDocId}`;
    const existing = map.get(key);
    const currAtt = rec.attemptNumber || 1;
    const prevAtt = existing?.attemptNumber || 1;
    if (
      !existing ||
      currAtt > prevAtt ||
      (currAtt === prevAtt &&
        new Date(rec.updatedAt || rec.date || 0).getTime() >=
          new Date(existing.updatedAt || existing.date || 0).getTime())
    ) {
      map.set(key, rec);
    }
  });
  return Array.from(map.values());
}

/**
 * تصدير تقرير الهياكل لطالب واحد مع دعم كامل للرسم البياني وتنسيق الهاتف المحمول أو الكمبيوتر
 * بنفس تكنيك exportSingleStudentAcademicReport
 */
export function exportSingleStudentStructuresReport(
  student: Student,
  progressRecords: StudentStructureProgress[],
  structures: ExamStructure[] = [],
  customOptions?: ExcelLayoutAndChartOptions
) {
  const prefs = { ...getSavedExcelPreferences(), ...customOptions };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;

  const wb = XLSX.utils.book_new();
  const statusId = getEffectiveEnrollmentStatus(student);
  const statusLabel = ENROLLMENT_STATUS_META[statusId]?.label || 'ملف فعال';
  const statusNote = getEffectiveEnrollmentNote(student);
  const structMap = new Map(structures.map((s) => [s.id, s]));

  const sortedRecords = [...progressRecords].sort((a, b) => {
    if (a.structureId === b.structureId) {
      return (a.attemptNumber || 1) - (b.attemptNumber || 1);
    }
    return new Date(b.updatedAt || b.date || 0).getTime() - new Date(a.updatedAt || a.date || 0).getTime();
  });

  const latestRecords = getLatestStructureProgressRecords(sortedRecords);
  const totalStructuresCount = latestRecords.length;
  const totalQuestionsSum = latestRecords.reduce((acc, r) => acc + (r.totalQuestions || 0), 0);
  const totalSolvedSum = latestRecords.reduce((acc, r) => acc + (r.solvedCount || 0), 0);
  const avgCompletionPct =
    totalStructuresCount > 0
      ? Math.round(latestRecords.reduce((acc, r) => acc + (r.completionPercentage || 0), 0) / totalStructuresCount)
      : 0;
  const avgAccuracyPct =
    totalStructuresCount > 0
      ? Math.round(latestRecords.reduce((acc, r) => acc + (r.overallAccuracyPercentage || 0), 0) / totalStructuresCount)
      : 0;
  const overallRating = totalStructuresCount > 0 ? getStructureAccuracyRating(avgAccuracyPct) : 'لا توجد سجلات';

  const structInsights = generateStudentDynamicInsights({
    student,
    results: [],
    structureProgress: progressRecords,
    structures,
    scope: 'structures',
    lang: 'ar',
  });

  if (isMobile) {
    // ═══════════════════════════════════════════════════════════════════
    // وضع الهاتف المحمول (4 أعمدة متناسقة جداً لا تحتاج لتمرير أفقي)
    // ═══════════════════════════════════════════════════════════════════
    const mainReportTitle =
      prefs.includeLogoHeader !== false
        ? '📐 تقرير أداء الطالب في قسم الهياكل - سجلات مستر محمد هشام (شعار الهوية المعتمد)'
        : '📐 تقرير أداء الطالب في قسم الهياكل';

    const sheetRows: any[][] = [
      [mainReportTitle, '', '', ''],
      ['تاريخ الاستخراج:', new Date().toLocaleDateString('ar-EG'), 'وضع العرض:', '📱 متوافق مع الهاتف والطباعة'],
      [''],
      ['👤 أولاً: البيانات الأساسية للطالب', '', '', ''],
      ['اسم الطالب:', student.name, 'كود الطالب:', student.studentId],
      ['الصف الدراسي:', student.grade, 'المسار / الفصل:', `${student.track || 'عام'} - ${student.term || 'الفصل الأول'}`],
      ['المادة الدراسية:', student.subject || 'عام', 'المجموعة:', student.group || '-'],
      ['حالة ملف الطالب:', statusLabel, 'ملاحظة الحالة:', statusNote || 'منتظم'],
      [''],
      ['📐 ثانياً: ملخص مؤشرات الهياكل للطالب', '', '', ''],
      ['عدد الهياكل المسجلة:', `${totalStructuresCount} هيكل (${sortedRecords.length} سجل/محاولة)`, 'إجمالي الأسئلة المحلولة:', `${totalSolvedSum} / ${totalQuestionsSum} سؤال`],
      ['متوسط نسبة الإنجاز:', `${avgCompletionPct}%`, 'متوسط الصحة العامة:', `${avgAccuracyPct}%`],
      ['التقييم العام للهياكل:', `${overallRating} — ${structInsights.tierLabel}`, 'مستوى السيطرة:', buildVisualScoreBar(avgAccuracyPct, true)],
      [''],
      ['💡 ثالثاً: الإفادة التفصيلية وشرح الحالة لولي الأمر', '', '', ''],
      ['الخلاصة التنفيذية:', structInsights.headlineSummary, '', ''],
      ['شرح الحالة التفصيلي:', structInsights.detailedStatusExplanation, '', ''],
      ['نقاط القوة والإتقان:', structInsights.strengths.join(' • ') || '-', '', ''],
      ['نقاط تحتاج مراجعة:', structInsights.improvementAreas.length > 0 ? structInsights.improvementAreas.join(' • ') : 'تم إتقان الأسئلة بنسبة عالية', '', ''],
      ['توصيات لولي الأمر:', structInsights.parentGuidance.join(' • ') || '-', '', ''],
      [''],
    ];

    if (includeChart) {
      sheetRows.push(...buildStructureChartRows(structures, latestRecords, true, prefs.chartType));
    }

    sheetRows.push(['📝 تفاصيل الهياكل ونسبة صحة كل سؤال', '', '', '']);

    if (sortedRecords.length === 0) {
      sheetRows.push(['لا توجد هياكل مرصودة لهذا الطالب حتى الآن', '-', '-', '-']);
    } else {
      sortedRecords.forEach((rec, idx) => {
        const structMeta = structMap.get(rec.structureId);
        const attemptSummary = formatStructureAttemptSummary(rec);
        const missingList: string[] = [];
        const weakList: string[] = [];
        const qCount = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);
        for (let q = 1; q <= qCount; q++) {
          const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
          if (!qs || !qs.solved) missingList.push(`س${q}`);
          else if ((qs.accuracyPercentage || 0) < 70) weakList.push(`س${q} (${qs.accuracyPercentage}%)`);
        }
        const dynamicRecNote = rec.notes
          ? rec.notes
          : `${getStructurePerformanceNote(rec.solvedCount, rec.totalQuestions, rec.overallAccuracyPercentage)}${
              weakList.length > 0 ? ` | أسئلة أقل من 70%: ${weakList.join('، ')}` : ''
            }${missingList.length > 0 ? ` | أسئلة متبقية: ${missingList.join('، ')}` : ''}`;

        sheetRows.push([
          `══════ [ ${idx + 1}. الهيكل: ${rec.structureTitle} ] ══════`,
          attemptSummary,
          `${rec.grade} • ${rec.term} • ${rec.track}`,
          `المحلول: ${rec.solvedCount}/${rec.totalQuestions} (${rec.overallAccuracyPercentage}%)`,
        ]);
        sheetRows.push([
          'السؤال وعنوانه',
          'حالة الحل',
          'المؤشر البصري لصحة السؤال',
          'نسبة الصحة والتحسين',
        ]);

        for (let q = 1; q <= qCount; q++) {
          const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
          const qItem = structMeta?.questions?.find((item) => item.questionNumber === q);
          const qTitle = qItem?.title ? `س${q}: ${qItem.title}` : `السؤال ${q}`;
          const solved = Boolean(qs && qs.solved);
          const pct = solved ? Number(qs?.accuracyPercentage) || 0 : 0;
          const isQImp = Boolean(qs?.isImprovement || (qs?.attemptNumber && qs.attemptNumber > 1));
          sheetRows.push([
            isQImp ? `${qTitle} ✨ (محاولة ${qs?.attemptNumber || 2})` : qTitle,
            solved ? 'تم الحل ✔' : 'لم يُحل ✖',
            solved ? buildVisualScoreBar(pct, true) : '⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 0%',
            formatQuestionScoreWithImprovement(qs),
          ]);
        }
        sheetRows.push(['إفادة وملاحظات الهيكل:', dynamicRecNote, '', '']);
        sheetRows.push(['']);
      });
    }

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    applyWorksheetFormatting(
      ws,
      sheetRows.length,
      [30, 22, 30, 32],
      [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
        { s: { r: 3, c: 0 }, e: { r: 3, c: 3 } },
        { s: { r: 9, c: 0 }, e: { r: 9, c: 3 } },
        { s: { r: 14, c: 0 }, e: { r: 14, c: 3 } },
        { s: { r: 15, c: 1 }, e: { r: 15, c: 3 } },
        { s: { r: 16, c: 1 }, e: { r: 16, c: 3 } },
        { s: { r: 17, c: 1 }, e: { r: 17, c: 3 } },
        { s: { r: 18, c: 1 }, e: { r: 18, c: 3 } },
        { s: { r: 19, c: 1 }, e: { r: 19, c: 3 } },
      ],
      true
    );
    XLSX.utils.book_append_sheet(wb, ws, 'تقرير الهياكل');
  } else {
    // ═══════════════════════════════════════════════════════════════════
    // الوضع المكتبي الواسع (8 أعمدة مفصلة للشاشات الكبيرة والطباعة)
    // ═══════════════════════════════════════════════════════════════════
    const mainDesktopTitle =
      prefs.includeLogoHeader !== false
        ? 'تقرير الأداء الشامل للطالب في قسم الهياكل - سجلات مستر محمد هشام (شعار الهوية المعتمد)'
        : 'تقرير الأداء الشامل للطالب في قسم الهياكل';

    const headerData: any[][] = [
      [mainDesktopTitle, '', '', '', '', '', '', ''],
      ['تاريخ الاستخراج:', new Date().toLocaleDateString('ar-EG'), 'حالة ملف الطالب:', statusLabel, 'كود الطالب:', student.studentId, '', ''],
      [''],
      ['بيانات الطالب الأساسية', '', '', '', '', '', '', ''],
      ['اسم الطالب:', student.name, 'الصف الدراسي:', student.grade, 'المادة:', student.subject || 'عام', 'المجموعة:', student.group || '-'],
      [''],
      ['ملخص مؤشرات قسم الهياكل', '', '', '', '', '', '', ''],
      ['عدد الهياكل:', totalStructuresCount, 'الأسئلة المحلولة:', `${totalSolvedSum}/${totalQuestionsSum}`, 'متوسط الإنجاز:', `${avgCompletionPct}%`, 'متوسط الصحة:', `${avgAccuracyPct}%`],
      ['التقييم العام:', `${overallRating} (${structInsights.tierLabel})`, 'ملاحظة الملف:', statusNote || '-', '', '', '', ''],
      ['الخلاصة التنفيذية:', structInsights.headlineSummary, '', '', '', '', '', ''],
      ['شرح الحالة التفصيلي:', structInsights.detailedStatusExplanation, '', '', '', '', '', ''],
      ['أبرز نقاط القوة:', structInsights.strengths.join(' • ') || '-', '', '', '', '', '', ''],
      ['نقاط تحتاج مراجعة:', structInsights.improvementAreas.length > 0 ? structInsights.improvementAreas.join(' • ') : 'لا توجد فجوات حرجة', '', '', '', '', '', ''],
      ['توصيات لولي الأمر:', structInsights.parentGuidance.join(' • ') || '-', '', '', '', '', '', ''],
      [''],
    ];

    if (includeChart) {
      headerData.push(...buildStructureChartRows(structures, latestRecords, false, prefs.chartType));
    }

    headerData.push(['تفاصيل الهياكل ونسبة صحة كل سؤال على حدة', '', '', '', '', '', '', '']);
    const tableHeader = [
      'اسم الهيكل ونوع المحاولة',
      'الصف / الفصل / المسار',
      'السنة / المادة',
      'السؤال',
      'حالة الحل',
      'الرسم البياني لنسبة الصحة',
      'نسبة الصحة % والتحسين',
      'ملاحظات الهيكل',
    ];

    const detailRows: any[][] = [];
    sortedRecords.forEach((rec) => {
      const structMeta = structMap.get(rec.structureId);
      const attemptSummary = formatStructureAttemptSummary(rec);
      const qCount = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);
      for (let q = 1; q <= qCount; q++) {
        const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
        const qItem = structMeta?.questions?.find((item) => item.questionNumber === q);
        const solved = Boolean(qs && qs.solved);
        const pct = solved ? Number(qs?.accuracyPercentage) || 0 : 0;
        const isQImp = Boolean(qs?.isImprovement || (qs?.attemptNumber && qs.attemptNumber > 1));
        detailRows.push([
          q === 1 ? `${rec.structureTitle} (${attemptSummary})` : rec.structureTitle,
          `${rec.grade} • ${rec.term} • ${rec.track}`,
          `${rec.academicYear} • ${rec.subject}`,
          qItem?.title
            ? `س${q} (${qItem.title})${isQImp ? ` ✨ م${qs?.attemptNumber || 2}` : ''}`
            : `سؤال ${q}${isQImp ? ` ✨ م${qs?.attemptNumber || 2}` : ''}`,
          solved ? 'تم الحل ✔' : 'لم يُحل ✖',
          solved ? buildVisualScoreBar(pct, false) : '⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 0%',
          solved ? formatQuestionScoreWithImprovement(qs) : '0% - غير محلول',
          q === 1 ? rec.notes || '-' : '-',
        ]);
      }
    });

    const allRows = [...headerData, tableHeader, ...detailRows];
    const wsReport = XLSX.utils.aoa_to_sheet(allRows);
    applyWorksheetFormatting(
      wsReport,
      allRows.length,
      [28, 22, 18, 20, 14, 28, 22, 30],
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }],
      false
    );
    XLSX.utils.book_append_sheet(wb, wsReport, 'التقرير الأكاديمي للهياكل');
  }

  // إضافة شيت مستقل للرسم البياني التفصيلي عند تفعيل خيار الرسم البياني
  if (includeChart && latestRecords.length > 0) {
    const chartSheetRows = [
      [`📊 لوحة الرسم البياني للهياكل ونسب الأسئلة - الطالب: ${student.name}`, '', '', ''],
      [`الصف: ${student.grade} | متوسط الصحة: ${avgAccuracyPct}% | إجمالي المحلول: ${totalSolvedSum}/${totalQuestionsSum}`, '', '', ''],
      [''],
      ...buildStructureChartRows(structures, latestRecords, isMobile, prefs.chartType || 'bars_and_columns'),
    ];
    const wsChart = XLSX.utils.aoa_to_sheet(chartSheetRows);
    applyWorksheetFormatting(
      wsChart,
      chartSheetRows.length,
      [28, 18, 32, 28],
      [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
      ],
      isMobile
    );
    XLSX.utils.book_append_sheet(wb, wsChart, 'الرسم البياني للهياكل');
  }

  const safeName = student.name.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
  XLSX.writeFile(wb, `تقرير_الهياكل_${safeName}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

/**
 * تصدير التقرير الموحد لطالب مخصص حسب النطاق المختار:
 * ('exams' = الامتحانات فقط | 'structures' = الهياكل فقط | 'both' = التقرير الشامل المدمج لولي الأمر)
 */
export function exportSingleStudentUnifiedReport(params: {
  student: Student;
  results: ExamResult[];
  structureProgress?: StudentStructureProgress[];
  structures?: ExamStructure[];
  gradingScale?: TeacherSettings['gradingScale'];
  scope?: StudentReportScope;
  options?: ExcelLayoutAndChartOptions;
}) {
  const {
    student,
    results,
    structureProgress = [],
    structures = [],
    gradingScale,
    scope = 'both',
    options,
  } = params;

  if (scope === 'exams') {
    const stats = calculateStudentStats(results, gradingScale);
    exportSingleStudentAcademicReport(student, results, stats, options);
    return;
  }

  if (scope === 'structures') {
    exportSingleStudentStructuresReport(student, structureProgress, structures, options);
    return;
  }

  // Scope === 'both': Full Unified Executive + Exams + Structures + Charts Workbook
  const prefs = { ...getSavedExcelPreferences(), ...options };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;
  const wb = XLSX.utils.book_new();

  const sortedResults = [...results].sort(
    (a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime()
  );
  const stats = calculateStudentStats(sortedResults, gradingScale);

  const sortedStructures = [...structureProgress].sort((a, b) => {
    if (a.structureId === b.structureId) {
      return (a.attemptNumber || 1) - (b.attemptNumber || 1);
    }
    return new Date(b.updatedAt || b.date || 0).getTime() - new Date(a.updatedAt || a.date || 0).getTime();
  });
  const latestStructures = getLatestStructureProgressRecords(sortedStructures);
  const structMap = new Map(structures.map((s) => [s.id, s]));

  const insights: StudentDynamicInsights = generateStudentDynamicInsights({
    student,
    results: sortedResults,
    structureProgress: sortedStructures,
    structures,
    gradingScale,
    scope: 'both',
    lang: 'ar',
  });

  const statusId = getEffectiveEnrollmentStatus(student);
  const statusLabel = ENROLLMENT_STATUS_META[statusId]?.label || 'ملف فعال';
  const statusNote = getEffectiveEnrollmentNote(student);

  // SHEET 1: الملخص التنفيذي وإفادة ولي الأمر الشاملة
  const mainTitle =
    prefs.includeLogoHeader !== false
      ? `📋 التقرير الأكاديمي المتكامل (الامتحانات + الهياكل) — سجلات مستر محمد هشام`
      : `📋 التقرير الأكاديمي المتكامل (الامتحانات + الهياكل)`;

  const summarySheetRows: any[][] = [
    [mainTitle, '', '', ''],
    [
      'تاريخ التقرير:',
      new Date().toLocaleDateString('ar-EG'),
      'نطاق التقرير:',
      'الامتحانات + قسم الهياكل (شامل)',
    ],
    [''],
    ['👤 أولاً: بيانات الطالب الأساسية', '', '', ''],
    ['اسم الطالب:', student.name, 'كود الطالب:', student.studentId],
    [
      'الصف والمسار:',
      `${student.grade} (${student.track || 'عام'})`,
      'الفصل / المادة:',
      `${student.term || 'الكل'} — ${student.subject || 'عام'}`,
    ],
    ['حالة ملف الطالب:', statusLabel, 'ملاحظة الحالة:', statusNote || 'منتظم'],
    [''],
    ['📊 ثانياً: المؤشرات المتكاملة (الامتحانات + الهياكل)', '', '', ''],
    [
      'مؤشر الأداء العام:',
      `${insights.overallScore}% (${insights.tierLabel})`,
      'المؤشر البصري:',
      buildVisualScoreBar(insights.overallScore, isMobile),
    ],
    [
      'الامتحانات المسجلة:',
      `${stats.totalExams} امتحان | متوسط ${stats.averagePercentage}%`,
      'نسبة النجاح وأعلى درجة:',
      `${stats.passRate}% نجاح | أعلى ${stats.highestPercentage}%`,
    ],
    [
      'الهياكل المرصودة:',
      `${insights.structureMetrics.uniqueStructuresCount} هيكل (${insights.structureMetrics.solvedCount}/${insights.structureMetrics.totalQuestions} س)`,
      'إنجاز وصحة الهياكل:',
      `${insights.structureMetrics.completionPercentage}% إنجاز | ${insights.structureMetrics.avgAccuracyPercentage}% صحة`,
    ],
    [''],
    ['💡 ثالثاً: الإفادة التفصيلية وشرح الحالة لولي الأمر', '', '', ''],
    ['الخلاصة التنفيذية:', insights.headlineSummary, '', ''],
    ['شرح الحالة الكاملة:', insights.detailedStatusExplanation, '', ''],
    ['تحليل الامتحانات:', insights.examsNarrative, '', ''],
    ['تحليل الهياكل:', insights.structuresNarrative, '', ''],
    [''],
    ['🌟 رابعاً: نقاط القوة والإنجاز', '', '', ''],
    ...insights.strengths.map((s, i) => [`نقطة قوة (${i + 1}):`, s, '', '']),
    [''],
    ['🎯 خامساً: نقاط تحتاج دعماً ومتابعة', '', '', ''],
    ...(insights.improvementAreas.length > 0
      ? insights.improvementAreas.map((a, i) => [`نقطة متابعة (${i + 1}):`, a, '', ''])
      : [['الحالة:', 'لا توجد نقاط تعثر حرجة — مستوى مطمئن ومستقر.', '', '']]),
    [''],
    ['🏠 سادساً: توصيات عملية لولي الأمر وخطة المتابعة', '', '', ''],
    ...insights.parentGuidance.map((g, i) => [`توصية (${i + 1}):`, g, '', '']),
  ];

  const mergesSummary: XLSX.Range[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 3 } },
    { s: { r: 8, c: 0 }, e: { r: 8, c: 3 } },
    { s: { r: 13, c: 0 }, e: { r: 13, c: 3 } },
    { s: { r: 14, c: 1 }, e: { r: 14, c: 3 } },
    { s: { r: 15, c: 1 }, e: { r: 15, c: 3 } },
    { s: { r: 16, c: 1 }, e: { r: 16, c: 3 } },
    { s: { r: 17, c: 1 }, e: { r: 17, c: 3 } },
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetRows);
  applyWorksheetFormatting(wsSummary, summarySheetRows.length, [26, 28, 28, 34], mergesSummary, isMobile);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'إفادة ولي الأمر والملخص');

  // SHEET 2: سجل الامتحانات التفصيلي
  const examsSheetRows: any[][] = [
    [`📝 سجل درجات الامتحانات التفصيلي — ${student.name}`, '', '', ''],
    [`عدد الامتحانات: ${stats.totalExams} | المتوسط العام: ${stats.averagePercentage}% | نسبة النجاح: ${stats.passRate}%`, '', '', ''],
    [''],
    ['الامتحان والتاريخ', 'الدرجة والنسبة %', 'التقدير والنتيجة', 'المؤشر البصري والملاحظات'],
  ];
  if (sortedResults.length === 0) {
    examsSheetRows.push(['لا توجد نتائج امتحانات مسجلة لهذا الطالب', '-', '-', '-']);
  } else {
    sortedResults.forEach((r) => {
      examsSheetRows.push([
        `${r.examTitle} (${r.examDate})`,
        `${r.score} / ${r.totalScore} (${r.percentage}%)`,
        `${r.gradeRating} - ${r.passed ? 'ناجح ✔' : 'راسب ✖'}`,
        `${buildVisualScoreBar(r.percentage, isMobile)}${r.notes ? ` | ${r.notes}` : ''}`,
      ]);
    });
  }
  if (includeChart && sortedResults.length > 0) {
    examsSheetRows.push(['']);
    examsSheetRows.push(...buildStudentChartRows(sortedResults, isMobile, prefs.chartType));
  }
  const wsExams = XLSX.utils.aoa_to_sheet(examsSheetRows);
  applyWorksheetFormatting(
    wsExams,
    examsSheetRows.length,
    [30, 22, 28, 34],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsExams, 'سجل الامتحانات');

  // SHEET 3: سجل الهياكل ونسب الأسئلة
  const structsSheetRows: any[][] = [
    [`📐 سجل قسم الهياكل ونسب صحة كل سؤال — ${student.name}`, '', '', ''],
    [
      `عدد الهياكل: ${insights.structureMetrics.uniqueStructuresCount} | متوسط الإنجاز: ${insights.structureMetrics.completionPercentage}% | متوسط الصحة: ${insights.structureMetrics.avgAccuracyPercentage}%`,
      '',
      '',
      '',
    ],
    [''],
  ];
  if (sortedStructures.length === 0) {
    structsSheetRows.push(['لا توجد هياكل مرصودة لهذا الطالب حتى الآن', '-', '-', '-']);
  } else {
    sortedStructures.forEach((rec, idx) => {
      const structMeta = structMap.get(rec.structureId);
      const attemptSummary = formatStructureAttemptSummary(rec);
      structsSheetRows.push([
        `══════ [ ${idx + 1}. الهيكل: ${rec.structureTitle} ] ══════`,
        attemptSummary,
        `${rec.grade} • ${rec.term} • ${rec.track}`,
        `المحلول: ${rec.solvedCount}/${rec.totalQuestions} (${rec.overallAccuracyPercentage}%)`,
      ]);
      structsSheetRows.push([
        'السؤال وعنوانه',
        'حالة الحل',
        'المؤشر البصري لصحة السؤال',
        'نسبة الصحة والتحسين',
      ]);
      const qCount = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);
      for (let q = 1; q <= qCount; q++) {
        const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
        const qItem = structMeta?.questions?.find((item) => item.questionNumber === q);
        const qTitle = qItem?.title ? `س${q}: ${qItem.title}` : `السؤال ${q}`;
        const solved = Boolean(qs && qs.solved);
        const pct = solved ? Number(qs?.accuracyPercentage) || 0 : 0;
        const isQImp = Boolean(qs?.isImprovement || (qs?.attemptNumber && qs.attemptNumber > 1));
        structsSheetRows.push([
          isQImp ? `${qTitle} ✨ (م${qs?.attemptNumber || 2})` : qTitle,
          solved ? 'تم الحل ✔' : 'لم يُحل ✖',
          solved ? buildVisualScoreBar(pct, isMobile) : '⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 0%',
          formatQuestionScoreWithImprovement(qs),
        ]);
      }
      structsSheetRows.push(['']);
    });
  }
  if (includeChart && latestStructures.length > 0) {
    structsSheetRows.push(...buildStructureChartRows(structures, latestStructures, isMobile, prefs.chartType));
  }
  const wsStructs = XLSX.utils.aoa_to_sheet(structsSheetRows);
  applyWorksheetFormatting(
    wsStructs,
    structsSheetRows.length,
    [30, 24, 30, 34],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsStructs, 'سجل الهياكل والأسئلة');

  const safeName = student.name.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
  XLSX.writeFile(
    wb,
    `التقرير_الشامل_للطالب_${safeName}_${new Date().toISOString().split('T')[0]}.xlsx`
  );
}

/**
 * تصدير التقرير الشامل المدمج (الامتحانات + قسم الهياكل معاً) لطالب محدد أو لمجموعة طلاب
 */
export function exportCombinedAcademicAndStructuresExcel(params: {
  students: Student[];
  exams: Exam[];
  allResults: ExamResult[];
  structures: ExamStructure[];
  structureProgress: StudentStructureProgress[];
  options?: StructuresExportFilterOptions;
  gradingScale?: TeacherSettings['gradingScale'];
}) {
  const {
    students,
    exams,
    allResults,
    structures,
    structureProgress,
    options = {},
    gradingScale,
  } = params;

  const prefs = { ...getSavedExcelPreferences(), ...options };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;

  // 1. Filter students
  let filteredStudents = [...students];
  if (options.grade && options.grade !== 'الكل') {
    filteredStudents = filteredStudents.filter((s) => s.grade === options.grade);
  }
  if (options.subject && options.subject !== 'الكل') {
    filteredStudents = filteredStudents.filter(
      (s) => s.subject === options.subject || (Array.isArray(s.subjects) && s.subjects.includes(options.subject!))
    );
  }
  if (options.group && options.group !== 'الكل') {
    filteredStudents = filteredStudents.filter((s) => s.group === options.group);
  }
  if (options.term && options.term !== 'الكل') {
    filteredStudents = filteredStudents.filter((s) => !s.term || s.term === options.term);
  }
  if (options.enrollmentStatus && options.enrollmentStatus !== 'الكل') {
    if (options.enrollmentStatus === 'exclude_completed') {
      filteredStudents = filteredStudents.filter((s) => getEffectiveEnrollmentStatus(s) !== 'completed');
    } else {
      filteredStudents = filteredStudents.filter((s) => getEffectiveEnrollmentStatus(s) === options.enrollmentStatus);
    }
  }
  if (options.studentIds && options.studentIds.length > 0) {
    const allowedIds = new Set(options.studentIds);
    filteredStudents = filteredStudents.filter((s) => allowedIds.has(s.id));
  }
  if (options.studentLimit && options.studentLimit > 0) {
    filteredStudents = filteredStudents.slice(0, options.studentLimit);
  }

  const validStudentIds = new Set(filteredStudents.map((s) => s.id));
  const examMap = new Map(exams.map((e) => [e.id, e]));

  let filteredResults = allResults.filter((r) => validStudentIds.has(r.studentDocId));
  if (options.startDate) filteredResults = filteredResults.filter((r) => r.examDate >= options.startDate!);
  if (options.endDate) filteredResults = filteredResults.filter((r) => r.examDate <= options.endDate!);
  if (options.term && options.term !== 'الكل') {
    filteredResults = filteredResults.filter((r) => {
      const ex = examMap.get(r.examId);
      return ex && ex.term ? ex.term === options.term : true;
    });
  }

  let filteredStructures = [...structures];
  if (options.structureCompletionStatus && options.structureCompletionStatus !== 'all') {
    filteredStructures = filteredStructures.filter(
      (s) => getEffectiveStructureStatus(s) === options.structureCompletionStatus
    );
  }
  if (options.structureId && options.structureId !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.id === options.structureId);
  }
  if (options.structureIds && options.structureIds.length > 0) {
    const sIds = new Set(options.structureIds);
    filteredStructures = filteredStructures.filter((s) => sIds.has(s.id));
  }
  if (options.grade && options.grade !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.grade === options.grade);
  }
  if (options.term && options.term !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.term === options.term);
  }
  if (options.track && options.track !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.track === options.track);
  }
  if (options.academicYear && options.academicYear !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.academicYear === options.academicYear);
  }
  if (options.subject && options.subject !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.subject === options.subject);
  }
  if (options.structureLimit && options.structureLimit > 0) {
    filteredStructures = filteredStructures.slice(0, options.structureLimit);
  }

  const validStructIds = new Set(filteredStructures.map((s) => s.id));
  let filteredStructProgress = structureProgress.filter(
    (p) => validStudentIds.has(p.studentDocId) && (filteredStructures.length === 0 || validStructIds.has(p.structureId))
  );
  if (options.startDate || options.endDate) {
    filteredStructProgress = filteredStructProgress.filter((p) => {
      const d = p.date || (p.updatedAt ? p.updatedAt.split('T')[0] : '');
      if (options.startDate && d && d < options.startDate) return false;
      if (options.endDate && d && d > options.endDate) return false;
      return true;
    });
  }

  // If exactly 1 student matches, generate the rich executive single-student combined workbook
  if (filteredStudents.length === 1) {
    exportSingleStudentUnifiedReport({
      student: filteredStudents[0],
      results: filteredResults,
      structureProgress: filteredStructProgress,
      structures: filteredStructures.length > 0 ? filteredStructures : structures,
      gradingScale,
      scope: 'both',
      options,
    });
    return;
  }

  const wb = XLSX.utils.book_new();
  const cohortInsight = generateCohortReportInsights({
    mode: options.grade && options.grade !== 'الكل' ? 'by_grade' : 'all_students',
    contextLabel: options.grade && options.grade !== 'الكل' ? options.grade : undefined,
    students: filteredStudents,
    results: filteredResults,
    structures: filteredStructures,
    structureProgress: filteredStructProgress,
    gradingScale,
    lang: 'ar',
  });

  // SHEET 1: الملخص المتكامل وإفادات ولي الأمر
  const sheet1HeaderBanner: any[][] = [
    [
      prefs.includeLogoHeader !== false
        ? '📋 التقرير الشامل المدمج (الامتحانات + قسم الهياكل) — سجلات مستر محمد هشام'
        : '📋 التقرير الشامل المدمج (الامتحانات + قسم الهياكل)',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'تاريخ التقرير:',
      new Date().toLocaleDateString('ar-EG'),
      'عدد الطلاب:',
      `${filteredStudents.length} طالب`,
      'النطاق:',
      'الامتحانات + الهياكل معاً',
    ],
    ['💡 الإفادة العامة للدفعة:', cohortInsight.headline, '', '', '', ''],
    ['شرح الحالة والتحليل:', cohortInsight.statusExplanation, '', '', '', ''],
    ...(cohortInsight.recommendations.length > 0
      ? [['توصيات المعلم:', cohortInsight.recommendations.join(' • '), '', '', '', '']]
      : []),
    [''],
  ];

  const sheet1Cols = isMobile
    ? ['م', 'الطالب والصف', 'الامتحانات %', 'الهياكل %', 'التقييم المتكامل', 'الإفادة وشرح الحالة وتوصية ولي الأمر']
    : [
        'م',
        'اسم الطالب',
        'الصف الدراسي',
        'حالة الملف',
        'متوسط الامتحانات %',
        'إنجاز وصحة الهياكل %',
        'المؤشر المتكامل %',
        'الرسم البياني',
        'التقييم',
        'الإفادة وشرح الحالة التفصيلي وتوصية ولي الأمر',
      ];

  const sheet1Rows = filteredStudents.map((st, idx) => {
    const stRes = filteredResults.filter((r) => r.studentDocId === st.id);
    const stProg = filteredStructProgress.filter((p) => p.studentDocId === st.id);
    const ins = generateStudentDynamicInsights({
      student: st,
      results: stRes,
      structureProgress: stProg,
      structures: filteredStructures.length > 0 ? filteredStructures : structures,
      gradingScale,
      scope: 'both',
      lang: 'ar',
    });
    const stStatus = ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(st)]?.shortLabel || 'فعال';
    const fullNote = `${ins.detailedStatusExplanation} | توصية ولي الأمر: ${ins.parentGuidance[0] || '-'}`;

    if (isMobile) {
      return [
        idx + 1,
        `${st.name} (${st.grade})`,
        ins.examMetrics.count > 0 ? `${ins.examMetrics.avgPercentage}% (${ins.examMetrics.count})` : 'بدون',
        ins.structureMetrics.uniqueStructuresCount > 0
          ? `${ins.structureMetrics.avgAccuracyPercentage}% (${ins.structureMetrics.completionPercentage}% إنجاز)`
          : 'بدون',
        `${ins.overallScore}% — ${ins.tierLabel}`,
        fullNote,
      ];
    }

    return [
      idx + 1,
      st.name,
      st.grade,
      stStatus,
      ins.examMetrics.count > 0 ? `${ins.examMetrics.avgPercentage}% (${ins.examMetrics.count} امتحان)` : 'لا يوجد',
      ins.structureMetrics.uniqueStructuresCount > 0
        ? `${ins.structureMetrics.avgAccuracyPercentage}% صحة | ${ins.structureMetrics.completionPercentage}% إنجاز`
        : 'لا يوجد',
      `${ins.overallScore}%`,
      buildVisualScoreBar(ins.overallScore, false),
      ins.tierLabel,
      fullNote,
    ];
  });

  const allSheet1 = [...sheet1HeaderBanner, sheet1Cols, ...sheet1Rows];
  const ws1 = XLSX.utils.aoa_to_sheet(allSheet1);
  applyWorksheetFormatting(
    ws1,
    allSheet1.length,
    isMobile ? [5, 25, 16, 18, 22, 56] : [5, 24, 18, 14, 20, 24, 16, 26, 20, 60],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 2, c: 1 }, e: { r: 2, c: 5 } },
      { s: { r: 3, c: 1 }, e: { r: 3, c: 5 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, ws1, 'الملخص المتكامل والإفادات');

  // SHEET 2: سجل الامتحانات المفصل
  const examRows: any[][] = [
    ['📝 سجل درجات الامتحانات للطلاب المشمولين', '', '', ''],
    ['اسم الطالب', 'الامتحان والتاريخ', 'الدرجة والنسبة %', 'التقدير والمؤشر البياني'],
  ];
  if (filteredResults.length === 0) {
    examRows.push(['لا توجد نتائج امتحانات ضمن هذا النطاق', '-', '-', '-']);
  } else {
    filteredResults.forEach((r) => {
      examRows.push([
        r.studentName,
        `${r.examTitle} (${r.examDate})`,
        `${r.score}/${r.totalScore} (${r.percentage}%)`,
        `${r.gradeRating} (${r.passed ? 'ناجح' : 'راسب'}) | ${buildVisualScoreBar(r.percentage, isMobile)}`,
      ]);
    });
  }
  const ws2 = XLSX.utils.aoa_to_sheet(examRows);
  applyWorksheetFormatting(ws2, examRows.length, [26, 30, 22, 40], [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }], isMobile);
  XLSX.utils.book_append_sheet(wb, ws2, 'سجل الامتحانات');

  // SHEET 3: سجل الهياكل والأسئلة
  const structRows: any[][] = [
    ['📐 سجل قسم الهياكل ونسب الإنجاز والصحة للطلاب المشمولين', '', '', ''],
    ['اسم الطالب', 'الهيكل والمحاولة', 'المحلول والإنجاز %', 'متوسط الصحة وتفصيل الأسئلة'],
  ];
  if (filteredStructProgress.length === 0) {
    structRows.push(['لا توجد سجلات هياكل ضمن هذا النطاق', '-', '-', '-']);
  } else {
    filteredStructProgress.forEach((p) => {
      const qSummary = (p.questionScores || [])
        .map((qs) => `س${qs.questionNumber}:${qs.solved ? `${qs.accuracyPercentage}%` : '—'}`)
        .join(' | ');
      structRows.push([
        p.studentName,
        `${p.structureTitle} (${formatStructureAttemptSummary(p)})`,
        `${p.solvedCount}/${p.totalQuestions} (${p.completionPercentage}%)`,
        `${p.overallAccuracyPercentage}% | ${qSummary}`,
      ]);
    });
  }
  if (includeChart && filteredStructProgress.length > 0) {
    structRows.push(['']);
    structRows.push(...buildStructureChartRows(filteredStructures, filteredStructProgress, isMobile, prefs.chartType));
  }
  const ws3 = XLSX.utils.aoa_to_sheet(structRows);
  applyWorksheetFormatting(ws3, structRows.length, [25, 32, 22, 54], [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }], isMobile);
  XLSX.utils.book_append_sheet(wb, ws3, 'سجل الهياكل والأسئلة');

  const fileTag =
    options.grade && options.grade !== 'الكل' ? `_${options.grade.replace(/\s+/g, '_')}` : '';
  XLSX.writeFile(wb, `التقرير_الشامل_المتكامل${fileTag}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

export interface StructuresExportFilterOptions extends ExportFilterOptions {
  track?: string;
  academicYear?: string;
  structureId?: string;
  structureIds?: string[]; // تحديد هيكل معين أو مجموعة هياكل محددة
  structureLimit?: number; // تحديد عدد معين من الهياكل
  structureCompletionStatus?: StructureStatusFilter; // 'all' | 'ongoing' | 'studied_not_examined' | 'completed'
}

/**
 * تصدير تقرير قسم الهياكل وسجلات حل الطلاب ونسب صحة كل سؤال إلى Excel
 * بنفس تكنيك exportCustomAcademicExcel (توزيع الشيتات، وضع الهاتف والكمبيوتر، الفلاتر، التقارير المفصلة، والرسوم البيانية)
 */
export function exportStructuresReportExcel(
  structures: ExamStructure[],
  progressRecords: StudentStructureProgress[],
  students: Student[],
  customOptions: StructuresExportFilterOptions = {}
) {
  const prefs = { ...getSavedExcelPreferences(), ...customOptions };
  const isMobile = prefs.layoutMode === 'mobile';
  const includeChart = prefs.includeChart !== false;
  const studentMap = new Map(students.map((s) => [s.id, s]));

  // 1. تطبيق فلاتر الهياكل وسجلات الطلاب بنفس منطق exportCustomAcademicExcel
  let filteredStructures = [...structures];
  if (customOptions.structureCompletionStatus && customOptions.structureCompletionStatus !== 'all') {
    filteredStructures = filteredStructures.filter(
      (s) => getEffectiveStructureStatus(s) === customOptions.structureCompletionStatus
    );
  }
  if (customOptions.structureId && customOptions.structureId !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.id === customOptions.structureId);
  }
  if (customOptions.structureIds && customOptions.structureIds.length > 0) {
    const allowedStructIds = new Set(customOptions.structureIds);
    filteredStructures = filteredStructures.filter((s) => allowedStructIds.has(s.id));
  }
  if (customOptions.grade && customOptions.grade !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.grade === customOptions.grade);
  }
  if (customOptions.term && customOptions.term !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.term === customOptions.term);
  }
  if (customOptions.track && customOptions.track !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.track === customOptions.track);
  }
  if (customOptions.academicYear && customOptions.academicYear !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.academicYear === customOptions.academicYear);
  }
  if (customOptions.subject && customOptions.subject !== 'الكل') {
    filteredStructures = filteredStructures.filter((s) => s.subject === customOptions.subject);
  }
  if (customOptions.structureLimit && customOptions.structureLimit > 0) {
    filteredStructures = filteredStructures.slice(0, customOptions.structureLimit);
  }

  const allowedStructureIdsSet = new Set(filteredStructures.map((s) => s.id));

  let filteredProgress = [...progressRecords].filter((rec) => {
    if (!allowedStructureIdsSet.has(rec.structureId)) {
      return false;
    }
    if (customOptions.structureId && customOptions.structureId !== 'الكل' && rec.structureId !== customOptions.structureId) {
      return false;
    }
    if (customOptions.grade && customOptions.grade !== 'الكل' && rec.grade !== customOptions.grade) {
      return false;
    }
    if (customOptions.term && customOptions.term !== 'الكل' && rec.term !== customOptions.term) {
      return false;
    }
    if (customOptions.track && customOptions.track !== 'الكل' && rec.track !== customOptions.track) {
      return false;
    }
    if (customOptions.academicYear && customOptions.academicYear !== 'الكل' && rec.academicYear !== customOptions.academicYear) {
      return false;
    }
    if (customOptions.subject && customOptions.subject !== 'الكل' && rec.subject !== customOptions.subject) {
      return false;
    }

    const recDate = rec.date || (rec.updatedAt ? rec.updatedAt.split('T')[0] : '');
    if (customOptions.startDate && recDate && recDate < customOptions.startDate) return false;
    if (customOptions.endDate && recDate && recDate > customOptions.endDate) return false;

    const st = studentMap.get(rec.studentDocId);
    if (st) {
      if (customOptions.group && customOptions.group !== 'الكل' && st.group !== customOptions.group) {
        return false;
      }
      const effStatus = getEffectiveEnrollmentStatus(st);
      if (customOptions.enrollmentStatus && customOptions.enrollmentStatus !== 'الكل') {
        if (customOptions.enrollmentStatus === 'exclude_completed' && effStatus === 'completed') {
          return false;
        }
        if (customOptions.enrollmentStatus !== 'exclude_completed' && effStatus !== customOptions.enrollmentStatus) {
          return false;
        }
      }
      if (customOptions.excludeCompletedFiles && effStatus === 'completed') {
        return false;
      }
    } else if (customOptions.group && customOptions.group !== 'الكل' && rec.group !== customOptions.group) {
      return false;
    }

    return true;
  });

  // تطبيق تحديد طلاب معينين أو عدد معين من الطلاب في تقرير الهياكل
  if (customOptions.studentIds && customOptions.studentIds.length > 0) {
    const allowedStudentIds = new Set(customOptions.studentIds);
    filteredProgress = filteredProgress.filter((rec) => allowedStudentIds.has(rec.studentDocId));
  }
  if (customOptions.studentLimit && customOptions.studentLimit > 0) {
    const orderedStudents = Array.from(new Set(filteredProgress.map((r) => r.studentDocId)));
    const limitedIds = new Set(orderedStudents.slice(0, customOptions.studentLimit));
    filteredProgress = filteredProgress.filter((rec) => limitedIds.has(rec.studentDocId));
  }

  const periodLabel =
    customOptions.startDate || customOptions.endDate
      ? `الفترة: ${customOptions.startDate || 'البداية'} إلى ${customOptions.endDate || 'الآن'}`
      : 'كافة الفترات';
  const termLabel = customOptions.term && customOptions.term !== 'الكل' ? customOptions.term : 'كافة الفصول';
  const trackLabel = customOptions.track && customOptions.track !== 'الكل' ? customOptions.track : 'كافة المسارات';
  const statusLabel =
    customOptions.enrollmentStatus === 'exclude_completed' || customOptions.excludeCompletedFiles
      ? 'الطلاب الفعالين (استبعاد منتهي الكورس)'
      : customOptions.enrollmentStatus && customOptions.enrollmentStatus !== 'الكل'
      ? ENROLLMENT_STATUS_META[customOptions.enrollmentStatus as any]?.label || customOptions.enrollmentStatus
      : 'كافة الحالات';

  const wb = XLSX.utils.book_new();
  const titleHeader =
    prefs.includeLogoHeader !== false
      ? '📐 تقرير قسم الهياكل ومتابعة حل الأسئلة ونسب الصحة - Mr Mohammed Hesham (شعار الهوية المعتمد)'
      : '📐 تقرير قسم الهياكل ومتابعة حل الأسئلة ونسب الصحة';

  const targetStructures = filteredStructures.filter((st) =>
    filteredProgress.some((p) => p.structureId === st.id)
  );
  const structuresForSheet = targetStructures.length > 0 ? targetStructures : filteredStructures;
  const structMap = new Map(structures.map((s) => [s.id, s]));

  const structStatusFilterLabel = getStructureCompletionFilterLabel(
    customOptions.structureCompletionStatus
  );

  const cohortStructInsights = generateCohortReportInsights({
    mode: 'structures',
    structures: structuresForSheet,
    structureProgress: filteredProgress,
    students,
    lang: 'ar',
  });

  // ═══════════════════════════════════════════════════════════════════
  // SHEET 1: ملخص أداء الهياكل والطلاب (نفس تقسيم "ملخص أداء الطلاب")
  // ═══════════════════════════════════════════════════════════════════
  const filterSummary: any[][] = [
    [titleHeader, '', '', '', '', ''],
    ['تاريخ الاستخراج:', new Date().toLocaleDateString('ar-EG'), 'نطاق التقرير:', customOptions.filterLabel || periodLabel, 'وضع التنسيق:', isMobile ? '📱 وضع الهاتف المدمج' : '💻 الوضع المكتبي'],
    ['الصف / المسار:', `${customOptions.grade || 'كافة الصفوف'} (${trackLabel})`, 'المادة / السنة:', `${customOptions.subject || 'كافة المواد'} • ${customOptions.academicYear || 'كل السنوات'}`, 'الفصل الدراسي (الترم):', termLabel],
    ['حالة ملفات الطلاب:', statusLabel, 'نطاق حالة الهياكل:', `${structStatusFilterLabel} (${structuresForSheet.length} هيكل)`, 'سجلات الطلاب:', `${filteredProgress.length} سجل`],
    ['💡 الإفادة العامة وشرح حالة الهياكل:', cohortStructInsights.headline, '', '', '', ''],
    ['شرح الحالة التفصيلي:', cohortStructInsights.statusExplanation, '', '', '', ''],
    ...(cohortStructInsights.recommendations.length > 0
      ? [['توصية المتابعة:', cohortStructInsights.recommendations.join(' • '), '', '', '', '']]
      : []),
    [''],
  ];

  const sortedFilteredProgress = [...filteredProgress].sort((a, b) => {
    if (a.structureId === b.structureId && a.studentDocId === b.studentDocId) {
      return (a.attemptNumber || 1) - (b.attemptNumber || 1);
    }
    return a.studentName.localeCompare(b.studentName, 'ar');
  });
  const latestFilteredProgress = getLatestStructureProgressRecords(sortedFilteredProgress);

  const summaryHeader = isMobile
    ? [
        'م',
        'اسم الطالب والصف/المسار',
        'حالة الملف والمحاولة',
        'الهيكل وحالته والمحلول %',
        'الرسم البياني لنسبة الصحة',
        'التقييم والإفادة وشرح الحالة',
      ]
    : [
        'م',
        'اسم الطالب',
        'الصف / المسار',
        'حالة الملف بالكورس',
        'اسم الهيكل',
        'حالة الهيكل (مستمر / منتهي دراسة / تم الامتحان)',
        'نوع المحاولة / التحسين',
        'الفصل / السنة / المادة',
        'الأسئلة المحلولة والإنجاز %',
        'متوسط نسبة الصحة %',
        'الرسم البياني للصحة',
        'الإفادة الديناميكية وشرح حالة الطالب بالهيكل',
      ];

  const summaryRows: any[][] =
    sortedFilteredProgress.length === 0
      ? [
          isMobile
            ? ['-', 'لا توجد سجلات طلاب مرصودة ضمن الفلاتر المحددة', '-', '-', '⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 0%', 'يرجى رصد حلول الطلاب في قسم الهياكل']
            : ['-', 'لا توجد سجلات طلاب مرصودة ضمن الفلاتر المحددة', '-', '-', '-', '-', '-', '-', '0 / 0', '0%', '⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 0%', '-'],
        ]
      : sortedFilteredProgress.map((rec, idx) => {
          const st = studentMap.get(rec.studentDocId);
          const structMeta = structMap.get(rec.structureId);
          const structStatusText = getStructureStatusLabel(structMeta, true);
          const stStatus = st
            ? ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(st)]?.shortLabel || 'فعال'
            : 'فعال';
          const attemptText = formatStructureAttemptSummary(rec);
          const rating = getStructureAccuracyRating(rec.overallAccuracyPercentage);
          const missingQs: string[] = [];
          const weakQs: string[] = [];
          const qTotal = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);
          for (let q = 1; q <= qTotal; q++) {
            const qs = (rec.questionScores || []).find((i) => i.questionNumber === q);
            if (!qs || !qs.solved) missingQs.push(`س${q}`);
            else if ((qs.accuracyPercentage || 0) < 70) weakQs.push(`س${q} (${qs.accuracyPercentage}%)`);
          }
          const basePerfNote = getStructurePerformanceNote(
            rec.solvedCount,
            rec.totalQuestions,
            rec.overallAccuracyPercentage,
            rec.notes
          );
          const dynamicDetailNote = `${rating} — ${basePerfNote}${
            weakQs.length > 0 ? ` | ضعيف في: ${weakQs.slice(0, 4).join('، ')}` : ''
          }${missingQs.length > 0 ? ` | متبقي: ${missingQs.slice(0, 5).join('، ')}` : ''}`;

          if (isMobile) {
            return [
              idx + 1,
              `${rec.studentName} (${rec.grade} • ${rec.track})`,
              `${stStatus} | ${attemptText}`,
              `${rec.structureTitle} (${structStatusText}) | ${rec.solvedCount}/${rec.totalQuestions} (${rec.completionPercentage}%)`,
              buildVisualScoreBar(rec.overallAccuracyPercentage, true),
              dynamicDetailNote,
            ];
          }

          return [
            idx + 1,
            rec.studentName,
            `${rec.grade} (${rec.track})`,
            stStatus,
            rec.structureTitle,
            structStatusText,
            attemptText,
            `${rec.term} • ${rec.academicYear} • ${rec.subject}`,
            `${rec.solvedCount} / ${rec.totalQuestions} (${rec.completionPercentage}%)`,
            `${rec.overallAccuracyPercentage}%`,
            buildVisualScoreBar(rec.overallAccuracyPercentage, false),
            dynamicDetailNote,
          ];
        });

  const allSummaryRows = [...filterSummary, summaryHeader, ...summaryRows];
  const wsSummary = XLSX.utils.aoa_to_sheet(allSummaryRows);
  applyWorksheetFormatting(
    wsSummary,
    allSummaryRows.length,
    isMobile ? [5, 26, 22, 28, 26, 44] : [6, 24, 20, 16, 24, 24, 28, 24, 18, 16, 28, 52],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 4, c: 1 }, e: { r: 4, c: 5 } },
      { s: { r: 5, c: 1 }, e: { r: 5, c: 5 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsSummary, 'ملخص أداء الهياكل');

  // ═══════════════════════════════════════════════════════════════════
  // SHEET 2: تقارير الهياكل المفصلة لكل طالب وسؤال (نفس تقسيم "تقارير الطلاب المفصلة")
  // ═══════════════════════════════════════════════════════════════════
  const detailedReportRows: any[][] = [
    ['📐 التقارير التفصيلية للهياكل ونسب صحة كل سؤال للطلاب', '', '', ''],
    ['(مصممة بمساحات مريحة للقراءة على الهاتف والكمبيوتر شاملة الإفادة التفصيلية والأسئلة المتبقية)', '', '', ''],
    [''],
  ];

  if (sortedFilteredProgress.length === 0) {
    detailedReportRows.push(['لا توجد سجلات حل طلاب مطابقة للفلاتر المختارة', '-', '-', '-']);
  } else {
    sortedFilteredProgress.forEach((rec, idx) => {
      const st = studentMap.get(rec.studentDocId);
      const stStatus = st
        ? ENROLLMENT_STATUS_META[getEffectiveEnrollmentStatus(st)]?.label || 'ملف فعال'
        : 'ملف فعال';
      const structMeta = structMap.get(rec.structureId);
      const attemptSummary = formatStructureAttemptSummary(rec);
      const rating = getStructureAccuracyRating(rec.overallAccuracyPercentage);
      const missingQs: string[] = [];
      const weakQs: string[] = [];
      const qTotal = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);
      for (let q = 1; q <= qTotal; q++) {
        const qs = (rec.questionScores || []).find((i) => i.questionNumber === q);
        if (!qs || !qs.solved) missingQs.push(`س${q}`);
        else if ((qs.accuracyPercentage || 0) < 70) weakQs.push(`س${q} (${qs.accuracyPercentage}%)`);
      }
      const perfNote = `${getStructurePerformanceNote(
        rec.solvedCount,
        rec.totalQuestions,
        rec.overallAccuracyPercentage,
        rec.notes
      )}${weakQs.length > 0 ? ` | يحتاج مراجعة: ${weakQs.join('، ')}` : ''}${
        missingQs.length > 0 ? ` | متبقي: ${missingQs.join('، ')}` : ''
      }`;

      detailedReportRows.push([
        `══════ [ ${idx + 1}. الطالب: ${rec.studentName} ] ══════`,
        `الهيكل: ${rec.structureTitle} (${getStructureStatusLabel(structMeta, true)})`,
        `${attemptSummary} | حالة الملف: ${stStatus}`,
        `متوسط الصحة: ${rec.overallAccuracyPercentage}%`,
      ]);
      detailedReportRows.push([
        `الصف: ${rec.grade} | المسار: ${rec.track}`,
        `الفصل: ${rec.term} | السنة: ${rec.academicYear}`,
        `المادة: ${rec.subject}`,
        `المحلول: ${rec.solvedCount}/${rec.totalQuestions} (${rec.completionPercentage}%)`,
      ]);
      detailedReportRows.push([
        'الإفادة وشرح الحالة:',
        perfNote,
        `التقييم: ${rating}`,
        `التاريخ: ${rec.date || (rec.updatedAt ? rec.updatedAt.split('T')[0] : '-')}`,
      ]);

      const qCount = Math.max(1, rec.totalQuestions || rec.questionScores?.length || 1);

      if (includeChart) {
        detailedReportRows.push([
          'السؤال وعنوانه',
          'حالة الحل',
          'الرسم البياني لصحة السؤال (0% ⟵ 100%)',
          'نسبة الصحة والتحسين',
        ]);
        for (let q = 1; q <= qCount; q++) {
          const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
          const qItem = structMeta?.questions?.find((item) => item.questionNumber === q);
          const qTitle = qItem?.title ? `س${q} - ${qItem.title}` : `السؤال ${q}`;
          const isQImp = Boolean(qs?.isImprovement || (qs?.attemptNumber && qs.attemptNumber > 1));
          const solved = Boolean(qs && qs.solved);
          const pct = solved ? Number(qs?.accuracyPercentage) || 0 : 0;
          detailedReportRows.push([
            isQImp ? `${qTitle} ✨ (م${qs?.attemptNumber || 2})` : qTitle,
            solved ? 'تم الحل ✔' : 'لم يُحل ✖',
            solved ? buildVisualScoreBar(pct, isMobile) : '⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 0%',
            solved ? formatQuestionScoreWithImprovement(qs) : '0% - لم يُحل بعد',
          ]);
        }
      } else {
        detailedReportRows.push(['السؤال وعنوانه', 'حالة الحل', 'نسبة الصحة %', 'التقدير والتحسين']);
        for (let q = 1; q <= qCount; q++) {
          const qs = (rec.questionScores || []).find((item) => item.questionNumber === q);
          const qItem = structMeta?.questions?.find((item) => item.questionNumber === q);
          const qTitle = qItem?.title ? `س${q} - ${qItem.title}` : `السؤال ${q}`;
          const isQImp = Boolean(qs?.isImprovement || (qs?.attemptNumber && qs.attemptNumber > 1));
          const solved = Boolean(qs && qs.solved);
          const pct = solved ? Number(qs?.accuracyPercentage) || 0 : 0;
          detailedReportRows.push([
            isQImp ? `${qTitle} ✨ (م${qs?.attemptNumber || 2})` : qTitle,
            solved ? 'تم الحل ✔' : 'لم يُحل ✖',
            `${pct}%`,
            solved ? formatQuestionScoreWithImprovement(qs) : 'غير محلول',
          ]);
        }
      }

      detailedReportRows.push(['']);
    });
  }

  const wsDetailed = XLSX.utils.aoa_to_sheet(detailedReportRows);
  applyWorksheetFormatting(
    wsDetailed,
    detailedReportRows.length,
    [30, 22, 30, 32],
    [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
    ],
    isMobile
  );
  XLSX.utils.book_append_sheet(wb, wsDetailed, 'تقارير الهياكل المفصلة');

  // ═══════════════════════════════════════════════════════════════════
  // SHEET 3: مصفوفة تفصيل نسبة صحة كل سؤال حسب الهيكل والطالب
  // ═══════════════════════════════════════════════════════════════════
  if (structuresForSheet.length > 0) {
    const detailMatrixRows: any[][] = [
      ['📊 مصفوفة تفصيل نسبة صحة كل سؤال حسب الهيكل والطالب', '', '', ''],
      [''],
    ];

    let maxColsCount = 7;

    structuresForSheet.forEach((struct) => {
      const structProgress = sortedFilteredProgress.filter((p) => p.structureId === struct.id);
      const structLatestProgress = latestFilteredProgress.filter((p) => p.structureId === struct.id);
      const qCount = Math.max(1, struct.totalQuestions || struct.questions?.length || 1);
      maxColsCount = Math.max(maxColsCount, 8 + qCount);

      detailMatrixRows.push([
        `الهيكل: ${struct.title}`,
        `حالة الهيكل: ${getStructureStatusLabel(struct)}`,
        `الصف: ${struct.grade}`,
        `الفصل: ${struct.term}`,
        `المسار: ${struct.track}`,
        `السنة: ${struct.academicYear}`,
        `المادة: ${struct.subject}`,
        `إجمالي الأسئلة: ${qCount}`,
      ]);

      const qHeaders: string[] = [];
      for (let q = 1; q <= qCount; q++) {
        const qItem = struct.questions?.find((item) => item.questionNumber === q);
        qHeaders.push(qItem?.title ? `س${q} (${qItem.title}) %` : `س${q} %`);
      }

      detailMatrixRows.push([
        'اسم الطالب',
        'كود الطالب',
        'نوع المحاولة / التحسين',
        'الصف / المسار',
        'الفصل / السنة',
        'المحلول من الهيكل',
        'نسبة الإنجاز %',
        'متوسط الصحة %',
        ...qHeaders,
      ]);

      if (structProgress.length === 0) {
        detailMatrixRows.push(['لا توجد سجلات طلاب مسجلة لهذا الهيكل ضمن الفلاتر الحالية']);
      } else {
        structProgress.forEach((p) => {
          const scoreMap = new Map((p.questionScores || []).map((qs) => [qs.questionNumber, qs]));
          const qCells: string[] = [];
          for (let q = 1; q <= qCount; q++) {
            const qs = scoreMap.get(q);
            if (!qs || !qs.solved) {
              qCells.push('لم يُحل');
            } else if (qs.isImprovement || (qs.attemptNumber && qs.attemptNumber > 1)) {
              qCells.push(
                qs.previousAccuracy !== undefined
                  ? `${qs.accuracyPercentage}% (من ${qs.previousAccuracy}% ↑)`
                  : `${qs.accuracyPercentage}% (م${qs.attemptNumber || 2} ↑)`
              );
            } else {
              qCells.push(`${qs.accuracyPercentage}%`);
            }
          }
          detailMatrixRows.push([
            p.studentName,
            p.studentId || '-',
            formatStructureAttemptSummary(p),
            `${p.grade} (${p.track})`,
            `${p.term} • ${p.academicYear}`,
            `${p.solvedCount} / ${p.totalQuestions}`,
            `${p.completionPercentage}%`,
            `${p.overallAccuracyPercentage}%`,
            ...qCells,
          ]);
        });

        const qAverages: string[] = [];
        for (let q = 1; q <= qCount; q++) {
          const solvedEntries = structLatestProgress
            .map((p) => (p.questionScores || []).find((qs) => qs.questionNumber === q))
            .filter((qs): qs is NonNullable<typeof qs> => Boolean(qs && qs.solved));
          if (solvedEntries.length === 0) {
            qAverages.push('-');
          } else {
            const avg = Math.round(
              solvedEntries.reduce((acc, item) => acc + (Number(item.accuracyPercentage) || 0), 0) /
                solvedEntries.length
            );
            qAverages.push(`${avg}% (${solvedEntries.length} ط)`);
          }
        }
        detailMatrixRows.push([
          'متوسط صحة كل سؤال للدفعة (أحدث محاولة)',
          '-',
          '-',
          '-',
          '-',
          '-',
          '-',
          '-',
          ...qAverages,
        ]);
      }

      detailMatrixRows.push(['']);
    });

    const wsDetails = XLSX.utils.aoa_to_sheet(detailMatrixRows);
    const colWidths = [24, 14, 28, 22, 20, 16, 14, 15, ...Array(Math.max(1, maxColsCount - 8)).fill(18)];
    applyWorksheetFormatting(
      wsDetails,
      detailMatrixRows.length,
      colWidths,
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }],
      isMobile
    );
    XLSX.utils.book_append_sheet(wb, wsDetails, 'نسب صحة كل سؤال');
  }

  // ═══════════════════════════════════════════════════════════════════
  // SHEET 4: لوحة الرسم البياني للهياكل (مستقل - نفس "الرسم البياني للدرجات")
  // ═══════════════════════════════════════════════════════════════════
  if (includeChart && structuresForSheet.length > 0 && latestFilteredProgress.length > 0) {
    const overallAvgAcc = Math.round(
      latestFilteredProgress.reduce((a, b) => a + (b.overallAccuracyPercentage || 0), 0) / latestFilteredProgress.length
    );
    const chartSheetRows = [
      [`📊 لوحة الرسم البياني للهياكل ونسب الأسئلة (${structuresForSheet.length} هيكل)`, '', '', ''],
      [`الطلاب (أحدث محاولة): ${latestFilteredProgress.length} | متوسط الصحة العام: ${overallAvgAcc}% | الفصل: ${termLabel}`, '', '', ''],
      [''],
      ...buildStructureChartRows(structuresForSheet, latestFilteredProgress, isMobile, prefs.chartType),
    ];

    const wsChart = XLSX.utils.aoa_to_sheet(chartSheetRows);
    applyWorksheetFormatting(
      wsChart,
      chartSheetRows.length,
      [28, 18, 32, 28],
      [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
      ],
      isMobile
    );
    XLSX.utils.book_append_sheet(wb, wsChart, 'الرسم البياني للهياكل');
  }

  const gradeTag = customOptions.grade && customOptions.grade !== 'الكل' ? `_${customOptions.grade.replace(/\s+/g, '_')}` : '';
  const termTag = customOptions.term && customOptions.term !== 'الكل' ? `_${customOptions.term.replace(/\s+/g, '_')}` : '';
  const trackTag = customOptions.track && customOptions.track !== 'الكل' ? `_${customOptions.track.replace(/\s+/g, '_')}` : '';
  const subjTag = customOptions.subject && customOptions.subject !== 'الكل' ? `_${customOptions.subject.replace(/\s+/g, '_')}` : '';
  const statusTag =
    customOptions.enrollmentStatus === 'exclude_completed' || customOptions.excludeCompletedFiles
      ? '_الطلبة_الفعالين'
      : customOptions.enrollmentStatus === 'completed'
      ? '_منتهي_الكورس'
      : '';
  const dateTag =
    customOptions.startDate || customOptions.endDate
      ? `_من_${customOptions.startDate || 'البداية'}_إلى_${customOptions.endDate || 'الآن'}`
      : '';

  const uniqueExportedStudentsCount = new Set(filteredProgress.map((p) => p.studentDocId)).size;
  const structCountTag =
    (customOptions.structureIds && customOptions.structureIds.length > 0) ||
    (customOptions.structureLimit && customOptions.structureLimit > 0)
      ? `_${structuresForSheet.length}_هيكل`
      : '';
  const studCountTag =
    (customOptions.studentIds && customOptions.studentIds.length > 0) ||
    (customOptions.studentLimit && customOptions.studentLimit > 0)
      ? `_${uniqueExportedStudentsCount}_طالب`
      : '';

  XLSX.writeFile(
    wb,
    `تقارير_الهياكل_ونسب_الأسئلة${termTag}${statusTag}${gradeTag}${trackTag}${subjTag}${structCountTag}${studCountTag}${dateTag}.xlsx`
  );
}

/* =========================================================
   تصدير التقرير المالي وساعات الأوفر تايم (Excel)
   ========================================================= */

const DAY_TYPE_LABELS_AR: Record<string, string> = {
  regular: 'يوم عمل عادي',
  late_night: 'عمل إضافي مسائي',
  weekend: 'عطلة نهاية الأسبوع',
  holiday: 'عطلة رسمية',
  custom: 'معامل مخصص',
};

export function exportOvertimeFinancialExcel(options: {
  selectedMonthKey: string;
  monthLabelAr: string;
  config: OvertimeMonthlyConfig;
  monthEntries: OvertimeEntry[];
  allEntries: OvertimeEntry[];
  allConfigs: OvertimeMonthlyConfig[];
  effectiveHourlyRate: number;
}) {
  const {
    selectedMonthKey,
    monthLabelAr,
    config,
    monthEntries,
    allEntries,
    allConfigs,
    effectiveHourlyRate,
  } = options;

  const wb = XLSX.utils.book_new();
  const currency = config.currency || 'AED';

  const activeMonthEntries = [...monthEntries]
    .filter((e) => !e.archived)
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalHours = activeMonthEntries.reduce((acc, e) => acc + (Number(e.hours) || 0), 0);
  const totalOvertimePay = activeMonthEntries.reduce((acc, e) => acc + (Number(e.calculatedAmount) || 0), 0);
  const adjustments = config.adjustments || [];
  const totalBonuses = adjustments
    .filter((a) => a.type === 'bonus' || a.type === 'allowance')
    .reduce((acc, a) => acc + (Number(a.amount) || 0), 0);
  const totalDeductions = adjustments
    .filter((a) => a.type === 'deduction')
    .reduce((acc, a) => acc + (Number(a.amount) || 0), 0);
  const netMonthlyPayout =
    (Number(config.totalSalary) || 0) + totalOvertimePay + totalBonuses - totalDeductions;

  // Sheet 1: الكشف المالي للشهر
  const summaryRows: any[][] = [
    [`كشف الراتب والأوفر تايم والمستحقات المالية - ${monthLabelAr} (${selectedMonthKey})`, '', '', ''],
    ['البند المالي', 'القيمة', 'الوحدة / التفاصيل', 'ملاحظات'],
    ['الراتب الكلي للشهر', Number(config.totalSalary || 0).toFixed(2), currency, `وعاء الحساب: ${config.basicSalaryRatioPct ?? 100}%`],
    ['أجر الساعة الأساسي', effectiveHourlyRate.toFixed(2), `${currency} / ساعة`, config.calculationMode === 'manual_hourly' ? 'إدخال يدوي' : `${config.workingDaysPerMonth} يوم × ${config.workingHoursPerDay} ساعات`],
    ['عدد أيام الأوفر تايم المسجلة', activeMonthEntries.length, 'يوم', ''],
    ['إجمالي ساعات الأوفر تايم', totalHours.toFixed(2), 'ساعة', ''],
    ['إجمالي قيمة الأوفر تايم المستحقة', totalOvertimePay.toFixed(2), currency, 'مجموع مستحقات كافة الأيام المسجلة'],
    ['إجمالي البدلات والمكافآت الإضافية', totalBonuses.toFixed(2), currency, `${adjustments.filter((a) => a.type !== 'deduction').length} بند`],
    ['إجمالي الاستقطاعات / السلف', totalDeductions.toFixed(2), currency, `${adjustments.filter((a) => a.type === 'deduction').length} بند`],
    ['صافي المستحق الكلي للشهر', netMonthlyPayout.toFixed(2), currency, 'الراتب الكلي + الأوفر تايم + البدلات - الاستقطاعات'],
  ];

  if (adjustments.length > 0) {
    summaryRows.push(['']);
    summaryRows.push(['تفصيل البدلات والمكافآت والاستقطاعات', 'النوع', 'المبلغ', 'التاريخ / ملاحظات']);
    adjustments.forEach((adj) => {
      summaryRows.push([
        adj.title,
        adj.type === 'deduction' ? 'استقطاع' : adj.type === 'bonus' ? 'مكافأة' : 'بدل',
        `${adj.type === 'deduction' ? '-' : '+'}${Number(adj.amount || 0).toFixed(2)} ${currency}`,
        `${adj.date || ''} ${adj.notes || ''}`.trim(),
      ]);
    });
  }

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  applyWorksheetFormatting(
    wsSummary,
    summaryRows.length,
    [34, 18, 22, 34],
    [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }],
    false
  );
  XLSX.utils.book_append_sheet(wb, wsSummary, 'الكشف المالي للشهر');

  // Sheet 2: السجل اليومي لساعات الأوفر تايم
  const dailyRows: any[][] = [
    [`سجل ساعات الأوفر تايم اليومي - ${monthLabelAr}`, '', '', '', '', '', '', '', ''],
    ['التاريخ', 'اليوم', 'الشهر', 'الساعات', 'من - إلى', 'نوع اليوم', 'المعامل', `أجر الساعة (${currency})`, `المستحق (${currency})`, 'التصنيف', 'الملاحظات'],
  ];

  activeMonthEntries.forEach((e) => {
    dailyRows.push([
      e.date,
      e.dayNameAr,
      e.monthKey,
      Number(e.hours || 0),
      e.startTime && e.endTime ? `${e.startTime} → ${e.endTime}` : '-',
      DAY_TYPE_LABELS_AR[e.dayType] || e.dayType,
      `${e.multiplier}x`,
      Number(e.hourlyRateSnapshot || 0).toFixed(2),
      Number(e.calculatedAmount || 0).toFixed(2),
      e.category || '-',
      e.notes || '',
    ]);
  });

  dailyRows.push([
    'الإجمالي',
    `${activeMonthEntries.length} يوم`,
    selectedMonthKey,
    Number(totalHours.toFixed(2)),
    '-',
    '-',
    '-',
    '-',
    Number(totalOvertimePay.toFixed(2)),
    '-',
    '',
  ]);

  const wsDaily = XLSX.utils.aoa_to_sheet(dailyRows);
  applyWorksheetFormatting(
    wsDaily,
    dailyRows.length,
    [14, 14, 12, 12, 16, 20, 10, 16, 18, 18, 28],
    [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }],
    false
  );
  XLSX.utils.book_append_sheet(wb, wsDaily, 'السجل اليومي');

  // Sheet 3: ملخص كافة الشهور
  const monthKeys = Array.from(
    new Set([
      ...allEntries.filter((e) => !e.archived).map((e) => e.monthKey),
      ...allConfigs.map((c) => c.monthKey),
      selectedMonthKey,
    ])
  )
    .filter(Boolean)
    .sort();

  const allMonthsRows: any[][] = [
    ['ملخص المقارنة المالية لكافة الشهور المسجلة', '', '', '', '', '', ''],
    ['الشهر', 'عدد الأيام', 'ساعات الأوفر تايم', 'الراتب الكلي', 'قيمة الأوفر تايم', 'البدلات (+) / الاستقطاعات (-)', 'الصافي النهائي'],
  ];

  let grandHours = 0;
  let grandOvertime = 0;
  let grandNet = 0;

  monthKeys.forEach((mk) => {
    const cfg = allConfigs.find((c) => c.monthKey === mk);
    const mEntries = allEntries.filter((e) => !e.archived && e.monthKey === mk);
    const hrs = mEntries.reduce((a, b) => a + (Number(b.hours) || 0), 0);
    const ot = mEntries.reduce((a, b) => a + (Number(b.calculatedAmount) || 0), 0);
    const sal = Number(cfg?.totalSalary || 0);
    const adjList = cfg?.adjustments || [];
    const bon = adjList.filter((a) => a.type !== 'deduction').reduce((a, b) => a + (Number(b.amount) || 0), 0);
    const ded = adjList.filter((a) => a.type === 'deduction').reduce((a, b) => a + (Number(b.amount) || 0), 0);
    const net = sal + ot + bon - ded;
    const cur = cfg?.currency || currency;

    grandHours += hrs;
    grandOvertime += ot;
    grandNet += net;

    allMonthsRows.push([
      mk,
      mEntries.length,
      Number(hrs.toFixed(2)),
      `${sal.toFixed(2)} ${cur}`,
      `${ot.toFixed(2)} ${cur}`,
      `+${bon.toFixed(2)} / -${ded.toFixed(2)} ${cur}`,
      `${net.toFixed(2)} ${cur}`,
    ]);
  });

  allMonthsRows.push([
    'الإجمالي التراكمي',
    allEntries.filter((e) => !e.archived).length,
    Number(grandHours.toFixed(2)),
    '-',
    `${grandOvertime.toFixed(2)} ${currency}`,
    '-',
    `${grandNet.toFixed(2)} ${currency}`,
  ]);

  const wsMonths = XLSX.utils.aoa_to_sheet(allMonthsRows);
  applyWorksheetFormatting(
    wsMonths,
    allMonthsRows.length,
    [16, 14, 18, 18, 18, 26, 20],
    [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }],
    false
  );
  XLSX.utils.book_append_sheet(wb, wsMonths, 'ملخص الشهور');

  XLSX.writeFile(wb, `تقرير_الأوفر_تايم_والمالية_${selectedMonthKey}.xlsx`);
}

export interface StructureReminderExportRow {
  student: Student;
  solvedCount: number;
  totalQuestions: number;
  remainingCount: number;
  completionPercentage: number;
  overallAccuracyPercentage: number;
  missingQuestionsText: string;
  remindedInfo?: { remindedAt: string; channel: string } | null;
  messageText: string;
}

/**
 * تصدير كشف تذكير ومتابعة الطلاب في الهيكل (مع أرقام التواصل والأسئلة المتبقية ونص التذكير الجاهز)
 */
export function exportStructureRemindersExcel(
  structure: ExamStructure,
  rows: StructureReminderExportRow[]
) {
  const wb = XLSX.utils.book_new();
  const headerMeta: any[][] = [
    [`كشف متابعة وتذكير الطلاب — ${structure.title}`, '', '', '', '', '', '', '', '', ''],
    [
      'الصف / المسار:',
      `${structure.grade} (${structure.track})`,
      'المادة:',
      structure.subject,
      'الحالة:',
      getStructureStatusLabel(structure),
      'تاريخ الكشف:',
      new Date().toLocaleDateString('ar-EG'),
      '',
      '',
    ],
    [''],
    [
      'م',
      'اسم الطالب',
      'كود الطالب',
      'هاتف الطالب',
      'هاتف ولي الأمر',
      'الأسئلة المحلولة',
      'نسبة الإنجاز %',
      'متوسط الصحة %',
      'الأسئلة المتبقية',
      'حالة التذكير ونص الرسالة',
    ],
  ];

  const bodyRows = rows.map((r, idx) => [
    idx + 1,
    r.student.name,
    r.student.studentId || '-',
    r.student.phone || '-',
    r.student.parentPhone || '-',
    `${r.solvedCount} / ${r.totalQuestions} (متبقي ${r.remainingCount})`,
    `${r.completionPercentage}%`,
    `${r.overallAccuracyPercentage}%`,
    r.missingQuestionsText,
    r.remindedInfo
      ? `تم التذكير (${new Date(r.remindedInfo.remindedAt).toLocaleDateString('ar-EG')} - ${r.remindedInfo.channel})\n${r.messageText}`
      : `بانتظار التذكير\n${r.messageText}`,
  ]);

  const allRows = [...headerMeta, ...bodyRows];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  applyWorksheetFormatting(
    ws,
    allRows.length,
    [6, 24, 14, 16, 16, 22, 15, 15, 24, 46],
    [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }],
    false
  );
  XLSX.utils.book_append_sheet(wb, ws, 'كشف التذكير والمتابعة');

  const safeTitle = (structure.title || 'هيكل').replace(/[\\/:*?"<>|]/g, '_');
  XLSX.writeFile(wb, `كشف_تذكير_الطلاب_${safeTitle}.xlsx`);
}

/* ============================================================================
   TEACHER WORKSPACE EXCEL EXPORT (TASKS + TO-DO LISTS + NOTES WITH FILTERS)
   ============================================================================ */

export type WorkspaceExportScope = 'all' | 'tasks_only' | 'todo_only' | 'notes_only';
export type WorkspaceTaskStatusFilter = 'all' | 'todo' | 'in_progress' | 'active' | 'done';
export type WorkspaceTodoFilter = 'all' | 'pending' | 'done';
export type WorkspaceNotesFilter = 'all' | 'pinned';

export interface WorkspaceExportOptions {
  scope: WorkspaceExportScope;
  taskStatusFilter: WorkspaceTaskStatusFilter;
  priorityFilter: 'all' | TeacherTaskPriority;
  categoryFilter: 'all' | TeacherTaskCategory;
  todoFilter: WorkspaceTodoFilter;
  notesFilter: WorkspaceNotesFilter;
  exportLang: 'ar' | 'en';
  layoutMode?: 'mobile' | 'desktop';
}

export function filterTasksForWorkspaceExport(
  tasks: TeacherTask[],
  options: Pick<WorkspaceExportOptions, 'taskStatusFilter' | 'priorityFilter' | 'categoryFilter'>
): TeacherTask[] {
  return tasks.filter((t) => {
    if (options.taskStatusFilter === 'todo' && t.status !== 'todo') return false;
    if (options.taskStatusFilter === 'in_progress' && t.status !== 'in_progress') return false;
    if (options.taskStatusFilter === 'active' && t.status === 'done') return false;
    if (options.taskStatusFilter === 'done' && t.status !== 'done') return false;
    if (options.priorityFilter !== 'all' && t.priority !== options.priorityFilter) return false;
    if (options.categoryFilter !== 'all' && t.category !== options.categoryFilter) return false;
    return true;
  });
}

export function filterTodoItemsForWorkspaceExport(
  notes: TeacherNote[],
  todoFilter: WorkspaceTodoFilter
): Array<{
  listTitle: string;
  pinned: boolean;
  text: string;
  done: boolean;
  priority: TeacherTaskPriority;
  dueDate: string;
}> {
  const rows: Array<{
    listTitle: string;
    pinned: boolean;
    text: string;
    done: boolean;
    priority: TeacherTaskPriority;
    dueDate: string;
  }> = [];
  notes
    .filter((n) => n.noteType === 'todo_list')
    .forEach((list) => {
      (list.checklistItems || []).forEach((item) => {
        if (todoFilter === 'pending' && item.done) return;
        if (todoFilter === 'done' && !item.done) return;
        rows.push({
          listTitle: list.title,
          pinned: Boolean(list.pinned),
          text: item.text,
          done: Boolean(item.done),
          priority: item.priority || 'medium',
          dueDate: item.dueDate || '-',
        });
      });
    });
  return rows;
}

export function filterNotesForWorkspaceExport(
  notes: TeacherNote[],
  notesFilter: WorkspaceNotesFilter
): TeacherNote[] {
  return notes
    .filter((n) => n.noteType !== 'todo_list')
    .filter((n) => (notesFilter === 'pinned' ? Boolean(n.pinned) : true));
}

export function exportTeacherWorkspaceExcel({
  tasks,
  notes,
  options,
  teacherName = 'Mr. Mohamed Hesham',
}: {
  tasks: TeacherTask[];
  notes: TeacherNote[];
  options: WorkspaceExportOptions;
  teacherName?: string;
}) {
  const wb = XLSX.utils.book_new();
  const isAr = options.exportLang === 'ar';
  const isMobile = (options.layoutMode || 'desktop') === 'mobile';

  const applyDirFormatting = (
    ws: XLSX.WorkSheet,
    totalRows: number,
    colWidths: number[],
    merges: XLSX.Range[] = []
  ) => {
    (ws as any)['!views'] = [{ rightToLeft: isAr, showGridLines: true }];
    ws['!cols'] = colWidths.map((w) => ({ wch: w }));
    ws['!rows'] = Array.from({ length: totalRows }, (_, r) => ({
      hpt: r === 0 ? 32 : 24,
    }));
    if (merges.length > 0) {
      ws['!merges'] = merges;
    }
  };

  const filteredTasks =
    options.scope === 'all' || options.scope === 'tasks_only'
      ? filterTasksForWorkspaceExport(tasks, options)
      : [];
  const filteredTodos =
    options.scope === 'all' || options.scope === 'todo_only'
      ? filterTodoItemsForWorkspaceExport(notes, options.todoFilter)
      : [];
  const filteredNotes =
    options.scope === 'all' || options.scope === 'notes_only'
      ? filterNotesForWorkspaceExport(notes, options.notesFilter)
      : [];

  const statusLabel = (s: TeacherTask['status']) => {
    if (isAr) {
      return s === 'done' ? 'مكتملة' : s === 'in_progress' ? 'قيد التنفيذ' : 'مطلوبة (للتنفيذ)';
    }
    return s === 'done' ? 'Completed' : s === 'in_progress' ? 'In Progress' : 'Required (To-Do)';
  };

  const priorityLabel = (p: TeacherTaskPriority) => {
    if (isAr) {
      return p === 'high' ? 'عاجلة' : p === 'medium' ? 'متوسطة' : 'عادية';
    }
    return p === 'high' ? 'High' : p === 'medium' ? 'Medium' : 'Low';
  };

  const categoryLabel = (c: TeacherTaskCategory) => {
    if (isAr) {
      return {
        structures: 'الهياكل',
        exams: 'الامتحانات',
        students: 'الطلاب',
        finance: 'المالية',
        general: 'عام',
      }[c];
    }
    return {
      structures: 'Structures',
      exams: 'Exams',
      students: 'Students',
      finance: 'Finance',
      general: 'General',
    }[c];
  };

  const taskFilterDesc = isAr
    ? {
        all: 'جميع المهام',
        todo: 'المطلوبة فقط',
        in_progress: 'قيد التنفيذ فقط',
        active: 'النشطة (المطلوبة + قيد التنفيذ)',
        done: 'المنتهية فقط',
      }[options.taskStatusFilter]
    : {
        all: 'All Tasks',
        todo: 'Required Only',
        in_progress: 'In Progress Only',
        active: 'Active (Incomplete)',
        done: 'Completed Only',
      }[options.taskStatusFilter];

  const todayStr = new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US');

  // Sheet 1: Summary
  const doneCount = filteredTasks.filter((t) => t.status === 'done').length;
  const todoCount = filteredTasks.filter((t) => t.status === 'todo').length;
  const inProgCount = filteredTasks.filter((t) => t.status === 'in_progress').length;
  const taskPct = filteredTasks.length > 0 ? Math.round((doneCount / filteredTasks.length) * 100) : 0;

  const summaryRows: any[][] = [
    [isAr ? `تقرير مساحة عمل المعلم — ${teacherName}` : `Teacher Workspace Report — ${teacherName}`, '', '', ''],
    [isAr ? 'تاريخ التصدير:' : 'Export Date:', todayStr, isAr ? 'فلتر المهام:' : 'Task Filter:', taskFilterDesc],
    [''],
    [isAr ? 'البند' : 'Section', isAr ? 'العدد المصدّر' : 'Exported Count', isAr ? 'مؤشر الإنجاز' : 'Progress Bar', isAr ? 'ملاحظات' : 'Details'],
    [
      isAr ? 'المهام (Tasks)' : 'Tasks',
      filteredTasks.length,
      buildVisualScoreBar(taskPct, isMobile),
      isAr
        ? `مطلوبة: ${todoCount} | قيد التنفيذ: ${inProgCount} | منتهية: ${doneCount}`
        : `Required: ${todoCount} | In Progress: ${inProgCount} | Completed: ${doneCount}`,
    ],
    [
      isAr ? 'بنود To-Do' : 'To-Do Items',
      filteredTodos.length,
      buildVisualScoreBar(
        filteredTodos.length > 0
          ? Math.round((filteredTodos.filter((i) => i.done).length / filteredTodos.length) * 100)
          : 0,
        isMobile
      ),
      isAr
        ? `منجزة: ${filteredTodos.filter((i) => i.done).length} | متبقية: ${filteredTodos.filter((i) => !i.done).length}`
        : `Done: ${filteredTodos.filter((i) => i.done).length} | Pending: ${filteredTodos.filter((i) => !i.done).length}`,
    ],
    [
      isAr ? 'الملاحظات الشخصية' : 'Personal Notes',
      filteredNotes.length,
      '-',
      isAr
        ? `مثبتة: ${filteredNotes.filter((n) => n.pinned).length}`
        : `Pinned: ${filteredNotes.filter((n) => n.pinned).length}`,
    ],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  applyDirFormatting(
    wsSummary,
    summaryRows.length,
    [24, 16, 26, 40],
    [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }]
  );
  XLSX.utils.book_append_sheet(wb, wsSummary, isAr ? 'ملخص مساحة العمل' : 'Summary');

  // Sheet 2: Tasks
  if (options.scope === 'all' || options.scope === 'tasks_only') {
    const taskHeader = isAr
      ? [
          'م',
          'عنوان المهمة',
          'الحالة',
          'الأولوية',
          'التصنيف',
          'الهيكل المرتبط',
          'الخطوات الفرعية',
          'تاريخ الاستحقاق',
          'تاريخ الإنجاز',
          'التفاصيل',
        ]
      : [
          '#',
          'Task Title',
          'Status',
          'Priority',
          'Category',
          'Linked Structure',
          'Subtasks',
          'Due Date',
          'Completed At',
          'Description',
        ];

    const taskBody =
      filteredTasks.length === 0
        ? [[isAr ? 'لا توجد مهام مطابقة للفلتر المحدد' : 'No tasks match the selected filter']]
        : filteredTasks.map((t, idx) => {
            const subs = t.subtasks || [];
            const subDone = subs.filter((s) => s.done).length;
            const subText =
              subs.length === 0
                ? '-'
                : `${subDone}/${subs.length} (${subs.map((s) => `${s.done ? '✓' : '○'} ${s.text}`).join(' | ')})`;
            return [
              idx + 1,
              t.title,
              statusLabel(t.status),
              priorityLabel(t.priority),
              categoryLabel(t.category),
              t.linkedStructureTitle || '-',
              subText,
              t.dueDate || '-',
              t.completedAt ? t.completedAt.slice(0, 10) : '-',
              t.description || '-',
            ];
          });

    const taskSheetRows = [
      [isAr ? `كشف المهام — ${taskFilterDesc}` : `Tasks Sheet — ${taskFilterDesc}`, '', '', '', '', '', '', '', '', ''],
      taskHeader,
      ...taskBody,
    ];
    const wsTasks = XLSX.utils.aoa_to_sheet(taskSheetRows);
    applyDirFormatting(
      wsTasks,
      taskSheetRows.length,
      [6, 30, 18, 12, 14, 24, 34, 14, 14, 38],
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }]
    );
    XLSX.utils.book_append_sheet(wb, wsTasks, isAr ? 'المهام' : 'Tasks');
  }

  // Sheet 3: To-Do Lists
  if (options.scope === 'all' || options.scope === 'todo_only') {
    const todoHeader = isAr
      ? ['م', 'اسم القائمة', 'بند To-Do', 'الحالة', 'الأولوية', 'التاريخ']
      : ['#', 'List Title', 'To-Do Item', 'Status', 'Priority', 'Due Date'];

    const todoBody =
      filteredTodos.length === 0
        ? [[isAr ? 'لا توجد بنود To-Do مطابقة للفلتر' : 'No matching To-Do items']]
        : filteredTodos.map((item, idx) => [
            idx + 1,
            item.listTitle,
            item.text,
            item.done ? (isAr ? 'منجز' : 'Done') : (isAr ? 'مطلوب' : 'Pending'),
            priorityLabel(item.priority),
            item.dueDate,
          ]);

    const todoRows = [
      [isAr ? 'كشف قوائم To-Do السريعة' : 'Quick To-Do Lists', '', '', '', '', ''],
      todoHeader,
      ...todoBody,
    ];
    const wsTodo = XLSX.utils.aoa_to_sheet(todoRows);
    applyDirFormatting(
      wsTodo,
      todoRows.length,
      [6, 26, 40, 14, 12, 14],
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }]
    );
    XLSX.utils.book_append_sheet(wb, wsTodo, 'To-Do');
  }

  // Sheet 4: Personal Notes
  if (options.scope === 'all' || options.scope === 'notes_only') {
    const notesHeader = isAr
      ? ['م', 'عنوان الملاحظة', 'التصنيف', 'مثبتة؟', 'تاريخ التحديث', 'المحتوى']
      : ['#', 'Note Title', 'Category', 'Pinned', 'Updated', 'Content'];

    const notesBody =
      filteredNotes.length === 0
        ? [[isAr ? 'لا توجد ملاحظات مطابقة للفلتر' : 'No matching notes']]
        : filteredNotes.map((n, idx) => [
            idx + 1,
            n.title,
            n.category || (isAr ? 'عام' : 'General'),
            n.pinned ? (isAr ? 'نعم' : 'Yes') : (isAr ? 'لا' : 'No'),
            (n.updatedAt || n.createdAt).slice(0, 10),
            n.content || '-',
          ]);

    const notesRows = [
      [isAr ? 'مفكرة وملاحظات المعلم' : 'Teacher Personal Notes', '', '', '', '', ''],
      notesHeader,
      ...notesBody,
    ];
    const wsNotes = XLSX.utils.aoa_to_sheet(notesRows);
    applyDirFormatting(
      wsNotes,
      notesRows.length,
      [6, 28, 16, 10, 14, 52],
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }]
    );
    XLSX.utils.book_append_sheet(wb, wsNotes, isAr ? 'الملاحظات' : 'Notes');
  }

  const fileTag =
    options.scope === 'tasks_only'
      ? options.taskStatusFilter
      : options.scope;
  const filename = isAr
    ? `مساحة_عمل_المعلم_${fileTag}_${new Date().toISOString().slice(0, 10)}.xlsx`
    : `Teacher_Workspace_${fileTag}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  XLSX.writeFile(wb, filename);
}




