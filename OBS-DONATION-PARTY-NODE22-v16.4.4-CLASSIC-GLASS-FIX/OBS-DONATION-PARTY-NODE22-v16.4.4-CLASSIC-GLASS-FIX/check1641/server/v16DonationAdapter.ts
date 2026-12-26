import crypto from 'node:crypto';
import { getSettings } from './db.ts';
import {
  detectVirtualGiftKind,
  determineDonorRankTier,
  getGiftDisplayTitle,
} from '../src/utils/giftClassifier.ts';
import type { AppSettings, AnimationStyleId, DonationEvent, DonationEventType, IntensityLevel } from '../src/types/donation.ts';

const ALL_STYLES: AnimationStyleId[] = [
  'epic_gold',
  'neon_bounce',
  'crazy_party',
  'lightning_entrance',
  'royal_celebration',
  'cartoon_pop',
];
export function pickAnimationStyle(settings: AppSettings): AnimationStyleId {
  if (settings.randomAnimation) {
    const idx = crypto.randomInt(0, ALL_STYLES.length);
    return ALL_STYLES[idx] ?? 'epic_gold';
  }
  return settings.animationStyle;
}

export function determineIntensity(
  amountNumeric: number,
  eventType: DonationEventType,
  settings: AppSettings,
  giftCount = 1,
): IntensityLevel {
  if (eventType === 'gift_membership' && giftCount >= 5) return 'large';
  if (amountNumeric >= settings.intensityThresholds.largeMin) return 'large';
  if (
    amountNumeric >= settings.intensityThresholds.mediumMin ||
    eventType === 'gift_membership' ||
    eventType === 'member_milestone'
  ) {
    return 'medium';
  }
  return 'small';
}


interface YouTubeLiveChatItem {
  id: string;
  snippet?: {
    type?: string;
    publishedAt?: string;
    displayMessage?: string;
    superChatDetails?: {
      amountMicros?: string;
      currency?: string;
      amountDisplayString?: string;
      userComment?: string;
      tier?: number;
    };
    superStickerDetails?: {
      amountMicros?: string;
      currency?: string;
      amountDisplayString?: string;
      superStickerMetadata?: {
        stickerId?: string;
        altText?: string;
      };
    };
    newSponsorDetails?: {
      memberLevelName?: string;
      isUpgrade?: boolean;
    };
    membershipGiftingDetails?: {
      giftMembershipsCount?: number;
      giftMembershipsLevelName?: string;
    };
    memberMilestoneChatDetails?: {
      memberMonth?: number;
      memberLevelName?: string;
      userComment?: string;
    };
    giftMembershipReceivedDetails?: {
      memberLevelName?: string;
      gifterChannelId?: string;
      associatedMembershipGiftingMessageId?: string;
    };
    fanFundingEventDetails?: {
      amountMicros?: string;
      currency?: string;
      amountDisplayString?: string;
      userComment?: string;
    };
    giftDetails?: {
      giftId?: string;
      giftName?: string;
      giftDisplayName?: string;
      jewelsCount?: number;
      jewelsAmount?: number;
      amountMicros?: string;
      currency?: string;
      amountDisplayString?: string;
      altText?: string;
      userComment?: string;
    };
    jewelsDetails?: {
      jewelsCount?: number;
      giftName?: string;
      giftId?: string;
      userComment?: string;
    };
  };
  authorDetails?: {
    channelId?: string;
    displayName?: string;
    profileImageUrl?: string;
  };
}

