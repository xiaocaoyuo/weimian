import React from 'react';
import { AppState, CharacterCard, GroupChat, Message } from '../types';
import {
  PhoneOff, Mic, MicOff, Volume2, VolumeX, Video, VideoOff,
  Send, Loader2, MessageSquareText, X
} from 'lucide-react';
import { detectCallHangupIntent, generateGroupMemberReply, pickGroupResponders, sanitizeLeakedPromptTags } from '../utils/ai';
import { resolveCharacterVoiceConfig, sounds } from '../utils/audio';
import { useBackHandler } from '../utils/backNav';

interface CallTranscriptLine {
  speaker: 'user' | 'character';
  name: string;
  text: string;
  timestamp: number;
}

interface Props {
  open: boolean;
  type: 'voice' | 'video';
  state: AppState;
  group: GroupChat;
  members: CharacterCard[];
  groupMessages: Message[];
  onHangUp: (durationSeconds: number, transcript: { speaker: 'user' | 'character'; text: string }[]) => void;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const GroupCallModal: React.FC<Props> = ({
  open,
  type,
  state,
  group,
  members,
  groupMessages,
  onHangUp,
  onClose,
}) => {
  const [elapsed, setElapsed] = React.useState(0);
  const [muted, setMuted] = React.useState(false);
  const [speakerOn, setSpeakerOn] = React.useState(true);
  const [cameraOn, setCameraOn] = React.useState(type === 'video');
  const [speakingMemberId, setSpeakingMemberId] = React.useState<string | null>(null);
  const [transcriptOpen, setTranscriptOpen] = React.useState(false);
  const [transcript, setTranscript] = React.useState<CallTranscriptLine[]>([]);
  const [draft, setDraft] = React.useState('');
  const [replying, setReplying] = React.useState(false);
  const transcriptEndRef = React.useRef<HTMLDivElement | null>(null);
  const aliveRef = React.useRef(true);

  const userName = state.userProfile?.name || '我';
  const userAvatarUrl = state.userProfile?.avatarUrl;
  const userAvatarText = state.userProfile?.avatarText || userName[0] || '我';
  const userAvatarColor = state.userProfile?.avatarColor || '#60a5fa';

  useBackHandler(open, () => {
    handleHangUp();
  }, 115);

  React.useEffect(() => {
    if (!open) return;
    aliveRef.current = true;
    setElapsed(0);
    setCameraOn(type === 'video');
    setTranscript([]);
    setSpeakingMemberId(null);
    sounds.setAudioOutputMode(speakerOn ? 'speaker' : 'earpiece');
    const timer = window.setInterval(() => {
      setElapsed(prev => prev + 1);
    }, 1000);
    return () => {
      aliveRef.current = false;
      window.clearInterval(timer);
      sounds.stopSpeaking();
      sounds.setAudioOutputMode('normal');
    };
  }, [open, type, group.id]);

  React.useEffect(() => {
    if (open) {
      sounds.setAudioOutputMode(speakerOn ? 'speaker' : 'earpiece');
    }
  }, [open, speakerOn]);

  React.useEffect(() => {
    if (transcriptOpen) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcript.length, transcriptOpen]);

  const handleHangUp = () => {
    aliveRef.current = false;
    sounds.stopSpeaking();
    sounds.setAudioOutputMode('normal');
    onHangUp(
      Math.max(1, elapsed),
      transcript.map(line => ({
        speaker: line.speaker,
        text: line.speaker === 'character' && line.name ? `${line.name}：${line.text}` : line.text,
      }))
    );
    onClose();
  };

  const handleSendLine = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || replying || members.length === 0) return;
    setDraft('');

    const userLine: CallTranscriptLine = {
      speaker: 'user',
      name: userName,
      text,
      timestamp: Date.now(),
    };
    const nextTranscript = [...transcript, userLine];
    setTranscript(nextTranscript);
    setReplying(true);

