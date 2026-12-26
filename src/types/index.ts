export interface UserProfile {
  name: string;
  avatarText: string;
  avatarUrl?: string;
  avatarColor: string;
  wechatId: string;
  statusText: string;
  personaNote?: string;
}

export interface CharacterCard {
  id: string;
  name: string;
  avatarText: string;
  avatarUrl?: string;
  avatarColor: string;
  userNickname: string; // 该角色对“我”的专属称呼
  // SillyTavern V2/V3 标准字段
  description?: string; // 完整人设描写 (Description)
  personality: string; // 性格摘要 (Personality)
  scenario?: string; // 相处背景与场景 (Scenario)
  catchphrase: string; // 口头禅/说话习惯（兼容旧字段）
  taboos: string; // 禁忌/雷区（兼容旧字段）
  greeting: string; // 首条开场白 (first_mes)
  additionalNotes: string; // 补充备注（兼容旧字段）
  mesExample?: string; // SillyTavern 对话示例 (<START> {{char}}/{{user}})
  systemPromptOverride?: string; // 角色专属系统指令 (system_prompt)
  postHistoryInstructions?: string; // 后置历史强指令 (post_history_instructions / UJB)
  alternateGreetings?: string[]; // 备选开场白列表 (alternate_greetings)
  creatorNotes?: string; // 作者/卡主备注 (creator_notes)
  tags?: string[]; // 角色标签 (tags)
  embeddedWorldBook?: WorldBookEntry[]; // 内嵌世界书 (character_book)
  // 微信仿真专属字段
  statusText: string;
  roleplayStyle: 'natural' | 'action_brackets' | 'novel';
  chatDisplayMode?: 'wechat' | 'novel'; // 微信对话模式 vs 小说阅读模式
  showThoughtChain?: boolean; // 仅控制当前角色的思考链显隐
  gender?: 'male' | 'female' | 'other';
  appearance?: string; // 角色外貌描述（发型、穿搭、气质，用于视频通话生图）
  videoCoverUrl?: string; // 默认视频通话背景图（未点击重绘时使用）
  voiceLanguage?:
    | 'auto'
    | 'zh-CN'
    | 'zh-HK'
    | 'zh-TW'
    | 'en-US'
    | 'de-DE'
    | 'ja-JP'
    | 'ko-KR'
    | 'fr-FR'
    | 'es-ES'
    | 'ru-RU';
  languagePrompt?: string; // 专属语言生成提示词与语气规则
  ttsProvider?: TtsProviderType;
  voiceId?: string;
  customVoiceId?: string;
  voiceRate?: string;
  voicePitch?: string;
  voiceVolume?: number;
  callRingtoneMode?: 'inherit' | 'classic' | 'piano' | 'musicbox' | 'chime' | 'track' | 'custom_url';
  callRingtoneTrackId?: string;
  callRingtoneUrl?: string;
  callRingtoneName?: string;
  isPinned?: boolean;
  lastMessage?: string;
  lastMessageTime?: number;
  enableAmap?: boolean; // 是否允许该角色接入高德地图规划行程与导航
  autoPostMoments?: boolean; // 是否开启自动发朋友圈（角色拥有自己的生活日常）
  autoMomentIntervalMinutes?: number; // 自动发朋友圈平均间隔（分钟，默认180）
  autoMomentLastAt?: number; // 上次自动发朋友圈时间戳
  jailbreakPrompt?: string; // 角色专属破限指令（可与全局破限同时生效）
  autoSummaryLastMsgTs?: number; // 自动总结进长期记忆的最后消息时间戳
  autoSummaryChunkCount?: number; // 已按上下文窗口分块总结的消息总数
  hiddenOnHome?: boolean; // 在未眠首页临时隐藏，不删角色也不清空记录；发收新消息后自动恢复显示
}

export interface GroupChat {
  id: string;
  name: string;
  memberIds: string[];
  avatarColor?: string;
  notice?: string;
  chatDisplayMode?: 'wechat' | 'novel';
  isPinned?: boolean;
  hiddenOnHome?: boolean;
  lastMessage?: string;
  lastMessageTime?: number;
  createdAt: number;
}

export type PromptMode = 'wechat' | 'novel';
export type GlobalPresetScope = 'none' | 'wechat' | 'novel' | 'both';
export type WorldBookPosition =
  | 'before_char'
  | 'after_char'
  | 'before_example'
  | 'after_example'
  | 'at_depth';
