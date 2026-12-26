import React from 'react';
import { ComponentBoxStyle, ThemeColors, ThemeComponentId } from '../types';

export function colorWithAlpha(color: string | undefined, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0));
  if (!color) return `rgba(255, 255, 255, ${safeAlpha})`;
  const trimmed = color.trim();
  if (trimmed.startsWith('rgba(')) {
    return trimmed.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, `rgba($1,$2,$3,${safeAlpha})`);
  }
  if (trimmed.startsWith('rgb(')) {
    return trimmed.replace(/rgb\(([^)]+)\)/, `rgba($1, ${safeAlpha})`);
  }
  const hex = trimmed.replace('#', '');
  if (hex.length === 3 && /^[0-9a-fA-F]{3}$/.test(hex)) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  if ((hex.length === 6 || hex.length === 8) && /^[0-9a-fA-F]{6,8}$/.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  return trimmed;
}

export function parseColorAndAlpha(
  colorStr: string | undefined,
  fallbackHex: string,
  fallbackAlpha: number
): { hex: string; alpha: number } {
  if (!colorStr || !colorStr.trim()) {
    return { hex: fallbackHex, alpha: fallbackAlpha };
  }
  const trimmed = colorStr.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return { hex: trimmed, alpha: fallbackAlpha };
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1] + trimmed[1];
    const g = trimmed[2] + trimmed[2];
    const b = trimmed[3] + trimmed[3];
    return { hex: `#${r}${g}${b}`, alpha: fallbackAlpha };
  }
  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbaMatch[1]))).toString(16).padStart(2, '0');
    const g = Math.max(0, Math.min(255, Number(rgbaMatch[2]))).toString(16).padStart(2, '0');
    const b = Math.max(0, Math.min(255, Number(rgbaMatch[3]))).toString(16).padStart(2, '0');
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbaMatch[4]))) : fallbackAlpha;
    return { hex: `#${r}${g}${b}`, alpha: Number.isFinite(a) ? a : fallbackAlpha };
  }
  return { hex: fallbackHex, alpha: fallbackAlpha };
}

export type ThemeComponentGroup = 'global' | 'home' | 'contacts' | 'moments' | 'me' | 'chat' | 'chat_panels' | 'wallet';

export interface ThemeComponentMeta {
  id: ThemeComponentId;
  group: ThemeComponentGroup;
  label: string;
  desc: string;
  supportsRadius: boolean;
  maxRadius: number;
  supportsPadding: boolean;
  maxPaddingX: number;
  maxPaddingY: number;
  defaultBgColor: string;
  defaultBorderColor: string;
}

export const THEME_COMPONENT_GROUPS: { id: ThemeComponentGroup; label: string; previewTab: 'list' | 'contacts' | 'moments_empty' | 'moments' | 'me' | 'chat' | 'chat_panels' | 'wallet' }[] = [
  { id: 'global', label: '全局导航', previewTab: 'list' },
  { id: 'home', label: '未眠首页', previewTab: 'list' },
  { id: 'contacts', label: '通讯录页', previewTab: 'contacts' },
  { id: 'moments', label: '发现页', previewTab: 'moments' },
  { id: 'me', label: '我的页面', previewTab: 'me' },
  { id: 'chat', label: '聊天详情页', previewTab: 'chat' },
  { id: 'chat_panels', label: '面板与弹框', previewTab: 'chat_panels' },
  { id: 'wallet', label: '服务钱包', previewTab: 'wallet' },
];

