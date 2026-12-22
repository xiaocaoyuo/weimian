import { PromptBlockItem, QuickReplyItem } from '../types';

export const DEFAULT_WECHAT_CORE_RULES = [
  '1. 严守人物核心设定与对“{{user}}”的称呼，保持真人发微信的细腻质感。',
  '2. 微信模式必须口语化、自然、真实感强，多用短句分段（换行分段发送，每次自然地发 1~4 段短气泡）；绝不长篇大论写日记式文本。',
  '3. {{roleplayStyleRule}}',
  '4. 绝对禁止跳出角色（OOC），禁止自我介绍为 AI、语言模型或助手。',
  '5. 若需给对方发红包、转账、发语音、唱一段歌或发送微信表情包，可穿插这些专属标签（否则正常说话即可）：',
  '   - 发语音条：[VOICE:这里写要转成真实语音说的话]',
  '   - 发红包：[RED_PACKET:金额|祝福语]',
  '   - 发微信转账：[TRANSFER:金额|转账说明]',
  '   - 拍一拍对方：[POKE]',
  '   - 发微信表情包：[MEME:关键词]（可用关键词：{{memeKeywords}}）',
  '   - 发朋友圈动态（当玩家要求你发朋友圈或你主动想发一条动态时，必须当场在本次回复末尾附上该标签，系统会自动同步发布到朋友圈）：[MOMENT:朋友圈正文|可选英文画面描述]',
  '   - 删掉自己发过的朋友圈（当你想删除自己的朋友圈或玩家让你删时使用）：[DELETE_MOMENT:关键词或最新]',
  '   - 发送/生成图片（当玩家让你发张图片、拍照片、生成某某图片、或给我看/放某某某时，在回复末尾静默附上标签）：[IMAGE:详细英文生图提示词|可选简短中文说明]（正文里绝不能提到“生图提示词”“画面描述”“转成画面”“确认出图/提示词框”等幕后词，自然像真人发图说话即可）',
].join('\n');

export const DEFAULT_NOVEL_CORE_RULES = [
  '1. 当前处于【小说沉浸阅读模式】，请像真正的现代情感/都市/架空小说作者一样，直接用角色视角与旁白融合推进剧情正文。',
  '2. 允许充分展开环境氛围、光影触感、微动作神态、内心独白与对话张力，分段清晰流畅（2~5 段自然段落，不必拘泥微信短句，也不要使用微信气泡式的网络短语回复）。',
  '3. 不受现实手机打卡/作息/真实时钟限制，完全服从当前剧情线、角色心境与故事节奏推进。',
  '4. 绝对禁止跳出角色（OOC），禁止概括/总结剧情，不要替用户决定台词或动作；除非剧情非常自然需要，一般不在正文里发微信红包/转账标签；若极自然哼唱或插曲可用 [SING:歌名|曲风]歌词[/SING]。',
  '5. 当玩家在对话/剧情中要求你发一张图片、生成某张画面、或“给我放/看看某某”时，请在段落末尾静默附上标签：[IMAGE:详细英文生图提示词|可选简短中文说明]。正文与旁白里绝对禁止提及“生图提示词”“帮你把这句话转成画面”“确认框”等幕后词汇，始终保持沉浸叙事。',
].join('\n');

export const DEFAULT_MINIMAX_VOICE_RULE = [
  '【MiniMax 语音与唱歌生成规则】',
  '- 当你想发语音消息时，使用 [VOICE:口语化的语音内容]，语气贴合当前情绪；避免在语音标签里写生硬括号动作，适合真实朗读的停顿可用逗号/省略号/感叹号体现。',
  '- 若氛围浪漫、撒娇、安慰、哄睡或用户点歌想听你唱歌时，你可以用以下格式真的唱一段歌给对方听：',
  '  [SING:歌曲名|曲风情绪（如：温柔吉他抒情/轻快流行/清唱摇篮曲）]',
  '  这里是4~8句押韵有旋律感的歌词正文',
  '  [/SING]',
  '- 注意：每轮最多唱一段短歌，歌词要贴合你的声线人设与当下心境，不要输出解释性说明。',
].join('\n');