export type WorldBookSelectiveLogic = 'AND_ANY' | 'NOT_ALL' | 'NOT_ANY' | 'AND_ALL';

export interface WorldBookBook {
  id: string;
  name: string;
  createdAt: number;
}

export interface WorldBookEntry {
  id: string;
  bookId?: string; // 所属全局世界书名称分组 ID（如 A世界书 / B世界书）
  title: string;
  keywords: string[];
  secondaryKeys?: string[];
  selectiveLogic?: WorldBookSelectiveLogic;
  content: string;
  isConstant: boolean; // 常驻 (蓝灯)
  enabled?: boolean; // 是否启用，默认 true
  modeScope?: 'all' | 'wechat' | 'novel'; // 适用模式：全模式 / 仅微信 / 仅小说
  position?: WorldBookPosition; // 注入位置：角色前、角色后、对话示例前/后、@D深度
  depth?: number; // @D 深度数值
  injectionRole?: 'system' | 'user' | 'assistant'; // @D 注入角色身份
  order?: number; // 优先级顺序
  probability?: number; // 触发概率 0~100，默认 100
  scanDepth?: number; // 条目单独扫描深度（留空则沿用预设）
  sticky?: number; // 触发后持续生效轮数
  cooldown?: number; // 触发后冷却轮数
  delay?: number; // 对话满 N 轮后才可触发
  recursive?: boolean; // 是否参与递归互相触发扫描（默认 true）
  caseSensitive?: boolean;
  matchWholeWords?: boolean;
  characterId?: string; // 为空表示全局生效，否则绑定特定角色
  updatedAt: number;
}

export interface MemoryEntry {
  id: string;
  characterId?: string; // 关联特定角色
  content: string;
  category: '约定' | '习惯' | '重要事件' | '秘密' | '玩家信息';
  importance: 'high' | 'medium' | 'low';
  createdAt: number;
  // 艾宾浩斯人脑记忆系统字段
  lastReviewedAt?: number;
  reviewCount?: number;
  stabilityHours?: number;
  isPinned?: boolean;
}

export interface MessageQuote {
  id: string;
  senderName: string;
  content: string;
}

export interface Message {
  id: string;
  characterId?: string; // 归属的角色卡 ID
  groupId?: string; // 归属的群聊 ID（为空表示 1v1 私聊）
  senderCharacterId?: string; // 群聊中具体发言的角色卡 ID
  senderName?: string;
  senderAvatarText?: string;
  senderAvatarUrl?: string;
  senderAvatarColor?: string;
  sender: 'user' | 'character' | 'system';
  type: 'text' | 'image' | 'voice' | 'transfer' | 'red_packet' | 'call_log' | 'poke' | 'meme' | 'sing' | 'location' | 'amap_route' | 'weather';
  content: string;
  thoughtContent?: string; // 模型思考链内容（仅在该角色开启思考链时展示）
  quickOptions?: string[]; // 预设互动行动选项（如 Meowssiah <options>）
  catNotes?: { label: string; content: string }[]; // 预设附带折叠便签（悄悄话 / 场记卡 / 背景剧情）
  translatedContent?: string; // 非中文消息的中文译文缓存
  showTranslation?: boolean; // 是否展开译文
  swipes?: string[]; // SillyTavern 多版本候选回复 (Swipes)
  swipeThoughts?: (string | undefined)[]; // 对应版本的思考链
  activeSwipeIndex?: number; // 当前选中的 Swipe 索引
  singTitle?: string; // MiniMax 唱歌标题
  singStyle?: string; // MiniMax 唱歌风格描述
  memeTag?: string; // 表情包标识
  memeImageUrl?: string; // 自定义上传表情包图片 URL
  timestamp: number;
  imageUrl?: string;
  audioUrl?: string;
  transcriptVisible?: boolean;
  voiceSeconds?: number;
  transferAmount?: number;
  transferRemark?: string;
  transferStatus?: 'pending' | 'received' | 'rejected';
  redPacketAmount?: number;
  redPacketWish?: string;
  redPacketStatus?: 'unread' | 'opened' | 'rejected';
  redPacketClaims?: { characterId: string; name: string; amount: number }[];
  quote?: MessageQuote;
  isFavorite?: boolean;
  attachedWorkbenchIds?: string[];
  callType?: 'voice' | 'video';
  callDurationSeconds?: number;
  callStatus?: 'completed' | 'missed' | 'rejected';
  callTranscript?: { speaker: 'user' | 'character'; text: string }[];
  locationData?: {
    name: string;
    address?: string;
    city?: string;
    lng?: number;
    lat?: number;
    note?: string;
  };
  routeData?: {
    title?: string;
    origin: string;
    destination: string;
    mode?: 'driving' | 'walking' | 'transit';
    summary?: string;
    note?: string;
    originCoord?: string;
    destCoord?: string;
    userOriginCoord?: string;
    distanceText?: string;
    durationText?: string;
    distanceMeters?: number;
    durationSeconds?: number;
    steps?: string[];
    pendingConfirmation?: boolean;
    confirmationNote?: string;
    candidates?: {
      id: string;
      name: string;
      address: string;
      pname?: string;
      cityname?: string;
      adname?: string;
      lng?: number;
      lat?: number;
      distanceMeters?: number;
      type?: string;
    }[];
    stops?: {
      name: string;
      address?: string;
      lng?: number;
      lat?: number;
      note?: string;
    }[];
  };
  paymentSource?: 'wallet' | 'lingqiantong' | 'mixed';
  paymentFromWallet?: number;
  paymentFromLqt?: number;
  weatherData?: {
    city: string;
    condition: string;
    tempC: number;
    feelsLikeC?: number;
    humidity?: number;
    windKmh?: number;
    windText?: string;
    aqi?: string;
    tempMin?: number;
    tempMax?: number;
    source?: string;
    forecast?: Array<{
      date: string;
      condition: string;
      minC: number;
      maxC: number;
    }>;
    queriedAt: number;
  };
}

