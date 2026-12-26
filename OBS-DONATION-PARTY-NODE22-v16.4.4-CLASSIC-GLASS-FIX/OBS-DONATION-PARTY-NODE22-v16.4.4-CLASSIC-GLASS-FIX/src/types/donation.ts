export type DonationEventType =
  | 'super_chat'
  | 'super_sticker'
  | 'new_member'
  | 'gift_membership'
  | 'membership_renewal'
  | 'member_milestone';

export type FontFamily = 'Alexandria' | 'Rubik' | 'Cairo' | 'Tajawal' | 'Outfit';

export interface EventTypeConfig {
  enabled: boolean;
  title: string;
  messageTemplate: string;
  animationStyle: AnimationStyleId;
  soundName?: string;
  textColor: string;
  backgroundColor: string;
  /** Optional event-specific Arabic/Latin font; falls back to the global font. */
  fontFamily?: FontFamily;
  durationMs: number;
  minAmount?: number;
}

export type AnimationStyleId =
  | 'epic_gold'
  | 'neon_bounce'
  | 'crazy_party'
  | 'lightning_entrance'
  | 'royal_celebration'
  | 'cartoon_pop';

export type IntensityLevel = 'small' | 'medium' | 'large';
export type AppLanguage = 'ar' | 'en';
export type LeaderboardMode = 'stream' | 'all_time' | 'monthly';
export type VirtualGiftKind = 'crown' | 'coffee' | 'gem' | 'rocket' | 'trophy' | 'heart' | 'sticker';
export type DonorRankTier = 'supporter' | 'vip' | 'royal' | 'legend';

export interface DonationEvent {
  id: string;
  youtubeEventId: string;
  streamSessionId: string | null;
  eventType: DonationEventType;
  supporterChannelId: string;
  supporterName: string;
  supporterAvatar: string | null;
  amountDisplay: string;
  amountNumeric: number;
  currency: string;
  message: string;
  stickerId?: string | null;
  stickerAltText?: string | null;
  stickerUrl?: string | null;
  virtualGiftKind?: VirtualGiftKind | null;
  virtualGiftLabel?: string | null;
  donorRankTier?: DonorRankTier;
  giftCount?: number;
  gifterName?: string | null;
  recipientNames?: string[];
  memberLevelName?: string | null;
  memberMonths?: number | null;
  isTest: boolean;
  intensity: IntensityLevel;
  animationStyle: AnimationStyleId;
  publishedAt: string;
  createdAt: string;
}

export interface SupporterRecord {
  channelId: string;
  displayName: string;
  avatarUrl: string | null;
  totalsByCurrency: Record<string, number>;
  primaryCurrency: string;
  primaryAmount: number;
  eventCount: number;
  highestSingleAmount: number;
  highestSingleCurrency: string;
  lastEventType: DonationEventType;
  lastEventAt: string;
}

export interface LeaderboardData {
  mode: LeaderboardMode;
  top10: SupporterRecord[];
  latestSupporter: DonationEvent | null;
  highestSingle: DonationEvent | null;
  streamTotalsByCurrency: Record<string, number>;
  totalEventsCount: number;
}

export interface DonorBattleContender {
  channelId: string;
  displayName: string;
  avatarUrl: string | null;
  totalAmount: number;
  currency: string;
  totalsByCurrency: Record<string, number>;
  eventCount: number;
}

export interface DonorBattleState {
  active: boolean;
  isTest: boolean;
  leader: DonorBattleContender | null;
  challenger: DonorBattleContender | null;
  gapAmount: number;
  gapCurrency: string;
  leaderSharePercent: number;
  crownTransferred: boolean;
  previousLeaderName: string | null;
  updatedAt: string;
}

export interface LayerLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  align: 'left' | 'center' | 'right';
  visible: boolean;
  locked: boolean;
}

export type LayoutPresetName =
  | 'right_news'
  | 'left_side'
  | 'bottom_center'
  | 'top_center'
  | 'full_screen'
  | 'custom';

