import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Users,
  FileSpreadsheet,
  CheckSquare,
  BarChart3,
  Settings as SettingsIcon,
  Search,
  UserPlus,
  FileDown,
  Download,
  Menu,
  X,
  Sun,
  Moon,
  LogOut,
  RefreshCw,
  RotateCcw,
  History,
  Sparkles,
  Layers,
  Wallet,
  BellRing,
  Kanban,
  BookOpen,
  Video,
  Radio,
  Shield,
  ArrowRight,
  Eye,
  Pencil,
} from 'lucide-react';

import {
  Student,
  Exam,
  ExamResult,
  TeacherSettings,
  ResultAttachment,
  StudentEnrollmentStatus,
  ExamStructure,
  StudentStructureProgress,
  OvertimeEntry,
  OvertimeMonthlyConfig,
  TeacherTask,
  TeacherNote,
  LessonSummaryData,
  LessonVideoProject,
  AllowedUserRecord,
  PlatformRole,
} from './types';

import {
  saveLocalStudentStatus,
  ENROLLMENT_STATUS_META,
} from './utils/studentStatus';

import {
  loadViewState,
  saveViewState,
  clearViewState,
  getLastActivity,
  recordLastActivity,
  clearLastActivity,
  clearAllActivityAndDrafts,
} from './utils/activityTracker';

import {
  signInWithGoogle,
  signOutTeacher,
  subscribeToAuth,
  type VerifiedTeacherUser,
  getTeacherSettings,
  saveTeacherSettings,
  subscribeToRealtimeData,
  syncAllDataFromFirestore,
  addStudent,
  updateStudent,
  deleteStudent,
  promoteStudentsToNewPeriod,
  addExam,
  updateExam,
  deleteExam,
  saveBatchResults,
  deleteResult,
  updateSingleResult,
  addStructure,
  updateStructure,
  deleteStructure,
  saveStudentStructureProgress,
  saveBatchStudentStructureProgress,
  deleteStudentStructureProgress,
  deleteStudentsFromStructure,
  restoreStudentsToStructure,
  saveOvertimeEntry,
  archiveOvertimeEntry,
  deleteOvertimeEntryPermanently,
  saveOvertimeMonthlyConfig,
  importOvertimeBackupMerge,
  saveTeacherTask,
  deleteTeacherTask,
  saveTeacherNote,
  deleteTeacherNote,
  saveLessonSummary,
  deleteLessonSummary,
  saveLessonVideo,
  deleteLessonVideo,
  seedSampleData,
  clearAllData,
  DEFAULT_SETTINGS,
  getWorkspaceDefaultSettings,
  getStoredTeacherSession,
  saveTeacherSession,
  clearTeacherSession,
  isAllowedEmail,
  setActiveWorkspace,
  resetActiveWorkspace,
  getWorkspaceState,
  subscribeWorkspaceContext,
  isSuperAdminEmail,
  SUPER_ADMIN_EMAIL,
} from './services/firebase';

/* =========================================================
   VIEWS
   ========================================================= */

import { DashboardView } from './components/DashboardView';
import { StudentsView } from './components/StudentsView';
import { StudentProfileView } from './components/StudentProfileView';
import { ExamsView } from './components/ExamsView';
import { StructuresView } from './components/StructuresView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { OvertimeView } from './components/OvertimeView';
import { TeacherWorkspaceView } from './components/TeacherWorkspaceView';
import { LessonSummariesView } from './components/LessonSummariesView';
import { LessonVideoView } from './components/LessonVideoView';
import { AdminPanelView } from './components/AdminPanelView';
import { ProfileModal } from './components/ProfileModal';
import HeshamExamApp from './hesham-exam/App';

/* =========================================================
   MODALS / UTILITIES / AUTH
   ========================================================= */

import { StudentFormModal } from './components/StudentFormModal';
import { ExamFormModal } from './components/ExamFormModal';
import { ScoreEntryModal } from './components/ScoreEntryModal';
import { QuickSearchModal } from './components/QuickSearchModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ExcelExportModal } from './components/ExcelExportModal';
import { SmartAlertsDrawerModal } from './components/SmartAlertsCenter';
import { QuranRadioPlayer, openQuranRadioModal } from './components/QuranRadioPlayer';
import { StructureReminderModal } from './components/StructureReminderModal';
import {
  computeStructureExamAlerts,
  StructureSmartAlert,
  ReadAlertsMap,
  isDailyAlertsDismissedToday,
  setDailyAlertsDismissedToday,
  loadReadAlertsMap,
  markAlertAsRead,
  markAllAlertsAsRead,
  unmarkAlertAsRead,
} from './utils/smartAlerts';
import { Footer } from './components/Footer';

import {
  ToastContainer,
  ToastNotification,
} from './components/Toast';

import { AppLoader } from './components/AppLoader';

import { LoginPage } from './components/LoginPage';
import {
  useLanguage,
  LanguageSwitcher,
  translateSubject,
} from './utils/i18n';

/* =========================================================
   TYPES
   ========================================================= */

type ViewMode =
  | 'dashboard'
  | 'students'
  | 'profile'
  | 'exams'
  | 'structures'
  | 'exam-generator'
  | 'lesson-summaries'
  | 'lesson-video'
  | 'scoring'
  | 'reports'
  | 'overtime'
  | 'workspace'
  | 'admin-panel'
  | 'settings';

/* =========================================================
   APP
   ========================================================= */