export const THEME_COMPONENT_META: ThemeComponentMeta[] = [
  // 全局共享组件
  {
    id: 'bottomNav',
    group: 'global',
    label: '全局底部导航栏',
    desc: '未眠 / 通讯录 / 发现 / 我 所在底部胶囊栏',
    supportsRadius: true,
    maxRadius: 48,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 10,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  // 第1张：未眠首页
  {
    id: 'homeTopBar',
    group: 'home',
    label: '首页 · 顶部标题区',
    desc: '“未眠”与“群聊”“新建”按钮所在顶部栏',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'homeSearchBox',
    group: 'home',
    label: '首页 · 搜索框',
    desc: '“搜索角色、群聊或聊天记录”圆角输入框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 14,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'homeSessionCard',
    group: 'home',
    label: '首页 · 会话卡片',
    desc: '角色/群聊会话整条卡片（头像、名字、最新消息）',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 20,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'homeLongPressMenu',
    group: 'home',
    label: '首页 · 长按弹出框',
    desc: '长按未眠首页会话弹出的置顶、清空、不显示操作菜单框',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 16,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'homeLibraryDrawer',
    group: 'home',
    label: '首页 · 库抽屉底板',
    desc: '未眠首页从左往右滑出的「库」整体底板',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: false,
    maxPaddingX: 0,
    maxPaddingY: 0,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'homeLibraryCard',
    group: 'home',
    label: '首页 · 库条目框',
    desc: '「库」界面底下的各条资源与方案卡片',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 22,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  // 第2张：通讯录页
  {
    id: 'contactsTopBar',
    group: 'contacts',
    label: '通讯录 · 顶部标签栏',
    desc: '“通讯录”“好友”“通话”和右上角加号',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'contactsSearchBox',
    group: 'contacts',
    label: '通讯录 · 搜索框',
    desc: '“搜索联系人”圆角输入框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 14,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'contactsGroupCard',
    group: 'contacts',
    label: '通讯录 · 群聊条目框',
    desc: '“群聊”和“发起群聊”按钮所在条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 20,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'contactsFriendCard',
    group: 'contacts',
    label: '通讯录 · 好友条目框',
    desc: '联系人好友列表条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 20,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  // 第3/4张：发现页（朋友圈）
  {
    id: 'momentsTopBar',
    group: 'moments',
    label: '发现页 · 顶部栏',
    desc: '“朋友圈”“清空”“TA发动态”与相机按钮',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'momentsCoverArea',
    group: 'moments',
    label: '发现页 · 封面区域',
    desc: '月夜封面、“更换封面”、昵称与头像（空与有动态共用）',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: false,
    maxPaddingX: 20,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'momentsEmptyBox',
    group: 'moments',
    label: '发现页 · 暂无动态框',
    desc: '“暂无动态”虚线圆角提示框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 64,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'momentsPostCard',
    group: 'moments',
    label: '发现页 · 动态帖子卡片',
    desc: '发布者头像名字、正文、时间与操作区卡片',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 26,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'momentsImageFrame',
    group: 'moments',
    label: '发现页 · 配图框',
    desc: '动态正文下方的图片边框与容器',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 12,
    maxPaddingY: 12,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'momentsCommentBox',
    group: 'moments',
    label: '发现页 · 评论条框',
    desc: '点赞名单与评论条所在容器框',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 20,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  // 第5张：我的页面
  {
    id: 'meProfileHeader',
    group: 'me',
    label: '我的 · 个人资料头部',
    desc: '头像、昵称、未眠号与个性签名区域',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 32,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meWalletItem',
    group: 'me',
    label: '我的 · 钱包条目框',
    desc: '“服务与未眠钱包”整条框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meFavoritesItem',
    group: 'me',
    label: '我的 · 收藏条目框',
    desc: '“我的未眠收藏”条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meThemeItem',
    group: 'me',
    label: '我的 · 外观条目框',
    desc: '“外观与纯透明美化”条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meBootSplashItem',
    group: 'me',
    label: '我的 · 开机动画条目框',
    desc: '“开机动画设置”条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meMemoryItem',
    group: 'me',
    label: '我的 · 长期记忆条目框',
    desc: '“长期记忆系统”条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meWorldBookItem',
    group: 'me',
    label: '我的 · 世界书条目框',
    desc: '“世界书”条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meApiVoiceItem',
    group: 'me',
    label: '我的 · 接口与语音条目框',
    desc: '“接口与语音配置”及模型小字',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meLogsItem',
    group: 'me',
    label: '我的 · 后台日志条目框',
    desc: '“后台运行日志”条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'meOtherItem',
    group: 'me',
    label: '我的 · 采样/备份与开关框',
    desc: '采样预设、备份导出与开关条目框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 18,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  // 第6张：聊天详情页
  {
    id: 'chatHeaderBar',
    group: 'chat',
    label: '聊天 · 顶部头部栏',
    desc: '返回箭头、“未眠”、角色名、“在线”与右上角按钮',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatMessageArea',
    group: 'chat',
    label: '聊天 · 消息列表区',
    desc: '中间消息流区域的内边距、透明层与柔和遮罩',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatUserBubble',
    group: 'chat',
    label: '聊天 · 我方消息气泡',
    desc: '右侧我方发送的文字消息气泡',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 26,
    maxPaddingY: 16,
    defaultBgColor: '#6384f7',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatCharBubble',
    group: 'chat',
    label: '聊天 · 对方文字气泡',
    desc: '左侧角色发送的文字消息气泡',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 26,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatVoiceBar',
    group: 'chat',
    label: '聊天 · 语音消息条',
    desc: '“7" 语音”按钮条与语音消息卡片',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 18,
    maxPaddingY: 12,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatMemeCard',
    group: 'chat',
    label: '聊天 · 表情或状态卡片',
    desc: '“彻底躺平...”等表情包与状态卡片框',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 20,
    maxPaddingY: 16,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatLocationCard',
    group: 'chat',
    label: '聊天 · 定位与导航卡片',
    desc: '高德位置卡片与行程路线导航卡片的底色、透明、模糊与文字颜色',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 20,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatWeatherCard',
    group: 'chat',
    label: '聊天 · 实时天气卡片',
    desc: '实时天气查询与预报卡片的底色、透明、模糊与文字颜色',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 20,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatInputBar',
    group: 'chat',
    label: '聊天 · 底部输入栏',
    desc: '麦克风、“发消息...”输入框、表情与加号栏',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 22,
    maxPaddingY: 14,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatToolboxPanel',
    group: 'chat_panels',
    label: '聊天 · 展开功能面板',
    desc: '照片、语音通话、红包、转账、库、小说模式等展开面板',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatContextMenu',
    group: 'chat_panels',
    label: '聊天 · 长按操作菜单',
    desc: '长按气泡弹出的复制、收藏、多选、删除菜单',
    supportsRadius: true,
    maxRadius: 28,
    supportsPadding: true,
    maxPaddingX: 16,
    maxPaddingY: 16,
    defaultBgColor: '#0f172a',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatLocationModal',
    group: 'chat_panels',
    label: '弹框 · 定位与导航',
    desc: '发送定位、实时定位预览与高德导航弹窗',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 28,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatWeatherModal',
    group: 'chat_panels',
    label: '弹框 · 天气查询',
    desc: '搜索并发送城市实时天气弹窗',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 28,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatMusicModal',
    group: 'chat_panels',
    label: '弹框 · 一起听音乐',
    desc: '一起听歌搜索与歌单弹窗',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 28,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatCallLogModal',
    group: 'chat_panels',
    label: '弹框 · 通话内容记录',
    desc: '语音与视频通话历史对话内容弹窗',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 28,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatSearchModal',
    group: 'chat_panels',
    label: '弹框 · 查找聊天记录',
    desc: '关键词与日期搜索聊天记录弹框',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 28,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'chatQuickApiDrawer',
    group: 'chat_panels',
    label: '抽屉 · API与模型快捷页',
    desc: '聊天空白处从右往左滑出的 API 连接切换与已拉取模型选择界面',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#e2e8f0',
  },
  // 第8张：服务钱包（总览 / 零钱 / 零钱通 / 账单）
  {
    id: 'walletOverviewCard',
    group: 'wallet',
    label: '钱包 · 条目框（零钱/零钱通/账单）',
    desc: '服务钱包页上“零钱”、“零钱通”与“账单”三个入口卡片',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'walletLingqianPage',
    group: 'wallet',
    label: '零钱页 · 背景面板',
    desc: '“我的零钱”详情页面的主体背景、透明度与模糊度',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 28,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'walletLqtHeader',
    group: 'wallet',
    label: '零钱通 · 顶部背景区',
    desc: '零钱通页面顶部的毛玻璃底色、透明度与模糊度',
    supportsRadius: true,
    maxRadius: 32,
    supportsPadding: true,
    maxPaddingX: 24,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
  {
    id: 'walletLqtCard',
    group: 'wallet',
    label: '零钱通 · 余额主卡片',
    desc: '零钱通页面的账户余额卡片透明度、模糊度与圆角',
    supportsRadius: true,
    maxRadius: 36,
    supportsPadding: true,
    maxPaddingX: 28,
    maxPaddingY: 24,
    defaultBgColor: '#ffffff',
    defaultBorderColor: '#ffffff',
  },
];

export const THEME_COMPONENT_META_MAP: Record<ThemeComponentId, ThemeComponentMeta> = THEME_COMPONENT_META.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ThemeComponentId, ThemeComponentMeta>
);

export function getComponentSeed(
  rawTheme: Partial<ThemeColors> | undefined,
  id: ThemeComponentId
): ComponentBoxStyle {
  const t = rawTheme || {};
  const glassOpacity = t.glassOpacity ?? 0;
  const glassBlur = t.glassBlurPx ?? 0;
  const navBgOpacity = t.navBgOpacity ?? glassOpacity;
  const navBlurPx = t.navBlurPx ?? glassBlur;
  const navBg = parseColorAndAlpha(t.navBgColor, '#ffffff', navBgOpacity).hex;
  const inputBgOpacity = t.inputBgOpacity ?? glassOpacity;
  const inputBlurPx = t.inputBlurPx ?? glassBlur;
  const inputBg = parseColorAndAlpha(t.inputBgColor, '#ffffff', inputBgOpacity).hex;
  const bubbleOpacity = t.bubbleGlassOpacity ?? 0;
  const bubbleBlur = t.bubbleBlurPx ?? 0;
  const bubbleRadius = t.bubbleBorderRadius ?? 20;
  const bubblePadX = t.bubblePaddingX ?? 14;
  const bubblePadY = t.bubblePaddingY ?? 7;
  const toolbarOpacity = t.toolbarOpacity ?? t.actionBarOpacity ?? glassOpacity;
  const toolbarBlurPx = t.toolbarBlurPx ?? t.actionBarBlurPx ?? glassBlur;

  const bubbleBorder = parseColorAndAlpha(t.bubbleBorderColor, '#ffffff', 0.56);
  const inputBorder = parseColorAndAlpha(t.inputBorderColor || t.bubbleBorderColor, '#ffffff', 0.56);
  const actionBorder = parseColorAndAlpha(t.actionBarBorderColor || t.bubbleBorderColor, '#ffffff', 0.56);
  const userBubble = parseColorAndAlpha(t.userBubbleColor, '#6384f7', bubbleOpacity);
  const charBubble = parseColorAndAlpha(t.charBubbleColor, '#ffffff', bubbleOpacity);
  const toolbarBg = parseColorAndAlpha(t.actionBarBgColor, '#ffffff', toolbarOpacity);

  switch (id) {
    case 'bottomNav':
      return {
        bgColor: navBg,
        bgOpacity: navBgOpacity,
        blurPx: navBlurPx,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 40,
        paddingX: 8,
        paddingY: 0,
        textColor: t.navTextColor || t.titleColor || '#334155',
      };
    case 'homeTopBar':
    case 'contactsTopBar':
    case 'momentsTopBar':
    case 'chatHeaderBar':
      return {
        bgColor: navBg,
        bgOpacity: navBgOpacity,
        blurPx: navBlurPx,
        borderColor: bubbleBorder.hex,
        borderOpacity: navBgOpacity > 0.04 || navBlurPx > 0 ? bubbleBorder.alpha : 0,
        radiusPx: 0,
        paddingX: id === 'chatHeaderBar' ? 12 : 16,
        paddingY: 8,
        textColor: t.navTextColor || t.titleColor || '#334155',
      };
    case 'homeSearchBox':
    case 'contactsSearchBox':
      return {
        bgColor: inputBg,
        bgOpacity: inputBgOpacity,
        blurPx: inputBlurPx,
        borderColor: inputBorder.hex,
        borderOpacity: inputBorder.alpha,
        radiusPx: 32,
        paddingX: 12,
        paddingY: 6,
        textColor: t.inputTextColor || t.titleColor || '#1e293b',
      };
    case 'homeSessionCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 18,
        paddingX: 14,
        paddingY: 12,
      };
    case 'homeLongPressMenu':
      return {
        bgColor: '#ffffff',
        bgOpacity: t.pureTransparent ? 0.16 : Math.max(0.9, glassOpacity),
        blurPx: t.pureTransparent ? 8 : Math.max(18, glassBlur),
        borderColor: bubbleBorder.hex,
        borderOpacity: Math.max(0.6, bubbleBorder.alpha),
        radiusPx: 18,
        paddingX: 8,
        paddingY: 8,
        textColor: t.titleColor || '#1e293b',
      };
    case 'homeLibraryDrawer':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.24,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.45,
        radiusPx: 24,
        paddingX: 0,
        paddingY: 0,
        textColor: t.titleColor || '#1e293b',
      };
    case 'homeLibraryCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.28,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.55,
        radiusPx: 22,
        paddingX: 16,
        paddingY: 14,
        textColor: t.titleColor || '#1e293b',
      };
    case 'contactsGroupCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 24,
        paddingX: 16,
        paddingY: 10,
      };
    case 'contactsFriendCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 24,
        paddingX: 16,
        paddingY: 12,
      };
    case 'momentsCoverArea':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: 0.4,
        radiusPx: 0,
        paddingX: 0,
        paddingY: 0,
      };
    case 'momentsEmptyBox':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 24,
        paddingX: 16,
        paddingY: 48,
      };
    case 'momentsPostCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 24,
        paddingX: 16,
        paddingY: 16,
      };
    case 'momentsImageFrame':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0,
        blurPx: 0,
        borderColor: '#ffffff',
        borderOpacity: 0.7,
        radiusPx: 14,
        paddingX: 0,
        paddingY: 0,
      };
    case 'momentsCommentBox':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 14,
        paddingX: 10,
        paddingY: 10,
      };
    case 'meProfileHeader':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0,
        blurPx: 0,
        borderColor: '#ffffff',
        borderOpacity: 0,
        radiusPx: 24,
        paddingX: 24,
        paddingY: 22,
      };
    case 'meWalletItem':
    case 'meFavoritesItem':
    case 'meThemeItem':
    case 'meBootSplashItem':
    case 'meLibraryItem':
    case 'meMemoryItem':
    case 'meWorldBookItem':
    case 'meApiVoiceItem':
    case 'meLogsItem':
    case 'meOtherItem':
      return {
        bgColor: '#ffffff',
        bgOpacity: glassOpacity,
        blurPx: glassBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 22,
        paddingX: 16,
        paddingY: 12,
      };
    case 'chatMessageArea':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0,
        blurPx: 0,
        borderColor: '#ffffff',
        borderOpacity: 0,
        radiusPx: 0,
        paddingX: t.appContentPaddingPx ?? 14,
        paddingY: 12,
      };
    case 'chatUserBubble':
      return {
        bgColor: userBubble.hex,
        bgOpacity: bubbleOpacity,
        blurPx: bubbleBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: bubbleRadius,
        paddingX: bubblePadX,
        paddingY: bubblePadY,
        textColor: t.bubbleTextColor || t.titleColor || '#1e293b',
      };
    case 'chatCharBubble':
      return {
        bgColor: charBubble.hex,
        bgOpacity: bubbleOpacity,
        blurPx: bubbleBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: bubbleRadius,
        paddingX: bubblePadX,
        paddingY: bubblePadY,
        textColor: t.charBubbleTextColor || t.titleColor || '#1e293b',
      };
    case 'chatVoiceBar':
      return {
        bgColor: charBubble.hex,
        bgOpacity: bubbleOpacity,
        blurPx: bubbleBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: 0.45,
        radiusPx: 12,
        paddingX: 8,
        paddingY: 4,
        textColor: t.subtitleColor || '#475569',
      };
    case 'chatMemeCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: bubbleOpacity,
        blurPx: bubbleBlur,
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: 18,
        paddingX: 10,
        paddingY: 8,
        textColor: t.titleColor || '#1e293b',
      };
    case 'chatLocationCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: t.pureTransparent ? 0 : Math.max(0.76, bubbleOpacity),
        blurPx: t.pureTransparent ? 0 : Math.max(12, bubbleBlur),
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: bubbleRadius,
        paddingX: 12,
        paddingY: 10,
        textColor: t.titleColor || '#1e293b',
      };
    case 'chatWeatherCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: t.pureTransparent ? 0 : Math.max(0.76, bubbleOpacity),
        blurPx: t.pureTransparent ? 0 : Math.max(12, bubbleBlur),
        borderColor: bubbleBorder.hex,
        borderOpacity: bubbleBorder.alpha,
        radiusPx: bubbleRadius,
        paddingX: 12,
        paddingY: 10,
        textColor: t.titleColor || '#1e293b',
      };
    case 'chatInputBar':
      return {
        bgColor: inputBg,
        bgOpacity: inputBgOpacity,
        blurPx: inputBlurPx,
        borderColor: inputBorder.hex,
        borderOpacity: inputBorder.alpha,
        radiusPx: 32,
        paddingX: 14,
        paddingY: 6,
        textColor: t.inputTextColor || t.titleColor || '#1e293b',
      };
    case 'chatToolboxPanel':
      return {
        bgColor: toolbarBg.hex,
        bgOpacity: toolbarOpacity,
        blurPx: toolbarBlurPx,
        borderColor: actionBorder.hex,
        borderOpacity: actionBorder.alpha,
        radiusPx: 20,
        paddingX: 16,
        paddingY: 16,
        textColor: t.actionBarTextColor || t.titleColor || '#1e293b',
      };
    case 'chatContextMenu':
      return {
        bgColor: '#0f172a',
        bgOpacity: 0.9,
        blurPx: 14,
        borderColor: '#ffffff',
        borderOpacity: 0.18,
        radiusPx: 16,
        paddingX: 6,
        paddingY: 6,
        textColor: '#ffffff',
      };
    case 'chatLocationModal':
    case 'chatWeatherModal':
    case 'chatMusicModal':
    case 'chatCallLogModal':
      return {
        bgColor: '#ffffff',
        bgOpacity: t.pureTransparent ? 0.22 : Math.max(0.92, glassOpacity),
        blurPx: t.pureTransparent ? 10 : Math.max(18, glassBlur),
        borderColor: '#ffffff',
        borderOpacity: Math.max(0.6, bubbleBorder.alpha),
        radiusPx: 26,
        paddingX: 18,
        paddingY: 18,
        textColor: t.titleColor || '#1e293b',
      };
    case 'chatSearchModal':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.45,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.55,
        radiusPx: 26,
        paddingX: 16,
        paddingY: 14,
        textColor: t.titleColor || '#1e293b',
      };
    case 'chatQuickApiDrawer':
      return {
        bgColor: '#ffffff',
        bgOpacity: t.pureTransparent ? 0.22 : Math.max(0.92, glassOpacity),
        blurPx: t.pureTransparent ? 12 : Math.max(18, glassBlur),
        borderColor: '#e2e8f0',
        borderOpacity: t.pureTransparent ? 0.45 : Math.max(0.65, bubbleBorder.alpha),
        radiusPx: 20,
        paddingX: 14,
        paddingY: 12,
        textColor: t.titleColor || '#1e293b',
      };
    case 'walletOverviewCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.28,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.55,
        radiusPx: 22,
        paddingX: 18,
        paddingY: 16,
        textColor: t.titleColor || '#1e293b',
      };
    case 'walletLingqianPage':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.24,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.45,
        radiusPx: 0,
        paddingX: 20,
        paddingY: 20,
        textColor: t.titleColor || '#1e293b',
      };
    case 'walletLqtHeader':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.22,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.35,
        radiusPx: 0,
        paddingX: 16,
        paddingY: 16,
        textColor: t.titleColor || '#1e293b',
      };
    case 'walletLqtCard':
      return {
        bgColor: '#ffffff',
        bgOpacity: 0.32,
        blurPx: 32,
        borderColor: '#ffffff',
        borderOpacity: 0.58,
        radiusPx: 22,
        paddingX: 20,
        paddingY: 22,
        textColor: t.titleColor || '#1e293b',
      };
  }
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeComponentEntry(
  raw: Partial<ComponentBoxStyle> | undefined,
  seed: ComponentBoxStyle
): ComponentBoxStyle {
  if (!raw || typeof raw !== 'object') {
    return { ...seed };
  }
  return {
    bgColor: typeof raw.bgColor === 'string' && raw.bgColor.trim() ? raw.bgColor.trim() : seed.bgColor,
    bgOpacity: clamp(raw.bgOpacity ?? seed.bgOpacity, 0, 1, seed.bgOpacity),
    blurPx: clamp(raw.blurPx ?? seed.blurPx, 0, 32, seed.blurPx),
    borderColor:
      typeof raw.borderColor === 'string' && raw.borderColor.trim()
        ? raw.borderColor.trim()
        : seed.borderColor,
    borderOpacity: clamp(raw.borderOpacity ?? seed.borderOpacity, 0, 1, seed.borderOpacity),
    radiusPx:
      raw.radiusPx !== undefined
        ? clamp(raw.radiusPx, 0, 48, seed.radiusPx ?? 16)
        : seed.radiusPx,
    paddingX:
      raw.paddingX !== undefined
        ? clamp(raw.paddingX, 0, 40, seed.paddingX ?? 12)
        : seed.paddingX,
    paddingY:
      raw.paddingY !== undefined
        ? clamp(raw.paddingY, 0, 80, seed.paddingY ?? 8)
        : seed.paddingY,
    textColor:
      typeof raw.textColor === 'string' && raw.textColor.trim()
        ? raw.textColor.trim()
        : seed.textColor,
  };
}

