import React, { useState, useRef, useEffect } from "react";
import { 
  UploadCloud, 
  Image as ImageIcon, 
  Camera, 
  Trash2, 
  Eye, 
  FileText, 
  Sparkles, 
  Plus, 
  CheckCircle2,
  Maximize2,
  X,
  FileCode,
  Edit3,
  Columns,
  Key,
  Copy,
  BookOpen,
  Info
} from "lucide-react";
import { ExamImage } from "../types";
import { processUploadFile } from "../utils/fileProcessor";
import { isRunningOnGitHubPages, isExternalOrigin, getGeminiApiKey } from "../config/api";

export interface ImageUploaderProps {
  images: ExamImage[];
  onImagesChange: (images: ExamImage[]) => void;
  onOpenCamera: () => void;
  examText: string;
  onExamTextChange: (text: string) => void;
  onOpenApiConfig?: () => void;
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  images,
  onImagesChange,
  onOpenCamera,
  examText,
  onExamTextChange,
  onOpenApiConfig,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activePreviewImage, setActivePreviewImage] = useState<ExamImage | null>(null);
  const [activeTab, setActiveTab] = useState<"split" | "images" | "text">("split");

  // Clipboard paste listener: Allows user to press Ctrl+V anywhere to paste an exam screenshot or text!
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;
      const items = e.clipboardData.items;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            processFiles([file]);
            return;
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [images]);

  const processFiles = async (files: FileList | File[]) => {
    const fileList = Array.from(files);
    const readPromises = fileList.map(async (file) => {
      try {
        const item = await processUploadFile(file);
        // If a text file with content was uploaded and examText is empty, auto-populate examText
        if (item.extractedText && !examText.trim()) {
          onExamTextChange(item.extractedText);
        }
        return item as ExamImage;
      } catch (err) {
        console.error("Error processing file:", file.name, err);
        return null;
      }
    });

    const newItems = (await Promise.all(readPromises)).filter(Boolean) as ExamImage[];
    if (newItems.length > 0) {
      onImagesChange([...images, ...newItems]);
      if (activeTab === "text") setActiveTab("split");
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const [pendingDeleteAction, setPendingDeleteAction] = useState<
    | { type: "image"; id: string; name: string }
    | { type: "clearText" }
    | null
  >(null);

  const handleRemoveImage = (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPendingDeleteAction({ type: "image", id, name });
  };

  // Detect count of questions in the entered text
  const detectedQuestionCount = examText
    ? (examText.match(/(?:س(?:ؤال)?\s*\d+[\:\-\.]|\d+[\.\-\)]|Q(?:uestion)?\s*\d+[\:\-\.])/gi) || []).length
    : 0;

  const isExternal = isRunningOnGitHubPages() || isExternalOrigin();
  const hasGeminiKey = Boolean(getGeminiApiKey());

  return (
    <div className="flex flex-col h-full bg-slate-900/95 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl text-right" dir="rtl">
      
      {/* Header with Source Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-sm">
            1
          </div>
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>مصدر امتحانك (صور أو نص مكتوب)</span>
              {images.length > 0 && (
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30">
                  {images.length} صور/ملفات
                </span>
              )}
              {examText.trim().length > 0 && (
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                  نص مضاف ({detectedQuestionCount > 0 ? `${detectedQuestionCount} أسئلة` : `${examText.length} حرف`})
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              يمكنك رفع صور الامتحان أو كتابة الأسئلة كنص بجوار الصور وسيتم التوليد بناءً عليها بدقة 100%
            </p>
          </div>
        </div>

        {/* View Switcher: Split / Images / Text */}
        <div className="flex items-center gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab("split")}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === "split"
                ? "bg-amber-500 text-slate-950 shadow-xs"
                : "text-slate-400 hover:text-white"
            }`}
            title="عرض مجاور: الصور والنص معاً"
          >
            <Columns className="w-3.5 h-3.5" />
            <span className="hidden md:inline">عرض مجاور</span>
            <span>(صور + نص)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("images")}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === "images"
                ? "bg-amber-500 text-slate-950 shadow-xs"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>الصور فقط</span>
            {images.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-slate-900 text-amber-300 text-[10px] flex items-center justify-center font-black">
                {images.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("text")}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === "text"
                ? "bg-amber-500 text-slate-950 shadow-xs"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>نص الامتحان</span>
            {examText.trim().length > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>
        </div>
      </div>

      {/* External Notice & Gemini Key Button for GitHub Pages */}
      {isExternal && !hasGeminiKey && (
        <div className="mb-3 p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-indigo-300">
            <Info className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              نصيحة للموقع الخارجي: يمكنك كتابة نص الامتحان مباشرة لتوليد أسئلته فوراً بدون مفاتيح، أو اضغط لإضافة مفتاح Gemini المجاني لمعالجة الصور مباشرة.
            </span>
          </div>
          {onOpenApiConfig && (
            <button
              type="button"
              onClick={onOpenApiConfig}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition shrink-0 self-start sm:self-auto flex items-center gap-1.5"
            >
              <Key className="w-3.5 h-3.5" />
              <span>تهيئة المفتاح</span>
            </button>
          )}
        </div>
      )}

      {/* Main Content Area (Split / Single) */}
      <div className={`flex-1 grid gap-4 ${
        activeTab === "split" 
          ? "grid-cols-1 lg:grid-cols-2" 
          : "grid-cols-1"
      }`}>

        {/* --- LEFT / FIRST PANE: IMAGES & UPLOAD --- */}
        {(activeTab === "split" || activeTab === "images") && (
          <div className="flex flex-col h-full space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
                <span>صور ومستندات الامتحان ({images.length})</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenCamera}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-semibold transition"
                  title="التقاط صورة للامتحان عبر الكاميرا"
                >
                  <Camera className="w-3 h-3 text-indigo-400" />
                  <span>الكاميرا</span>
                </button>
              </div>
            </div>

            {/* Dropzone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleFileDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`relative flex-1 min-h-[220px] rounded-xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center p-4 text-center ${
                isDragging
                  ? "border-amber-500 bg-amber-500/10 scale-[0.99]"
                  : images.length > 0
                  ? "border-slate-700/80 bg-slate-950/50 hover:border-slate-600"
                  : "border-indigo-500/40 bg-indigo-950/10 hover:border-indigo-500/70 hover:bg-indigo-950/20"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,.doc,.docx,.md,.json"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />

              {images.length === 0 ? (
                <div className="space-y-2 pointer-events-none p-2">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center mx-auto text-indigo-400 shadow-inner">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-white">
                      اسحب وأفلت صور أوراق الامتحان هنا، أو <span className="text-amber-400 underline">تصفح جهازك</span>
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      يدعم الصور (JPG, PNG) • مستندات PDF • أو اضغط <kbd className="px-1 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px] font-mono border border-slate-700">Ctrl + V</kbd> للصق لقطة الشاشة
                    </p>
                  </div>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col justify-between" onClick={(e) => e.stopPropagation()}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full max-h-[300px] overflow-y-auto p-1">
                    {images.map((item, idx) => {
                      const itemName = (item.name || "").toLowerCase();
                      const isPdf = item.fileCategory === 'pdf' || itemName.endsWith('.pdf');
                      const isDoc = item.fileCategory === 'document' || item.fileCategory === 'text' || (!item.previewUrl && !isPdf);
                      
                      return (
                        <div
                          key={item.id}
                          className="group relative aspect-4/3 rounded-xl overflow-hidden border border-slate-700/80 bg-slate-900 shadow-md transition-all hover:border-amber-500 flex flex-col items-center justify-center p-2 text-center"
                        >
                          {item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          ) : isPdf ? (
                            <div className="flex flex-col items-center justify-center gap-1 text-rose-400">
                              <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-500/30 flex items-center justify-center font-bold text-xs">
                                PDF
                              </div>
                              <span className="text-[10px] font-bold text-slate-200 line-clamp-1 px-1">
                                {item.name}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-1 text-sky-400">
                              <FileText className="w-6 h-6" />
                              <span className="text-[10px] font-bold text-slate-200 line-clamp-1 px-1">
                                {item.name}
                              </span>
                            </div>
                          )}
                          
                          <span className="absolute top-1 right-1 bg-black/80 backdrop-blur-sm text-white text-[9px] font-bold px-1.5 py-0.2 rounded border border-white/10">
                            {isPdf ? "PDF" : isDoc ? "مستند" : `صفحة ${idx + 1}`}
                          </span>

                          <div className="absolute inset-0 bg-slate-950/80 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-2">
                            {item.previewUrl && (
                              <button
                                type="button"
                                onClick={() => setActivePreviewImage(item)}
                                className="p-1 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs"
                                title="معاينة"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleRemoveImage(item.id, item.name || "الملف", e)}
                              className="p-1 bg-rose-600/90 hover:bg-rose-500 text-white rounded-lg text-xs cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="aspect-4/3 rounded-xl border border-dashed border-slate-700 hover:border-amber-500 bg-slate-950/40 hover:bg-amber-950/20 flex flex-col items-center justify-center text-slate-400 hover:text-amber-300 transition text-[11px] font-semibold gap-1"
                    >
                      <Plus className="w-4 h-4 text-amber-400" />
                      <span>إضافة صفحة أخرى</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* --- RIGHT / SECOND PANE: TEXT INPUT & DIRECT QUESTIONS --- */}
        {(activeTab === "split" || activeTab === "text") && (
          <div className="flex flex-col h-full space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                <span>كتابة أو لصق نص الامتحان والأسئلة مباشرة</span>
              </label>
              {examText.trim() && (
                <button
                  type="button"
                  onClick={() => setPendingDeleteAction({ type: "clearText" })}
                  className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold hover:underline cursor-pointer"
                >
                  مسح النص
                </button>
              )}
            </div>

            {/* Textarea Area */}
            <div className="relative flex-1 flex flex-col min-h-[220px]">
              <textarea
                value={examText}
                onChange={(e) => onExamTextChange(e.target.value)}
                placeholder={`اكتب أو الصق نص الامتحان أو الأسئلة أو عنوان الدرس هنا...\n(سيقوم محرك الذكاء الاصطناعي بتوليد امتحان تفاعلي محاكٍ للصورة أو الملف أو النص المكتوب فقط بدقة تامة مع الرسومات الداعمة والقوانين والصيغ أعلى الصفحة)`}
                className="w-full flex-1 min-h-[190px] p-3.5 bg-slate-950/90 border border-slate-700/90 rounded-xl text-slate-100 text-xs font-sans leading-relaxed placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 resize-none font-mono"
              />

              {/* Bottom bar of textarea */}
              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 px-1">
                <span>
                  {examText.length} حرف • {detectedQuestionCount > 0 ? `✨ تم رصد ${detectedQuestionCount} أسئلة في النص` : "جاهز للتحليل المباشر"}
                </span>
                <span className="text-emerald-400 font-semibold">
                  {examText.trim().length > 2 ? "✓ سيتم التوليد حصرياً من هذا النص/المرفقات" : ""}
                </span>
              </div>
            </div>

          </div>
        )}

      </div>

      {/* Fullscreen Image Preview Lightbox */}
      {activePreviewImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 backdrop-blur-md overflow-hidden"
          onClick={() => setActivePreviewImage(null)}
        >
          <div className="relative max-w-4xl max-h-[92dvh] w-full flex items-center justify-center bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden p-2">
            <button
              onClick={() => setActivePreviewImage(null)}
              className="absolute top-4 right-4 z-10 p-2 bg-black/70 hover:bg-black text-white rounded-full transition"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={activePreviewImage.previewUrl}
              alt={activePreviewImage.name}
              className="max-h-[82vh] w-auto object-contain rounded-xl"
            />
            <div className="p-3 text-center text-xs text-slate-300 font-medium">
              {activePreviewImage.name}
            </div>
          </div>
        </div>
      )}

      {/* Delete/Clear Confirmation Modal */}
      {pendingDeleteAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs overflow-hidden"
          onClick={() => setPendingDeleteAction(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[92dvh] overflow-y-auto bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4 text-right"
            dir="rtl"
          >
            <h4 className="text-sm font-black text-white">
              {pendingDeleteAction.type === "image"
                ? "تحذير: حذف الملف المرفق"
                : "تحذير: مسح نص الامتحان"}
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed">
              {pendingDeleteAction.type === "image"
                ? `هل أنت متأكد من حذف "${pendingDeleteAction.name}" من مصادر الامتحان؟`
                : "هل أنت متأكد من مسح نص الامتحان المكتوب بالكامل؟ لن يمكنك التراجع بعد المسح."}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingDeleteAction(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingDeleteAction.type === "image") {
                    onImagesChange(images.filter((img) => img.id !== pendingDeleteAction.id));
                  } else {
                    onExamTextChange("");
                  }
                  setPendingDeleteAction(null);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                {pendingDeleteAction.type === "image" ? "تأكيد الحذف" : "تأكيد المسح"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
