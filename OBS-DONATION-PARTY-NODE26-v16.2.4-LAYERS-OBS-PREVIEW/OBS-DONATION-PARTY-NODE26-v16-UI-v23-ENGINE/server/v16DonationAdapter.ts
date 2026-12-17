import crypto from 'node:crypto';
import { getSettings } from './db.ts';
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
  if (!snippet?.type || !item.id) return null;

  const settings = getSettings();
  const supporterChannelId = author?.channelId || `yt_unknown_${item.id}`;
  const supporterName = author?.displayName || 'داعم مجهول';
  const supporterAvatar = author?.profileImageUrl || null;
  const publishedAt = snippet.publishedAt || new Date().toISOString();

  if (snippet.type === 'superChatEvent' && snippet.superChatDetails) {
    const details = snippet.superChatDetails;
    const amountNumeric = Number(details.amountMicros || 0) / 1_000_000;
    const currency = details.currency || 'USD';
    const amountDisplay = details.amountDisplayString || `${amountNumeric} ${currency}`;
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
      isTest: false,
      intensity: determineIntensity(amountNumeric, 'super_chat', settings),
      animationStyle: pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  if (snippet.type === 'superStickerEvent' && snippet.superStickerDetails) {
    const details = snippet.superStickerDetails;
    const amountNumeric = Number(details.amountMicros || 0) / 1_000_000;
    const currency = details.currency || 'USD';
    const amountDisplay = details.amountDisplayString || `${amountNumeric} ${currency}`;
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
      message: details.superStickerMetadata?.altText || '',
      stickerId: details.superStickerMetadata?.stickerId ?? null,
      stickerAltText: details.superStickerMetadata?.altText ?? null,
      stickerUrl: null,
      isTest: false,
      intensity: determineIntensity(amountNumeric, 'super_sticker', settings),
      animationStyle: pickAnimationStyle(settings),
      publishedAt,
      createdAt: new Date().toISOString(),
    };
  }

  if (snippet.type === 'newSponsorEvent') {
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

  if (snippet.type === 'membershipGiftingEvent' && snippet.membershipGiftingDetails) {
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

  if (snippet.type === 'memberMilestoneChatEvent' && snippet.memberMilestoneChatDetails) {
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

  return null;
}