/**
 * 保证每个组件条目都在 theme.components 中独立落盘、互不引用、互不串联。
 */
export function materializeThemeComponents(rawTheme?: Partial<ThemeColors> | null): ThemeColors {
  const base = (rawTheme || {}) as ThemeColors;
  const existing = (base.components && typeof base.components === 'object'
    ? base.components
    : {}) as Partial<Record<ThemeComponentId, Partial<ComponentBoxStyle>>>;

  const materialized: Partial<Record<ThemeComponentId, ComponentBoxStyle>> = {};
  for (const meta of THEME_COMPONENT_META) {
    const seed = getComponentSeed(base, meta.id);
    materialized[meta.id] = sanitizeComponentEntry(existing[meta.id], seed);
  }

  return {
    ...base,
    components: materialized,
  };
}

export function updateSingleComponentStyle(
  theme: ThemeColors,
  id: ThemeComponentId,
  patch: Partial<ComponentBoxStyle>
): ThemeColors {
  const mat = materializeThemeComponents(theme);
  const currentMap = { ...(mat.components || {}) };
  const prevBox = currentMap[id] || getComponentSeed(mat, id);
  currentMap[id] = {
    ...prevBox,
    ...patch,
  };
  return {
    ...mat,
    components: currentMap,
  };
}

