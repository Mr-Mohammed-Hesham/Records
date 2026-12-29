import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  Upload,
  FileText,
  Sparkles,
  Play,
  Pause,
  Square,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  Download,
  Trash2,
  Plus,
  Copy,
  Undo2,
  Eraser,
  PenTool,
  Highlighter,
  MousePointer2,
  Crosshair,
  Square as BoxIcon,
  ArrowUpRight,
  Save,
  FolderOpen,
  ArrowUp,
  ArrowDown,
  Palette,
  SlidersHorizontal,
  BookOpen,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Film,
  X,
  RefreshCw,
  Image as ImageIcon,
  Volume2,
  VolumeX,
  Music,
  Eye,
  EyeOff,
  Subtitles,
  Building2,
} from 'lucide-react';

import type {
  LessonLogoChoice,
  LessonLogoPosition,
  LessonSummaryData,
  LessonSummaryLanguage,
  LessonVideoAspectRatio,
  LessonVideoProject,
  LessonVideoScene,
  LessonVideoSceneKind,
  LessonVideoThemeId,
  LessonVideoTransition,
  LessonVideoVisualType,
} from '../types';

import { ConfirmModal } from './ConfirmModal';
import { useLanguage } from '../utils/i18n';
import {
  type AnnotationStroke,
  type LaserTrailPoint,
  type WebcamCorner,
  VIDEO_THEMES,
  buildVideoProjectFromSummary,
  ensureVideoFontsLoaded,
  getCanvasDimensions,
  getMaxStepsForScene,
  renderLessonVideoFrame,
} from '../utils/lessonVideoRenderer';
import { fixWebmDuration } from '../utils/fixWebmDuration';
import { VISUAL_TYPE_OPTIONS } from '../utils/lessonVideoVisuals';
import { API_ROUTES, fetchApiWithFallback, getGeminiApiKey } from '../hesham-exam/config/api';
import { ApiConfigModal } from '../hesham-exam/components/ApiConfigModal';
import {
  generateLessonTtsWithClientGemini,
  generateLessonVideoWithClientGemini,
} from '../services/clientLessonAiService';

