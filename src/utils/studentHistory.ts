import {
  Exam,
  ExamResult,
  ExamStructure,
  GradingScaleItem,
  Student,
  StudentEnrollmentPeriod,
  StudentEnrollmentStatus,
  StudentStructureProgress,
} from '../types';
import { calculateStudentStats } from './grading';
import { getEffectiveEnrollmentStatus } from './studentStatus';

export interface AcademicPeriodSummary {
  key: string;
  academicYear: string;
  term: string;
  grade: string;
  track?: string;
  group?: string;
  status?: StudentEnrollmentStatus;
  isCurrent: boolean;
  notes?: string;
  startedAt?: string;
  endedAt?: string;
  results: ExamResult[];
  structures: StudentStructureProgress[];
  examsCount: number;
  averagePercentage: number;
  passRate: number;
  structuresCount: number;
  avgStructureAccuracy: number;
}

export function normalizePersonName(name: string): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function buildPeriodKey(academicYear?: string, term?: string): string {
  const y = (academicYear || '').trim() || 'غير محدد';
  const t = (term || '').trim() || 'غير محدد';
  return `${y}__${t}`;
}

export function getAllKnownPeriodsForStudent(student: Student): Array<{
  academicYear: string;
  term: string;
  grade: string;
  track?: string;
  group?: string;
}> {
  const periods: Array<{
    academicYear: string;
    term: string;
    grade: string;
    track?: string;
    group?: string;
  }> = [];

  if (student.academicYear || student.term || student.grade) {
    periods.push({
      academicYear: student.academicYear || '',
      term: student.term || '',
      grade: student.grade || '',
      track: student.track,
      group: student.group,
    });
  }

  if (Array.isArray(student.enrollmentHistory)) {
    for (const h of student.enrollmentHistory) {
      periods.push({
        academicYear: h.academicYear || '',
        term: h.term || '',
        grade: h.grade || '',
        track: h.track,
        group: h.group,
      });
    }
  }

  return periods;
}

/**
 * Checks whether a student belongs to a given term (via current stage,
 * enrollment history, or ANY recorded exam/structure activity in that term).
 * Ensures lifelong student profiles never vanish when switching terms in reports.
 */
export function studentBelongsToTerm(
  student: Student,
  selectedTerm: string,
  options?: {
    studentResults?: ExamResult[];
    examMap?: Map<string, Exam>;
    studentStructures?: StudentStructureProgress[];
    selectedAcademicYear?: string;
  }
): boolean {
  const filterTerm = selectedTerm && selectedTerm !== 'الكل' ? selectedTerm : '';
  const filterYear =
    options?.selectedAcademicYear && options.selectedAcademicYear !== 'الكل'
      ? options.selectedAcademicYear
      : '';

  if (!filterTerm && !filterYear) return true;

  // 1. Current stage or enrollment history match
  const periods = getAllKnownPeriodsForStudent(student);
  const matchesPeriod = periods.some((p) => {
    const termOk = !filterTerm || !p.term || p.term === filterTerm;
    const yearOk = !filterYear || !p.academicYear || p.academicYear === filterYear;
    return termOk && yearOk;
  });
  if (matchesPeriod) return true;

  // 2. Actual exam results recorded in that term/year
  if (options?.studentResults && options?.examMap) {
    const hasExamInPeriod = options.studentResults.some((r) => {
      const ex = options.examMap!.get(r.examId);
      if (!ex) return false;
      const termOk = !filterTerm || !ex.term || ex.term === filterTerm;
      const yearOk = !filterYear || !ex.academicYear || ex.academicYear === filterYear;
      return termOk && yearOk;
    });
    if (hasExamInPeriod) return true;
  }

  // 3. Actual structure progress recorded in that term/year
  if (options?.studentStructures) {
    const hasStructInPeriod = options.studentStructures.some((sp) => {
      const termOk = !filterTerm || !sp.term || sp.term === filterTerm;
      const yearOk = !filterYear || !sp.academicYear || sp.academicYear === filterYear;
      return termOk && yearOk;
    });
    if (hasStructInPeriod) return true;
  }

  return false;
}

/**
 * Checks whether a student belongs to a structure's cohort without
 * hiding lifelong students who started in an earlier term/year.
 */