    try {
      const chosen = pickGroupResponders(group, state.characters, groupMessages, text).slice(0, 2);
      const historySeed: Message[] = [
        ...groupMessages.slice(-16),
        ...nextTranscript.map((line, i) => ({
          id: `gcall_tmp_${i}`,
          characterId: line.speaker === 'user' ? 'user' : (chosen[0]?.id || 'char'),
          groupId: group.id,
          sender: line.speaker === 'user' ? ('user' as const) : ('character' as const),
          senderName: line.name,
          type: 'text' as const,
          content: line.text,
          timestamp: line.timestamp,
        })),
      ];

      let workingHistory = [...historySeed];
      let builtTranscript = [...nextTranscript];

      for (const member of chosen) {
        if (!aliveRef.current) break;
        setSpeakingMemberId(member.id);
        const res = await generateGroupMemberReply(
          state,
          group,
          member,
          workingHistory,
          `[当前正在群聊${type === 'video' ? '视频通话' : '语音通话'}中] ${userName}刚刚在通话里说：「${text}」。请用简短自然的实时口语回应（10~45字），禁止括号动作和富文本标签。`
        );
        const { cleanText: rawClean } = detectCallHangupIntent(res.text || '');
        const clean = sanitizeLeakedPromptTags(rawClean, true)
          .replace(/\[(?:VOICE|RED_PACKET|TRANSFER|MEME|MOMENT|DELETE_MOMENT|IMAGE|AMAP_POI|AMAP_ROUTE|WEATHER):[^\]]*\]/gi, '')
          .replace(/\[POKE\]/gi, '')
          .replace(/[（(][^）)]{1,30}[）)]/g, '')
          .trim() || '我在听呢。';

        const memberLine: CallTranscriptLine = {
          speaker: 'character',
          name: member.name || '群友',
          text: clean,
          timestamp: Date.now(),
        };
        builtTranscript = [...builtTranscript, memberLine];
        if (!aliveRef.current) break;
        setTranscript(builtTranscript);

        workingHistory = [
          ...workingHistory,
          {
            id: `gcall_m_${Date.now()}`,
            characterId: member.id,
            groupId: group.id,
            sender: 'character',
            senderCharacterId: member.id,
            senderName: member.name,
            type: 'text',
            content: clean,
            timestamp: memberLine.timestamp,
          },
        ];

