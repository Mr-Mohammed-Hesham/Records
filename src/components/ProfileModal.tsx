import React, { useEffect, useRef, useState } from 'react';
import { X, Camera, Save, User, BookOpen, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from '../utils/i18n';
import { compressProfileImage, updateOwnUserProfile } from '../services/accessControl';
import type { PlatformRole } from '../types';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  email: string;
  role: PlatformRole;
  initialDisplayName: string;
  initialPhotoURL?: string;
  initialSubject?: string;
  onProfileSaved: (updated: { displayName: string; photoURL: string; subject: string }) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  email,
  role,
  initialDisplayName,
  initialPhotoURL = '',
  initialSubject = '',
  onProfileSaved,
}) => {
  const { dir, tr } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [photoURL, setPhotoURL] = useState(initialPhotoURL);
  const [subject, setSubject] = useState(initialSubject);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDisplayName(initialDisplayName || '');
      setPhotoURL(initialPhotoURL || '');
      setSubject(initialSubject || '');
      setError(null);
      setSuccess(false);
    }
  }, [isOpen, initialDisplayName, initialPhotoURL, initialSubject]);

  if (!isOpen) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressProfileImage(file, 256);
      setPhotoURL(compressed);
    } catch (err: any) {
      setError(err?.message || tr('تعذر تحميل الصورة.', 'Could not load image.'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError(tr('يرجى كتابة الاسم.', 'Please enter your name.'));
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await updateOwnUserProfile({
        displayName: cleanName,
        photoURL,
        subject: subject.trim(),
      });
      setSuccess(true);
      onProfileSaved({
        displayName: cleanName,
        photoURL,
        subject: subject.trim(),
      });
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err: any) {
      setError(err?.message || tr('تعذر حفظ البيانات.', 'Failed to save profile.'));
    } finally {
      setSaving(false);
    }
  };

  const roleBadgeLabel =
    role === 'super_admin'
      ? tr('سوبر أدمن', 'Super Admin')
      : role === 'admin'
      ? tr('مشرف (اطلاع فقط)', 'Admin (View Only)')
      : tr('مدرس', 'Teacher');

  const fallbackLogo = `${import.meta.env.BASE_URL}teacher-logo.jpg`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      dir={dir}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white leading-tight">
                {tr('الملف الشخصي واللوجو', 'Profile & Logo')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                {tr('صورتك الشخصية تظهر كشعار لصفحتك في Records', 'Your photo appears as your logo across Records')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {/* Avatar / Logo picker */}
          <div className="flex flex-col items-center gap-3">
            <div className="relative group">
              <div className="w-24 h-24 rounded-2xl p-1 bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 shadow-lg overflow-hidden">
                <img
                  src={photoURL || fallbackLogo}
                  alt={displayName || 'Logo'}
                  className="w-full h-full object-cover rounded-xl bg-white"
                  referrerPolicy="no-referrer"
                />
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-2 -right-2 w-9 h-9 rounded-full bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center justify-center shadow-lg border-2 border-white dark:border-slate-900 transition cursor-pointer"
                title={tr('تغيير الصورة / اللوجو', 'Change Photo / Logo')}
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoChange}
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition cursor-pointer"
              >
                {tr('اختر صورة من جهازك', 'Choose Photo from Device')}
              </button>
              {photoURL && (
                <button
                  type="button"
                  onClick={() => setPhotoURL('')}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr('إزالة', 'Remove')}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                {email}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                {roleBadgeLabel}
              </span>
            </div>
          </div>

          {/* Display Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-amber-500" />
              {tr('الاسم الظاهر في المنصة', 'Display Name')}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={100}
              placeholder={tr('مثال: أ/ أحمد علي', 'e.g. Mr. Ahmed Ali')}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>

          {/* Subject */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-amber-500" />
              {tr('المادة / التخصص', 'Subject / Specialty')}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={80}
              placeholder={tr('مثال: الفيزياء / الرياضيات / اللغة العربية', 'e.g. Physics / Mathematics')}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{tr('تم تحديث الملف الشخصي والشعار بنجاح!', 'Profile & logo updated successfully!')}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition cursor-pointer"
            >
              {tr('إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ التعديلات', 'Save Changes')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