export function applyPresetToAllComponents(
  theme: ThemeColors,
  preset: 'pure_transparent' | 'frosted_light' | 'frosted_soft'
): ThemeColors {
  const mat = materializeThemeComponents(theme);
  const nextComponents: Partial<Record<ThemeComponentId, ComponentBoxStyle>> = {};

  for (const meta of THEME_COMPONENT_META) {
    const prev = mat.components?.[meta.id] || getComponentSeed(mat, meta.id);
    if (meta.id === 'chatContextMenu') {
      nextComponents[meta.id] = {
        ...prev,
        bgColor: prev.bgColor || '#0f172a',
        bgOpacity: preset === 'pure_transparent' ? 0.84 : preset === 'frosted_light' ? 0.88 : 0.92,
        blurPx: 14,
        borderOpacity: 0.2,
      };
      continue;
    }
    if (
      meta.id === 'homeLongPressMenu' ||
      meta.id === 'chatLocationModal' ||
      meta.id === 'chatWeatherModal' ||
      meta.id === 'chatMusicModal' ||
      meta.id === 'chatCallLogModal' ||
      meta.id === 'chatQuickApiDrawer'
    ) {
      nextComponents[meta.id] = {
        ...prev,
        bgOpacity: preset === 'pure_transparent' ? 0.22 : preset === 'frosted_light' ? 0.56 : 0.92,
        blurPx: preset === 'pure_transparent' ? 8 : 18,
        borderOpacity: 0.58,
      };
      continue;
    }
    if (meta.id === 'walletOverviewCard' || meta.id === 'walletLqtCard') {
      nextComponents[meta.id] = {
        ...prev,
        bgColor: prev.bgColor || '#ffffff',
        bgOpacity: preset === 'pure_transparent' ? 0.14 : preset === 'frosted_light' ? 0.28 : 0.44,
        blurPx: 32,
        borderOpacity: preset === 'pure_transparent' ? 0.3 : 0.56,
      };
      continue;
    }
    if (meta.id === 'walletLingqianPage') {
      nextComponents[meta.id] = {
        ...prev,
        bgColor: prev.bgColor || '#ffffff',
        bgOpacity: preset === 'pure_transparent' ? 0.12 : preset === 'frosted_light' ? 0.24 : 0.42,
        blurPx: 32,
        borderOpacity: preset === 'pure_transparent' ? 0.25 : 0.45,
      };
      continue;
    }
    if (meta.id === 'homeLibraryDrawer') {
      nextComponents[meta.id] = {
        ...prev,
        bgColor: prev.bgColor || '#ffffff',
        bgOpacity: preset === 'pure_transparent' ? 0.14 : preset === 'frosted_light' ? 0.24 : 0.38,
        blurPx: 32,
        borderOpacity: preset === 'pure_transparent' ? 0.25 : 0.45,
      };
      continue;
    }
    if (meta.id === 'homeLibraryCard') {
      nextComponents[meta.id] = {
        ...prev,
        bgColor: prev.bgColor || '#ffffff',
        bgOpacity: preset === 'pure_transparent' ? 0.16 : preset === 'frosted_light' ? 0.28 : 0.44,
        blurPx: 32,
        borderOpacity: preset === 'pure_transparent' ? 0.3 : 0.55,
      };
      continue;
    }
    if (meta.id === 'walletLqtHeader') {
      nextComponents[meta.id] = {
        ...prev,
        bgColor: prev.bgColor || '#ffffff',
        bgOpacity: preset === 'pure_transparent' ? 0.1 : preset === 'frosted_light' ? 0.22 : 0.36,
        blurPx: 32,
        borderOpacity: preset === 'pure_transparent' ? 0.2 : 0.35,
      };
      continue;
    }
    if (preset === 'pure_transparent') {
      const keepBorderZero =
        meta.id === 'meProfileHeader' ||
        meta.id === 'chatMessageArea' ||
        meta.id === 'homeTopBar' ||
        meta.id === 'contactsTopBar' ||
        meta.id === 'momentsTopBar' ||
        meta.id === 'chatHeaderBar';
      nextComponents[meta.id] = {
        ...prev,
        bgOpacity: 0,
        blurPx: 0,
        borderColor: meta.defaultBorderColor,
        borderOpacity: keepBorderZero ? 0 : meta.id === 'momentsCoverArea' ? 0.4 : 0.56,
      };
    } else if (preset === 'frosted_light') {
      const isBar =
        meta.id === 'bottomNav' ||
        meta.id === 'homeTopBar' ||
        meta.id === 'contactsTopBar' ||
        meta.id === 'momentsTopBar' ||
        meta.id === 'chatHeaderBar';
      const isArea = meta.id === 'chatMessageArea' || meta.id === 'meProfileHeader';
      nextComponents[meta.id] = {
        ...prev,
        bgOpacity: isArea ? 0 : isBar ? 0.14 : meta.id === 'chatUserBubble' || meta.id === 'chatCharBubble' ? 0.24 : 0.18,
        blurPx: isArea ? 0 : isBar ? 16 : 14,
        borderOpacity: isArea ? 0 : 0.55,
      };
    } else {
      const isBar =
        meta.id === 'bottomNav' ||
        meta.id === 'homeTopBar' ||
        meta.id === 'contactsTopBar' ||
        meta.id === 'momentsTopBar' ||
        meta.id === 'chatHeaderBar';
      const isArea = meta.id === 'chatMessageArea' || meta.id === 'meProfileHeader';
      nextComponents[meta.id] = {
        ...prev,
        bgOpacity: isArea ? 0 : isBar ? 0.48 : meta.id === 'chatUserBubble' || meta.id === 'chatCharBubble' ? 0.72 : 0.58,
        blurPx: isArea ? 0 : 20,
        borderOpacity: isArea ? 0 : 0.65,
      };
    }
  }

  if (preset === 'pure_transparent') {
    return {
      ...mat,
      pureTransparent: true,
      glassOpacity: 0,
      glassBgColor: 'rgba(255, 255, 255, 0)',
      glassBlurPx: 0,
      bubbleGlassOpacity: 0,
      bubbleBlurPx: 0,
      wallpaperOverlayOpacity: 0,
      inputBgOpacity: 0,
      inputBlurPx: 0,
      navBgOpacity: 0,
      navBlurPx: 0,
      actionBarOpacity: 0,
      actionBarBlurPx: 0,
      toolbarOpacity: 0,
      toolbarBlurPx: 0,
      bubbleBorderColor: 'rgba(255, 255, 255, 0.56)',
      inputBorderColor: 'rgba(255, 255, 255, 0.56)',
      actionBarBorderColor: 'rgba(255, 255, 255, 0.56)',
      redPacketMode: 'transparent',
      redPacketGlassOpacity: 0,
      redPacketBlurPx: 0,
      redPacketTextColor: mat.titleColor || '#1e293b',
      redPacketBorderColor: '#ffffff',
      redPacketBorderOpacity: 0.56,
      transferMode: 'transparent',
      transferGlassOpacity: 0,
      transferBlurPx: 0,
      transferTextColor: mat.titleColor || '#1e293b',
      transferBorderColor: '#ffffff',
      transferBorderOpacity: 0.56,
      components: nextComponents,
    };
  }

  if (preset === 'frosted_light') {
    return {
      ...mat,
      pureTransparent: false,
      glassOpacity: 0.18,
      glassBgColor: 'rgba(255, 255, 255, 0.18)',
      glassBlurPx: 14,
      bubbleGlassOpacity: 0.24,
      bubbleBlurPx: 14,
      inputBgOpacity: 0.18,
      inputBlurPx: 14,
      navBgOpacity: 0.14,
      navBlurPx: 16,
      actionBarOpacity: 0.18,
      actionBarBlurPx: 16,
      toolbarOpacity: 0.22,
      toolbarBlurPx: 16,
      components: nextComponents,
    };
  }

  return {
    ...mat,
    pureTransparent: false,
    glassOpacity: 0.58,
    glassBgColor: 'rgba(255, 255, 255, 0.58)',
    glassBlurPx: 20,
    bubbleGlassOpacity: 0.72,
    bubbleBlurPx: 18,
    inputBgOpacity: 0.52,
    inputBlurPx: 16,
    navBgOpacity: 0.48,
    navBlurPx: 20,
    actionBarOpacity: 0.56,
    actionBarBlurPx: 20,
    toolbarOpacity: 0.62,
    toolbarBlurPx: 20,
    components: nextComponents,
  };
}

