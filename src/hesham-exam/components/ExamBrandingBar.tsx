import React, { useRef, useState } from "react";
import { Building2, UserCheck, Upload, Trash2, Check, Plus, AlertCircle } from "lucide-react";
import {
  ExamBrandingConfig,
  getBuiltinLogoUrls,
  preloadBuiltinLogoDataUrl,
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
  const newLogoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const builtins = getBuiltinLogoUrls();

  const handleToggleBuiltinCenter = async () => {
    const nextVal = !branding.useBuiltinCenterLogo;
    if (nextVal) {
      await preloadBuiltinLogoDataUrl(builtins.center);
    }
    onChange({
      ...branding,
      useBuiltinCenterLogo: nextVal,
    });
  };

  const handleToggleBuiltinTeacher = async () => {
    const nextVal = !branding.useBuiltinTeacherLogo;
    if (nextVal) {
      await preloadBuiltinLogoDataUrl(builtins.teacher);
    }
    onChange({
      ...branding,
      useBuiltinTeacherLogo: nextVal,
    });
  };

  const handleAddNewLogo = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await readAndOptimizeLogoFile(file);
      const cleanLabel = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[_-]+/g, " ")
        .trim()
        .slice(0, 22) || "شعار مخصص";

      const newLogo = {
        id: `logo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: cleanLabel,
        dataUrl,
        active: true,
      };

      onChange({
        ...branding,
        customLogos: [...(branding.customLogos || []), newLogo],
      });
    } catch (err: any) {
      setUploadError(err?.message || "تعذر تحميل صورة الشعار.");
    }
  };

  const handleToggleCustomLogo = (id: string) => {
    onChange({
      ...branding,
      customLogos: (branding.customLogos || []).map((l) =>
        l.id === id ? { ...l, active: !l.active } : l
      ),
    });
  };

  const handleDeleteCustomLogo = (id: string) => {
    onChange({
      ...branding,
      customLogos: (branding.customLogos || []).filter((l) => l.id !== id),
    });
  };

  const activeCount =
    (branding.useBuiltinCenterLogo ? 1 : 0) +
    (branding.useBuiltinTeacherLogo ? 1 : 0) +
    (branding.customLogos || []).filter((l) => l.active).length;

  return (
    <div
      className={`rounded-xl border border-slate-800 bg-slate-950/75 ${
        compact ? "p-3 space-y-2.5" : "p-3.5 sm:p-4 space-y-3"
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <Building2 className="w-4 h-4 text-teal-400 shrink-0" />
          <span>
            {compact
              ? "شعارات الامتحان الجاهزة (ضغطة واحدة للوضع أو الحذف):"
              : "شعارات أعلى الامتحان الجاهزة (بدون تحميل كل مرة):"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...branding,
                  useBuiltinCenterLogo: false,
                  useBuiltinTeacherLogo: false,
                  customLogos: (branding.customLogos || []).map((l) => ({
                    ...l,
                    active: false,
                  })),
                })
              }
              className="px-2 py-1 rounded-md bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 text-rose-300 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Trash2 className="w-3 h-3" />
              <span>إزالة الكل ({activeCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => newLogoInputRef.current?.click()}
            className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة لوجو جديد من الجهاز</span>
          </button>
          <input
            ref={newLogoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              handleAddNewLogo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {uploadError && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-950/60 border border-rose-800/80 text-rose-200 text-[11px]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Ready Logos Grid (Built-in Place + Built-in Teacher + Saved Custom Logos + Center Name) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-stretch">
        {/* Built-in Place / Institute Logo */}
        <button
          type="button"
          onClick={handleToggleBuiltinCenter}
          className={`lg:col-span-3 flex items-center gap-2.5 p-2 rounded-xl border text-start transition cursor-pointer min-w-0 ${
            branding.useBuiltinCenterLogo
              ? "bg-teal-950/50 border-teal-500/80 ring-1 ring-teal-500/40"
              : "bg-slate-900/90 border-slate-800 hover:border-slate-600"
          }`}
        >
          <div className="relative w-12 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
            <img
              src={builtins.center}
              alt="لوجو المكان"
              className={`w-full h-full object-contain ${
                branding.useBuiltinCenterLogo ? "" : "opacity-65"
              }`}
            />
            {branding.useBuiltinCenterLogo && (
              <span className="absolute top-0.5 end-0.5 w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center">
                <Check className="w-2.5 h-2.5" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-slate-100 truncate">
              لوجو المكان (جاهز)
            </div>
            <div
              className={`text-[10px] font-semibold ${
                branding.useBuiltinCenterLogo ? "text-teal-300" : "text-slate-400"
              }`}
            >
              {branding.useBuiltinCenterLogo ? "ظاهر بالامتحان · اضغط للإزالة" : "مخفي · اضغط للوضع"}
            </div>
          </div>
        </button>

        {/* Built-in Teacher Logo */}
        <button
          type="button"
          onClick={handleToggleBuiltinTeacher}
          className={`lg:col-span-3 flex items-center gap-2.5 p-2 rounded-xl border text-start transition cursor-pointer min-w-0 ${
            branding.useBuiltinTeacherLogo
              ? "bg-amber-950/40 border-amber-500/80 ring-1 ring-amber-500/40"
              : "bg-slate-900/90 border-slate-800 hover:border-slate-600"
          }`}
        >
          <div className="relative w-12 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={builtins.teacher}
              alt="لوجو المعلم"
              className={`w-full h-full object-cover ${
                branding.useBuiltinTeacherLogo ? "" : "opacity-55 grayscale"
              }`}
            />
            {branding.useBuiltinTeacherLogo && (
              <span className="absolute top-0.5 end-0.5 w-4 h-4 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center">
                <Check className="w-2.5 h-2.5" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-slate-100 truncate flex items-center gap-1">
              <UserCheck className="w-3 h-3 text-amber-400 shrink-0" />
              <span>لوجو المعلم (جاهز)</span>
            </div>
            <div
              className={`text-[10px] font-semibold ${
                branding.useBuiltinTeacherLogo ? "text-amber-300" : "text-slate-400"
              }`}
            >
              {branding.useBuiltinTeacherLogo ? "ظاهر بالامتحان · اضغط للإزالة" : "محذوف · اضغط للوضع"}
            </div>
          </div>
        </button>

        {/* Saved Custom Logos Uploaded From Device */}
        {(branding.customLogos || []).map((logo) => (
          <div
            key={logo.id}
            className={`lg:col-span-3 flex items-center gap-2 p-2 rounded-xl border min-w-0 ${
              logo.active
                ? "bg-indigo-950/45 border-indigo-500/80 ring-1 ring-indigo-500/40"
                : "bg-slate-900/90 border-slate-800"
            }`}
          >
            <button
              type="button"
              onClick={() => handleToggleCustomLogo(logo.id)}
              className="flex items-center gap-2 flex-1 min-w-0 text-start cursor-pointer"
              title={logo.active ? "اضغط لإزالته من الامتحان" : "اضغط لوضعه في الامتحان"}
            >
              <div className="relative w-11 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                <img
                  src={logo.dataUrl}
                  alt={logo.label}
                  className={`w-full h-full object-contain ${
                    logo.active ? "" : "opacity-45 grayscale"
                  }`}
                />
                {logo.active && (
                  <span className="absolute top-0.5 end-0.5 w-3.5 h-3.5 rounded-full bg-indigo-500 text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold text-slate-100 truncate">
                  {logo.label}
                </div>
                <div
                  className={`text-[10px] font-semibold ${
                    logo.active ? "text-indigo-300" : "text-slate-400"
                  }`}
                >
                  {logo.active ? "ظاهر · اضغط للإزالة" : "محفوظ · اضغط للوضع"}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => handleDeleteCustomLogo(logo.id)}
              className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer shrink-0"
              title="حذف هذا الشعار نهائياً من القائمة"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        {/* Upload New Logo Quick Card (when no custom logos yet, sits nicely in grid) */}
        {(branding.customLogos || []).length === 0 && (
          <button
            type="button"
            onClick={() => newLogoInputRef.current?.click()}
            className="lg:col-span-3 flex items-center justify-center gap-2 p-2 rounded-xl border border-dashed border-slate-700 hover:border-amber-500/70 bg-slate-900/50 hover:bg-amber-500/10 text-slate-300 hover:text-amber-300 text-[11px] font-bold cursor-pointer transition min-w-0"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span className="truncate">رفع لوجو جديد وحفظه</span>
          </button>
        )}

        {/* Center Name Input */}
        <div className="lg:col-span-3 flex flex-col justify-center gap-1 p-2 rounded-xl bg-slate-900/90 border border-slate-800 min-w-0">
          <label className="text-[10.5px] font-bold text-slate-300 truncate">
            اسم المركز / المكان (اختياري)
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
            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700/80 text-white placeholder-slate-500 text-[11px] focus:outline-none focus:ring-1 focus:ring-teal-500"
          />
        </div>
      </div>
    </div>
  );
};
