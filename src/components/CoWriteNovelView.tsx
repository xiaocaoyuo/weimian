import React from 'react';
import { AppState, CharacterCard } from '../types';
import {
  ChevronLeft, Plus, Trash2, PenLine, Play, Pause, SkipForward,
  Download, Loader2, Users, Send, RotateCcw, X, Lock, Unlock
} from 'lucide-react';
import { performLlmRequest } from '../utils/ai';
import { saveExportFile } from '../utils/deviceTransfer';
import {
  CoWriteParagraph,
  CoWriteStory,
  loadCoWriteStories,
  saveCoWriteStories,
} from '../utils/coWriteStorage';
import { ExpandableTextarea } from './ExpandableTextarea';
import { useBackHandler } from '../utils/backNav';

interface Props {
  state: AppState;
  onClose: () => void;
  isActive?: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
  onExitDrawer?: () => void;
}

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

function randomDelayMs(): number {
  return Math.floor((2 + Math.random() * 4) * 60 * 1000);
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const CoWriteNovelView: React.FC<Props> = ({
  state,
  onClose,
  isActive = true,
  locked = false,
  onToggleLock,
  onExitDrawer,
}) => {
  const [stories, setStories] = React.useState<CoWriteStory[]>(() => loadCoWriteStories());
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState('');
  const [newPremise, setNewPremise] = React.useState('');
  const [selectedCharIds, setSelectedCharIds] = React.useState<string[]>(() =>
    state.characters.slice(0, 2).map(c => c.id)
  );
  const [draftPara, setDraftPara] = React.useState('');
  const [generating, setGenerating] = React.useState(false);
  const [regeneratingId, setRegeneratingId] = React.useState<string | null>(null);
  const [actionMenuPara, setActionMenuPara] = React.useState<CoWriteParagraph | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const generatingRef = React.useRef(false);
  const longPressTimerRef = React.useRef<number | null>(null);
  const longPressMovedRef = React.useRef(false);

  const userName = state.userProfile?.name || '我';
  const activeStory = stories.find(s => s.id === activeId) || null;

  useBackHandler(isActive && Boolean(actionMenuPara), () => setActionMenuPara(null), 98);
  useBackHandler(isActive && creating, () => setCreating(false), 96);
  useBackHandler(isActive && Boolean(activeStory) && !creating, () => setActiveId(null), 94);
  useBackHandler(isActive && !activeStory && !creating, () => {
    if (locked && onExitDrawer) {
      onExitDrawer();
    } else {
      onClose();
    }
  }, 92);

  React.useEffect(() => {
    saveCoWriteStories(stories);
  }, [stories]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const updateStory = React.useCallback((id: string, updater: (s: CoWriteStory) => CoWriteStory) => {
    setStories(prev => prev.map(s => (s.id === id ? updater(s) : s)));
  }, []);

  const runCharacterContinue = React.useCallback(
    async (
      story: CoWriteStory,
      preferredChar?: CharacterCard,
      replaceParaId?: string
    ) => {
      if (generatingRef.current) return;
      const pool = state.characters.filter(c => story.participantIds.includes(c.id));
      const candidates = pool.length > 0 ? pool : state.characters;
      if (candidates.length === 0) return;
      const chosen =
        preferredChar || candidates[Math.floor(Math.random() * candidates.length)];

      generatingRef.current = true;
      setGenerating(true);
      if (replaceParaId) setRegeneratingId(replaceParaId);

      try {
        const targetIdx = replaceParaId
          ? story.paragraphs.findIndex(p => p.id === replaceParaId)
          : -1;
        const contextParas =
          targetIdx >= 0 ? story.paragraphs.slice(0, targetIdx) : story.paragraphs;
        const recentText = contextParas
          .slice(-10)
          .map(p => `${p.authorName}：${p.content}`)
          .join('\n\n');
        const oldVersion =
          targetIdx >= 0 ? story.paragraphs[targetIdx]?.content || '' : '';

        let text = '';
        if (state.apiConfig.mode === 'api' && state.apiConfig.chatEndpoint) {
          const prompt = [
            `你正在「共写小说」里创作小说《${story.title}》。`,
            story.premise ? `背景/设定：${story.premise}` : '',
            recentText ? `前文内容：\n${recentText}` : '现在由你来写小说开头第一段。',
            oldVersion
              ? `（注：这是对原段落的重新续写，请换一种更有张力、更不同的描写或剧情推进方式，不要照抄旧版本：${oldVersion.slice(0, 120)}）`
              : '',
            `请你以作者「${chosen.name}」（文风与性格底色参考：${chosen.personality || '自然细腻'}）的笔触自然续写下一段。`,
            `创作原则：像真实作者一样专心写故事本身，**不要把你平时日常聊天的琐事或生活内容硬写进小说里**；如果前文或设定里明确提出了希望写入的方向或主题，你可以结合自己的创作判断选择采纳、化用或婉转调整。`,
            `字数要求：至少 200 字以上（建议 220~420 字），必须写得充实有细节、有动作与剧情推进或对话，不要只写一两句敷衍过去。画面连贯、不重复前文已描写过的景物与小动作、人物站位与姿态变化自然过渡；不要输出“${chosen.name}：”前缀，也不要输出任何解释或标题，直接输出正文。`,
          ]
            .filter(Boolean)
            .join('\n\n');

          text = (
            await performLlmRequest(
              state.apiConfig.chatEndpoint,
              state.apiConfig.apiType || 'openai',
              state.apiConfig.modelName,
              state.apiConfig.apiKey,
              [
                {
                  role: 'system',
                  content:
                    '你是擅长创作与接龙的小说作者。专心围绕小说设定与前文推进故事，不要把日常聊天或个人日常生活写进小说里。每次续写至少 200 字以上（220~420字），文风细腻连贯，绝不重复前文景物、道具或小动作，保持人物站位与空间逻辑连续。',
                },
                { role: 'user', content: prompt },
              ],
              { temperature: 0.88, maxTokens: 1200, stripThoughtTags: true },
              60000
            )
          ).trim();

          if (chosen.name && text.startsWith(`${chosen.name}：`)) {
            text = text.slice(chosen.name.length + 1).trim();
          } else if (chosen.name && text.startsWith(`${chosen.name}:`)) {
            text = text.slice(chosen.name.length + 1).trim();
          }
        }

        if (!text) {
          text = `屋内的光影斜斜铺过桌角，${chosen.name}停下笔尖，顺着方才留下的线索慢慢往下梳理。空气里浮着极淡的尘埃，远处的街道时不时传来汽车驶过的轻响，像是把时间拉长了几分。${chosen.name}起身去门廊边听了一会儿动静，指尖无意识地摩挲着折叠起来的旧信纸——纸页背面其实还藏着半行潦草的铅笔字，方才匆忙扫过时竟谁也没有留意。风从门缝钻进来，吹动了桌上摊开的笔记本，这一页的墨迹还没干透，门外忽然响起了三下极有节奏的叩门声，打破了原本安静的局面。`;
        }

        const now = Date.now();
        if (replaceParaId && targetIdx >= 0) {
          updateStory(story.id, s => ({
            ...s,
            paragraphs: s.paragraphs.map(p =>
              p.id === replaceParaId ? { ...p, content: text, createdAt: now } : p
            ),
            updatedAt: now,
          }));
        } else {
          const para: CoWriteParagraph = {
            id: `cwp_${now}_${Math.random().toString(36).slice(2, 6)}`,
            authorType: 'character',
            authorId: chosen.id,
            authorName: chosen.name,
            content: text,
            createdAt: now,
          };
          updateStory(story.id, s => ({
            ...s,
            paragraphs: [...s.paragraphs, para],
            nextTurn: 'user',
            waitingUserSince: now,
            nextAutoAt: now + randomDelayMs(),
            updatedAt: now,
          }));
        }
      } catch {
        showToast('续写失败，请检查 API 配置');
      } finally {
        generatingRef.current = false;
        setGenerating(false);
        setRegeneratingId(null);
      }
    },
    [state.apiConfig, state.characters, updateStory]
  );

  // 自动接龙定时器：隔随机时间续写；若等用户超过 4 小时未续写则暂停，除非用户续写或点击跳过
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (generatingRef.current) return;
      const now = Date.now();
      const target = stories.find(s => {
        if (!s.autoEnabled) return false;
        if (s.nextAutoAt && now < s.nextAutoAt) return false;
        if (s.nextTurn === 'user') {
          const waited = s.waitingUserSince ? now - s.waitingUserSince : 0;
          if (waited >= FOUR_HOURS_MS) return false;
          // 等待用户未满 4 小时时，按随机间隔谁有空谁先接（但优先留出短间隔给用户）
          return waited > 60 * 1000 && Math.random() < 0.35;
        }
        return true;
      });
      if (target) {
        void runCharacterContinue(target);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [stories, runCharacterContinue]);

  const handleCreateStory = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const now = Date.now();
    const created: CoWriteStory = {
      id: `cws_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      premise: newPremise.trim(),
      participantIds: selectedCharIds.length > 0 ? selectedCharIds : state.characters.slice(0, 1).map(c => c.id),
      paragraphs: [],
      autoEnabled: false,
      nextTurn: 'user',
      updatedAt: now,
    };
    setStories(prev => [created, ...prev]);
    setActiveId(created.id);
    setNewTitle('');
    setNewPremise('');
    setCreating(false);
  };

  const handleAddUserParagraph = () => {
    if (!activeStory || !draftPara.trim()) return;
    const now = Date.now();
    const para: CoWriteParagraph = {
      id: `cwp_${now}_${Math.random().toString(36).slice(2, 6)}`,
      authorType: 'user',
      authorId: 'user',
      authorName: userName,
      content: draftPara.trim(),
      createdAt: now,
    };
    updateStory(activeStory.id, s => ({
      ...s,
      paragraphs: [...s.paragraphs, para],
      nextTurn: 'character',
      waitingUserSince: undefined,
      nextAutoAt: now + randomDelayMs(),
      updatedAt: now,
    }));
    setDraftPara('');
  };

  const handleSkipTurn = () => {
    if (!activeStory) return;
    const now = Date.now();
    updateStory(activeStory.id, s => ({
      ...s,
      nextTurn: 'character',
      waitingUserSince: undefined,
      nextAutoAt: now + 5000,
    }));
    void runCharacterContinue(activeStory);
  };

  const handleExportTxt = async (story: CoWriteStory) => {
    const body = [
      `《${story.title}》`,
      story.premise ? `${story.premise}\n` : '',
      ...story.paragraphs.map(p => `${p.authorName}：${p.content}`),
    ]
      .filter(Boolean)
      .join('\n\n');
    await saveExportFile({
      filename: `${story.title}.txt`,
      content: body,
      mimeType: 'text/plain;charset=utf-8',
    });
  };

  // ==================== 创建表单 ====================
  if (creating) {
    return (
      <div
        className="flex flex-col h-full bg-white/20 backdrop-blur-3xl text-slate-900"
        style={{ WebkitBackdropFilter: 'blur(64px)', backdropFilter: 'blur(64px)' }}
      >
        <header className="px-3 py-3 border-b border-white/30 bg-white/10 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="min-h-[36px] px-2 -ml-1 flex items-center gap-1 text-slate-700 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="text-sm font-medium">取消</span>
          </button>
          <span className="text-sm font-semibold">新建共写小说</span>
          <span className="w-12" />
        </header>
        <form onSubmit={handleCreateStory} className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">书名</label>
            <input
              type="text"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              placeholder="书名"
              className="w-full px-3 py-2.5 rounded-xl bg-white/60 border border-white/55 text-sm outline-none focus:bg-white/85"
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-800">设定</label>
            <ExpandableTextarea
              modalTitle="设定"
              value={newPremise}
              onChange={e => setNewPremise(e.target.value)}
              placeholder="设定"
              className="w-full p-3 rounded-xl bg-white/60 border border-white/55 text-xs h-24 outline-none focus:bg-white/85"
            />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>参与接龙的角色</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {state.characters.map(c => {
                const picked = selectedCharIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setSelectedCharIds(prev =>
                        prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                      picked
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium cursor-pointer"
          >
            创建并开始写作
          </button>
        </form>
      </div>
    );
  }

  // ==================== 写作详情 ====================
  if (activeStory) {
    const waitingOver4h =
      activeStory.autoEnabled &&
      activeStory.nextTurn === 'user' &&
      Boolean(activeStory.waitingUserSince) &&
      Date.now() - (activeStory.waitingUserSince || 0) >= FOUR_HOURS_MS;

    return (
      <div
        className="flex flex-col h-full bg-white/20 backdrop-blur-3xl text-slate-900 relative"
        style={{ WebkitBackdropFilter: 'blur(64px)', backdropFilter: 'blur(64px)' }}
      >
        <header className="px-3 py-2.5 border-b border-white/30 bg-white/10 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveId(null)}
            className="min-h-[36px] px-1.5 -ml-1 flex items-center gap-0.5 text-slate-700 cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="text-xs font-medium">列表</span>
          </button>
          <div className="text-xs font-semibold truncate flex-1 text-center">
            {activeStory.title}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const now = Date.now();
                updateStory(activeStory.id, s => ({
                  ...s,
                  autoEnabled: !s.autoEnabled,
                  nextAutoAt: !s.autoEnabled ? now + randomDelayMs() : undefined,
                  waitingUserSince: !s.autoEnabled && s.nextTurn === 'user' ? now : s.waitingUserSince,
                }));
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                activeStory.autoEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
              title="开启/暂停自动接龙"
            >
              {activeStory.autoEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{activeStory.autoEnabled ? '自动中' : '自动写'}</span>
            </button>
            {onToggleLock && (
              <button
                type="button"
                onClick={onToggleLock}
                className={`p-1.5 rounded-xl cursor-pointer transition-colors ${
                  locked
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
                aria-label={locked ? '解锁' : '锁定'}
              >
                {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportTxt(activeStory)}
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              title="导出TXT"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {waitingOver4h && (
          <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[11px] text-slate-700 flex items-center justify-between gap-2 shrink-0">
            <span>已暂停续写</span>
            <button
              type="button"
              onClick={handleSkipTurn}
              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
            >
              <SkipForward className="w-3 h-3" />
              <span>跳过</span>
            </button>
          </div>
        )}

        {toast && (
          <div className="mx-3 mt-2 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] text-center">
            {toast}
          </div>
        )}

        {/* 单页备忘录本子式连续正文区 */}
        <div className="flex-1 overflow-y-auto px-5 py-5 bg-transparent">
          <div className="min-h-full space-y-4">
            {activeStory.premise && (
              <div className="pb-3 border-b border-white/35 text-[12px] text-slate-700 leading-relaxed whitespace-pre-wrap">
                {activeStory.premise}
              </div>
            )}

            {activeStory.paragraphs.map(p => {
              const isRegenerating = regeneratingId === p.id;
              return (
                <div
                  key={p.id}
                  onPointerDown={() => {
                    longPressMovedRef.current = false;
                    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = window.setTimeout(() => {
                      if (!longPressMovedRef.current) {
                        setActionMenuPara(p);
                      }
                    }, 480);
                  }}
                  onPointerMove={() => {
                    longPressMovedRef.current = true;
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onPointerUp={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onPointerCancel={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onContextMenu={e => {
                    e.preventDefault();
                    setActionMenuPara(p);
                  }}
                  className={`rounded-lg transition-colors text-[14px] text-slate-800 leading-[1.85] whitespace-pre-wrap select-none active:bg-slate-200/45 ${
                    isRegenerating ? 'opacity-50' : ''
                  }`}
                >
                  <span className={p.authorType === 'user' ? 'font-semibold text-sky-700' : 'font-semibold text-slate-900'}>
                    {p.authorName}：
                  </span>
                  <span>{isRegenerating ? '重新续写中…' : p.content}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 长按段落操作菜单 */}
        {actionMenuPara && (
          <div
            className="fixed inset-0 z-[135] bg-slate-900/35 flex items-end justify-center p-4"
            onClick={() => setActionMenuPara(null)}
          >
            <div
              className="w-full max-w-[380px] rounded-3xl bg-white/95 backdrop-blur-xl shadow-2xl border border-white/80 overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 truncate">
                  {actionMenuPara.authorName}
                </span>
                <button
                  type="button"
                  onClick={() => setActionMenuPara(null)}
                  className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 cursor-pointer"
                  aria-label="关闭"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-2 space-y-1">
                {actionMenuPara.authorType === 'character' && (
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      const target = actionMenuPara;
                      const authorChar = state.characters.find(c => c.id === target.authorId);
                      setActionMenuPara(null);
                      void runCharacterContinue(activeStory, authorChar, target.id);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-slate-100 disabled:opacity-40 text-left text-xs font-medium text-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-sky-600" />
                    <span>重新续写</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const targetId = actionMenuPara.id;
                    setActionMenuPara(null);
                    updateStory(activeStory.id, s => ({
                      ...s,
                      paragraphs: s.paragraphs.filter(it => it.id !== targetId),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-rose-50 text-left text-xs font-medium text-rose-600 flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>删除</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="p-3 border-t border-white/30 bg-white/15 backdrop-blur-md space-y-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={() => void runCharacterContinue(activeStory)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PenLine className="w-3.5 h-3.5" />}
              <span>{generating ? '续写中…' : '角色续写'}</span>
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={handleSkipTurn}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>跳过本轮</span>
            </button>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <ExpandableTextarea
                modalTitle="续写"
                value={draftPara}
                onChange={e => setDraftPara(e.target.value)}
                placeholder="续写"
                className="w-full p-2.5 rounded-xl border border-slate-200 text-xs h-16 outline-none focus:border-slate-900"
              />
            </div>
            <button
              type="button"
              disabled={!draftPara.trim()}
              onClick={handleAddUserParagraph}
              className="h-10 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>写入</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 作品列表 ====================
  return (
    <div
      className="flex flex-col h-full bg-white/20 backdrop-blur-3xl text-slate-900 relative"
      style={{ WebkitBackdropFilter: 'blur(64px)', backdropFilter: 'blur(64px)' }}
    >
      <header className="px-3 py-3 border-b border-white/30 bg-white/10 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[36px] -ml-1 px-2 flex items-center gap-1 text-slate-700 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="text-sm font-medium">返回</span>
        </button>
        <div className="text-[15px] font-semibold flex items-center gap-1.5">
          <PenLine className="w-4 h-4 text-slate-700" />
          <span>共写小说</span>
        </div>
        <div className="flex items-center gap-1.5">
          {onToggleLock && (
            <button
              type="button"
              onClick={onToggleLock}
              className={`min-h-[34px] w-[34px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                locked
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
              aria-label={locked ? '解锁' : '锁定'}
            >
              {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="min-h-[34px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-transparent">
        {stories.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-700/70">暂无作品</div>
        ) : (
          stories.map(s => (
            <div
              key={s.id}
              className="p-3.5 rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 shadow-2xs flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => setActiveId(s.id)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="text-sm font-semibold truncate">{s.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                  <span>{s.paragraphs.length} 段</span>
                  {s.autoEnabled && <span className="text-emerald-600 font-medium">自动接龙中</span>}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setStories(prev => prev.filter(it => it.id !== s.id))}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 cursor-pointer"
                aria-label="删除作品"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
