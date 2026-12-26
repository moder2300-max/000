import type { AppLanguage, DonationEvent, DonationEventType, DonorRankTier, IntensityLevel, VirtualGiftKind } from '../types/donation.ts';

export interface VirtualGiftMeta {
  kind: VirtualGiftKind;
  arLabel: string;
  enLabel: string;
  arHonorific: string;
  enHonorific: string;
  palette: [string, string, string, string];
}

export const VIRTUAL_GIFT_CATALOG: Record<VirtualGiftKind, VirtualGiftMeta> = {
  crown: {
    kind: 'crown',
    arLabel: 'تاج السوبر الملكي',
    enLabel: 'Royal Crown Tribute',
    arHonorific: 'حامل التاج الملكي',
    enHonorific: 'ROYAL CROWN HOLDER',
    palette: ['#FBBF24', '#F59E0B', '#FDE047', '#A855F7'],
  },
  coffee: {
    kind: 'coffee',
    arLabel: 'قهوة افتراضية فاخرة',
    enLabel: 'Artisan Virtual Coffee',
    arHonorific: 'راعي القهوة الملكية',
    enHonorific: 'ROYAL COFFEE PATRON',
    palette: ['#F59E0B', '#D97706', '#FDE68A', '#FB923C'],
  },
  gem: {
    kind: 'gem',
    arLabel: 'جوهرة ماسية متألقة',
    enLabel: 'Radiant Diamond Gem',
    arHonorific: 'صانع الألماس',
    enHonorific: 'DIAMOND LUMINARY',
    palette: ['#38BDF8', '#22D3EE', '#A855F7', '#FDE047'],
  },
  rocket: {
    kind: 'rocket',
    arLabel: 'صاروخ الدعم الخارق',
    enLabel: 'Hyper Boost Rocket',
    arHonorific: 'قائد الانطلاقة',
    enHonorific: 'HYPER BOOST CAPTAIN',
    palette: ['#F97316', '#EF4444', '#FACC15', '#38BDF8'],
  },
  trophy: {
    kind: 'trophy',
    arLabel: 'كأس الأسطورة الذهبي',
    enLabel: 'Golden Legend Trophy',
    arHonorific: 'أسطورة البث',
    enHonorific: 'STREAM LEGEND',
    palette: ['#FACC15', '#F59E0B', '#FEF08A', '#FB7185'],
  },
  heart: {
    kind: 'heart',
    arLabel: 'قلب الدعم المتوهج',
    enLabel: 'Blazing Support Heart',
    arHonorific: 'نبض القناة',
    enHonorific: 'HEART OF THE STREAM',
    palette: ['#F43F5E', '#EC4899', '#FBBF24', '#A855F7'],
  },
  sticker: {
    kind: 'sticker',
    arLabel: 'سوبر ستيكر احتفالي',
    enLabel: 'Celebration Super Sticker',
    arHonorific: 'نجم السوبر ستيكر',
    enHonorific: 'SUPER STICKER STAR',
    palette: ['#F59E0B', '#38BDF8', '#EC4899', '#FACC15'],
  },
};

const KEYWORD_RULES: Array<{ kind: VirtualGiftKind; pattern: RegExp }> = [
  {
    kind: 'coffee',
    pattern: /coffee|latte|espresso|cappuccino|mocha|tea|cup|caf[eé]|☕|قهوة|كوفي|قهوه|شاي|نسكافيه|اسبريسو|كابتشينو/i,
  },
  {
    kind: 'gem',
    pattern: /gem|diamond|crystal|ruby|emerald|sapphire|jewel|💎|جوهرة|جواهر|ألماس|الماس|ماسة|كريستال|ياقوت|زمرد/i,
  },
  {
    kind: 'crown',
    pattern: /crown|king|queen|royal|monarch|tiara|👑|تاج|تيجان|ملك|ملكي|سلطان|امبراطور/i,
  },
  {
    kind: 'rocket',
    pattern: /rocket|boost|hype|turbo|launch|blast|🚀|صاروخ|انطلاقة|دعم خارق|حماس/i,
  },
  {
    kind: 'trophy',
    pattern: /trophy|champion|legend|mvp|cup|winner|🏆|كأس|كاس|بطل|أسطورة|اسطورة/i,
  },
  {
    kind: 'heart',
    pattern: /heart|love|rose|flower|blossom|❤️|💖|🌹|قلب|حب|وردة|ورده|زهرة/i,
  },
];

