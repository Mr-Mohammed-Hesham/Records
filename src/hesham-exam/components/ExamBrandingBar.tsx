import React, { useRef, useState } from "react";
import { Building2, UserCheck, Upload, Trash2, Eye, EyeOff, AlertCircle } from "lucide-react";
import {
  ExamBrandingConfig,
  readAndOptimizeLogoFile,
} from "../utils/examBranding";

interface ExamBrandingBarProps {
  branding: ExamBrandingConfig;
  onChange: (next: ExamBrandingConfig) => void;
  compact?: boolean;
}

export const ExamBrandingBar: React.FC<ExamBrandingBarProps> = ({
  branding,
  onChange,
  compact = false,
}) => {
  const centerInputRef = useRef<HTMLInputElement | null>(null);
  const teacherInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleUpload = async (
    target: "center" | "teacher",
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await readAndOptimizeLogoFile(file);
      if (target === "center") {
        onChange({
          ...branding,
          centerLogoDataUrl: dataUrl,
          showCenterLogo: true,
        });
      } else {
        onChange({
          ...branding,
          teacherLogoDataUrl: dataUrl,
          showTeacherLogo: true,
        });
      }
    } catch (err: any) {
      setUploadError(err?.message || "تعذر تحميل صورة الشعار.");
    }
  };

  return (
    <div
      className={`rounded-xl border border-slate-800 bg-slate-950/70 ${
        compact ? "p-3 space-y-2.5" : "p-3.5 sm:p-4 space-y-3"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <Building2 className="w-4 h-4 text-teal-400 shrink-0" />
          <span>
            {compact
              ? "شعارات الامتحان (المركز التدريبي / المعلم) — تحديث فوري:"
              : "هوية وشعارات أعلى الامتحان (اختياري):"}
          </span>
        </div>
        <span className="text-[10.5px] text-slate-400">
          تمت إزالة صورة المعلم الافتراضية · يمكنك إضافة أي شعار أو حذفه بحرية
        </span>
      </div>

      {uploadError && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-950/60 border border-rose-800/80 text-rose-200 text-[11px]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 items-stretch">
        {/* Training Center Logo */}
        <div className="md:col-span-4 flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 min-w-0">
          <div className="w-12 h-11 rounded-lg border border-slate-700 bg-white flex items-center justify-center shrink-0 overflow-hidden p-0.5">
            {branding.centerLogoDataUrl ? (
              <img
                src={branding.centerLogoDataUrl}
                alt="لوجو المركز"
                className={`w-full h-full object-contain ${
                  branding.showCenterLogo ? "" : "opacity-30 grayscale"
                }`}
              />
            ) : (
              <Building2 className="w-5 h-5 text-slate-400" />
            )}
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="text-[11px] font-bold text-slate-200 truncate">
              لوجو المركز التدريبي
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => centerInputRef.current?.click()}
                className="px-2 py-1 rounded-md bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/40 text-teal-300 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                <span>{branding.centerLogoDataUrl ? "تغيير" : "إضافة"}</span>
              </button>
              <input
                ref={centerInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  handleUpload("center", e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {branding.centerLogoDataUrl && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...branding,
                        showCenterLogo: !branding.showCenterLogo,
                      })
                    }
                    className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title={branding.showCenterLogo ? "إخفاء الشعار" : "إظهار الشعار"}
                  >
                    {branding.showCenterLogo ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-amber-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...branding,
                        centerLogoDataUrl: "",
                        showCenterLogo: true,
                      })
                    }
                    className="px-1.5 py-1 rounded-md bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 text-rose-300 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-0.5 whitespace-nowrap"
                    title="حذف لوجو المركز التدريبي"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>حذف</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Teacher Logo */}
        <div className="md:col-span-4 flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 min-w-0">
          <div className="w-12 h-11 rounded-lg border border-slate-700 bg-white flex items-center justify-center shrink-0 overflow-hidden p-0.5">
            {branding.teacherLogoDataUrl ? (
              <img
                src={branding.teacherLogoDataUrl}
                alt="لوجو المعلم"
                className={`w-full h-full object-contain ${
                  branding.showTeacherLogo ? "" : "opacity-30 grayscale"
                }`}
              />
            ) : (
              <UserCheck className="w-5 h-5 text-slate-400" />
            )}
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="text-[11px] font-bold text-slate-200 truncate">
              لوجو المعلم (اختياري)
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => teacherInputRef.current?.click()}
                className="px-2 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                <span>{branding.teacherLogoDataUrl ? "تغيير" : "إضافة"}</span>
              </button>
              <input
                ref={teacherInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  handleUpload("teacher", e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {branding.teacherLogoDataUrl && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...branding,
                        showTeacherLogo: !branding.showTeacherLogo,
                      })
                    }
                    className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title={branding.showTeacherLogo ? "إخفاء لوجو المعلم" : "إظهار لوجو المعلم"}
                  >
                    {branding.showTeacherLogo ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-amber-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...branding,
                        teacherLogoDataUrl: "",
                        showTeacherLogo: true,
                      })
                    }
                    className="px-1.5 py-1 rounded-md bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 text-rose-300 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-0.5 whitespace-nowrap"
                    title="حذف لوجو المعلم"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>حذف</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center Name Input */}
        <div className="md:col-span-4 flex flex-col justify-center gap-1.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 min-w-0">
          <label className="text-[11px] font-bold text-slate-200 truncate">
            اسم المركز التدريبي (اختياري)
          </label>
          <input
            type="text"
            value={branding.centerName || ""}
            onChange={(e) =>
              onChange({
                ...branding,
                centerName: e.target.value,
              })
            }
            placeholder="مثال: مركز النخبة للتدريب"
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700/80 text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-1 focus:ring-teal-500"
          />
        </div>
      </div>
    </div>
  );
};