export interface ResolvedComponentStyle {
  config: ComponentBoxStyle;
  surfaceStyle: React.CSSProperties;
  boxStyle: React.CSSProperties;
  pillButtonStyle: React.CSSProperties;
  textColor: string;
}

function buildBlurCss(px: number): React.CSSProperties {
  if (px > 0) {
    return {
      backdropFilter: `blur(${px}px) saturate(150%)`,
      WebkitBackdropFilter: `blur(${px}px) saturate(150%)`,
    };
  }
  return {
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
  };
}

export function resolveComponentStyle(
  rawTheme: Partial<ThemeColors> | undefined,
  id: ThemeComponentId
): ResolvedComponentStyle {
  const t = rawTheme || {};
  const meta = THEME_COMPONENT_META_MAP[id];
  const seed = getComponentSeed(t, id);
  const rawComp = t.components?.[id];
  const config = sanitizeComponentEntry(rawComp, seed);

  const bgBase = config.bgColor || meta.defaultBgColor;
  const borderBase = config.borderColor || meta.defaultBorderColor;
  const blurCss = buildBlurCss(config.blurPx);
  const borderWidthCss = config.borderOpacity > 0.005 ? '1px' : '0px';
  const borderColorCss = colorWithAlpha(borderBase, config.borderOpacity);
  const radiusVal = config.radiusPx ?? seed.radiusPx ?? 16;

  const surfaceStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(bgBase, config.bgOpacity),
    ...blurCss,
    borderWidth: borderWidthCss,
    borderStyle: 'solid',
    borderColor: borderColorCss,
    borderTopLeftRadius: `${radiusVal}px`,
    borderTopRightRadius: `${radiusVal}px`,
    borderBottomRightRadius: `${radiusVal}px`,
    borderBottomLeftRadius: `${radiusVal}px`,
    boxShadow:
      config.bgOpacity > 0.05
        ? '0 2px 10px rgba(15, 23, 42, 0.04)'
        : 'none',
  };

  const boxStyle: React.CSSProperties = {
    ...surfaceStyle,
    ...(config.paddingX !== undefined
      ? { paddingLeft: `${config.paddingX}px`, paddingRight: `${config.paddingX}px` }
      : {}),
    ...(config.paddingY !== undefined
      ? { paddingTop: `${config.paddingY}px`, paddingBottom: `${config.paddingY}px` }
      : {}),
  };

  // 同组件内部附带微控件（如顶栏内的按钮/胶囊、好友卡片内通话按钮、展开面板内图标块）严格仅随当前组件自身参数变化
  const textColor =
    config.textColor ||
    (id === 'chatUserBubble'
      ? t.bubbleTextColor || t.titleColor || '#1e293b'
      : id === 'chatCharBubble'
      ? t.charBubbleTextColor || t.titleColor || '#1e293b'
      : id === 'bottomNav' ||
        id === 'homeTopBar' ||
        id === 'contactsTopBar' ||
        id === 'momentsTopBar' ||
        id === 'chatHeaderBar'
      ? t.navTextColor || t.titleColor || '#334155'
      : t.titleColor || '#1e293b');

  const btnBgOpacity =
    id === 'chatToolboxPanel' || id === 'chatQuickApiDrawer'
      ? Math.min(0.85, config.bgOpacity > 0.02 ? config.bgOpacity + 0.12 : 0.08)
      : config.bgOpacity;
  const btnBorderOpacity = Math.max(0.28, config.borderOpacity || 0.42);
  const pillButtonStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(bgBase, btnBgOpacity),
    ...buildBlurCss(config.blurPx),
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colorWithAlpha(borderBase, btnBorderOpacity),
    color: textColor,
  };

  return {
    config,
    surfaceStyle,
    boxStyle,
    pillButtonStyle,
    textColor,
  };
}