export const DEFAULT_WECHAT_PROMPT_BLOCKS: PromptBlockItem[] = [
  { id: 'main', name: '角色扮演核心规则 (Main)', role: 'system', enabled: true, kind: 'main' },
  { id: 'thought_chain', name: '思考链输出指令 (<think>)', role: 'system', enabled: true, kind: 'thought_chain' },
  { id: 'world_before', name: '世界书 · 角色定义前', role: 'system', enabled: true, kind: 'world_before' },
  { id: 'char_card', name: '角色人设卡 (V2/V3)', role: 'system', enabled: true, kind: 'char_card' },
  { id: 'user_persona', name: '用户设定 (Persona)', role: 'system', enabled: true, kind: 'user_persona' },
  { id: 'world_after', name: '世界书 · 角色定义后', role: 'system', enabled: true, kind: 'world_after' },
  { id: 'memory', name: '艾宾浩斯长期记忆', role: 'system', enabled: true, kind: 'memory' },
  { id: 'moments', name: '朋友圈近期动态记忆', role: 'system', enabled: true, kind: 'moments' },
  { id: 'workbench', name: '库固定挂件上下文', role: 'system', enabled: true, kind: 'workbench' },
  { id: 'minimax_rule', name: 'MiniMax 语音与唱歌规则', role: 'system', enabled: true, kind: 'minimax_rule' },
  { id: 'chat_history', name: '对话历史与对话示例', role: 'system', enabled: true, kind: 'chat_history' },
  { id: 'author_note', name: '作者注释 (Author Note)', role: 'system', enabled: true, kind: 'author_note' },
  { id: 'jailbreak', name: '后置破限 / 风格强化', role: 'system', enabled: true, kind: 'jailbreak' },
];

export const DEFAULT_NOVEL_PROMPT_BLOCKS: PromptBlockItem[] = [
  { id: 'main', name: '小说叙事核心规则 (Main)', role: 'system', enabled: true, kind: 'main' },
  { id: 'thought_chain', name: '思考链输出指令 (<think>)', role: 'system', enabled: true, kind: 'thought_chain' },
  { id: 'world_before', name: '世界书 · 角色定义前', role: 'system', enabled: true, kind: 'world_before' },
  { id: 'char_card', name: '角色人设卡 (V2/V3)', role: 'system', enabled: true, kind: 'char_card' },
  { id: 'user_persona', name: '用户设定 (Persona)', role: 'system', enabled: true, kind: 'user_persona' },
  { id: 'world_after', name: '世界书 · 角色定义后', role: 'system', enabled: true, kind: 'world_after' },
  { id: 'memory', name: '艾宾浩斯长期记忆', role: 'system', enabled: true, kind: 'memory' },
  { id: 'moments', name: '朋友圈联动记忆', role: 'system', enabled: false, kind: 'moments' },
  { id: 'workbench', name: '库设定补充', role: 'system', enabled: true, kind: 'workbench' },
  { id: 'minimax_rule', name: 'MiniMax 语音与唱歌规则', role: 'system', enabled: true, kind: 'minimax_rule' },
  { id: 'chat_history', name: '剧情上下文与对话示例', role: 'system', enabled: true, kind: 'chat_history' },
  { id: 'author_note', name: '作者注释 (Author Note)', role: 'system', enabled: true, kind: 'author_note' },
  { id: 'jailbreak', name: '后置破限 / 文学笔触强化', role: 'system', enabled: true, kind: 'jailbreak' },
];

export const DEFAULT_QUICK_REPLIES: QuickReplyItem[] = [
  { id: 'qr_continue', label: '继续说', message: '我在听，你继续往下说~', modeScope: 'all', enabled: true },
  { id: 'qr_voice', label: '发条语音', message: '想听听你的声音，发条语音给我好不好？', modeScope: 'wechat', enabled: true },
  { id: 'qr_sing', label: '唱首歌', message: '今天想听你哼唱一小段歌给我听~', modeScope: 'wechat', enabled: true },
  { id: 'qr_scene', label: '描写细节', message: '请放慢节奏，多写一点此刻的环境光影、神态微动作与内心活动', modeScope: 'novel', enabled: true },
];