export interface CustomMemeSticker {
  id: string;
  keyword: string;
  imageUrl: string;
  createdAt: number;
}

export interface MomentComment {
  id: string;
  author: string;
  content: string;
  timestamp: number;
  isCharacter?: boolean;
}

export interface MomentPost {
  id: string;
  characterId?: string;
  author: 'character' | 'user';
  authorName: string;
  authorAvatarText: string;
  authorAvatarUrl?: string;
  content: string;
  images?: string[];
  timestamp: number;
  likes: string[];
  comments: MomentComment[];
}

export type ApiProviderType = 'openai' | 'claude' | 'gemini' | 'ollama' | 'custom';

export interface ConnectionProfile {
  id: string;
  name: string;
  apiType: ApiProviderType;
  chatEndpoint: string;
  modelName: string;
  apiKey: string;
  cachedModels?: string[];
}

export type TtsProviderType = 'edge' | 'minimax' | 'browser' | 'custom';
export type SttProviderType = 'browser' | 'openai' | 'groq' | 'siliconflow' | 'custom';
export type ImageGenProviderType = 'pollinations' | 'novelai' | 'openai' | 'siliconflow' | 'custom';

export interface ImageParamFieldSpec {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'select';
  defaultValue?: string | number | boolean;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  description?: string;
}

export interface JailbreakPreset {
  id: string;
  name: string;
  content: string;
  modeScope?: 'all' | 'wechat' | 'novel';
}

export type PromptBlockKind =
  | 'main'
  | 'thought_chain'
  | 'world_before'
  | 'char_card'
  | 'user_persona'
  | 'world_after'
  | 'memory'
  | 'moments'
  | 'workbench'
  | 'minimax_rule'
  | 'chat_history'
  | 'author_note'
  | 'jailbreak'
  | 'custom';

export interface PromptBlockItem {
  id: string;
  name: string;
  role: 'system' | 'user' | 'assistant';
  enabled: boolean;
  kind: PromptBlockKind;
  content?: string; // 仅 custom 块可携带独立内容
}

export interface QuickReplyItem {
  id: string;
  label: string;
  message: string;
  modeScope?: 'all' | 'wechat' | 'novel';
  enabled: boolean;
}

export interface RegexScriptItem {
  id: string;
  name: string;
  findRegex: string;
  replaceString: string;
  enabled: boolean;
  placement: 'user_input' | 'ai_output' | 'display_only';
}

export interface ModeSamplingPreset {
  temperature: number;
  topP: number;
  topK: number;
  repetitionPenalty: number;
  frequencyPenalty: number;
  presencePenalty: number;
  maxTokens: number;
  maxContextTokens?: number;
  worldBookScanDepth: number;
  systemPromptOverride: string;
  enableAuthorNote: boolean;
  authorNote: string;
  authorNoteDepth: number;
  enableJailbreak: boolean;
  activeJailbreakPresetId: string;
  jailbreakContent?: string;
  stripThoughtTags: boolean;
  promptBlocks?: PromptBlockItem[];
}