export interface VisualLayoutState {
  presetName: LayoutPresetName;
  canvasWidth: number;
  canvasHeight: number;
  panelBackground?: string;
  panelBorderColor?: string;
  messageBoxBg?: string;
  messageBoxBorderColor?: string;
  messageBoxTextColor?: string;
  messageBoxTextSize?: number;
  updatedAt?: number;
  neonColorPalette?: string[];
  neonAnimationSpeed?: number;
  glowIntensity?: number;
  colorIntensity?: number;
  borderAnimation?: 'pulse' | 'flow' | 'static';
  particleDensity?: 'none' | 'low' | 'medium' | 'high';
  snapToGrid?: boolean;
  gridSize?: number;
  lockAspectRatio?: boolean;
  layers: {
    panel: LayerLayout;
    title: LayerLayout;
    donorName: LayerLayout;
    amount: LayerLayout;
    message: LayerLayout;
    graphics: LayerLayout;
    particles: LayerLayout;
    confetti: LayerLayout;
  };
}

export interface CustomLayoutPreset {
  id: string;
  name: string;
  layout: VisualLayoutState;
  createdAt: string;
}

export interface AppSettings {
  settingsRevision?: number;
  quota: QuotaSettings;
  language: AppLanguage;
  overlayToken: string;
  activeStreamSessionId: string | null;
  enabledEvents: Record<DonationEventType, boolean>;
  eventPriorities: Record<DonationEventType, number>;
  perEventTypeConfigs: Record<DonationEventType, EventTypeConfig>;
  visualLayoutConfigs: Record<DonationEventType | 'large_vip' | 'default', VisualLayoutState>;
  customSavedPresets?: CustomLayoutPreset[];
  minDonationAmount: number;
  soundEnabled: boolean;
  animationsEnabled: boolean;
  masterVolume: number;
  muted: boolean;
  ttsEnabled: boolean;
  ttsLanguage: 'ar-EG' | 'en-US';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  dynamicColors: boolean;
  fontFamily: FontFamily;
  donorNameSize: number;
  amountSize: number;
  supportMessageSize?: number;
  animationDurationMs: number;
  backgroundEffect: 'glow' | 'spotlight' | 'particles' | 'minimal';
  animationStyle: AnimationStyleId;
  randomAnimation: boolean;
  customSupportMessage: string;
  customBannerTitle: string;
  donorBattleEnabled: boolean;
  animatedCrownEnabled?: boolean;
  virtualGiftsShowcaseEnabled?: boolean;
  encouragementBannerEnabled?: boolean;
  customEncouragementMessage?: string;
  messageBoxBg?: string;
  messageBoxBorderColor?: string;
  messageBoxTextColor?: string;
  customLogoUrl: string | null;
  customSounds: Partial<Record<DonationEventType, string>>;
  intensityThresholds: {
    mediumMin: number;
    largeMin: number;
  };
}

export type PublicAppSettings = Omit<AppSettings, 'overlayToken'>;

export type StreamHealthState =
  | 'disconnected'
  | 'idle_waiting'
  | 'connected_streaming'
  | 'receiving'
  | 'recovering'
  | 'error'
  | 'quota_paused'
  | 'ended';

export type StreamDisconnectCategory =
  | 'watchdog_connect'
  | 'watchdog_idle'
  | 'watchdog_max_lifetime'
  | 'network_error'
  | 'http_error'
  | 'token_reset'
  | 'stream_ended'
  | 'quota_exceeded'
  | 'auth_error'
  | 'chat_not_started'
  | 'manual_stop';

export interface StreamDisconnectLogEntry {
  ts: string;
  category: StreamDisconnectCategory;
  detail: string;
  nextPageTokenPreserved: boolean;
  cooldownMs: number;
}

export interface RealtimeClientsSummary {
  wsTotal: number;
  wsDashboard: number;
  wsOverlay: number;
  sseTotal: number;
}

export interface ObsSyncSummary {
  savedRevision: number;
  obsAppliedRevision: number;
  obsConnectedCount: number;
  synced: boolean;
  lastObsAckAt: string | null;
  lastObsEventAt: string | null;
  lastObsEventSeq: number;
}

