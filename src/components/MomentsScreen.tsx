import React from 'react';
import { createPortal } from 'react-dom';
import { AppState, MomentPost, MomentComment } from '../types';
import { Heart, MessageSquare, Camera, Feather, X, Plus, Trash2, Loader2, Download } from 'lucide-react';
import { sounds } from '../utils/audio';
import { generateMomentReaction, generateMutualMomentInteractions } from '../utils/ai';
import { compressImageFile, TEST_ASSISTANT_ID } from '../utils/storage';
import { resolveComponentStyle } from '../utils/themeStyle';
import { saveExportFile } from '../utils/deviceTransfer';
import { useBackHandler } from '../utils/backNav';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  state: AppState;
  onUpdateMoments: (updater: MomentPost[] | ((prev: MomentPost[]) => MomentPost[])) => void;
  onCharacterPostMoment: () => Promise<{ errorMessage?: string } | void> | void;
  onUpdateMomentsCover: (imageUrl: string) => void;
}

export const MomentsScreen: React.FC<Props> = ({
  state,
  onUpdateMoments,
  onCharacterPostMoment,
  onUpdateMomentsCover,
}) => {
  const visibleChars = React.useMemo(
    () =>
      state.apiConfig.enableTestAssistant
        ? state.characters || []
        : (state.characters || []).filter(c => c.id !== TEST_ASSISTANT_ID),
    [state.characters, state.apiConfig.enableTestAssistant]
  );

  const character =
    visibleChars.find(c => c.id === state.activeCharacterId) ||
    visibleChars[0] || {
      id: '',
      name: 'TA',
      avatarText: 'TA',
      avatarUrl: '',
      avatarColor: '#5B8DEF',
      userNickname: '我',
      personality: '',
      catchphrase: '',
      taboos: '',
      greeting: '',
      additionalNotes: '',
      statusText: '在线',
      roleplayStyle: 'action_brackets' as const,
    };

  const userProfile = state.userProfile;
  const userDisplayName = userProfile?.name || '我';
  const { theme } = state;
  const moments = React.useMemo(
    () =>
      state.apiConfig.enableTestAssistant
        ? state.moments
        : state.moments.filter(m => m.characterId !== TEST_ASSISTANT_ID),
    [state.moments, state.apiConfig.enableTestAssistant]
  );
  const momentsRef = React.useRef(moments);
  momentsRef.current = moments;
  const coverStyle = resolveComponentStyle(theme, 'momentsCoverArea');
  const emptyBoxStyle = resolveComponentStyle(theme, 'momentsEmptyBox');
  const postCardStyle = resolveComponentStyle(theme, 'momentsPostCard');
  const imageFrameStyle = resolveComponentStyle(theme, 'momentsImageFrame');
  const commentBoxStyle = resolveComponentStyle(theme, 'momentsCommentBox');

  const [activeMenuPostId, setActiveMenuPostId] = React.useState<string | null>(null);
  const [commentingPostId, setCommentingPostId] = React.useState<string | null>(null);
  const [commentText, setCommentText] = React.useState('');
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [myPostText, setMyPostText] = React.useState('');
  const [myPostImage, setMyPostImage] = React.useState('');
  const [isGeneratingPost, setIsGeneratingPost] = React.useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = React.useState(false);
  const [postNotice, setPostNotice] = React.useState<string | null>(null);
  const [previewImage, setPreviewImage] = React.useState<string | null>(null);

  useBackHandler(Boolean(previewImage), () => setPreviewImage(null), 105);
  useBackHandler(createModalOpen, () => setCreateModalOpen(false), 100);
  useBackHandler(Boolean(confirmDeleteId), () => setConfirmDeleteId(null), 100);
  useBackHandler(confirmClearAll, () => setConfirmClearAll(false), 100);
  useBackHandler(Boolean(commentingPostId), () => setCommentingPostId(null), 85);
  useBackHandler(Boolean(activeMenuPostId), () => setActiveMenuPostId(null), 80);

  const handleToggleLike = (post: MomentPost) => {
    sounds.playSend();
    onUpdateMoments(prev =>
      prev.map(m => {
        if (m.id !== post.id) return m;
        const hasLiked = m.likes.includes(userDisplayName);
        const updatedLikes = hasLiked
          ? m.likes.filter(u => u !== userDisplayName)
          : [...m.likes, userDisplayName];
        return { ...m, likes: updatedLikes };
      })
    );
    setActiveMenuPostId(null);
  };

  const handleDeletePost = (postId: string) => {
    sounds.playSend();
    onUpdateMoments(prev => prev.filter(m => m.id !== postId));
    setConfirmDeleteId(null);
    setActiveMenuPostId(null);
  };

  const handleCharacterPostClick = async () => {
    if (isGeneratingPost) return;
    if (visibleChars.length === 0) {
      setPostNotice('暂无角色，请先创建角色卡');
      return;
    }
    setIsGeneratingPost(true);
    setPostNotice(null);
    try {
      const res = await onCharacterPostMoment();
      if (res && res.errorMessage) {
        setPostNotice(`已切换本地动态：${res.errorMessage}`);
      }
    } finally {
      setIsGeneratingPost(false);
    }
  };

  const handleClearAllMoments = () => {
    sounds.playSend();
    onUpdateMoments([]);
    setConfirmClearAll(false);
    setConfirmDeleteId(null);
    setActiveMenuPostId(null);
  };

  const handleSendComment = async (postId: string) => {
    const trimmed = commentText.trim();
    if (!trimmed) return;
    sounds.playSend();

    const targetPost = moments.find(m => m.id === postId);
    const targetChar = targetPost?.characterId
      ? state.characters.find(c => c.id === targetPost.characterId) || character
      : character;

    const newComment: MomentComment = {
      id: 'c_' + Date.now(),
      author: userDisplayName,
      content: trimmed,
      timestamp: Date.now(),
      isCharacter: false,
    };

    onUpdateMoments(prev =>
      prev.map(m => (m.id === postId ? { ...m, comments: [...m.comments, newComment] } : m))
    );
    setCommentText('');
    setCommentingPostId(null);
    setActiveMenuPostId(null);

    try {
      const reaction = await generateMomentReaction(
        state,
        targetPost?.content || '',
        'user_comment',
        trimmed,
        targetChar
      );

      setTimeout(async () => {
        const charComment: MomentComment = {
          id: 'c_r_' + Date.now(),
          author: targetChar.name || 'TA',
          content: reaction.text,
          timestamp: Date.now(),
          isCharacter: true,
        };
        sounds.playReceive();
        onUpdateMoments(prev =>
          prev.map(m => (m.id === postId ? { ...m, comments: [...m.comments, charComment] } : m))
        );

        if (targetPost) {
          const snapshotPost: MomentPost = {
            ...targetPost,
            comments: [...targetPost.comments, newComment, charComment],
          };
          try {
            const mutual = await generateMutualMomentInteractions(state, snapshotPost, momentsRef.current);
            if (mutual.likedByNames.length > 0 || mutual.newComments.length > 0) {
              sounds.playReceive();
              onUpdateMoments(prev =>
                prev.map(m => {
                  if (m.id !== postId) return m;
                  const mergedLikes = Array.from(new Set([...m.likes, ...mutual.likedByNames]));
                  return { ...m, likes: mergedLikes, comments: [...m.comments, ...mutual.newComments] };
                })
              );
            }
          } catch {
            // ignore mutual interaction error
          }
        }
      }, state.apiConfig.mode === 'api' ? 300 : 1200);
    } catch {
      // ignore reaction error
    }
  };

  const handleCreatePost = async () => {
    if (!myPostText.trim() && !myPostImage) return;
    sounds.playSend();
    const contentText = myPostText.trim();
    const newPost: MomentPost = {
      id: 'post_' + Date.now(),
      author: 'user',
      authorName: userDisplayName,
      authorAvatarText: userProfile?.avatarText || userDisplayName[0] || '我',
      authorAvatarUrl: userProfile?.avatarUrl,
      content: contentText,
      images: myPostImage ? [myPostImage] : undefined,
      timestamp: Date.now(),
      likes: [],
      comments: [],
    };
    onUpdateMoments(prev => [newPost, ...prev]);
    setMyPostText('');
    setMyPostImage('');
    setCreateModalOpen(false);

    try {
      const reaction = await generateMomentReaction(state, contentText, 'user_post', undefined, character);
      const charLikeName = character.name || 'TA';
      const firstComment: MomentComment = {
        id: 'c_auto_' + Date.now(),
        author: charLikeName,
        content: reaction.text,
        timestamp: Date.now(),
        isCharacter: true,
      };
      setTimeout(async () => {
        sounds.playReceive();
        onUpdateMoments(prev =>
          prev.map(p => {
            if (p.id === newPost.id) {
              return {
                ...p,
                likes: p.likes.includes(charLikeName) ? p.likes : [...p.likes, charLikeName],
                comments: [...p.comments, firstComment],
              };
            }
            return p;
          })
        );

        try {
          const snapshotPost: MomentPost = {
            ...newPost,
            likes: [charLikeName],
            comments: [firstComment],
          };
          const mutual = await generateMutualMomentInteractions(state, snapshotPost, [snapshotPost, ...momentsRef.current]);
          if (mutual.likedByNames.length > 0 || mutual.newComments.length > 0) {
            sounds.playReceive();
            onUpdateMoments(prev =>
              prev.map(p => {
                if (p.id !== newPost.id) return p;
                const mergedLikes = Array.from(new Set([...p.likes, ...mutual.likedByNames]));
                return { ...p, likes: mergedLikes, comments: [...p.comments, ...mutual.newComments] };
              })
            );
          }
        } catch {
          // ignore mutual moment error
        }
      }, state.apiConfig.mode === 'api' ? 400 : 1600);
    } catch {
      // ignore
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1080, 0.82);
      setMyPostImage(compressed);
    } catch {
      // ignore invalid image
    }
  };

  const handleCoverSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1280, 0.82);
      if (dataUrl) {
        onUpdateMomentsCover(dataUrl);
      }
    } catch {
      // ignore invalid cover
    }
  };

  return (
    <div className="flex flex-col h-full bg-transparent select-none overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        {/* 顶部封面贴顶展示（独立组件：momentsCoverArea，空与有动态共用），右上角悬浮胶囊操作 */}
        <div
          data-ui-component="momentsCoverArea"
          onClick={() => {
            if (state.momentsCoverImage) {
              setPreviewImage(state.momentsCoverImage);
            }
          }}
          className={`relative h-52 overflow-hidden group ${state.momentsCoverImage ? 'cursor-pointer' : ''}`}
          style={coverStyle.surfaceStyle}
        >
          {state.momentsCoverImage && (
            <img
              src={state.momentsCoverImage}
              alt="朋友圈封面"
              className="w-full h-full object-cover"
            />
          )}

          {/* 顶部轻量渐变遮罩保证悬浮按钮与名字清晰 */}
          <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/30 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/35 via-black/10 to-transparent pointer-events-none" />

          {/* 悬浮右上角动作胶囊：清空 / TA发动态 / 相机发动态 */}
          <div onClick={e => e.stopPropagation()} className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
            {moments.length > 0 && (
              confirmClearAll ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleClearAllMoments}
                    className="h-8 px-2.5 rounded-full bg-rose-500 text-white text-[11px] font-medium shadow-sm cursor-pointer"
                  >
                    确认清空
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="h-8 px-2.5 rounded-full bg-black/45 text-white text-[11px] backdrop-blur-md border border-white/25 cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="h-8 flex items-center gap-1 px-2.5 rounded-full bg-black/40 hover:bg-black/60 text-rose-200 text-[11px] font-medium backdrop-blur-md border border-white/25 cursor-pointer transition-colors"
                  title="一键清空朋友圈"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>清空</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={handleCharacterPostClick}
              disabled={isGeneratingPost}
              className="h-8 flex items-center gap-1 px-3 rounded-full bg-black/40 hover:bg-black/60 text-white text-[11px] font-medium backdrop-blur-md border border-white/25 transition-colors cursor-pointer disabled:opacity-60"
              title="让随机角色发一条动态"
            >
              {isGeneratingPost ? (
                <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin" />
              ) : (
                <Feather className="w-3.5 h-3.5 text-sky-300" />
              )}
              <span>{isGeneratingPost ? '发布中...' : 'TA发动态'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white backdrop-blur-md border border-white/25 flex items-center justify-center transition-colors cursor-pointer"
              title="发动态"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          {/* 封面上传与恢复按钮 */}
          <div onClick={e => e.stopPropagation()} className="absolute left-3 bottom-3 z-10 flex items-center gap-1.5">
            <label className="px-2.5 py-1 rounded-xl bg-black/40 hover:bg-black/60 text-white text-[10px] font-medium backdrop-blur-md border border-white/25 flex items-center gap-1 cursor-pointer transition-all">
              <Camera className="w-3 h-3" />
              <span>更换封面</span>
              <input type="file" accept="image/*" onChange={handleCoverSelect} className="hidden" />
            </label>
            {state.momentsCoverImage && (
              <button
                type="button"
                onClick={() => onUpdateMomentsCover('')}
                className="px-2 py-1 rounded-xl bg-white/75 hover:bg-white text-slate-700 text-[10px] font-medium backdrop-blur-md border border-white shadow-2xs cursor-pointer transition-all"
              >
                恢复
              </button>
            )}
          </div>

          <div onClick={e => e.stopPropagation()} className="absolute right-4 bottom-3 flex items-center gap-3 z-10">
            <span className="text-white font-bold text-sm drop-shadow">
              {userDisplayName}
            </span>
            <div
              className="w-16 h-16 rounded-2xl border-2 border-white shadow-lg overflow-hidden flex items-center justify-center font-bold text-white text-xl"
              style={{ backgroundColor: userProfile?.avatarColor || '#60a5fa' }}
            >
              {userProfile?.avatarUrl ? (
                <img src={userProfile.avatarUrl} alt={userDisplayName} className="w-full h-full object-cover" />
              ) : (
                userProfile?.avatarText || userDisplayName[0] || '我'
              )}
            </div>
          </div>
        </div>

        {/* 个性签名 */}
        <div className="px-5 py-2.5 text-right">
          <p className="text-xs italic opacity-80" style={{ color: theme.subtitleColor }}>
            {userProfile?.statusText || '所念皆星河，所爱皆是你。'}
          </p>
        </div>

        {/* 动态列表 */}
        <div className="px-3 pb-20 space-y-2.5">
          {postNotice && (
            <div className="px-3 py-2 rounded-2xl bg-amber-50/90 border border-amber-200/80 text-[11px] text-amber-800 flex items-center justify-between gap-2">
              <span className="truncate">{postNotice}</span>
              <button
                type="button"
                onClick={() => setPostNotice(null)}
                className="text-amber-600 hover:text-amber-900 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {moments.length === 0 ? (
            <div
              data-ui-component="momentsEmptyBox"
              className="text-center text-xs"
              style={{
                ...emptyBoxStyle.boxStyle,
                borderStyle: emptyBoxStyle.config.borderOpacity > 0.005 ? 'dashed' : 'none',
                color: emptyBoxStyle.config.textColor || theme.subtitleColor,
              }}
            >
              暂无动态
            </div>
          ) : (
            moments.map(post => {
              const isChar = post.author === 'character';
              const postChar = isChar
                ? state.characters?.find(c => c.id === post.characterId || c.name === post.authorName) || character
                : null;
              const avatarColor = isChar ? (postChar?.avatarColor || '#5B8DEF') : (userProfile?.avatarColor || '#60a5fa');
              const avatarUrl = isChar ? postChar?.avatarUrl : userProfile?.avatarUrl;
              const avatarText = isChar
                ? (postChar?.avatarText || post.authorAvatarText || post.authorName?.[0] || 'TA')
                : (userProfile?.avatarText || userDisplayName[0] || '我');
              const displayName = isChar ? post.authorName : userDisplayName;

              const isMenuOpen = activeMenuPostId === post.id;
              const hasLiked = post.likes.includes(userDisplayName);

              return (
                <div
                  key={post.id}
                  data-ui-component="momentsPostCard"
                  className="flex items-start gap-3 group"
                  style={postCardStyle.boxStyle}
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white text-xs shrink-0 overflow-hidden shadow-sm border border-white/60"
                    style={{ backgroundColor: avatarColor }}
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={displayName} className="w-full h-full object-cover" />
                    ) : (
                      avatarText
                    )}
                  </div>

                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-xs leading-none truncate" style={{ color: theme.userBubbleColor || theme.titleColor }}>
                        {displayName}
                      </div>
                      {confirmDeleteId === post.id ? (
                        <div className="flex items-center gap-1 text-[10px]">
                          <button
                            onClick={() => handleDeletePost(post.id)}
                            className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-medium cursor-pointer"
                          >
                            确认删除
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-0.5 rounded-full bg-white/80 text-slate-600 cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(post.id)}
                          className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:text-rose-500 transition-colors cursor-pointer"
                          style={{ color: theme.subtitleColor }}
                          title="删除此条朋友圈"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs leading-relaxed font-normal whitespace-pre-wrap" style={{ color: postCardStyle.textColor }}>
                      {post.content}
                    </p>

                    {post.images && post.images.length > 0 && (
                      <div className={post.images.length === 1 ? 'max-w-[210px] pt-1' : 'grid grid-cols-2 gap-1.5 max-w-[240px] pt-1'}>
                        {post.images.map((img, i) => (
                          <div
                            key={i}
                            data-ui-component="momentsImageFrame"
                            className="overflow-hidden"
                            style={imageFrameStyle.boxStyle}
                          >
                            <img
                              src={img}
                              alt="Moment"
                              onClick={() => setPreviewImage(img)}
                              className={`${post.images!.length === 1 ? 'w-full max-h-56' : 'w-full h-28'} object-cover block cursor-pointer`}
                              style={{ borderRadius: `${Math.max(0, (imageFrameStyle.config.radiusPx ?? 14) - 2)}px` }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 relative">
                      <span className="text-[10px] opacity-80" style={{ color: theme.subtitleColor }}>
                        {new Date(post.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>

                      <div className="relative">
                        <button
                          onClick={() => setActiveMenuPostId(isMenuOpen ? null : post.id)}
                          className="px-2 py-1 rounded-lg transition-colors flex items-center gap-0.5 cursor-pointer"
                          style={postCardStyle.pillButtonStyle}
                        >
                          <span className="w-1 h-1 rounded-full bg-current" />
                          <span className="w-1 h-1 rounded-full bg-current" />
                        </button>

                        {isMenuOpen && (
                          <div className="absolute right-8 top-[-6px] bg-slate-800/90 backdrop-blur-md rounded-xl px-2.5 py-1.5 flex items-center gap-2.5 text-white text-xs shadow-xl animate-fade-in z-20">
                            <button
                              onClick={() => handleToggleLike(post)}
                              className="flex items-center gap-1 hover:text-rose-300 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Heart className={`w-3.5 h-3.5 ${hasLiked ? 'fill-rose-400 text-rose-400' : ''}`} />
                              <span>{hasLiked ? '取消' : '赞'}</span>
                            </button>
                            <div className="w-[1px] h-3 bg-white/20" />
                            <button
                              onClick={() => {
                                setCommentingPostId(post.id);
                                setActiveMenuPostId(null);
                              }}
                              className="flex items-center gap-1 hover:text-sky-300 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>评论</span>
                            </button>
                            <div className="w-[1px] h-3 bg-white/20" />
                            <button
                              onClick={() => handleDeletePost(post.id)}
                              className="flex items-center gap-1 text-rose-300 hover:text-rose-200 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>删除</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {(post.likes.length > 0 || post.comments.length > 0) && (
                      <div
                        data-ui-component="momentsCommentBox"
                        className="space-y-1.5 text-xs"
                        style={{
                          ...commentBoxStyle.boxStyle,
                          color: commentBoxStyle.textColor,
                        }}
                      >
                        {post.likes.length > 0 && (
                          <div
                            className="flex items-center gap-1.5 text-[11px] pb-1 border-b"
                            style={{
                              color: theme.userBubbleColor || commentBoxStyle.textColor,
                              borderColor: commentBoxStyle.config.borderColor || theme.bubbleBorderColor,
                            }}
                          >
                            <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500 shrink-0" />
                            <span>{post.likes.join('，')}</span>
                          </div>
                        )}

                        {post.comments.length > 0 && (
                          <div className="space-y-1 pt-0.5">
                            {post.comments.map(c => (
                              <div key={c.id} className="leading-snug">
                                <span className="font-semibold" style={{ color: theme.userBubbleColor || commentBoxStyle.textColor }}>{c.author}: </span>
                                <span style={{ color: commentBoxStyle.textColor }}>{c.content}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {commentingPostId === post.id && (
                      <div className="flex items-center gap-2 pt-2 animate-fade-in">
                        <input
                          type="text"
                          autoFocus
                          value={commentText}
                          onChange={e => setCommentText(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleSendComment(post.id);
                          }}
                          placeholder="说点什么..."
                          className="weimian-input flex-1 px-3 py-1.5 rounded-full text-xs outline-none"
                          style={commentBoxStyle.pillButtonStyle}
                        />
                        <button
                          onClick={() => handleSendComment(post.id)}
                          className="px-3 py-1.5 rounded-full text-white font-medium text-xs cursor-pointer"
                          style={{ backgroundColor: theme.userBubbleColor }}
                        >
                          发送
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 发布动态弹窗 */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white/95 backdrop-blur-xl rounded-3xl p-5 shadow-2xl space-y-4 border border-white">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-slate-800">发表新动态</span>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ExpandableTextarea
              modalTitle="发表新动态"
              value={myPostText}
              onChange={e => setMyPostText(e.target.value)}
              placeholder="这一刻的想法..."
              rows={4}
              className="w-full p-3 rounded-2xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500 leading-relaxed"
            />

            <div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input type="file" accept="image/*" onChange={handleImageSelect} className="hidden" />
                <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 flex flex-col items-center justify-center text-slate-400 transition-colors">
                  <Plus className="w-5 h-5" />
                  <span className="text-[10px]">配图</span>
                </div>
                {myPostImage && (
                  <img
                    src={myPostImage}
                    alt="Preview"
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200"
                  />
                )}
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleCreatePost}
                disabled={!myPostText.trim() && !myPostImage}
                className="px-5 py-2 rounded-xl text-white font-medium text-xs disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: theme.userBubbleColor }}
              >
                发表
              </button>
            </div>
          </div>
        </div>
      )}

      {previewImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPreviewImage(null)}
            className="fixed inset-0 z-[9999] bg-black/92 flex flex-col items-center justify-center p-4 cursor-pointer"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="absolute top-4 right-4 z-10 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  const extMatch = previewImage.match(/^data:image\/([a-zA-Z0-9+]+);/);
                  const ext = extMatch ? (extMatch[1] === 'jpeg' ? 'jpg' : extMatch[1]) : 'png';
                  void saveExportFile({
                    filename: `weimian_moment_${Date.now()}.${ext}`,
                    dataUrl: previewImage,
                    mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
                  });
                }}
                className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>保存图片</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-md cursor-pointer"
                title="关闭大图"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImage}
              alt="Moment full view"
              className="max-w-[94vw] max-h-[82vh] w-auto h-auto object-contain rounded-2xl shadow-2xl"
            />
          </div>,
          document.body
        )}
    </div>
  );
};