export interface ApiConfig {
  mode: 'local' | 'api';
  apiType?: ApiProviderType;
  chatEndpoint: string;
  modelName: string;
  apiKey: string;
  streamOutput?: boolean;
  temperature: number;
  // SillyTavern 采样与提示词参数（兼容微信模式主字段）
  topP?: number;
  topK?: number;
  repetitionPenalty?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  maxTokens?: number;
  maxContextTokens?: number;
  worldBookScanDepth?: number;
  systemPromptOverride?: string;
  enableAuthorNote?: boolean;
  enableJailbreak?: boolean;
  jailbreakPresets?: JailbreakPreset[];
  activeJailbreakPresetId?: string;
  jailbreakPrompt?: string;
  authorNote?: string;
  authorNoteDepth?: number;
  stripThoughtTags?: boolean;
  // 分模式独立预设（微信模式 vs 小说模式 vs 全局预设）
  wechatPreset?: ModeSamplingPreset;
  novelPreset?: ModeSamplingPreset;
  globalPreset?: ModeSamplingPreset;
  globalPresetScope?: GlobalPresetScope;
  // 自定义命名采样与破限预设列表
  savedSamplingPresets?: {
    id: string;
    name: string;
    baseMode: PromptMode | 'global';
    preset: ModeSamplingPreset;
    updatedAt: number;
  }[];
  activeSamplingPresetId?: string;
  // SillyTavern 扩展工具：快捷回复 & 正则脚本
  quickReplies?: QuickReplyItem[];
  regexScripts?: RegexScriptItem[];
  connectionProfiles?: ConnectionProfile[];
  cachedModelsByEndpoint?: Record<string, string[]>;
  // 语音配置 (EdgeTTS / MiniMax 语音 / 浏览器 / 自定义)
  ttsProvider?: TtsProviderType;
  edgeVoice?: string;
  edgeRate?: string;
  edgePitch?: string;
  minimaxApiKey?: string;
  minimaxGroupId?: string;
  minimaxEndpoint?: string;
  minimaxModel?: string;
  minimaxVoiceId?: string;
  minimaxCustomVoiceId?: string;
  minimaxCustomVoices?: { voice_id: string; voice_name: string }[];
  minimaxSpeed?: number;
  minimaxPitch?: number;
  minimaxEmotion?: string;
  minimaxPromptRule?: string;
  minimaxSingEnabled?: boolean;
  minimaxMusicModel?: string;
  // 预留自定义唱歌/音乐 API 配置
  musicProvider?: 'minimax' | 'custom';
  musicApiEndpoint?: string;
  musicApiKey?: string;
  musicApiModel?: string;
  musicCustomModels?: string[];
  ttsCustomVoiceId?: string;
  ttsVolume?: number;
  voiceEndpoint?: string;
  voiceApiKey?: string;
  // 语音识别 STT 配置 (浏览器原生 / Whisper / Groq / 硅基流动 / 自定义)
  sttProvider?: SttProviderType;
  sttEndpoint?: string;
  sttModel?: string;
  sttApiKey?: string;
  sttLanguage?: string;
  // 画图生图 API 配置 (Pollinations 免费 / NovelAI 公益站 / OpenAI DALL-E / 硅基流动 Flux / 自定义)
  imageProvider?: ImageGenProviderType;
  imageEndpoint?: string;
  imageApiKey?: string;
  imageModel?: string;
  imageSize?: string;
  imageArtistPrompt?: string;
  imageQualityTags?: string;
  imageNegativePrompt?: string;
  imageNaturalLanguage?: boolean;
  imageSampler?: string;
  imageSteps?: number;
  imageScale?: number;
  imageCfgRescale?: number;
  imageNoiseSchedule?: string;
  imageVarietyBoost?: boolean;
  imageSeed?: number;
  imageCustomParams?: Record<string, string | number | boolean>;
  // 语音 / 视频通话铃声与背景音乐配置
  callRingtoneMode?: 'classic' | 'piano' | 'musicbox' | 'chime' | 'track';
  callRingtoneTrackId?: string;
  callBgmEnabled?: boolean;
  callBgmTrackId?: string;
  callBgmVolume?: number;
  // 命名全局世界书与破限协同设置
  worldBooks?: WorldBookBook[];
  activeWorldBookId?: string;
  combineCharacterAndGlobalJailbreak?: boolean; // 角色破限与全局破限同时生效
  // 高德地图服务配置
  mapProvider?: 'amap' | 'baidu';
  amapKey?: string;
  // 模型记忆与上下文参数
  contextWindowSize: number; // 最近保留条数，默认 40
  maxMemoryCount: number; // 记忆上限
  enableAutoSummarize: boolean; // 压缩摘要
  autoSummaryMode?: 'ai' | 'local'; // 自动总结模式
  enableEbbinghausMemory?: boolean; // 艾宾浩斯遗忘曲线记忆机制
  enableProactiveMessage: boolean; // 主动发信息
  proactiveIntervalMinutes: number; // 主动发信平均时间间隔
  enableTestAssistant?: boolean; // 是否开启内置测试小助手角色
}

