import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Compass,
  GraduationCap,
  Layers,
  Search,
  Sparkles,
  Users,
  X,
  Info,
} from 'lucide-react';
import { Student, StudentEnrollmentStatus, TeacherSettings } from '../types';
import {
  ACADEMIC_TERMS,
  ACADEMIC_TRACKS,
  ACADEMIC_YEARS,
  UAE_GRADES,
} from '../services/firebase';
import {
  getNextGradeLabel,
  getNextTermSuggestion,
  getNextYearLabel,
} from '../utils/studentHistory';
import { ENROLLMENT_STATUS_LIST, getEffectiveEnrollmentStatus } from '../utils/studentStatus';
import {
  translateGrade,
  translateTerm,
  translateTrack,
  useLanguage,
} from '../utils/i18n';

export interface PromoteTargetPayload {
  academicYear: string;
  term: string;
  grade?: string; // undefined => keep each student's current grade
  track?: string; // undefined => keep each student's current track
  advanceGradePerStudent?: boolean; // true => each student moves up one grade
  status: StudentEnrollmentStatus;
  notes?: string;
}

interface PromoteStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidates: Student[];
  settings: TeacherSettings;
  singleStudentMode?: boolean;
  onConfirmPromote: (selectedStudents: Student[], target: PromoteTargetPayload) => Promise<void>;
}