export function parseYouTubeLiveChatItem(
  item: YouTubeLiveChatItem,
  streamSessionId: string | null,
): DonationEvent | null {
  const snippet = item.snippet;
  const author = item.authorDetails;
  if (!snippet || !item.id) return null;

  const settings = getSettings();
  const supporterChannelId = author?.channelId || `yt_unknown_${item.id}`;
  const supporterName = author?.displayName || 'داعم مجهول';
  const supporterAvatar = author?.profileImageUrl || null;
  const publishedAt = snippet.publishedAt || new Date().toISOString();

  if ((snippet.type === 'superChatEvent' || Boolean(snippet.superChatDetails)) && snippet.superChatDetails) {
    const details = snippet.superChatDetails;
    const amountNumeric = Number(details.amountMicros || 0) / 1_000_000;
    const currency = details.currency || 'USD';
    const amountDisplay = details.amountDisplayString || `${amountNumeric} ${currency}`;
    const intensity = determineIntensity(amountNumeric, 'super_chat', settings);
    const virtualGiftKind = detectVirtualGiftKind({
      eventType: 'super_chat',
      message: details.userComment || '',
      amountNumeric,
    });
    return {
      id: `ev_${crypto.randomUUID()}`,
      youtubeEventId: item.id,
      streamSessionId,
      eventType: 'super_chat',
      supporterChannelId,
      supporterName,
      supporterAvatar,
      amountDisplay,
      amountNumeric,
      currency,
      message: details.userComment || '',
      virtualGiftKind,
      virtualGiftLabel: virtualGiftKind ? getGiftDisplayTitle(virtualGiftKind, settings.language) : null,
      donorRankTier: determineDonorRankTier({
        eventType: 'super_chat',
        intensity,
        amountNumeric,
      }),
      isTest: false,
      intensity,
      animationStyle: pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  if ((snippet.type === 'superStickerEvent' || Boolean(snippet.superStickerDetails)) && snippet.superStickerDetails) {
    const details = snippet.superStickerDetails;
    const amountNumeric = Number(details.amountMicros || 0) / 1_000_000;
    const currency = details.currency || 'USD';
    const amountDisplay = details.amountDisplayString || `${amountNumeric} ${currency}`;
    const intensity = determineIntensity(amountNumeric, 'super_sticker', settings);
    const stickerAltText = details.superStickerMetadata?.altText ?? null;
    const stickerId = details.superStickerMetadata?.stickerId ?? null;
    const virtualGiftKind = detectVirtualGiftKind({
      eventType: 'super_sticker',
      stickerAltText,
      stickerId,
      amountNumeric,
    });
    return {
      id: `ev_${crypto.randomUUID()}`,
      youtubeEventId: item.id,
      streamSessionId,
      eventType: 'super_sticker',
      supporterChannelId,
      supporterName,
      supporterAvatar,
      amountDisplay,
      amountNumeric,
      currency,
      message: stickerAltText || '',
      stickerId,
      stickerAltText,
      stickerUrl: null,
      virtualGiftKind,
      virtualGiftLabel: virtualGiftKind
        ? getGiftDisplayTitle(virtualGiftKind, settings.language, stickerAltText)
        : stickerAltText,
      donorRankTier: determineDonorRankTier({
        eventType: 'super_sticker',
        intensity,
        amountNumeric,
      }),
      isTest: false,
      intensity,
      animationStyle: settings.perEventTypeConfigs?.['super_sticker']?.animationStyle || pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  if (snippet.type === 'newSponsorEvent' || Boolean(snippet.newSponsorDetails)) {
    const isRenewal = Boolean(snippet.newSponsorDetails?.isUpgrade);
    const eventType: DonationEventType = isRenewal ? 'membership_renewal' : 'new_member';
    const level = snippet.newSponsorDetails?.memberLevelName || 'Member';
    const cfg = settings.perEventTypeConfigs[eventType];
    const message = (snippet.displayMessage || cfg?.messageTemplate || '')
      .replace(/\{name\}/g, supporterName)
      .replace(/\{member_level\}/g, level);

    return {
      id: `ev_${crypto.randomUUID()}`,
      youtubeEventId: item.id,
      streamSessionId,
      eventType,
      supporterChannelId,
      supporterName,
      supporterAvatar,
      amountDisplay: level,
      amountNumeric: 0,
      currency: 'EGP',
      message,
      memberLevelName: level,
      isTest: false,
      intensity: determineIntensity(0, eventType, settings),
      animationStyle: cfg?.animationStyle || pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  if ((snippet.type === 'membershipGiftingEvent' || Boolean(snippet.membershipGiftingDetails)) && snippet.membershipGiftingDetails) {
    const count = Number(snippet.membershipGiftingDetails.giftMembershipsCount || 1);
    const level = snippet.membershipGiftingDetails.giftMembershipsLevelName || 'Member';
    const cfg = settings.perEventTypeConfigs['gift_membership'];
    const message = (snippet.displayMessage || cfg?.messageTemplate || '')
      .replace(/\{name\}/g, supporterName)
      .replace(/\{gift_recipient\}/g, `${count} members`);

    return {
      id: `ev_${crypto.randomUUID()}`,
      youtubeEventId: item.id,
      streamSessionId,
      eventType: 'gift_membership',
      supporterChannelId,
      supporterName,
      supporterAvatar,
      amountDisplay: `${count}× ${level}`,
      amountNumeric: 0,
      currency: 'EGP',
      message,
      giftCount: count,
      gifterName: supporterName,
      memberLevelName: level,
      isTest: false,
      intensity: determineIntensity(0, 'gift_membership', settings, count),
      animationStyle: cfg?.animationStyle || pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  if ((snippet.type === 'memberMilestoneChatEvent' || Boolean(snippet.memberMilestoneChatDetails)) && snippet.memberMilestoneChatDetails) {
    const months = Number(snippet.memberMilestoneChatDetails.memberMonth || 1);
    const level = snippet.memberMilestoneChatDetails.memberLevelName || 'Member';
    const cfg = settings.perEventTypeConfigs['member_milestone'];
    const message = (snippet.memberMilestoneChatDetails.userComment || snippet.displayMessage || cfg?.messageTemplate || '')
      .replace(/\{name\}/g, supporterName)
      .replace(/\{member_level\}/g, level);

    return {
      id: `ev_${crypto.randomUUID()}`,
      youtubeEventId: item.id,
      streamSessionId,
      eventType: 'member_milestone',
      supporterChannelId,
      supporterName,
      supporterAvatar,
      amountDisplay: `${months}M · ${level}`,
      amountNumeric: 0,
      currency: 'EGP',
      message,
      memberMonths: months,
      memberLevelName: level,
      isTest: false,
      intensity: determineIntensity(0, 'member_milestone', settings),
      animationStyle: cfg?.animationStyle || pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  // YouTube Jewels, Virtual Gifts & Fan Funding events
  const giftDetails = snippet.giftDetails;
  const jewelsDetails = snippet.jewelsDetails;
  const fanFunding = snippet.fanFundingEventDetails;
  const isGiftOrJewelsEvent =
    snippet.type === 'giftEvent' ||
    snippet.type === 'jewelGiftEvent' ||
    snippet.type === 'liveChatGiftEvent' ||
    snippet.type === 'fanFundingEvent' ||
    Boolean(giftDetails) ||
    Boolean(jewelsDetails) ||
    Boolean(fanFunding);

  if (isGiftOrJewelsEvent) {
    const rawGiftName =
      giftDetails?.giftDisplayName ||
      giftDetails?.giftName ||
      giftDetails?.altText ||
      jewelsDetails?.giftName ||
      snippet.displayMessage ||
      '';
    const rawComment =
      giftDetails?.userComment ||
      jewelsDetails?.userComment ||
      fanFunding?.userComment ||
      rawGiftName ||
      '';
    const jewelsCount = Number(
      giftDetails?.jewelsCount ?? giftDetails?.jewelsAmount ?? jewelsDetails?.jewelsCount ?? 0,
    );
    const microsNum = Number(giftDetails?.amountMicros || fanFunding?.amountMicros || 0) / 1_000_000;
    const amountNumeric = microsNum > 0 ? microsNum : Math.max(1, jewelsCount || 1);
    const currency =
      microsNum > 0
        ? giftDetails?.currency || fanFunding?.currency || 'USD'
        : jewelsCount > 0
          ? 'JEWELS'
          : giftDetails?.currency || 'JEWELS';
    const amountDisplay =
      giftDetails?.amountDisplayString ||
      fanFunding?.amountDisplayString ||
      (jewelsCount > 0
        ? `${jewelsCount} ${settings.language === 'ar' ? 'جوهرة' : 'Jewels'}`
        : `${amountNumeric} ${currency}`);

    const virtualGiftKind =
      detectVirtualGiftKind({
        explicitKind: jewelsCount > 0 && !rawGiftName ? 'gem' : undefined,
        eventType: 'super_sticker',
        stickerAltText: rawGiftName || null,
        stickerId: giftDetails?.giftId || jewelsDetails?.giftId || null,
        message: rawComment,
        amountNumeric,
      }) || 'gem';

    const intensity = determineIntensity(amountNumeric, 'super_sticker', settings);
    const giftLabel = getGiftDisplayTitle(virtualGiftKind, settings.language, rawGiftName || null);

    return {
      id: `ev_${crypto.randomUUID()}`,
      youtubeEventId: item.id,
      streamSessionId,
      eventType: 'super_sticker',
      supporterChannelId,
      supporterName,
      supporterAvatar,
      amountDisplay,
      amountNumeric,
      currency,
      message: rawComment,
      stickerId: giftDetails?.giftId || jewelsDetails?.giftId || `youtube_${virtualGiftKind}`,
      stickerAltText: rawGiftName || giftLabel,
      stickerUrl: null,
      virtualGiftKind,
      virtualGiftLabel: giftLabel,
      donorRankTier: determineDonorRankTier({
        eventType: 'super_sticker',
        intensity,
        amountNumeric,
      }),
      isTest: false,
      intensity,
      animationStyle: settings.perEventTypeConfigs?.['super_sticker']?.animationStyle || pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  return null;
}