export function studentMatchesStructureCohort(
  student: Student,
  structure: Pick<ExamStructure, 'grade' | 'track' | 'term' | 'academicYear' | 'group'>,
  hasProgress: boolean
): boolean {
  if (hasProgress) return true;

  const periods = getAllKnownPeriodsForStudent(student);

  // Exact historical or current period match (grade + track + term + year)
  const exactMatch = periods.some((p) => {
    if (p.grade !== structure.grade) return false;
    if (p.track && structure.track && p.track !== structure.track) return false;
    if (p.term && structure.term && p.term !== structure.term) return false;
    if (p.academicYear && structure.academicYear && p.academicYear !== structure.academicYear) {
      return false;
    }
    return true;
  });
  if (exactMatch) return true;

  // Lifelong continuity fallback: active students in the SAME grade & track
  // remain visible across Terms 1, 2, 3 of the same academic year (even before
  // formal promotion), so teachers never have to duplicate student files.
  const effStatus = getEffectiveEnrollmentStatus(student);
  if (effStatus === 'active' || effStatus === 'paused') {
    if (student.grade === structure.grade) {
      if (student.track && structure.track && student.track !== structure.track) {
        return false;
      }
      if (
        !student.academicYear ||
        !structure.academicYear ||
        student.academicYear === structure.academicYear
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Archives the student's current academic stage into enrollmentHistory (deduplicated)
 * and returns a clean new history array without losing any prior records.
 */
export function appendPeriodToHistory(
  student: Student,
  endedAtIso: string,
  overrideNotes?: string
): StudentEnrollmentPeriod[] {
  const existing = Array.isArray(student.enrollmentHistory)
    ? [...student.enrollmentHistory]
    : [];

  const curYear = (student.academicYear || '').trim();
  const curTerm = (student.term || '').trim();
  const curGrade = (student.grade || '').trim();

  if (!curYear && !curTerm && !curGrade) {
    return existing;
  }

  const periodId = `${curYear || 'yr'}_${curTerm || 'tm'}_${curGrade || 'gr'}`.replace(
    /\s+/g,
    '_'
  );

  const alreadyIdx = existing.findIndex(
    (h) =>
      (h.academicYear || '').trim() === curYear &&
      (h.term || '').trim() === curTerm &&
      (h.grade || '').trim() === curGrade
  );

  const entry: StudentEnrollmentPeriod = {
    id: alreadyIdx >= 0 ? existing[alreadyIdx].id : periodId,
    academicYear: curYear,
    term: curTerm,
    grade: curGrade,
    track: student.track || '',
    group: student.group || '',
    status: getEffectiveEnrollmentStatus(student),
    startedAt:
      alreadyIdx >= 0 ? existing[alreadyIdx].startedAt : student.createdAt || endedAtIso,
    endedAt: endedAtIso,
    notes: overrideNotes ?? (alreadyIdx >= 0 ? existing[alreadyIdx].notes : student.enrollmentStatusNote || ''),
  };

  if (alreadyIdx >= 0) {
    existing[alreadyIdx] = entry;
  } else {
    existing.push(entry);
  }

  return existing;
}

export function getTermOrder(term?: string): number {
  const t = (term || '').trim();
  if (t.includes('الأول') || t.toLowerCase().includes('1')) return 1;
  if (t.includes('الثاني') || t.toLowerCase().includes('2')) return 2;
  if (t.includes('الثالث') || t.toLowerCase().includes('3')) return 3;
  return 0;
}

export function getNextYearLabel(currentYear: string, yearsList: string[]): string {
  const match = (currentYear || '').match(/(\d{4})\s*-\s*(\d{4})/);
  if (match) {
    const start = Number(match[1]) + 1;
    const end = Number(match[2]) + 1;
    const candidate = `${start} - ${end}`;
    if (yearsList.includes(candidate)) return candidate;
    return candidate;
  }
  const idx = yearsList.indexOf(currentYear);
  if (idx >= 0 && idx + 1 < yearsList.length) {
    return yearsList[idx + 1];
  }
  return yearsList[0] || currentYear;
}

export function getNextGradeLabel(currentGrade: string, gradesList: string[]): string {
  const idx = gradesList.indexOf(currentGrade);
  if (idx >= 0 && idx + 1 < gradesList.length && gradesList[idx + 1] !== 'أخرى') {
    return gradesList[idx + 1];
  }
  return currentGrade;
}

export function getNextTermSuggestion(
  currentTerm: string,
  currentYear: string,
  currentGrade: string,
  termsList: string[],
  yearsList: string[],
  gradesList: string[]
): { academicYear: string; term: string; grade: string; isNewYear: boolean } {
  const tIdx = termsList.indexOf(currentTerm);
  if (tIdx >= 0 && tIdx < termsList.length - 1) {
    return {
      academicYear: currentYear || yearsList[0] || '2025 - 2026',
      term: termsList[tIdx + 1],
      grade: currentGrade,
      isNewYear: false,
    };
  }
  return {
    academicYear: getNextYearLabel(currentYear || yearsList[0] || '2025 - 2026', yearsList),
    term: termsList[0] || 'الفصل الأول',
    grade: getNextGradeLabel(currentGrade, gradesList),
    isNewYear: true,
  };
}

/**
 * Builds a complete, lifelong timeline of every academic period (Year + Term)
 * associated with a student — merging current stage, enrollmentHistory, exam results,
 * and structure progress.
 */
export function buildStudentAcademicPeriods(params: {
  student: Student;
  results: ExamResult[];
  exams: Exam[];
  structureProgress: StudentStructureProgress[];
  gradingScale: GradingScaleItem[];
}): AcademicPeriodSummary[] {
  const { student, results, exams, structureProgress, gradingScale } = params;
  const examMap = new Map(exams.map((e) => [e.id, e]));
  const bucket = new Map<string, AcademicPeriodSummary>();

  const currentKey = buildPeriodKey(student.academicYear, student.term);

  const ensureBucket = (
    academicYear?: string,
    term?: string,
    grade?: string,
    track?: string,
    group?: string
  ): AcademicPeriodSummary => {
    const y = (academicYear || '').trim() || 'غير محدد';
    const t = (term || '').trim() || 'غير محدد';
    const key = buildPeriodKey(y, t);
    const existing = bucket.get(key);
    if (existing) {
      if ((!existing.grade || existing.grade === 'غير محدد') && grade) existing.grade = grade;
      if (!existing.track && track) existing.track = track;
      if (!existing.group && group) existing.group = group;
      return existing;
    }
    const created: AcademicPeriodSummary = {
      key,
      academicYear: y,
      term: t,
      grade: grade || student.grade || '',
      track: track || student.track,
      group: group || student.group,
      isCurrent: key === currentKey,
      results: [],
      structures: [],
      examsCount: 0,
      averagePercentage: 0,
      passRate: 0,
      structuresCount: 0,
      avgStructureAccuracy: 0,
    };
    bucket.set(key, created);
    return created;
  };

  // 1. Ensure current stage exists
  if (student.academicYear || student.term) {
    const cur = ensureBucket(
      student.academicYear,
      student.term,
      student.grade,
      student.track,
      student.group
    );
    cur.isCurrent = true;
    cur.status = getEffectiveEnrollmentStatus(student);
    cur.notes = student.enrollmentStatusNote;
  }

  // 2. Ensure all archived history entries exist
  if (Array.isArray(student.enrollmentHistory)) {
    for (const h of student.enrollmentHistory) {
      const entry = ensureBucket(h.academicYear, h.term, h.grade, h.track, h.group);
      if (!entry.isCurrent) {
        entry.status = h.status;
        entry.notes = h.notes || entry.notes;
        entry.startedAt = h.startedAt;
        entry.endedAt = h.endedAt;
      }
    }
  }

  // 3. Assign every ExamResult to its exam's period (fallback: student's current stage)
  for (const res of results) {
    const ex = examMap.get(res.examId);
    const entry = ensureBucket(
      ex?.academicYear || student.academicYear,
      ex?.term || student.term,
      ex?.grade || student.grade,
      ex?.track || student.track,
      ex?.group || student.group
    );
    entry.results.push(res);
  }

  // 4. Assign every StructureProgress record to its own period
  for (const sp of structureProgress) {
    const entry = ensureBucket(sp.academicYear, sp.term, sp.grade, sp.track, sp.group);
    entry.structures.push(sp);
  }

  // 5. Compute stats for each period
  const list = Array.from(bucket.values()).map((entry) => {
    const stats = calculateStudentStats(entry.results, gradingScale);
    const avgStruct =
      entry.structures.length > 0
        ? Math.round(
            (entry.structures.reduce(
              (acc, sp) => acc + (Number(sp.overallAccuracyPercentage) || 0),
              0
            ) /
              entry.structures.length) *
              10
          ) / 10
        : 0;
    return {
      ...entry,
      examsCount: stats.totalExams,
      averagePercentage: stats.averagePercentage,
      passRate: stats.passRate,
      structuresCount: entry.structures.length,
      avgStructureAccuracy: avgStruct,
    };
  });

  // Sort chronologically (oldest → newest, current last)
  list.sort((a, b) => {
    const yearCmp = a.academicYear.localeCompare(b.academicYear, 'en');
    if (yearCmp !== 0) {
      if (a.academicYear === 'غير محدد') return -1;
      if (b.academicYear === 'غير محدد') return 1;
      return yearCmp;
    }
    const termCmp = getTermOrder(a.term) - getTermOrder(b.term);
    if (termCmp !== 0) return termCmp;
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? 1 : -1;
    return a.term.localeCompare(b.term, 'ar');
  });

  return list;
}