export interface ResolvedThemeBars {
  theme: ThemeColors;
  glassOpacity: number;
  glassBlur: number;
  navBgOpacity: number;
  navBlurPx: number;
  navBgColor: string;
  navTextColor: string;
  inputBgOpacity: number;
  inputBlurPx: number;
  inputBgColor: string;
  inputTextColor: string;
  inputBorderColor: string;
  actionBarOpacity: number;
  actionBarBlurPx: number;
  actionBarBgColor: string;
  actionBarTextColor: string;
  actionBarBorderColor: string;
  toolbarOpacity: number;
  toolbarBlurPx: number;
  topNavStyle: React.CSSProperties;
  bottomNavStyle: React.CSSProperties;
  subBarStyle: React.CSSProperties;
  inputStyle: React.CSSProperties;
  actionBarStyle: React.CSSProperties;
  toolbarStyle: React.CSSProperties;
  glassCardStyle: React.CSSProperties;
}

export function resolveThemeBars(rawTheme?: ThemeColors): ResolvedThemeBars {
  const theme = (rawTheme || {}) as ThemeColors;
  const glassOpacity = theme.glassOpacity ?? 0;
  const glassBlur = theme.glassBlurPx ?? 0;

  const navBgOpacity = theme.navBgOpacity ?? glassOpacity;
  const navBlurPx = theme.navBlurPx ?? glassBlur;
  const navBgColor = theme.navBgColor || '#ffffff';
  const navTextColor = theme.navTextColor || theme.titleColor || '#334155';

  const inputBgOpacity = theme.inputBgOpacity ?? glassOpacity;
  const inputBlurPx = theme.inputBlurPx ?? glassBlur;
  const inputBgColor = theme.inputBgColor || '#ffffff';
  const inputTextColor = theme.inputTextColor || theme.titleColor || '#1e293b';
  const inputBorderColor = theme.inputBorderColor || theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.56)';

  const actionBarOpacity = theme.actionBarOpacity ?? navBgOpacity;
  const actionBarBlurPx = theme.actionBarBlurPx ?? navBlurPx;
  const actionBarBgColor = theme.actionBarBgColor || navBgColor || '#ffffff';
  const actionBarTextColor = theme.actionBarTextColor || theme.navTextColor || theme.titleColor || '#1e293b';
  const actionBarBorderColor = theme.actionBarBorderColor || theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.56)';

  const toolbarOpacity = theme.toolbarOpacity ?? actionBarOpacity;
  const toolbarBlurPx = theme.toolbarBlurPx ?? actionBarBlurPx;

  const borderColor = theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.56)';

  const topNavStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(navBgColor, navBgOpacity),
    ...buildBlurCss(navBlurPx),
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      navBgOpacity > 0.04 || navBlurPx > 0
        ? borderColor
        : 'transparent',
  };

  const bottomNavStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(navBgColor, navBgOpacity),
    ...buildBlurCss(navBlurPx),
    borderColor,
    boxShadow: navBgOpacity > 0.05 ? '0 2px 12px rgba(15, 23, 42, 0.04)' : 'none',
  };

  const subBarStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(navBgColor, navBgOpacity),
    ...buildBlurCss(navBlurPx),
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      navBgOpacity > 0.04 || navBlurPx > 0
        ? borderColor
        : 'transparent',
  };

  const inputStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(inputBgColor, inputBgOpacity),
    ...buildBlurCss(inputBlurPx),
    borderColor: inputBorderColor,
    color: inputTextColor,
  };

  const actionBarStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(actionBarBgColor, actionBarOpacity),
    ...buildBlurCss(actionBarBlurPx),
    borderColor: actionBarBorderColor,
    color: actionBarTextColor,
  };

  const toolbarStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(actionBarBgColor, toolbarOpacity),
    ...buildBlurCss(toolbarBlurPx),
    borderColor: actionBarBorderColor,
    color: actionBarTextColor,
  };

  const glassCardStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha('#ffffff', glassOpacity),
    ...buildBlurCss(glassBlur),
    borderColor,
  };

  return {
    theme,
    glassOpacity,
    glassBlur,
    navBgOpacity,
    navBlurPx,
    navBgColor,
    navTextColor,
    inputBgOpacity,
    inputBlurPx,
    inputBgColor,
    inputTextColor,
    inputBorderColor,
    actionBarOpacity,
    actionBarBlurPx,
    actionBarBgColor,
    actionBarTextColor,
    actionBarBorderColor,
    toolbarOpacity,
    toolbarBlurPx,
    topNavStyle,
    bottomNavStyle,
    subBarStyle,
    inputStyle,
    actionBarStyle,
    toolbarStyle,
    glassCardStyle,
  };
}

