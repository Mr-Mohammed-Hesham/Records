import React from 'react';
import type { LessonCoverImageMode, LessonLogoChoice, LessonLogoPosition, LessonSummaryData } from '../types';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  LESSON_PDF_THEMES,
  type LessonPdfPage,
} from '../utils/lessonPdf';
import defaultSummaryCoverAsset from '../assets/default-summary-cover.jpeg';

export const DESIGNED_COVER_SENTINEL = 'none';

export function getDefaultSummaryCoverUrl(): string {
  return defaultSummaryCoverAsset;
}

export function resolveSummaryCoverInfo(coverImageDataUrl?: string): {
  url: string;
  isDefault: boolean;
  isDesigned: boolean;
} {
  if (coverImageDataUrl === DESIGNED_COVER_SENTINEL) {
    return { url: '', isDefault: false, isDesigned: true };
  }
  const trimmed = (coverImageDataUrl || '').trim();
  if (
    trimmed &&
    !trimmed.includes('Cover_677be863') &&
    !trimmed.endsWith('/default-summary-cover.jpeg') &&
    trimmed !== 'default-summary-cover.jpeg'
  ) {
    return { url: trimmed, isDefault: false, isDesigned: false };
  }
  return { url: getDefaultSummaryCoverUrl(), isDefault: true, isDesigned: false };
}

interface LessonPdfPageRendererProps {
  data: LessonSummaryData;
  page: LessonPdfPage;
  totalPages: number;
  logoUrl?: string;
}

const CALLOUT_LABELS = {
  ar: {
    tip: 'نصيحة دراسية',
    warning: 'انتبه!',
    important: 'معلومة أساسية',
    exam_note: 'نقطة مهمة للامتحان',
  },
  en: {
    tip: 'Study Tip',
    warning: 'Watch Out!',
    important: 'Core Concept',
    exam_note: 'Exam Focus',
  },
};