export interface YouTubeConnectionStatus {
  oauthConfigured: boolean;
  connected: boolean;
  demoMode: boolean;
  channelId: string | null;
  channelTitle: string | null;
  channelThumbnail: string | null;
  broadcastId: string | null;
  broadcastTitle: string | null;
  liveChatId: string | null;
  liveChatStatus: 'idle' | 'listening' | 'no_broadcast' | 'no_chat' | 'quota_exceeded' | 'auth_expired' | 'error';
  pollingIntervalMs: number;
  lastPollAt: string | null;
  lastError: string | null;
  processedCount: number;
  transport?: 'streamList';
  polling?: boolean;
  broadcastState?: 'idle'|'scheduled'|'ready'|'testing'|'liveStarting'|'live'|'complete'|'error';
  broadcastNote?: string | null;
  discoveredBroadcasts?: DiscoveredBroadcastSummary[];
  quotaStatus?: QuotaStatus;
  streamHealthState?: StreamHealthState;
  lastStreamChunkAt?: string | null;
  lastChatMessageAt?: string | null;
  lastDonationEventAt?: string | null;
  lastDispatchedAt?: string | null;
  messagesDispatchedCount?: number;
  latestSeq?: number;
  lastDisconnectReason?: string | null;
  lastDisconnectCategory?: StreamDisconnectCategory | null;
  nextPageTokenPresent?: boolean;
  disconnectHistory?: StreamDisconnectLogEntry[];
  realtimeClients?: RealtimeClientsSummary;
  obsSync?: ObsSyncSummary;
}


export type QuotaEndpointKey = 'liveChatMessages.streamList' | 'liveChatMessages.list' | 'liveBroadcasts.list' | 'channels.list';
export type StreamLifecycleStrategy = 'balanced' | 'fast_chat' | 'quota_saver';
export interface QuotaSettings {
  dailyLimit: number; safetyCapPercent: number; transportMode: 'streamList' | 'manual_only';
  streamLifecycleStrategy: StreamLifecycleStrategy; minStreamCycleMs: number; maxIdleStreamDelayMs: number;
  suppressBacklogOnConnect: boolean;
}
export interface QuotaEndpointStat { calls: number; units: number; unitCost: number; lastCallAt: string | null; }
export interface QuotaLogEntry { id: string; endpoint: QuotaEndpointKey; units: number; httpStatus: number; note: string; timestamp: string; }
export interface QuotaStatus {
  ptDateKey: string; nextResetIso: string; usedUnits: number; dailyLimit: number; remainingUnits: number; percentUsed: number;
  callsTotal: number; broadcastDiscoveryCallsToday: number; streamOpensToday: number; streamUnitsToday: number;
  streamReconnectCount: number; messagesReceivedCount: number; duplicateMessagesSkipped: number; streamActive: boolean;
  streamLifecycleStrategy: StreamLifecycleStrategy; idleCeilingMs: number; lastStreamDurationMs: number | null;
  avgStreamDurationMs: number | null; currentReconnectCooldownMs: number; consecutiveEmptyStreams: number;
  burnRateUnitsPerHour: number; estimatedMinutesRemaining: number | null; circuitBreakerOpen: boolean;
  circuitBreakerReason: string | null; byEndpoint: Record<QuotaEndpointKey, QuotaEndpointStat>; recentCalls: QuotaLogEntry[];
}
export interface DiscoveredBroadcastSummary { id: string; title: string; state: 'idle'|'scheduled'|'ready'|'testing'|'liveStarting'|'live'|'complete'|'error'; liveChatId: string|null; scheduledStartTime: string|null; }

export interface ChatMessageRun { text?: string; emoji?: { emojiId: string; shortcuts?: string[]; isCustomEmoji?: boolean; imageUrl?: string; alt?: string; }; }
export interface LiveChatMessage { id: string; authorChannelId: string; authorName: string; authorAvatar: string|null; isOwner?: boolean; isModerator?: boolean; isMember?: boolean; message: string; runs?: ChatMessageRun[]; publishedAt: string; isTest?: boolean; charCount: number; }