export interface ResolvedSpecialCardStyle {
  mode: 'classic' | 'transparent' | 'custom';
  bgColor: string;
  accentColor: string;
  textColor: string;
  borderColor: string;
  borderOpacity: number;
  opacity: number;
  blurPx: number;
  radiusPx: number;
  cardStyle: React.CSSProperties;
  iconBoxStyle: React.CSSProperties;
  iconTextColor: string;
}

function isVeryLightHex(color: string): boolean {
  const { hex } = parseColorAndAlpha(color, '#000000', 1);
  const m = hex.replace('#', '').match(/^([0-9a-fA-F]{6})$/);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.78;
}

export function resolveRedPacketCardStyle(
  rawTheme: Partial<ThemeColors> | undefined,
  status: 'unread' | 'opened' | 'rejected' = 'unread'
): ResolvedSpecialCardStyle {
  const t = rawTheme || {};
  const mode = t.redPacketMode || 'classic';
  const isMuted = status === 'opened' || status === 'rejected';

  const bgColor =
    mode === 'classic'
      ? status === 'rejected'
        ? '#d89894'
        : status === 'opened'
        ? '#f6bf80'
        : '#fa9d3b'
      : t.redPacketBgColor || '#fa9d3b';

  const accentColor =
    mode === 'classic'
      ? status === 'rejected'
        ? '#991b1b'
        : status === 'opened'
        ? '#eb6e67'
        : '#f44b42'
      : t.redPacketAccentColor || '#f44b42';

  const baseOpacity =
    t.redPacketGlassOpacity ?? (mode === 'transparent' ? 0 : mode === 'custom' ? 0.92 : 1);
  const opacity =
    mode === 'transparent'
      ? isMuted
        ? baseOpacity * 0.65
        : baseOpacity
      : isMuted
      ? Math.max(0.22, baseOpacity * 0.82)
      : baseOpacity;

  const blurPx = clamp(t.redPacketBlurPx ?? 0, 0, 24, 0);
  const textColor =
    mode === 'classic'
      ? '#ffffff'
      : t.redPacketTextColor || (mode === 'transparent' ? t.titleColor || '#1e293b' : '#ffffff');

  const borderColor = t.redPacketBorderColor || t.bubbleBorderColor || '#ffffff';
  const borderOpacity = clamp(
    t.redPacketBorderOpacity ?? (mode === 'transparent' ? 0.52 : 0.35),
    0,
    1,
    0.35
  );
  const radiusPx = clamp(t.redPacketRadiusPx ?? t.bubbleBorderRadius ?? 20, 4, 36, 20);

  const cardStyle: React.CSSProperties = {
    borderTopLeftRadius: `${radiusPx}px`,
    borderTopRightRadius: `${radiusPx}px`,
    borderBottomRightRadius: `${radiusPx}px`,
    borderBottomLeftRadius: `${radiusPx}px`,
    backgroundColor: colorWithAlpha(bgColor, opacity),
    color: textColor,
    borderWidth: borderOpacity > 0.005 ? '1px' : '0px',
    borderStyle: 'solid',
    borderColor: colorWithAlpha(borderColor, borderOpacity),
    ...buildBlurCss(blurPx),
    boxShadow: opacity > 0.08 ? '0 4px 14px rgba(15, 23, 42, 0.10)' : 'none',
  };

  const iconBgAlpha =
    mode === 'transparent'
      ? opacity > 0
        ? Math.min(0.45, opacity + 0.12)
        : 0.14
      : isMuted
      ? 0.65
      : 1;

  const iconBoxStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(accentColor, iconBgAlpha),
    ...(mode === 'transparent'
      ? {
          borderWidth: '1px',
          borderStyle: 'solid',
          borderColor: colorWithAlpha(borderColor, Math.max(0.28, borderOpacity)),
        }
      : {}),
  };

  const iconTextColor =
    mode === 'transparent'
      ? textColor
      : isVeryLightHex(accentColor)
      ? textColor
      : '#ffffff';

  return {
    mode,
    bgColor,
    accentColor,
    textColor,
    borderColor,
    borderOpacity,
    opacity,
    blurPx,
    radiusPx,
    cardStyle,
    iconBoxStyle,
    iconTextColor,
  };
}