export const PromoteStudentsModal: React.FC<PromoteStudentsModalProps> = ({
  isOpen,
  onClose,
  candidates,
  settings,
  singleStudentMode = false,
  onConfirmPromote,
}) => {
  const { lang, dir, tr } = useLanguage();
  const gradeList = settings?.grades?.length ? settings.grades : UAE_GRADES;

  const anchorStudent = candidates[0] || null;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [targetYear, setTargetYear] = useState(ACADEMIC_YEARS[0]);
  const [targetTerm, setTargetTerm] = useState(ACADEMIC_TERMS[1] || ACADEMIC_TERMS[0]);
  const [gradeMode, setGradeMode] = useState<'keep' | 'advance_each' | 'specific'>('keep');
  const [specificGrade, setSpecificGrade] = useState(gradeList[0]);
  const [trackMode, setTrackMode] = useState<'keep' | 'specific'>('keep');
  const [specificTrack, setSpecificTrack] = useState(ACADEMIC_TRACKS[0]);
  const [targetStatus, setTargetStatus] = useState<StudentEnrollmentStatus>('active');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setNotes('');
    setSearchQuery('');
    setTargetStatus('active');
    setTrackMode('keep');

    const activeDefaults = singleStudentMode
      ? candidates.map((s) => s.id)
      : candidates
          .filter((s) => getEffectiveEnrollmentStatus(s) !== 'withdrawn')
          .map((s) => s.id);
    setSelectedIds(activeDefaults.length > 0 ? activeDefaults : candidates.map((s) => s.id));

    if (anchorStudent) {
      const suggestion = getNextTermSuggestion(
        anchorStudent.term || ACADEMIC_TERMS[0],
        anchorStudent.academicYear || ACADEMIC_YEARS[0],
        anchorStudent.grade || gradeList[0],
        ACADEMIC_TERMS,
        ACADEMIC_YEARS,
        gradeList
      );
      setTargetYear(suggestion.academicYear);
      setTargetTerm(suggestion.term);
      setSpecificGrade(suggestion.grade);
      setSpecificTrack(anchorStudent.track || ACADEMIC_TRACKS[0]);
      setGradeMode(suggestion.isNewYear ? (singleStudentMode ? 'specific' : 'advance_each') : 'keep');
    } else {
      setTargetYear(ACADEMIC_YEARS[0]);
      setTargetTerm(ACADEMIC_TERMS[1] || ACADEMIC_TERMS[0]);
      setGradeMode('keep');
      setSpecificGrade(gradeList[0]);
      setSpecificTrack(ACADEMIC_TRACKS[0]);
    }
  }, [isOpen, candidates, singleStudentMode]);

  const yearOptions = useMemo(() => {
    const set = new Set([...ACADEMIC_YEARS, targetYear]);
    candidates.forEach((s) => {
      if (s.academicYear) set.add(s.academicYear);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [candidates, targetYear]);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        (s.grade || '').toLowerCase().includes(q)
    );
  }, [candidates, searchQuery]);

  if (!isOpen) return null;

  const selectedStudents = candidates.filter((s) => selectedIds.includes(s.id));

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const applyPreset = (preset: 'term2' | 'term3' | 'next_year') => {
    const baseYear = anchorStudent?.academicYear || ACADEMIC_YEARS[0];
    if (preset === 'term2') {
      setTargetYear(baseYear);
      setTargetTerm(ACADEMIC_TERMS[1] || 'الفصل الثاني');
      setGradeMode('keep');
    } else if (preset === 'term3') {
      setTargetYear(baseYear);
      setTargetTerm(ACADEMIC_TERMS[2] || 'الفصل الثالث');
      setGradeMode('keep');
    } else {
      const nextYr = getNextYearLabel(baseYear, yearOptions);
      setTargetYear(nextYr);
      setTargetTerm(ACADEMIC_TERMS[0] || 'الفصل الأول');
      if (singleStudentMode && anchorStudent) {
        setGradeMode('specific');
        setSpecificGrade(getNextGradeLabel(anchorStudent.grade, gradeList));
      } else {
        setGradeMode('advance_each');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStudents.length === 0) {
      setError(tr('يرجى اختيار طالب واحد على الأقل', 'Please select at least one student'));
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      await onConfirmPromote(selectedStudents, {
        academicYear: targetYear,
        term: targetTerm,
        grade: gradeMode === 'specific' ? specificGrade : undefined,
        advanceGradePerStudent: gradeMode === 'advance_each',
        track: trackMode === 'specific' ? specificTrack : undefined,
        status: targetStatus,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(
        err?.message ||
          tr('تعذر إتمام الترقية، يرجى المحاولة مرة أخرى', 'Failed to promote students. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={dir}
      className="fixed inset-0 z-50 flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-hidden animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] text-start">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-l from-amber-500/15 via-orange-500/10 to-transparent border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500 text-slate-950 shadow-sm shrink-0">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black text-slate-900 dark:text-white truncate">
                {singleStudentMode && anchorStudent
                  ? tr(`نقل / ترقية: ${anchorStudent.name}`, `Promote / Advance: ${anchorStudent.name}`)
                  : tr(
                      'ترقية / نقل الطلاب لفصل أو عام دراسي جديد',
                      'Promote / Move Students to New Term or Year'
                    )}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(
                  'نفس ملف الطالب الدائم بدون تكرار — مع حفظ كامل السجل السابق تلقائياً',
                  'Same permanent lifelong profile — full prior history archived automatically'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title={tr('إغلاق', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-5 space-y-4">
          {/* Lifelong Continuity Reassurance Banner */}
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
            <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="block mb-0.5">
                {tr(
                  'ملف واحد مستمر مدى الحياة لكل طالب (لا يتم إنشاء ملفات جديدة)',
                  'One lifelong permanent file per student (no duplicate records)'
                )}
              </strong>
              <span>
                {tr(
                  'سيحتفظ كل طالب بنفس رقمه التعريفي وجميع امتحاناته ونتائجه وهياكله السابقة، مع أرشفة المرحلة الحالية تلقائياً في المسار الدراسي الكامل للطالب.',
                  'Every student keeps the exact same ID and all past exams, scores, and structures while archiving their current stage inside their complete academic timeline.'
                )}
              </span>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
              {tr('اختيار سريع للانتقال:', 'Quick Transition Presets:')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => applyPreset('term2')}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-amber-500 hover:bg-amber-500/10 text-slate-800 dark:text-slate-100 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5 text-amber-500" />
                <span>{tr('الانتقال للفصل الثاني', 'Move to Term 2')}</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('term3')}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-amber-500 hover:bg-amber-500/10 text-slate-800 dark:text-slate-100 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5 text-orange-500" />
                <span>{tr('الانتقال للفصل الثالث', 'Move to Term 3')}</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('next_year')}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:border-indigo-500 text-indigo-800 dark:text-indigo-200 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <GraduationCap className="w-3.5 h-3.5 text-indigo-500" />
                <span>{tr('عام جديد + صف تالٍ', 'Next Year + Next Grade')}</span>
              </button>
            </div>
          </div>

          {/* Target Period Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-500" />
                <span>{tr('السنة الدراسية الجديدة', 'Target Academic Year')}</span>
              </label>
              <select
                value={targetYear}
                onChange={(e) => setTargetYear(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-500" />
                <span>{tr('الفصل الدراسي الجديد', 'Target Term')}</span>
              </label>
              <select
                value={targetTerm}
                onChange={(e) => setTargetTerm(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                {ACADEMIC_TERMS.map((t) => (
                  <option key={t} value={t}>
                    {translateTerm(t, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Grade option */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-amber-500" />
                <span>{tr('الصف الدراسي الجديد', 'Target Grade')}</span>
              </label>
              <select
                value={gradeMode}
                onChange={(e) => setGradeMode(e.target.value as 'keep' | 'advance_each' | 'specific')}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                <option value="keep">
                  {tr('إبقاء الصف كما هو (نفس الصف)', 'Keep current grade')}
                </option>
                {!singleStudentMode && (
                  <option value="advance_each">
                    {tr('ترقية كل طالب تلقائياً للصف التالي', 'Advance each student +1 grade')}
                  </option>
                )}
                <option value="specific">
                  {tr('تحديد صف معيّن', 'Choose a specific grade')}
                </option>
              </select>
              {gradeMode === 'specific' && (
                <select
                  value={specificGrade}
                  onChange={(e) => setSpecificGrade(e.target.value)}
                  className="w-full mt-2 px-3 py-2 bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-600 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  {gradeList.map((g) => (
                    <option key={g} value={g}>
                      {translateGrade(g, lang)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Track option */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-amber-500" />
                <span>{tr('المسار', 'Track')}</span>
              </label>
              <select
                value={trackMode}
                onChange={(e) => setTrackMode(e.target.value as 'keep' | 'specific')}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                <option value="keep">
                  {tr('إبقاء المسار كما هو', 'Keep current track')}
                </option>
                <option value="specific">
                  {tr('تغيير المسار إلى...', 'Change track to...')}
                </option>
              </select>
              {trackMode === 'specific' && (
                <select
                  value={specificTrack}
                  onChange={(e) => setSpecificTrack(e.target.value)}
                  className="w-full mt-2 px-3 py-2 bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-600 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  {ACADEMIC_TRACKS.map((trk) => (
                    <option key={trk} value={trk}>
                      {translateTrack(trk, lang)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Status */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>{tr('حالة الملف بعد الانتقال', 'File Status After Transition')}</span>
              </label>
              <select
                value={targetStatus}
                onChange={(e) => setTargetStatus(e.target.value as StudentEnrollmentStatus)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                {ENROLLMENT_STATUS_LIST.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {lang === 'en' ? opt.labelEn : opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Optional Note */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('ملاحظة أرشفة الفترة السابقة (اختياري)', 'Archive Note (Optional)')}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={tr('مثال: أتم الفصل الأول بنجاح', 'e.g. Completed Term 1 successfully')}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Bulk Student Selection List */}
          {!singleStudentMode && (
            <div className="space-y-2.5 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-100">
                  <Users className="w-4 h-4 text-amber-500" />
                  <span>
                    {tr('اختر الطلاب المطلوب نقلهم:', 'Select Students to Advance:')} (
                    <span className="font-mono text-amber-600 dark:text-amber-400">
                      {selectedIds.length} / {candidates.length}
                    </span>
                    )
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(candidates.map((s) => s.id))}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/15 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {tr('تحديد الكل', 'Select All')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(
                        candidates
                          .filter((s) => getEffectiveEnrollmentStatus(s) === 'active')
                          .map((s) => s.id)
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  >
                    {tr('الفعالون فقط', 'Active Only')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold text-slate-500 dark:text-slate-400 cursor-pointer"
                  >
                    {tr('إلغاء الكل', 'Clear')}
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('ابحث باسم الطالب أو ID أو الصف...', 'Search student name, ID, or grade...')}
                  className="w-full ps-8 pe-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>

              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl">
                {filteredCandidates.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  const previewGrade =
                    gradeMode === 'specific'
                      ? specificGrade
                      : gradeMode === 'advance_each'
                      ? getNextGradeLabel(s.grade, gradeList)
                      : s.grade;
                  return (
                    <label
                      key={s.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-amber-50/70 dark:bg-amber-950/20'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(s.id)}
                          className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white truncate">
                            {s.name}{' '}
                            <span className="font-mono text-[10px] text-slate-400">
                              #{s.studentId}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {translateGrade(s.grade, lang)} ·{' '}
                            {s.term ? translateTerm(s.term, lang) : '-'} · {s.academicYear || '-'}
                          </div>
                        </div>
                      </div>
                      {checked && (
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 px-2 py-0.5 rounded-lg shrink-0">
                          → {translateGrade(previewGrade, lang)} · {translateTerm(targetTerm, lang)}
                        </span>
                      )}
                    </label>
                  );
                })}
                {filteredCandidates.length === 0 && (
                  <div className="py-6 text-center text-xs text-slate-400">
                    {tr('لا يوجد طلاب مطابقون للبحث', 'No matching students found')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Single Student Preview */}
          {singleStudentMode && anchorStudent && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] text-slate-400 block">
                  {tr('سيتم أرشفة المرحلة الحالية:', 'Current stage to archive:')}
                </span>
                <strong className="text-slate-800 dark:text-slate-200">
                  {translateGrade(anchorStudent.grade, lang)} ·{' '}
                  {anchorStudent.term ? translateTerm(anchorStudent.term, lang) : tr('غير محدد', 'Unset')} ·{' '}
                  {anchorStudent.academicYear || tr('غير محدد', 'Unset')}
                </strong>
              </div>
              <span className="text-amber-500 font-black">←</span>
              <div>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 block font-bold">
                  {tr('المرحلة الجديدة على نفس الملف:', 'New stage on same file:')}
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {translateGrade(
                    gradeMode === 'specific' ? specificGrade : anchorStudent.grade,
                    lang
                  )}{' '}
                  · {translateTerm(targetTerm, lang)} · {targetYear}
                </strong>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {tr('إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || selectedStudents.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? tr('جارٍ الحفظ والأرشفة...', 'Saving & Archiving...')
                  : singleStudentMode
                  ? tr('تأكيد النقل على نفس الملف', 'Confirm Move on Same File')
                  : tr(
                      `تأكيد نقل (${selectedStudents.length}) طالب`,
                      `Confirm Move (${selectedStudents.length})`
                    )}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