        const voiceCfg = resolveCharacterVoiceConfig(state.apiConfig, member);
        await new Promise<void>(resolve => {
          void sounds.speakText(clean, voiceCfg, resolve).catch(() => resolve());
          window.setTimeout(resolve, 6500);
        });
      }
    } finally {
      if (aliveRef.current) {
        setSpeakingMemberId(null);
        setReplying(false);
      }
    }
  };

  if (!open) return null;

  const isVideo = type === 'video';
  const totalTiles = members.length + 1;
  const gridCols = totalTiles <= 2 ? 'grid-cols-1 sm:grid-cols-2' : totalTiles <= 4 ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950 text-white flex flex-col overflow-hidden select-none">
      {/* 顶部信息栏 */}
      <div className="px-4 pt-5 pb-3 flex items-center justify-between shrink-0 z-10 bg-gradient-to-b from-black/60 to-transparent">
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">{group.name}</div>
          <div className="text-[11px] text-white/65 flex items-center gap-2 mt-0.5">
            <span>{isVideo ? '群视频通话' : '群语音通话'}</span>
            <span className="font-mono">{formatDuration(elapsed)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setTranscriptOpen(v => !v)}
          className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
            transcriptOpen ? 'bg-white text-slate-900' : 'bg-white/15 text-white hover:bg-white/25'
          }`}
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          <span>字幕</span>
        </button>
      </div>

      {/* 中间成员宫格（视频模式直接使用各成员头像作为背景，不调用生图） */}
      <div className="flex-1 min-h-0 px-3 py-2 flex flex-col justify-center overflow-y-auto">
        <div className={`grid ${gridCols} gap-2.5 w-full max-w-[460px] mx-auto`}>
          {members.map(m => {
            const isSpeaking = speakingMemberId === m.id;
            return (
              <div
                key={m.id}
                className={`relative rounded-2xl overflow-hidden flex flex-col items-center justify-center border transition-all ${
                  isVideo ? 'aspect-[3/4]' : 'aspect-square'
                } ${isSpeaking ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-white/10'}`}
                style={{ backgroundColor: m.avatarColor || '#334155' }}
              >
                {/* 视频模式背景：直接使用角色头像放大虚化暗化，无任何生图调用 */}
                {isVideo && m.avatarUrl && (
                  <img
                    src={m.avatarUrl}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-md brightness-50"
                  />
                )}
                {isVideo && !m.avatarUrl && (
                  <div
                    className="absolute inset-0 opacity-75"
                    style={{
                      background: `radial-gradient(circle at 35% 30%, ${m.avatarColor || '#64748b'}, #0f172a 90%)`,
                    }}
                  />
                )}
                <div className="relative z-10 flex flex-col items-center gap-2 p-2">
                  <div
                    className={`w-16 h-16 rounded-2xl flex items-center justify-center text-lg font-bold overflow-hidden shadow-lg border-2 ${
                      isSpeaking ? 'border-emerald-400 scale-105' : 'border-white/30'
                    } transition-transform`}
                    style={{ backgroundColor: m.avatarColor || '#475569' }}
                  >
                    {m.avatarUrl ? (
                      <img src={m.avatarUrl} alt={m.name} className="w-full h-full object-cover" />
                    ) : (
                      m.avatarText || m.name?.[0] || 'T'
                    )}
                  </div>
                  <div className="text-xs font-medium text-white drop-shadow truncate max-w-[100px]">
                    {m.name}
                  </div>
                  {isSpeaking && (
                    <span className="text-[10px] text-emerald-300 font-medium animate-pulse">
                      正在说话…
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {/* 我自己 */}
          <div
            className={`relative rounded-2xl overflow-hidden flex flex-col items-center justify-center border border-white/10 ${
              isVideo ? 'aspect-[3/4]' : 'aspect-square'
            }`}
            style={{ backgroundColor: userAvatarColor }}
          >
            {isVideo && cameraOn && userAvatarUrl && (
              <img
                src={userAvatarUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-cover scale-110 blur-md brightness-50"
              />
            )}
            <div className="absolute inset-0 bg-slate-950/35" />
            <div className="relative z-10 flex flex-col items-center gap-2 p-2">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-lg font-bold overflow-hidden shadow-lg border-2 border-white/30"
                style={{ backgroundColor: userAvatarColor }}
              >
                {userAvatarUrl ? (
                  <img src={userAvatarUrl} alt={userName} className="w-full h-full object-cover" />
                ) : (
                  userAvatarText
                )}
              </div>
              <div className="text-xs font-medium text-white drop-shadow truncate max-w-[100px]">
                {userName}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 可选字幕抽屉 */}
      {transcriptOpen && (
        <div className="mx-3 mb-2 max-h-40 bg-black/55 backdrop-blur-md rounded-2xl border border-white/15 flex flex-col overflow-hidden shrink-0">
          <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between text-[11px] text-white/75">
            <span>通话记录</span>
            <button type="button" onClick={() => setTranscriptOpen(false)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 text-xs">
            {transcript.length === 0 ? (
              <div className="text-white/45 text-center py-2">说点什么开始群聊通话吧</div>
            ) : (
              transcript.map((line, idx) => (
                <div key={idx} className="leading-snug">
                  <span className={line.speaker === 'user' ? 'text-sky-300 font-medium' : 'text-emerald-300 font-medium'}>
                    {line.name || (line.speaker === 'user' ? userName : '群友')}：
                  </span>
                  <span className="text-white/90">{line.text}</span>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>
        </div>
      )}

      {/* 底部输入 + 通话按钮 */}
      <div className="px-4 pb-6 pt-2 space-y-4 shrink-0 bg-gradient-to-t from-black/75 to-transparent">
        <form onSubmit={handleSendLine} className="flex items-center gap-2 max-w-[460px] mx-auto">
          <input
            type="text"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={replying ? '等待群友回应…' : '输入通话内容…'}
            disabled={replying}
            className="flex-1 px-3.5 py-2.5 rounded-full bg-white/15 border border-white/20 text-xs text-white placeholder-white/50 outline-none focus:border-white/50"
          />
          <button
            type="submit"
            disabled={replying || !draft.trim()}
            className="w-10 h-10 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
          >
            {replying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>

        <div className="flex items-center justify-around max-w-[380px] mx-auto">
          <button
            type="button"
            onClick={() => setMuted(v => !v)}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${muted ? 'bg-white text-slate-900' : 'bg-white/15 text-white'}`}>
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </div>
            <span className="text-[10px] text-white/75">{muted ? '已静音' : '麦克风'}</span>
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className="w-14 h-14 rounded-full bg-rose-500 hover:bg-rose-400 flex items-center justify-center shadow-lg">
              <PhoneOff className="w-6 h-6" />
            </div>
            <span className="text-[10px] text-white/75">挂断</span>
          </button>

          {isVideo ? (
            <button
              type="button"
              onClick={() => setCameraOn(v => !v)}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${cameraOn ? 'bg-white/15 text-white' : 'bg-white text-slate-900'}`}>
                {cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </div>
              <span className="text-[10px] text-white/75">{cameraOn ? '摄像头' : '已关闭'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSpeakerOn(v => !v)}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${speakerOn ? 'bg-white text-slate-900' : 'bg-white/15 text-white'}`}>
                {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </div>
              <span className="text-[10px] text-white/75">{speakerOn ? '免提' : '听筒'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