export interface ThemeColors {
  backgroundMode: 'color' | 'image';
  bgColorMode?: 'gradient' | 'solid';
  solidBgColor?: string;
  gradientStart?: string;
  gradientMid?: string;
  gradientEnd?: string;
  gradientAngle?: number;
  backgroundColor: string;
  backgroundImage?: string;
  wallpaperBlurPx?: number;
  wallpaperOverlayOpacity?: number;
  pureTransparent?: boolean;
  // APP 尺寸与视觉边界（屏幕外边距和边框改为自适应）
  appWidthPx?: number;
  appHeightVh?: number;
  appBezelWidthPx?: number;
  appOuterPaddingPx?: number;
  appContentPaddingPx?: number;
  appRadiusPx?: number;
  appBorderColor?: string;
  // 文字颜色与字号排版自定义
  titleColor: string;
  subtitleColor: string;
  titleFontSizePx?: number;
  subtitleFontSizePx?: number;
  bubbleFontSizePx?: number;
  bubbleLineHeight?: number;
  bubblePaddingX?: number;
  bubblePaddingY?: number;
  messageGapPx?: number;
  bubbleTextColor: string;
  charBubbleTextColor?: string;
  userBubbleColor: string;
  charBubbleColor: string;
  /** 全局强调色（控制 +新建、好友/通话选中标签、底部导航高亮、置顶与群聊图标等；未设置时回退到 userBubbleColor） */
  accentColor?: string;
  quoteTextColor: string;
  quoteSenderColor: string;
  placeholderColor: string;
  // 输入框、导航栏、确认栏与工具栏定制（均支持独立不透明度与模糊度）
  inputBgColor?: string;
  inputBgOpacity?: number;
  inputBlurPx?: number;
  inputTextColor?: string;
  inputBorderColor?: string;
  navBgColor?: string;
  navBgOpacity?: number;
  navBlurPx?: number;
  navTextColor?: string;
  actionBarBgColor?: string;
  actionBarOpacity?: number;
  actionBarBlurPx?: number;
  actionBarTextColor?: string;
  actionBarBorderColor?: string;
  toolbarOpacity?: number;
  toolbarBlurPx?: number;
  // 透明玻璃层与边框定制
  glassBgColor: string;
  glassOpacity?: number; // 透明基底不透明度 (0 ~ 0.95)
  avatarDashedColor: string;
  quoteLineColor: string;
  bubbleBorderColor: string;
  bubbleHighlightColor: string;
  glassBlurPx: number;
  // 气泡圆角与透明度自定义
  bubbleBorderRadius: number;
  bubbleGlassOpacity: number;
  bubbleBlurPx: number;
  // 红包外观定制（经典 / 纯透明 / 自定义配色）
  redPacketMode?: 'classic' | 'transparent' | 'custom';
  redPacketBgColor?: string;
  redPacketAccentColor?: string;
  redPacketTextColor?: string;
  redPacketBorderColor?: string;
  redPacketBorderOpacity?: number;
  redPacketGlassOpacity?: number;
  redPacketBlurPx?: number;
  redPacketRadiusPx?: number;
  // 转账卡片外观定制（经典 / 纯透明 / 自定义配色，完全独立于红包与消息气泡）
  transferMode?: 'classic' | 'transparent' | 'custom';
  transferBgColor?: string;
  transferAccentColor?: string;
  transferTextColor?: string;
  transferBorderColor?: string;
  transferBorderOpacity?: number;
  transferGlassOpacity?: number;
  transferBlurPx?: number;
  transferRadiusPx?: number;
  // 全界面独立组件级美化配置（每个页面与每个框体彼此完全独立，不串台）
  components?: Partial<Record<ThemeComponentId, ComponentBoxStyle>>;
  updatedAt?: number;
}

