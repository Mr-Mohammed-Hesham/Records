import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Radio,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Search,
  Star,
  X,
  Loader2,
  AlertCircle,
  Square
} from 'lucide-react';
import {
  CURATED_QURAN_RADIOS,
  QuranRadioStation,
  fetchAllQuranRadios,
  normalizeArabicText
} from '../data/quranRadios';

export const OPEN_QURAN_RADIO_EVENT = 'theway:open-quran-radio';
const FAVORITES_KEY = 'theway_quran_radio_favorites';
const LAST_STATION_KEY = 'theway_quran_radio_last_url';

export function openQuranRadioModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_QURAN_RADIO_EVENT));
  }
}

type FilterTab = 'all' | 'featured' | 'favorites' | 'programs';

export const QuranRadioPlayer: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [stations, setStations] = useState<QuranRadioStation[]>(CURATED_QURAN_RADIOS);
  const [isLoadingStations, setIsLoadingStations] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('featured');

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [currentStation, setCurrentStation] = useState<QuranRadioStation>(() => {
    try {
      const savedUrl = localStorage.getItem(LAST_STATION_KEY);
      const match = CURATED_QURAN_RADIOS.find((s) => s.url === savedUrl);
      if (match) return match;
    } catch {}
    return CURATED_QURAN_RADIOS[0];
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasLoadedFullListRef = useRef(false);

  // Listen for open triggers from Header / Sidebar
  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
    };
    window.addEventListener(OPEN_QURAN_RADIO_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_QURAN_RADIO_EVENT, handleOpen);
  }, []);

  // Load full 178+ stations list once the user opens the player
  useEffect(() => {
    if (!isOpen || hasLoadedFullListRef.current) return;
    hasLoadedFullListRef.current = true;
    setIsLoadingStations(true);
    fetchAllQuranRadios()
      .then((list) => {
        setStations(list);
      })
      .catch(() => {
        // Fallback curated list already loaded
      })
      .finally(() => {
        setIsLoadingStations(false);
      });
  }, [isOpen]);

  // Keep audio element volume synchronized
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const toggleFavorite = useCallback((url: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(url) ? prev.filter((item) => item !== url) : [...prev, url];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const playStation = useCallback((station: QuranRadioStation) => {
    const audio = audioRef.current;
    setCurrentStation(station);
    setHasError(false);
    setIsBuffering(true);

    try {
      localStorage.setItem(LAST_STATION_KEY, station.url);
    } catch {}

    if (!audio) return;
    if (audio.src !== station.url) {
      audio.src = station.url;
      audio.load();
    }
    audio.volume = isMuted ? 0 : volume;
    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        setIsBuffering(false);
        setHasError(false);
      })
      .catch(() => {
        setIsPlaying(false);
        setIsBuffering(false);
        setHasError(true);
      });
  }, [isMuted, volume]);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }

    playStation(currentStation);
  }, [currentStation, isPlaying, playStation]);

  const handleStopAndHide = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setIsPlaying(false);
    setIsBuffering(false);
    setHasError(false);
  }, []);

  const filteredStations = useMemo(() => {
    const normalizedQuery = normalizeArabicText(search);
    return stations.filter((station) => {
      if (activeTab === 'featured' && station.category !== 'featured') return false;
      if (activeTab === 'programs' && station.category !== 'programs') return false;
      if (activeTab === 'favorites' && !favorites.includes(station.url)) return false;

      if (!normalizedQuery) return true;
      const haystack = normalizeArabicText(`${station.name} ${station.subtitle || ''}`);
      return haystack.includes(normalizedQuery);
    });
  }, [stations, activeTab, favorites, search]);

  const stepStation = useCallback(
    (direction: 1 | -1) => {
      const pool = filteredStations.length > 0 ? filteredStations : stations;
      if (pool.length === 0) return;
      const idx = pool.findIndex((s) => s.url === currentStation.url);
      const nextIdx = idx === -1 ? 0 : (idx + direction + pool.length) % pool.length;
      playStation(pool[nextIdx]);
    },
    [filteredStations, stations, currentStation.url, playStation]
  );

  // Close modal on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  return (
    <>
      {/* Hidden persistent HTML5 Audio element so playback survives tab navigation */}
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          setHasError(false);
        }}
        onWaiting={() => setIsBuffering(true)}
        onPause={() => {
          setIsPlaying(false);
          setIsBuffering(false);
        }}
        onError={() => {
          if (isPlaying || isBuffering) {
            setHasError(true);
          }
          setIsPlaying(false);
          setIsBuffering(false);
        }}
      />

      {/* Full Quran Radio Modal / Drawer — closing keeps audio playing cleanly in background with no floating bar */}
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-sm"
            onClick={() => setIsOpen(false)}
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-2xl max-h-[90dvh] sm:max-h-[85vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-t-3xl sm:rounded-3xl border border-emerald-500/25 shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-l from-emerald-800 via-teal-800 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                    <Radio className="w-5 h-5 text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black truncate">
                      إذاعة القرآن الكريم مباشر
                    </h2>
                    <p className="text-[11px] text-emerald-100/80 truncate">
                      {stations.length} محطة وقارئ من كبار الشيوخ على مدار الساعة
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0 transition-colors"
                  aria-label="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Now Playing Deck */}
              <div className="px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700/80 shrink-0 space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => stepStation(-1)}
                    className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                    title="القارئ السابق"
                    aria-label="القارئ السابق"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center cursor-pointer active:scale-95 transition-all shrink-0"
                    aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل البث'}
                  >
                    {isBuffering ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="w-5 h-5 fill-white" />
                    ) : (
                      <Play className="w-5 h-5 fill-white mr-[-1px]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => stepStation(1)}
                    className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                    title="القارئ التالي"
                    aria-label="القارئ التالي"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>

                  <div className="min-w-0 flex-1 text-right">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                        {currentStation.name}
                      </p>
                      {currentStation.subtitle && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800 shrink-0">
                          {currentStation.subtitle}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold mt-0.5 flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      {hasError ? (
                        <span className="text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          تعذر تشغيل البث، اضغط تشغيل لإعادة المحاولة
                        </span>
                      ) : isBuffering ? (
                        <span>جاري الاتصال بالبث المباشر...</span>
                      ) : isPlaying ? (
                        <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          بث مباشر يعمل الآن
                        </span>
                      ) : (
                        <span>جاهز للتشغيل · اضغط للاستماع</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Volume row */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsMuted((prev) => !prev)}
                    className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                    aria-label={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4 text-rose-500" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setVolume(val);
                      if (val > 0 && isMuted) setIsMuted(false);
                    }}
                    className="flex-1 accent-emerald-600 cursor-pointer h-1.5"
                    aria-label="مستوى الصوت"
                  />
                  <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 w-9 text-left tabular-nums">
                    {Math.round((isMuted ? 0 : volume) * 100)}%
                  </span>
                  {(isPlaying || isBuffering) && (
                    <button
                      type="button"
                      onClick={handleStopAndHide}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-[10px] font-bold cursor-pointer shrink-0 transition-colors"
                      title="إيقاف الإذاعة تماماً"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>إيقاف</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Search & Filter Tabs */}
              <div className="px-4 sm:px-5 pt-3 pb-2 space-y-2.5 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      if (e.target.value.trim() && activeTab === 'featured') {
                        setActiveTab('all');
                      }
                    }}
                    placeholder="ابحث عن اسم الشيخ أو الإذاعة (مثال: المنشاوي، الحصري، العفاسي...)"
                    className="w-full pr-9 pl-8 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="مسح البحث"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {(
                    [
                      { id: 'featured', label: 'كبار القراء' },
                      { id: 'all', label: `كل الشيوخ (${stations.length})` },
                      { id: 'favorites', label: `المفضلة (${favorites.length})` },
                      { id: 'programs', label: 'أذكار وبرامج' }
                    ] as Array<{ id: FilterTab; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                        activeTab === tab.id
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                  {isLoadingStations && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 px-2 shrink-0">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      تحميل بقية الشيوخ...
                    </span>
                  )}
                </div>
              </div>

              {/* Scrollable Reciters Grid */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredStations.length === 0 ? (
                  <div className="col-span-full py-12 text-center text-slate-400 text-xs font-semibold">
                    {activeTab === 'favorites'
                      ? 'لا توجد إذاعات في المفضلة بعد — اضغط على النجمة بجانب أي شيخ لإضافته'
                      : 'لم يتم العثور على قارئ مطابق للبحث'}
                  </div>
                ) : (
                  filteredStations.map((station) => {
                    const isCurrent = currentStation.url === station.url;
                    const isFav = favorites.includes(station.url);
                    return (
                      <button
                        key={`${station.id}-${station.url}`}
                        type="button"
                        onClick={() => {
                          if (isCurrent && isPlaying) {
                            handleTogglePlay();
                          } else {
                            playStation(station);
                          }
                        }}
                        className={`w-full flex items-center gap-2.5 p-2.5 rounded-2xl border text-right transition-all cursor-pointer group ${
                          isCurrent
                            ? 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-500 shadow-xs'
                            : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70 hover:border-emerald-400/70 hover:bg-emerald-50/40 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            isCurrent && isPlaying
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-slate-600 group-hover:bg-emerald-600 group-hover:text-white'
                          }`}
                        >
                          {isCurrent && isBuffering ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : isCurrent && isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current mr-[-1px]" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {station.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {station.subtitle || (station.category === 'programs' ? 'إذاعة وبرامج إسلامية' : 'بث مباشر للقرآن الكريم')}
                          </p>
                        </div>

                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => toggleFavorite(station.url, e)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleFavorite(station.url, e as unknown as React.MouseEvent);
                            }
                          }}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isFav
                              ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/50'
                              : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'
                          }`}
                          title={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                          aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                        >
                          <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400' : ''}`} />
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