interface LessonVideoViewProps {
  teacherName?: string;
  savedVideos: LessonVideoProject[];
  savedSummaries: LessonSummaryData[];
  onSaveVideo: (
    project: Omit<LessonVideoProject, 'id'> & { id?: string }
  ) => Promise<LessonVideoProject>;
  onDeleteVideo: (videoId: string) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

interface UploadedFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

type StudioTab = 'create' | 'studio' | 'library';
type DrawTool = 'pointer' | 'pen' | 'highlighter' | 'laser' | 'rect' | 'arrow';
type SidePanelTab = 'scenes' | 'edit' | 'style';
type ExportAudioMode = 'ai_voice' | 'custom_audio' | 'silent';
type TtsVoiceId = 'Charon' | 'Puck' | 'Fenrir' | 'Kore' | 'Zephyr';

const TTS_VOICE_OPTIONS: Array<{ value: TtsVoiceId; ar: string; en: string }> = [
  { value: 'Charon', ar: 'صوت معلّم هادئ (افتراضي)', en: 'Calm Male Teacher' },
  { value: 'Puck', ar: 'صوت معلّم حيوي', en: 'Energetic Male Teacher' },
  { value: 'Fenrir', ar: 'صوت معلّم عميق وواضح', en: 'Deep Male Teacher' },
  { value: 'Kore', ar: 'صوت معلّمة واضح', en: 'Clear Female Teacher' },
  { value: 'Zephyr', ar: 'صوت معلّمة دافئ', en: 'Warm Female Teacher' },
];

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = window.atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function buildSceneNarrationText(scene: LessonVideoScene, language: LessonSummaryLanguage): string {
  const notes = String(scene.speakerNotes || '').replace(/\s+/g, ' ').trim();
  if (notes.length >= 6) {
    return notes.replace(/[•★✓]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const parts: string[] = [];
  if (scene.title?.trim()) parts.push(scene.title.trim());
  if (scene.subtitle?.trim()) parts.push(scene.subtitle.trim());
  if (scene.kind === 'comparison' && scene.comparison) {
    if (scene.comparison.leftTitle) {
      parts.push(`${scene.comparison.leftTitle}: ${(scene.comparison.leftItems || []).join('، ')}`);
    }
    if (scene.comparison.rightTitle) {
      parts.push(`${scene.comparison.rightTitle}: ${(scene.comparison.rightItems || []).join('، ')}`);
    }
  } else if (Array.isArray(scene.bullets) && scene.bullets.length > 0) {
    parts.push(scene.bullets.join('. '));
  }
  if (scene.answerText?.trim() && (scene.kind === 'quiz' || scene.kind === 'example')) {
    parts.push(
      language === 'en'
        ? `The answer is: ${scene.answerText.trim()}`
        : `والإجابة الصحيحة هي: ${scene.answerText.trim()}`
    );
  }
  return parts.join('. ').replace(/[•★✓]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const LOGO_PREFS_KEY = 'mmh_lesson_video_logo_prefs_v1';
const MAX_LOGO_BYTES = 500 * 1024;
const ALLOWED_EXTS = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.md', '.csv'];
const DRAW_COLORS = ['#facc15', '#ef4444', '#38bdf8', '#22c55e', '#ffffff', '#0f172a'];

const SCENE_KIND_OPTIONS: Array<{ value: LessonVideoSceneKind; ar: string; en: string }> = [
  { value: 'title', ar: 'غلاف افتتاحي', en: 'Title Cover' },
  { value: 'objectives', ar: 'أهداف الدرس', en: 'Objectives' },
  { value: 'concepts', ar: 'مفهوم وشرح', en: 'Concept' },
  { value: 'formula', ar: 'قانون / قاعدة', en: 'Formula' },
  { value: 'steps', ar: 'خطوات متسلسلة', en: 'Steps' },
  { value: 'comparison', ar: 'مقارنة', en: 'Comparison' },
  { value: 'example', ar: 'مثال محلول', en: 'Worked Example' },
  { value: 'quiz', ar: 'سؤال سريع', en: 'Quick Quiz' },
  { value: 'recap', ar: 'خلاصة الدرس', en: 'Recap' },
];

const TRANSITION_OPTIONS: Array<{ value: LessonVideoTransition; ar: string; en: string }> = [
  { value: 'slide', ar: 'انزلاق', en: 'Slide' },
  { value: 'fade', ar: 'تلاشي', en: 'Fade' },
  { value: 'zoom', ar: 'تكبير ناعم', en: 'Zoom' },
  { value: 'wipe', ar: 'مسح أفقي', en: 'Wipe' },
];

function formatDurationMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function pickSupportedVideoMime(includeAudio = false): { mimeType: string; ext: string } {
  // Prefer WebM VP8/VP9 first because Chromium MediaRecorder writes reliable continuous
  // timestamps for WebM and we patch the EBML Duration header after recording stops.
  const candidates = includeAudio
    ? [
        { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
        { mimeType: 'video/mp4', ext: 'mp4' },
      ]
    : [
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
        { mimeType: 'video/mp4', ext: 'mp4' },
      ];
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // ignore
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function compressVisualImage(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 920;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(
  dataUrl: string,
  mimeType: string,
  options?: { preserveAlpha?: boolean; maxDim?: number }
): Promise<{ dataUrl: string; mimeType: string }> {
  if (!mimeType.startsWith('image/') || mimeType === 'image/svg+xml') {
    return { dataUrl, mimeType };
  }
  const preserveAlpha = Boolean(options?.preserveAlpha);
  const keepPngOrWebp = preserveAlpha && (mimeType === 'image/png' || mimeType === 'image/webp');
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = options?.maxDim ?? 1400;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      } else if (keepPngOrWebp) {
        // Keep original transparent logo bytes untouched if already compact
        return resolve({ dataUrl, mimeType });
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve({ dataUrl, mimeType });
      ctx.drawImage(img, 0, 0, width, height);
      if (keepPngOrWebp) {
        const outMime = mimeType === 'image/webp' ? 'image/webp' : 'image/png';
        const out = canvas.toDataURL(outMime);
        resolve({ dataUrl: out, mimeType: outMime });
      } else {
        const out = canvas.toDataURL('image/jpeg', 0.82);
        resolve({ dataUrl: out, mimeType: 'image/jpeg' });
      }
    };
    img.onerror = () => resolve({ dataUrl, mimeType });
    img.src = dataUrl;
  });
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { success: false, error: text.slice(0, 220) || 'Invalid server response' };
  }
}

export const LessonVideoView: React.FC<LessonVideoViewProps> = ({
  teacherName = 'مستر محمد هشام',
  savedVideos,
  savedSummaries,
  onSaveVideo,
  onDeleteVideo,
  onToast,
}) => {
  const { tr, lang } = useLanguage();
  const isAr = lang !== 'en';
  const baseUrl = import.meta.env.BASE_URL || '/';

  // Navigation tab
  const [activeTab, setActiveTab] = useState<StudioTab>(
    savedVideos.length > 0 ? 'create' : 'create'
  );
  const [sideTab, setSideTab] = useState<SidePanelTab>('scenes');

  // Create form state
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [lessonText, setLessonText] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [term, setTerm] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<LessonSummaryLanguage>('ar');
  const [sceneCount, setSceneCount] = useState<'short' | 'medium' | 'long'>('medium');
  const [pacing, setPacing] = useState<'fast' | 'normal' | 'detailed'>('normal');
  const [extraInstructions, setExtraInstructions] = useState('');
  const [selectedTheme, setSelectedTheme] = useState<LessonVideoThemeId>('navy_gold');
  const [selectedAspect, setSelectedAspect] = useState<LessonVideoAspectRatio>('16:9');
  const [isDragging, setIsDragging] = useState(false);

  // Generation job state
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStage, setGenStage] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [isApiConfigOpen, setIsApiConfigOpen] = useState(false);
  const isMountedRef = useRef(true);

  // Logo & branding preferences
  const [logoChoice, setLogoChoice] = useState<LessonLogoChoice>('institute');
  const [logoPosition, setLogoPosition] = useState<LessonLogoPosition>('auto');
  const [logoSize, setLogoSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [logoBgPlate, setLogoBgPlate] = useState<boolean>(true);
  const [placeName, setPlaceName] = useState<string>('');
  const [showSubtitles, setShowSubtitles] = useState<boolean>(false);
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | undefined>(undefined);

  // Active video project
  const [project, setProject] = useState<LessonVideoProject | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [currentSceneIdx, setCurrentSceneIdx] = useState(0);
  const [revealedCount, setRevealedCount] = useState(4);
  const [showAnswer, setShowAnswer] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  // Drawing & annotation state (per scene id)
  const [drawTool, setDrawTool] = useState<DrawTool>('pointer');
  const [drawColor, setDrawColor] = useState<string>('#facc15');
  const [strokesByScene, setStrokesByScene] = useState<Record<string, AnnotationStroke[]>>({});
  const activeStrokeRef = useRef<AnnotationStroke | null>(null);
  const laserTrailRef = useRef<LaserTrailPoint[]>([]);
  const isPointerDownRef = useRef(false);

  // Live media (mic + webcam) & recording state
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [webcamCorner, setWebcamCorner] = useState<WebcamCorner>('bottom-left');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  // Export audio options (AI Voice Narration / Custom Audio File / Silent)
  const [exportAudioMode, setExportAudioMode] = useState<ExportAudioMode>('ai_voice');
  const [ttsVoice, setTtsVoice] = useState<TtsVoiceId>('Charon');
  const [customAudioName, setCustomAudioName] = useState('');
  const [monitorExportAudio, setMonitorExportAudio] = useState(false);
  const customAudioDataRef = useRef<ArrayBuffer | null>(null);
  const ttsCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());

  // One-click auto export state
  const [isAutoExporting, setIsAutoExporting] = useState(false);
  const [autoExportProgress, setAutoExportProgress] = useState(0);
  const [autoExportStatusLabel, setAutoExportStatusLabel] = useState('');
  const [autoExportSceneLabel, setAutoExportSceneLabel] = useState('');
  const [autoExportTimeLabel, setAutoExportTimeLabel] = useState('');
  const autoExportCancelRef = useRef(false);

  // Recorded video output modal
  const [exportedVideo, setExportedVideo] = useState<{
    url: string;
    blob: Blob;
    ext: string;
    durationSec: number;
    fileName: string;
    hasAudio: boolean;
  } | null>(null);
  const [videoMetaDurationSec, setVideoMetaDurationSec] = useState<number | null>(null);

  // Delete confirmation modal
  const [pendingDeleteVideo, setPendingDeleteVideo] = useState<LessonVideoProject | null>(null);
  const [pendingDeleteSceneIdx, setPendingDeleteSceneIdx] = useState<number | null>(null);

  // Refs for smooth 30fps canvas loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingPausedAtRef = useRef<number | null>(null);
  const recordingPausedTotalMsRef = useRef<number>(0);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const logoQuickFileInputRef = useRef<HTMLInputElement | null>(null);
  const visualImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const sceneEnteredAtRef = useRef<number>(performance.now());
  const globalStartRef = useRef<number>(performance.now());
  const autoPlaySceneStartRef = useRef<number>(performance.now());

  // Keep latest reactive values in refs for rAF loop without restarting loop
  const latestRef = useRef({
    project,
    currentSceneIdx,
    revealedCount,
    showAnswer,
    strokesByScene,
    webcamCorner,
    camEnabled,
  });
  latestRef.current = {
    project,
    currentSceneIdx,
    revealedCount,
    showAnswer,
    strokesByScene,
    webcamCorner,
    camEnabled,
  };

  // Load saved logo prefs once
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LOGO_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.logoChoice) setLogoChoice(parsed.logoChoice);
        if (parsed.logoPosition) setLogoPosition(parsed.logoPosition);
        if (parsed.logoSize) setLogoSize(parsed.logoSize);
        if (typeof parsed.logoBgPlate === 'boolean') setLogoBgPlate(parsed.logoBgPlate);
        if (typeof parsed.placeName === 'string') setPlaceName(parsed.placeName);
        if (typeof parsed.showSubtitles === 'boolean') setShowSubtitles(parsed.showSubtitles);
        if (parsed.customLogoDataUrl) setCustomLogoDataUrl(parsed.customLogoDataUrl);
      }
    } catch {
      // ignore
    }
    ensureVideoFontsLoaded().catch(() => {});
  }, []);

  // Persist logo & branding prefs
  useEffect(() => {
    try {
      localStorage.setItem(
        LOGO_PREFS_KEY,
        JSON.stringify({
          logoChoice,
          logoPosition,
          logoSize,
          logoBgPlate,
          placeName,
          showSubtitles,
          customLogoDataUrl,
        })
      );
    } catch {
      // ignore
    }
  }, [logoChoice, logoPosition, logoSize, logoBgPlate, placeName, showSubtitles, customLogoDataUrl]);

  // Mount/unmount cleanup
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      autoExportCancelRef.current = true;
      stopStream(webcamStreamRef.current);
      stopStream(micStreamRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Revoke object URL when replaced or unmounted
  useEffect(() => {
    return () => {
      if (exportedVideo?.url) {
        URL.revokeObjectURL(exportedVideo.url);
      }
    };
  }, [exportedVideo]);

  function stopStream(stream: MediaStream | null) {
    if (!stream) return;
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
  }

  // Load logo image whenever logo choice changes
  const effectiveLogoUrl = useMemo(() => {
    const choice = project?.logoChoice || logoChoice;
    if (choice === 'none') return '';
    if (choice === 'custom') return project?.customLogoDataUrl || customLogoDataUrl || '';
    if (choice === 'teacher') return `${baseUrl}teacher-logo.jpg`;
    return `${baseUrl}the-way-institute-logo.svg`;
  }, [project?.logoChoice, project?.customLogoDataUrl, logoChoice, customLogoDataUrl, baseUrl]);

  useEffect(() => {
    if (!effectiveLogoUrl) {
      logoImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      logoImgRef.current = img;
    };
    img.onerror = () => {
      logoImgRef.current = null;
    };
    img.src = effectiveLogoUrl;
  }, [effectiveLogoUrl]);

  // Preload custom animated scene images into memory cache keyed by dataUrl
  useEffect(() => {
    if (!project?.scenes) return;
    let cancelled = false;
    const urls: string[] = Array.from(
      new Set<string>(
        project.scenes
          .map((s) => s.visualImageDataUrl)
          .filter((u): u is string => typeof u === 'string' && u.length > 0)
      )
    );
    urls.forEach((url) => {
      if (visualImagesRef.current.has(url)) return;
      loadImageElement(url).then((img) => {
        if (!cancelled && img) {
          visualImagesRef.current.set(url, img);
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [project?.scenes]);

  // Active scene helper
  const currentScene: LessonVideoScene | null = useMemo(() => {
    if (!project || !project.scenes || project.scenes.length === 0) return null;
    return project.scenes[Math.min(currentSceneIdx, project.scenes.length - 1)] || null;
  }, [project, currentSceneIdx]);

  const totalVideoSeconds = useMemo(() => {
    if (!project) return 0;
    return project.scenes.reduce((acc, s) => acc + Math.max(5, s.durationSec || 8), 0);
  }, [project]);

  // Navigate to scene cleanly
  const goToScene = useCallback(
    (idx: number, revealAll = false) => {
      if (!project || project.scenes.length === 0) return;
      const clamped = Math.max(0, Math.min(project.scenes.length - 1, idx));
      const target = project.scenes[clamped];
      const maxBullets = target.kind === 'comparison' && target.comparison
        ? Math.max(target.comparison.leftItems.length, target.comparison.rightItems.length, 1)
        : target.bullets.length;
      setCurrentSceneIdx(clamped);
      setRevealedCount(revealAll ? maxBullets : target.kind === 'title' ? 0 : Math.max(1, target.bullets.length > 0 ? 1 : 0));
      setShowAnswer(revealAll && Boolean(target.answerText));
      sceneEnteredAtRef.current = performance.now();
      autoPlaySceneStartRef.current = performance.now();
      activeStrokeRef.current = null;
    },
    [project]
  );

  // Step forward (reveals next bullet or answer, then advances to next scene)
  const stepForward = useCallback(() => {
    if (!project || !currentScene) return;
    const maxBullets =
      currentScene.kind === 'comparison' && currentScene.comparison
        ? Math.max(currentScene.comparison.leftItems.length, currentScene.comparison.rightItems.length, 1)
        : currentScene.bullets.length;

    if (currentScene.kind !== 'title' && revealedCount < maxBullets) {
      setRevealedCount((c) => c + 1);
      return;
    }
    const needsAnswer =
      Boolean(currentScene.answerText) &&
      (currentScene.kind === 'quiz' || currentScene.kind === 'example');
    if (needsAnswer && !showAnswer) {
      setShowAnswer(true);
      return;
    }
    if (currentSceneIdx < project.scenes.length - 1) {
      goToScene(currentSceneIdx + 1, false);
    } else {
      setIsPlaying(false);
    }
  }, [project, currentScene, revealedCount, showAnswer, currentSceneIdx, goToScene]);

  const stepBackward = useCallback(() => {
    if (!project) return;
    if (currentSceneIdx > 0) {
      goToScene(currentSceneIdx - 1, true);
    }
  }, [project, currentSceneIdx, goToScene]);

  // Continuous 30fps canvas animation loop while in Studio
  useEffect(() => {
    if (activeTab !== 'studio' || !project) return;
    let rafId = 0;

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      const latest = latestRef.current;
      if (canvas && latest.project && latest.project.scenes.length > 0) {
        const dims = getCanvasDimensions(latest.project.aspectRatio);
        if (canvas.width !== dims.width || canvas.height !== dims.height) {
          canvas.width = dims.width;
          canvas.height = dims.height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const sIdx = Math.min(latest.currentSceneIdx, latest.project.scenes.length - 1);
          const sc = latest.project.scenes[sIdx];
          const sceneStrokes = latest.strokesByScene[sc.id] || [];
          const overallProgress =
            latest.project.scenes.length <= 1
              ? 1
              : (sIdx + 0.5) / latest.project.scenes.length;

          renderLessonVideoFrame(ctx, {
            project: latest.project,
            scene: sc,
            sceneIndex: sIdx,
            totalScenes: latest.project.scenes.length,
            sceneElapsedMs: Math.max(0, now - sceneEnteredAtRef.current),
            globalTimeMs: now - globalStartRef.current,
            revealedCount: latest.revealedCount,
            showAnswer: latest.showAnswer,
            overallProgress,
            logoImage: logoImgRef.current,
            customVisualImage: sc.visualImageDataUrl
              ? visualImagesRef.current.get(sc.visualImageDataUrl) || null
              : null,
            strokes: sceneStrokes,
            activeStroke: activeStrokeRef.current,
            laserTrail: laserTrailRef.current,
            webcamVideo: latest.camEnabled ? webcamVideoRef.current : null,
            webcamCorner: latest.webcamCorner,
          });
        }
      }
      // Trim old laser points
      if (laserTrailRef.current.length > 0) {
        const cutoff = performance.now() - 700;
        laserTrailRef.current = laserTrailRef.current.filter((p) => p.time > cutoff);
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab, project?.id, project?.aspectRatio]);

  // Auto-play preview timer (steps bullets automatically then moves to next scene)
  useEffect(() => {
    if (!isPlaying || !project || !currentScene || isAutoExporting) return;
    const totalSteps = getMaxStepsForScene(currentScene);
    const sceneDurationMs = Math.max(5, currentScene.durationSec || 8) * 1000;
    const stepMs = Math.max(1200, Math.floor(sceneDurationMs / (totalSteps + 0.5)));

    const timer = window.setInterval(() => {
      stepForward();
    }, stepMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, project, currentScene, isAutoExporting, stepForward]);

  // Recording elapsed seconds timer
  useEffect(() => {
    if (!isRecording || isRecordingPaused) return;
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording, isRecordingPaused]);

  // Keyboard shortcuts while in Studio
  useEffect(() => {
    if (activeTab !== 'studio' || !project) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        stepForward();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        isAr ? stepForward() : stepBackward();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        isAr ? stepBackward() : stepForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, project, isAr, stepForward, stepBackward]);

  // Toggle Webcam PiP
  const handleToggleWebcam = async () => {
    if (camEnabled) {
      stopStream(webcamStreamRef.current);
      webcamStreamRef.current = null;
      if (webcamVideoRef.current) webcamVideoRef.current.srcObject = null;
      setCamEnabled(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      webcamStreamRef.current = stream;
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        await webcamVideoRef.current.play().catch(() => {});
      }
      setCamEnabled(true);
    } catch {
      onToast(
        'error',
        tr(
          'تعذر تشغيل الكاميرا. تأكد من السماح بالوصول للكاميرا في المتصفح.',
          'Could not access the camera. Please check browser permissions.'
        )
      );
    }
  };

  // File upload handling
  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const added: UploadedFileItem[] = [];
    for (const file of incoming) {
      const lower = file.name.toLowerCase();
      const extOk = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
      if (!extOk) {
        onToast(
          'warning',
          tr(
            `صيغة الملف "${file.name}" غير مدعومة. ارفع PDF أو وورد أو باوربوينت أو صورة أو ملف نصي.`,
            `Unsupported file "${file.name}". Use PDF, Word, PowerPoint, image, or text.`
          )
        );
        continue;
      }
      try {
        const rawUrl = await readFileAsDataUrl(file);
        const compressed = await compressImageIfNeeded(rawUrl, file.type || 'application/octet-stream');
        const approxBytes = Math.round((compressed.dataUrl.length * 3) / 4);
        if (approxBytes > 18 * 1024 * 1024) {
          onToast(
            'warning',
            tr(
              `حجم الملف "${file.name}" كبير جداً. يرجى اختيار ملف أصغر من 18 ميجا.`,
              `File "${file.name}" is too large (max 18MB).`
            )
          );
          continue;
        }
        added.push({
          id: `vf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          mimeType: compressed.mimeType,
          size: approxBytes,
          dataUrl: compressed.dataUrl,
        });
      } catch {
        onToast(
          'error',
          tr(`تعذرت قراءة الملف "${file.name}".`, `Could not read "${file.name}".`)
        );
      }
    }
    if (added.length > 0) {
      setUploadedFiles((prev) => [...prev, ...added].slice(0, 8));
    }
  };

  // Custom logo upload (preserves PNG/WebP/SVG transparency)
  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('warning', tr('يرجى اختيار ملف صورة للشعار.', 'Please select an image file for the logo.'));
      return;
    }
    if (file.size > MAX_LOGO_BYTES * 3) {
      onToast('warning', tr('حجم صورة الشعار كبير جداً.', 'Logo image is too large.'));
      return;
    }
    try {
      const url = await readFileAsDataUrl(file);
      const comp = await compressImageIfNeeded(url, file.type, {
        preserveAlpha: true,
        maxDim: 900,
      });
      setCustomLogoDataUrl(comp.dataUrl);
      setLogoChoice('custom');
      if (project) {
        setProject({
          ...project,
          logoChoice: 'custom',
          showLogo: true,
          customLogoDataUrl: comp.dataUrl,
        });
      }
      onToast('success', tr('تمت إضافة شعار المكان بنجاح.', 'Place logo added successfully.'));
    } catch {
      onToast('error', tr('تعذر تحميل صورة الشعار.', 'Failed to load logo image.'));
    }
  };

  // Toggle logo on/off cleanly before exporting
  const handleToggleShowLogo = (enable: boolean) => {
    if (!project) return;
    if (!enable) {
      setLogoChoice('none');
      logoImgRef.current = null;
      setProject({ ...project, showLogo: false, logoChoice: 'none' });
      onToast('info', tr('تمت إزالة الشعار من الفيديو.', 'Logo removed from video.'));
    } else {
      const nextChoice: LessonLogoChoice =
        project.customLogoDataUrl || customLogoDataUrl ? 'custom' : 'institute';
      setLogoChoice(nextChoice);
      setProject({
        ...project,
        showLogo: true,
        logoChoice: nextChoice,
        customLogoDataUrl: project.customLogoDataUrl || customLogoDataUrl,
      });
      onToast('success', tr('تم إظهار الشعار على الفيديو.', 'Logo enabled on video.'));
    }
  };

  // Clear uploaded custom logo completely
  const handleRemoveCustomLogo = () => {
    setCustomLogoDataUrl(undefined);
    setLogoChoice('none');
    logoImgRef.current = null;
    if (project) {
      setProject({
        ...project,
        showLogo: false,
        logoChoice: 'none',
        customLogoDataUrl: undefined,
      });
    }
    onToast('info', tr('تم حذف الشعار المخصص من الفيديو.', 'Custom logo deleted.'));
  };

  // 1-Click Cover Thumbnail PNG download (Title scene at full HD)
  const handleDownloadThumbnailPng = async () => {
    if (!project || project.scenes.length === 0) return;
    await ensureVideoFontsLoaded().catch(() => {});
    const dims = getCanvasDimensions(project.aspectRatio);
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = dims.width;
    thumbCanvas.height = dims.height;
    const ctx = thumbCanvas.getContext('2d');
    if (!ctx) return;

    const coverScene = project.scenes[0];
    const resolvedLogo =
      project.showLogo !== false && project.logoChoice !== 'none' && effectiveLogoUrl
        ? await loadImageElement(effectiveLogoUrl)
        : null;
    const resolvedVisual = coverScene.visualImageDataUrl
      ? visualImagesRef.current.get(coverScene.visualImageDataUrl) ||
        (await loadImageElement(coverScene.visualImageDataUrl))
      : null;

    renderLessonVideoFrame(ctx, {
      project,
      scene: coverScene,
      sceneIndex: 0,
      totalScenes: project.scenes.length,
      sceneElapsedMs: 1200,
      globalTimeMs: 1200,
      revealedCount: coverScene.bullets.length,
      showAnswer: Boolean(coverScene.answerText),
      overallProgress: 0,
      logoImage: resolvedLogo,
      customVisualImage: resolvedVisual,
      strokes: [],
      activeStroke: null,
      laserTrail: [],
      webcamVideo: null,
    });

    const dataUrl = thumbCanvas.toDataURL('image/png');
    const safeName = (project.title || 'lesson-cover')
      .replace(/[\\/:*?"<>|]+/g, '')
      .trim()
      .slice(0, 60);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${safeName || 'lesson-cover'}-thumbnail.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onToast('success', tr('تم تحميل صورة غلاف الفيديو (PNG) بنجاح!', 'Cover thumbnail downloaded!'));
  };

  // Generate animated video script via async server job queue
  const handleGenerateVideo = async () => {
    if (uploadedFiles.length === 0 && !lessonText.trim()) {
      onToast(
        'warning',
        tr(
          'يرجى رفع ملف الدرس أو لصق نص الدرس أولاً.',
          'Please upload a lesson file or paste lesson text first.'
        )
      );
      return;
    }

    setIsGenerating(true);
    setGenError(null);
    setGenStage(tr('جاري تحليل ملف الدرس واستخراج الأفكار الأساسية...', 'Analyzing lesson file...'));

    try {
      const clientApiKey = getGeminiApiKey();
      const shouldGoDirect = API_ROUTES.shouldUseClientEngineDirectly() && Boolean(clientApiKey);

      const finalizeVideoProject = async (rawData: any) => {
        const newProjDraft: Omit<LessonVideoProject, 'id'> = {
          ...rawData,
          themeId: selectedTheme,
          aspectRatio: selectedAspect,
          showLogo: logoChoice !== 'none',
          logoChoice,
          logoPosition,
          logoSize,
          logoBgPlate,
          placeName: placeName.trim() || undefined,
          showSubtitles,
          customLogoDataUrl,
          createdAt: new Date().toISOString(),
        };
        const saved = await onSaveVideo(newProjDraft);
        if (!isMountedRef.current) return;
        setProject(saved);
        setStrokesByScene({});
        setCurrentSceneIdx(0);
        setRevealedCount(0);
        setShowAnswer(false);
        setIsPlaying(false);
        setSideTab('scenes');
        setActiveTab('studio');
        sceneEnteredAtRef.current = performance.now();
        onToast(
          'success',
          tr(
            `تم تجهيز ${saved.scenes.length} مشاهد متحركة بنجاح! يمكنك الآن الشرح والتسجيل أو تحميل الفيديو مباشرة.`,
            `${saved.scenes.length} animated scenes ready! Start recording or export video now.`
          )
        );
      };

      const runClientVideoFallback = async () => {
        const rawData = await generateLessonVideoWithClientGemini(
          {
            files: uploadedFiles.map((f) => ({
              name: f.name,
              mimeType: f.mimeType,
              data: f.dataUrl,
            })),
            lessonText,
            lessonTitle,
            subject,
            grade,
            term,
            teacherName,
            language: outputLanguage,
            sceneCount,
            pacing,
            extraInstructions,
          },
          (stage) => {
            if (!isMountedRef.current) return;
            if (stage === 'scripting') {
              setGenStage(tr('جاري صياغة مشاهد الحركة ونص الشرح للمعلم...', 'Writing scenes and presenter script...'));
            } else if (stage === 'designing') {
              setGenStage(tr('جاري تنسيق القوانين والأمثلة والانتقالات...', 'Designing motion transitions...'));
            } else if (stage === 'finalizing') {
              setGenStage(tr('جاري تجهيز الاستوديو للعرض والتسجيل...', 'Preparing the video studio...'));
            }
          }
        );
        await finalizeVideoProject(rawData);
      };

      if (shouldGoDirect) {
        await runClientVideoFallback();
        return;
      }

      const { response: startRes, base: matchedBase } = await fetchApiWithFallback(
        '/api/generate-lesson-video/start',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: uploadedFiles.map((f) => ({
              name: f.name,
              mimeType: f.mimeType,
              data: f.dataUrl,
            })),
            lessonText,
            lessonTitle,
            subject,
            grade,
            term,
            teacherName,
            language: outputLanguage,
            sceneCount,
            pacing,
            extraInstructions,
          }),
        },
        { retryOnNetworkError: true, retryDelayMs: 1200 }
      );
      if (startRes.status === 405) {
        if (clientApiKey) {
          await runClientVideoFallback();
          return;
        }
        throw new Error(
          tr(
            'لتوليد فيديوهات الشرح خارج وضع المعاينة (في التطبيق المثبت)، افتح «منصة الامتحانات» واضغط زر «الربط و Gemini» ثم أدخل مفتاح Gemini API مرة واحدة.',
            'To generate lesson videos in the installed/external app, open the Exam Platform, click "API & Gemini", and save your Gemini API key once.'
          )
        );
      }
      const startData = await parseJsonSafe(startRes);
      if (!startRes.ok || !startData?.jobId) {
        throw new Error(
          startData?.error ||
            tr('تعذر بدء تجهيز مشاهد الفيديو.', 'Failed to start video storyboard job.')
        );
      }

      const jobId: string = startData.jobId;
      let transientFails = 0;

      while (isMountedRef.current) {
        await new Promise((r) => setTimeout(r, 2000));
        if (!isMountedRef.current) return;

        let pollRes: Response;
        try {
          pollRes = await fetch(`${matchedBase}/api/generate-lesson-video/status/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            cache: 'no-store',
          });
        } catch {
          transientFails += 1;
          if (transientFails >= 6) {
            throw new Error(
              tr(
                'انقطع الاتصال بالخادم أثناء تجهيز المشاهد. يرجى إعادة المحاولة.',
                'Connection lost while building scenes. Please retry.'
              )
            );
          }
          continue;
        }

        if ([502, 503, 504].includes(pollRes.status)) {
          transientFails += 1;
          if (transientFails >= 6) {
            throw new Error(
              tr('الخادم مشغول حالياً. يرجى المحاولة بعد قليل.', 'Server is busy. Please try again.')
            );
          }
          continue;
        }

        transientFails = 0;
        const pollData = await parseJsonSafe(pollRes);
        if (!pollRes.ok || pollData?.success === false) {
          throw new Error(
            pollData?.error ||
              tr('تعذر استكمال تجهيز الفيديو.', 'Failed to complete video generation.')
          );
        }

        if (pollData.stage === 'scripting') {
          setGenStage(tr('جاري صياغة مشاهد الحركة ونص الشرح للمعلم...', 'Writing scenes and presenter script...'));
        } else if (pollData.stage === 'designing') {
          setGenStage(tr('جاري تنسيق القوانين والأمثلة والانتقالات...', 'Designing motion transitions...'));
        } else if (pollData.stage === 'finalizing') {
          setGenStage(tr('جاري تجهيز الاستوديو للعرض والتسجيل...', 'Preparing the video studio...'));
        }

        if (pollData.status === 'done' && pollData.data) {
          await finalizeVideoProject(pollData.data);
          return;
        }

        if (pollData.status === 'error') {
          throw new Error(
            pollData.error || tr('حدث خطأ أثناء تجهيز المشاهد.', 'Error generating scenes.')
          );
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const message =
        err?.message ||
        tr('تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.', 'Server error. Please try again.');
      setGenError(message);
      onToast('error', message);
    } finally {
      if (isMountedRef.current) {
        setIsGenerating(false);
      }
    }
  };

  // Convert an already saved PDF lesson summary directly into a Video Project
  const handleConvertSummaryToVideo = async (summary: LessonSummaryData) => {
    const draft = buildVideoProjectFromSummary(summary, teacherName);
    const saved = await onSaveVideo({
      ...draft,
      themeId: selectedTheme,
      aspectRatio: selectedAspect,
      showLogo: logoChoice !== 'none',
      logoChoice,
      logoPosition,
      logoSize,
      logoBgPlate,
      placeName: placeName.trim() || undefined,
      showSubtitles,
      customLogoDataUrl: customLogoDataUrl || summary.customLogoDataUrl,
      createdAt: new Date().toISOString(),
    });
    setProject(saved);
    setStrokesByScene({});
    setCurrentSceneIdx(0);
    setRevealedCount(0);
    setShowAnswer(false);
    setIsPlaying(false);
    setSideTab('scenes');
    setActiveTab('studio');
    sceneEnteredAtRef.current = performance.now();
    onToast(
      'success',
      tr(
        `تم تحويل ملخص «${summary.title}» إلى ${saved.scenes.length} مشاهد فيديو جاهزة للشرح والتسجيل!`,
        `Converted "${summary.title}" into ${saved.scenes.length} video scenes!`
      )
    );
  };

  // Save current edited project
  const handleSaveCurrentProject = async () => {
    if (!project) return;
    setIsSaving(true);
    try {
      const saved = await onSaveVideo(project);
      setProject(saved);
      onToast('success', tr('تم حفظ تعديلات مشروع الفيديو بنجاح.', 'Video project saved.'));
    } catch {
      onToast('error', tr('تعذر حفظ المشروع.', 'Could not save video project.'));
    } finally {
      setIsSaving(false);
    }
  };

  // Canvas pointer drawing handlers
  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!currentScene) return;
    if (drawTool === 'pointer') {
      // Clicking canvas in pointer mode advances step smoothly
      stepForward();
      return;
    }
    const pt = getNormalizedPoint(e);
    isPointerDownRef.current = true;
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);

    if (drawTool === 'laser') {
      laserTrailRef.current.push({ ...pt, time: performance.now() });
      return;
    }

    activeStrokeRef.current = {
      tool: drawTool,
      color: drawColor,
      size: drawTool === 'highlighter' ? 6 : 4,
      points: [pt],
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormalizedPoint(e);
    if (drawTool === 'laser') {
      // Always follow pointer for laser even without holding button if hovering while recording, or when down
      laserTrailRef.current.push({ ...pt, time: performance.now() });
      return;
    }
    if (!isPointerDownRef.current || !activeStrokeRef.current) return;
    if (activeStrokeRef.current.tool === 'rect' || activeStrokeRef.current.tool === 'arrow') {
      activeStrokeRef.current = {
        ...activeStrokeRef.current,
        points: [activeStrokeRef.current.points[0], pt],
      };
    } else {
      activeStrokeRef.current = {
        ...activeStrokeRef.current,
        points: [...activeStrokeRef.current.points, pt],
      };
    }
  };

  const handleCanvasPointerUp = () => {
    isPointerDownRef.current = false;
    if (!currentScene || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setStrokesByScene((prev) => ({
      ...prev,
      [currentScene.id]: [...(prev[currentScene.id] || []), finished],
    }));
  };

  const handleUndoStroke = () => {
    if (!currentScene) return;
    setStrokesByScene((prev) => {
      const list = prev[currentScene.id] || [];
      if (list.length === 0) return prev;
      return { ...prev, [currentScene.id]: list.slice(0, -1) };
    });
  };

  const handleClearStrokes = () => {
    if (!currentScene) return;
    setStrokesByScene((prev) => ({ ...prev, [currentScene.id]: [] }));
  };

  // Start Live Recording with optional voiceover + webcam PiP
  const handleStartLiveRecording = async () => {
    if (!project || !canvasRef.current) return;
    if (typeof MediaRecorder === 'undefined' || !('captureStream' in canvasRef.current)) {
      onToast(
        'error',
        tr(
          'متصفحك لا يدعم تسجيل الفيديو المباشر. يرجى استخدام Chrome أو Edge.',
          'Your browser does not support video recording. Use Chrome or Edge.'
        )
      );
      return;
    }

    setIsPlaying(false);
    let audioStream: MediaStream | null = null;
    if (micEnabled) {
      try {
        audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        micStreamRef.current = audioStream;
      } catch {
        onToast(
          'warning',
          tr(
            'تعذر الوصول للميكروفون — سيتم التسجيل بدون صوت.',
            'Microphone unavailable — recording video without audio.'
          )
        );
      }
    }

    // 3-2-1 Countdown
    for (let c = 3; c >= 1; c--) {
      setCountdown(c);
      await new Promise((r) => setTimeout(r, 750));
    }
    setCountdown(null);

    const canvasStream = canvasRef.current.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }
    const combinedStream = new MediaStream(tracks);
    const hasMicAudio = Boolean(audioStream && audioStream.getAudioTracks().length > 0);
    const { mimeType, ext } = pickSupportedVideoMime(hasMicAudio);

    recordedChunksRef.current = [];
    recordingPausedAtRef.current = null;
    recordingPausedTotalMsRef.current = 0;
    const options: MediaRecorderOptions = mimeType
      ? {
          mimeType,
          videoBitsPerSecond: 3_500_000,
          ...(hasMicAudio ? { audioBitsPerSecond: 128_000 } : {}),
        }
      : {
          videoBitsPerSecond: 3_500_000,
          ...(hasMicAudio ? { audioBitsPerSecond: 128_000 } : {}),
        };

    try {
      const recorder = new MediaRecorder(combinedStream, options);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      const startTs = performance.now();
      recorder.onstop = async () => {
        stopStream(audioStream);
        micStreamRef.current = null;
        canvasStream.getTracks().forEach((t) => t.stop());

        if (recordingPausedAtRef.current !== null) {
          recordingPausedTotalMsRef.current += performance.now() - recordingPausedAtRef.current;
          recordingPausedAtRef.current = null;
        }
        const activeElapsedMs = Math.max(
          1000,
          performance.now() - startTs - recordingPausedTotalMsRef.current
        );
        const durationSec = Math.max(1, Math.round(activeElapsedMs / 1000));
        const rawBlob = new Blob(recordedChunksRef.current, {
          type: mimeType || 'video/webm',
        });
        const finalBlob =
          ext === 'webm' ? await fixWebmDuration(rawBlob, activeElapsedMs) : rawBlob;
        const url = URL.createObjectURL(finalBlob);
        const safeName = (project.title || 'lesson-video')
          .replace(/[\\/:*?"<>|]+/g, '')
          .trim()
          .slice(0, 60);
        setVideoMetaDurationSec(null);
        setExportedVideo({
          url,
          blob: finalBlob,
          ext,
          durationSec,
          fileName: `${safeName || 'lesson-video'}.${ext}`,
          hasAudio: hasMicAudio,
        });
        setIsRecording(false);
        setIsRecordingPaused(false);
        onToast(
          'success',
          hasMicAudio
            ? tr('اكتمل تسجيل الفيديو بصوتك! جاهز للتحميل.', 'Recording with voice complete! Ready to download.')
            : tr('اكتمل تسجيل الفيديو الصامت! جاهز للتحميل.', 'Silent recording complete! Ready to download.')
        );
      };

      recorder.start(250);
      sceneEnteredAtRef.current = performance.now();
      setRecordingSeconds(0);
      setIsRecordingPaused(false);
      setIsRecording(true);
    } catch (err: any) {
      stopStream(audioStream);
      onToast(
        'error',
        err?.message || tr('تعذر بدء التسجيل.', 'Could not start recording.')
      );
    }
  };

  const handleTogglePauseRecording = () => {
    const rec = recorderRef.current;
    if (!rec || !isRecording) return;
    if (isRecordingPaused) {
      if (recordingPausedAtRef.current !== null) {
        recordingPausedTotalMsRef.current += performance.now() - recordingPausedAtRef.current;
        recordingPausedAtRef.current = null;
      }
      rec.resume();
      setIsRecordingPaused(false);
    } else {
      recordingPausedAtRef.current = performance.now();
      rec.pause();
      setIsRecordingPaused(true);
    }
  };

  const handleStopLiveRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        if (rec.state === 'recording') {
          rec.requestData();
        }
      } catch {
        // ignore
      }
      rec.stop();
    }
  };

  // One-Click Automatic Motion Video Export (supports AI Voice Narration, Custom Audio, or Silent!)
  const handleAutoExportVideo = async () => {
    if (!project || project.scenes.length === 0) return;
    if (typeof MediaRecorder === 'undefined') {
      onToast(
        'error',
        tr('متصفحك لا يدعم تصدير الفيديو المباشر.', 'Your browser does not support video export.')
      );
      return;
    }

    if (exportAudioMode === 'custom_audio' && !customAudioDataRef.current) {
      onToast(
        'warning',
        tr(
          'يرجى رفع ملف صوتي أولاً (MP3 / WAV / M4A) أو اختيار وضع «بصوت الشرح» أو «صامت».',
          'Please upload an audio file first or switch to AI Voice or Silent mode.'
        )
      );
      return;
    }

    // Open AudioContext immediately inside the click gesture so Chromium keeps it running
    let audioCtx: AudioContext | null = null;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      audioCtx = null;
    }

    if (exportAudioMode !== 'silent' && !audioCtx) {
      onToast(
        'error',
        tr(
          'متصفحك لا يدعم دمج الصوت مع الفيديو. استخدم Chrome أو Edge أو اختر الوضع الصامت.',
          'Your browser cannot mux audio into video. Use Chrome/Edge or choose Silent mode.'
        )
      );
      return;
    }

    setIsPlaying(false);
    setIsAutoExporting(true);
    setAutoExportProgress(0);
    setAutoExportStatusLabel(
      exportAudioMode === 'ai_voice'
        ? tr('جاري تجهيز صوت الشرح لكل مشهد...', 'Preparing voice narration for each scene...')
        : exportAudioMode === 'custom_audio'
        ? tr('جاري تجهيز الملف الصوتي المرفق...', 'Preparing uploaded audio track...')
        : tr('جاري إنشاء وتجهيز الفيديو الصامت...', 'Rendering silent motion video...')
    );
    setAutoExportSceneLabel('');
    setAutoExportTimeLabel('');
    autoExportCancelRef.current = false;

    const cleanupAudio = () => {
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    };

    const scenes = project.scenes;
    const sceneAudioBuffers: Array<AudioBuffer | null> = [];
    let customAudioBuffer: AudioBuffer | null = null;
    let hasRealAudio = false;

    // 1. Prepare audio buffers before recording starts
    if (exportAudioMode === 'ai_voice' && audioCtx) {
      for (let i = 0; i < scenes.length; i++) {
        if (autoExportCancelRef.current) {
          cleanupAudio();
          setIsAutoExporting(false);
          setAutoExportProgress(0);
          setAutoExportStatusLabel('');
          return;
        }
        const sc = scenes[i];
        const narrationText = buildSceneNarrationText(sc, project.language || 'ar');
        setAutoExportSceneLabel(
          tr(`صوت المشهد ${i + 1} / ${scenes.length}`, `Voice scene ${i + 1} / ${scenes.length}`)
        );
        setAutoExportProgress(Math.round((i / scenes.length) * 28));

        if (!narrationText) {
          sceneAudioBuffers.push(null);
          continue;
        }

        const cacheKey = `${ttsVoice}::${project.language || 'ar'}::${narrationText}`;
        let wavBuffer = ttsCacheRef.current.get(cacheKey);
        if (!wavBuffer) {
          try {
            const clientApiKey = getGeminiApiKey();
            let audioBase64 = '';

            if (API_ROUTES.shouldUseClientEngineDirectly() && clientApiKey) {
              const clientAudio = await generateLessonTtsWithClientGemini({
                text: narrationText,
                language: project.language || 'ar',
                voice: ttsVoice,
              });
              audioBase64 = clientAudio.data;
            } else {
              const { response: resp } = await fetchApiWithFallback('/api/lesson-video/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: narrationText,
                  language: project.language || 'ar',
                  voice: ttsVoice,
                }),
              });
              if (resp.status === 405) {
                if (clientApiKey) {
                  const clientAudio = await generateLessonTtsWithClientGemini({
                    text: narrationText,
                    language: project.language || 'ar',
                    voice: ttsVoice,
                  });
                  audioBase64 = clientAudio.data;
                } else {
                  throw new Error(
                    tr(
                      'لتوليد صوت الشرح خارج وضع المعاينة، افتح «منصة الامتحانات» واضغط زر «الربط و Gemini» وأدخل المفتاح مرة واحدة، أو اختر الوضع الصامت.',
                      'To generate AI narration in the installed app, add your Gemini key in Exam Platform -> "API & Gemini", or switch to Silent mode.'
                    )
                  );
                }
              } else {
                const json = await resp.json().catch(() => ({}));
                if (!resp.ok || !json?.success || !json?.data) {
                  throw new Error(
                    json?.error || tr('تعذر توليد صوت الشرح من الخادم.', 'Failed to generate narration.')
                  );
                }
                audioBase64 = json.data;
              }
            }

            wavBuffer = base64ToArrayBuffer(audioBase64);
            ttsCacheRef.current.set(cacheKey, wavBuffer);
          } catch (err: any) {
            cleanupAudio();
            setIsAutoExporting(false);
            setAutoExportProgress(0);
            setAutoExportStatusLabel('');
            setAutoExportSceneLabel('');
            onToast(
              'error',
              err?.message ||
                tr(
                  'تعذر توليد صوت الشرح. يمكنك المحاولة مرة أخرى أو اختيار الوضع الصامت.',
                  'Voice narration failed. Try again or switch to Silent mode.'
                )
            );
            return;
          }
        }

        try {
          const decoded = await audioCtx.decodeAudioData(wavBuffer.slice(0));
          sceneAudioBuffers.push(decoded);
          hasRealAudio = true;
        } catch (decodeErr: any) {
          cleanupAudio();
          setIsAutoExporting(false);
          setAutoExportProgress(0);
          setAutoExportStatusLabel('');
          onToast(
            'error',
            tr('تعذر فك ترميز ملف الصوت المُولّد للمشهد.', 'Could not decode generated narration audio.')
          );
          return;
        }
      }
    } else if (exportAudioMode === 'custom_audio' && audioCtx && customAudioDataRef.current) {
      try {
        customAudioBuffer = await audioCtx.decodeAudioData(customAudioDataRef.current.slice(0));
        hasRealAudio = true;
      } catch {
        cleanupAudio();
        setIsAutoExporting(false);
        setAutoExportProgress(0);
        setAutoExportStatusLabel('');
        onToast(
          'error',
          tr(
            'تعذر قراءة الملف الصوتي المرفوع. جرّب صيغة MP3 أو WAV.',
            'Could not decode the uploaded audio file. Try MP3 or WAV.'
          )
        );
        return;
      }
    }

    setAutoExportStatusLabel(
      hasRealAudio
        ? tr('جاري تصوير الفيديو ودمج الصوت الكامل...', 'Rendering video with synchronized audio...')
        : tr('جاري إنشاء وتجهيز الفيديو الصامت...', 'Rendering silent motion video...')
    );

    await ensureVideoFontsLoaded().catch(() => {});

    // Preload any custom scene images before recording starts
    const customImgUrls: string[] = Array.from(
      new Set<string>(
        project.scenes
          .map((s) => s.visualImageDataUrl)
          .filter((u): u is string => typeof u === 'string' && u.length > 0)
      )
    );
    await Promise.all(
      customImgUrls.map(async (u) => {
        if (!visualImagesRef.current.has(u)) {
          const loaded = await loadImageElement(u);
          if (loaded) visualImagesRef.current.set(u, loaded);
        }
      })
    );

    // Explicitly decode the effective logo image before frame 0 so it never flickers or disappears in exports
    const exportLogoImg =
      project.showLogo !== false && project.logoChoice !== 'none' && effectiveLogoUrl
        ? await loadImageElement(effectiveLogoUrl)
        : null;
    if (exportLogoImg) {
      logoImgRef.current = exportLogoImg;
    }

    const dims = getCanvasDimensions(project.aspectRatio);
    // Attach the export canvas to the DOM inside viewport bounds so Chromium never throttles captureStream
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = dims.width;
    exportCanvas.height = dims.height;
    exportCanvas.style.position = 'fixed';
    exportCanvas.style.left = '0';
    exportCanvas.style.top = '0';
    exportCanvas.style.width = '2px';
    exportCanvas.style.height = '2px';
    exportCanvas.style.opacity = '0.01';
    exportCanvas.style.pointerEvents = 'none';
    exportCanvas.style.zIndex = '-1';
    document.body.appendChild(exportCanvas);

    const ctx = exportCanvas.getContext('2d');
    if (!ctx) {
      exportCanvas.remove();
      cleanupAudio();
      setIsAutoExporting(false);
      return;
    }

    // Compute exact scene durations synced to audio when present
    let sceneDurationsMs: number[] = [];
    if (exportAudioMode === 'ai_voice' && hasRealAudio) {
      sceneDurationsMs = scenes.map((s, idx) => {
        const buf = sceneAudioBuffers[idx];
        if (buf && buf.duration > 0) {
          // Leave a gentle ~0.85s breathing pause after each spoken scene
          return Math.round(Math.max(4.5, buf.duration + 0.85) * 1000);
        }
        return Math.max(5, s.durationSec || 7) * 1000;
      });
    } else if (exportAudioMode === 'custom_audio' && customAudioBuffer) {
      const baseDurs = scenes.map((s) => Math.max(5, s.durationSec || 8) * 1000);
      const baseSum = baseDurs.reduce((a, b) => a + b, 0);
      const audioMs = Math.max(3000, Math.round((customAudioBuffer.duration + 0.5) * 1000));
      const scale = audioMs / Math.max(1, baseSum);
      sceneDurationsMs = baseDurs.map((d) => Math.max(2500, Math.round(d * scale)));
    } else {
      sceneDurationsMs = scenes.map((s) => Math.max(5, s.durationSec || 8) * 1000);
    }

    const cumulativeStartMs: number[] = [];
    let totalMs = 0;
    for (const d of sceneDurationsMs) {
      cumulativeStartMs.push(totalMs);
      totalMs += d;
    }

    // Set up Web Audio destination stream (silent carrier oscillator keeps timestamps smooth across pauses)
    let silentOsc: OscillatorNode | null = null;
    let audioDest: MediaStreamAudioDestinationNode | null = null;
    const scheduledSources: AudioBufferSourceNode[] = [];
    const canvasStream = exportCanvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    if (audioCtx) {
      try {
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        audioDest = audioCtx.createMediaStreamDestination();
        const masterGain = audioCtx.createGain();
        masterGain.gain.value = 1;
        masterGain.connect(audioDest);

        // Optional local monitor so the teacher can hear the narration while exporting
        if (hasRealAudio && monitorExportAudio) {
          masterGain.connect(audioCtx.destination);
        }

        // Completely silent carrier keeps the audio timeline continuous between scenes
        const osc = audioCtx.createOscillator();
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        osc.connect(silentGain);
        silentGain.connect(masterGain);
        osc.start();
        silentOsc = osc;

        const audioTrack = audioDest.stream.getAudioTracks()[0];
        if (audioTrack) {
          tracks.push(audioTrack);
        }

        const audioStartAt = audioCtx.currentTime + 0.08;
        if (exportAudioMode === 'ai_voice') {
          sceneAudioBuffers.forEach((buf, idx) => {
            if (!buf || !audioCtx) return;
            const src = audioCtx.createBufferSource();
            src.buffer = buf;
            src.connect(masterGain);
            src.start(audioStartAt + cumulativeStartMs[idx] / 1000);
            scheduledSources.push(src);
          });
        } else if (exportAudioMode === 'custom_audio' && customAudioBuffer) {
          const src = audioCtx.createBufferSource();
          src.buffer = customAudioBuffer;
          src.connect(masterGain);
          src.start(audioStartAt);
          scheduledSources.push(src);
        }
      } catch (audioSetupErr) {
        console.error('Web Audio setup failed during export:', audioSetupErr);
        if (hasRealAudio) {
          exportCanvas.remove();
          canvasStream.getTracks().forEach((t) => t.stop());
          cleanupAudio();
          setIsAutoExporting(false);
          onToast('error', tr('تعذر تهيئة مسار الصوت أثناء التصدير.', 'Could not initialize audio track.'));
          return;
        }
      }
    }

    const combinedStream = new MediaStream(tracks);
    const hasAudioTrackInStream = combinedStream.getAudioTracks().length > 0;
    const { mimeType, ext } = pickSupportedVideoMime(hasAudioTrackInStream);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(
      combinedStream,
      mimeType
        ? {
            mimeType,
            videoBitsPerSecond: 3_500_000,
            ...(hasAudioTrackInStream ? { audioBitsPerSecond: 128_000 } : {}),
          }
        : {
            videoBitsPerSecond: 3_500_000,
            ...(hasAudioTrackInStream ? { audioBitsPerSecond: 128_000 } : {}),
          }
    );
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    });

    const drawAtElapsed = (elapsedMs: number) => {
      const clamped = Math.max(0, Math.min(totalMs, elapsedMs));
      let sIdx = scenes.length - 1;
      for (let i = 0; i < scenes.length; i++) {
        if (clamped < cumulativeStartMs[i] + sceneDurationsMs[i]) {
          sIdx = i;
          break;
        }
      }
      const sc = scenes[sIdx];
      const scDurMs = sceneDurationsMs[sIdx];
      const scElapsed = Math.max(0, clamped - cumulativeStartMs[sIdx]);
      const totalBullets =
        sc.kind === 'comparison' && sc.comparison
          ? Math.max(sc.comparison.leftItems.length, sc.comparison.rightItems.length, 1)
          : sc.bullets.length;
      const hasAnswer = Boolean(sc.answerText) && (sc.kind === 'quiz' || sc.kind === 'example');
      const revealPhase = Math.min(1, scElapsed / Math.max(1, scDurMs * 0.65));
      const revealed =
        sc.kind === 'title'
          ? 0
          : totalBullets === 0
          ? 0
          : Math.min(totalBullets, Math.max(1, Math.ceil(revealPhase * totalBullets)));
      const showAns = hasAnswer && scElapsed >= scDurMs * 0.7;

      renderLessonVideoFrame(ctx, {
        project,
        scene: sc,
        sceneIndex: sIdx,
        totalScenes: scenes.length,
        sceneElapsedMs: scElapsed,
        globalTimeMs: clamped,
        revealedCount: revealed,
        showAnswer: showAns,
        overallProgress: Math.min(1, clamped / Math.max(1, totalMs)),
        logoImage: exportLogoImg,
        customVisualImage: sc.visualImageDataUrl
          ? visualImagesRef.current.get(sc.visualImageDataUrl) || null
          : null,
        strokes: strokesByScene[sc.id] || [],
        activeStroke: null,
        laserTrail: [],
        webcamVideo: null,
      });

      return sIdx;
    };

    // Paint initial frame before starting recorder so frame 0 is never blank
    drawAtElapsed(0);
    setAutoExportSceneLabel(tr(`المشهد 1 / ${scenes.length}`, `Scene 1 / ${scenes.length}`));
    setAutoExportTimeLabel(`00:00 / ${formatDurationMMSS(totalMs / 1000)}`);

    recorder.start(500);
    const exportStartPerf = performance.now();
    let lastUiUpdatePerf = 0;
    const progressBase = exportAudioMode === 'ai_voice' ? 28 : 0;
    const progressSpan = 100 - progressBase;

    // Drive frames strictly by real wall-clock time until the full totalMs has elapsed
    await new Promise<void>((resolve) => {
      let finished = false;
      let timerId: number | null = null;
      let rafId = 0;

      const finish = () => {
        if (finished) return;
        finished = true;
        if (timerId !== null) window.clearTimeout(timerId);
        if (rafId) window.cancelAnimationFrame(rafId);
        resolve();
      };

      const tick = () => {
        if (finished) return;
        if (autoExportCancelRef.current) {
          finish();
          return;
        }
        const elapsed = performance.now() - exportStartPerf;
        const sIdx = drawAtElapsed(elapsed);

        const now = performance.now();
        if (now - lastUiUpdatePerf >= 180 || elapsed >= totalMs) {
          lastUiUpdatePerf = now;
          const pct = Math.min(
            99,
            Math.round(progressBase + (elapsed / Math.max(1, totalMs)) * progressSpan)
          );
          setAutoExportProgress(pct);
          setAutoExportSceneLabel(
            tr(`المشهد ${sIdx + 1} / ${scenes.length}`, `Scene ${sIdx + 1} / ${scenes.length}`)
          );
          setAutoExportTimeLabel(
            `${formatDurationMMSS(Math.min(elapsed, totalMs) / 1000)} / ${formatDurationMMSS(
              totalMs / 1000
            )}`
          );
        }

        if (elapsed >= totalMs) {
          finish();
          return;
        }
        rafId = window.requestAnimationFrame(tick);
        if (timerId !== null) window.clearTimeout(timerId);
        timerId = window.setTimeout(tick, 45);
      };

      rafId = window.requestAnimationFrame(tick);
      timerId = window.setTimeout(tick, 45);
    });

    const actualElapsedMs = Math.max(1000, performance.now() - exportStartPerf);
    try {
      if (recorder.state === 'recording') {
        recorder.requestData();
      }
    } catch {
      // ignore
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const rawBlob = await donePromise;

    // Clean up scheduled audio nodes, streams, AudioContext, and hidden DOM canvas
    scheduledSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ignore
      }
    });
    canvasStream.getTracks().forEach((t) => t.stop());
    if (audioDest?.stream) stopStream(audioDest.stream);
    try {
      silentOsc?.stop();
    } catch {
      // ignore
    }
    cleanupAudio();
    exportCanvas.remove();

    if (autoExportCancelRef.current) {
      setIsAutoExporting(false);
      setAutoExportProgress(0);
      setAutoExportStatusLabel('');
      setAutoExportSceneLabel('');
      setAutoExportTimeLabel('');
      return;
    }

    const finalBlob = ext === 'webm' ? await fixWebmDuration(rawBlob, actualElapsedMs) : rawBlob;
    const url = URL.createObjectURL(finalBlob);
    const safeName = (project.title || 'lesson-motion-video')
      .replace(/[\\/:*?"<>|]+/g, '')
      .trim()
      .slice(0, 60);

    setAutoExportProgress(100);
    setVideoMetaDurationSec(null);
    setExportedVideo({
      url,
      blob: finalBlob,
      ext,
      durationSec: Math.max(1, Math.round(actualElapsedMs / 1000)),
      fileName: `${safeName || 'lesson-motion-video'}${hasRealAudio ? '' : '-silent'}.${ext}`,
      hasAudio: hasRealAudio,
    });
    setIsAutoExporting(false);
    setAutoExportStatusLabel('');
    setAutoExportSceneLabel('');
    setAutoExportTimeLabel('');
    onToast(
      'success',
      hasRealAudio
        ? tr('تم إنشاء الفيديو كاملًا مع الصوت! اضغط تحميل لحفظه.', 'Full video with audio ready! Click download to save.')
        : tr('تم إنشاء الفيديو الصامت بنجاح! اضغط تحميل لحفظه.', 'Silent video ready! Click download to save.')
    );
  };

  // Trigger download of recorded/exported video blob
  const handleDownloadExportedVideo = () => {
    if (!exportedVideo) return;
    const a = document.createElement('a');
    a.href = exportedVideo.url;
    a.download = exportedVideo.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Scene CRUD helpers
  const updateSceneAt = (idx: number, patch: Partial<LessonVideoScene>) => {
    setProject((prev) => {
      if (!prev) return prev;
      const scenes = prev.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s));
      return { ...prev, scenes };
    });
  };

  const handleAddScene = () => {
    if (!project) return;
    const newScene: LessonVideoScene = {
      id: `sc_new_${Date.now()}`,
      number: project.scenes.length + 1,
      kind: 'concepts',
      badge: tr('فكرة جديدة', 'Key Point'),
      title: tr('عنوان المشهد الجديد', 'New Scene Title'),
      subtitle: '',
      bullets: [
        tr('النقطة الأولى للشرح', 'First talking point'),
        tr('النقطة الثانية للشرح', 'Second talking point'),
      ],
      speakerNotes: tr('اكتب هنا ما ستقوله للطلاب أثناء عرض هذا المشهد.', 'Write your presenter script here.'),
      durationSec: 9,
      transition: 'slide',
    };
    const nextIdx = project.scenes.length;
    setProject({ ...project, scenes: [...project.scenes, newScene] });
    setCurrentSceneIdx(nextIdx);
    setRevealedCount(2);
    setShowAnswer(false);
    setSideTab('edit');
    sceneEnteredAtRef.current = performance.now();
  };

  const handleDuplicateScene = (idx: number) => {
    if (!project) return;
    const src = project.scenes[idx];
    const clone: LessonVideoScene = {
      ...src,
      id: `sc_dup_${Date.now()}_${idx}`,
      bullets: [...src.bullets],
      comparison: src.comparison
        ? {
            leftTitle: src.comparison.leftTitle,
            leftItems: [...src.comparison.leftItems],
            rightTitle: src.comparison.rightTitle,
            rightItems: [...src.comparison.rightItems],
          }
        : undefined,
    };
    const scenes = [...project.scenes];
    scenes.splice(idx + 1, 0, clone);
    setProject({
      ...project,
      scenes: scenes.map((s, i) => ({ ...s, number: i + 1 })),
    });
  };

  const handleMoveScene = (idx: number, direction: -1 | 1) => {
    if (!project) return;
    const target = idx + direction;
    if (target < 0 || target >= project.scenes.length) return;
    const scenes = [...project.scenes];
    const [item] = scenes.splice(idx, 1);
    scenes.splice(target, 0, item);
    setProject({
      ...project,
      scenes: scenes.map((s, i) => ({ ...s, number: i + 1 })),
    });
    setCurrentSceneIdx(target);
  };

  const confirmDeleteScene = () => {
    if (pendingDeleteSceneIdx === null || !project || project.scenes.length <= 1) {
      setPendingDeleteSceneIdx(null);
      return;
    }
    const scenes = project.scenes
      .filter((_, i) => i !== pendingDeleteSceneIdx)
      .map((s, i) => ({ ...s, number: i + 1 }));
    setProject({ ...project, scenes });
    setCurrentSceneIdx((prev) => Math.min(prev, scenes.length - 1));
    setPendingDeleteSceneIdx(null);
  };

  const openSavedVideo = (v: LessonVideoProject) => {
    setProject(v);
    setStrokesByScene({});
    setCurrentSceneIdx(0);
    setRevealedCount(0);
    setShowAnswer(false);
    setIsPlaying(false);
    setSideTab('scenes');
    setActiveTab('studio');
    sceneEnteredAtRef.current = performance.now();
  };

  return (
    <div className="space-y-5">
      {/* Hidden webcam feed video element rendered into Canvas PiP */}
      <video ref={webcamVideoRef} muted playsInline className="hidden" />

      {/* Section Top Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-600/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
                {tr('استوديو فيديو الشرح التفاعلي', 'Interactive Motion Video Studio')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {tr(
                  'حوّل ملفات الدروس إلى مشاهد حركة · اشرح بصوتك وقلمك · حمّل الفيديو مباشرة',
                  'Turn lesson files into animated scenes · Explain with voice & pen · Download video'
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-full sm:w-auto max-w-full overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'create'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{tr('إنشاء من ملف', 'Create')}</span>
          </button>
          <button
            type="button"
            disabled={!project}
            onClick={() => project && setActiveTab('studio')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${
              activeTab === 'studio'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>{tr('استوديو العرض', 'Studio')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'library'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>{tr('مكتبة الفيديوهات', 'Library')}</span>
            {savedVideos.length > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-sky-600 dark:text-sky-400">
                {savedVideos.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* =================================================
          TAB 1: CREATE FROM FILE / TEXT / SAVED SUMMARY
          ================================================= */}
      {activeTab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Upload + Text Input Column */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            {/* Drag & Drop File Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files) handleFilesSelected(e.dataTransfer.files);
              }}
              className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${
                isDragging
                  ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-sky-600/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white mb-1">
                {tr('اسحب ملف الدرس هنا أو اضغط لاختيار ملف', 'Drop lesson file here or browse')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                {tr(
                  'يدعم: PDF · Word (DOC/DOCX) · PowerPoint (PPT/PPTX) · صور · TXT/MD',
                  'Supports: PDF · Word · PowerPoint · Images · TXT/MD'
                )}
              </p>
              <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold cursor-pointer transition-colors">
                <Upload className="w-4 h-4" />
                <span>{tr('اختيار ملفات الدرس', 'Choose Lesson Files')}</span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>

              {uploadedFiles.length > 0 && (
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-start">
                  {uploadedFiles.map((f) => {
                    const lower = f.name.toLowerCase();
                    const isWord = lower.endsWith('.doc') || lower.endsWith('.docx');
                    const isPpt = lower.endsWith('.ppt') || lower.endsWith('.pptx');
                    return (
                      <div
                        key={f.id}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${
                            isWord
                              ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300'
                              : isPpt
                              ? 'bg-orange-600/15 text-orange-700 dark:text-orange-300'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {isWord ? 'W' : isPpt ? 'P' : <FileText className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {f.name}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {formatBytes(f.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedFiles((prev) => prev.filter((item) => item.id !== f.id))
                          }
                          className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          title={tr('إزالة الملف', 'Remove file')}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Direct Lesson Text */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                {tr('أو الصق نص الدرس / ملاحظات الشرح هنا', 'Or paste lesson content / notes')}
              </label>
              <textarea
                rows={4}
                value={lessonText}
                onChange={(e) => setLessonText(e.target.value)}
                placeholder={tr(
                  'مثال: قانون أوم يوضح العلاقة بين الجهد والتيار والمقاومة V = I · R ...',
                  'Paste key points, definitions, formulas, or lesson script...'
                )}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Convert from Saved PDF Lesson Summaries */}
            {savedSummaries.length > 0 && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {tr(
                      'تحويل سريع من ملخصاتك المحفوظة إلى فيديو حركة (ضغطة واحدة)',
                      'Quick convert from saved PDF summaries (1 click)'
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {savedSummaries.slice(0, 6).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleConvertSummaryToVideo(s)}
                      className="px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[200px]">{s.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Settings Column */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('عنوان الفيديو (اختياري)', 'Video Title (optional)')}
                  </label>
                  <input
                    type="text"
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder={tr('يُكتشف تلقائياً من الملف', 'Auto-detected from lesson')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('المادة', 'Subject')}
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={tr('رياضيات / فيزياء / ...', 'Math / Physics / ...')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('الصف الدراسي', 'Grade')}
                  </label>
                  <input
                    type="text"
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    placeholder={tr('الصف العاشر', 'Grade 10')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('لغة الفيديو', 'Video Language')}
                  </label>
                  <select
                    value={outputLanguage}
                    onChange={(e) => setOutputLanguage(e.target.value as LessonSummaryLanguage)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="ar">{tr('العربية الفصحى', 'Arabic')}</option>
                    <option value="bilingual">{tr('عربي + مصطلحات إنجليزية', 'Bilingual')}</option>
                    <option value="en">{tr('English', 'English')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('مقاس الفيديو', 'Aspect Ratio')}
                  </label>
                  <select
                    value={selectedAspect}
                    onChange={(e) => setSelectedAspect(e.target.value as LessonVideoAspectRatio)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="16:9">{tr('أفقي 16:9 (يوتيوب / فصل)', 'Landscape 16:9')}</option>
                    <option value="9:16">{tr('عمودي 9:16 (ريلز / واتساب)', 'Vertical 9:16')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('عدد المشاهد', 'Scene Count')}
                  </label>
                  <select
                    value={sceneCount}
                    onChange={(e) => setSceneCount(e.target.value as 'short' | 'medium' | 'long')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="short">{tr('مختصر (6-7 مشاهد)', 'Short (6-7 scenes)')}</option>
                    <option value="medium">{tr('متوازن (9-11 مشهد)', 'Balanced (9-11 scenes)')}</option>
                    <option value="long">{tr('شامل (13-16 مشهد)', 'Full (13-16 scenes)')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('سرعة الشرح التلقائي', 'Pacing')}
                  </label>
                  <select
                    value={pacing}
                    onChange={(e) => setPacing(e.target.value as 'fast' | 'normal' | 'detailed')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="fast">{tr('سريع (~7 ث لكل مشهد)', 'Fast (~7s/scene)')}</option>
                    <option value="normal">{tr('متوسط (~9 ث لكل مشهد)', 'Normal (~9s/scene)')}</option>
                    <option value="detailed">{tr('هادئ (~12 ث لكل مشهد)', 'Relaxed (~12s/scene)')}</option>
                  </select>
                </div>
              </div>

              {/* Theme Swatches */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {tr('تصميم الخلفية', 'Studio Theme')}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.values(VIDEO_THEMES).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTheme(t.id)}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                        selectedTheme === t.id
                          ? 'border-sky-500 ring-2 ring-sky-500/25 bg-sky-50/50 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-white/40"
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${t.bgStart}, ${t.accent})`,
                        }}
                      />
                      <span className="truncate">{isAr ? t.labelAr : t.labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('ملاحظات إضافية (اختياري)', 'Extra Instructions (optional)')}
                </label>
                <input
                  type="text"
                  value={extraInstructions}
                  onChange={(e) => setExtraInstructions(e.target.value)}
                  placeholder={tr(
                    'مثال: ركّز على الأمثلة العملية وسؤالين للطلاب',
                    'e.g., emphasize worked examples and a quick quiz'
                  )}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {genError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{genError}</span>
                  </div>
                  {/Gemini|الربط|405/i.test(genError) && (
                    <button
                      type="button"
                      onClick={() => setIsApiConfigOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{tr('فتح الربط المباشر الآن', 'Open Direct Connection Now')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGenerateVideo}
              className="w-full py-3.5 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-white font-black text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{genStage || tr('جاري التجهيز...', 'Generating...')}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{tr('تحويل الملف إلى فيديو حركة الآن', 'Convert Lesson to Motion Video')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* =================================================
          TAB 2: INTERACTIVE MOTION VIDEO STUDIO & RECORDER
          ================================================= */}
      {activeTab === 'studio' && project && currentScene && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* STAGE + TOOLBAR + TELEPROMPTER (8 cols) */}
          <div className="xl:col-span-8 space-y-4">
            {/* Project quick header */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {project.title}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {[
                    project.subject,
                    project.grade,
                    `${project.scenes.length} ${tr('مشهد', 'scenes')}`,
                    formatDurationMMSS(totalVideoSeconds),
                  ]
                    .filter(Boolean)
                    .join('  ·  ')}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSaveCurrentProject}
                  disabled={isSaving}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{tr('حفظ', 'Save')}</span>
                </button>
              </div>
            </div>

            {/* Interactive Canvas Stage */}
            <div className="relative bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden flex items-center justify-center p-2 sm:p-3">
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onPointerLeave={() => {
                  if (isPointerDownRef.current) handleCanvasPointerUp();
                }}
                className={`rounded-xl shadow-2xl touch-none select-none max-w-full ${
                  project.aspectRatio === '9:16'
                    ? 'max-h-[65dvh] w-auto aspect-[9/16]'
                    : 'w-full h-auto max-h-[65dvh] aspect-[16/9]'
                } ${
                  drawTool === 'pointer'
                    ? 'cursor-pointer'
                    : drawTool === 'laser'
                    ? 'cursor-none'
                    : 'cursor-crosshair'
                }`}
              />

              {/* Live 3-2-1 Countdown Overlay */}
              {countdown !== null && (
                <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-xs flex flex-col items-center justify-center gap-2 z-20">
                  <div className="text-7xl sm:text-8xl font-black text-amber-400 tabular-nums">
                    {countdown}
                  </div>
                  <div className="text-sm font-bold text-white">
                    {tr('استعد لبدء الشرح...', 'Get ready to record...')}
                  </div>
                </div>
              )}

              {/* Active Recording Real Indicator */}
              {isRecording && (
                <div className="absolute top-4 start-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950/85 border border-rose-500/60 text-white text-xs font-bold tabular-nums">
                  <span className={`w-2.5 h-2.5 rounded-full bg-rose-500 ${isRecordingPaused ? 'opacity-40' : 'animate-pulse'}`} />
                  <span>{isRecordingPaused ? tr('متوقف مؤقتاً', 'Paused') : tr('جاري التسجيل', 'Recording')}</span>
                  <span>·</span>
                  <span>{formatDurationMMSS(recordingSeconds)}</span>
                </div>
              )}

              {/* Auto-Export Progress Overlay */}
              {isAutoExporting && (
                <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex flex-col items-center justify-center gap-4 p-6 z-20">
                  <Loader2 className="w-10 h-10 text-sky-400 animate-spin" />
                  <div className="text-base font-black text-white text-center">
                    {autoExportStatusLabel || tr('جاري إنشاء وتجهيز ملف الفيديو المتحرك...', 'Rendering motion video...')}
                  </div>
                  <div className="w-full max-w-sm bg-slate-800 rounded-full h-3 overflow-hidden">
                    <div
                      className="bg-sky-500 h-full transition-all duration-150"
                      style={{ width: `${autoExportProgress}%` }}
                    />
                  </div>
                  <div className="text-sm font-bold text-sky-300 tabular-nums flex items-center gap-2">
                    <span>{autoExportProgress}%</span>
                    {autoExportSceneLabel && <span>· {autoExportSceneLabel}</span>}
                    {autoExportTimeLabel && <span>· {autoExportTimeLabel}</span>}
                  </div>
                  <p className="text-[11px] text-slate-300 text-center max-w-sm">
                    {tr(
                      'يُرجى إبقاء هذه الصفحة مفتوحة حتى يكتمل تسجيل كامل مدة الفيديو بدقة.',
                      'Keep this tab open until the full video finishes rendering.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      autoExportCancelRef.current = true;
                    }}
                    className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                  >
                    {tr('إلغاء التصدير', 'Cancel Export')}
                  </button>
                </div>
              )}
            </div>

            {/* Playback + Drawing + Recording Controls Deck */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
              {/* Row 1: Scene Playback & Step Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={stepBackward}
                    disabled={currentSceneIdx === 0}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    title={tr('المشهد السابق', 'Previous Scene')}
                  >
                    {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isPlaying && currentSceneIdx === project.scenes.length - 1) {
                        goToScene(0, false);
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? tr('إيقاف التشغيل', 'Pause') : tr('تشغيل تلقائي', 'Auto Play')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={stepForward}
                    className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>{tr('الخطوة التالية', 'Next Step')}</span>
                    {isAr ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => goToScene(currentSceneIdx, true)}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title={tr('إظهار كامل المشهد', 'Reveal All')}
                  >
                    {isAr ? <SkipBack className="w-4 h-4" /> : <SkipForward className="w-4 h-4" />}
                  </button>
                </div>

                {/* Live Mic & Camera PiP */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => setMicEnabled((m) => !m)}
                    className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 ${
                      micEnabled
                        ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    <span>{micEnabled ? tr('الميكروفون', 'Mic On') : tr('مكتوم', 'Muted')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleWebcam}
                    className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      camEnabled
                        ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {camEnabled ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
                    <span>{camEnabled ? tr('الكاميرا', 'Cam On') : tr('إظهار صورتي', 'Camera')}</span>
                  </button>
                  {camEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        const order: WebcamCorner[] = ['bottom-left', 'bottom-right', 'top-left', 'top-right'];
                        const next = order[(order.indexOf(webcamCorner) + 1) % order.length];
                        setWebcamCorner(next);
                      }}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
                      title={tr('نقل موضع الكاميرا', 'Move Camera Bubble')}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: Live Annotation Tools */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'pointer', icon: MousePointer2, label: tr('مؤشر', 'Pointer') },
                      { id: 'pen', icon: PenTool, label: tr('قلم', 'Pen') },
                      { id: 'highlighter', icon: Highlighter, label: tr('تحديد', 'Highlight') },
                      { id: 'laser', icon: Crosshair, label: tr('ليزر', 'Laser') },
                      { id: 'rect', icon: BoxIcon, label: tr('إطار', 'Box') },
                      { id: 'arrow', icon: ArrowUpRight, label: tr('سهم', 'Arrow') },
                    ] as Array<{ id: DrawTool; icon: any; label: string }>
                  ).map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => setDrawTool(tool.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 transition-colors whitespace-nowrap ${
                          drawTool === tool.id
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    {DRAW_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setDrawColor(c)}
                        className={`w-5 h-5 rounded-full cursor-pointer border-2 transition-transform ${
                          drawColor === c ? 'border-sky-500 scale-110' : 'border-slate-300 dark:border-slate-600'
                        }`}
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleUndoStroke}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title={tr('تراجع', 'Undo')}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearStrokes}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title={tr('مسح رسومات المشهد', 'Clear Annotations')}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Row 2.5: Pre-Export Logo, Branding & Captions Quick Bar */}
              {!isRecording && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-sky-500 shrink-0" />
                      <span className="truncate">{tr('شعار المكان والهوية قبل التصدير', 'Logo & Branding Before Export')}</span>
                      {project.showLogo !== false && (project.logoChoice || logoChoice) !== 'none' && effectiveLogoUrl && (
                        <img
                          src={effectiveLogoUrl}
                          alt=""
                          className="w-7 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white object-contain p-0.5 shrink-0"
                        />
                      )}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                      <button
                        type="button"
                        disabled={isAutoExporting}
                        onClick={() =>
                          handleToggleShowLogo(
                            !(project.showLogo !== false && (project.logoChoice || logoChoice) !== 'none')
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap border transition-colors ${
                          project.showLogo !== false && (project.logoChoice || logoChoice) !== 'none'
                            ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {project.showLogo !== false && (project.logoChoice || logoChoice) !== 'none' ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>{tr('إزالة الشعار', 'Hide Logo')}</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>{tr('إظهار الشعار', 'Show Logo')}</span>
                          </>
                        )}
                      </button>

                      <label className="px-2.5 py-1.5 rounded-lg border border-dashed border-sky-400 dark:border-sky-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/30 cursor-pointer flex items-center gap-1 whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {project.customLogoDataUrl || customLogoDataUrl
                            ? tr('تغيير لوجو المكان', 'Change Logo')
                            : tr('رفع لوجو المكان', 'Upload Place Logo')}
                        </span>
                        <input
                          ref={logoQuickFileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            handleLogoUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      {(project.customLogoDataUrl || customLogoDataUrl) && (
                        <button
                          type="button"
                          onClick={handleRemoveCustomLogo}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap"
                          title={tr('حذف الشعار المخصص', 'Delete Custom Logo')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{tr('حذف اللوجو', 'Delete Logo')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleDownloadThumbnailPng}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                        title={tr('تحميل غلاف الفيديو كصورة PNG', 'Download Video Cover Thumbnail (PNG)')}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{tr('تحميل الغلاف PNG', 'Cover PNG')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl px-2.5 sm:px-3 py-2">
                    <select
                      value={project.logoChoice || logoChoice}
                      disabled={isAutoExporting}
                      onChange={(e) => {
                        const c = e.target.value as LessonLogoChoice;
                        if (c === 'custom' && !(project.customLogoDataUrl || customLogoDataUrl)) {
                          logoQuickFileInputRef.current?.click();
                          return;
                        }
                        setLogoChoice(c);
                        setProject({ ...project, logoChoice: c, showLogo: c !== 'none' });
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white max-w-full"
                    >
                      <option value="institute">{tr('لوجو المعهد', 'Institute Logo')}</option>
                      <option value="teacher">{tr('لوجو المعلم', 'Teacher Logo')}</option>
                      <option value="custom">{tr('شعار مخصص', 'Custom Logo')}</option>
                      <option value="none">{tr('بدون شعار', 'No Logo')}</option>
                    </select>

                    {project.showLogo !== false && (project.logoChoice || logoChoice) !== 'none' && (
                      <>
                        <select
                          value={project.logoPosition || logoPosition}
                          disabled={isAutoExporting}
                          onChange={(e) => {
                            const pos = e.target.value as LessonLogoPosition;
                            setLogoPosition(pos);
                            setProject({ ...project, logoPosition: pos });
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white max-w-full"
                        >
                          <option value="auto">{tr('موضع تلقائي', 'Auto Position')}</option>
                          <option value="right">{tr('يمين أعلى', 'Top Right')}</option>
                          <option value="left">{tr('يسار أعلى', 'Top Left')}</option>
                          <option value="center">{tr('وسط أعلى', 'Top Center')}</option>
                        </select>

                        <select
                          value={project.logoSize || logoSize}
                          disabled={isAutoExporting}
                          onChange={(e) => {
                            const sz = e.target.value as 'sm' | 'md' | 'lg';
                            setLogoSize(sz);
                            setProject({ ...project, logoSize: sz });
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white max-w-full"
                        >
                          <option value="sm">{tr('حجم صغير', 'Small')}</option>
                          <option value="md">{tr('حجم متوسط', 'Medium')}</option>
                          <option value="lg">{tr('حجم كبير', 'Large')}</option>
                        </select>

                        <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={(project.logoBgPlate ?? logoBgPlate) !== false}
                            onChange={(e) => {
                              setLogoBgPlate(e.target.checked);
                              setProject({ ...project, logoBgPlate: e.target.checked });
                            }}
                            className="rounded accent-sky-600"
                          />
                          <span>{tr('خلفية بيضاء', 'White plate')}</span>
                        </label>
                      </>
                    )}

                    <input
                      type="text"
                      placeholder={tr('اسم المعهد / المدرسة (اختياري)', 'School / Institute name')}
                      value={project.placeName ?? placeName}
                      onChange={(e) => {
                        setPlaceName(e.target.value);
                        setProject({ ...project, placeName: e.target.value });
                      }}
                      className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[150px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] text-slate-900 dark:text-white"
                    />

                    <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={Boolean(project.showSubtitles ?? showSubtitles)}
                        onChange={(e) => {
                          setShowSubtitles(e.target.checked);
                          setProject({ ...project, showSubtitles: e.target.checked });
                        }}
                        className="rounded accent-sky-600"
                      />
                      <Subtitles className="w-3.5 h-3.5 text-sky-500" />
                      <span>{tr('شريط ترجمة الشرح', 'Captions')}</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Row 3: Export Audio Mode Selector (With AI Voice / Custom Audio / Silent) */}
              {!isRecording && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      {exportAudioMode === 'silent' ? (
                        <VolumeX className="w-4 h-4 text-slate-400" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-emerald-500" />
                      )}
                      <span>{tr('الصوت عند التصدير التلقائي', 'Auto Export Audio')}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                      <button
                        type="button"
                        disabled={isAutoExporting}
                        onClick={() => setExportAudioMode('ai_voice')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap transition-colors ${
                          exportAudioMode === 'ai_voice'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{tr('بصوت الشرح (ذكاء اصطناعي)', 'AI Voice')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAutoExporting}
                        onClick={() => setExportAudioMode('custom_audio')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap transition-colors ${
                          exportAudioMode === 'custom_audio'
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Music className="w-3.5 h-3.5" />
                        <span>{tr('ملف صوتي جاهز', 'Upload Audio')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAutoExporting}
                        onClick={() => setExportAudioMode('silent')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap transition-colors ${
                          exportAudioMode === 'silent'
                            ? 'bg-slate-700 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>{tr('صامت بدون صوت', 'Silent')}</span>
                      </button>
                    </div>
                  </div>

                  {exportAudioMode === 'ai_voice' && (
                    <div className="flex flex-wrap items-center gap-2.5 bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60 rounded-xl px-3 py-2">
                      <select
                        value={ttsVoice}
                        disabled={isAutoExporting}
                        onChange={(e) => setTtsVoice(e.target.value as TtsVoiceId)}
                        className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                      >
                        {TTS_VOICE_OPTIONS.map((v) => (
                          <option key={v.value} value={v.value}>
                            {isAr ? v.ar : v.en}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={monitorExportAudio}
                          onChange={(e) => setMonitorExportAudio(e.target.checked)}
                          className="rounded border-emerald-400 accent-emerald-600"
                        />
                        <span>{tr('سماع الصوت أثناء التصدير', 'Listen while exporting')}</span>
                      </label>
                      <span className="text-[11px] text-emerald-700/90 dark:text-emerald-400/90">
                        {tr('يتم توليد الصوت تلقائياً من نص الشرح ومزامنة مدة كل مشهد معه.', 'Narrates speaker notes & syncs scene timing automatically.')}
                      </span>
                    </div>
                  )}

                  {exportAudioMode === 'custom_audio' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-900/60 rounded-xl px-3 py-2">
                      <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-sky-400 text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer hover:bg-sky-50 max-w-full min-w-0">
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {customAudioName
                            ? customAudioName
                            : tr('اختر ملف صوتي (MP3 / WAV / M4A)', 'Choose audio file (MP3 / WAV / M4A)')}
                        </span>
                        <input
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            try {
                              const buf = await f.arrayBuffer();
                              customAudioDataRef.current = buf;
                              setCustomAudioName(f.name);
                              onToast('success', tr(`تم إرفاق الصوت: ${f.name}`, `Audio attached: ${f.name}`));
                            } catch {
                              onToast('error', tr('تعذر قراءة الملف الصوتي.', 'Could not read audio file.'));
                            }
                          }}
                        />
                      </label>
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[11px] font-bold text-sky-800 dark:text-sky-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={monitorExportAudio}
                            onChange={(e) => setMonitorExportAudio(e.target.checked)}
                            className="rounded border-sky-400 accent-sky-600"
                          />
                          <span>{tr('تشغيل أثناء الدمج', 'Preview audio')}</span>
                        </label>
                        {customAudioName && (
                          <button
                            type="button"
                            onClick={() => {
                              customAudioDataRef.current = null;
                              setCustomAudioName('');
                            }}
                            className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer"
                            title={tr('إزالة الملف الصوتي', 'Remove audio file')}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Row 4: Primary Recording & Video Download Actions */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                {!isRecording ? (
                  <>
                    <button
                      type="button"
                      disabled={isAutoExporting || countdown !== null}
                      onClick={handleStartLiveRecording}
                      className="w-full sm:w-auto sm:flex-1 sm:min-w-[190px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-white shrink-0" />
                      <span className="truncate">{tr('ابدأ تسجيل شرحي بصوتي', 'Record With My Voice')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isAutoExporting || countdown !== null}
                      onClick={handleAutoExportVideo}
                      className={`w-full sm:w-auto sm:flex-1 sm:min-w-[200px] py-2.5 px-4 rounded-xl disabled:opacity-50 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2 ${
                        exportAudioMode === 'silent'
                          ? 'bg-slate-700 hover:bg-slate-800'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {exportAudioMode === 'silent' ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                      <span>
                        {exportAudioMode === 'ai_voice'
                          ? tr('تصدير تلقائي بصوت الشرح', 'Export With AI Voice')
                          : exportAudioMode === 'custom_audio'
                          ? tr('تصدير مع الملف الصوتي', 'Export With Uploaded Audio')
                          : tr('تصدير فيديو صامت بدون صوت', 'Export Silent Video')}
                      </span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePauseRecording}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      {isRecordingPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      <span>{isRecordingPaused ? tr('استئناف التسجيل', 'Resume') : tr('إيقاف مؤقت', 'Pause')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStopLiveRecording}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Square className="w-4 h-4" />
                      <span>{tr('إنهاء وتجهيز الفيديو للتحميل', 'Finish & Download Video')}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Private Teacher Teleprompter */}
            <div className="bg-amber-50/70 dark:bg-amber-950/25 rounded-2xl border border-amber-200 dark:border-amber-900/50 p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-800 dark:text-amber-300">
                  {tr('نص الشرح المقترح للمعلم (لا يظهر داخل الفيديو)', 'Presenter Teleprompter (hidden from video)')}
                </span>
                <span className="text-[11px] font-bold text-amber-700/80 dark:text-amber-400/80 tabular-nums">
                  {tr(`المشهد ${currentSceneIdx + 1} · ~${currentScene.durationSec} ث`, `Scene ${currentSceneIdx + 1} · ~${currentScene.durationSec}s`)}
                </span>
              </div>
              <p className="text-sm sm:text-base font-medium leading-relaxed text-slate-800 dark:text-amber-50">
                {currentScene.speakerNotes || tr('لا توجد ملاحظات شرح لهذا المشهد — يمكنك كتابتها من تبويب تعديل المشهد.', 'No speaker notes for this scene.')}
              </p>
            </div>
          </div>

          {/* RIGHT SIDE DECK: SCENES / EDIT / STYLE (4 cols) */}
          <div className="xl:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[75dvh] xl:max-h-[calc(100dvh-8.5rem)]">
            <div className="p-2 border-b border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-1 bg-slate-50 dark:bg-slate-800/50">
              <button
                type="button"
                onClick={() => setSideTab('scenes')}
                className={`py-2 px-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                  sideTab === 'scenes'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>{tr('المشاهد', 'Scenes')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('edit')}
                className={`py-2 px-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                  sideTab === 'edit'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{tr('تعديل', 'Edit')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('style')}
                className={`py-2 px-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                  sideTab === 'style'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>{tr('المظهر', 'Style')}</span>
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-3">
              {/* Side Tab: Scenes List */}
              {sideTab === 'scenes' && (
                <>
                  <button
                    type="button"
                    onClick={handleAddScene}
                    className="w-full py-2 px-3 rounded-xl border border-dashed border-sky-400 text-sky-700 dark:text-sky-300 bg-sky-50/60 dark:bg-sky-950/20 hover:bg-sky-100/70 text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{tr('إضافة مشهد جديد', 'Add New Scene')}</span>
                  </button>

                  {project.scenes.map((sc, idx) => {
                    const active = idx === currentSceneIdx;
                    return (
                      <div
                        key={sc.id}
                        onClick={() => goToScene(idx, true)}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          active
                            ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                              {idx + 1} · {sc.badge || sc.kind} · {sc.durationSec}s
                            </div>
                            <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate mt-0.5">
                              {sc.title}
                            </div>
                          </div>
                          <div
                            className="flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveScene(idx, -1)}
                              className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                              title={tr('تحريك لأعلى', 'Move Up')}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === project.scenes.length - 1}
                              onClick={() => handleMoveScene(idx, 1)}
                              className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                              title={tr('تحريك لأسفل', 'Move Down')}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateScene(idx)}
                              className="p-1 text-slate-400 hover:text-sky-600 cursor-pointer"
                              title={tr('نسخ المشهد', 'Duplicate')}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {project.scenes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteSceneIdx(idx)}
                                className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                title={tr('حذف المشهد', 'Delete')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {/* Side Tab: Edit Active Scene */}
              {sideTab === 'edit' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('نوع المشهد', 'Scene Kind')}
                      </label>
                      <select
                        value={currentScene.kind}
                        onChange={(e) =>
                          updateSceneAt(currentSceneIdx, {
                            kind: e.target.value as LessonVideoSceneKind,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        {SCENE_KIND_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {isAr ? o.ar : o.en}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('الانتقال', 'Transition')}
                      </label>
                      <select
                        value={currentScene.transition || 'slide'}
                        onChange={(e) =>
                          updateSceneAt(currentSceneIdx, {
                            transition: e.target.value as LessonVideoTransition,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        {TRANSITION_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {isAr ? o.ar : o.en}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('الوسم القصير', 'Badge')}
                      </label>
                      <input
                        type="text"
                        value={currentScene.badge || ''}
                        onChange={(e) => updateSceneAt(currentSceneIdx, { badge: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('المدة (ث)', 'Sec')}
                      </label>
                      <input
                        type="number"
                        min={4}
                        max={30}
                        value={currentScene.durationSec}
                        onChange={(e) =>
                          updateSceneAt(currentSceneIdx, {
                            durationSec: Math.min(30, Math.max(4, Number(e.target.value) || 8)),
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      {tr('العنوان الرئيسي', 'Headline')}
                    </label>
                    <input
                      type="text"
                      value={currentScene.title}
                      onChange={(e) => updateSceneAt(currentSceneIdx, { title: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      {tr('العنوان الفرعي', 'Subtitle')}
                    </label>
                    <input
                      type="text"
                      value={currentScene.subtitle || ''}
                      onChange={(e) => updateSceneAt(currentSceneIdx, { subtitle: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  {/* Animated Educational Visual / Custom Image */}
                  {currentScene.kind !== 'comparison' && (
                    <div className="p-2.5 rounded-xl border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20 space-y-2">
                      <label className="flex items-center gap-1.5 text-[11px] font-black text-sky-800 dark:text-sky-300">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{tr('الصورة المتحركة الداعمة للشرح', 'Animated Supporting Visual')}</span>
                      </label>
                      <select
                        value={currentScene.visualType || 'auto'}
                        onChange={(e) =>
                          updateSceneAt(currentSceneIdx, {
                            visualType: e.target.value as LessonVideoVisualType,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        {VISUAL_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {isAr ? opt.ar : opt.en}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        placeholder={tr('وصف قصير أسفل الصورة (اختياري)', 'Short caption (optional)')}
                        value={currentScene.visualCaption || ''}
                        onChange={(e) =>
                          updateSceneAt(currentSceneIdx, { visualCaption: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />

                      <div className="flex items-center gap-1.5">
                        <label className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-dashed border-sky-400 dark:border-sky-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {currentScene.visualImageDataUrl
                              ? tr('استبدال الصورة المخصصة', 'Replace Custom Image')
                              : tr('رفع صورة من جهازك (بحركة ناعمة)', 'Upload Image (Ken Burns)')}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              try {
                                const rawUrl = await readFileAsDataUrl(file);
                                const compressed = await compressVisualImage(rawUrl);
                                const img = await loadImageElement(compressed);
                                if (img) visualImagesRef.current.set(compressed, img);
                                updateSceneAt(currentSceneIdx, {
                                  visualType: 'custom',
                                  visualImageDataUrl: compressed,
                                });
                                onToast(
                                  'success',
                                  tr('تمت إضافة الصورة بحركة تكبير ناعمة للمشهد.', 'Image added with smooth motion.')
                                );
                              } catch {
                                onToast('error', tr('تعذرت قراءة الصورة.', 'Could not read image.'));
                              }
                            }}
                          />
                        </label>
                        {currentScene.visualImageDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSceneAt(currentSceneIdx, {
                                visualImageDataUrl: undefined,
                                visualType: 'auto',
                              })
                            }
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            title={tr('إزالة الصورة المخصصة', 'Remove Custom Image')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {(currentScene.kind === 'formula' || currentScene.formula) && (
                    <div className="space-y-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          {tr('القانون / المعادلة', 'Formula')}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={currentScene.formula || ''}
                          onChange={(e) => updateSceneAt(currentSceneIdx, { formula: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          {tr('توضيح الرموز', 'Variables Note')}
                        </label>
                        <input
                          type="text"
                          value={currentScene.formulaNote || ''}
                          onChange={(e) =>
                            updateSceneAt(currentSceneIdx, { formulaNote: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}

                  {currentScene.kind !== 'title' && currentScene.kind !== 'comparison' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-500">
                          {tr('النقاط المتحركة', 'Bullets')}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            updateSceneAt(currentSceneIdx, {
                              bullets: [...currentScene.bullets, tr('نقطة جديدة', 'New point')],
                            })
                          }
                          className="text-[11px] font-bold text-sky-600 cursor-pointer flex items-center gap-0.5"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{tr('إضافة', 'Add')}</span>
                        </button>
                      </div>
                      {currentScene.bullets.map((b, bIdx) => (
                        <div key={bIdx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={b}
                            onChange={(e) => {
                              const next = [...currentScene.bullets];
                              next[bIdx] = e.target.value;
                              updateSceneAt(currentSceneIdx, { bullets: next });
                            }}
                            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSceneAt(currentSceneIdx, {
                                bullets: currentScene.bullets.filter((_, i) => i !== bIdx),
                              })
                            }
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {(currentScene.kind === 'quiz' || currentScene.kind === 'example' || currentScene.answerText) && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('الإجابة النهائية', 'Final Answer')}
                      </label>
                      <input
                        type="text"
                        value={currentScene.answerText || ''}
                        onChange={(e) => updateSceneAt(currentSceneIdx, { answerText: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      {tr('نص الشرح للمعلم (تليبرومبتر)', 'Speaker Notes')}
                    </label>
                    <textarea
                      rows={4}
                      value={currentScene.speakerNotes}
                      onChange={(e) =>
                        updateSceneAt(currentSceneIdx, { speakerNotes: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              {/* Side Tab: Style, Aspect Ratio & Logo */}
              {sideTab === 'style' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      {tr('مقاس الفيديو', 'Aspect Ratio')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['16:9', '9:16'] as LessonVideoAspectRatio[]).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setProject({ ...project, aspectRatio: ratio })}
                          className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                            project.aspectRatio === ratio
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {ratio === '16:9' ? tr('أفقي 16:9', '16:9 Wide') : tr('عمودي 9:16', '9:16 Vertical')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      {tr('ثيم الألوان', 'Theme')}
                    </label>
                    <div className="space-y-1.5">
                      {Object.values(VIDEO_THEMES).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setProject({ ...project, themeId: t.id })}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                            project.themeId === t.id
                              ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <span
                            className="w-6 h-6 rounded-lg shrink-0 border border-white/30"
                            style={{
                              backgroundImage: `linear-gradient(135deg, ${t.bgStart} 45%, ${t.accent})`,
                            }}
                          />
                          <span>{isAr ? t.labelAr : t.labelEn}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {tr('شعار المكان أعلى الفيديو', 'Logo Watermark')}
                      </label>
                      {project.showLogo !== false && (project.logoChoice || logoChoice) !== 'none' && effectiveLogoUrl && (
                        <img
                          src={effectiveLogoUrl}
                          alt=""
                          className="w-8 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white object-contain p-0.5 shrink-0"
                        />
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'institute', ar: 'لوجو المعهد', en: 'Institute' },
                          { id: 'teacher', ar: 'لوجو المعلم', en: 'Teacher' },
                          { id: 'custom', ar: 'شعار مخصص', en: 'Custom' },
                          { id: 'none', ar: 'بدون شعار', en: 'None' },
                        ] as Array<{ id: LessonLogoChoice; ar: string; en: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (opt.id === 'custom' && !(project.customLogoDataUrl || customLogoDataUrl)) {
                              logoQuickFileInputRef.current?.click();
                              return;
                            }
                            setLogoChoice(opt.id);
                            setProject({
                              ...project,
                              logoChoice: opt.id,
                              showLogo: opt.id !== 'none',
                            });
                          }}
                          className={`py-2 px-2.5 rounded-lg border text-xs font-bold cursor-pointer ${
                            (project.logoChoice || logoChoice) === opt.id
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isAr ? opt.ar : opt.en}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-w-0">
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {project.customLogoDataUrl || customLogoDataUrl
                            ? tr('تغيير الشعار المخصص', 'Change Custom Logo')
                            : tr('رفع شعار خاص (PNG/JPG)', 'Upload Custom Logo')}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            handleLogoUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {(project.customLogoDataUrl || customLogoDataUrl) && (
                        <button
                          type="button"
                          onClick={handleRemoveCustomLogo}
                          className="py-2 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0"
                          title={tr('حذف الشعار المخصص', 'Delete Custom Logo')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{tr('حذف', 'Delete')}</span>
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('موضع الشعار', 'Logo Position')}
                      </label>
                      <select
                        value={project.logoPosition || logoPosition}
                        onChange={(e) => {
                          const pos = e.target.value as LessonLogoPosition;
                          setLogoPosition(pos);
                          setProject({ ...project, logoPosition: pos });
                        }}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="auto">{tr('تلقائي حسب لغة النص', 'Auto')}</option>
                        <option value="right">{tr('يمين أعلى', 'Top Right')}</option>
                        <option value="left">{tr('يسار أعلى', 'Top Left')}</option>
                        <option value="center">{tr('وسط أعلى', 'Top Center')}</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          {tr('حجم الشعار', 'Logo Size')}
                        </label>
                        <select
                          value={project.logoSize || logoSize}
                          onChange={(e) => {
                            const sz = e.target.value as 'sm' | 'md' | 'lg';
                            setLogoSize(sz);
                            setProject({ ...project, logoSize: sz });
                          }}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="sm">{tr('صغير', 'Small')}</option>
                          <option value="md">{tr('متوسط', 'Medium')}</option>
                          <option value="lg">{tr('كبير', 'Large')}</option>
                        </select>
                      </div>
                      <label className="flex items-end pb-1.5 gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={(project.logoBgPlate ?? logoBgPlate) !== false}
                          onChange={(e) => {
                            setLogoBgPlate(e.target.checked);
                            setProject({ ...project, logoBgPlate: e.target.checked });
                          }}
                          className="rounded accent-sky-600"
                        />
                        <span>{tr('خلفية بيضاء', 'White plate')}</span>
                      </label>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr('اسم المعهد / المكان (اختياري)', 'Place / Institute Name')}
                      </label>
                      <input
                        type="text"
                        placeholder={tr('يظهر في الغلاف وتذييل الفيديو', 'Shown on cover & footer')}
                        value={project.placeName ?? placeName}
                        onChange={(e) => {
                          setPlaceName(e.target.value);
                          setProject({ ...project, placeName: e.target.value });
                        }}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================
          TAB 3: SAVED VIDEO PROJECTS LIBRARY
          ================================================= */}
      {activeTab === 'library' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
          {savedVideos.length === 0 ? (
            <div className="text-center py-14 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <Film className="w-7 h-7" />
              </div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {tr('لا توجد مشاريع فيديو محفوظة بعد', 'No saved video projects yet')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500">
                {tr(
                  'ارفع ملف درس في تبويب «إنشاء من ملف» لتحويله إلى فيديو حركة فوراً.',
                  'Upload a lesson file in Create to generate your first motion video.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedVideos.map((v) => {
                const th = VIDEO_THEMES[v.themeId] || VIDEO_THEMES.navy_gold;
                const dur = v.scenes.reduce((a, s) => a + (s.durationSec || 8), 0);
                return (
                  <div
                    key={v.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <div
                      onClick={() => openSavedVideo(v)}
                      className="h-32 p-4 flex flex-col justify-between cursor-pointer"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${th.bgStart}, ${th.bgEnd})`,
                      }}
                    >
                      <div className="text-[11px] font-bold" style={{ color: th.accent }}>
                        {v.subject} · {v.aspectRatio}
                      </div>
                      <div
                        className="text-sm font-black leading-snug line-clamp-2"
                        style={{ color: th.textPrimary }}
                      >
                        {v.title}
                      </div>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
                      <div className="text-xs text-slate-500 tabular-nums">
                        {v.scenes.length} {tr('مشاهد', 'scenes')} · {formatDurationMMSS(dur)}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openSavedVideo(v)}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                        >
                          {tr('فتح', 'Open')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteVideo(v)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 cursor-pointer"
                          title={tr('حذف المشروع', 'Delete Project')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================
          RECORDED / EXPORTED VIDEO PREVIEW & DOWNLOAD MODAL
          ================================================= */}
      {exportedVideo && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-xs flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 overflow-hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExportedVideo(null);
          }}
        >
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                    {tr('فيديو الشرح جاهز للتحميل', 'Your Video Is Ready to Download')}
                  </h3>
                  <div className="text-[11px] sm:text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="truncate max-w-full">
                      {exportedVideo.fileName}
                    </span>
                    <span>
                      · {formatDurationMMSS(videoMetaDurationSec ?? exportedVideo.durationSec)} ·{' '}
                      {formatBytes(exportedVideo.blob.size)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold">
                      ·{' '}
                      {exportedVideo.hasAudio ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Volume2 className="w-3.5 h-3.5" />
                          {tr('مع صوت', 'With Audio')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <VolumeX className="w-3.5 h-3.5" />
                          {tr('صامت', 'Silent')}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportedVideo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 sm:p-5 bg-slate-950 flex-1 min-h-0 overflow-y-auto flex items-center justify-center">
              <video
                src={exportedVideo.url}
                controls
                playsInline
                muted={false}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const d = (e.currentTarget as HTMLVideoElement).duration;
                  if (Number.isFinite(d) && d > 0) {
                    setVideoMetaDurationSec(Math.round(d));
                  }
                }}
                className="max-h-[55dvh] sm:max-h-[60dvh] w-full max-w-full object-contain rounded-xl bg-black"
              />
            </div>

            <div className="px-4 sm:px-5 py-3.5 sm:py-4 pb-safe border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setExportedVideo(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center"
              >
                {tr('العودة للاستوديو', 'Back to Studio')}
              </button>
              <button
                type="button"
                onClick={handleDownloadExportedVideo}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  {tr(`تحميل الفيديو (.${exportedVideo.ext})`, `Download Video (.${exportedVideo.ext})`)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Video Project Confirmation */}
      <ConfirmModal
        isOpen={Boolean(pendingDeleteVideo)}
        title={tr('تأكيد حذف مشروع الفيديو', 'Delete Video Project')}
        message={
          pendingDeleteVideo
            ? tr(
                `هل أنت متأكد من حذف مشروع الفيديو «${pendingDeleteVideo.title}» نهائياً؟`,
                `Are you sure you want to permanently delete "${pendingDeleteVideo.title}"?`
              )
            : ''
        }
        confirmLabel={tr('حذف نهائي', 'Delete')}
        cancelLabel={tr('إلغاء', 'Cancel')}
        variant="danger"
        onCancel={() => setPendingDeleteVideo(null)}
        onConfirm={async () => {
          if (pendingDeleteVideo) {
            await onDeleteVideo(pendingDeleteVideo.id);
            if (project?.id === pendingDeleteVideo.id) {
              setProject(null);
              setActiveTab('library');
            }
            onToast('info', tr('تم حذف مشروع الفيديو.', 'Video project deleted.'));
          }
          setPendingDeleteVideo(null);
        }}
      />

      {/* Delete Scene Confirmation */}
      <ConfirmModal
        isOpen={pendingDeleteSceneIdx !== null}
        title={tr('تأكيد حذف المشهد', 'Delete Scene')}
        message={tr(
          'هل أنت متأكد من حذف هذا المشهد من عرض الفيديو؟',
          'Are you sure you want to remove this scene from the video?'
        )}
        confirmLabel={tr('حذف المشهد', 'Delete Scene')}
        cancelLabel={tr('إلغاء', 'Cancel')}
        variant="danger"
        onCancel={() => setPendingDeleteSceneIdx(null)}
        onConfirm={confirmDeleteScene}
      />

      <ApiConfigModal
        isOpen={isApiConfigOpen}
        onClose={() => setIsApiConfigOpen(false)}
        onSaved={() => {
          setGenError(null);
          onToast(
            'success',
            tr(
              'تم حفظ الربط بنجاح! اضغط الآن على زر التوليد لتشغيل الميزة مباشرة.',
              'Connection saved! Click Generate now.'
            )
          );
        }}
      />
    </div>
  );
};