export type ThemeComponentId =
  // 全局共享组件
  | 'bottomNav'
  // 第1张：未眠首页
  | 'homeTopBar'
  | 'homeSearchBox'
  | 'homeSessionCard'
  | 'homeLongPressMenu'
  | 'homeLibraryDrawer'
  | 'homeLibraryCard'
  // 第2张：通讯录页
  | 'contactsTopBar'
  | 'contactsSearchBox'
  | 'contactsGroupCard'
  | 'contactsFriendCard'
  // 第3/4张：发现页（朋友圈）
  | 'momentsTopBar'
  | 'momentsCoverArea'
  | 'momentsEmptyBox'
  | 'momentsPostCard'
  | 'momentsImageFrame'
  | 'momentsCommentBox'
  // 第5张：我的页面
  | 'meProfileHeader'
  | 'meWalletItem'
  | 'meFavoritesItem'
  | 'meThemeItem'
  | 'meBootSplashItem'
  | 'meLibraryItem'
  | 'meMemoryItem'
  | 'meWorldBookItem'
  | 'meApiVoiceItem'
  | 'meLogsItem'
  | 'meOtherItem'
  // 第6张：聊天详情页与弹框
  | 'chatHeaderBar'
  | 'chatMessageArea'
  | 'chatUserBubble'
  | 'chatCharBubble'
  | 'chatVoiceBar'
  | 'chatMemeCard'
  | 'chatLocationCard'
  | 'chatWeatherCard'
  | 'chatInputBar'
  | 'chatToolboxPanel'
  | 'chatContextMenu'
  | 'chatLocationModal'
  | 'chatWeatherModal'
  | 'chatMusicModal'
  | 'chatCallLogModal'
  | 'chatSearchModal'
  | 'chatQuickApiDrawer'
  // 第8张：服务与钱包（总览 / 零钱 / 零钱通）
  | 'walletOverviewCard'
  | 'walletLingqianPage'
  | 'walletLqtHeader'
  | 'walletLqtCard';

export interface ComponentBoxStyle {
  bgColor?: string;
  bgOpacity: number;
  blurPx: number;
  borderColor?: string;
  borderOpacity: number;
  radiusPx?: number;
  paddingX?: number;
  paddingY?: number;
  textColor?: string;
}

export type BootSplashPresetId = 'aurora_mist' | 'midnight_pulse' | 'lavender_dawn' | 'pure_white';

export interface BootSplashConfig {
  enabled: boolean;
  backgroundMode: 'preset' | 'gradient' | 'solid' | 'image';
  presetId: BootSplashPresetId;
  bgSolidColor: string;
  bgGradientStart: string;
  bgGradientMid: string;
  bgGradientEnd: string;
  bgGradientAngle: number;
  bgImageUrl?: string;
  bgOverlayOpacity: number;
  titleColor: string;
  subtitleColor: string;
  accentColor: string;
  fadeInMs: number;
  fadeOutMs: number;
  easeCurve: 'ease-out' | 'cubic-bezier(0.16, 1, 0.3, 1)' | 'cubic-bezier(0.22, 1, 0.36, 1)';
  autoDismiss: boolean;
  holdMs: number;
  showLogo: boolean;
  logoStyle: 'blend' | 'card' | 'soft_glow';
  logoSizePx: number;
  customLogoUrl?: string;
  brandTitle: string;
  brandScript: string;
  brandSubtitle: string;
  logoTransparentMigrated?: boolean;
  updatedAt?: number;
}

export interface WalletTransaction {
  id: string;
  title: string;
  amount: number;
  timestamp: number;
  type:
    | 'transfer_out'
    | 'transfer_in'
    | 'red_packet_out'
    | 'red_packet_in'
    | 'recharge'
    | 'lingqiantong_in'
    | 'lingqiantong_out'
    | 'lingqiantong_yield';
  paymentSource?: 'wallet' | 'lingqiantong' | 'mixed';
  paidFromWallet?: number;
  paidFromLqt?: number;
}