export function detectVirtualGiftKind(input: {
  explicitKind?: VirtualGiftKind | null;
  eventType: DonationEventType;
  stickerAltText?: string | null;
  stickerId?: string | null;
  message?: string | null;
  amountNumeric?: number;
}): VirtualGiftKind | null {
  if (input.explicitKind && input.explicitKind in VIRTUAL_GIFT_CATALOG) {
    return input.explicitKind;
  }

  const text = `${input.stickerAltText || ''} ${input.stickerId || ''} ${input.message || ''}`.trim();
  if (text) {
    for (const rule of KEYWORD_RULES) {
      if (rule.pattern.test(text)) {
        return rule.kind;
      }
    }
  }

  if (input.eventType === 'super_sticker') {
    const amt = input.amountNumeric ?? 0;
    if (amt >= 300) return 'crown';
    if (amt >= 120) return 'gem';
    return 'crown';
  }

  return null;
}

export function determineDonorRankTier(input: {
  eventType: DonationEventType;
  intensity: IntensityLevel;
  amountNumeric: number;
  giftCount?: number;
}): DonorRankTier {
  if (input.intensity === 'large' || (input.giftCount ?? 0) >= 5 || input.amountNumeric >= 500) {
    return 'legend';
  }
  if (
    input.intensity === 'medium' ||
    input.eventType === 'super_sticker' ||
    input.eventType === 'new_member' ||
    input.eventType === 'gift_membership' ||
    input.eventType === 'member_milestone'
  ) {
    return 'royal';
  }
  if (input.amountNumeric > 0) {
    return 'vip';
  }
  return 'supporter';
}

export function resolveEventGiftKind(event: DonationEvent): VirtualGiftKind | null {
  return detectVirtualGiftKind({
    explicitKind: event.virtualGiftKind ?? null,
    eventType: event.eventType,
    stickerAltText: event.stickerAltText,
    stickerId: event.stickerId,
    message: event.message,
    amountNumeric: event.amountNumeric,
  });
}

export function resolveEventRankTier(event: DonationEvent): DonorRankTier {
  return (
    event.donorRankTier ??
    determineDonorRankTier({
      eventType: event.eventType,
      intensity: event.intensity,
      amountNumeric: event.amountNumeric,
      giftCount: event.giftCount,
    })
  );
}

export function getGiftDisplayTitle(
  kind: VirtualGiftKind,
  lang: AppLanguage,
  customLabel?: string | null,
): string {
  if (customLabel && customLabel.trim()) return customLabel.trim();
  const meta = VIRTUAL_GIFT_CATALOG[kind];
  return lang === 'ar' ? meta.arLabel : meta.enLabel;
}

export function getGiftHonorificTitle(
  kind: VirtualGiftKind | null,
  eventType: DonationEventType,
  tier: DonorRankTier,
  lang: AppLanguage,
): string {
  if (kind && VIRTUAL_GIFT_CATALOG[kind]) {
    return lang === 'ar' ? VIRTUAL_GIFT_CATALOG[kind].arHonorific : VIRTUAL_GIFT_CATALOG[kind].enHonorific;
  }
  if (eventType === 'gift_membership') {
    return lang === 'ar' ? 'ملك الهدايا' : 'GIFT KING';
  }
  if (eventType === 'new_member' || eventType === 'member_milestone') {
    return lang === 'ar' ? 'نجم العائلة الملكي' : 'ROYAL CHANNEL STAR';
  }
  if (tier === 'legend') {
    return lang === 'ar' ? 'أسطورة البث المتوّج' : 'CROWNED STREAM LEGEND';
  }
  return lang === 'ar' ? 'ملك الدعم المتوّج' : 'CROWNED SUPPORT KING';
}