export function resolveTransferCardStyle(
  rawTheme: Partial<ThemeColors> | undefined,
  status: 'pending' | 'received' | 'rejected' = 'pending'
): ResolvedSpecialCardStyle {
  const t = rawTheme || {};
  const mode = t.transferMode || 'classic';
  const isMuted = status === 'received' || status === 'rejected';

  const bgColor =
    mode === 'classic'
      ? status === 'rejected'
        ? '#c99397'
        : status === 'received'
        ? '#f5bf82'
        : '#fa9d3b'
      : t.transferBgColor || '#fa9d3b';

  const accentColor =
    mode === 'classic'
      ? '#ffffff'
      : t.transferAccentColor || '#f59e0b';

  const baseOpacity =
    t.transferGlassOpacity ?? (mode === 'transparent' ? 0 : mode === 'custom' ? 0.92 : 1);
  const opacity =
    mode === 'transparent'
      ? isMuted
        ? baseOpacity * 0.65
        : baseOpacity
      : mode === 'classic'
      ? isMuted
        ? Math.max(0.22, baseOpacity * 0.9)
        : baseOpacity
      : isMuted
      ? Math.max(0.22, baseOpacity * 0.82)
      : baseOpacity;

  const blurPx = clamp(t.transferBlurPx ?? 0, 0, 24, 0);
  const textColor =
    mode === 'classic'
      ? '#ffffff'
      : t.transferTextColor || (mode === 'transparent' ? t.titleColor || '#1e293b' : '#ffffff');

  const borderColor = t.transferBorderColor || t.bubbleBorderColor || '#ffffff';
  const borderOpacity = clamp(
    t.transferBorderOpacity ?? (mode === 'transparent' ? 0.52 : 0.35),
    0,
    1,
    0.35
  );
  const radiusPx = clamp(t.transferRadiusPx ?? t.bubbleBorderRadius ?? 20, 4, 36, 20);

  const cardStyle: React.CSSProperties = {
    borderTopLeftRadius: `${radiusPx}px`,
    borderTopRightRadius: `${radiusPx}px`,
    borderBottomRightRadius: `${radiusPx}px`,
    borderBottomLeftRadius: `${radiusPx}px`,
    backgroundColor: colorWithAlpha(bgColor, opacity),
    color: textColor,
    borderWidth: borderOpacity > 0.005 ? '1px' : '0px',
    borderStyle: 'solid',
    borderColor: colorWithAlpha(borderColor, borderOpacity),
    ...buildBlurCss(blurPx),
    boxShadow: opacity > 0.08 ? '0 4px 14px rgba(15, 23, 42, 0.10)' : 'none',
  };

  const iconBgAlpha =
    mode === 'classic'
      ? 0.22
      : mode === 'transparent'
      ? opacity > 0
        ? Math.min(0.42, opacity + 0.12)
        : 0.14
      : isMuted
      ? 0.68
      : 0.92;

  const iconBoxStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(accentColor, iconBgAlpha),
    ...(mode === 'transparent'
      ? {
          borderWidth: '1px',
          borderStyle: 'solid',
          borderColor: colorWithAlpha(borderColor, Math.max(0.28, borderOpacity)),
        }
      : {}),
  };

  const iconTextColor =
    mode === 'classic'
      ? '#ffffff'
      : mode === 'transparent'
      ? textColor
      : isVeryLightHex(accentColor)
      ? textColor
      : '#ffffff';

  return {
    mode,
    bgColor,
    accentColor,
    textColor,
    borderColor,
    borderOpacity,
    opacity,
    blurPx,
    radiusPx,
    cardStyle,
    iconBoxStyle,
    iconTextColor,
  };
}

/**
 * 解析全局强调色：优先读取主题独立的 accentColor，兼容旧主题回退到 userBubbleColor，再兜底默认蓝。
 */
export function resolveThemeAccent(theme?: Partial<ThemeColors> | null): string {
  const custom = theme?.accentColor?.trim();
  if (custom) return custom;
  const legacy = theme?.userBubbleColor?.trim();
  if (legacy) return legacy;
  return '#6384f7';
}

/**
 * 根据背景色亮度自动返回高对比文字色（深色背景白字，浅色背景深字）。
 */
export function getContrastTextColor(bgColor?: string | null): string {
  const { hex } = parseColorAndAlpha(bgColor || '#6384f7', '#6384f7', 1);
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68 ? '#1e293b' : '#ffffff';
}

/**
 * 解析卡片内副标题/状态/性别/预览/时间戳文字颜色：
 * 若用户在「当前框文字色」里为该卡片单独改过颜色（与全局主文字色不同），
 * 则整张卡片的副文字也跟随该自定义色；否则尊重全局 subtitleColor。
 */
export function resolveCardSubTextColor(
  theme: Partial<ThemeColors> | undefined | null,
  cardStyle: ResolvedComponentStyle,
  componentId: ThemeComponentId
): string {
  const customText = theme?.components?.[componentId]?.textColor?.trim();
  const globalTitle = (theme?.titleColor || '#1e293b').trim().toLowerCase();
  if (customText && customText.toLowerCase() !== globalTitle) {
    return customText;
  }
  return theme?.subtitleColor || cardStyle.textColor || '#475569';
}