export interface LingqiantongTransaction {
  id: string;
  title: string;
  amount: number;
  timestamp: number;
  type: 'deposit' | 'withdraw' | 'yield';
}

export interface LingqiantongState {
  balance: number;
  annualYieldPct: number;
  selectedProductId: string;
  totalEarnings: number;
  yesterdayEarnings: number;
  lastSettledDate: string; // YYYY-MM-DD (UTC+8)
  transactions: LingqiantongTransaction[];
}

export interface CallRecord {
  id: string;
  characterId?: string;
  type: 'voice' | 'video';
  direction: 'incoming' | 'outgoing';
  durationSeconds: number;
  timestamp: number;
  status: 'completed' | 'missed' | 'rejected';
  outcomeReason?: 'user_cancelled' | 'char_rejected' | 'no_answer' | 'char_hangup';
  transcript?: { speaker: 'user' | 'character'; text: string }[];
}

export interface WorkbenchItem {
  id: string;
  characterId?: string;
  characterName?: string;
  title: string;
  kind: 'theme_beautify' | 'code_file' | 'beautify' | 'widget';
  language: string;
  content: string;
  themePatch?: Partial<ThemeColors>;
  customCss?: string;
  applied?: boolean;
  pinned?: boolean;
  createdAt: number;
}

export interface NovelBookmark {
  id: string;
  paragraphIndex: number;
  label: string;
  snippet: string;
  createdAt: number;
}

export interface NovelBook {
  id: string;
  title: string;
  content: string;
  fileSize: number;
  importedAt: number;
  lastParagraphIndex: number;
  totalParagraphs: number;
  bookmarks: NovelBookmark[];
}

export interface NovelReaderSettings {
  bgColor: string;
  fontSizePx: number;
  turnMode?: 'scroll' | 'curl';
  ttsProvider: 'edge' | 'minimax';
  ttsRate?: number;
  edgeVoice: string;
  minimaxVoiceId: string;
  minimaxCustomVoiceId?: string;
}

export interface KugouAuthState {
  userid?: string;
  token?: string;
  cookie?: string;
  nickname?: string;
  avatar?: string;
  dfid?: string;
  updatedAt?: number;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationMs?: number;
  source: 'netease' | 'kugou' | 'itunes' | 'custom';
  kugouHash?: string;
  kugouAlbumId?: string;
  feeHint?: string;
  streamUrl: string;
  lyricUrl?: string;
}

export interface AppState {
  userProfile: UserProfile;
  characters: CharacterCard[];
  activeCharacterId: string;
  groups?: GroupChat[];
  activeGroupId?: string;
  character?: CharacterCard;
  worldBook: WorldBookEntry[];
  memories: MemoryEntry[];
  messages: Message[];
  customMemes?: CustomMemeSticker[];
  moments: MomentPost[];
  momentsCoverImage?: string;
  workbenchItems?: WorkbenchItem[];
  pinnedWidgetId?: string;
  appliedWorkbenchCss?: string;
  musicPlaylist?: MusicTrack[];
  kugouAuth?: KugouAuthState;
  musicPlayerPos?: { x: number; y: number };
  activeMusicSession?: {
    currentTrack?: MusicTrack;
    nextTrack?: MusicTrack;
    isPlaying: boolean;
  };
  callFloatingPos?: { x: number; y: number };
  apiConfig: ApiConfig;
  theme: ThemeColors;
  bootSplash?: BootSplashConfig;
  walletBalance: number;
  walletTransactions: WalletTransaction[];
  lingqiantong?: LingqiantongState;
  callRecords: CallRecord[];
  favorites: Message[];
  chatBackground?: string;
  lastUserLocation?: {
    name: string;
    address?: string;
    city?: string;
    lng: number;
    lat: number;
    updatedAt: number;
  };
  migratedCleanPresetsV1?: boolean;
  migratedContextDefaultV2?: boolean;
  migratedContextDefaultV3?: boolean;
  migratedBuiltinGuQingzhouV1?: boolean;
}

export interface BackupExportSelection {
  all: boolean;
  worldBook: boolean;
  presets: boolean;
  theme: boolean;
  apiAndVoice: boolean;
  memories: boolean;
  bootSplash: boolean;
  charactersAndChats: boolean;
}

export interface ModelCallStat {
  endpoint: string;
  modelName: string;
  totalCalls: number;
  successCalls: number;
  avgLatencyMs: number;
  lastError?: string;
  lastCalledAt: number;
}
