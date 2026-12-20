import React from 'react';
import { AppState, BootSplashConfig, CharacterCard, WorldBookEntry, MemoryEntry, ApiConfig, ThemeColors, WalletTransaction, WorkbenchItem, LingqiantongState } from '../types';
import { CharacterCardView } from './CharacterCardView';
import { MemorySettingsView } from './MemorySettingsView';
import { WorldBookView } from './WorldBookView';
import { ApiSettingsView } from './ApiSettingsView';
import { BackupView } from './BackupView';
import { ThemeSettingsView } from './ThemeSettingsView';
import { BootSplashSettingsView } from './BootSplashSettingsView';
import { WalletView } from './WalletView';
import { FavoritesView } from './FavoritesView';
import { WorkbenchView } from './WorkbenchView';
import { SamplingPresetView } from './SamplingPresetView';
import { PromptOrganizerView } from './PromptOrganizerView';
import { ConsoleLogView } from './ConsoleLogView';
import { EdgeSwipeBack } from './EdgeSwipeBack';
import { dispatchBackStepOnly } from '../utils/backNav';

export type SettingsTab =
  | 'character'
  | 'memory'
  | 'worldbook'
  | 'api'
  | 'sampling'
  | 'prompt_organizer'
  | 'backup'
  | 'theme'
  | 'boot_splash'
  | 'wallet'
  | 'favorites'
  | 'workbench'
  | 'console';

interface Props {
  tab: SettingsTab;
  state: AppState;
  characterToEdit?: CharacterCard;
  onClose: () => void;
  onUpdateCharacter: (char: CharacterCard) => void;
  onDeleteCharacter?: (charId: string) => void;
  onImportWorldBookEntries?: (entries: WorldBookEntry[], charId: string) => void;
  onUpdateMemories: (mems: MemoryEntry[]) => void;
  onUpdateWorldBook: (entries: WorldBookEntry[]) => void;
  onUpdateApiConfig: (config: ApiConfig) => void;
  onUpdateTheme: (theme: ThemeColors) => void;
  onUpdateBootSplash: (cfg: BootSplashConfig) => void;
  onPreviewBootSplash: (cfg: BootSplashConfig) => void;
  onRestoreState: (state: AppState) => void;
  onUpdateWallet: (balance: number, tx: WalletTransaction) => void;
  onDepositLingqiantong?: (amount: number, productId?: string, annualYieldPct?: number) => void;
  onWithdrawLingqiantong?: (amount: number) => void;
  onUpdateLingqiantongConfig?: (patch: Partial<Pick<LingqiantongState, 'annualYieldPct' | 'selectedProductId'>>) => void;
  onDeleteWalletTransaction?: (id: string) => void;
  onDeleteLqtTransaction?: (id: string) => void;
  onClearWalletTransactions?: () => void;
  onRemoveFavorite: (id: string) => void;
  onApplyCustomCss: (css: string) => void;
  onResetThemeAndCss: () => void;
  onAddWorkbenchItem: (item: WorkbenchItem) => void;
  onRenameWorkbenchItem?: (id: string, nextTitle: string) => void;
  onToggleWorkbenchApplied: (id: string, applied: boolean) => void;
  onDeleteWorkbenchItem: (id: string) => void;
  onTogglePinWidget: (id: string) => void;
  onReferenceWorkbenchToChat: (item: WorkbenchItem) => void;
}

