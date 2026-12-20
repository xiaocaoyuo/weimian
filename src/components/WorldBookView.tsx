import React from 'react';
import {
  ApiConfig,
  CharacterCard,
  PromptMode,
  ThemeColors,
  WorldBookBook,
  WorldBookEntry,
  WorldBookPosition,
  WorldBookSelectiveLogic,
} from '../types';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Edit2,
  BookOpen,
  Download,
  Upload,
  Check,
  Power,
  FlaskConical,
  ChevronDown,
  ChevronUp,
  Pencil,
  X,
} from 'lucide-react';
import {
  dedupeWorldBookEntries,
  DEFAULT_WORLD_BOOK_ID,
  exportWorldBookJson,
  pruneOrphanedAndDuplicateWorldBookEntries,
} from '../utils/storage';
import { getActiveWorldBookEntries } from '../utils/ai';
import { resolveThemeBars } from '../utils/themeStyle';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  worldBook: WorldBookEntry[];
  characters?: CharacterCard[];
  activeCharacterId?: string;
  apiConfig?: ApiConfig;
  theme?: ThemeColors;
  onUpdate: (entries: WorldBookEntry[]) => void;
  onUpdateApiConfig?: (config: ApiConfig) => void;
  onClose: () => void;
}

export const WorldBookView: React.FC<Props> = ({
  worldBook,
  characters = [],
  activeCharacterId,
  apiConfig,
  theme,
  onUpdate,
  onUpdateApiConfig,
  onClose,
}) => {
  const bars = resolveThemeBars(theme);
  const cleanWorldBook = React.useMemo(() => dedupeWorldBookEntries(worldBook), [worldBook]);
  const wbAudit = React.useMemo(
    () => pruneOrphanedAndDuplicateWorldBookEntries(worldBook, characters),
    [worldBook, characters]
  );
  const orphanEntries = React.useMemo(() => {
    const validCharIds = new Set(characters.map(c => c.id));
    return cleanWorldBook.filter(w => {
      const isGlobal = !w.characterId || w.characterId === 'global';
      return !isGlobal && !validCharIds.has(w.characterId!);
    });
  }, [cleanWorldBook, characters]);

  const globalBooks = React.useMemo<WorldBookBook[]>(() => {
    const raw = apiConfig?.worldBooks;
    if (Array.isArray(raw) && raw.length > 0) return raw;
    return [{ id: DEFAULT_WORLD_BOOK_ID, name: '默认全局世界书', createdAt: 0 }];
  }, [apiConfig?.worldBooks]);

  const activeGlobalBookId = React.useMemo(() => {
    if (apiConfig?.activeWorldBookId && globalBooks.some(b => b.id === apiConfig.activeWorldBookId)) {
      return apiConfig.activeWorldBookId;
    }
    return globalBooks[0]?.id || DEFAULT_WORLD_BOOK_ID;
  }, [apiConfig?.activeWorldBookId, globalBooks]);

  const activeGlobalBook =
    globalBooks.find(b => b.id === activeGlobalBookId) ||
    globalBooks[0] || { id: DEFAULT_WORLD_BOOK_ID, name: '默认全局世界书', createdAt: 0 };

  const defaultCharScope = activeCharacterId || characters[0]?.id || 'global';
  const [selectedScopeCharId, setSelectedScopeCharId] = React.useState<string>(defaultCharScope);
  const [selectedModeFilter, setSelectedModeFilter] = React.useState<'all' | PromptMode>('all');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState('');
  const [keywordsStr, setKeywordsStr] = React.useState('');
  const [secondaryKeysStr, setSecondaryKeysStr] = React.useState('');
  const [selectiveLogic, setSelectiveLogic] = React.useState<WorldBookSelectiveLogic>('AND_ANY');
  const [content, setContent] = React.useState('');
  const [isConstant, setIsConstant] = React.useState(false);
  const [modeScope, setModeScope] = React.useState<'all' | PromptMode>('all');
  const [position, setPosition] = React.useState<WorldBookPosition>('after_char');
  const [depth, setDepth] = React.useState(4);
  const [injectionRole, setInjectionRole] = React.useState<'system' | 'user' | 'assistant'>('system');
  const [order, setOrder] = React.useState(100);
  const [probability, setProbability] = React.useState(100);
  const [scanDepthOverride, setScanDepthOverride] = React.useState<string>('');
  const [sticky, setSticky] = React.useState(0);
  const [cooldown, setCooldown] = React.useState(0);
  const [delay, setDelay] = React.useState(0);
  const [recursive, setRecursive] = React.useState(true);
  const [characterId, setCharacterId] = React.useState(defaultCharScope);
  const [caseSensitive, setCaseSensitive] = React.useState(false);
  const [matchWholeWords, setMatchWholeWords] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [testScanInput, setTestScanInput] = React.useState('');
  const [importFeedback, setImportFeedback] = React.useState<string | null>(null);
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>({});
  const [editorExpanded, setEditorExpanded] = React.useState<boolean>(true);
  const [newBookName, setNewBookName] = React.useState('');
  const [showNewBookInput, setShowNewBookInput] = React.useState(false);
  const [renamingBook, setRenamingBook] = React.useState(false);
  const [renameBookDraft, setRenameBookDraft] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);

  const selectedCharName =
    selectedScopeCharId === 'global'
      ? activeGlobalBook.name
      : selectedScopeCharId === '__orphans__'
      ? '残留世界书'
      : characters.find(c => c.id === selectedScopeCharId)?.name || '当前角色';

  const commitWorldBookUpdate = (nextEntries: WorldBookEntry[]) => {
    onUpdate(dedupeWorldBookEntries(nextEntries));
  };

  React.useEffect(() => {
    if (selectedScopeCharId === '__orphans__' && orphanEntries.length === 0) {
      setSelectedScopeCharId(characters[0]?.id || 'global');
    }
  }, [selectedScopeCharId, orphanEntries.length, characters]);

  const handleOneClickCleanup = () => {
    onUpdate(wbAudit.cleaned);
    if (selectedScopeCharId === '__orphans__') {
      const fallbackScope = characters[0]?.id || 'global';
      setSelectedScopeCharId(fallbackScope);
      resetForm(fallbackScope);
    }
    const parts: string[] = [];
    if (wbAudit.removedOrphanCount > 0) parts.push(`${wbAudit.removedOrphanCount} 条已删角色残留`);
    if (wbAudit.removedDuplicateCount > 0) parts.push(`${wbAudit.removedDuplicateCount} 条重复条目`);
    setImportFeedback(
      parts.length > 0 ? `已一键清理：${parts.join('、')}` : '当前没有发现残留或重复的世界书条目。'
    );
    setTimeout(() => setImportFeedback(null), 3500);
  };

  const handleSelectGlobalBook = (bookId: string) => {
    if (!apiConfig || !onUpdateApiConfig) return;
    setRenamingBook(false);
    onUpdateApiConfig({
      ...apiConfig,
      worldBooks: globalBooks,
      activeWorldBookId: bookId,
    });
  };

  const handleCreateGlobalBook = () => {
    if (!apiConfig || !onUpdateApiConfig) return;
    const cleanName = newBookName.trim() || `全局世界书 ${globalBooks.length + 1}`;
    const newId = 'wb_book_' + Date.now();
    const nextBooks: WorldBookBook[] = [
      ...globalBooks,
      { id: newId, name: cleanName, createdAt: Date.now() },
    ];
    onUpdateApiConfig({
      ...apiConfig,
      worldBooks: nextBooks,
      activeWorldBookId: newId,
    });
    setNewBookName('');
    setShowNewBookInput(false);
    setImportFeedback(`已新建并切换至全局世界书「${cleanName}」`);
    setTimeout(() => setImportFeedback(null), 2600);
  };

  const handleCommitRenameBook = () => {
    if (!apiConfig || !onUpdateApiConfig) return;
    const clean = renameBookDraft.trim();
    if (!clean) {
      setRenamingBook(false);
      return;
    }
    const nextBooks = globalBooks.map(b =>
      b.id === activeGlobalBook.id ? { ...b, name: clean } : b
    );
    onUpdateApiConfig({
      ...apiConfig,
      worldBooks: nextBooks,
      activeWorldBookId: activeGlobalBook.id,
    });
    setRenamingBook(false);
  };

  const handleDeleteGlobalBook = (bookId: string) => {
    if (!apiConfig || !onUpdateApiConfig || globalBooks.length <= 1) return;
    const remaining = globalBooks.filter(b => b.id !== bookId);
    const nextActiveId =
      activeGlobalBookId === bookId ? remaining[0]?.id || DEFAULT_WORLD_BOOK_ID : activeGlobalBookId;
    onUpdateApiConfig({
      ...apiConfig,
      worldBooks: remaining,
      activeWorldBookId: nextActiveId,
    });
    const nextEntries = cleanWorldBook.filter(w => {
      const isGlobal = !w.characterId || w.characterId === 'global';
      if (!isGlobal) return true;
      return (w.bookId || DEFAULT_WORLD_BOOK_ID) !== bookId;
    });
    commitWorldBookUpdate(nextEntries);
  };

  const resetForm = (scopeOverride?: string, modeOverride?: 'all' | PromptMode) => {
    setEditingId(null);
    setTitle('');
    setKeywordsStr('');
    setSecondaryKeysStr('');
    setSelectiveLogic('AND_ANY');
    setContent('');
    setIsConstant(false);
    setModeScope(modeOverride ?? selectedModeFilter);
    setPosition('after_char');
    setDepth(4);
    setInjectionRole('system');
    setOrder(100);
    setProbability(100);
    setScanDepthOverride('');
    setSticky(0);
    setCooldown(0);
    setDelay(0);
    setRecursive(true);
    setCharacterId(scopeOverride ?? (selectedScopeCharId === '__orphans__' ? 'global' : selectedScopeCharId));
    setCaseSensitive(false);
    setMatchWholeWords(false);
  };

  const handleSave = () => {
    if (!title.trim() || !content.trim()) return;

    const keywords = keywordsStr
      .split(/[,，、\n]+/)
      .map(k => k.trim())
      .filter(Boolean);

    const secondaryKeys = secondaryKeysStr
      .split(/[,，、\n]+/)
      .map(k => k.trim())
      .filter(Boolean);

    const parsedScanDepth = scanDepthOverride.trim() ? Math.max(1, Number(scanDepthOverride)) : undefined;

    const normalizedCharacterId = characterId === '__orphans__' ? 'global' : characterId;
    const targetIsGlobal = !normalizedCharacterId || normalizedCharacterId === 'global';
    const targetBookId = targetIsGlobal ? activeGlobalBookId : undefined;

    if (editingId) {
      const updated = cleanWorldBook.map(w =>
        w.id === editingId
          ? {
              ...w,
              bookId: targetIsGlobal ? (w.bookId || targetBookId) : undefined,
              title: title.trim(),
              keywords,
              secondaryKeys,
              selectiveLogic,
              content: content.trim(),
              isConstant,
              modeScope,
              position,
              depth,
              injectionRole,
              order,
              probability: Math.max(0, Math.min(100, probability)),
              scanDepth: parsedScanDepth,
              sticky: Math.max(0, sticky),
              cooldown: Math.max(0, cooldown),
              delay: Math.max(0, delay),
              recursive,
              characterId: targetIsGlobal ? undefined : normalizedCharacterId,
              caseSensitive,
              matchWholeWords,
              updatedAt: Date.now(),
            }
          : w
      );
      commitWorldBookUpdate(updated);
      setExpandedIds(prev => ({ ...prev, [editingId]: true }));
    } else {
      const newEntry: WorldBookEntry = {
        id: 'wb_' + Date.now(),
        bookId: targetBookId,
        title: title.trim(),
        keywords,
        secondaryKeys,
        selectiveLogic,
        content: content.trim(),
        isConstant,
        enabled: true,
        modeScope,
        position,
        depth,
        injectionRole,
        order,
        probability: Math.max(0, Math.min(100, probability)),
        scanDepth: parsedScanDepth,
        sticky: Math.max(0, sticky),
        cooldown: Math.max(0, cooldown),
        delay: Math.max(0, delay),
        recursive,
        characterId: targetIsGlobal ? undefined : normalizedCharacterId,
        caseSensitive,
        matchWholeWords,
        updatedAt: Date.now(),
      };
      commitWorldBookUpdate([newEntry, ...cleanWorldBook]);
      setExpandedIds(prev => ({ ...prev, [newEntry.id]: true }));
    }
    resetForm();
  };

  const handleEditClick = (item: WorldBookEntry) => {
    setEditingId(item.id);
    setEditorExpanded(true);
    setTitle(item.title);
    setKeywordsStr(item.keywords.join(', '));
    setSecondaryKeysStr((item.secondaryKeys || []).join(', '));
    setSelectiveLogic(item.selectiveLogic || 'AND_ANY');
    setContent(item.content);
    setIsConstant(item.isConstant);
    setModeScope(item.modeScope || 'all');
    setPosition(item.position || 'after_char');
    setDepth(item.depth ?? 4);
    setInjectionRole(item.injectionRole || 'system');
    setOrder(item.order ?? 100);
    setProbability(item.probability ?? 100);
    setScanDepthOverride(typeof item.scanDepth === 'number' ? String(item.scanDepth) : '');
    setSticky(item.sticky ?? 0);
    setCooldown(item.cooldown ?? 0);
    setDelay(item.delay ?? 0);
    setRecursive(item.recursive !== false);
    setCharacterId(item.characterId || '');
    setCaseSensitive(Boolean(item.caseSensitive));
    setMatchWholeWords(Boolean(item.matchWholeWords));
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleEnabled = (id: string) => {
    commitWorldBookUpdate(cleanWorldBook.map(w => (w.id === id ? { ...w, enabled: w.enabled === false } : w)));
  };

  const handleDelete = (id: string) => {
    commitWorldBookUpdate(cleanWorldBook.filter(w => w.id !== id));
    if (editingId === id) resetForm();
  };

  const mapStPosition = (pos: unknown): WorldBookPosition => {
    if (pos === 0 || pos === 'before_char') return 'before_char';
    if (pos === 2 || pos === 5 || pos === 'before_example') return 'before_example';
    if (pos === 3 || pos === 6 || pos === 'after_example') return 'after_example';
    if (pos === 4 || pos === 'at_depth') return 'at_depth';
    return 'after_char';
  };

  const mapStRole = (role: unknown): 'system' | 'user' | 'assistant' => {
    if (role === 1 || role === 'user') return 'user';
    if (role === 2 || role === 'assistant') return 'assistant';
    return 'system';
  };

  const mapStLogic = (logic: unknown): WorldBookSelectiveLogic => {
    if (logic === 1 || logic === 'NOT_ALL') return 'NOT_ALL';
    if (logic === 2 || logic === 'NOT_ANY') return 'NOT_ANY';
    if (logic === 3 || logic === 'AND_ALL') return 'AND_ALL';
    return 'AND_ANY';
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const text = ev.target?.result as string;
        const parsed = JSON.parse(text);

        // 支持 SillyTavern World Info 标准格式 ({ entries: { "0": {...} } }) 以及数组格式
        let rawList: Record<string, unknown>[] = [];
        if (Array.isArray(parsed)) {
          rawList = parsed;
        } else if (parsed && typeof parsed === 'object' && parsed.entries) {
          rawList = Array.isArray(parsed.entries)
            ? parsed.entries
            : Object.values(parsed.entries);
        } else {
          throw new Error('不支持的 JSON 结构');
        }

        const importedScopeIsGlobal = selectedScopeCharId === 'global';
        const importedBookName =
          !Array.isArray(parsed) && parsed && typeof parsed === 'object' && typeof parsed.name === 'string'
            ? parsed.name.trim()
            : '';

        let targetImportBookId = activeGlobalBookId;
        let targetScopeLabel = selectedCharName;
        if (importedScopeIsGlobal && importedBookName && apiConfig && onUpdateApiConfig) {
          const existingBook = globalBooks.find(b => b.name === importedBookName);
          if (existingBook) {
            targetImportBookId = existingBook.id;
            onUpdateApiConfig({
              ...apiConfig,
              worldBooks: globalBooks,
              activeWorldBookId: existingBook.id,
            });
            targetScopeLabel = existingBook.name;
          } else {
            const newBkId = 'wb_book_' + Date.now();
            targetImportBookId = newBkId;
            onUpdateApiConfig({
              ...apiConfig,
              worldBooks: [...globalBooks, { id: newBkId, name: importedBookName, createdAt: Date.now() }],
              activeWorldBookId: newBkId,
            });
            targetScopeLabel = importedBookName;
          }
        }

        const valid: WorldBookEntry[] = rawList.map((item, idx) => {
          const rawKey = item.key ?? item.keys ?? item.keywords;
          const keywords = Array.isArray(rawKey)
            ? rawKey.map(String)
            : typeof rawKey === 'string'
            ? rawKey.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean)
            : [];

          const rawSec = item.keysecondary ?? item.secondaryKeys;
          const secondaryKeys = Array.isArray(rawSec)
            ? rawSec.map(String)
            : typeof rawSec === 'string'
            ? rawSec.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean)
            : [];

          const resolvedCharId =
            typeof item.characterId === 'string' && item.characterId
              ? item.characterId
              : selectedScopeCharId;
          const resolvedIsGlobal = !resolvedCharId || resolvedCharId === 'global';

          return {
            id: String(item.id || `wb_imp_${Date.now()}_${idx}`),
            bookId: resolvedIsGlobal
              ? typeof item.bookId === 'string' && item.bookId
                ? item.bookId
                : targetImportBookId
              : undefined,
            title: String(item.comment || item.title || keywords[0] || `酒馆条目 #${idx + 1}`),
            keywords,
            secondaryKeys,
            selectiveLogic: mapStLogic(item.selectiveLogic),
            content: String(item.content || item.entry || ''),
            isConstant: Boolean(item.isConstant ?? item.constant),
            enabled: item.disable === true ? false : item.enabled !== false,
            modeScope:
              item.modeScope === 'wechat' || item.modeScope === 'novel'
                ? item.modeScope
                : selectedModeFilter,
            position: mapStPosition(item.position),
            depth: typeof item.depth === 'number' ? item.depth : 4,
            injectionRole: mapStRole(item.role ?? item.injectionRole),
            order: typeof item.order === 'number' ? item.order : 100,
            probability: typeof item.probability === 'number' ? item.probability : 100,
            scanDepth: typeof item.scanDepth === 'number' ? item.scanDepth : undefined,
            sticky: typeof item.sticky === 'number' ? item.sticky : 0,
            cooldown: typeof item.cooldown === 'number' ? item.cooldown : 0,
            delay: typeof item.delay === 'number' ? item.delay : 0,
            recursive: item.excludeRecursion === true ? false : item.recursive !== false,
            characterId: resolvedCharId,
            caseSensitive: Boolean(item.caseSensitive),
            matchWholeWords: Boolean(item.matchWholeWords),
            updatedAt: Date.now(),
          };
        });

        const mergedDeduped = dedupeWorldBookEntries([...valid, ...cleanWorldBook]);
        const actualAdded = Math.max(0, mergedDeduped.length - cleanWorldBook.length);
        onUpdate(mergedDeduped);
        e.target.value = '';
        if (valid.length <= 3) {
          setExpandedIds(prev => {
            const next = { ...prev };
            valid.forEach(v => {
              next[v.id] = true;
            });
            return next;
          });
        }
        setImportFeedback(
          actualAdded < valid.length
            ? `已为「${targetScopeLabel}」同步 ${actualAdded} 条新设定（自动去重跳过 ${valid.length - actualAdded} 条重复条目）`
            : `成功为「${targetScopeLabel}」导入 ${valid.length} 条世界书设定（兼容 SillyTavern 格式）`
        );
        setTimeout(() => setImportFeedback(null), 3500);
      } catch {
        setImportFeedback('导入失败：请确认文件是有效的 SillyTavern 世界书 JSON 或数组 JSON。');
      }
    };
    reader.readAsText(file);
  };

  const scopedEntries = React.useMemo(() => {
    const validCharIds = new Set(characters.map(c => c.id));
    return cleanWorldBook.filter(w => {
      if (selectedScopeCharId === '__orphans__') {
        const isGlobal = !w.characterId || w.characterId === 'global';
        if (isGlobal || validCharIds.has(w.characterId!)) return false;
      } else if (selectedScopeCharId === 'global') {
        const isGlobal = !w.characterId || w.characterId === 'global';
        if (!isGlobal) return false;
        const entryBookId = w.bookId || DEFAULT_WORLD_BOOK_ID;
        if (entryBookId !== activeGlobalBookId) return false;
      } else {
        if (w.characterId !== selectedScopeCharId) return false;
      }
      if (selectedModeFilter === 'all') return true;
      const scope = w.modeScope || 'all';
      return scope === 'all' || scope === selectedModeFilter;
    });
  }, [cleanWorldBook, characters, selectedScopeCharId, activeGlobalBookId, selectedModeFilter]);

  const simulatedMatchedIds = React.useMemo(() => {
    if (!testScanInput.trim() || selectedScopeCharId === '__orphans__') return new Set<string>();
    const active = getActiveWorldBookEntries(
      cleanWorldBook,
      testScanInput,
      selectedScopeCharId === 'global' ? undefined : selectedScopeCharId,
      true,
      selectedModeFilter === 'all' ? undefined : selectedModeFilter,
      { activeGlobalBookId }
    );
    return new Set(active.map(e => e.id));
  }, [cleanWorldBook, testScanInput, selectedScopeCharId, activeGlobalBookId, selectedModeFilter]);

  const filteredEntries = scopedEntries.filter(w =>
    w.title.toLowerCase().includes(search.toLowerCase()) ||
    w.keywords.some(k => k.toLowerCase().includes(search.toLowerCase())) ||
    w.content.toLowerCase().includes(search.toLowerCase())
  );

  const posLabelMap: Record<WorldBookPosition, string> = {
    before_char: '角色定义前',
    after_char: '角色定义后',
    before_example: '对话示例前',
    after_example: '对话示例后',
    at_depth: '@D 历史深度',
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶栏 */}
      <div
        className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 transition-all"
        style={{ ...bars.topNavStyle, color: bars.navTextColor }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/40 active:scale-95 transition-all cursor-pointer shrink-0"
            style={{ color: bars.navTextColor }}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-slate-400/30 mx-0.5" />
          <BookOpen className="w-4 h-4 text-amber-600 shrink-0" />
          <h2 className="font-bold text-sm truncate" style={{ color: bars.navTextColor }}>
            {selectedCharName} · 世界书 ({scopedEntries.length})
          </h2>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            type="file"
            ref={fileInputRef}
            accept=".json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium hover:opacity-85 transition-all cursor-pointer"
            style={bars.inputStyle}
            title="支持导入 SillyTavern Lorebook JSON"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入</span>
          </button>
          <button
            onClick={() => exportWorldBookJson(scopedEntries, 'sillytavern')}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium hover:opacity-85 transition-all cursor-pointer"
            style={bars.inputStyle}
            title="导出兼容 SillyTavern 的 JSON 文件"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出酒馆</span>
          </button>
        </div>
      </div>

      {/* 按人物分栏选择器 */}
      <div
        className="px-4 py-2.5 flex items-center gap-2 overflow-x-auto hide-scrollbar shrink-0 transition-all"
        style={bars.subBarStyle}
      >
        {characters.map(c => {
          const count = cleanWorldBook.filter(w => w.characterId === c.id).length;
          const active = selectedScopeCharId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedScopeCharId(c.id);
                resetForm(c.id);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer border ${
                active
                  ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                  : 'hover:opacity-90'
              }`}
              style={active ? undefined : bars.inputStyle}
            >
              <span
                className="w-4 h-4 rounded-full text-[10px] flex items-center justify-center text-white font-bold overflow-hidden"
                style={{ backgroundColor: c.avatarColor }}
              >
                {c.avatarUrl ? (
                  <img src={c.avatarUrl} alt={c.name} className="w-full h-full object-cover" />
                ) : (
                  c.avatarText || c.name?.[0] || 'T'
                )}
              </span>
              <span>{c.name || '未命名'}</span>
              <span className={`text-[10px] ${active ? 'text-amber-100' : 'opacity-65'}`}>
                ({count})
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setSelectedScopeCharId('global');
            resetForm('global');
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer border ${
            selectedScopeCharId === 'global'
              ? 'bg-slate-800 text-white border-slate-700 shadow-sm'
              : 'hover:opacity-90'
          }`}
          style={selectedScopeCharId === 'global' ? undefined : bars.inputStyle}
        >
          全局世界书 ({cleanWorldBook.filter(w => (!w.characterId || w.characterId === 'global') && (w.bookId || DEFAULT_WORLD_BOOK_ID) === activeGlobalBookId).length})
        </button>
        {orphanEntries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSelectedScopeCharId('__orphans__');
              resetForm('global');
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer border ${
              selectedScopeCharId === '__orphans__'
                ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                : 'bg-rose-50/95 text-rose-700 border-rose-200 hover:bg-rose-100'
            }`}
          >
            残留 ({orphanEntries.length})
          </button>
        )}
      </div>

      {/* 残留 / 重复词条一键清理提示条 */}
      {(wbAudit.removedOrphanCount > 0 || wbAudit.removedDuplicateCount > 0) && (
        <div className="px-4 py-2 bg-rose-50/95 border-b border-rose-200 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-medium text-rose-800 leading-snug">
            检测到
            {wbAudit.removedOrphanCount > 0 ? ` ${wbAudit.removedOrphanCount} 条已删角色残留` : ''}
            {wbAudit.removedOrphanCount > 0 && wbAudit.removedDuplicateCount > 0 ? '、' : ''}
            {wbAudit.removedDuplicateCount > 0 ? ` ${wbAudit.removedDuplicateCount} 条重复词条` : ''}
            ，清理后可释放存储并避免重复注入。
          </span>
          <button
            type="button"
            onClick={handleOneClickCleanup}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer active:scale-95 transition-all"
          >
            一键清理
          </button>
        </div>
      )}

      {/* 全局世界书命名分册切换区：选中哪本即启用哪本，下方仅显示该书条目 */}
      {selectedScopeCharId === 'global' && (
        <div
          className="px-4 py-2 space-y-2 border-b border-white/40 shrink-0"
          style={bars.subBarStyle}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-semibold" style={{ color: bars.navTextColor }}>
              当前生效全局世界书：{activeGlobalBook.name}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRenameBookDraft(activeGlobalBook.name);
                  setRenamingBook(v => !v);
                }}
                className="px-2 py-1 rounded-lg border text-[10px] font-medium flex items-center gap-1 cursor-pointer hover:opacity-85"
                style={bars.inputStyle}
              >
                <Pencil className="w-3 h-3" />
                <span>重命名</span>
              </button>
              {globalBooks.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDeleteGlobalBook(activeGlobalBook.id)}
                  className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50/90 text-rose-600 text-[10px] font-medium flex items-center gap-1 cursor-pointer hover:bg-rose-100"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>删本册</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNewBookInput(v => !v)}
                className="px-2 py-1 rounded-lg bg-amber-600 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer hover:bg-amber-700"
              >
                <Plus className="w-3 h-3" />
                <span>新建世界书</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
            {globalBooks.map(book => {
              const isAct = book.id === activeGlobalBookId;
              const bookCount = cleanWorldBook.filter(
                w => (!w.characterId || w.characterId === 'global') && (w.bookId || DEFAULT_WORLD_BOOK_ID) === book.id
              ).length;
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => handleSelectGlobalBook(book.id)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-medium border shrink-0 transition-all cursor-pointer flex items-center gap-1 ${
                    isAct
                      ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                      : 'hover:opacity-90'
                  }`}
                  style={isAct ? undefined : bars.inputStyle}
                >
                  <span>{book.name}</span>
                  <span className={`text-[10px] ${isAct ? 'text-amber-100' : 'opacity-65'}`}>({bookCount})</span>
                </button>
              );
            })}
          </div>

          {showNewBookInput && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newBookName}
                onChange={e => setNewBookName(e.target.value)}
                placeholder="输入世界书名称（如：古风仙侠 / 现代都市）..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleCreateGlobalBook}
                className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                创建
              </button>
              <button
                type="button"
                onClick={() => setShowNewBookInput(false)}
                className="p-1.5 rounded-xl bg-white/70 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {renamingBook && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={renameBookDraft}
                onChange={e => setRenameBookDraft(e.target.value)}
                placeholder="输入新的世界书名称..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-amber-300 bg-white text-xs text-slate-800 outline-none"
              />
              <button
                type="button"
                onClick={handleCommitRenameBook}
                className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                确定
              </button>
              <button
                type="button"
                onClick={() => setRenamingBook(false)}
                className="p-1.5 rounded-xl bg-white/70 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 适用模式分栏：全部 / 微信模式 / 小说模式 */}
      <div
        className="px-4 py-1.5 flex items-center justify-between gap-2 shrink-0 transition-all"
        style={bars.subBarStyle}
      >
        <span className="text-[11px] font-medium" style={{ color: bars.navTextColor }}>适用模式筛选</span>
        <div className="flex items-center gap-1 p-0.5 rounded-xl border text-[11px]" style={bars.inputStyle}>
          {([
            { id: 'all', label: '全部模式' },
            { id: 'wechat', label: '微信模式' },
            { id: 'novel', label: '小说模式' },
          ] as const).map(m => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSelectedModeFilter(m.id);
                if (!editingId) setModeScope(m.id);
              }}
              className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                selectedModeFilter === m.id
                  ? 'bg-amber-600 text-white shadow-2xs'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {importFeedback && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {importFeedback}
          </div>
        )}

        {/* 新增/编辑卡片（支持折叠） */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setEditorExpanded(v => !v)}
              className="flex-1 min-h-[36px] flex items-center gap-1.5 text-left cursor-pointer"
            >
              <span className="font-semibold text-xs text-slate-700">
                {editingId ? `编辑「${selectedCharName}」世界书条目` : `新建「${selectedCharName}」世界书条目`}
              </span>
              {editorExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>
            <div className="flex items-center gap-2 shrink-0">
              {editingId && (
                <button onClick={() => resetForm()} className="min-h-[32px] px-2 text-xs text-slate-500 hover:text-slate-700 cursor-pointer">
                  取消编辑
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditorExpanded(v => !v)}
                className="min-h-[32px] px-2 rounded-lg text-[11px] font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 cursor-pointer"
              >
                {editorExpanded ? '收起' : '展开新建'}
              </button>
            </div>
          </div>

          {editorExpanded && (
            <>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">条目标题 (Title / Memo)</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="例如：两人的秘密基地"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                主关键词 (逗号隔开 / 支持正则)
              </label>
              <input
                type="text"
                value={keywordsStr}
                onChange={e => setKeywordsStr(e.target.value)}
                placeholder="例如：天台, 基地, /钥匙|门锁/i"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* 次要过滤关键词 + 逻辑 */}
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                次要筛选词 (Secondary Keys，选填)
              </label>
              <input
                type="text"
                value={secondaryKeysStr}
                onChange={e => setSecondaryKeysStr(e.target.value)}
                placeholder="配合主关键词做 AND / NOT 筛选"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">逻辑</label>
              <select
                value={selectiveLogic}
                onChange={e => setSelectiveLogic(e.target.value as WorldBookSelectiveLogic)}
                className="w-full px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="AND_ANY">AND ANY</option>
                <option value="AND_ALL">AND ALL</option>
                <option value="NOT_ANY">NOT ANY</option>
                <option value="NOT_ALL">NOT ALL</option>
              </select>
            </div>
          </div>

          {/* 注入位置、深度、优先级、概率、绑定角色 */}
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">注入位置</label>
              <select
                value={position}
                onChange={e => setPosition(e.target.value as WorldBookPosition)}
                className="w-full px-1.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-800 outline-none"
              >
                <option value="before_char">角色定义前</option>
                <option value="after_char">角色定义后</option>
                <option value="before_example">示例对话前</option>
                <option value="after_example">示例对话后</option>
                <option value="at_depth">@D 深度</option>
              </select>
            </div>
            {position === 'at_depth' ? (
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">深度 (@D)</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={depth}
                  onChange={e => setDepth(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">优先级</label>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={order}
                  onChange={e => setOrder(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
                />
              </div>
            )}
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">概率 %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={probability}
                onChange={e => setProbability(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">生效范围</label>
              <select
                value={characterId || 'global'}
                onChange={e => setCharacterId(e.target.value)}
                className="w-full px-1.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-800 outline-none"
              >
                <option value="global">全局通用</option>
                {characters.map(c => (
                  <option key={c.id} value={c.id}>
                    仅: {c.name || '未命名'}
                  </option>
                ))}
                {characterId &&
                  characterId !== 'global' &&
                  characterId !== '__orphans__' &&
                  !characters.some(c => c.id === characterId) && (
                    <option value={characterId}>已删角色残留（建议改绑或删除）</option>
                  )}
              </select>
            </div>
          </div>

          {/* SillyTavern 时序控制：Sticky / Cooldown / Delay / 扫描深度 / @D 角色 */}
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="text-[10px] font-medium text-slate-600 block mb-1">黏着 Sticky</label>
              <input
                type="number"
                min={0}
                max={50}
                value={sticky}
                onChange={e => setSticky(Number(e.target.value))}
                title="触发后持续生效几轮"
                className="w-full px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-medium text-slate-600 block mb-1">冷却 Cooldown</label>
              <input
                type="number"
                min={0}
                max={50}
                value={cooldown}
                onChange={e => setCooldown(Number(e.target.value))}
                title="触发后冷却几轮不再触发"
                className="w-full px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-medium text-slate-600 block mb-1">延迟 Delay</label>
              <input
                type="number"
                min={0}
                max={99}
                value={delay}
                onChange={e => setDelay(Number(e.target.value))}
                title="聊天消息满 N 条后才启用"
                className="w-full px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-medium text-slate-600 block mb-1">
                {position === 'at_depth' ? '@D 角色' : '单条扫描深度'}
              </label>
              {position === 'at_depth' ? (
                <select
                  value={injectionRole}
                  onChange={e => setInjectionRole(e.target.value as 'system' | 'user' | 'assistant')}
                  className="w-full px-1.5 py-1 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-800 outline-none"
                >
                  <option value="system">System</option>
                  <option value="user">User</option>
                  <option value="assistant">Char</option>
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={scanDepthOverride}
                  onChange={e => setScanDepthOverride(e.target.value)}
                  placeholder="默认"
                  className="w-full px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
                />
              )}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">适用聊天模式</label>
            <select
              value={modeScope}
              onChange={e => setModeScope(e.target.value as 'all' | PromptMode)}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none"
            >
              <option value="all">全模式通用（微信 + 小说）</option>
              <option value="wechat">仅微信对话模式生效</option>
              <option value="novel">仅小说阅读模式生效</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">设定详细内容 (Content)</label>
            <ExpandableTextarea
              modalTitle="设定详细内容 (Content)"
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="详细描述该地点、物品、人物或世界规则..."
              rows={3}
              className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-amber-500 leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isConstant}
                  onChange={e => setIsConstant(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 border-slate-300"
                />
                <span className="text-xs text-slate-700 font-medium">常驻 (蓝灯)</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer select-none text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={recursive}
                  onChange={e => setRecursive(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300"
                />
                <span>递归唤醒</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer select-none text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={e => setCaseSensitive(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300"
                />
                <span>区分大小写</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer select-none text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={matchWholeWords}
                  onChange={e => setMatchWholeWords(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300"
                />
                <span>全词匹配</span>
              </label>
            </div>

            <button
              onClick={handleSave}
              disabled={!title.trim() || !content.trim()}
              className="flex items-center gap-1 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium disabled:opacity-50 transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{editingId ? '保存条目' : '添加到世界书'}</span>
            </button>
          </div>
            </>
          )}
        </div>

        {/* 触发模拟测试条 */}
        <div className="p-3 rounded-2xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
              <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
              关键词触发模拟测试
            </span>
            {testScanInput.trim() && (
              <span className="text-[10px] font-semibold text-emerald-600">
                命中 {simulatedMatchedIds.size} 条
              </span>
            )}
          </div>
          <input
            type="text"
            value={testScanInput}
            onChange={e => setTestScanInput(e.target.value)}
            placeholder="输入测试对话文本（如：一起去咖啡馆喝拿铁吧），下方命中条目会亮起高亮..."
            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-amber-500"
          />
        </div>

        {/* 列表区 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">
                已收录的世界设定 ({filteredEntries.length})
              </span>
              {filteredEntries.length > 0 && (() => {
                const allExpanded = filteredEntries.every(e => Boolean(expandedIds[e.id]));
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (allExpanded) {
                        setExpandedIds({});
                      } else {
                        const next: Record<string, boolean> = {};
                        filteredEntries.forEach(e => {
                          next[e.id] = true;
                        });
                        setExpandedIds(next);
                      }
                    }}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-lg bg-white/75 border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-white cursor-pointer"
                  >
                    {allExpanded ? '全部折叠' : '全部展开'}
                  </button>
                );
              })()}
            </div>
            <input
              type="text"
              placeholder="搜索标题/关键词..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="px-3 py-1 rounded-full border border-slate-200 text-xs bg-white text-slate-700 placeholder-slate-400 outline-none focus:border-amber-500 w-36"
            />
          </div>

          {filteredEntries.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200">
              暂无世界书条目，在上方添加新设定或点击“导入”。
            </div>
          ) : (
            <div className="space-y-2">
              {filteredEntries.map(entry => {
                const isEnabled = entry.enabled !== false;
                const isHit = simulatedMatchedIds.has(entry.id);
                const isExpanded = Boolean(expandedIds[entry.id]);
                const isGlobalEntry = !entry.characterId || entry.characterId === 'global';
                const boundChar = isGlobalEntry
                  ? '全局'
                  : characters.find(c => c.id === entry.characterId)?.name || '已删角色残留';

                return (
                  <div
                    key={entry.id}
                    className={`rounded-2xl bg-white/68 backdrop-blur-xl border shadow-sm transition-all overflow-hidden ${
                      isHit
                        ? 'border-emerald-400 ring-2 ring-emerald-400/25'
                        : isEnabled
                        ? 'border-white/80 hover:bg-white/80'
                        : 'border-white/50 opacity-60'
                    }`}
                  >
                    {/* 折叠摘要行 */}
                    <div
                      onClick={() =>
                        setExpandedIds(prev => ({ ...prev, [entry.id]: !prev[entry.id] }))
                      }
                      className="min-h-[46px] px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            entry.isConstant ? 'bg-blue-500' : 'bg-emerald-500'
                          }`}
                          title={entry.isConstant ? '蓝灯：常驻生效' : '绿灯：关键词触发'}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-bold text-xs text-slate-800 truncate">
                              {entry.title}
                            </span>
                            {isHit && (
                              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">
                                命中
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate mt-0.5">
                            {entry.isConstant ? '常驻' : '关键词'} · {posLabelMap[entry.position || 'after_char']} · {boundChar}
                            {entry.keywords.length > 0 ? ` · ${entry.keywords.slice(0, 3).join('/')}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(entry.id)}
                          className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer border ${
                            isEnabled
                              ? 'text-slate-800 bg-white/65 hover:bg-white border-slate-300/70'
                              : 'text-slate-400 bg-slate-100/80 border-transparent'
                          }`}
                          title={isEnabled ? '点击禁用该条目' : '点击启用该条目'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditClick(entry)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                          title="编辑"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds(prev => ({ ...prev, [entry.id]: !prev[entry.id] }))
                          }
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100/70 transition-colors cursor-pointer"
                          title={isExpanded ? '折叠详情' : '展开详情'}
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* 展开详细正文 */}
                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/60 space-y-2 bg-white/35">
                        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2.5 gap-y-1">
                          <span>
                            模式：{entry.modeScope === 'novel' ? '仅小说' : entry.modeScope === 'wechat' ? '仅微信' : '全模式'}
                          </span>
                          <span>优先级：{entry.order ?? 100}</span>
                          <span>概率：{entry.probability ?? 100}%</span>
                          {entry.position === 'at_depth' && <span>深度：@D{entry.depth ?? 4}</span>}
                          {(entry.sticky ?? 0) > 0 && <span>黏着：{entry.sticky}轮</span>}
                          {(entry.cooldown ?? 0) > 0 && <span>冷却：{entry.cooldown}轮</span>}
                        </div>

                        {entry.keywords.length > 0 && (
                          <div className="text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-700">主关键词：</span>
                            {entry.keywords.join(' / ')}
                          </div>
                        )}

                        {entry.secondaryKeys && entry.secondaryKeys.length > 0 && (
                          <div className="text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-700">次要关键词 ({entry.selectiveLogic || 'AND_ANY'})：</span>
                            {entry.secondaryKeys.join(' / ')}
                          </div>
                        )}

                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words bg-white/65 rounded-xl p-2.5 border border-slate-200/60">
                          {entry.content}
                        </p>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleEditClick(entry)}
                            className="min-h-[36px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>编辑条目</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(entry.id)}
                            className="min-h-[36px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>删除条目</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
