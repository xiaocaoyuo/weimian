export interface CoWriteParagraph {
  id: string;
  authorType: 'user' | 'character';
  authorId: string;
  authorName: string;
  content: string;
  createdAt: number;
}

export interface CoWriteStory {
  id: string;
  title: string;
  premise: string;
  participantIds: string[];
  paragraphs: CoWriteParagraph[];
  autoEnabled: boolean;
  nextTurn: 'user' | 'character';
  waitingUserSince?: number;
  nextAutoAt?: number;
  updatedAt: number;
}

export const COWRITE_STORAGE_KEY = 'weimian_cowrite_novels_v1';

export function loadCoWriteStories(): CoWriteStory[] {
  try {
    const raw = localStorage.getItem(COWRITE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCoWriteStories(stories: CoWriteStory[]) {
  try {
    localStorage.setItem(COWRITE_STORAGE_KEY, JSON.stringify(stories));
  } catch {
    // ignore storage errors
  }
}

/**
 * 仅当玩家在聊天中主动提到小说/续写/共写剧情或书名时，才向角色唤醒对应小说内容（平时不主动提及）。
 */
export function shouldInjectCoWriteContext(userText: string): boolean {
  const t = (userText || '').trim();
  if (!t) return false;
  if (/(小说|续写|共写|接龙|写的那段|书里|剧情|章节|主角|桥段|故事线|大纲)/.test(t)) {
    return true;
  }
  const stories = loadCoWriteStories();
  return stories.some(s => {
    const title = s.title?.trim();
    return Boolean(title && title.length >= 2 && t.includes(title));
  });
}

/**
 * 为指定角色构建共写小说记忆摘要，供玩家主动讨论小说时按需唤醒。
 */
export function buildCoWriteDigestForCharacter(charId: string, maxStories = 2): string {
  const stories = loadCoWriteStories();
  if (stories.length === 0) return '';

  const related = stories
    .filter(s => s.participantIds.includes(charId) && s.paragraphs.length > 0)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, maxStories);

  if (related.length === 0) return '';

  const lines = related.map(story => {
    const tail = story.paragraphs
      .slice(-4)
      .map(p => `${p.authorName}：${p.content.slice(0, 140)}`)
      .join(' / ');
    return `《${story.title}》${story.premise ? `（设定：${story.premise.slice(0, 80)}）` : ''}近期段落：${tail}`;
  });

  return `【共写小说相关内容（仅在玩家主动聊到时讨论）】\n${lines.join('\n')}`;
}
