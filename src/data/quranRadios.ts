export type RadioCategory = 'featured' | 'reciters' | 'programs';

export interface QuranRadioStation {
  id: number;
  name: string;
  subtitle?: string;
  url: string;
  category: RadioCategory;
}

const API_URL = 'https://www.mp3quran.net/api/v3/radios?language=ar';

function inferSubtitleFromUrl(url: string): string | undefined {
  const lower = url.toLowerCase();
  if (lower.includes('mojawwad')) return 'مجود';
  if (lower.includes('warsh')) return 'رواية ورش';
  if (lower.includes('qalon')) return 'رواية قالون';
  if (lower.includes('muallim')) return 'المصحف المعلم';
  return undefined;
}

function inferCategory(name: string, url: string): RadioCategory {
  const lowerName = name;
  const lowerUrl = url.toLowerCase();
  const programKeywords = [
    'أذكار',
    'تفسير',
    'الرقية',
    'الفتاوى',
    'صور من حياة',
    'السيرة',
    'العامة',
    'تراتيل',
    'ترجمة',
    'آيات السكينة',
    'أدعية',
    'مختصر',
    'تكبيرات',
    'المدينة',
    'الحرم'
  ];
  if (programKeywords.some((k) => lowerName.includes(k)) || lowerUrl.includes('athkar') || lowerUrl.includes('roqiah') || lowerUrl.includes('fatwa') || lowerUrl.includes('mix') || lowerUrl.includes('tarateel')) {
    return 'programs';
  }
  if (FEATURED_URLS.has(url)) {
    return 'featured';
  }
  return 'reciters';
}

