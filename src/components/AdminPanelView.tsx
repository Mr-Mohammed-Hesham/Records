import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Shield,
  Users,
  UserPlus,
  Eye,
  Pencil,
  Trash2,
  Power,
  Activity,
  Search,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Mail,
  Clock,
  RefreshCw,
  UserCheck,
  UserX,
  LayoutGrid,
  List,
  Settings,
  Camera,
  Save,
  User,
  X,
  ArrowUpDown,
  Lock,
  Sparkles,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import {
  subscribeAllowedUsers,
  addAllowedUser,
  updateAllowedUser,
  deleteAllowedUser,
  subscribeActivityLogs,
  compressProfileImage,
  updateOwnUserProfile,
} from '../services/accessControl';
import type { AllowedUserRecord, ActivityLogEntry, PlatformRole } from '../types';
import { useLanguage } from '../utils/i18n';
import { ConfirmModal } from './ConfirmModal';

interface AdminPanelViewProps {
  viewerRole: PlatformRole;
  activeWorkspaceEmail: string;
  currentUserEmail?: string;
  currentUserName?: string;
  currentUserPhotoURL?: string;
  currentUserSubject?: string;
  onOpenWorkspace: (user: AllowedUserRecord, readOnly: boolean) => void;
  onProfileSaved?: (updated: { displayName: string; photoURL: string; subject: string }) => void;
  onNavigateToSettings?: () => void;
  onOpenOwnWorkspace?: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  viewerRole,
  activeWorkspaceEmail,
  currentUserEmail = '',
  currentUserName = '',
  currentUserPhotoURL = '',
  currentUserSubject = '',
  onOpenWorkspace,
  onProfileSaved,
  onNavigateToSettings,
  onOpenOwnWorkspace,
  onNotify,
}) => {
  const { dir, tr } = useLanguage();
  const isSuperAdmin = viewerRole === 'super_admin';

  const [tab, setTab] = useState<'users' | 'logs' | 'profile'>('users');
  const [users, setUsers] = useState<AllowedUserRecord[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & view controls
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'teacher' | 'admin'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'lastLogin'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Logs filter
  const [logRoleFilter, setLogRoleFilter] = useState<'all' | 'teacher' | 'admin'>('all');

  // Add user form (Super Admin only)
  const [showAddForm, setShowAddForm] = useState(true);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newRole, setNewRole] = useState<'teacher' | 'admin'>('teacher');
  const [newNotes, setNewNotes] = useState('');
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit user modal (Super Admin only)
  const [editTarget, setEditTarget] = useState<AllowedUserRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editRole, setEditRole] = useState<'teacher' | 'admin'>('teacher');
  const [editActive, setEditActive] = useState(true);
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete user confirmation
  const [deleteTarget, setDeleteTarget] = useState<AllowedUserRecord | null>(null);

  // Copy email helper
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  // Inline own profile editor
  const profileFileRef = useRef<HTMLInputElement | null>(null);
  const [profName, setProfName] = useState(currentUserName);
  const [profPhoto, setProfPhoto] = useState(currentUserPhotoURL);
  const [profSubject, setProfSubject] = useState(currentUserSubject);
  const [profSaving, setProfSaving] = useState(false);
  const [profError, setProfError] = useState<string | null>(null);
  const [profSuccess, setProfSuccess] = useState(false);

  useEffect(() => {
    setProfName(currentUserName || '');
    setProfPhoto(currentUserPhotoURL || '');
    setProfSubject(currentUserSubject || '');
  }, [currentUserName, currentUserPhotoURL, currentUserSubject]);

  useEffect(() => {
    setLoading(true);
    const unsubUsers = subscribeAllowedUsers(
      viewerRole,
      (list) => {
        setUsers(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    const unsubLogs = isSuperAdmin
      ? subscribeActivityLogs(viewerRole, setLogs)
      : () => {};

    return () => {
      unsubUsers();
      unsubLogs();
    };
  }, [viewerRole, isSuperAdmin]);

  // Derived metrics (strictly scoped by role)
  const scopedUsers = useMemo(
    () => (isSuperAdmin ? users : users.filter((u) => u.role === 'teacher')),
    [users, isSuperAdmin]
  );

  const teacherCount = scopedUsers.filter((u) => u.role === 'teacher').length;
  const adminCount = isSuperAdmin ? scopedUsers.filter((u) => u.role === 'admin').length : 0;
  const activeCount = scopedUsers.filter((u) => u.active).length;
  const disabledCount = scopedUsers.filter((u) => !u.active).length;

  const recentLoginsCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return scopedUsers.filter((u) => {
      if (!u.lastLoginAt) return false;
      const ts = new Date(u.lastLoginAt).getTime();
      return !Number.isNaN(ts) && ts >= sevenDaysAgo;
    }).length;
  }, [scopedUsers]);

  const uniqueSubjects = useMemo(() => {
    const set = new Set<string>();
    scopedUsers.forEach((u) => {
      const s = (u.subject || '').trim();
      if (s) set.add(s);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = scopedUsers.filter((u) => {
      if (isSuperAdmin && roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'disabled' && u.active) return false;
      if (subjectFilter !== 'all' && (u.subject || '').trim() !== subjectFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.subject || '').toLowerCase().includes(q) ||
        (isSuperAdmin && (u.notes || '').toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.displayName.localeCompare(b.displayName));
    } else if (sortBy === 'lastLogin') {
      sorted.sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));
    } else {
      sorted.sort((a, b) => (b.createdAt || b.updatedAt || '').localeCompare(a.createdAt || a.updatedAt || ''));
    }
    return sorted;
  }, [scopedUsers, search, roleFilter, statusFilter, subjectFilter, sortBy, isSuperAdmin]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (logRoleFilter !== 'all' && l.actorRole !== logRoleFilter) return false;
      if (!q) return true;
      return (
        l.actorEmail.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
      );
    });
  }, [logs, search, logRoleFilter]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setFormError(null);
    setAdding(true);
    try {
      const created = await addAllowedUser({
        email: newEmail,
        displayName: newName,
        role: newRole,
        subject: newSubject,
        notes: newNotes,
      });
      setNewEmail('');
      setNewName('');
      setNewSubject('');
      setNewNotes('');
      setNewRole('teacher');
      onNotify(
        tr(
          `تمت إضافة (${created.displayName}) بنجاح ومنحه صلاحية الدخول`,
          `Added ${created.displayName} successfully`
        ),
        'success'
      );
    } catch (err: any) {
      setFormError(err?.message || tr('تعذرت إضافة الحساب.', 'Could not add account.'));
    } finally {
      setAdding(false);
    }
  };

  const openEditModal = (u: AllowedUserRecord) => {
    if (!isSuperAdmin) return;
    setEditTarget(u);
    setEditName(u.displayName);
    setEditSubject(u.subject || '');
    setEditRole(u.role === 'admin' ? 'admin' : 'teacher');
    setEditActive(u.active);
    setEditNotes(u.notes || '');
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !editTarget) return;
    if (!editName.trim()) {
      onNotify(tr('يرجى إدخال الاسم.', 'Please enter a display name.'), 'error');
      return;
    }
    setSavingEdit(true);
    try {
      await updateAllowedUser(editTarget.email, {
        displayName: editName.trim(),
        subject: editSubject.trim(),
        role: editRole,
        active: editActive,
        notes: editNotes.trim(),
      });
      onNotify(
        tr(`تم تحديث بيانات ${editName.trim()} بنجاح`, `Updated ${editName.trim()} successfully`),
        'success'
      );
      setEditTarget(null);
    } catch (err: any) {
      onNotify(err?.message || tr('تعذر تحديث البيانات.', 'Could not update account.'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (u: AllowedUserRecord) => {
    if (!isSuperAdmin) return;
    try {
      await updateAllowedUser(u.email, { active: !u.active });
      onNotify(
        u.active
          ? tr(`تم إيقاف حساب ${u.displayName}`, `Disabled ${u.displayName}`)
          : tr(`تم تفعيل حساب ${u.displayName}`, `Activated ${u.displayName}`),
        'info'
      );
    } catch (err: any) {
      onNotify(err?.message || tr('تعذر تحديث الحالة.', 'Could not update status.'), 'error');
    }
  };

  const handleChangeRole = async (u: AllowedUserRecord, role: 'teacher' | 'admin') => {
    if (!isSuperAdmin || u.role === role) return;
    try {
      await updateAllowedUser(u.email, { role });
      onNotify(
        tr(
          `تم تغيير صلاحية ${u.displayName} إلى ${role === 'admin' ? 'مشرف (اطلاع فقط)' : 'مدرس'}`,
          `Updated ${u.displayName} role to ${role}`
        ),
        'success'
      );
    } catch (err: any) {
      onNotify(err?.message || tr('تعذر تغيير الصلاحية.', 'Could not change role.'), 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isSuperAdmin) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteAllowedUser(target.email);
      onNotify(
        tr(`تم إلغاء تصريح الحساب (${target.email})`, `Removed access for ${target.email}`),
        'info'
      );
    } catch (err: any) {
      onNotify(err?.message || tr('تعذر حذف الحساب.', 'Could not delete account.'), 'error');
    }
  };

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(email);
      setTimeout(() => setCopiedEmail(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleProfilePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfError(null);
    try {
      const compressed = await compressProfileImage(file, 256);
      setProfPhoto(compressed);
    } catch (err: any) {
      setProfError(err?.message || tr('تعذر تحميل الصورة.', 'Could not load image.'));
    } finally {
      if (profileFileRef.current) profileFileRef.current.value = '';
    }
  };

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfError(null);
    setProfSuccess(false);
    const trimmed = profName.trim();
    if (!trimmed) {
      setProfError(tr('يرجى إدخال الاسم.', 'Please enter your name.'));
      return;
    }
    setProfSaving(true);
    try {
      await updateOwnUserProfile({
        displayName: trimmed,
        photoURL: profPhoto,
        subject: profSubject.trim(),
      });
      onProfileSaved?.({
        displayName: trimmed,
        photoURL: profPhoto,
        subject: profSubject.trim(),
      });
      setProfSuccess(true);
      setTimeout(() => setProfSuccess(false), 3000);
    } catch (err: any) {
      setProfError(err?.message || tr('تعذر حفظ التغييرات.', 'Failed to save profile.'));
    } finally {
      setProfSaving(false);
    }
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return tr('لم يسجل دخول بعد', 'Never signed in');
    try {
      return new Date(iso).toLocaleString(dir === 'rtl' ? 'ar-EG' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return iso;
    }
  };

  if (viewerRole === 'teacher') {
    return (
      <div className="p-8 text-center text-slate-500">
        {tr('هذه الصفحة غير متاحة لحساب المدرس.', 'This page is not available for teacher accounts.')}
      </div>
    );
  }

  return (
    <div className="space-y-5" dir={dir}>
      {/* Hero Control Panel Header */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white rounded-3xl p-5 sm:p-6 border border-slate-800 shadow-xl space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0 overflow-hidden">
              {currentUserPhotoURL ? (
                <img
                  src={currentUserPhotoURL}
                  alt={currentUserName}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Shield className="w-7 h-7" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    isSuperAdmin
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  {isSuperAdmin ? tr('سوبر أدمن — تحكم كامل', 'Super Admin — Full Control') : tr('مشرف — اطلاع فقط', 'Admin — View Only')}
                </span>
                {currentUserEmail && (
                  <span className="text-[11px] font-mono text-slate-400 truncate" dir="ltr">
                    {currentUserEmail}
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                {isSuperAdmin
                  ? tr('لوحة تحكم السوبر أدمن — Records', 'Super Admin Control Panel — Records')
                  : tr('لوحة تحكم المشرف — Records', 'Admin Control Panel — Records')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                {isSuperAdmin
                  ? tr(
                      'إدارة كاملة للمدرسين والمشرفين، إضافة إيميلات Gmail الجديدة، متابعة سجل النشاط، وضبط ملفك الشخصي. حسابك ونشاطك مخفيان تماماً عن الجميع.',
                      'Full management of teachers & admins, onboarding new Gmail accounts, activity logs, and profile settings. Your account and activity remain strictly private.'
                    )
                  : tr(
                      'استعراض شامل لصفحات المدرسين وبياناتهم في وضع الاطلاع فقط، مع إمكانية تعديل ملفك الشخصي وإعداداتك الخاصة.',
                      'Complete view-only dashboard to inspect teacher profiles and workspaces, plus manage your own profile settings.'
                    )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setTab('users');
                  setShowAddForm(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{tr('إضافة جيميل مدرس', 'Add Teacher Gmail')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('profile')}
              className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <User className="w-4 h-4 text-amber-400" />
              <span>{tr('ملفي الشخصي', 'My Profile')}</span>
            </button>
            {onOpenOwnWorkspace && (
              <button
                type="button"
                onClick={onOpenOwnWorkspace}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <ExternalLink className="w-4 h-4 text-sky-400" />
                <span>{tr('صفحتي', 'My Workspace')}</span>
              </button>
            )}
            {onNavigateToSettings && (
              <button
                type="button"
                onClick={onNavigateToSettings}
                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 transition cursor-pointer"
                title={tr('إعدادات المنصة', 'Platform Settings')}
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'users'
                ? 'bg-amber-500 text-slate-950 shadow-lg'
                : 'bg-white/5 hover:bg-white/10 text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>
              {isSuperAdmin
                ? tr('المدرسون والمشرفون', 'Teachers & Admins')
                : tr('دليل المدرسين (اطلاع)', 'Teachers Directory')}
            </span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${tab === 'users' ? 'bg-slate-950/25' : 'bg-white/10'}`}>
              {scopedUsers.length}
            </span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                tab === 'logs'
                  ? 'bg-amber-500 text-slate-950 shadow-lg'
                  : 'bg-white/5 hover:bg-white/10 text-slate-200'
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>{tr('سجل النشاط', 'Activity Log')}</span>
              {logs.length > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${tab === 'logs' ? 'bg-slate-950/25' : 'bg-white/10'}`}>
                  {logs.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'profile'
                ? 'bg-amber-500 text-slate-950 shadow-lg'
                : 'bg-white/5 hover:bg-white/10 text-slate-200'
            }`}
          >
            <User className="w-4 h-4" />
            <span>{tr('ملفي الشخصي وإعداداتي', 'My Profile & Settings')}</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${isSuperAdmin ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('المدرسون', 'Teachers')}</span>
            <Users className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1.5 font-mono">{teacherCount}</div>
        </div>

        {isSuperAdmin && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{tr('المشرفون', 'Admins')}</span>
              <Shield className="w-4 h-4 text-sky-500" />
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-1.5 font-mono">{adminCount}</div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('حسابات نشطة', 'Active')}</span>
            <UserCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono">{activeCount}</div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('حسابات موقوفة', 'Disabled')}</span>
            <UserX className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1.5 font-mono">{disabledCount}</div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('دخول آخر 7 أيام', 'Active (7d)')}</span>
            <Clock className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1.5 font-mono">{recentLoginsCount}</div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr('المواد الدراسية', 'Subjects')}</span>
            <BookOpen className="w-4 h-4 text-orange-500" />
          </div>
          <div className="text-2xl font-black text-orange-600 dark:text-orange-400 mt-1.5 font-mono">{uniqueSubjects.length}</div>
        </div>
      </div>

      {/* ===================================================
          TAB 1: USERS / TEACHERS DIRECTORY
          =================================================== */}
      {tab === 'users' && (
        <>
          {/* Add New Teacher / Admin Gmail Form (Super Admin ONLY) */}
          {isSuperAdmin && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-start hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                  <UserPlus className="w-4 h-4 text-amber-500" />
                  <span>{tr('إضافة حساب Gmail جديد (مدرس أو مشرف)', 'Add Approved Gmail Account (Teacher or Admin)')}</span>
                </div>
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                  {showAddForm ? tr('إخفاء', 'Hide') : tr('فتح النموذج', 'Expand')}
                </span>
              </button>

              {showAddForm && (
                <form onSubmit={handleAddUser} className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('بريد Gmail', 'Gmail Address')} *
                      </label>
                      <input
                        type="email"
                        required
                        dir="ltr"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="teacher@gmail.com"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('الاسم الظاهر', 'Display Name')} *
                      </label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder={tr('اسم المدرس / المشرف', 'Teacher / Admin Name')}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('المادة (اختياري)', 'Subject (optional)')}
                      </label>
                      <input
                        type="text"
                        value={newSubject}
                        onChange={(e) => setNewSubject(e.target.value)}
                        placeholder={tr('مثال: Mathematics / الفيزياء', 'e.g. Mathematics')}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        {tr('الصلاحية', 'Role')}
                      </label>
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value === 'admin' ? 'admin' : 'teacher')}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                      >
                        <option value="teacher">{tr('مدرس (صفحة مستقلة كاملة)', 'Teacher (Own Workspace)')}</option>
                        <option value="admin">{tr('مشرف (اطلاع فقط على المدرسين)', 'Admin (View-Only Teachers)')}</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <input
                      type="text"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder={tr('ملاحظات داخلية لا يراها المدرس (اختياري)', 'Internal note hidden from user (optional)')}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                    />
                    <button
                      type="submit"
                      disabled={adding}
                      className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{adding ? tr('جاري الإضافة...', 'Adding...') : tr('إضافة وتفعيل', 'Add & Enable')}</span>
                    </button>
                  </div>

                  {formError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Toolbar: Search, Filters, Sort & View Switcher */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs flex flex-col xl:flex-row items-stretch xl:items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('ابحث بالاسم أو البريد أو المادة...', 'Search name, email, or subject...')}
                className="w-full ps-10 pe-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdmin && (
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  {(['all', 'teacher', 'admin'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRoleFilter(key)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        roleFilter === key
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {key === 'all' ? tr('الكل', 'All') : key === 'teacher' ? tr('مدرسون', 'Teachers') : tr('مشرفون', 'Admins')}
                    </button>
                  ))}
                </div>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">{tr('كل الحالات', 'All Statuses')}</option>
                <option value="active">{tr('نشط فقط', 'Active Only')}</option>
                <option value="disabled">{tr('موقوف فقط', 'Disabled Only')}</option>
              </select>

              {uniqueSubjects.length > 0 && (
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer max-w-[160px]"
                >
                  <option value="all">{tr('كل المواد', 'All Subjects')}</option>
                  {uniqueSubjects.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="newest">{tr('الأحدث', 'Newest')}</option>
                  <option value="name">{tr('الاسم', 'Name')}</option>
                  <option value="lastLogin">{tr('آخر دخول', 'Last Login')}</option>
                </select>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${viewMode === 'grid' ? 'bg-white dark:bg-slate-900 text-amber-500 shadow-xs' : 'text-slate-500'}`}
                  title={tr('عرض شبكي', 'Grid View')}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${viewMode === 'table' ? 'bg-white dark:bg-slate-900 text-amber-500 shadow-xs' : 'text-slate-500'}`}
                  title={tr('عرض جدول', 'Table View')}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Accounts Display */}
          {loading ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
              <span className="text-sm font-bold">{tr('جاري تحميل الحسابات...', 'Loading accounts...')}</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-2">
              <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                {isSuperAdmin
                  ? tr('لا توجد حسابات مطابقة — أضف أول إيميل من النموذج بالأعلى.', 'No matching accounts found.')
                  : tr('لا يوجد مدرسون مطابقون للبحث حالياً.', 'No matching teachers found.')}
              </p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredUsers.map((u) => {
                const isCurrentOpen = activeWorkspaceEmail === u.email;
                return (
                  <div
                    key={u.email}
                    className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 shadow-sm flex flex-col gap-3 transition ${
                      isCurrentOpen
                        ? 'border-amber-500 ring-2 ring-amber-500/20'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    } ${!u.active ? 'opacity-65' : ''}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                        {u.photoURL ? (
                          <img
                            src={u.photoURL}
                            alt={u.displayName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span className="text-lg font-black text-amber-500">
                            {(u.displayName || u.email)[0]?.toUpperCase()}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-black text-sm text-slate-900 dark:text-white truncate">
                            {u.displayName}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.role === 'admin'
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {u.role === 'admin' ? tr('مشرف', 'Admin') : tr('مدرس', 'Teacher')}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.active
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {u.active ? tr('نشط', 'Active') : tr('موقوف', 'Disabled')}
                          </span>
                        </div>

                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-1 flex items-center gap-1.5" dir="ltr">
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="truncate">{u.email}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(u.email)}
                            className="p-0.5 hover:text-amber-500 cursor-pointer shrink-0"
                            title={tr('نسخ البريد', 'Copy Email')}
                          >
                            {copiedEmail === u.email ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                          </button>
                        </div>

                        {u.subject && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1">
                            <BookOpen className="w-3 h-3 text-amber-500 shrink-0" />
                            <span>{u.subject}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{tr('آخر دخول:', 'Last login:')}</span>
                      <span className="text-slate-600 dark:text-slate-300 font-medium truncate">
                        {formatDateTime(u.lastLoginAt)}
                      </span>
                    </div>

                    {u.notes && isSuperAdmin && (
                      <div className="text-[11px] bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300">
                        {u.notes}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenWorkspace(u, !isSuperAdmin)}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          isSuperAdmin
                            ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                            : 'bg-sky-500 hover:bg-sky-600 text-white'
                        }`}
                      >
                        {isSuperAdmin ? (
                          <>
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{tr('دخول وتعديل الصفحة', 'Open & Edit')}</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>{tr('استعراض (اطلاع فقط)', 'View Only')}</span>
                          </>
                        )}
                      </button>

                      {isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-amber-400 hover:text-amber-600 transition cursor-pointer"
                            title={tr('تعديل بيانات الحساب', 'Edit Account')}
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className={`p-2 rounded-xl border transition cursor-pointer ${
                              u.active
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20'
                            }`}
                            title={u.active ? tr('إيقاف الحساب', 'Disable') : tr('تفعيل الحساب', 'Enable')}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(u)}
                            className="p-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition cursor-pointer"
                            title={tr('حذف التصريح', 'Remove Access')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* TABLE VIEW */
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="px-4 py-3 text-start">{tr('الحساب', 'Account')}</th>
                    <th className="px-4 py-3 text-start">{tr('البريد الإلكتروني', 'Email')}</th>
                    <th className="px-4 py-3 text-start">{tr('المادة', 'Subject')}</th>
                    <th className="px-4 py-3 text-start">{tr('الدور', 'Role')}</th>
                    <th className="px-4 py-3 text-start">{tr('الحالة', 'Status')}</th>
                    <th className="px-4 py-3 text-start">{tr('آخر دخول', 'Last Login')}</th>
                    <th className="px-4 py-3 text-end">{tr('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.map((u) => (
                    <tr key={u.email} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 flex items-center justify-center font-black text-amber-500">
                            {u.photoURL ? (
                              <img src={u.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              (u.displayName || u.email)[0]?.toUpperCase()
                            )}
                          </div>
                          <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap">{u.displayName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400" dir="ltr">{u.email}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{u.subject || '—'}</td>
                      <td className="px-4 py-3">
                        {isSuperAdmin ? (
                          <select
                            value={u.role}
                            onChange={(e) => handleChangeRole(u, e.target.value === 'admin' ? 'admin' : 'teacher')}
                            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-[11px] cursor-pointer"
                          >
                            <option value="teacher">{tr('مدرس', 'Teacher')}</option>
                            <option value="admin">{tr('مشرف', 'Admin')}</option>
                          </select>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                            {tr('مدرس', 'Teacher')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.active
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {u.active ? tr('نشط', 'Active') : tr('موقوف', 'Disabled')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(u.lastLoginAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenWorkspace(u, !isSuperAdmin)}
                            className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer ${
                              isSuperAdmin
                                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                : 'bg-sky-500 hover:bg-sky-600 text-white'
                            }`}
                          >
                            {isSuperAdmin ? <Pencil className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{isSuperAdmin ? tr('تعديل', 'Edit') : tr('اطلاع', 'View')}</span>
                          </button>
                          {isSuperAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:text-amber-500 cursor-pointer"
                                title={tr('إعدادات الحساب', 'Edit Account')}
                              >
                                <Settings className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(u)}
                                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:text-emerald-500 cursor-pointer"
                                title={u.active ? tr('إيقاف', 'Disable') : tr('تفعيل', 'Enable')}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                                title={tr('حذف', 'Remove')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ===================================================
          TAB 2: ACTIVITY LOGS (Super Admin ONLY)
          =================================================== */}
      {tab === 'logs' && isSuperAdmin && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shadow-xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('ابحث في سجل النشاط بالاسم أو البريد أو العملية...', 'Search logs by name, email, or action...')}
                className="w-full ps-10 pe-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(['all', 'teacher', 'admin'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLogRoleFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    logRoleFilter === key
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {key === 'all' ? tr('الكل', 'All') : key === 'teacher' ? tr('مدرسون', 'Teachers') : tr('مشرفون', 'Admins')}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            {filteredLogs.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                  {tr('لا توجد نشاطات مسجلة للمدرسين أو المشرفين بعد.', 'No activity recorded yet.')}
                </p>
                <p className="text-xs text-slate-400">
                  {tr('نشاط السوبر أدمن لا يُسجل نهائياً لحماية الخصوصية.', 'Super Admin activity is never logged.')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">
                          {log.actorName}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                          ({log.actorEmail})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.actorRole === 'admin'
                              ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {log.actorRole === 'admin' ? tr('مشرف', 'Admin') : tr('مدرس', 'Teacher')}
                        </span>
                        {log.action && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500">
                            {log.action}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{log.details}</p>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono shrink-0">
                      {formatDateTime(log.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================
          TAB 3: MY PROFILE & SETTINGS (Super Admin & Admin)
          =================================================== */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleSaveOwnProfile}
            className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5"
          >
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  {tr('إعدادات ملفي الشخصي واللوجو', 'My Profile & Logo Settings')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr('عدّل اسمك والمادة وصورتك الشخصية التي تظهر كشعار لصفحتك في Records', 'Customize your display name, subject, and photo/logo across Records')}
                </p>
              </div>
            </div>

            {/* Avatar Upload */}
            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <div className="relative shrink-0">
                <div className="w-24 h-24 rounded-3xl overflow-hidden border-2 border-amber-400 shadow-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center">
                  {profPhoto ? (
                    <img src={profPhoto} alt={profName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="text-3xl font-black text-amber-500">
                      {(profName || currentUserEmail || 'R')[0]?.toUpperCase()}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => profileFileRef.current?.click()}
                  className="absolute -bottom-1.5 -end-1.5 w-8 h-8 rounded-full bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center justify-center shadow-lg cursor-pointer"
                  title={tr('تغيير الصورة', 'Change Photo')}
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-center sm:text-start">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {tr('صورة البروفايل / الشعار الشخصي', 'Profile Photo / Custom Logo')}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr('تُستخدم هذه الصورة كلوجو في الهيدر والقائمة الجانبية ولوحة التحكم.', 'Displayed as your personal logo in the header, sidebar, and dashboard.')}
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <input
                    ref={profileFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleProfilePhotoPick}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => profileFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{tr('اختيار صورة من الجهاز', 'Upload Photo')}</span>
                  </button>
                  {profPhoto && (
                    <button
                      type="button"
                      onClick={() => setProfPhoto('')}
                      className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{tr('إزالة', 'Remove')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('الاسم الظاهر', 'Display Name')} *
                </label>
                <input
                  type="text"
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('المادة / التخصص', 'Subject / Specialty')}
                </label>
                <input
                  type="text"
                  value={profSubject}
                  onChange={(e) => setProfSubject(e.target.value)}
                  placeholder={tr('مثال: Mathematics', 'e.g. Mathematics')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>
            </div>

            {profError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{profError}</span>
              </div>
            )}

            {profSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{tr('تم حفظ إعدادات ملفك الشخصي بنجاح!', 'Profile settings saved successfully!')}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                disabled={profSaving}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm flex items-center gap-2 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{profSaving ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ التغييرات', 'Save Profile')}</span>
              </button>
            </div>
          </form>

          {/* Account Info & Permissions Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 h-fit">
            <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
              <Lock className="w-4 h-4 text-amber-500" />
              <span>{tr('تفاصيل الحساب والصلاحيات', 'Account & Permissions')}</span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                <div className="text-slate-500 dark:text-slate-400 mb-1">{tr('البريد النشط', 'Active Account')}</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white break-all" dir="ltr">
                  {currentUserEmail || '—'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                <div className="text-slate-500 dark:text-slate-400 mb-1">{tr('نوع الحساب', 'Account Role')}</div>
                <div className={`font-black flex items-center gap-1.5 ${isSuperAdmin ? 'text-amber-600 dark:text-amber-400' : 'text-sky-600 dark:text-sky-400'}`}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isSuperAdmin ? tr('سوبر أدمن (صلاحيات كاملة)', 'Super Admin (Full Access)') : tr('مشرف (اطلاع فقط على المدرسين)', 'Admin (Read-Only Teachers)')}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="font-bold text-slate-800 dark:text-slate-100">{tr('نطاق الصلاحيات:', 'Access Scope:')}</div>
                {isSuperAdmin ? (
                  <ul className="space-y-1 list-disc list-inside">
                    <li>{tr('إضافة وتفعيل وإيقاف وحذف حسابات المدرسين والمشرفين', 'Add, enable, disable & remove teachers/admins')}</li>
                    <li>{tr('دخول وتعديل جميع صفحات المدرسين', 'Open & edit any teacher workspace')}</li>
                    <li>{tr('متابعة سجل نشاط المدرسين والمشرفين', 'View teacher & admin activity logs')}</li>
                    <li>{tr('خصوصية كاملة لحسابك ونشاطك عن الجميع', 'Full privacy — hidden from all other roles')}</li>
                  </ul>
                ) : (
                  <ul className="space-y-1 list-disc list-inside">
                    <li>{tr('الاطلاع فقط على صفحات وبيانات المدرسين', 'View-only access to teacher workspaces')}</li>
                    <li>{tr('إدارة كاملة لصفحتك الشخصية وموادك وطلابك', 'Full control over your own workspace')}</li>
                    <li>{tr('تغيير اسمك وصورتك الشخصية والمادة', 'Customize your name, photo & subject')}</li>
                  </ul>
                )}
              </div>

              {onNavigateToSettings && (
                <button
                  type="button"
                  onClick={onNavigateToSettings}
                  className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span>{tr('فتح إعدادات المنصة الكاملة', 'Open Full Platform Settings')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          EDIT USER MODAL (Super Admin ONLY)
          =================================================== */}
      {isSuperAdmin && editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          dir={dir}
          onClick={() => setEditTarget(null)}
        >
          <form
            onSubmit={handleSaveEditUser}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {tr('تعديل بيانات الحساب', 'Edit Account')}
                </h3>
                <p className="text-[11px] font-mono text-slate-500" dir="ltr">
                  {editTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tr('الاسم الظاهر', 'Display Name')} *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tr('المادة', 'Subject')}
                </label>
                <input
                  type="text"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tr('الدور', 'Role')}
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value === 'admin' ? 'admin' : 'teacher')}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white"
                  >
                    <option value="teacher">{tr('مدرس', 'Teacher')}</option>
                    <option value="admin">{tr('مشرف (اطلاع)', 'Admin')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tr('الحالة', 'Status')}
                  </label>
                  <select
                    value={editActive ? 'active' : 'disabled'}
                    onChange={(e) => setEditActive(e.target.value === 'active')}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white"
                  >
                    <option value="active">{tr('نشط', 'Active')}</option>
                    <option value="disabled">{tr('موقوف', 'Disabled')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tr('ملاحظات داخلية', 'Internal Notes')}
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingEdit ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ التعديلات', 'Save Changes')}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title={tr('إلغاء تصريح الحساب', 'Remove Account Access')}
        message={
          deleteTarget
            ? tr(
                `هل تريد إلغاء تصريح دخول (${deleteTarget.displayName} - ${deleteTarget.email})؟ لن يتمكن من تسجيل الدخول بعد ذلك، بينما تظل بياناته محفوظة في السحابة.`,
                `Remove login access for (${deleteTarget.email})? They will no longer be able to sign in.`
              )
            : ''
        }
        confirmText={tr('تأكيد الإلغاء', 'Confirm Removal')}
        cancelText={tr('تراجع', 'Cancel')}
        isDestructive
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