const CALLOUT_COLORS = {
  tip: { bg: '#ecfdf5', border: '#10b981', text: '#065f46' },
  warning: { bg: '#fef2f2', border: '#ef4444', text: '#991b1b' },
  important: { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af' },
  exam_note: { bg: '#fffbeb', border: '#f59e0b', text: '#92400e' },
};

const DIFFICULTY_LABEL = {
  ar: { easy: 'سهل', medium: 'متوسط', hard: 'متقدم' },
  en: { easy: 'Easy', medium: 'Medium', hard: 'Challenging' },
};

const QUESTION_TYPE_LABEL = {
  ar: { mcq: 'اختيار من متعدد', short_answer: 'سؤال مقالي / قصير', true_false: 'صح أم خطأ' },
  en: { mcq: 'Multiple Choice', short_answer: 'Short Answer', true_false: 'True / False' },
};

export const LessonPdfPageRenderer: React.FC<LessonPdfPageRendererProps> = ({
  data,
  page,
  totalPages,
  logoUrl,
}) => {
  const theme = LESSON_PDF_THEMES[data.themeId || 'navy_gold'] || LESSON_PDF_THEMES.navy_gold;
  const isEn = data.language === 'en';
  const dir = isEn ? 'ltr' : 'rtl';
  const textAlign = isEn ? 'left' : 'right';
  const dateLabel = new Date(data.createdAt || Date.now()).toLocaleDateString(
    isEn ? 'en-GB' : 'ar-EG',
    { year: 'numeric', month: 'short', day: 'numeric' }
  );

  // Resolve workplace logo (defaults to the Honor Board's THE WAY INSTITUTE SVG)
  const logoChoice: LessonLogoChoice =
    data.showLogo === false ? 'none' : data.logoChoice || 'institute';
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  const effectiveLogoUrl: string | null = (() => {
    if (logoChoice === 'none') return null;
    if (logoChoice === 'custom') return data.customLogoDataUrl || logoUrl || null;
    if (logoChoice === 'teacher') return `${normalizedBase}teacher-logo.jpg`;
    return `${normalizedBase}the-way-institute-logo.svg`;
  })();

  const logoPositionPref: LessonLogoPosition = data.logoPosition || 'auto';
  const effectiveLogoPosition: 'right' | 'left' | 'center' =
    logoPositionPref === 'auto' ? (isEn ? 'right' : 'left') : logoPositionPref;

  const isPortraitLogo = logoChoice === 'teacher';

  const renderLogoBadge = (variant: 'cover' | 'header') => {
    if (!effectiveLogoUrl) return null;
    const isCover = variant === 'cover';
    const boxStyle: React.CSSProperties = isCover
      ? {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#ffffff',
          borderRadius: isPortraitLogo ? '14px' : '12px',
          border: `1.5px solid ${theme.isPrintClean ? theme.border : theme.accent}`,
          padding: isPortraitLogo ? '0px' : '5px 10px',
          height: isPortraitLogo ? '56px' : '52px',
          width: isPortraitLogo ? '56px' : undefined,
          minWidth: isPortraitLogo ? '56px' : '84px',
          maxWidth: isPortraitLogo ? '56px' : '168px',
          boxShadow: theme.isPrintClean ? 'none' : '0 4px 12px rgba(0,0,0,0.18)',
          overflow: 'hidden',
          flexShrink: 0,
        }
      : {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#ffffff',
          borderRadius: isPortraitLogo ? '8px' : '7px',
          border: `1px solid ${theme.border}`,
          padding: isPortraitLogo ? '0px' : '2px 6px',
          height: '32px',
          width: isPortraitLogo ? '32px' : undefined,
          minWidth: isPortraitLogo ? '32px' : '52px',
          maxWidth: isPortraitLogo ? '32px' : '116px',
          overflow: 'hidden',
          flexShrink: 0,
        };

    return (
      <div style={boxStyle}>
        <img
          src={effectiveLogoUrl}
          alt={logoChoice === 'institute' ? 'THE WAY INSTITUTE' : 'logo'}
          style={{
            width: isPortraitLogo ? '100%' : 'auto',
            height: '100%',
            maxWidth: '100%',
            objectFit: isPortraitLogo ? 'cover' : 'contain',
            display: 'block',
          }}
        />
      </div>
    );
  };

  const pageShellStyle: React.CSSProperties = {
    width: `${A4_WIDTH_PX}px`,
    height: `${A4_HEIGHT_PX}px`,
    color: theme.textPrimary,
    fontFamily: "'Cairo', 'Readex Pro', 'Tajawal', system-ui, sans-serif",
    fontFeatureSettings: '"kern" 1, "liga" 1',
    WebkitFontSmoothing: 'antialiased',
    position: 'relative',
    overflow: 'hidden',
    boxSizing: 'border-box',
    direction: dir,
    textAlign,
    letterSpacing: 'normal',
  };

  /* ---------------------------------------------------------
     COVER PAGE (Page 1)
     --------------------------------------------------------- */
  if (page.kind === 'cover') {
    const coverInfo = resolveSummaryCoverInfo(data.coverImageDataUrl);
    const coverImg = coverInfo.url;
    const isDefaultCover = coverInfo.isDefault;
    const coverMode: LessonCoverImageMode =
      data.coverImageMode || (isDefaultCover ? 'background' : 'full');

    // Mode 0: Default ornate printable cover (Cover_677be863.jpeg)
    if (isDefaultCover && coverImg) {
      const showTitleInsideFrame = coverMode !== 'full';
      const metaLine = [data.subject, data.grade, data.term].filter(Boolean).join(' • ');
      return (
        <div
          lang={isEn ? 'en' : 'ar'}
          dir={dir}
          style={{
            ...pageShellStyle,
            backgroundColor: '#ffffff',
            backgroundImage: 'none',
            padding: 0,
          }}
        >
          <img
            src={coverImg}
            alt={data.title || 'Cover'}
            loading="eager"
            decoding="sync"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              objectPosition: 'center',
              display: 'block',
            }}
          />
          {showTitleInsideFrame && (data.title || metaLine) && (
            <div
              style={{
                position: 'absolute',
                top: '44.5%',
                left: '28%',
                width: '44%',
                height: '21%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '10px 14px',
                boxSizing: 'border-box',
                backgroundColor: 'rgba(255, 255, 255, 0.88)',
                borderRadius: '6px',
                gap: '6px',
                direction: dir,
              }}
            >
              {metaLine && (
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#334155',
                    lineHeight: 1.35,
                    maxWidth: '100%',
                  }}
                >
                  {metaLine}
                </div>
              )}
              {data.title && (
                <div
                  style={{
                    fontSize: data.title.length > 48 ? '19px' : data.title.length > 28 ? '23px' : '27px',
                    fontWeight: 900,
                    color: '#0f172a',
                    lineHeight: 1.35,
                    wordBreak: 'break-word',
                    maxWidth: '100%',
                  }}
                >
                  {data.title}
                </div>
              )}
              {data.subtitle && data.title.length <= 55 && (
                <div
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 600,
                    color: '#475569',
                    lineHeight: 1.4,
                    maxWidth: '100%',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {data.subtitle}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    // Mode 1: Full-page custom cover image (designed externally in Canva/Photoshop/etc.)
    if (coverImg && coverMode === 'full') {
      return (
        <div
          lang={isEn ? 'en' : 'ar'}
          dir={dir}
          style={{
            ...pageShellStyle,
            backgroundColor: '#ffffff',
            backgroundImage: 'none',
            padding: 0,
          }}
        >
          <img
            src={coverImg}
            alt={data.title || 'Cover'}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center',
              display: 'block',
            }}
          />
        </div>
      );
    }

    const isBgCover = Boolean(coverImg && coverMode === 'background');
    const isBannerCover = Boolean(coverImg && coverMode === 'banner');
    const coverTextColor = isBgCover ? '#f8fafc' : theme.coverText;
    const coverMutedColor = isBgCover ? '#e2e8f0' : theme.coverMuted;
    const useDarkOverlayColors = isBgCover || !theme.isPrintClean;

    const stats = [
      { label: isEn ? 'Pages' : 'عدد الصفحات', value: `${totalPages}` },
      { label: isEn ? 'Chapters' : 'المحاور', value: `${data.sections?.length || 0}` },
      { label: isEn ? 'Examples' : 'أمثلة محلولة', value: `${data.workedExamples?.length || 0}` },
      { label: isEn ? 'Questions' : 'أسئلة تدريبية', value: `${data.practiceQuestions?.length || 0}` },
      { label: isEn ? 'Study Time' : 'وقت المراجعة', value: `${data.estimatedReadMinutes} ${isEn ? 'min' : 'د'}` },
    ];

    return (
      <div
        lang={isEn ? 'en' : 'ar'}
        dir={dir}
        style={{
          ...pageShellStyle,
          backgroundColor: isBgCover ? '#020617' : '#ffffff',
          backgroundImage: !isBgCover && !theme.isPrintClean ? theme.coverBg : 'none',
          color: coverTextColor,
          padding: isBannerCover ? '42px 50px 38px' : '54px 52px 46px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          border: !isBgCover && theme.isPrintClean ? `2px solid ${theme.border}` : 'none',
        }}
      >
        {/* Background cover image + contrast gradient scrim */}
        {isBgCover && (
          <>
            <img
              src={coverImg}
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center',
                zIndex: 0,
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(180deg, rgba(2,6,23,0.72) 0%, rgba(2,6,23,0.52) 45%, rgba(2,6,23,0.88) 100%)',
                zIndex: 0,
                pointerEvents: 'none',
              }}
            />
          </>
        )}

        {/* Subtle decorative corner glow (skipped on print-clean and image background covers) */}
        {!isBgCover && !theme.isPrintClean && (
          <>
            <div
              style={{
                position: 'absolute',
                top: '-120px',
                [isEn ? 'right' : 'left']: '-120px',
                width: '360px',
                height: '360px',
                borderRadius: '9999px',
                background: theme.accent,
                opacity: 0.14,
                pointerEvents: 'none',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: '-140px',
                [isEn ? 'left' : 'right']: '-100px',
                width: '320px',
                height: '320px',
                borderRadius: '9999px',
                background: theme.accent,
                opacity: 0.1,
                pointerEvents: 'none',
              }}
            />
          </>
        )}

        {/* Top Bar: Workplace Logo (Right / Left / Center / Auto) + Brand & Issue Date */}
        <div
          style={{
            borderBottom: `1px solid ${useDarkOverlayColors ? 'rgba(255,255,255,0.2)' : theme.border}`,
            paddingBottom: '18px',
            position: 'relative',
            zIndex: 1,
          }}
        >
          {effectiveLogoUrl && effectiveLogoPosition === 'center' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                {renderLogoBadge('cover')}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 900, lineHeight: 1.3 }}>
                    {data.teacherName || 'مستر محمد هشام'}
                  </div>
                  <div style={{ fontSize: '11.5px', color: coverMutedColor, fontWeight: 600 }}>
                    {isEn ? 'Comprehensive Study Summary Booklet' : 'سلسلة المذكرات والملخصات الأكاديمية الشاملة'}
                  </div>
                </div>
                <div
                  style={{
                    padding: '5px 13px',
                    borderRadius: '9999px',
                    fontSize: '11px',
                    fontWeight: 800,
                    backgroundColor: useDarkOverlayColors ? 'rgba(255,255,255,0.14)' : '#f1f5f9',
                    border: `1px solid ${useDarkOverlayColors ? 'rgba(255,255,255,0.26)' : theme.border}`,
                    color: useDarkOverlayColors ? '#fef3c7' : theme.primary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {dateLabel}
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
                direction: 'ltr', // Guarantee physical left/right placement regardless of text language
              }}
            >
              {effectiveLogoUrl && effectiveLogoPosition === 'left' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
                  {renderLogoBadge('cover')}
                </div>
              )}

              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  direction: dir,
                  textAlign,
                }}
              >
                <div>
                  <div style={{ fontSize: '17px', fontWeight: 900, lineHeight: 1.3 }}>
                    {data.teacherName || 'مستر محمد هشام'}
                  </div>
                  <div style={{ fontSize: '12px', color: coverMutedColor, fontWeight: 600 }}>
                    {isEn ? 'Comprehensive Study Summary Booklet' : 'سلسلة المذكرات والملخصات الأكاديمية الشاملة'}
                  </div>
                </div>

                <div
                  style={{
                    padding: '6px 14px',
                    borderRadius: '9999px',
                    fontSize: '11px',
                    fontWeight: 800,
                    backgroundColor: useDarkOverlayColors ? 'rgba(255,255,255,0.14)' : '#f1f5f9',
                    border: `1px solid ${useDarkOverlayColors ? 'rgba(255,255,255,0.26)' : theme.border}`,
                    color: useDarkOverlayColors ? '#fef3c7' : theme.primary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {dateLabel}
                </div>
              </div>

              {effectiveLogoUrl && effectiveLogoPosition === 'right' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
                  {renderLogoBadge('cover')}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center Hero */}
        <div style={{ position: 'relative', zIndex: 1, marginTop: isBannerCover ? '14px' : '20px', marginBottom: isBannerCover ? '14px' : '20px' }}>
          {isBannerCover && (
            <div
              style={{
                width: '100%',
                height: '250px',
                borderRadius: '20px',
                overflow: 'hidden',
                marginBottom: '20px',
                border: `2px solid ${theme.isPrintClean ? theme.border : 'rgba(255,255,255,0.22)'}`,
                boxShadow: theme.isPrintClean ? 'none' : '0 14px 28px rgba(0,0,0,0.28)',
                backgroundColor: '#ffffff',
              }}
            >
              <img
                src={coverImg}
                alt={data.title || 'Cover'}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center',
                  display: 'block',
                }}
              />
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: isBannerCover ? '14px' : '20px' }}>
            {[data.subject, data.grade, data.term].filter(Boolean).map((chip, idx) => (
              <span
                key={idx}
                style={{
                  display: 'inline-block',
                  padding: '6px 14px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: 800,
                  backgroundColor: useDarkOverlayColors ? theme.accent : '#f1f5f9',
                  color: useDarkOverlayColors ? '#0f172a' : theme.primary,
                  border: useDarkOverlayColors ? 'none' : `1px solid ${theme.border}`,
                }}
              >
                {chip}
              </span>
            ))}
          </div>

          <div
            style={{
              width: '72px',
              height: '6px',
              borderRadius: '9999px',
              backgroundColor: theme.accent,
              marginBottom: isBannerCover ? '14px' : '22px',
            }}
          />

          <h1
            style={{
              fontSize: isBannerCover ? '34px' : '42px',
              fontWeight: 900,
              lineHeight: 1.32,
              margin: isBannerCover ? '0 0 10px 0' : '0 0 16px 0',
              // Never apply negative letter-spacing to connected Arabic script (breaks ligatures in PDF capture)
              letterSpacing: isEn ? '-0.01em' : 'normal',
            }}
          >
            {data.title}
          </h1>

          <p
            style={{
              fontSize: isBannerCover ? '15.5px' : '18px',
              fontWeight: 600,
              lineHeight: 1.65,
              color: coverMutedColor,
              margin: isBannerCover ? '0 0 18px 0' : '0 0 28px 0',
            }}
          >
            {data.subtitle}
          </p>

          {/* Learning Objectives Card on Cover */}
          {data.objectives?.length > 0 && (
            <div
              style={{
                backgroundColor: useDarkOverlayColors ? 'rgba(15,23,42,0.52)' : '#f8fafc',
                border: `1px solid ${useDarkOverlayColors ? 'rgba(255,255,255,0.2)' : theme.border}`,
                borderRadius: '18px',
                padding: isBannerCover ? '16px 20px' : '22px 24px',
              }}
            >
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 900,
                  color: useDarkOverlayColors ? '#fde68a' : theme.primary,
                  marginBottom: isBannerCover ? '9px' : '12px',
                }}
              >
                {isEn ? 'By the end of this summary, you will be able to:' : 'أهداف التعلم التي يغطيها هذا الملخص:'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: isBannerCover ? '7px' : '9px' }}>
                {data.objectives.slice(0, isBannerCover ? 4 : 5).map((obj, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: isBannerCover ? '12.5px' : '13px', lineHeight: 1.55 }}>
                    <span
                      style={{
                        width: '20px',
                        height: '20px',
                        borderRadius: '9999px',
                        backgroundColor: theme.accent,
                        color: useDarkOverlayColors ? '#0f172a' : '#ffffff',
                        fontSize: '11px',
                        fontWeight: 900,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: '2px',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span style={{ color: coverTextColor }}>{obj}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Stats Strip + Footer */}
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              gap: '10px',
              marginBottom: isBannerCover ? '16px' : '22px',
            }}
          >
            {stats.map((s, idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: useDarkOverlayColors ? 'rgba(15,23,42,0.52)' : '#f8fafc',
                  border: `1px solid ${useDarkOverlayColors ? 'rgba(255,255,255,0.2)' : theme.border}`,
                  borderRadius: '14px',
                  padding: '12px 8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '20px', fontWeight: 900, color: useDarkOverlayColors ? '#fbbf24' : theme.primary }}>
                  {s.value}
                </div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: coverMutedColor, marginTop: '2px' }}>
                  {s.label}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: '14px',
              borderTop: `1px solid ${useDarkOverlayColors ? 'rgba(255,255,255,0.2)' : theme.border}`,
              fontSize: '11px',
              color: coverMutedColor,
              fontWeight: 700,
            }}
          >
            <span>
              {isEn ? 'Prepared for students • Ready for printing & revision' : 'إعداد ومراجعة تعليمية شاملة • جاهز للطباعة والمذاكرة'}
            </span>
            <span>{data.teacherName || 'مستر محمد هشام'}</span>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------
     SHARED RUNNING HEADER & FOOTER FOR ALL INNER PAGES
     --------------------------------------------------------- */
  const renderInnerFrame = (children: React.ReactNode) => {
    const headerHeight = effectiveLogoUrl ? 42 : 32;
    const contentTop = effectiveLogoUrl ? 72 : 64;
    const shortTitle = data.title.length > (effectiveLogoUrl && effectiveLogoPosition === 'center' ? 32 : 44)
      ? `${data.title.slice(0, effectiveLogoUrl && effectiveLogoPosition === 'center' ? 32 : 44)}...`
      : data.title;
    const metaLabel = [data.subject, data.grade].filter(Boolean).join(' • ');

    return (
      <div
        lang={isEn ? 'en' : 'ar'}
        dir={dir}
        style={{ ...pageShellStyle, backgroundColor: '#ffffff', backgroundImage: 'none' }}
      >
        {/* Top accent stripe */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '6px',
            background: theme.isPrintClean
              ? theme.primary
              : `linear-gradient(90deg, ${theme.primary}, ${theme.accent})`,
          }}
        />

        {/* Running Header */}
        <div
          style={{
            position: 'absolute',
            top: '14px',
            left: '44px',
            right: '44px',
            height: `${headerHeight}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            borderBottom: `1px solid ${theme.border}`,
            paddingBottom: '6px',
            fontSize: '10.5px',
            fontWeight: 700,
            color: '#64748b',
            direction: effectiveLogoUrl ? 'ltr' : dir,
          }}
        >
          {effectiveLogoUrl && effectiveLogoPosition === 'center' ? (
            <>
              <span
                style={{
                  flex: 1,
                  color: isEn ? theme.primary : '#64748b',
                  fontWeight: isEn ? 800 : 700,
                  textAlign: 'left',
                  direction: isEn ? 'ltr' : 'rtl',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                }}
              >
                {isEn ? shortTitle : metaLabel}
              </span>
              {renderLogoBadge('header')}
              <span
                style={{
                  flex: 1,
                  color: isEn ? '#64748b' : theme.primary,
                  fontWeight: isEn ? 700 : 800,
                  textAlign: 'right',
                  direction: isEn ? 'ltr' : 'rtl',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                }}
              >
                {isEn ? metaLabel : shortTitle}
              </span>
            </>
          ) : effectiveLogoUrl ? (
            <>
              {effectiveLogoPosition === 'left' && renderLogoBadge('header')}
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  direction: dir,
                  textAlign,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    color: theme.primary,
                    fontWeight: 800,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {shortTitle}
                </span>
                <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{metaLabel}</span>
              </div>
              {effectiveLogoPosition === 'right' && renderLogoBadge('header')}
            </>
          ) : (
            <>
              <span style={{ color: theme.primary, fontWeight: 800 }}>{shortTitle}</span>
              <span>{metaLabel}</span>
            </>
          )}
        </div>

        {/* Main Content Area */}
        <div
          style={{
            position: 'absolute',
            top: `${contentTop}px`,
            bottom: '54px',
            left: '44px',
            right: '44px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {children}
        </div>

      {/* Running Footer */}
      <div
        style={{
          position: 'absolute',
          bottom: '18px',
          left: '44px',
          right: '44px',
          height: '28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: `1px solid ${theme.border}`,
          paddingTop: '6px',
          fontSize: '10.5px',
          fontWeight: 700,
          color: '#64748b',
        }}
      >
        <span>{data.teacherName || 'مستر محمد هشام'}</span>
        <span
          style={{
            padding: '2px 10px',
            borderRadius: '9999px',
            backgroundColor: theme.accentSoft,
            color: theme.primaryDark,
            fontWeight: 900,
            fontSize: '10.5px',
          }}
        >
          {isEn ? `Page ${page.pageNumber} of ${totalPages}` : `صفحة ${page.pageNumber} من ${totalPages}`}
        </span>
      </div>
    </div>
    );
  };

  /* ---------------------------------------------------------
     TOC & BIG PICTURE ROADMAP (Page 2)
     --------------------------------------------------------- */
  if (page.kind === 'toc') {
    return renderInnerFrame(
      <>
        <div
          style={{
            backgroundColor: theme.surfaceSoft,
            borderTop: `1.5px solid ${theme.border}`,
            borderBottom: `1.5px solid ${theme.border}`,
            borderLeft: isEn ? `6px solid ${theme.accent}` : `1.5px solid ${theme.border}`,
            borderRight: isEn ? `1.5px solid ${theme.border}` : `6px solid ${theme.accent}`,
            borderRadius: '16px',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 900, color: theme.accent, marginBottom: '4px' }}>
            {isEn ? 'OVERVIEW & BIG PICTURE' : 'نظرة شاملة على الدرس'}
          </div>
          <h2 style={{ fontSize: '22px', fontWeight: 900, color: theme.primary, margin: '0 0 8px 0' }}>
            {isEn ? 'Table of Contents & Study Roadmap' : 'فهرس المحتويات وخريطة المذاكرة'}
          </h2>
          <p style={{ fontSize: '13px', lineHeight: 1.75, color: '#334155', margin: 0 }}>
            {data.executiveSummary}
          </p>
        </div>

        {/* TOC List */}
        <div
          style={{
            border: `1px solid ${theme.border}`,
            borderRadius: '14px',
            padding: '14px 18px',
            backgroundColor: '#ffffff',
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 900, color: theme.primary, marginBottom: '10px' }}>
            {isEn ? 'Contents Guide' : 'محتويات المذكرة وأرقام الصفحات'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {page.tocItems.map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  backgroundColor: idx % 2 === 0 ? '#f8fafc' : '#ffffff',
                  fontSize: '12.5px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: '#1e293b' }}>
                  {item.badge && (
                    <span
                      style={{
                        fontSize: '9.5px',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '6px',
                        backgroundColor: theme.accentSoft,
                        color: theme.primaryDark,
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                  <span>{item.label}</span>
                </div>
                <span
                  style={{
                    fontWeight: 900,
                    color: theme.primary,
                    minWidth: '28px',
                    textAlign: 'center',
                    fontFamily: 'monospace',
                    fontSize: '12px',
                  }}
                >
                  {item.pageNumber}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Concept Pillars Grid */}
        {data.conceptPillars?.length > 0 && (
          <div>
            <div style={{ fontSize: '13px', fontWeight: 900, color: theme.primary, marginBottom: '8px' }}>
              {isEn ? 'Core Concept Pillars' : 'الركائز الأساسية للدرس'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
              {data.conceptPillars.slice(0, 4).map((p, idx) => (
                <div
                  key={idx}
                  style={{
                    border: `1px solid ${theme.border}`,
                    borderRadius: '12px',
                    padding: '12px 14px',
                    backgroundColor: theme.surfaceSoft,
                  }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 900, color: theme.primary, marginBottom: '4px' }}>
                    {idx + 1}. {p.title}
                  </div>
                  <div style={{ fontSize: '11.5px', lineHeight: 1.6, color: '#475569' }}>
                    {p.summary}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Prerequisites */}
        {data.prerequisites && data.prerequisites.length > 0 && (
          <div
            style={{
              backgroundColor: '#fffbeb',
              border: '1px solid #fcd34d',
              borderRadius: '12px',
              padding: '12px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 900, color: '#92400e', marginBottom: '6px' }}>
              {isEn ? 'Quick Prerequisites to Recall:' : 'متطلبات سابقة يُستحسن تذكّرها قبل المذاكرة:'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {data.prerequisites.map((pre, idx) => (
                <span
                  key={idx}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#78350f',
                    backgroundColor: '#fef3c7',
                    padding: '4px 10px',
                    borderRadius: '8px',
                  }}
                >
                  • {pre}
                </span>
              ))}
            </div>
          </div>
        )}
      </>
    );
  }

  /* ---------------------------------------------------------
     LESSON CHAPTER / SECTION PAGE
     --------------------------------------------------------- */
  if (page.kind === 'section') {
    const sec = page.section;
    const calloutTheme = sec.callout ? CALLOUT_COLORS[sec.callout.type] || CALLOUT_COLORS.important : null;
    const calloutLabel = sec.callout
      ? (CALLOUT_LABELS[isEn ? 'en' : 'ar'] as Record<string, string>)[sec.callout.type] || ''
      : '';

    return renderInnerFrame(
      <>
        {/* Chapter Header Band */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            backgroundColor: theme.isPrintClean ? '#f1f5f9' : theme.primary,
            color: theme.isPrintClean ? theme.primary : '#ffffff',
            borderRadius: '14px',
            padding: '14px 18px',
            border: theme.isPrintClean ? `1.5px solid ${theme.primary}` : 'none',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              backgroundColor: theme.isPrintClean ? theme.primary : theme.accent,
              color: theme.isPrintClean ? '#ffffff' : '#0f172a',
              fontSize: '19px',
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {sec.number}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '10.5px', fontWeight: 700, opacity: 0.82 }}>
              {page.isContinuation
                ? isEn
                  ? `Chapter ${sec.number} (Continued • Part ${page.partIndex}/${page.totalParts})`
                  : `المحور ${sec.number} (تابع • جزء ${page.partIndex} من ${page.totalParts})`
                : isEn
                  ? `Chapter ${sec.number}`
                  : `المحور ${sec.number}`}
            </div>
            <h2 style={{ fontSize: '19px', fontWeight: 900, margin: '2px 0 0 0', lineHeight: 1.3 }}>
              {sec.title}
            </h2>
          </div>
        </div>

        {/* Core Idea */}
        {sec.coreIdea && (
          <div
            style={{
              backgroundColor: theme.accentSoft,
              borderRadius: '11px',
              padding: '11px 15px',
              [isEn ? 'borderLeft' : 'borderRight']: `4px solid ${theme.accent}`,
              fontSize: '12.5px',
              fontWeight: 800,
              color: theme.primaryDark,
              lineHeight: 1.65,
            }}
          >
            {isEn ? 'Core Idea: ' : 'الفكرة الجوهرية: '}
            {sec.coreIdea}
          </div>
        )}

        {/* Detailed Paragraphs */}
        {sec.paragraphs?.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {sec.paragraphs.map((para, idx) => (
              <p
                key={idx}
                style={{
                  fontSize: '13px',
                  lineHeight: 1.9,
                  color: '#1e293b',
                  margin: 0,
                  textAlign: isEn ? 'left' : 'right',
                }}
              >
                {para}
              </p>
            ))}
          </div>
        )}

        {/* Key Points */}
        {sec.keyPoints?.length > 0 && (
          <div
            style={{
              border: `1px solid ${theme.border}`,
              borderRadius: '12px',
              padding: '13px 16px',
              backgroundColor: theme.surfaceSoft,
            }}
          >
            <div style={{ fontSize: '12.5px', fontWeight: 900, color: theme.primary, marginBottom: '8px' }}>
              {isEn ? 'Key Takeaways' : 'أهم النقاط المستفادة'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {sec.keyPoints.map((kp, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '9px', fontSize: '12.3px', lineHeight: 1.65, color: '#1e293b' }}>
                  <span
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '9999px',
                      backgroundColor: theme.accent,
                      marginTop: '8px',
                      flexShrink: 0,
                    }}
                  />
                  <span>{kp}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Definitions Glossary */}
        {sec.definitions && sec.definitions.length > 0 && (
          <div>
            <div style={{ fontSize: '12.5px', fontWeight: 900, color: theme.primary, marginBottom: '8px' }}>
              {isEn ? 'Key Terms & Definitions' : 'المصطلحات والتعريفات الأساسية'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
              {sec.definitions.map((def, idx) => (
                <div
                  key={idx}
                  style={{
                    border: `1px solid ${theme.border}`,
                    borderRadius: '11px',
                    padding: '10px 12px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 900, color: theme.primary, marginBottom: '4px' }}>
                    {def.term}
                  </div>
                  <div style={{ fontSize: '11.5px', lineHeight: 1.6, color: '#334155' }}>
                    {def.definition}
                  </div>
                  {def.example && (
                    <div style={{ fontSize: '10.8px', color: '#64748b', marginTop: '5px', fontWeight: 600 }}>
                      {isEn ? 'Ex: ' : 'مثال: '}
                      {def.example}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Callout Box */}
        {sec.callout && calloutTheme && (
          <div
            style={{
              backgroundColor: calloutTheme.bg,
              borderTop: `1px solid ${calloutTheme.border}`,
              borderBottom: `1px solid ${calloutTheme.border}`,
              borderLeft: isEn ? `5px solid ${calloutTheme.border}` : `1px solid ${calloutTheme.border}`,
              borderRight: isEn ? `1px solid ${calloutTheme.border}` : `5px solid ${calloutTheme.border}`,
              borderRadius: '11px',
              padding: '12px 15px',
              marginTop: 'auto',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: calloutTheme.text, marginBottom: '3px' }}>
              {calloutLabel} — {sec.callout.title}
            </div>
            <div style={{ fontSize: '12px', lineHeight: 1.65, color: '#1e293b' }}>
              {sec.callout.body}
            </div>
          </div>
        )}
      </>
    );
  }

  /* ---------------------------------------------------------
     FORMULAS & RULES SHEET
     --------------------------------------------------------- */
  if (page.kind === 'formulas') {
    return renderInnerFrame(
      <>
        <div
          style={{
            borderBottom: `2px solid ${theme.accent}`,
            paddingBottom: '10px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 900, color: theme.accent }}>
            {isEn ? 'REFERENCE SHEET' : 'ورقة مرجعية سريعة'}
            {page.totalChunks > 1 ? ` (${page.chunkIndex + 1}/${page.totalChunks})` : ''}
          </div>
          <h2 style={{ fontSize: '21px', fontWeight: 900, color: theme.primary, margin: '2px 0 0 0' }}>
            {isEn ? 'Key Laws, Rules & Formulas' : 'أهم القوانين والقواعد والصيغ الأساسية'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {page.formulas.map((f, idx) => (
            <div
              key={idx}
              style={{
                border: `1.5px solid ${theme.border}`,
                borderRadius: '14px',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
              }}
            >
              <div
                style={{
                  backgroundColor: theme.surfaceSoft,
                  padding: '10px 16px',
                  borderBottom: `1px solid ${theme.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: '13.5px', fontWeight: 900, color: theme.primary }}>{f.name}</span>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '2px 9px',
                    borderRadius: '9999px',
                    backgroundColor: theme.accentSoft,
                    color: theme.primaryDark,
                  }}
                >
                  {isEn ? `Rule ${page.chunkIndex * 4 + idx + 1}` : `قاعدة ${page.chunkIndex * 4 + idx + 1}`}
                </span>
              </div>
              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div
                  dir="ltr"
                  style={{
                    backgroundColor: theme.isPrintClean ? '#f8fafc' : theme.primary,
                    color: theme.isPrintClean ? theme.primaryDark : '#fef3c7',
                    border: theme.isPrintClean ? `1px solid ${theme.primary}` : 'none',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    fontSize: '16px',
                    fontWeight: 800,
                    textAlign: 'center',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                >
                  {f.expression}
                </div>
                {f.variables && (
                  <div style={{ fontSize: '11.5px', lineHeight: 1.6, color: '#334155' }}>
                    <strong style={{ color: theme.primary }}>{isEn ? 'Variables / Elements: ' : 'دلالة الرموز والعناصر: '}</strong>
                    {f.variables}
                  </div>
                )}
                <div style={{ fontSize: '11.8px', lineHeight: 1.6, color: '#1e293b' }}>
                  <strong style={{ color: theme.primary }}>{isEn ? 'When to use: ' : 'متى يُستخدم: '}</strong>
                  {f.whenToUse}
                </div>
                {f.tip && (
                  <div
                    style={{
                      fontSize: '11.2px',
                      color: '#92400e',
                      backgroundColor: '#fffbeb',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      fontWeight: 700,
                    }}
                  >
                    {isEn ? 'Tip: ' : 'ملاحظة مهمة: '}
                    {f.tip}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  /* ---------------------------------------------------------
     COMPARISON TABLES
     --------------------------------------------------------- */
  if (page.kind === 'tables') {
    return renderInnerFrame(
      <>
        <div style={{ borderBottom: `2px solid ${theme.accent}`, paddingBottom: '10px' }}>
          <div style={{ fontSize: '11px', fontWeight: 900, color: theme.accent }}>
            {isEn ? 'VISUAL ORGANIZER' : 'التلخيص البصري المنظّم'}
          </div>
          <h2 style={{ fontSize: '21px', fontWeight: 900, color: theme.primary, margin: '2px 0 0 0' }}>
            {isEn ? 'Comparison & Classification Tables' : 'جداول المقارنات والتصنيف'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
          {page.tables.map((tbl, tIdx) => (
            <div key={tIdx} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 900, color: theme.primary, margin: 0 }}>
                  {tbl.title}
                </h3>
                {tbl.description && (
                  <p style={{ fontSize: '12px', color: '#475569', margin: '3px 0 0 0', lineHeight: 1.55 }}>
                    {tbl.description}
                  </p>
                )}
              </div>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '11.8px',
                  border: `1.5px solid ${theme.border}`,
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: theme.isPrintClean ? '#f1f5f9' : theme.primary,
                      color: theme.isPrintClean ? theme.primaryDark : '#ffffff',
                    }}
                  >
                    {tbl.headers.map((h, hIdx) => (
                      <th
                        key={hIdx}
                        style={{
                          padding: '10px 11px',
                          fontWeight: 900,
                          border: `1px solid ${theme.border}`,
                          textAlign,
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tbl.rows.map((row, rIdx) => (
                    <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#ffffff' : theme.surfaceSoft }}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          style={{
                            padding: '9px 11px',
                            border: `1px solid ${theme.border}`,
                            fontWeight: cIdx === 0 ? 800 : 500,
                            color: cIdx === 0 ? theme.primary : '#1e293b',
                            lineHeight: 1.6,
                            verticalAlign: 'top',
                          }}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </>
    );
  }

  /* ---------------------------------------------------------
     WORKED EXAMPLES (2 per page)
     --------------------------------------------------------- */
  if (page.kind === 'examples') {
    return renderInnerFrame(
      <>
        <div style={{ borderBottom: `2px solid ${theme.accent}`, paddingBottom: '10px' }}>
          <div style={{ fontSize: '11px', fontWeight: 900, color: theme.accent }}>
            {isEn ? 'GUIDED PRACTICE' : 'التطبيق العملي بالخطوات'}
            {page.totalChunks > 1 ? ` (${page.chunkIndex + 1}/${page.totalChunks})` : ''}
          </div>
          <h2 style={{ fontSize: '21px', fontWeight: 900, color: theme.primary, margin: '2px 0 0 0' }}>
            {isEn ? 'Step-by-Step Worked Examples' : 'أمثلة ومسائل محلولة بالخطوات النموذجية'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {page.examples.map((ex, idx) => (
            <div
              key={idx}
              style={{
                border: `1.5px solid ${theme.border}`,
                borderRadius: '14px',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
              }}
            >
              <div
                style={{
                  backgroundColor: theme.isPrintClean ? '#f1f5f9' : theme.primary,
                  color: theme.isPrintClean ? theme.primaryDark : '#ffffff',
                  padding: '9px 15px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 900 }}>
                  {isEn ? `Example ${ex.number}: ${ex.title}` : `مثال (${ex.number}): ${ex.title}`}
                </span>
              </div>

              <div style={{ padding: '13px 15px', display: 'flex', flexDirection: 'column', gap: '9px' }}>
                <div
                  style={{
                    fontSize: '12.3px',
                    fontWeight: 700,
                    lineHeight: 1.65,
                    color: '#0f172a',
                    backgroundColor: theme.surfaceSoft,
                    padding: '9px 12px',
                    borderRadius: '9px',
                    border: `1px solid ${theme.border}`,
                  }}
                >
                  {ex.problem}
                </div>

                {(ex.given || ex.required) && (
                  <div style={{ display: 'grid', gridTemplateColumns: ex.given && ex.required ? '1fr 1fr' : '1fr', gap: '8px' }}>
                    {ex.given && (
                      <div style={{ fontSize: '11.2px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '6px 10px', borderRadius: '8px', color: '#1e3a8a' }}>
                        <strong>{isEn ? 'Given: ' : 'المعطيات: '}</strong>
                        {ex.given}
                      </div>
                    )}
                    {ex.required && (
                      <div style={{ fontSize: '11.2px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', padding: '6px 10px', borderRadius: '8px', color: '#92400e' }}>
                        <strong>{isEn ? 'Find: ' : 'المطلوب: '}</strong>
                        {ex.required}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div style={{ fontSize: '11.5px', fontWeight: 900, color: theme.primary, marginBottom: '5px' }}>
                    {isEn ? 'Solution Steps:' : 'خطوات الحل:'}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {ex.steps.map((step, sIdx) => (
                      <div key={sIdx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '11.8px', lineHeight: 1.6, color: '#1e293b' }}>
                        <span
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '9999px',
                            backgroundColor: theme.accentSoft,
                            color: theme.primaryDark,
                            fontSize: '10px',
                            fontWeight: 900,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            marginTop: '2px',
                          }}
                        >
                          {sIdx + 1}
                        </span>
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #6ee7b7',
                    borderRadius: '9px',
                    padding: '8px 12px',
                    fontSize: '12px',
                    fontWeight: 900,
                    color: '#065f46',
                  }}
                >
                  {isEn ? 'Final Answer: ' : 'الناتج النهائي: '}
                  {ex.finalAnswer}
                </div>

                {ex.ideaNote && (
                  <div style={{ fontSize: '11px', color: '#475569', fontWeight: 700 }}>
                    {isEn ? 'Key Insight: ' : 'فكرة الحل: '}
                    {ex.ideaNote}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  /* ---------------------------------------------------------
     PRACTICE QUESTIONS BANK (4 per page)
     --------------------------------------------------------- */
  if (page.kind === 'questions') {
    const arLetters = ['أ', 'ب', 'ج', 'د'];
    const enLetters = ['A', 'B', 'C', 'D'];
    return renderInnerFrame(
      <>
        <div style={{ borderBottom: `2px solid ${theme.accent}`, paddingBottom: '10px' }}>
          <div style={{ fontSize: '11px', fontWeight: 900, color: theme.accent }}>
            {isEn ? 'SELF-TEST & EXAM PREP' : 'اختبر فهمك'}
            {page.totalChunks > 1 ? ` (${page.chunkIndex + 1}/${page.totalChunks})` : ''}
          </div>
          <h2 style={{ fontSize: '21px', fontWeight: 900, color: theme.primary, margin: '2px 0 0 0' }}>
            {isEn ? 'Exam-Style Practice Questions' : 'بنك أسئلة تدريبية شاملة على الدرس'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {page.questions.map((q, idx) => (
            <div
              key={idx}
              style={{
                border: `1px solid ${theme.border}`,
                borderRadius: '13px',
                padding: '13px 15px',
                backgroundColor: '#ffffff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '7px' }}>
                <span style={{ fontSize: '12px', fontWeight: 900, color: theme.primary }}>
                  {isEn ? `Question ${q.number}` : `السؤال (${q.number})`}
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <span
                    style={{
                      fontSize: '9.5px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '6px',
                      backgroundColor: '#f1f5f9',
                      color: '#334155',
                    }}
                  >
                    {(QUESTION_TYPE_LABEL[isEn ? 'en' : 'ar'] as Record<string, string>)[q.type] || q.type}
                  </span>
                  <span
                    style={{
                      fontSize: '9.5px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '6px',
                      backgroundColor:
                        q.difficulty === 'hard' ? '#fee2e2' : q.difficulty === 'medium' ? '#fef3c7' : '#d1fae5',
                      color:
                        q.difficulty === 'hard' ? '#991b1b' : q.difficulty === 'medium' ? '#92400e' : '#065f46',
                    }}
                  >
                    {(DIFFICULTY_LABEL[isEn ? 'en' : 'ar'] as Record<string, string>)[q.difficulty] || q.difficulty}
                  </span>
                </div>
              </div>

              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0f172a', lineHeight: 1.65, marginBottom: '9px' }}>
                {q.question}
              </div>

              {q.type === 'mcq' && q.options && q.options.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '7px' }}>
                  {q.options.slice(0, 4).map((opt, oIdx) => (
                    <div
                      key={oIdx}
                      style={{
                        border: `1px solid ${theme.border}`,
                        borderRadius: '8px',
                        padding: '7px 10px',
                        fontSize: '11.5px',
                        backgroundColor: theme.surfaceSoft,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '7px',
                      }}
                    >
                      <span
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '9999px',
                          border: `1.5px solid ${theme.primary}`,
                          color: theme.primary,
                          fontSize: '10px',
                          fontWeight: 900,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {isEn ? enLetters[oIdx] : arLetters[oIdx]}
                      </span>
                      <span style={{ color: '#1e293b', fontWeight: 600 }}>{opt}</span>
                    </div>
                  ))}
                </div>
              )}

              {q.type === 'true_false' && (
                <div style={{ display: 'flex', gap: '12px', fontSize: '12px', fontWeight: 800, color: '#334155' }}>
                  <span style={{ border: `1px solid ${theme.border}`, padding: '5px 18px', borderRadius: '8px' }}>
                    {isEn ? '☐ True' : '☐ صح'}
                  </span>
                  <span style={{ border: `1px solid ${theme.border}`, padding: '5px 18px', borderRadius: '8px' }}>
                    {isEn ? '☐ False' : '☐ خطأ'}
                  </span>
                </div>
              )}

              {q.type === 'short_answer' && (
                <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ borderBottom: `1px dashed ${theme.border}`, height: '14px' }} />
                  <div style={{ borderBottom: `1px dashed ${theme.border}`, height: '14px' }} />
                </div>
              )}
            </div>
          ))}
        </div>
      </>
    );
  }

  /* ---------------------------------------------------------
     MODEL ANSWER KEY (6 per page)
     --------------------------------------------------------- */
  if (page.kind === 'answers') {
    return renderInnerFrame(
      <>
        <div style={{ borderBottom: `2px solid ${theme.accent}`, paddingBottom: '10px' }}>
          <div style={{ fontSize: '11px', fontWeight: 900, color: theme.accent }}>
            {isEn ? 'ANSWER KEY & RATIONALE' : 'دليل الحلول النموذجية'}
            {page.totalChunks > 1 ? ` (${page.chunkIndex + 1}/${page.totalChunks})` : ''}
          </div>
          <h2 style={{ fontSize: '21px', fontWeight: 900, color: theme.primary, margin: '2px 0 0 0' }}>
            {isEn ? 'Model Answers & Explanations' : 'نموذج الإجابة النموذجي والشرح المختصر'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {page.questions.map((q, idx) => (
            <div
              key={idx}
              style={{
                borderTop: `1px solid ${theme.border}`,
                borderBottom: `1px solid ${theme.border}`,
                borderLeft: isEn ? `4px solid #10b981` : `1px solid ${theme.border}`,
                borderRight: isEn ? `1px solid ${theme.border}` : `4px solid #10b981`,
                borderRadius: '11px',
                padding: '10px 14px',
                backgroundColor: theme.surfaceSoft,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '3px' }}>
                <span style={{ fontSize: '12px', fontWeight: 900, color: theme.primary }}>
                  {isEn ? `Q${q.number}:` : `س${q.number}:`}
                </span>
                <span
                  dir={/^[A-Za-z0-9\s.,+\-*/=÷×²³⁻⁰¹⁴⁵⁶⁷⁸⁹√()ΩμλΔπ%]+$/.test(String(q.correctAnswer || '').trim()) ? 'ltr' : dir}
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 900,
                    color: '#065f46',
                    backgroundColor: '#d1fae5',
                    padding: '2px 10px',
                    borderRadius: '6px',
                    unicodeBidi: 'isolate',
                  }}
                >
                  {q.correctAnswer}
                </span>
              </div>
              <div style={{ fontSize: '11.5px', lineHeight: 1.6, color: '#334155' }}>
                {q.explanation}
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  /* ---------------------------------------------------------
     FINAL PAGE: REVISION CHEAT SHEET & COMMON MISTAKES
     --------------------------------------------------------- */
  return renderInnerFrame(
    <>
      <div
        style={{
          backgroundColor: theme.isPrintClean ? '#f1f5f9' : theme.primary,
          color: theme.isPrintClean ? theme.primaryDark : '#ffffff',
          borderRadius: '14px',
          padding: '14px 18px',
          border: theme.isPrintClean ? `1.5px solid ${theme.primary}` : 'none',
        }}
      >
        <div style={{ fontSize: '10.5px', fontWeight: 800, color: theme.isPrintClean ? theme.accent : '#fde68a' }}>
          {isEn ? 'FINAL TEAR-OUT SHEET' : 'الورقة الختامية السريعة'}
        </div>
        <h2 style={{ fontSize: '20px', fontWeight: 900, margin: '2px 0 0 0' }}>
          {isEn ? 'Exam-Night Cheat Sheet & Common Mistakes' : 'مراجعة ليلة الامتحان والأخطاء الشائعة'}
        </h2>
      </div>

      {/* Common Mistakes */}
      {data.commonMistakes?.length > 0 && (
        <div>
          <div style={{ fontSize: '13px', fontWeight: 900, color: '#991b1b', marginBottom: '7px' }}>
            {isEn ? 'Common Mistakes to Avoid' : 'أخطاء شائعة يجب تجنبها'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {data.commonMistakes.slice(0, 6).map((m, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                  fontSize: '11.2px',
                  lineHeight: 1.5,
                }}
              >
                <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '7px 10px', color: '#991b1b' }}>
                  <strong>{isEn ? '✕ Mistake: ' : '✕ خطأ: '}</strong>
                  {m.mistake}
                </div>
                <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '7px 10px', color: '#065f46' }}>
                  <strong>{isEn ? '✓ Right Way: ' : '✓ الصواب: '}</strong>
                  {m.correction}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Recap */}
      {data.quickRecap?.length > 0 && (
        <div
          style={{
            border: `1.5px solid ${theme.border}`,
            borderRadius: '12px',
            padding: '12px 15px',
            backgroundColor: theme.surfaceSoft,
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 900, color: theme.primary, marginBottom: '7px' }}>
            {isEn ? 'Ultra-Fast Recap Checklist' : 'نقاط المراجعة السريعة'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '7px 14px' }}>
            {data.quickRecap.slice(0, 10).map((item, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', fontSize: '11.2px', lineHeight: 1.5, color: '#1e293b' }}>
                <span style={{ color: theme.accent, fontWeight: 900 }}>✓</span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Study Plan */}
      {data.studyPlan?.length > 0 && (
        <div style={{ marginTop: 'auto' }}>
          <div style={{ fontSize: '13px', fontWeight: 900, color: theme.primary, marginBottom: '7px' }}>
            {isEn ? '4-Step Mastery Plan' : 'خطة المذاكرة الذكية لإتقان الدرس'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
            {data.studyPlan.slice(0, 4).map((sp, idx) => (
              <div
                key={idx}
                style={{
                  border: `1px solid ${theme.border}`,
                  borderRadius: '10px',
                  padding: '9px 10px',
                  backgroundColor: '#ffffff',
                }}
              >
                <div
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '9999px',
                    backgroundColor: theme.accent,
                    color: theme.isPrintClean ? '#ffffff' : '#0f172a',
                    fontSize: '11px',
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '5px',
                  }}
                >
                  {idx + 1}
                </div>
                <div style={{ fontSize: '11px', fontWeight: 900, color: theme.primary, marginBottom: '2px' }}>
                  {sp.step}
                </div>
                <div style={{ fontSize: '10.2px', color: '#475569', lineHeight: 1.45 }}>
                  {sp.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