// Verified curated stations from mp3quran.net / qurango.net (also serves as instant offline-safe initial list)
export const CURATED_QURAN_RADIOS: QuranRadioStation[] = [
  { id: 30, name: 'عبدالباسط عبدالصمد', subtitle: 'مجود', url: 'https://backup.qurango.net/radio/abdulbasit_abdulsamad_mojawwad', category: 'featured' },
  { id: 32, name: 'عبدالباسط عبدالصمد', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/abdulbasit_abdulsamad', category: 'featured' },
  { id: 70, name: 'محمد صديق المنشاوي', subtitle: 'مجود', url: 'https://backup.qurango.net/radio/mohammed_siddiq_alminshawi_mojawwad', category: 'featured' },
  { id: 69, name: 'محمد صديق المنشاوي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/mohammed_siddiq_alminshawi', category: 'featured' },
  { id: 74, name: 'محمود خليل الحصري', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/mahmoud_khalil_alhussary', category: 'featured' },
  { id: 75, name: 'محمود خليل الحصري', subtitle: 'مجود', url: 'https://backup.qurango.net/radio/mahmoud_khalil_alhussary_mojawwad', category: 'featured' },
  { id: 80, name: 'مصطفى إسماعيل', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/mustafa_ismail', category: 'featured' },
  { id: 78, name: 'محمود علي البنا', subtitle: 'مجود', url: 'https://backup.qurango.net/radio/mahmoud_ali__albanna_mojawwad', category: 'featured' },
  { id: 77, name: 'محمود علي البنا', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/mahmoud_ali__albanna', category: 'featured' },
  { id: 64, name: 'محمد الطبلاوي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/mohammad_altablaway', category: 'featured' },
  { id: 79, name: 'مشاري راشد العفاسي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/mishary_alafasi', category: 'featured' },
  { id: 63, name: 'ماهر المعيقلي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/maher', category: 'featured' },
  { id: 33, name: 'عبدالرحمن السديس', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/abdulrahman_alsudaes', category: 'featured' },
  { id: 18, name: 'سعود الشريم', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/saud_alshuraim', category: 'featured' },
  { id: 58, name: 'ياسر الدوسري', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/yasser_aldosari', category: 'featured' },
  { id: 53, name: 'ناصر القطامي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/nasser_alqatami', category: 'featured' },
  { id: 17, name: 'سعد الغامدي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/saad_alghamdi', category: 'featured' },
  { id: 3, name: 'أحمد العجمي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/ahmad_alajmy', category: 'featured' },
  { id: 117, name: 'خالد الجليل', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/khalid_aljileel', category: 'featured' },
  { id: 8, name: 'إدريس أبكر', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/idrees_abkr', category: 'featured' },
  { id: 2, name: 'أبو بكر الشاطري', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/shaik_abu_bakr_al_shatri', category: 'featured' },
  { id: 109078, name: 'هزاع البلوشي', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/hazza', category: 'featured' },
  { id: 36, name: 'عبدالله بصفر', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/abdullah_basfer', category: 'featured' },
  { id: 139, name: 'ماجد الزامل', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/majed_alzamel', category: 'featured' },
  { id: 108, name: 'الإذاعة العامة - متنوعة لمختلف القراء', url: 'https://backup.qurango.net/radio/mix', category: 'programs' },
  { id: 123, name: 'تراتيل قصيرة متميزة', url: 'https://backup.qurango.net/radio/tarateel', category: 'programs' },
  { id: 10906, name: 'أذكار الصباح', url: 'https://backup.qurango.net/radio/athkar_sabah', category: 'programs' },
  { id: 10907, name: 'أذكار المساء', url: 'https://backup.qurango.net/radio/athkar_masa', category: 'programs' },
  { id: 114, name: 'الرقية الشرعية', url: 'https://backup.qurango.net/radio/roqiah', category: 'programs' },
  { id: 113, name: 'الفتاوى العامة', url: 'https://backup.qurango.net/radio/fatwa', category: 'programs' },
  { id: 31, name: 'عبدالباسط عبدالصمد', subtitle: 'رواية ورش', url: 'https://backup.qurango.net/radio/abdulbasit_abdulsamad_warsh', category: 'reciters' },
  { id: 76, name: 'محمود خليل الحصري', subtitle: 'رواية ورش', url: 'https://backup.qurango.net/radio/mahmoud_khalil_alhussary_warsh', category: 'reciters' },
  { id: 91, name: 'إبراهيم الدوسري', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/ibrahim_aldosari', category: 'reciters' },
  { id: 1, name: 'إبراهيم الأخضر', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/ibrahim_alakdar', category: 'reciters' },
  { id: 6, name: 'أحمد نعينع', subtitle: 'مرتل', url: 'https://backup.qurango.net/radio/ahmad_nauina', category: 'reciters' }
];

const FEATURED_URLS = new Set(
  CURATED_QURAN_RADIOS.filter((s) => s.category === 'featured').map((s) => s.url)
);

export function normalizeArabicText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchAllQuranRadios(): Promise<QuranRadioStation[]> {
  const response = await fetch(API_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error('Failed to load radio stations');
  }
  const data = (await response.json()) as { radios?: Array<{ id: number; name: string; url: string }> };
  const apiRadios = data.radios || [];
  if (!apiRadios.length) {
    return CURATED_QURAN_RADIOS;
  }

  // Merge: keep curated featured order at top, then append remaining live stations from API
  const seenUrls = new Set<string>(CURATED_QURAN_RADIOS.map((s) => s.url));
  const merged: QuranRadioStation[] = [...CURATED_QURAN_RADIOS];

  for (const item of apiRadios) {
    if (!item?.url || !item?.name) continue;
    const cleanUrl = item.url.replace(/^http:\/\//i, 'https://').trim();
    if (seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);

    const cleanName = item.name.replace(/-+$/g, '').trim();
    const subtitle = inferSubtitleFromUrl(cleanUrl);
    merged.push({
      id: item.id,
      name: cleanName,
      subtitle,
      url: cleanUrl,
      category: inferCategory(cleanName, cleanUrl)
    });
  }

  return merged;
}