export const SettingsModal: React.FC<Props> = ({
  tab,
  state,
  characterToEdit,
  onClose,
  onUpdateCharacter,
  onDeleteCharacter,
  onImportWorldBookEntries,
  onUpdateMemories,
  onUpdateWorldBook,
  onUpdateApiConfig,
  onUpdateTheme,
  onUpdateBootSplash,
  onPreviewBootSplash,
  onRestoreState,
  onUpdateWallet,
  onDepositLingqiantong,
  onWithdrawLingqiantong,
  onUpdateLingqiantongConfig,
  onDeleteWalletTransaction,
  onDeleteLqtTransaction,
  onClearWalletTransactions,
  onRemoveFavorite,
  onApplyCustomCss,
  onResetThemeAndCss,
  onAddWorkbenchItem,
  onRenameWorkbenchItem,
  onToggleWorkbenchApplied,
  onDeleteWorkbenchItem,
  onTogglePinWidget,
  onReferenceWorkbenchToChat,
}) => {
  const activeChar =
    characterToEdit ||
    state.characters?.find(c => c.id === state.activeCharacterId) ||
    state.character ||
    state.characters?.[0] || {
      id: 'char_' + Date.now(),
      name: '',
      avatarText: 'TA',
      avatarColor: '#5B8DEF',
      userNickname: '你',
      personality: '',
      catchphrase: '',
      taboos: '',
      greeting: '在呢',
      additionalNotes: '',
      statusText: '在线',
      roleplayStyle: 'action_brackets',
    };

  const isExistingChar = state.characters.some(c => c.id === activeChar.id);
  const { theme } = state;
  const overlayOpacity = theme.wallpaperOverlayOpacity ?? 0;

  return (
    <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-0 md:p-4 select-none">
      <div
        className="w-full h-[100dvh] rounded-none overflow-hidden shadow-2xl flex flex-col relative border border-white/50 animate-sheet-slide-up md:h-[90vh]"
        style={{
          maxWidth: `${Math.max(360, theme.appWidthPx ?? 448)}px`,
          borderRadius: typeof window !== 'undefined' && window.innerWidth >= 768 ? `${Math.min(40, theme.appRadiusPx ?? 24)}px` : undefined,
        }}
      >
        {/* 透出用户主题的背景层 */}
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{
            background:
              theme.backgroundMode === 'image' && theme.backgroundImage
                ? `url(${theme.backgroundImage}) center/cover no-repeat`
                : theme.backgroundColor,
            filter: (theme.wallpaperBlurPx ?? 0) > 0 ? `blur(${theme.wallpaperBlurPx}px)` : undefined,
            transform: (theme.wallpaperBlurPx ?? 0) > 0 ? 'scale(1.06)' : undefined,
          }}
        />
        {overlayOpacity > 0 && (
          <div
            className="absolute inset-0 z-0 pointer-events-none"
            style={{
              backgroundColor: `rgba(255, 255, 255, ${overlayOpacity})`,
            }}
          />
        )}

        <div className="relative z-10 flex-1 flex flex-col h-full overflow-hidden">
          <EdgeSwipeBack
            enabled
            onBack={() => {
              if (!dispatchBackStepOnly()) {
                onClose();
              }
            }}
          >
            {tab === 'character' && (
              <CharacterCardView
                character={activeChar}
                apiConfig={state.apiConfig}
                worldBook={state.worldBook}
                musicPlaylist={state.musicPlaylist}
                kugouAuth={state.kugouAuth}
                theme={state.theme}
                isExisting={isExistingChar}
                onSave={onUpdateCharacter}
                onDelete={onDeleteCharacter}
                onImportWorldBookEntries={onImportWorldBookEntries}
                onSaveCustomMinimaxVoice={(vid, vname) => {
                  const existing = state.apiConfig.minimaxCustomVoices || [];
                  const nextList = [
                    { voice_id: vid, voice_name: vname },
                    ...existing.filter(item => item.voice_id !== vid),
                  ];
                  onUpdateApiConfig({
                    ...state.apiConfig,
                    minimaxCustomVoices: nextList,
                  });
                }}
                onClose={onClose}
              />
            )}

            {tab === 'memory' && (
              <MemorySettingsView
                state={state}
                onUpdateMemories={onUpdateMemories}
                onUpdateConfig={partial => onUpdateApiConfig({ ...state.apiConfig, ...partial })}
                onClose={onClose}
              />
            )}

            {tab === 'worldbook' && (
              <WorldBookView
                worldBook={state.worldBook}
                characters={state.characters}
                activeCharacterId={state.activeCharacterId}
                apiConfig={state.apiConfig}
                theme={state.theme}
                onUpdate={onUpdateWorldBook}
                onUpdateApiConfig={onUpdateApiConfig}
                onClose={onClose}
              />
            )}

            {tab === 'api' && (
              <ApiSettingsView
                config={state.apiConfig}
                state={state}
                onSave={onUpdateApiConfig}
                onClose={onClose}
              />
            )}

            {tab === 'backup' && (
              <BackupView
                state={state}
                theme={state.theme}
                onRestoreState={onRestoreState}
                onClose={onClose}
              />
            )}

            {tab === 'theme' && (
              <ThemeSettingsView
                theme={state.theme}
                onUpdateTheme={onUpdateTheme}
                onSaveToLibrary={onAddWorkbenchItem}
                onClose={onClose}
              />
            )}

            {tab === 'boot_splash' && (
              <BootSplashSettingsView
                config={state.bootSplash}
                theme={state.theme}
                onUpdateConfig={onUpdateBootSplash}
                onPreviewFullScreen={onPreviewBootSplash}
                onClose={onClose}
              />
            )}

            {tab === 'wallet' && (
              <WalletView
                balance={state.walletBalance}
                transactions={state.walletTransactions}
                lingqiantong={state.lingqiantong}
                theme={state.theme}
                onUpdateBalance={onUpdateWallet}
                onDepositLingqiantong={onDepositLingqiantong}
                onWithdrawLingqiantong={onWithdrawLingqiantong}
                onUpdateLingqiantongConfig={onUpdateLingqiantongConfig}
                onDeleteTransaction={onDeleteWalletTransaction}
                onDeleteLqtTransaction={onDeleteLqtTransaction}
                onClearTransactions={onClearWalletTransactions}
                onClose={onClose}
              />
            )}

            {tab === 'favorites' && (
              <FavoritesView
                favorites={state.favorites}
                theme={state.theme}
                onRemoveFavorite={onRemoveFavorite}
                onClose={onClose}
              />
            )}

            {tab === 'workbench' && (
              <WorkbenchView
                state={state}
                onApplyTheme={onUpdateTheme}
                onApplyCustomCss={onApplyCustomCss}
                onResetThemeAndCss={onResetThemeAndCss}
                onAddItem={onAddWorkbenchItem}
                onRenameItem={onRenameWorkbenchItem}
                onToggleItemApplied={onToggleWorkbenchApplied}
                onDeleteItem={onDeleteWorkbenchItem}
                onTogglePinWidget={onTogglePinWidget}
                onReferenceToChat={onReferenceWorkbenchToChat}
                onClose={onClose}
              />
            )}

            {tab === 'sampling' && (
              <SamplingPresetView
                config={state.apiConfig}
                state={state}
                onSave={onUpdateApiConfig}
                onClose={onClose}
              />
            )}

            {tab === 'prompt_organizer' && (
              <PromptOrganizerView
                config={state.apiConfig}
                state={state}
                onSave={onUpdateApiConfig}
                onClose={onClose}
              />
            )}

            {tab === 'console' && <ConsoleLogView onClose={onClose} />}
          </EdgeSwipeBack>
        </div>
      </div>
    </div>
  );
};