export default function App() {
  const { lang, dir, isRtl, tr } = useLanguage();

  /* =======================================================
     NAVIGATION
     ======================================================= */

  const savedNavState = loadViewState<{ view: ViewMode; studentId?: string }>('MAIN_NAV_STATE', {
    view: 'dashboard',
  });

  const [currentView, setCurrentView] =
    useState<ViewMode>(savedNavState.view || 'dashboard');

  const [selectedStudent, setSelectedStudent] =
    useState<Student | null>(null);

  const [lastActivityBannerDismissed, setLastActivityBannerDismissed] =
    useState<boolean>(false);

  const [mobileMenuOpen, setMobileMenuOpen] =
    useState(false);

  /* =======================================================
     APP DATA
     ======================================================= */

  const [settings, setSettings] =
    useState<TeacherSettings>(DEFAULT_SETTINGS);

  const [students, setStudents] =
    useState<Student[]>([]);

  const [exams, setExams] =
    useState<Exam[]>([]);

  const [results, setResults] =
    useState<ExamResult[]>([]);

  const [structures, setStructures] =
    useState<ExamStructure[]>([]);

  const [structureProgress, setStructureProgress] =
    useState<StudentStructureProgress[]>([]);

  const [overtimeEntries, setOvertimeEntries] =
    useState<OvertimeEntry[]>([]);

  const [overtimeMonthlyConfigs, setOvertimeMonthlyConfigs] =
    useState<OvertimeMonthlyConfig[]>([]);

  const [teacherTasks, setTeacherTasks] =
    useState<TeacherTask[]>([]);

  const [teacherNotes, setTeacherNotes] =
    useState<TeacherNote[]>([]);

  const [lessonSummaries, setLessonSummaries] =
    useState<LessonSummaryData[]>([]);

  const [lessonVideos, setLessonVideos] =
    useState<LessonVideoProject[]>([]);

  const [isWorkspaceDirty, setIsWorkspaceDirty] =
    useState(false);

  const [isOvertimeDirty, setIsOvertimeDirty] =
    useState(false);

  const [isSettingsDirty, setIsSettingsDirty] =
    useState(false);

  const [isStructuresDirty, setIsStructuresDirty] =
    useState(false);

  const [isProfileDirty, setIsProfileDirty] =
    useState(false);

  const [isStudentModalDirty, setIsStudentModalDirty] =
    useState(false);

  const [isExamModalDirty, setIsExamModalDirty] =
    useState(false);

  const [isScoreModalDirty, setIsScoreModalDirty] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [authInitialized, setAuthInitialized] =
    useState(false);

  const [currentUser, setCurrentUser] =
    useState<VerifiedTeacherUser | null>(null);

  const [wsState, setWsState] = useState(() => getWorkspaceState());

  const [isProfileModalOpen, setIsProfileModalOpen] =
    useState(false);

  useEffect(() => {
    return subscribeWorkspaceContext((next) => {
      setWsState(next);
    });
  }, []);

  /* =======================================================
     DARK MODE
     ======================================================= */

  const [theme, setTheme] =
    useState<'light' | 'dark'>(() => {
      if (typeof window !== 'undefined') {
        const saved =
          localStorage.getItem('mmh_theme');

        if (
          saved === 'dark' ||
          saved === 'light'
        ) {
          return saved;
        }

        return window.matchMedia(
          '(prefers-color-scheme: dark)'
        ).matches
          ? 'dark'
          : 'light';
      }

      return 'light';
    });

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add(
        'dark'
      );
    } else {
      document.documentElement.classList.remove(
        'dark'
      );
    }

    localStorage.setItem(
      'mmh_theme',
      theme
    );
  }, [theme]);

  const toggleTheme = () =>
    setTheme((prev) =>
      prev === 'dark'
        ? 'light'
        : 'dark'
    );

  /* =======================================================
     AUTH LISTENER
     ======================================================= */

  useEffect(() => {
    const applyAuthorizedUser = (user: VerifiedTeacherUser) => {
      saveTeacherSession(user);
      setCurrentUser(user);
      setActiveWorkspace({
        ownerEmail: user.email,
        ownerName: user.displayName,
        ownerPhotoURL: user.photoURL || '',
        ownerSubject: user.subject || '',
        readOnly: false,
        isImpersonating: false,
      });
    };

    const stored = getStoredTeacherSession();
    if (stored && isAllowedEmail(stored.email)) {
      applyAuthorizedUser(stored);
      setAuthInitialized(true);
    }

    const unsubscribe = subscribeToAuth((user) => {
      if (user && isAllowedEmail(user.email)) {
        applyAuthorizedUser(user);
      } else {
        clearTeacherSession();
        resetActiveWorkspace();
        setCurrentUser(null);
      }
      setAuthInitialized(true);
    });

    return () => unsubscribe();
  }, []);

  const isAuthorized =
    !!currentUser &&
    isAllowedEmail(currentUser.email);

  const activeRole: PlatformRole = currentUser?.role || (currentUser && isSuperAdminEmail(currentUser.email) ? 'super_admin' : 'teacher');
  const isSuperAdmin = activeRole === 'super_admin';
  const isAdminRole = activeRole === 'admin';

  useEffect(() => {
    if (currentView === 'admin-panel' && !isSuperAdmin && !isAdminRole) {
      setCurrentView('dashboard');
    }
  }, [currentView, isSuperAdmin, isAdminRole]);

  const activeBrandLogo =
    wsState.ownerPhotoURL ||
    settings.customLogoUrl ||
    `${import.meta.env.BASE_URL}teacher-logo.jpg`;

  const activeDisplayName =
    wsState.ownerName ||
    settings.teacherName ||
    currentUser?.displayName ||
    '';

  const handleReturnToMyWorkspace = useCallback(() => {
    if (!currentUser) return;
    setActiveWorkspace({
      ownerEmail: currentUser.email,
      ownerName: currentUser.displayName,
      ownerPhotoURL: currentUser.photoURL || '',
      ownerSubject: currentUser.subject || '',
      readOnly: false,
      isImpersonating: false,
    });
    setCurrentView('admin-panel');
    setSelectedStudent(null);
  }, [currentUser]);

  const handleOpenTeacherWorkspace = useCallback(
    (target: AllowedUserRecord, readOnly: boolean) => {
      setActiveWorkspace({
        ownerEmail: target.email,
        ownerName: target.displayName,
        ownerPhotoURL: target.photoURL || '',
        ownerSubject: target.subject || '',
        readOnly,
        isImpersonating: true,
      });
      setSelectedStudent(null);
      setCurrentView('dashboard');
    },
    []
  );

  /* =======================================================
     MODALS
     ======================================================= */

  const [isStudentModalOpen, setIsStudentModalOpen] =
    useState(false);

  const [studentToEdit, setStudentToEdit] =
    useState<Student | null>(null);

  const [isExamModalOpen, setIsExamModalOpen] =
    useState(false);

  const [examToEdit, setExamToEdit] =
    useState<Exam | null>(null);

  const [isScoreModalOpen, setIsScoreModalOpen] =
    useState(false);

  const [activeScoringExam, setActiveScoringExam] =
    useState<Exam | null>(null);

  const [
    preselectedStudentForScore,
    setPreselectedStudentForScore,
  ] = useState<Student | null>(null);

  const [isSearchModalOpen, setIsSearchModalOpen] =
    useState(false);

  const [isAlertsDrawerOpen, setIsAlertsDrawerOpen] =
    useState(false);

  const [dailyAlertsDismissed, setDailyAlertsDismissed] =
    useState<boolean>(() => isDailyAlertsDismissedToday());

  const [readAlertsMap, setReadAlertsMap] =
    useState<ReadAlertsMap>(() => loadReadAlertsMap());

  const [globalReminderState, setGlobalReminderState] = useState<{
    isOpen: boolean;
    structure: ExamStructure | null;
    studentIds?: string[];
    audienceLabel?: string;
    progressMap: Map<string, StudentStructureProgress[]>;
  }>({
    isOpen: false,
    structure: null,
    progressMap: new Map(),
  });

  /* =======================================================
     CONFIRM MODAL
     ======================================================= */

  const [confirmModalConfig, setConfirmModalConfig] =
    useState<{
      isOpen: boolean;
      title: string;
      message: string;
      confirmText?: string;
      cancelText?: string;
      isDestructive?: boolean;
      onConfirm: () => void | Promise<void>;
    }>({
      isOpen: false,
      title: '',
      message: '',
      confirmText: 'تأكيد',
      cancelText: 'إلغاء',
      isDestructive: true,
      onConfirm: () => {},
    });

  /* =======================================================
     TOASTS & AUTO-DISMISS
     ======================================================= */

  const [toasts, setToasts] =
    useState<ToastNotification[]>([]);

  const removeToast = useCallback(
    (id: string) => {
      setToasts((prev) =>
        prev.filter(
          (toast) =>
            toast.id !== id
        )
      );
    },
    []
  );

  const addToast = useCallback(
    (
      message: string,
      type:
        | 'success'
        | 'error'
        | 'info' = 'success',
      duration = 3500
    ) => {
      const id =
        Date.now().toString() +
        Math.random()
          .toString(36)
          .substring(2, 5);

      setToasts((prev) => [
        ...prev,
        {
          id,
          message,
          type,
          duration,
        },
      ]);

      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  /* =======================================================
     PWA DIRECT INSTALLATION (NO EXTRA POPUPS)
     ======================================================= */

  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<any>(() => {
      return typeof window !== 'undefined'
        ? (window as any).__pwaInstallPrompt || null
        : null;
    });
  const [isAppInstalled, setIsAppInstalled] = useState(false);

  useEffect(() => {
    // Detect if already installed / standalone
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean })
        .standalone === true;

    if (isStandalone) {
      setIsAppInstalled(true);
    }

    if ((window as any).__pwaInstallPrompt) {
      setDeferredInstallPrompt((window as any).__pwaInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).__pwaInstallPrompt = e;
      setDeferredInstallPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredInstallPrompt(null);
      if ((window as any).__pwaInstallPrompt) {
        (window as any).__pwaInstallPrompt = null;
      }
      addToast('تم تثبيت التطبيق بنجاح على جهازك!', 'success', 3000);
    };

    window.addEventListener(
      'beforeinstallprompt',
      handleBeforeInstallPrompt
    );
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener(
        'appinstalled',
        handleAppInstalled
      );
    };
  }, [addToast]);

  const handleTriggerInstall = async () => {
    if (isAppInstalled) {
      addToast('التطبيق مثبت بالفعل على جهازك وهو يعمل بأفضل كفاءة', 'info', 2500);
      return;
    }

    const promptEvent =
      deferredInstallPrompt ||
      (typeof window !== 'undefined'
        ? (window as any).__pwaInstallPrompt
        : null);

    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choiceResult =
          await promptEvent.userChoice;
        if (
          choiceResult &&
          choiceResult.outcome === 'accepted'
        ) {
          setIsAppInstalled(true);
          setDeferredInstallPrompt(null);
          if (typeof window !== 'undefined') {
            (window as any).__pwaInstallPrompt = null;
          }
        }
      } catch (err) {
        console.warn('Direct installation trigger:', err);
      }
      return;
    }

    // Direct feedback without any browser address bar guidance
    addToast('جاري تحضير التثبيت المباشر...', 'info', 2000);
  };

  /* =======================================================
     STEP BACK (PHONE BACK BUTTON & ESC KEY)
     ======================================================= */

  const clearAllDirtyFlags = useCallback(() => {
    setIsWorkspaceDirty(false);
    setIsOvertimeDirty(false);
    setIsSettingsDirty(false);
    setIsStructuresDirty(false);
    setIsProfileDirty(false);
    setIsStudentModalDirty(false);
    setIsExamModalDirty(false);
    setIsScoreModalDirty(false);
  }, []);

  const getDirtyExitConfig = useCallback(
    (scope: 'any' | 'view' | 'modal' = 'any') => {
      if (scope === 'any' || scope === 'modal') {
        if (isScoreModalOpen && isScoreModalDirty) {
          return {
            title: tr('تحذير قبل الخروج — درجات غير محفوظة', 'Exit Warning — Unsaved Scores'),
            message: tr(
              'لديك درجات أو تعديلات غير محفوظة في نافذة رصد الدرجات. إذا خرجت الآن فسيتم تجاهلها. هل تريد الخروج بدون حفظ؟',
              'You have unsaved scores in the Score Entry modal. Exiting now will discard them. Exit without saving?'
            ),
            clear: () => setIsScoreModalDirty(false),
          };
        }
        if (isStudentModalOpen && isStudentModalDirty) {
          return {
            title: tr('تحذير قبل الخروج — بيانات طالب غير محفوظة', 'Exit Warning — Unsaved Student Data'),
            message: tr(
              'لديك بيانات طالب غير محفوظة. إذا أغلقت الآن فسيتم تجاهل التعديلات. هل تريد الخروج بدون حفظ؟',
              'You have unsaved student form changes. Closing now will discard them. Exit without saving?'
            ),
            clear: () => setIsStudentModalDirty(false),
          };
        }
        if (isExamModalOpen && isExamModalDirty) {
          return {
            title: tr('تحذير قبل الخروج — بيانات امتحان غير محفوظة', 'Exit Warning — Unsaved Exam Data'),
            message: tr(
              'لديك بيانات امتحان غير محفوظة. إذا أغلقت الآن فسيتم تجاهل التعديلات. هل تريد الخروج بدون حفظ؟',
              'You have unsaved exam form changes. Closing now will discard them. Exit without saving?'
            ),
            clear: () => setIsExamModalDirty(false),
          };
        }
      }

      if (scope === 'any' || scope === 'view') {
        if (currentView === 'workspace' && isWorkspaceDirty) {
          return {
            title: tr('تحذير قبل الخروج — تعديلات غير محفوظة', 'Exit Warning — Unsaved Changes'),
            message: tr(
              'رسالة تحذيرية: لديك تغييرات غير محفوظة في قائمة المهام أو الملاحظات (مساحة عمل المعلم). إذا خرجت الآن فسيتم تجاهلها. هل تريد الخروج بدون حفظ؟',
              'Warning: You have unsaved edits in Teacher Workspace. Exiting now will discard them. Exit without saving?'
            ),
            clear: () => setIsWorkspaceDirty(false),
          };
        }
        if (currentView === 'overtime' && isOvertimeDirty) {
          return {
            title: tr('تحذير قبل الخروج — بيانات مالية غير محفوظة', 'Exit Warning — Unsaved Finance Edits'),
            message: tr(
              'رسالة تحذيرية: لديك تعديلات أو إدخالات غير محفوظة في قسم المالية والأوفر تايم. إذا غادرت الآن فستفقدها. هل تريد الخروج بدون حفظ؟',
              'Warning: You have unsaved entries or edits in Finance & Overtime. Leaving now will discard them. Exit without saving?'
            ),
            clear: () => setIsOvertimeDirty(false),
          };
        }
        if (currentView === 'settings' && isSettingsDirty) {
          return {
            title: tr('تحذير قبل الخروج — إعدادات غير محفوظة', 'Exit Warning — Unsaved Settings'),
            message: tr(
              'رسالة تحذيرية: لديك تغييرات غير محفوظة في إعدادات المنصة. هل تريد المغادرة وتجاهل التعديلات؟',
              'Warning: You have unsaved changes in Platform Settings. Leave and discard edits?'
            ),
            clear: () => setIsSettingsDirty(false),
          };
        }
        if (currentView === 'structures' && isStructuresDirty) {
          return {
            title: tr('تحذير قبل الخروج — تعديلات غير محفوظة بالهياكل', 'Exit Warning — Unsaved Structure Edits'),
            message: tr(
              'رسالة تحذيرية: لديك تعديلات غير محفوظة داخل قسم الهياكل. هل تريد الخروج وتجاهل التعديلات؟',
              'Warning: You have unsaved changes inside Structures. Exit and discard edits?'
            ),
            clear: () => setIsStructuresDirty(false),
          };
        }
        if ((currentView === 'profile' || selectedStudent) && isProfileDirty) {
          return {
            title: tr('تحذير قبل الخروج — تعديلات غير محفوظة بملف الطالب', 'Exit Warning — Unsaved Student Profile Edits'),
            message: tr(
              'رسالة تحذيرية: لديك تعديلات غير محفوظة في ملف الطالب الحالي. هل تريد المغادرة بدون حفظ؟',
              'Warning: You have unsaved edits on this student profile. Leave without saving?'
            ),
            clear: () => setIsProfileDirty(false),
          };
        }
      }

      return null;
    },
    [
      isScoreModalOpen,
      isScoreModalDirty,
      isStudentModalOpen,
      isStudentModalDirty,
      isExamModalOpen,
      isExamModalDirty,
      currentView,
      isWorkspaceDirty,
      isOvertimeDirty,
      isSettingsDirty,
      isStructuresDirty,
      selectedStudent,
      isProfileDirty,
      tr,
    ]
  );

  const handleStepBack = useCallback((): boolean => {
    // 1. Confirm dialog
    if (confirmModalConfig.isOpen) {
      setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
      return true;
    }
    // 1.5 Smart Alerts / Global Reminder modals
    if (globalReminderState.isOpen) {
      setGlobalReminderState((prev) => ({ ...prev, isOpen: false }));
      return true;
    }
    if (isAlertsDrawerOpen) {
      setIsAlertsDrawerOpen(false);
      return true;
    }
    // 2. Quick Search modal
    if (isSearchModalOpen) {
      setIsSearchModalOpen(false);
      return true;
    }
    // 3. Score Entry modal
    if (isScoreModalOpen) {
      if (isScoreModalDirty) {
        const cfg = getDirtyExitConfig('modal');
        if (cfg) {
          setConfirmModalConfig({
            isOpen: true,
            title: cfg.title,
            message: cfg.message,
            confirmText: tr('خروج بدون حفظ', 'Exit Without Saving'),
            cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
            isDestructive: true,
            onConfirm: () => {
              cfg.clear();
              setIsScoreModalOpen(false);
              setActiveScoringExam(null);
              setPreselectedStudentForScore(null);
            },
          });
          return true;
        }
      }
      setIsScoreModalOpen(false);
      setActiveScoringExam(null);
      setPreselectedStudentForScore(null);
      return true;
    }
    // 4. Student form modal
    if (isStudentModalOpen) {
      if (isStudentModalDirty) {
        const cfg = getDirtyExitConfig('modal');
        if (cfg) {
          setConfirmModalConfig({
            isOpen: true,
            title: cfg.title,
            message: cfg.message,
            confirmText: tr('خروج بدون حفظ', 'Exit Without Saving'),
            cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
            isDestructive: true,
            onConfirm: () => {
              cfg.clear();
              setIsStudentModalOpen(false);
              setStudentToEdit(null);
            },
          });
          return true;
        }
      }
      setIsStudentModalOpen(false);
      setStudentToEdit(null);
      return true;
    }
    // 5. Exam form modal
    if (isExamModalOpen) {
      if (isExamModalDirty) {
        const cfg = getDirtyExitConfig('modal');
        if (cfg) {
          setConfirmModalConfig({
            isOpen: true,
            title: cfg.title,
            message: cfg.message,
            confirmText: tr('خروج بدون حفظ', 'Exit Without Saving'),
            cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
            isDestructive: true,
            onConfirm: () => {
              cfg.clear();
              setIsExamModalOpen(false);
              setExamToEdit(null);
            },
          });
          return true;
        }
      }
      setIsExamModalOpen(false);
      setExamToEdit(null);
      return true;
    }
    // 6. Mobile sidebar menu
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
      return true;
    }
    // 7. Student profile view
    if (selectedStudent || currentView === 'profile') {
      if (isProfileDirty) {
        const cfg = getDirtyExitConfig('view');
        if (cfg) {
          setConfirmModalConfig({
            isOpen: true,
            title: cfg.title,
            message: cfg.message,
            confirmText: tr('خروج بدون حفظ', 'Exit Without Saving'),
            cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
            isDestructive: true,
            onConfirm: () => {
              cfg.clear();
              setSelectedStudent(null);
              setCurrentView('students');
            },
          });
          return true;
        }
      }
      setSelectedStudent(null);
      setCurrentView('students');
      return true;
    }
    // 8. If in any other section than dashboard
    if (currentView !== 'dashboard') {
      const dirtyCfg = getDirtyExitConfig('view');
      if (dirtyCfg) {
        setConfirmModalConfig({
          isOpen: true,
          title: dirtyCfg.title,
          message: dirtyCfg.message,
          confirmText: tr('خروج بدون حفظ', 'Exit Without Saving'),
          cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
          isDestructive: true,
          onConfirm: () => {
            dirtyCfg.clear();
            setCurrentView('dashboard');
          },
        });
        return true;
      }
      setCurrentView('dashboard');
      return true;
    }
    return false;
  }, [
    confirmModalConfig.isOpen,
    globalReminderState.isOpen,
    isAlertsDrawerOpen,
    isSearchModalOpen,
    isScoreModalOpen,
    isScoreModalDirty,
    isStudentModalOpen,
    isStudentModalDirty,
    isExamModalOpen,
    isExamModalDirty,
    mobileMenuOpen,
    selectedStudent,
    currentView,
    isProfileDirty,
    getDirtyExitConfig,
    tr,
  ]);

  /* Keyboard shortcuts: Ctrl+K (Quick Search) & Escape (Step Back) */
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        setIsSearchModalOpen((prev) => !prev);
        return;
      }

      if (event.key === 'Escape') {
        const handled = handleStepBack();
        if (handled) {
          event.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleStepBack]);

  /* Mobile / Browser History integration for phone back button */
  useEffect(() => {
    const isStepActive =
      confirmModalConfig.isOpen ||
      globalReminderState.isOpen ||
      isAlertsDrawerOpen ||
      isSearchModalOpen ||
      isScoreModalOpen ||
      isStudentModalOpen ||
      isExamModalOpen ||
      mobileMenuOpen ||
      !!selectedStudent ||
      currentView !== 'dashboard';

    if (isStepActive && !window.history.state?.stepActive) {
      window.history.pushState({ stepActive: true }, '');
    }
  }, [
    confirmModalConfig.isOpen,
    globalReminderState.isOpen,
    isAlertsDrawerOpen,
    isSearchModalOpen,
    isScoreModalOpen,
    isStudentModalOpen,
    isExamModalOpen,
    mobileMenuOpen,
    selectedStudent,
    currentView,
  ]);

  useEffect(() => {
    const handlePopState = () => {
      const handled = handleStepBack();
      if (handled) {
        const stillActive =
          currentView !== 'dashboard' ||
          !!selectedStudent ||
          isScoreModalOpen ||
          isStudentModalOpen ||
          isExamModalOpen ||
          isAlertsDrawerOpen ||
          globalReminderState.isOpen ||
          confirmModalConfig.isOpen;
        if (stillActive && !window.history.state?.stepActive) {
          window.history.pushState({ stepActive: true }, '');
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [
    handleStepBack,
    currentView,
    selectedStudent,
    isScoreModalOpen,
    isStudentModalOpen,
    isExamModalOpen,
    isAlertsDrawerOpen,
    globalReminderState.isOpen,
    confirmModalConfig.isOpen,
  ]);

  /* =======================================================
     INITIAL LOAD + REALTIME FIRESTORE
     ======================================================= */

  useEffect(() => {
    if (!authInitialized) {
      return;
    }

    if (!currentUser || !isAuthorized || !wsState.ownerEmail) {
      setStudents([]);
      setExams([]);
      setResults([]);
      setStructures([]);
      setStructureProgress([]);
      setOvertimeEntries([]);
      setOvertimeMonthlyConfigs([]);
      setTeacherTasks([]);
      setTeacherNotes([]);
      setLessonSummaries([]);
      setLessonVideos([]);
      setSettings(getWorkspaceDefaultSettings());
      setSelectedStudent(null);
      setLoading(false);
      return;
    }

    // Clear stale workspace arrays immediately on workspace switch
    setLoading(true);
    setStudents([]);
    setExams([]);
    setResults([]);
    setStructures([]);
    setStructureProgress([]);
    setOvertimeEntries([]);
    setOvertimeMonthlyConfigs([]);
    setTeacherTasks([]);
    setTeacherNotes([]);
    setLessonSummaries([]);
    setLessonVideos([]);
    setSettings(getWorkspaceDefaultSettings());
    setSelectedStudent(null);

    let cancelled = false;
    let unsubscribe:
      | (() => void)
      | undefined;

    async function init() {
      try {
        unsubscribe = subscribeToRealtimeData((data) => {
          if (cancelled) return;
          setStudents(data.students);
          setExams(data.exams);
          setResults(data.results);
          setSettings(data.settings);
          setStructures(data.structures || []);
          setStructureProgress(data.structureProgress || []);
          setOvertimeEntries(data.overtimeEntries || []);
          setOvertimeMonthlyConfigs(data.overtimeMonthlyConfigs || []);
          setTeacherTasks(data.teacherTasks || []);
          setTeacherNotes(data.teacherNotes || []);
          setLessonSummaries(data.lessonSummaries || []);
          setLessonVideos(data.lessonVideos || []);
          setLoading(false);
        });

        syncAllDataFromFirestore()
          .then((fresh) => {
            if (cancelled) return;
            setStudents(fresh.students);
            setExams(fresh.exams);
            setResults(fresh.results);
            setSettings(fresh.settings);
            setStructures(fresh.structures || []);
            setStructureProgress(fresh.structureProgress || []);
            setOvertimeEntries(fresh.overtimeEntries || []);
            setOvertimeMonthlyConfigs(fresh.overtimeMonthlyConfigs || []);
            setTeacherTasks(fresh.teacherTasks || []);
            setTeacherNotes(fresh.teacherNotes || []);
            setLessonSummaries(fresh.lessonSummaries || []);
            setLessonVideos(fresh.lessonVideos || []);
          })
          .catch((err) => {
            console.debug('Direct initial sync:', err);
          });
      } catch (err) {
        console.warn('Initialization info:', err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [authInitialized, currentUser?.email, wsState.ownerEmail, isAuthorized]);

  /* =======================================================
     KEEP SELECTED STUDENT UPDATED
     ======================================================= */

  useEffect(() => {
    if (!selectedStudent && currentView === 'profile' && students.length > 0) {
      const savedNav = loadViewState<{ view: ViewMode; studentId?: string }>('MAIN_NAV_STATE', {
        view: 'dashboard',
      });
      if (savedNav.studentId) {
        const found = students.find((s) => s.id === savedNav.studentId);
        if (found) {
          setSelectedStudent(found);
          return;
        }
      }
      setCurrentView('students');
      return;
    }

    if (!selectedStudent) {
      return;
    }

    const updatedStudent =
      students.find(
        (student) =>
          student.id ===
          selectedStudent.id
      );

    if (updatedStudent) {
      setSelectedStudent(
        updatedStudent
      );
    } else {
      setSelectedStudent(null);

      if (currentView === 'profile') {
        setCurrentView(
          'students'
        );
      }
    }
  }, [
    students,
    selectedStudent,
    currentView,
  ]);

  // Save navigation state automatically so user resumes where they left off
  useEffect(() => {
    saveViewState('MAIN_NAV_STATE', {
      view: currentView,
      studentId: selectedStudent?.id,
    });
  }, [currentView, selectedStudent]);

  /* =======================================================
     EMPTY DATABASE MESSAGE
     ======================================================= */

  useEffect(() => {
    if (
      !loading &&
      currentUser &&
      wsState.ownerEmail &&
      !wsState.isImpersonating &&
      students.length === 0 &&
      exams.length === 0
    ) {
      const promptKey = `records_sample_prompted_${wsState.ownerEmail}`;
      const hasPrompted = localStorage.getItem(promptKey);

      if (!hasPrompted) {
        localStorage.setItem(promptKey, 'true');
        addToast(
          tr(
            `مرحباً ${currentUser.displayName || ''}! صفحتك الخاصة في Records جاهزة، يمكنك البدء بإضافة الطلاب والامتحانات.`,
            `Welcome ${currentUser.displayName || ''}! Your personal Records workspace is ready.`
          ),
          'info'
        );
      }
    }
  }, [
    loading,
    currentUser,
    wsState.ownerEmail,
    wsState.isImpersonating,
    students.length,
    exams.length,
    addToast,
    tr,
  ]);

  /* =======================================================
     STUDENTS
     ======================================================= */

  const handleOpenAddStudent = () => {
    setStudentToEdit(null);
    setIsStudentModalOpen(true);
  };

  const handleOpenEditStudent = (
    student: Student
  ) => {
    setStudentToEdit(student);
    setIsStudentModalOpen(true);
  };

  const handleSaveStudent = async (
    studentData: Omit<Student, 'id'>
  ) => {
    try {
      if (studentToEdit) {
        await updateStudent(
          studentToEdit.id,
          studentData
        );

        const updatedStudent: Student = {
          id: studentToEdit.id,
          ...studentData,
        };

        setStudents((prev) =>
          prev.map((s) => (s.id === studentToEdit.id ? updatedStudent : s))
        );

        addToast(
          `تم تحديث بيانات الطالب "${studentData.name}" بنجاح`
        );

        if (
          selectedStudent &&
          selectedStudent.id ===
            studentToEdit.id
        ) {
          setSelectedStudent(updatedStudent);
        }
      } else {
        const addedId = await addStudent(
          studentData
        );

        const newStudent: Student = {
          id: addedId,
          ...studentData,
        };

        setStudents((prev) => [
          newStudent,
          ...prev.filter((s) => s.id !== addedId),
        ]);

        addToast(
          `تمت إضافة وحفظ الطالب "${studentData.name}" برقم تعريفي (${studentData.studentId})`
        );
      }

      setIsStudentModalOpen(
        false
      );
      setStudentToEdit(null);
    } catch (err) {
      console.error(
        'Save student error:',
        err
      );

      addToast(
        'حدث خطأ أثناء حفظ بيانات الطالب',
        'error'
      );
    }
  };

  const handleDeleteStudent = (
    student: Student
  ) => {
    setConfirmModalConfig({
      isOpen: true,
      title: tr('تحذير: حذف الطالب ونتائجه نهائياً', 'Warning: Permanently Delete Student'),
      message: tr(
        `هل أنت متأكد من رغبتك في حذف الطالب "${student.name}" نهائياً؟ سيتم أيضاً إزالة كافة نتائج امتحاناته وسجلات الهياكل المرتبطة به.`,
        `Are you sure you want to permanently delete "${student.name}"? All recorded exam results and structure records for this student will also be deleted.`
      ),
      confirmText: tr('تأكيد الحذف النهائي', 'Confirm Permanent Delete'),
      cancelText: tr('تراجع', 'Cancel'),
      isDestructive: true,
      onConfirm: async () => {
        try {
          /*
           * حذف نتائج الطالب أولاً.
           * هذا يضمن أن سجل الطالب لا يترك
           * نتائج معلقة داخل Firebase.
           */
          const studentResults =
            results.filter(
              (result) =>
                result.studentDocId ===
                student.id
            );

          for (const result of studentResults) {
            await deleteResult(
              result.id
            );
          }

          const studentStructures = structureProgress.filter(
            (sp) => sp.studentDocId === student.id
          );
          for (const sp of studentStructures) {
            await deleteStudentStructureProgress(sp.id);
          }

          await deleteStudent(
            student.id
          );

          addToast(
            tr(
              `تم حذف الطالب "${student.name}" وجميع نتائجه بنجاح`,
              `Deleted student "${student.name}" and all records`
            )
          );

          if (
            selectedStudent &&
            selectedStudent.id ===
              student.id
          ) {
            setIsProfileDirty(false);
            setSelectedStudent(
              null
            );

            setCurrentView(
              'students'
            );
          }
        } catch (err) {
          console.error(
            'Delete student error:',
            err
          );

          addToast(
            tr('تعذر حذف الطالب أو بعض نتائجه', 'Failed to delete student or some records'),
            'error'
          );
        }
      },
    });
  };

  const openStudentProfileNow = (student: Student) => {
    setSelectedStudent(student);
    setCurrentView('profile');
    recordLastActivity({
      tab: 'profile',
      studentId: student.id,
      studentName: student.name,
      actionLabel: `ملف الطالب: ${student.name}`,
    });
  };

  const handleOpenStudentProfile = (
    student: Student
  ) => {
    const dirtyCfg = getDirtyExitConfig('view');
    if (dirtyCfg && !(currentView === 'profile' && selectedStudent?.id === student.id)) {
      setConfirmModalConfig({
        isOpen: true,
        title: dirtyCfg.title,
        message: dirtyCfg.message,
        confirmText: tr('الانتقال بدون حفظ', 'Proceed Without Saving'),
        cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
        isDestructive: true,
        onConfirm: () => {
          dirtyCfg.clear();
          openStudentProfileNow(student);
        },
      });
      return;
    }
    openStudentProfileNow(student);
  };

  const handleUpdateStudentStatus = async (
    student: Student,
    newStatus: StudentEnrollmentStatus,
    note?: string
  ) => {
    const updatedAt = new Date().toISOString();
    // Always persist locally immediately so zero data loss occurs
    saveLocalStudentStatus(student.id, newStatus, note);

    const updatedStudent: Student = {
      ...student,
      enrollmentStatus: newStatus,
      enrollmentStatusNote: note !== undefined ? note : student.enrollmentStatusNote,
      enrollmentStatusUpdatedAt: updatedAt,
      updatedAt,
    };

    setStudents((prev) =>
      prev.map((s) => (s.id === student.id ? updatedStudent : s))
    );

    if (selectedStudent && selectedStudent.id === student.id) {
      setSelectedStudent(updatedStudent);
    }

    // Safely attempt non-destructive update on cloud if online
    try {
      await updateStudent(student.id, {
        enrollmentStatus: newStatus,
        enrollmentStatusNote: note !== undefined ? note : (student.enrollmentStatusNote || ''),
        enrollmentStatusUpdatedAt: updatedAt,
      });
    } catch (err) {
      console.debug('Local student status saved safely:', err);
    }

    const meta = ENROLLMENT_STATUS_META[newStatus];
    addToast(
      `تم تحديث حالة ملف الطالب "${student.name}" إلى: ${meta.label}`
    );
  };

  const handlePromoteStudents = async (
    selectedStudents: Student[],
    target: {
      academicYear: string;
      term: string;
      grade?: string;
      track?: string;
      advanceGradePerStudent?: boolean;
      status: StudentEnrollmentStatus;
      notes?: string;
    }
  ) => {
    const updatedList = await promoteStudentsToNewPeriod(selectedStudents, {
      academicYear: target.academicYear,
      term: target.term,
      grade: target.grade,
      advanceGradePerStudent: target.advanceGradePerStudent,
      track: target.track,
      status: target.status,
      notes: target.notes,
      gradesList: settings?.grades,
    });

    if (updatedList.length > 0) {
      const updatedMap = new Map(updatedList.map((u) => [u.id, u]));
      setStudents((prev) => prev.map((s) => updatedMap.get(s.id) || s));
      if (selectedStudent && updatedMap.has(selectedStudent.id)) {
        setSelectedStudent(updatedMap.get(selectedStudent.id)!);
      }
      addToast(
        updatedList.length === 1
          ? `تم نقل ملف الطالب "${updatedList[0].name}" إلى ${target.term} (${target.academicYear}) مع حفظ كامل السجل السابق`
          : `تم نقل/ترقية ${updatedList.length} طالب إلى ${target.term} (${target.academicYear}) مع حفظ كامل السجلات السابقة`
      );
    }
  };

  /* =======================================================
     EXAMS
     ======================================================= */

  const handleOpenAddExam = () => {
    setExamToEdit(null);
    setIsExamModalOpen(true);
  };

  const handleOpenEditExam = (
    exam: Exam
  ) => {
    setExamToEdit(exam);
    setIsExamModalOpen(true);
  };

  const handleSaveExam = async (
    examData: Omit<Exam, 'id'>,
    examId?: string,
    openGradingImmediately: boolean = true
  ) => {
    try {
      const targetId = examId || (examToEdit ? examToEdit.id : undefined);

      // Verify no duplicate exam name exists (ignoring current exam if updating)
      const trimmedTitle = examData.title.trim();
      const duplicate = exams.find(
        (e) => (!targetId || e.id !== targetId) && e.title.trim().toLowerCase() === trimmedTitle.toLowerCase()
      );
      if (duplicate) {
        addToast(
          `عذراً، اسم الامتحان "${trimmedTitle}" غير متاح؛ يوجد امتحان مسجل مسبقاً بهذا الاسم!`,
          'error'
        );
        throw new Error(`اسم الامتحان "${trimmedTitle}" مسجل مسبقاً وغير متاح`);
      }

      if (targetId) {
        await updateExam(
          targetId,
          examData
        );

        const updatedExamObj: Exam = {
          id: targetId,
          ...examData,
        };

        setExams((prev) =>
          prev.map((e) => (e.id === targetId ? updatedExamObj : e))
        );

        addToast(
          `تم تحديث وحفظ بيانات امتحان "${examData.title}" بنجاح`
        );
      } else {
        const added =
          await addExam(
            examData
          );

        const newExamObj: Exam = {
          id: added,
          ...examData,
        };

        setExams((prev) => [
          newExamObj,
          ...prev.filter((e) => e.id !== added),
        ]);

        addToast(
          `تم تسجيل وحفظ امتحان "${examData.title}" بنجاح!`
        );

        if (openGradingImmediately) {
          setActiveScoringExam(newExamObj);
          setIsScoreModalOpen(
            true
          );
        }
      }

      setIsExamModalOpen(
        false
      );
      setExamToEdit(null);
    } catch (err) {
      console.error(
        'Save exam error:',
        err
      );

      addToast(
        'حدث خطأ أثناء حفظ الامتحان',
        'error'
      );
    }
  };

  const handleDeleteExam = (
    exam: Exam
  ) => {
    setConfirmModalConfig({
      isOpen: true,
      title: tr('تحذير: حذف الامتحان ودرجاته نهائياً', 'Warning: Delete Exam & Scores'),
      message: tr(
        `هل أنت متأكد من حذف امتحان "${exam.title}"؟ سيتم حذف جميع النتائج والدرجات المرتبطة بهذا الامتحان نهائياً.`,
        `Are you sure you want to delete "${exam.title}"? All student scores and results linked to this exam will be permanently removed.`
      ),
      confirmText: tr('تأكيد الحذف النهائي', 'Confirm Delete'),
      cancelText: tr('تراجع', 'Cancel'),
      isDestructive: true,
      onConfirm: async () => {
        try {
          /*
           * حذف النتائج المرتبطة بالامتحان أولاً.
           */
          const examResults =
            results.filter(
              (result) =>
                result.examId ===
                exam.id
            );

          for (const result of examResults) {
            await deleteResult(
              result.id
            );
          }

          await deleteExam(
            exam.id
          );

          if (
            activeScoringExam &&
            activeScoringExam.id ===
              exam.id
          ) {
            setActiveScoringExam(
              null
            );

            setIsScoreModalOpen(
              false
            );
          }

          addToast(
            `تم حذف امتحان "${exam.title}" وجميع نتائجه بنجاح`
          );
        } catch (err) {
          console.error(
            'Delete exam error:',
            err
          );

          addToast(
            'تعذر حذف الامتحان أو بعض نتائجه',
            'error'
          );
        }
      },
    });
  };

  /* =======================================================
     SCORING
     ======================================================= */

  const handleOpenScoring = (
    exam: Exam
  ) => {
    setActiveScoringExam(exam);
    setPreselectedStudentForScore(
      null
    );
    setIsScoreModalOpen(true);
  };

  const handleOpenScoringForStudent = (
    student: Student,
    specificExam?: Exam
  ) => {
    if (exams.length === 0) {
      addToast(
        'يجب تسجيل امتحان أولاً لرصد النتائج',
        'info'
      );

      handleOpenAddExam();

      return;
    }

    const examToUse =
      specificExam ||
      [...exams].sort(
        (a, b) =>
          new Date(
            b.date
          ).getTime() -
          new Date(
            a.date
          ).getTime()
      )[0];

    setActiveScoringExam(
      examToUse
    );

    setPreselectedStudentForScore(
      student
    );

    setIsScoreModalOpen(true);
  };

  /* =======================================================
     SAVE BATCH SCORES
     ======================================================= */

  const handleSaveBatchScores = async (
    scores: Array<Omit<ExamResult, 'id'>>
  ) => {
    try {
      if (!scores || scores.length === 0) {
        addToast(
          'لم يتم إدخال أي درجات للحفظ',
          'info'
        );

        return;
      }

      /*
       * نتأكد أن كل نتيجة مرتبطة بطالب وامتحان.
       * هذا مهم جداً لفصل سجل كل طالب عن الآخر.
       */
      const validScores =
        scores.filter(
          (score) =>
            !!score.studentDocId &&
            !!score.examId
        );

      if (
        validScores.length === 0
      ) {
        addToast(
          'بيانات النتائج غير مكتملة: يجب تحديد الطالب والامتحان',
          'error'
        );

        return;
      }

      const resultsToSave: ExamResult[] =
        validScores.map(
          (score) => ({
            ...score,
            id: (score as any).id || '',
          })
        );

      const savedBatch = await saveBatchResults(
        resultsToSave
      );

      setResults((prev) => {
        const map = new Map<string, ExamResult>();
        prev.forEach((r) => map.set(r.id, r));
        savedBatch.forEach((r) => map.set(r.id, r));
        return Array.from(map.values());
      });

      addToast(
        `تم حفظ وتثبيت نتائج ${validScores.length} محاولة/طالب بنجاح!`
      );
    } catch (err) {
      console.error(
        'Save batch scores error:',
        err
      );

      addToast(
        'حدث خطأ أثناء حفظ الدرجات',
        'error'
      );

      throw err;
    }
  };

  /* =======================================================
     DELETE RESULT
     ======================================================= */

  const handleDeleteResult = async (
    resultId: string
  ) => {
    try {
      await deleteResult(
        resultId
      );

      addToast(
        'تم حذف النتيجة'
      );
    } catch (err) {
      console.error(
        'Delete result error:',
        err
      );

      addToast(
        'تعذر حذف النتيجة',
        'error'
      );
    }
  };

  /* =======================================================
     UPDATE RESULT
     ======================================================= */

  const handleUpdateResult = async (
    resultId: string,
    updatedScore: number,
    notes: string
  ) => {
    try {
      const resObj =
        results.find(
          (result) =>
            result.id ===
            resultId
        );

      if (!resObj) {
        addToast(
          'لم يتم العثور على النتيجة',
          'error'
        );

        return;
      }

      const pct =
        Math.round(
          (updatedScore /
            resObj.totalScore) *
            1000
        ) / 10;

      const pass =
        updatedScore >=
        resObj.totalScore *
          (settings.passPercentage /
            100);

      await updateSingleResult(
        resultId,
        {
          score:
            updatedScore,
          percentage:
            pct,
          passed:
            pass,
          notes,
        }
      );

      addToast(
        'تم تحديث نتيجة الطالب'
      );
    } catch (err) {
      console.error(
        'Update result error:',
        err
      );

      addToast(
        'تعذر تحديث النتيجة',
        'error'
      );
    }
  };

  /* =======================================================
     UPDATE RESULT ATTACHMENT
     ======================================================= */

  const handleUpdateResultAttachment = async (
    resultId: string,
    attachment: ResultAttachment | null
  ) => {
    try {
      await updateSingleResult(resultId, {
        attachment: attachment || null,
        updatedAt: new Date().toISOString(),
      });

      addToast(
        attachment
          ? 'تم حفظ وتثبيت مرفق إثبات المصداقية للنتيجة بنجاح'
          : 'تم إزالة مرفق النتيجة بنجاح'
      );
    } catch (err) {
      console.error('Update result attachment error:', err);
      addToast('تعذر حفظ المرفق، يرجى المحاولة لاحقاً', 'error');
    }
  };

  /* =======================================================
     UPDATE EXAM ATTACHMENT
     ======================================================= */

  const handleUpdateExamAttachment = async (
    examId: string,
    attachment: ResultAttachment | null
  ) => {
    try {
      await updateExam(examId, {
        attachment: attachment || null,
      });

      addToast(
        attachment
          ? 'تم حفظ وتثبيت المرفق الرسمي للامتحان بنجاح'
          : 'تم إزالة مرفق الامتحان بنجاح'
      );
    } catch (err) {
      console.error('Update exam attachment error:', err);
      addToast('تعذر حفظ مرفق الامتحان، يرجى المحاولة لاحقاً', 'error');
    }
  };

  /* =======================================================
     STRUCTURES (قسم الهياكل وسجلات حل الطلاب)
     ======================================================= */

  const handleAddStructure = async (
    structureData: Omit<ExamStructure, 'id'>
  ): Promise<string> => {
    try {
      const id = await addStructure(structureData);
      addToast(`تم إضافة وحفظ الهيكل "${structureData.title}" بنجاح`);
      return id;
    } catch (err) {
      console.error('Add structure error:', err);
      addToast('حدث خطأ أثناء حفظ الهيكل', 'error');
      throw err;
    }
  };

  const handleUpdateStructure = async (
    structureId: string,
    structureData: Partial<ExamStructure>
  ): Promise<void> => {
    try {
      await updateStructure(structureId, structureData);
      addToast(`تم تحديث بيانات الهيكل "${structureData.title || ''}" بنجاح`);
    } catch (err) {
      console.error('Update structure error:', err);
      addToast('حدث خطأ أثناء تحديث الهيكل', 'error');
      throw err;
    }
  };

  const handleDeleteStructure = (structure: ExamStructure) => {
    setConfirmModalConfig({
      isOpen: true,
      title: tr('تحذير: حذف الهيكل وسجلاته نهائياً', 'Warning: Delete Structure & Records'),
      message: tr(
        `هل أنت متأكد من حذف الهيكل "${structure.title}"؟ سيتم حذف كافة سجلات حل الطلاب المرتبطة بهذا الهيكل ولا يمكن التراجع.`,
        `Are you sure you want to delete structure "${structure.title}"? All student progress records linked to this structure will be permanently deleted.`
      ),
      confirmText: tr('تأكيد الحذف النهائي', 'Confirm Delete'),
      cancelText: tr('تراجع', 'Cancel'),
      isDestructive: true,
      onConfirm: async () => {
        try {
          await deleteStructure(structure.id);
          addToast(
            tr(
              `تم حذف الهيكل "${structure.title}" وجميع سجلاته بنجاح`,
              `Structure "${structure.title}" and all its records deleted`
            )
          );
        } catch (err) {
          console.error('Delete structure error:', err);
          addToast(tr('تعذر حذف الهيكل', 'Failed to delete structure'), 'error');
        }
      },
    });
  };

  const handleSaveStructureProgress = async (
    record: Omit<StudentStructureProgress, 'id'> & { id?: string }
  ): Promise<StudentStructureProgress> => {
    try {
      const saved = await saveStudentStructureProgress(record);
      addToast(
        `تم حفظ حل الطالب "${record.studentName}" (${record.solvedCount}/${record.totalQuestions} سؤال - صحة ${record.overallAccuracyPercentage}%)`
      );
      return saved;
    } catch (err) {
      console.error('Save structure progress error:', err);
      addToast('حدث خطأ أثناء حفظ رصد الهيكل للطالب', 'error');
      throw err;
    }
  };

  const handleSaveBatchStructureProgress = async (
    records: Array<Omit<StudentStructureProgress, 'id'> & { id?: string }>
  ): Promise<StudentStructureProgress[]> => {
    try {
      const saved = await saveBatchStudentStructureProgress(records);
      addToast(
        `تم رصد وحفظ حل الهيكل لعدد ${saved.length} طالب دفعة واحدة بنجاح!`
      );
      return saved;
    } catch (err) {
      console.error('Save batch structure progress error:', err);
      addToast('حدث خطأ أثناء الحفظ الجماعي لسجلات الهيكل', 'error');
      throw err;
    }
  };

  const handleDeleteStructureProgress = (progress: StudentStructureProgress) => {
    const isImp =
      Boolean(progress.isImprovement) ||
      (progress.attemptNumber !== undefined && progress.attemptNumber > 1);
    setConfirmModalConfig({
      isOpen: true,
      title: isImp
        ? tr('تحذير: حذف محاولة تحسين من الهيكل', 'Warning: Delete Retake Attempt')
        : tr('تحذير: حذف سجل الطالب في الهيكل', 'Warning: Delete Structure Score Record'),
      message: isImp
        ? tr(
            `هل أنت متأكد من حذف محاولة التحسين رقم (${progress.attemptNumber || 2}) للطالب "${progress.studentName}" في هيكل "${progress.structureTitle}"؟ سيتم حذف هذه المحاولة من هذا الهيكل فقط مع بقاء ملف الطالب وباقي بياناته على المنصة.`,
            `Are you sure you want to delete retake attempt #${progress.attemptNumber || 2} for "${progress.studentName}" in "${progress.structureTitle}"? Only this attempt is removed while the student profile remains intact.`
          )
        : tr(
            `هل أنت متأكد من حذف سجل الطالب "${progress.studentName}" من هيكل "${progress.structureTitle}"؟ سيتم مسح درجات هذا السجل من الهيكل فقط ولن يتم حذف ملف الطالب من المنصة.`,
            `Are you sure you want to delete "${progress.studentName}"'s record from "${progress.structureTitle}"? Only these structure scores are cleared; the student profile stays safe.`
          ),
      confirmText: isImp ? tr('حذف المحاولة', 'Delete Attempt') : tr('مسح الدرجات فقط', 'Clear Scores Only'),
      cancelText: tr('تراجع', 'Cancel'),
      isDestructive: true,
      onConfirm: async () => {
        try {
          await deleteStudentStructureProgress(progress.id);
          addToast(
            isImp
              ? tr('تم حذف محاولة التحسين من الهيكل بنجاح', 'Retake attempt deleted from structure')
              : tr(
                  'تم مسح درجات الطالب من الهيكل بنجاح (ملف الطالب باقٍ على المنصة)',
                  'Student structure scores cleared (profile preserved)'
                )
          );
        } catch (err) {
          console.error('Delete structure progress error:', err);
          addToast(tr('تعذر حذف سجل الهيكل', 'Failed to delete structure record'), 'error');
        }
      },
    });
  };

  const handleDeleteStudentsFromStructure = async (
    structure: ExamStructure,
    studentsToRemove: Student[]
  ) => {
    if (!studentsToRemove || studentsToRemove.length === 0) return;
    try {
      await deleteStudentsFromStructure(
        structure.id,
        studentsToRemove.map((s) => s.id)
      );
      if (studentsToRemove.length === 1) {
        addToast(
          `تم حذف سطر الطالب "${studentsToRemove[0].name}" من هيكل "${structure.title}" فقط (ملف الطالب وبياناته على المنصة لم تتأثر)`
        );
      } else {
        addToast(
          `تم حذف سطور (${studentsToRemove.length}) طلاب من هيكل "${structure.title}" فقط (ملفاتهم وبياناتهم على المنصة باقية كما هي)`
        );
      }
    } catch (err) {
      console.error('Delete students from structure error:', err);
      addToast('تعذر حذف سطر الطالب من الهيكل', 'error');
    }
  };

  const handleRestoreStudentsToStructure = async (
    structure: ExamStructure,
    studentDocIds?: string[]
  ) => {
    try {
      await restoreStudentsToStructure(structure.id, studentDocIds);
      addToast(
        studentDocIds && studentDocIds.length === 1
          ? `تمت استعادة سطر الطالب إلى هيكل "${structure.title}" بنجاح`
          : `تمت استعادة سطور الطلاب إلى هيكل "${structure.title}" بنجاح`
      );
    } catch (err) {
      console.error('Restore students to structure error:', err);
      addToast('تعذر استعادة سطر الطالب إلى الهيكل', 'error');
    }
  };

  /* =======================================================
     SETTINGS
     ======================================================= */

  const handleUpdateSettings = async (
    newSettings: TeacherSettings
  ) => {
    try {
      await saveTeacherSettings(
        newSettings
      );

      setSettings(
        newSettings
      );

      addToast(
        'تم حفظ الإعدادات بنجاح'
      );
    } catch (err) {
      console.error(
        'Save settings error:',
        err
      );

      addToast(
        'تعذر حفظ الإعدادات',
        'error'
      );
    }
  };

  const handleSeedSampleData =
    async () => {
      try {
        await seedSampleData();

        addToast(
          'لا توجد بيانات تجريبية. النظام يعمل ببياناتك الحقيقية فقط.',
          'info'
        );
      } catch (err) {
        console.error(
          'Sample data error:',
          err
        );

        addToast(
          'تعذر تنفيذ العملية',
          'error'
        );
      }
    };

  const handleClearAllData =
    async () => {
      try {
        await clearAllData();

        setStudents([]);
        setExams([]);
        setResults([]);
        setStructures([]);
        setStructureProgress([]);
        setSelectedStudent(null);
        setActiveScoringExam(null);
        setCurrentView(
          'dashboard'
        );

        addToast(
          'تم إفراغ كافة البيانات بنجاح',
          'info'
        );
      } catch (err) {
        console.error(
          'Clear data error:',
          err
        );

        addToast(
          'تعذر إفراغ البيانات',
          'error'
        );
      }
    };

  /* =======================================================
     IMPORT BACKUP
     ======================================================= */

  const handleImportJsonBackup =
    async (data: {
      students: Student[];
      exams: Exam[];
      results: ExamResult[];
      settings?: TeacherSettings;
    }) => {
      try {
        if (data.settings) {
          await saveTeacherSettings(
            data.settings
          );

          setSettings(
            data.settings
          );
        }

        /*
         * استيراد الطلاب
         */
        for (const student of
          data.students || []) {
          const {
            id,
            ...rest
          } = student;

          await addStudent(
            rest
          );
        }

        /*
         * استيراد الامتحانات
         */
        const importedExamIds =
          new Map<
            string,
            string
          >();

        for (const exam of
          data.exams || []) {
          const {
            id,
            ...rest
          } = exam;

          const newExamId =
            await addExam(
              rest
            );

          if (id) {
            importedExamIds.set(
              id,
              newExamId
            );
          }
        }

        /*
         * استيراد النتائج.
         *
         * نستخدم IDs الأصلية إذا كانت متوافقة
         * مع البيانات الحالية، وإلا نحاول
         * ربطها بالامتحان المستورد.
         */
        const importedResults =
          data.results || [];

        if (
          importedResults.length >
          0
        ) {
          const resultsToImport =
            importedResults.map(
              (result) => ({
                ...result,
                id: '',
                examId:
                  importedExamIds.get(
                    result.examId
                  ) ||
                  result.examId,
              })
            );

          await saveBatchResults(
            resultsToImport
          );
        }

        addToast(
          'تم استيراد بيانات النسخة الاحتياطية بنجاح!'
        );
      } catch (err) {
        console.error(
          'Import backup error:',
          err
        );

        addToast(
          'فشل استيراد النسخة الاحتياطية',
          'error'
        );
      }
    };

  /* =======================================================
     GOOGLE LOGIN
     ======================================================= */

  const handleGoogleLogin =
    async () => {
      try {
        const user =
          await signInWithGoogle();

        if (user && isAllowedEmail(user.email)) {
          saveTeacherSession(user);
          setCurrentUser(user);
          setActiveWorkspace({
            ownerEmail: user.email,
            ownerName: user.displayName,
            ownerPhotoURL: user.photoURL || '',
            ownerSubject: user.subject || '',
            readOnly: false,
            isImpersonating: false,
          });
          addToast(
            `مرحباً بك! تم تسجيل الدخول: ${
              user.displayName ||
              user.email ||
              ''
            }`,
            'success'
          );
        }
      } catch (err: any) {
        if (
          err?.code !==
          'auth/popup-closed-by-user'
        ) {
          console.error(
            'Google login error:',
            err
          );

          addToast(
            'تعذر تسجيل الدخول بواسطة Google',
            'error'
          );
        }
      }
    };

  const handleGoogleLogout =
    async () => {
      try {
        clearTeacherSession();
        await signOutTeacher();
      } catch (err) {
        console.error(
          'Logout error:',
          err
        );
      } finally {
        clearTeacherSession();
        resetActiveWorkspace();
        setCurrentUser(null);
        setConfirmModalConfig((prev) => ({
          ...prev,
          isOpen: false,
        }));
        addToast(
          'تم تسجيل الخروج بنجاح',
          'info'
        );
      }
    };

  const requestGoogleLogout = () => {
    const dirtyCfg = getDirtyExitConfig('any');
    setConfirmModalConfig({
      isOpen: true,
      title: dirtyCfg
        ? tr('تحذير قبل تسجيل الخروج — تعديلات غير محفوظة', 'Sign Out Warning — Unsaved Changes')
        : tr('تأكيد تسجيل الخروج', 'Confirm Sign Out'),
      message: dirtyCfg
        ? dirtyCfg.message
        : tr(
            'هل أنت متأكد من رغبتك في تسجيل الخروج من حسابك؟ يمكنك تسجيل الدخول مجددًا في أي وقت عبر حساب Google الرسمي.',
            'Are you sure you want to sign out? You can sign back in anytime using your official Google account.'
          ),
      confirmText: tr('تسجيل الخروج', 'Sign Out'),
      cancelText: dirtyCfg ? tr('البقاء وحفظ التعديلات', 'Stay & Save') : tr('إلغاء', 'Cancel'),
      isDestructive: true,
      onConfirm: async () => {
        clearAllDirtyFlags();
        await handleGoogleLogout();
      },
    });
  };

  /* =======================================================
     EXPORT EXCEL (Opens Unified Selection Export Hub)
     ======================================================= */

  const [isGlobalExcelModalOpen, setIsGlobalExcelModalOpen] =
    useState(false);

  const handleExportAllExcel = () => {
    setIsGlobalExcelModalOpen(true);
  };

  /* =======================================================
     REFRESH PLATFORM & CLOUD SYNC (مزامنة وتحديث المنصة)
     ======================================================= */

  const [isRefreshingPlatform, setIsRefreshingPlatform] = useState(false);

  const handleRefreshPlatform = async () => {
    try {
      setIsRefreshingPlatform(true);
      addToast('جاري الاتصال بـ Firebase ومزامنة السجلات الأكاديمية...', 'info', 2000);

      const freshData = await syncAllDataFromFirestore();
      setStudents(freshData.students);
      setExams(freshData.exams);
      setResults(freshData.results);
      setSettings(freshData.settings);
      setStructures(freshData.structures || []);
      setStructureProgress(freshData.structureProgress || []);
      setOvertimeEntries(freshData.overtimeEntries || []);
      setOvertimeMonthlyConfigs(freshData.overtimeMonthlyConfigs || []);
      setTeacherTasks(freshData.teacherTasks || []);
      setTeacherNotes(freshData.teacherNotes || []);
      setLessonSummaries(freshData.lessonSummaries || []);
      setLessonVideos(freshData.lessonVideos || []);

      // Also refresh service worker & clear stale caches so latest deployed UI appears
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cacheKeys = await caches.keys();
          await Promise.all(cacheKeys.map((key) => caches.delete(key)));
        } catch (cacheErr) {
          console.debug('Cache clear skipped:', cacheErr);
        }
      }
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const registrations = await navigator.serviceWorker.getRegistrations();
          for (const registration of registrations) {
            await registration.update();
          }
        } catch (swErr) {
          console.debug('Service worker sync:', swErr);
        }
      }

      addToast(
        `تمت المزامنة بنجاح: تم جلب ${freshData.students.length} طالب، ${freshData.exams.length} امتحان، ${freshData.results.length} نتيجة مباشرة من فايربيز`,
        'success',
        4000
      );
    } catch (err) {
      console.error('Refresh platform error:', err);
      addToast('تمت استعادة البيانات المتاحة، تعذر الوصول للسحابة مؤقتاً', 'info', 3000);
    } finally {
      setIsRefreshingPlatform(false);
    }
  };

  /* =======================================================
     NAVIGATION
     ======================================================= */

  const performNavigateTo = (view: ViewMode) => {
    setCurrentView(view);
    setMobileMenuOpen(false);
    const labels: Record<string, string> = {
      dashboard: tr('لوحة التحكم الرئيسية', 'Main Dashboard'),
      students: tr('إدارة ملفات الطلاب وقائمة الكورس', 'Students & Course Enrollment'),
      exams: tr('سجلات الامتحانات', 'Exams Records'),
      structures: tr('قسم الهياكل ومتابعة حل الأسئلة ونسب الصحة', 'Structures & Progress Tracking'),
      'exam-generator': tr('منصة صناعة وتوليد الامتحانات الذكية', 'Smart Exam Generator'),
      'lesson-summaries': tr('ملخصات الدروس PDF', 'Lesson Summaries PDF Studio'),
      'lesson-video': tr('فيديو الشرح التفاعلي', 'Interactive Motion Video Studio'),
      reports: tr('التقارير الأكاديمية والرسوم البيانية', 'Academic Reports & Analytics'),
      overtime: tr('قسم المالية وحساب الأوفر تايم', 'Finance & Overtime'),
      workspace: tr('مساحة عمل المعلم', 'Teacher Workspace'),
      'admin-panel': isSuperAdmin
        ? tr('إدارة المدرسين والمشرفين', 'Manage Teachers & Admins')
        : tr('دليل المدرسين (اطلاع فقط)', 'Teachers Directory (Read-Only)'),
      settings: tr('إعدادات المنصة', 'Platform Settings'),
    };
    if (labels[view]) {
      recordLastActivity({
        tab: view,
        actionLabel: labels[view],
      });
    }
  };

  const navigateTo = (
    view: ViewMode
  ) => {
    if (view !== currentView) {
      const dirtyCfg = getDirtyExitConfig('view');
      if (dirtyCfg) {
        setConfirmModalConfig({
          isOpen: true,
          title: dirtyCfg.title,
          message: dirtyCfg.message,
          confirmText: tr('خروج بدون حفظ', 'Exit Without Saving'),
          cancelText: tr('البقاء وإكمال الحفظ', 'Stay & Save'),
          isDestructive: true,
          onConfirm: () => {
            dirtyCfg.clear();
            performNavigateTo(view);
          },
        });
        return;
      }
    }
    if (view !== 'workspace') setIsWorkspaceDirty(false);
    if (view !== 'overtime') setIsOvertimeDirty(false);
    if (view !== 'settings') setIsSettingsDirty(false);
    if (view !== 'structures') setIsStructuresDirty(false);
    if (view !== 'profile') setIsProfileDirty(false);
    performNavigateTo(view);
  };

  /* =======================================================
     SMART DAILY ALERTS & GLOBAL WHATSAPP REMINDERS
     ======================================================= */

  const allSmartAlerts = React.useMemo(
    () => computeStructureExamAlerts(structures, structureProgress, students),
    [structures, structureProgress, students]
  );

  const smartAlerts = React.useMemo(
    () => allSmartAlerts.filter((a) => !readAlertsMap[a.id]),
    [allSmartAlerts, readAlertsMap]
  );

  const readSmartAlerts = React.useMemo(
    () => allSmartAlerts.filter((a) => Boolean(readAlertsMap[a.id])),
    [allSmartAlerts, readAlertsMap]
  );

  const urgentAlertsCount = React.useMemo(
    () => smartAlerts.filter((a) => a.severity === 'critical' || a.severity === 'warning').length,
    [smartAlerts]
  );

  const handleToggleDailyAlertsDismiss = (dismissed: boolean) => {
    setDailyAlertsDismissed(dismissed);
    setDailyAlertsDismissedToday(dismissed);
  };

  const handleMarkAlertAsRead = (alertId: string) => {
    setReadAlertsMap((prev) => markAlertAsRead(alertId, prev));
    addToast(
      tr(
        'تم تحديد الإشعار كمقروء وانتهت فعاليته',
        'Notification marked as read and deactivated'
      ),
      'info'
    );
  };

  const handleMarkAllAlertsAsRead = () => {
    const ids = smartAlerts.map((a) => a.id);
    if (ids.length === 0) return;
    setReadAlertsMap((prev) => markAllAlertsAsRead(ids, prev));
    addToast(
      tr(
        `تم تحديد ${ids.length} إشعار كمقروء وانتهت فعاليتها`,
        `Marked ${ids.length} notifications as read and deactivated them`
      ),
      'success'
    );
  };

  const handleRestoreReadAlert = (alertId: string) => {
    setReadAlertsMap((prev) => unmarkAlertAsRead(alertId, prev));
    addToast(
      tr('تمت إعادة تفعيل الإشعار', 'Notification reactivated'),
      'info'
    );
  };

  const handleOpenBulkReminderFromAlert = (
    alert: StructureSmartAlert,
    targetMode: 'lagging' | 'incomplete'
  ) => {
    const ids =
      targetMode === 'lagging' && alert.laggingStudents.length > 0
        ? alert.laggingStudents.map((s) => s.student.id)
        : alert.incompleteStudents.map((s) => s.student.id);
    const label =
      targetMode === 'lagging' && alert.laggingStudents.length > 0
        ? `المتأخرين (<=50%) — ${alert.structure.title}`
        : `غير المكتملين — ${alert.structure.title}`;
    setIsAlertsDrawerOpen(false);
    setGlobalReminderState({
      isOpen: true,
      structure: alert.structure,
      studentIds: ids,
      audienceLabel: label,
      progressMap: alert.progressByStudentMap,
    });
  };

  const handleOpenBucketReminderFromDashboard = (
    structure: ExamStructure,
    studentIds: string[],
    label: string
  ) => {
    const progressMap = new Map<string, StudentStructureProgress[]>();
    structureProgress
      .filter((p) => p.structureId === structure.id)
      .forEach((p) => {
        const list = progressMap.get(p.studentDocId) || [];
        list.push(p);
        progressMap.set(p.studentDocId, list);
      });
    progressMap.forEach((list, k) => {
      list.sort((a, b) => (a.attemptNumber || 1) - (b.attemptNumber || 1));
      progressMap.set(k, list);
    });
    setGlobalReminderState({
      isOpen: true,
      structure,
      studentIds,
      audienceLabel: label,
      progressMap,
    });
  };

  const handleUpdateStructureExamDate = async (
    structureId: string,
    examDate: string
  ) => {
    await updateStructure(structureId, {
      examDate,
      updatedAt: new Date().toISOString(),
    });
    addToast(`تم تحديث موعد امتحان الهيكل إلى ${examDate}`, 'success');
  };

  const handleCreateTaskFromAlert = async (alert: StructureSmartAlert) => {
    await saveTeacherTask({
      title: `متابعة امتحان «${alert.structure.title}» (${alert.incompleteStudents.length} طالب متأخر)`,
      description: `${alert.reason}\nنسبة الإنجاز الحالية: ${alert.avgCompletionPct}%`,
      status: 'todo',
      priority: alert.severity === 'critical' ? 'high' : 'medium',
      category: 'structures',
      dueDate: alert.structure.examDate || undefined,
      linkedStructureId: alert.structure.id,
      linkedStructureTitle: alert.structure.title,
      subtasks: [
        {
          id: `sub_${Date.now()}_1`,
          text: `إرسال تذكير واتساب لعدد ${alert.incompleteStudents.length} طالب غير مكتمل`,
          done: false,
        },
        {
          id: `sub_${Date.now()}_2`,
          text: 'مراجعة الأسئلة غير المحلولة في الحصة القادمة',
          done: false,
        },
      ],
      createdAt: new Date().toISOString(),
    });
      addToast(
        tr(
          'تمت إضافة تنبيه الهيكل إلى مساحة عمل المعلم',
          'Structure alert added to Teacher Workspace'
        ),
        'success'
      );
  };

  const handleStartAllFresh = () => {
    const dirtyCfg = getDirtyExitConfig('any');
    setConfirmModalConfig({
      isOpen: true,
      title: dirtyCfg
        ? tr('تحذير: تغييرات غير محفوظة وإعادة ضبط التصفح', 'Warning: Unsaved Changes & Reset Navigation')
        : tr('تأكيد البدء من جديد ومسح المسودات المؤقتة', 'Confirm Start Fresh & Clear Drafts'),
      message: dirtyCfg
        ? dirtyCfg.message
        : tr(
            'هل تريد مسح مسودات العمل المؤقتة وإعادة ضبط الفلاتر والعودة للوحة التحكم الرئيسية؟ (بياناتك المحفوظة سحابياً لن تتأثر).',
            'Clear temporary local drafts, reset filters, and return to main dashboard? (Your saved cloud records remain safe).'
          ),
      confirmText: tr('تأكيد البدء من جديد', 'Confirm Reset'),
      cancelText: tr('تراجع', 'Cancel'),
      isDestructive: true,
      onConfirm: () => {
        clearAllDirtyFlags();
        clearAllActivityAndDrafts();
        clearLastActivity();
        clearViewState('MAIN_NAV_STATE');
        clearViewState('STUDENTS_VIEW');
        clearViewState('EXAMS_VIEW');
        clearViewState('STRUCTURES_VIEW_STATE');
        clearViewState('REPORTS_VIEW');
        setSelectedStudent(null);
        setCurrentView('dashboard');
        setLastActivityBannerDismissed(true);
        addToast(
          tr(
            'تمت إعادة ضبط النشاط للبدء من جديد من الصفحة الرئيسية',
            'Activity reset to start fresh from dashboard'
          ),
          'info'
        );
      },
    });
  };

  const activeTasksCount = teacherTasks.filter((t) => t.status !== 'done').length;

  const navItems = [
    {
      id: 'dashboard',
      label: tr('الرئيسية', 'Dashboard'),
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'students',
      label: tr('إدارة الطلاب', 'Students'),
      icon: Users,
      badge: students.length,
    },
    {
      id: 'exams',
      label: tr('إدارة الامتحانات', 'Exams'),
      icon: FileSpreadsheet,
      badge: exams.length,
    },
    {
      id: 'structures',
      label: tr('قسم الهياكل', 'Structures'),
      icon: Layers,
      badge: structures.length,
    },
    {
      id: 'exam-generator',
      label: tr('توليد الامتحانات (AI)', 'Exam Generator (AI)'),
      icon: Sparkles,
      badge: null,
    },
    {
      id: 'lesson-summaries',
      label: tr('ملخصات الدروس PDF', 'Lesson Summaries PDF'),
      icon: BookOpen,
      badge: lessonSummaries.length || null,
    },
    {
      id: 'lesson-video',
      label: tr('فيديو الشرح التفاعلي', 'Motion Video Studio'),
      icon: Video,
      badge: lessonVideos.length || null,
    },
    {
      id: 'scoring',
      label: tr('رصد النتائج', 'Score Entry'),
      icon: CheckSquare,
      badge: null,
    },
    {
      id: 'reports',
      label: tr('التقارير والإحصائيات', 'Reports & Analytics'),
      icon: BarChart3,
      badge: null,
    },
    {
      id: 'overtime',
      label: tr('المالية', 'Finance'),
      icon: Wallet,
      badge: overtimeEntries.filter((e) => !e.archived).length || null,
    },
    {
      id: 'workspace',
      label: tr('مساحة عمل المعلم', 'Teacher Workspace'),
      icon: Kanban,
      badge: activeTasksCount || null,
    },
    ...(isSuperAdmin || isAdminRole
      ? [
          {
            id: 'admin-panel',
            label: isSuperAdmin
              ? tr('إدارة المدرسين والأدمن', 'Manage Users')
              : tr('دليل المدرسين (اطلاع)', 'Teachers Directory'),
            icon: Shield,
            badge: null,
          },
        ]
      : []),
    {
      id: 'settings',
      label: tr('الإعدادات', 'Settings'),
      icon: SettingsIcon,
      badge: null,
    },
  ];

  /* =======================================================
     LOADING
     ======================================================= */

  if (
    loading ||
    !authInitialized
  ) {
    return (
      <AppLoader
        message={tr(
          'جاري الاتصال بـ Firebase ومزامنة السجلات الأكاديمية...',
          'Connecting to Firebase and syncing academic records...'
        )}
      />
    );
  }

  /* =======================================================
     LOGIN
     ======================================================= */

  if (
    !currentUser ||
    !isAuthorized
  ) {
    return (
      <LoginPage
        currentUser={currentUser}
        onAuthorizedLogin={(user) => {
          if (user && isAllowedEmail(user.email)) {
            saveTeacherSession(user);
            setCurrentUser(user);
            setActiveWorkspace({
              ownerEmail: user.email,
              ownerName: user.displayName,
              ownerPhotoURL: user.photoURL || '',
              ownerSubject: user.subject || '',
              readOnly: false,
              isImpersonating: false,
            });
          } else {
            clearTeacherSession();
            resetActiveWorkspace();
            setCurrentUser(null);
          }
        }}
        onSignOut={handleGoogleLogout}
      />
    );
  }

  /* =======================================================
     MAIN UI
     ======================================================= */

  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 flex flex-col font-sans antialiased selection:bg-amber-500 selection:text-white transition-colors"
      dir={dir}
    >
      {/* =================================================
          TOASTS
          ================================================= */}

      <ToastContainer
        toasts={toasts}
        onClose={removeToast}
      />

      {/* =================================================
          UNIFIED PLATFORM SWITCHER BAR (4 Sections)
          ================================================= */}
      <div className="bg-slate-900 dark:bg-slate-950 text-white border-b border-amber-500/30 px-2 sm:px-4 lg:px-6 py-1.5 z-50 w-full">
        <div className="w-full max-w-[1600px] mx-auto flex items-center justify-between gap-2 min-w-0">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar touch-pan-x py-0.5">
            <button
              type="button"
              onClick={() => {
                if (
                  currentView === 'exam-generator' ||
                  currentView === 'lesson-summaries' ||
                  currentView === 'lesson-video'
                ) {
                  navigateTo('dashboard');
                }
              }}
              className={`px-2.5 sm:px-3.5 py-1 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                currentView !== 'exam-generator' &&
                currentView !== 'lesson-summaries' &&
                currentView !== 'lesson-video'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-sm shadow-amber-500/30'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>{tr('التسجيل', 'Records')}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('exam-generator')}
              className={`px-2.5 sm:px-3.5 py-1 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                currentView === 'exam-generator'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-sm shadow-amber-500/30'
                  : 'bg-slate-800/80 text-amber-300 hover:text-amber-200 hover:bg-slate-800 border border-amber-500/30'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{tr('الامتحانات', 'Exams')}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('lesson-summaries')}
              className={`px-2.5 sm:px-3.5 py-1 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                currentView === 'lesson-summaries'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-sm shadow-amber-500/30'
                  : 'bg-slate-800/80 text-emerald-300 hover:text-emerald-200 hover:bg-slate-800 border border-emerald-500/30'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{tr('الملخصات', 'Summaries')}</span>
              {lessonSummaries.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black ${
                    currentView === 'lesson-summaries'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  {lessonSummaries.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('lesson-video')}
              className={`px-2.5 sm:px-3.5 py-1 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                currentView === 'lesson-video'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-sm shadow-amber-500/30'
                  : 'bg-slate-800/80 text-sky-300 hover:text-sky-200 hover:bg-slate-800 border border-sky-500/30'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>{tr('فيديو الشرح', 'Video Studio')}</span>
              {lessonVideos.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black ${
                    currentView === 'lesson-video'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-sky-500/20 text-sky-200'
                  }`}
                >
                  {lessonVideos.length}
                </span>
              )}
            </button>

            <button
              id="btn-quran-radio-topbar"
              type="button"
              onClick={() => openQuranRadioModal()}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35"
              title={tr('إذاعة القرآن الكريم مباشر', 'Live Quran Radio')}
              aria-label={tr('إذاعة القرآن الكريم', 'Quran Radio')}
            >
              <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{tr('إذاعة القرآن', 'Quran Radio')}</span>
            </button>
          </div>

          <div className="hidden xl:flex items-center gap-2 text-[11px] text-slate-400 font-bold shrink-0 whitespace-nowrap">
            <span>
              {tr(
                'Records • التسجيل • الامتحانات • الملخصات • فيديو الشرح',
                'Records • Exams • Summaries • Video'
              )}
            </span>
          </div>
        </div>
      </div>

      {currentView === 'exam-generator' ? (
        <div key={wsState.ownerEmail || 'none'} className="flex-1 flex flex-col">
          <HeshamExamApp
            externalUser={currentUser}
            onBackToRecords={() => navigateTo('dashboard')}
          />
        </div>
      ) : (
        <>

      {/* =================================================
          HEADER
          ================================================= */}

      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-xs transition-colors w-full">
        <div className="w-full max-w-[1600px] mx-auto px-2 sm:px-4 lg:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">

          {/* Brand */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              onClick={() =>
                setMobileMenuOpen(
                  (prev) => !prev
                )
              }
              className="p-1.5 sm:p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl lg:hidden cursor-pointer shrink-0"
              title="القائمة"
              aria-label="القائمة"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>

            <div
              onClick={() =>
                navigateTo(
                  'dashboard'
                )
              }
              className="flex items-center gap-1.5 sm:gap-3 cursor-pointer group shrink-0"
            >
              <div className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-xl p-0.5 bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 shadow-md shadow-amber-500/20 shrink-0 overflow-hidden">
                <img
                  src={activeBrandLogo}
                  alt={activeDisplayName || 'Records'}
                  className="w-full h-full object-cover rounded-[10px]"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div className="hidden sm:block min-w-0 max-w-[140px]">
                <div className="text-amber-500 font-extrabold text-sm sm:text-base leading-tight font-sans tracking-wide truncate">
                  Records
                </div>

                <p className="text-[10px] text-slate-400 dark:text-slate-400 tracking-wider font-sans truncate">
                  {activeDisplayName || tr('السجلات الأكاديمية', 'Academic Records')}
                </p>
              </div>
            </div>
          </div>

          {/* Header Tools (use justify-start so items never clip behind brand in RTL overflow) */}
          <div className="flex-1 min-w-0 flex items-center justify-start xl:justify-end gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar touch-pan-x py-1">

            {/* Global Bilingual Switcher (Egypt Flag for Arabic / EN) */}
            <div className="shrink-0">
              <LanguageSwitcher variant="compact" />
            </div>

            {/* Quick Live Quran Radio Button (always visible on phone, laptop & desktop) */}
            <button
              id="btn-quran-radio-header"
              type="button"
              onClick={() => openQuranRadioModal()}
              className="p-1.5 sm:p-2 xl:px-2.5 border border-emerald-500/35 dark:border-emerald-500/40 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
              title={tr('إذاعة القرآن الكريم مباشر', 'Live Quran Radio')}
              aria-label={tr('إذاعة القرآن الكريم', 'Quran Radio')}
            >
              <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="hidden xl:inline">{tr('إذاعة القرآن', 'Radio')}</span>
            </button>

            {/* Global Smart Daily Alerts Bell Button */}
            <button
              id="btn-smart-alerts-bell"
              type="button"
              onClick={() => setIsAlertsDrawerOpen(true)}
              className={`relative p-1.5 sm:p-2 2xl:px-2.5 border rounded-xl text-xs font-bold flex items-center gap-1 transition-all shadow-xs cursor-pointer shrink-0 whitespace-nowrap ${
                smartAlerts.length > 0
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title={tr('مركز التنبيهات الذكية اليومية والتذكير الجماعي عبر واتساب', 'Daily Smart Alerts & WhatsApp Bulk Reminders')}
              aria-label={tr('التنبيهات', 'Alerts')}
            >
              <BellRing className={`w-4 h-4 shrink-0 ${urgentAlertsCount > 0 ? 'text-rose-500' : 'text-amber-500'}`} />
              <span className="hidden 2xl:inline">{tr('التنبيهات', 'Alerts')}</span>
              {smartAlerts.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white font-mono tabular-nums text-[10px] font-black leading-tight">
                  {smartAlerts.length}
                </span>
              )}
            </button>

            {/* Platform Refresh Button */}
            <button
              id="btn-refresh-platform"
              onClick={handleRefreshPlatform}
              disabled={isRefreshingPlatform}
              className="p-1.5 sm:p-2 xl:px-2.5 border border-amber-500/30 dark:border-amber-500/40 rounded-xl text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
              title={tr('تحديث المنصة ومزامنة أحدث السجلات', 'Sync & Refresh Platform')}
              aria-label={tr('تحديث المنصة', 'Refresh')}
            >
              <RefreshCw className={`w-4 h-4 text-amber-500 shrink-0 ${isRefreshingPlatform ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">{tr('تحديث', 'Refresh')}</span>
            </button>

            {/* Install Button */}
            <button
              id="btn-install-pwa-header"
              onClick={handleTriggerInstall}
              className="hidden md:inline-flex p-2 xl:px-2.5 border border-amber-500/30 dark:border-amber-500/40 rounded-xl text-xs font-bold hover:bg-amber-500/15 bg-amber-500/10 text-amber-600 dark:text-amber-400 items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
              title={tr('تثبيت التطبيق مباشرة على الهاتف أو سطح المكتب', 'Install App on Phone or Desktop')}
              aria-label={tr('تثبيت', 'Install')}
            >
              <Download className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="hidden xl:inline">{tr('تثبيت', 'Install')}</span>
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-1.5 sm:p-2 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 bg-white dark:bg-slate-900 shadow-xs transition cursor-pointer shrink-0"
              title={
                theme === 'dark'
                  ? tr('التبديل إلى الوضع الفاتح', 'Switch to Light Mode')
                  : tr('التبديل إلى الوضع الليلي', 'Switch to Dark Mode')
              }
              aria-label={tr('تغيير المظهر', 'Toggle Theme')}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            {/* Quick Search Icon (mobile/tablet/laptop) */}
            <button
              onClick={() => setIsSearchModalOpen(true)}
              className="xl:hidden p-1.5 sm:p-2 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 bg-white dark:bg-slate-900 shadow-xs transition cursor-pointer shrink-0"
              title={tr('بحث سريع (⌘K)', 'Quick Search (⌘K)')}
              aria-label={tr('بحث سريع', 'Quick Search')}
            >
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            </button>

            {/* Search Bar on Wide Desktop */}
            <div
              onClick={() => setIsSearchModalOpen(true)}
              className="hidden xl:flex items-center bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 rounded-full w-40 2xl:w-52 border border-transparent hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer transition-colors shrink-0 gap-1.5"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-xs text-slate-400 dark:text-slate-400 flex-1 truncate">
                {tr('بحث بالاسم أو ID...', 'Search name or ID...')}
              </span>
              <kbd className="hidden 2xl:inline font-mono text-[10px] bg-white dark:bg-slate-700 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-slate-400">
                ⌘K
              </kbd>
            </div>

            {/* Excel */}
            <button
              onClick={handleExportAllExcel}
              className="hidden md:inline-flex p-2 xl:px-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 bg-white dark:bg-slate-900 shadow-xs text-slate-700 dark:text-slate-200 items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title={tr('تصدير جميع البيانات إلى Excel', 'Export all data to Excel')}
              aria-label="Excel"
            >
              <FileDown className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="hidden xl:inline">Excel</span>
            </button>

            {/* User */}
            {currentUser && (
              <div className="flex items-center gap-1 sm:gap-1.5 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 p-0.5 sm:p-1 rounded-xl text-xs shrink-0">
                <button
                  id="btn-header-profile"
                  type="button"
                  onClick={() => setIsProfileModalOpen(true)}
                  className="flex items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors cursor-pointer shrink-0"
                  title={tr('تعديل الملف الشخصي واللوجو', 'Edit Profile & Logo')}
                >
                  {currentUser.photoURL ? (
                    <img
                      src={currentUser.photoURL}
                      alt=""
                      className="w-6 h-6 rounded-full object-cover shrink-0 border border-amber-400/50"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-amber-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                      {currentUser.displayName?.[0] || currentUser.email?.[0] || 'R'}
                    </div>
                  )}

                  <span
                    className="font-medium text-amber-950 dark:text-amber-200 hidden lg:inline truncate max-w-[95px]"
                    title={currentUser.email || ''}
                  >
                    {currentUser.displayName || currentUser.email}
                  </span>
                </button>

                <button
                  id="btn-header-logout"
                  onClick={requestGoogleLogout}
                  className="p-1.5 2xl:px-2 2xl:py-1 text-rose-600 dark:text-rose-400 hover:text-white hover:bg-rose-600 dark:hover:bg-rose-600 border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 rounded-lg transition-all flex items-center gap-1 cursor-pointer shrink-0 text-xs font-bold active:scale-95 shadow-xs whitespace-nowrap"
                  title={tr('تسجيل الخروج من الحساب', 'Sign Out')}
                  aria-label={tr('تسجيل الخروج', 'Sign Out')}
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">{tr('خروج', 'Sign Out')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* =================================================
          MAIN
          ================================================= */}

      <div className="flex-1 w-full max-w-[1600px] mx-auto px-2.5 sm:px-4 lg:px-6 py-3 sm:py-5 flex gap-4 lg:gap-5 overflow-x-clip items-start">

        {/* Desktop Sidebar */}
        <aside className="w-56 xl:w-64 shrink-0 hidden lg:block sticky top-20">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5 transition-colors max-h-[calc(100vh-6rem)] overflow-y-auto scroll-smooth">

            <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl p-0.5 bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 shadow-md shadow-amber-500/20 shrink-0 overflow-hidden">
                <img
                  src={activeBrandLogo}
                  alt={activeDisplayName || 'Records'}
                  className="w-full h-full object-cover rounded-[14px]"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div className="min-w-0">
                <div className="text-amber-500 font-extrabold text-sm leading-snug font-sans tracking-wide truncate">
                  Records
                </div>

                <p className="text-[11px] text-slate-400 dark:text-slate-400 font-sans truncate">
                  Academic Records & Management
                </p>
              </div>
            </div>

            <nav className="space-y-1.5">
              {navItems.map(
                (item) => {
                  const Icon =
                    item.icon;

                  const isActive =
                    currentView ===
                      item.id ||
                    (item.id ===
                      'students' &&
                      currentView ===
                        'profile');

                  return (
                    <button
                      key={
                        item.id
                      }
                      onClick={() => {
                        if (
                          item.id ===
                          'scoring'
                        ) {
                          if (
                            exams.length >
                            0
                          ) {
                            handleOpenScoring(
                              exams[0]
                            );
                          } else {
                            navigateTo(
                              'exams'
                            );

                            addToast(
                              'أنشئ أول امتحان لرصد الدرجات',
                              'info'
                            );
                          }
                        } else {
                          navigateTo(
                            item.id as ViewMode
                          );
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm transition-all duration-200 cursor-pointer ${
                        isActive
                          ? `bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-transparent text-amber-800 dark:text-amber-300 ${isRtl ? 'border-r-4' : 'border-l-4'} border-amber-500 font-black shadow-sm dark:shadow-none ring-1 ring-amber-500/30`
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`p-1.5 rounded-xl transition-colors ${
                            isActive
                              ? 'bg-amber-500 text-slate-950 shadow-xs shadow-amber-500/40'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        <span className={isActive ? 'font-black tracking-tight' : 'font-medium'}>
                          {
                            item.label
                          }
                        </span>
                      </div>

                      {item.badge !==
                        null &&
                        item.badge >
                          0 && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              isActive
                                ? 'bg-amber-500 text-slate-950 shadow-xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {
                              item.badge
                            }
                          </span>
                        )}
                    </button>
                  );
                }
              )}
            </nav>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (!wsState.isImpersonating) {
                    setIsProfileModalOpen(true);
                  }
                }}
                className={`w-full text-start bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl flex items-center gap-3 border border-slate-100 dark:border-slate-750 transition-colors ${
                  !wsState.isImpersonating ? 'hover:border-amber-400/50 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 cursor-pointer' : 'cursor-default'
                }`}
                title={!wsState.isImpersonating ? tr('تعديل الملف الشخصي واللوجو', 'Edit Profile & Logo') : undefined}
              >
                <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 border border-amber-400/40">
                  <img
                    src={activeBrandLogo}
                    alt=""
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold truncate text-slate-900 dark:text-white">
                    {activeDisplayName || tr('مدرس', 'Teacher')}
                  </p>

                  <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium truncate">
                    {wsState.ownerSubject || translateSubject(settings.defaultSubject, lang)}
                  </p>
                </div>

                {!wsState.isImpersonating && (
                  <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>

              <button
                id="btn-sidebar-logout"
                type="button"
                onClick={requestGoogleLogout}
                className="w-full mt-3 py-2 px-3 flex items-center justify-center gap-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:text-white bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 dark:hover:bg-rose-600 border border-rose-200/60 dark:border-rose-900/40 transition-all cursor-pointer shadow-xs active:scale-98"
                title={tr('تسجيل الخروج من المنصة', 'Sign out from platform')}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{tr('تسجيل الخروج', 'Sign Out')}</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs lg:hidden"
            onClick={() =>
              setMobileMenuOpen(
                false
              )
            }
          >
            <div
              className="w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full p-4 shadow-2xl flex flex-col justify-between overflow-y-auto"
              onClick={(event) =>
                event.stopPropagation()
              }
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={activeBrandLogo}
                      alt=""
                      className="w-8 h-8 rounded-lg object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />

                    <span className="font-extrabold text-sm text-amber-500 font-sans tracking-wide truncate">
                      Records
                    </span>
                  </div>

                  <button
                    onClick={() =>
                      setMobileMenuOpen(
                        false
                      )
                    }
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {navItems.map(
                    (item) => {
                      const Icon =
                        item.icon;

                      const isActive =
                        currentView ===
                        item.id;

                      return (
                        <button
                          key={
                            item.id
                          }
                          onClick={() => {
                            if (
                              item.id ===
                              'scoring'
                            ) {
                              if (
                                exams.length >
                                0
                              ) {
                                handleOpenScoring(
                                  exams[0]
                                );
                              } else {
                                navigateTo(
                                  'exams'
                                );
                              }
                            } else {
                              navigateTo(
                                item.id as ViewMode
                              );
                            }
                          }}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm ${
                            isActive
                              ? `bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold ${isRtl ? 'border-r-4' : 'border-l-4'} border-amber-500`
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <Icon className="w-4 h-4" />

                            <span>
                              {
                                item.label
                              }
                            </span>
                          </div>
                        </button>
                      );
                    }
                  )}
                </nav>

                {/* Quick Refresh in Drawer */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 mt-3 space-y-2">
                  <LanguageSwitcher variant="card" />
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleRefreshPlatform();
                    }}
                    disabled={isRefreshingPlatform}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/20 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <RefreshCw className={`w-4 h-4 text-amber-500 ${isRefreshingPlatform ? 'animate-spin' : ''}`} />
                      <span>{tr('تحديث ومزامنة المنصة', 'Refresh & Sync Platform')}</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2.5 mt-4">
                <button
                  onClick={
                    toggleTheme
                  }
                  className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/60 cursor-pointer"
                >
                  {theme ===
                  'dark' ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}

                  <span>
                    {theme === 'dark'
                      ? tr('الوضع النهاري', 'Light Mode')
                      : tr('الوضع الليلي', 'Dark Mode')}
                  </span>
                </button>

                {currentUser && (
                  <button
                    id="btn-mobile-logout"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      requestGoogleLogout();
                    }}
                    className="w-full py-2.5 px-4 text-rose-600 dark:text-rose-400 hover:text-white bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 dark:hover:bg-rose-600 border border-rose-200/60 dark:border-rose-900/40 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-98"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{tr('تسجيل الخروج', 'Sign Out')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Content */}
        <main className="flex-1 min-w-0 pb-20 lg:pb-6 space-y-4">
          {/* Workspace Impersonation / Read-Only Banner */}
          {wsState.isImpersonating && (
            <div
              className={`px-4 py-3 rounded-2xl border shadow-sm flex flex-wrap items-center justify-between gap-3 ${
                wsState.readOnly
                  ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-100'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeBrandLogo}
                  alt=""
                  className="w-9 h-9 rounded-xl object-cover border border-white/60 dark:border-slate-700 shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black truncate">
                      {wsState.ownerName || wsState.ownerEmail}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        wsState.readOnly
                          ? 'bg-sky-200/80 dark:bg-sky-900 text-sky-900 dark:text-sky-200'
                          : 'bg-amber-200/80 dark:bg-amber-900 text-amber-950 dark:text-amber-200'
                      }`}
                    >
                      {wsState.readOnly ? (
                        <>
                          <Eye className="w-3 h-3" />
                          {tr('وضع الاطلاع فقط — مشرف', 'Read-Only — Admin')}
                        </>
                      ) : (
                        <>
                          <Shield className="w-3 h-3" />
                          {tr('تعديل كامل — سوبر أدمن', 'Full Edit — Super Admin')}
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono opacity-80 truncate" dir="ltr">
                    {wsState.ownerEmail}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleReturnToMyWorkspace}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold transition cursor-pointer shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>{tr('العودة إلى صفحتي', 'Return to My Workspace')}</span>
              </button>
            </div>
          )}

          {/* Global Activity Persistence & Start Fresh Bar */}
          {!lastActivityBannerDismissed && (currentView !== 'dashboard' || getLastActivity()) && (
            <div className="bg-white dark:bg-slate-900 px-4 py-2.5 rounded-2xl border border-amber-500/30 shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="p-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
                  <History className="w-3.5 h-3.5" />
                </span>
                <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                  {tr('حفظ التقدم التلقائي نشط:', 'Auto progress active:')}
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-extrabold truncate">
                  {currentView === 'profile' && selectedStudent
                    ? tr(`تستعرض الآن ملف الطالب: ${selectedStudent.name}`, `Viewing student: ${selectedStudent.name}`)
                    : getLastActivity()?.actionLabel || tr('تم حفظ آخر تقدم لك في المنصة', 'Your latest progress is saved')}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {currentView === 'dashboard' && getLastActivity() && getLastActivity()?.tab !== 'dashboard' && (
                  <button
                    type="button"
                    onClick={() => {
                      const act = getLastActivity();
                      if (!act) return;
                      if (act.tab === 'profile' && act.studentId) {
                        const st = students.find((s) => s.id === act.studentId);
                        if (st) {
                          handleOpenStudentProfile(st);
                          return;
                        }
                      }
                      navigateTo(act.tab as ViewMode);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-black text-[11px] hover:bg-amber-400 transition cursor-pointer"
                  >
                    {tr('استكمال آخر نشاط', 'Resume Last Activity')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartAllFresh}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] transition cursor-pointer"
                  title={tr('إعادة ضبط التصفح والبدء من جديد', 'Reset navigation & start fresh')}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{tr('البدء من جديد', 'Start Fresh')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLastActivityBannerDismissed(true)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  title={tr('إخفاء الشريط', 'Dismiss bar')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {currentView ===
            'dashboard' && (
            <DashboardView
              students={
                students
              }
              exams={exams}
              allResults={
                results
              }
              settings={
                settings
              }
              structuresCount={structures.length}
              structures={structures}
              structureProgress={structureProgress}
              smartAlerts={smartAlerts}
              dailyAlertsDismissed={dailyAlertsDismissed}
              onToggleDailyAlertsDismiss={handleToggleDailyAlertsDismiss}
              onOpenAlertsDrawer={() => setIsAlertsDrawerOpen(true)}
              onOpenBulkReminder={handleOpenBulkReminderFromAlert}
              onRemindStructureBucket={handleOpenBucketReminderFromDashboard}
              onUpdateStructureExamDate={handleUpdateStructureExamDate}
              onCreateTaskFromAlert={handleCreateTaskFromAlert}
              onMarkAlertAsRead={handleMarkAlertAsRead}
              onMarkAllAlertsAsRead={handleMarkAllAlertsAsRead}
              teacherTasks={teacherTasks}
              teacherNotes={teacherNotes}
              onSaveTask={saveTeacherTask}
              onSaveNote={saveTeacherNote}
              onNavigate={(
                view
              ) => {
                if (
                  view ===
                    'scoring' &&
                  exams.length >
                    0
                ) {
                  handleOpenScoring(
                    exams[0]
                  );
                } else {
                  navigateTo(
                    view
                  );
                }
              }}
              onOpenStudentProfile={
                handleOpenStudentProfile
              }
              onAddStudent={
                handleOpenAddStudent
              }
              onAddExam={
                handleOpenAddExam
              }
              onOpenQuickSearch={() =>
                setIsSearchModalOpen(
                  true
                )
              }
              onExportAllExcel={
                handleExportAllExcel
              }
              onRefreshPlatform={
                handleRefreshPlatform
              }
              isRefreshing={
                isRefreshingPlatform
              }
              onOpenExamGenerator={() =>
                navigateTo('exam-generator')
              }
            />
          )}

          {currentView ===
            'students' && (
            <StudentsView
              students={
                students
              }
              allResults={
                results
              }
              settings={
                settings
              }
              structures={structures}
              structureProgress={structureProgress}
              onOpenProfile={
                handleOpenStudentProfile
              }
              onAddStudent={
                handleOpenAddStudent
              }
              onEditStudent={
                handleOpenEditStudent
              }
              onDeleteStudent={
                handleDeleteStudent
              }
              onExportAllExcel={
                handleExportAllExcel
              }
              onUpdateStudentStatus={
                handleUpdateStudentStatus
              }
              onPromoteStudents={handlePromoteStudents}
            />
          )}

          {currentView ===
            'profile' &&
            selectedStudent && (
              <StudentProfileView
                student={
                  selectedStudent
                }
                exams={exams}
                results={results.filter(
                  (result) =>
                    result.studentDocId ===
                    selectedStudent.id
                )}
                structures={structures}
                structureProgress={structureProgress.filter(
                  (sp) => sp.studentDocId === selectedStudent.id
                )}
                settings={
                  settings
                }
                onBack={() =>
                  navigateTo(
                    'students'
                  )
                }
                onEditStudent={
                  handleOpenEditStudent
                }
                onUpdateStudentStatus={
                  handleUpdateStudentStatus
                }
                onDeleteResult={
                  handleDeleteResult
                }
                onUpdateResult={
                  handleUpdateResult
                }
                onAddScoreForStudent={
                  handleOpenScoringForStudent
                }
                onUpdateResultAttachment={
                  handleUpdateResultAttachment
                }
                onSaveStructureProgress={handleSaveStructureProgress}
                onDeleteStructureProgress={handleDeleteStructureProgress}
                onOpenStructures={() => navigateTo('structures')}
                onPromoteStudents={handlePromoteStudents}
                onDirtyChange={setIsProfileDirty}
              />
            )}

          {currentView ===
            'exams' && (
            <ExamsView
              exams={exams}
              students={
                students
              }
              allResults={
                results
              }
              settings={
                settings
              }
              onAddExam={
                handleOpenAddExam
              }
              onEditExam={
                handleOpenEditExam
              }
              onDeleteExam={
                handleDeleteExam
              }
              onOpenScoring={
                handleOpenScoring
              }
              onUpdateExamAttachment={
                handleUpdateExamAttachment
              }
              onOpenExamGenerator={() =>
                navigateTo('exam-generator')
              }
            />
          )}

          {currentView === 'structures' && (
            <StructuresView
              structures={structures}
              structureProgress={structureProgress}
              students={students}
              settings={settings}
              onAddStructure={handleAddStructure}
              onUpdateStructure={handleUpdateStructure}
              onDeleteStructure={handleDeleteStructure}
              onSaveProgress={handleSaveStructureProgress}
              onSaveBatchProgress={handleSaveBatchStructureProgress}
              onDeleteProgress={handleDeleteStructureProgress}
              onDeleteStudentsFromStructure={handleDeleteStudentsFromStructure}
              onRestoreStudentsToStructure={handleRestoreStudentsToStructure}
              onOpenStudentProfile={handleOpenStudentProfile}
              onDirtyChange={setIsStructuresDirty}
            />
          )}

          {currentView ===
            'reports' && (
            <ReportsView
              students={
                students
              }
              exams={exams}
              allResults={
                results
              }
              settings={
                settings
              }
              structures={structures}
              structureProgress={structureProgress}
              onOpenStudentProfile={
                handleOpenStudentProfile
              }
            />
          )}

          {currentView === 'overtime' && (
            <OvertimeView
              entries={overtimeEntries}
              monthlyConfigs={overtimeMonthlyConfigs}
              onSaveEntry={saveOvertimeEntry}
              onArchiveEntry={archiveOvertimeEntry}
              onDeleteEntryPermanently={deleteOvertimeEntryPermanently}
              onSaveMonthlyConfig={saveOvertimeMonthlyConfig}
              onImportBackupMerge={importOvertimeBackupMerge}
              onNotify={addToast}
              onDirtyChange={setIsOvertimeDirty}
            />
          )}

          {currentView === 'workspace' && (
            <TeacherWorkspaceView
              tasks={teacherTasks}
              notes={teacherNotes}
              structures={structures}
              onSaveTask={saveTeacherTask}
              onDeleteTask={deleteTeacherTask}
              onSaveNote={saveTeacherNote}
              onDeleteNote={deleteTeacherNote}
              onNotify={addToast}
              onDirtyChange={setIsWorkspaceDirty}
            />
          )}

          {currentView === 'lesson-summaries' && (
            <LessonSummariesView
              settings={settings}
              savedSummaries={lessonSummaries}
              onSaveSummary={saveLessonSummary}
              onDeleteSummary={deleteLessonSummary}
              onNotify={addToast}
            />
          )}

          {currentView === 'lesson-video' && (
            <LessonVideoView
              teacherName={settings.teacherName}
              savedVideos={lessonVideos}
              savedSummaries={lessonSummaries}
              onSaveVideo={saveLessonVideo}
              onDeleteVideo={deleteLessonVideo}
              onToast={(type, message) =>
                addToast(message, type === 'warning' ? 'info' : type)
              }
            />
          )}

          {currentView === 'admin-panel' && (isSuperAdmin || isAdminRole) && (
            <AdminPanelView
              viewerRole={activeRole}
              activeWorkspaceEmail={wsState.ownerEmail}
              currentUserEmail={currentUser.email}
              currentUserName={currentUser.displayName || settings.teacherName || ''}
              currentUserPhotoURL={currentUser.photoURL || settings.customLogoUrl || ''}
              currentUserSubject={currentUser.subject || settings.defaultSubject || ''}
              onOpenWorkspace={handleOpenTeacherWorkspace}
              onProfileSaved={(updated) => {
                const nextUser: VerifiedTeacherUser = {
                  ...currentUser,
                  displayName: updated.displayName,
                  photoURL: updated.photoURL,
                  subject: updated.subject,
                };
                saveTeacherSession(nextUser);
                setCurrentUser(nextUser);
                setSettings((prev) => ({
                  ...prev,
                  teacherName: updated.displayName,
                  customLogoUrl: updated.photoURL,
                  ...(updated.subject ? { defaultSubject: updated.subject } : {}),
                }));
                addToast(
                  tr('تم حفظ بيانات الملف الشخصي واللوجو بنجاح', 'Profile & logo updated successfully'),
                  'success'
                );
              }}
              onNavigateToSettings={() => navigateTo('settings')}
              onOpenOwnWorkspace={() => {
                if (currentUser) {
                  setActiveWorkspace({
                    ownerEmail: currentUser.email,
                    ownerName: currentUser.displayName,
                    ownerPhotoURL: currentUser.photoURL || '',
                    ownerSubject: currentUser.subject || '',
                    readOnly: false,
                    isImpersonating: false,
                  });
                }
                navigateTo('dashboard');
              }}
              onNotify={(message, type) => addToast(message, type || 'info')}
            />
          )}

          {currentView ===
            'settings' && (
            <SettingsView
              settings={
                settings
              }
              students={
                students
              }
              exams={exams}
              allResults={
                results
              }
              currentUser={currentUser}
              onLogout={requestGoogleLogout}
              onUpdateSettings={
                handleUpdateSettings
              }
              onSeedSampleData={
                handleSeedSampleData
              }
              onClearAllData={
                handleClearAllData
              }
              onImportJsonBackup={
                handleImportJsonBackup
              }
              onDirtyChange={setIsSettingsDirty}
            />
          )}
        </main>
      </div>

      {/* Global Platform Footer */}
      <Footer />

      {/* =================================================
          MODALS
          ================================================= */}

      <StudentFormModal
        isOpen={
          isStudentModalOpen
        }
        onClose={() =>
          setIsStudentModalOpen(
            false
          )
        }
        onSave={
          handleSaveStudent
        }
        student={
          studentToEdit
        }
        studentToEdit={
          studentToEdit
        }
        existingStudents={
          students
        }
        settings={
          settings
        }
        onDirtyChange={setIsStudentModalDirty}
      />

      <ExamFormModal
        isOpen={
          isExamModalOpen
        }
        onClose={() =>
          setIsExamModalOpen(
            false
          )
        }
        onSave={
          handleSaveExam
        }
        exam={
          examToEdit
        }
        examToEdit={
          examToEdit
        }
        existingExams={
          exams
        }
        settings={
          settings
        }
        onDirtyChange={setIsExamModalDirty}
      />

      <ScoreEntryModal
        isOpen={
          isScoreModalOpen
        }
        onClose={() =>
          setIsScoreModalOpen(
            false
          )
        }
        exam={
          activeScoringExam
        }
        exams={exams}
        onSelectExam={(newExam) =>
          setActiveScoringExam(newExam)
        }
        students={
          students
        }
        /*
         * مهم جداً:
         * الرصد يعرض فقط نتائج الامتحان
         * الحالي، وليس نتائج جميع الامتحانات.
         */
        existingResults={
          activeScoringExam
            ? results.filter(
                (result) =>
                  result.examId ===
                  activeScoringExam.id
              )
            : []
        }
        settings={
          settings
        }
        onSaveBatch={
          handleSaveBatchScores
        }
        onSaveScores={
          handleSaveBatchScores
        }
        onDeleteResult={
          handleDeleteResult
        }
        onUpdateResultAttachment={
          handleUpdateResultAttachment
        }
        preselectedStudent={
          preselectedStudentForScore
        }
        onDirtyChange={setIsScoreModalDirty}
      />

      <QuickSearchModal
        isOpen={
          isSearchModalOpen
        }
        onClose={() =>
          setIsSearchModalOpen(
            false
          )
        }
        students={
          students
        }
        onSelectStudent={
          handleOpenStudentProfile
        }
      />

      <ExcelExportModal
        isOpen={isGlobalExcelModalOpen}
        onClose={() => setIsGlobalExcelModalOpen(false)}
        students={students}
        exams={exams}
        allResults={results}
        settings={settings}
        structures={structures}
        structureProgress={structureProgress}
        defaultExportMode="all_data"
      />

      <SmartAlertsDrawerModal
        isOpen={isAlertsDrawerOpen}
        onClose={() => setIsAlertsDrawerOpen(false)}
        alerts={smartAlerts}
        readAlerts={readSmartAlerts}
        readAlertsMap={readAlertsMap}
        teacherName={settings?.teacherName}
        onOpenBulkReminder={handleOpenBulkReminderFromAlert}
        onUpdateStructureExamDate={handleUpdateStructureExamDate}
        onCreateTaskFromAlert={handleCreateTaskFromAlert}
        onNavigateToStructures={() => navigateTo('structures')}
        onMarkAlertAsRead={handleMarkAlertAsRead}
        onMarkAllAlertsAsRead={handleMarkAllAlertsAsRead}
        onRestoreReadAlert={handleRestoreReadAlert}
      />

      {globalReminderState.isOpen && globalReminderState.structure && (
        <StructureReminderModal
          isOpen={globalReminderState.isOpen}
          onClose={() =>
            setGlobalReminderState((prev) => ({ ...prev, isOpen: false }))
          }
          structure={globalReminderState.structure}
          students={students}
          progressByStudentMap={globalReminderState.progressMap}
          teacherName={settings?.teacherName}
          initialStudentIds={globalReminderState.studentIds}
          initialAudienceLabel={globalReminderState.audienceLabel}
        />
      )}

      <ConfirmModal
        isOpen={
          confirmModalConfig.isOpen
        }
        title={
          confirmModalConfig.title
        }
        message={
          confirmModalConfig.message
        }
        confirmText={
          confirmModalConfig.confirmText
        }
        cancelText={
          confirmModalConfig.cancelText
        }
        isDestructive={
          confirmModalConfig.isDestructive
        }
        onConfirm={
          async () => {
            await confirmModalConfig.onConfirm();

            setConfirmModalConfig(
              (prev) => ({
                ...prev,
                isOpen: false,
              })
            );
          }
        }
        onCancel={() =>
          setConfirmModalConfig(
            (prev) => ({
              ...prev,
              isOpen: false,
            })
          )
        }
        onClose={() =>
          setConfirmModalConfig(
            (prev) => ({
              ...prev,
              isOpen: false,
            })
          )
        }
      />

      {currentUser && (
        <ProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
          email={currentUser.email}
          role={activeRole}
          initialDisplayName={currentUser.displayName || settings.teacherName || ''}
          initialPhotoURL={currentUser.photoURL || settings.customLogoUrl || ''}
          initialSubject={currentUser.subject || settings.defaultSubject || ''}
          onProfileSaved={(updated) => {
            const nextUser: VerifiedTeacherUser = {
              ...currentUser,
              displayName: updated.displayName,
              photoURL: updated.photoURL,
              subject: updated.subject,
            };
            saveTeacherSession(nextUser);
            setCurrentUser(nextUser);
            setSettings((prev) => ({
              ...prev,
              teacherName: updated.displayName,
              customLogoUrl: updated.photoURL,
              ...(updated.subject ? { defaultSubject: updated.subject } : {}),
            }));
            addToast(
              tr('تم حفظ بيانات الملف الشخصي واللوجو بنجاح', 'Profile & logo updated successfully'),
              'success'
            );
          }}
        />
      )}

      {/* Floating Quick Install Button */}
      {!isAppInstalled && (
        <button
          id="btn-floating-install-pwa"
          onClick={handleTriggerInstall}
          aria-label="تثبيت التطبيق مباشرة"
          title="تثبيت التطبيق مباشرة على الهاتف أو سطح المكتب"
          className="fixed bottom-20 left-4 sm:bottom-6 sm:left-6 z-40 w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 shadow-xl shadow-amber-500/30 flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 group cursor-pointer border border-white/20"
        >
          <Download className="w-5 h-5 transition-transform group-hover:translate-y-0.5" />
          <span className="sr-only">تثبيت التطبيق</span>
        </button>
      )}

      {/* Mobile Bottom Navigation Bar (lg:hidden) */}
      <nav
        id="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1.5 py-1 pb-safe flex items-center justify-start md:justify-around gap-1 overflow-x-auto no-scrollbar shadow-lg"
      >
        {[
          { id: 'dashboard', label: tr('الرئيسية', 'Home'), icon: LayoutDashboard },
          { id: 'students', label: tr('الطلاب', 'Students'), icon: Users, badge: students.length },
          { id: 'exams', label: tr('الامتحانات', 'Exams'), icon: FileSpreadsheet, badge: exams.length },
          { id: 'structures', label: tr('الهياكل', 'Structures'), icon: Layers, badge: structures.length },
          { id: 'exam-generator', label: tr('مولد امتحان', 'Exam AI'), icon: Sparkles },
          { id: 'lesson-summaries', label: tr('ملخصات PDF', 'PDF Notes'), icon: BookOpen, badge: lessonSummaries.length || undefined },
          { id: 'lesson-video', label: tr('فيديو الشرح', 'Video'), icon: Video, badge: lessonVideos.length || undefined },
          { id: 'reports', label: tr('التقارير', 'Reports'), icon: BarChart3 },
          {
            id: 'overtime',
            label: tr('المالية', 'Finance'),
            icon: Wallet,
            badge: overtimeEntries.filter((e) => !e.archived).length || undefined,
          },
          {
            id: 'workspace',
            label: tr('مساحة المعلم', 'Workspace'),
            icon: Kanban,
            badge: activeTasksCount || undefined,
          },
          ...(isSuperAdmin || isAdminRole
            ? [
                {
                  id: 'admin-panel',
                  label: isSuperAdmin ? tr('الإدارة', 'Admin') : tr('المدرسون', 'Teachers'),
                  icon: Shield,
                },
              ]
            : []),
          { id: 'settings', label: tr('الإعدادات', 'Settings'), icon: SettingsIcon },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigateTo(item.id as ViewMode)}
              className={`shrink-0 flex-1 min-w-[60px] min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl text-[10px] font-bold transition-all relative cursor-pointer ${
                isActive
                  ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                {item.badge !== undefined && item.badge !== null && item.badge > 0 && (
                  <span className="absolute -top-1 -right-2 px-1 text-[9px] font-black bg-amber-500 text-slate-950 rounded-full min-w-[14px] h-[14px] flex items-center justify-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="mt-0.5 tracking-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
        </>
      )}

      {/* Persistent Live Quran Radio Player (survives switching between Records, Exams, Summaries & Video Studio) */}
      <QuranRadioPlayer />
    </div>
  );
}