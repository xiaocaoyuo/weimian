import React from 'react';
import { ThemeColors } from '../types';
import { defaultTheme, hexToRgba } from './storage';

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
  const theme = rawTheme ? { ...defaultTheme, ...rawTheme } : defaultTheme;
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

  const blurCss = (px: number): React.CSSProperties =>
    px > 0
      ? {
          backdropFilter: `blur(${px}px) saturate(150%)`,
          WebkitBackdropFilter: `blur(${px}px) saturate(150%)`,
        }
      : {
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        };

  const topNavStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(navBgColor, navBgOpacity),
    ...blurCss(navBlurPx),
    borderBottom:
      navBgOpacity > 0.04 || navBlurPx > 0
        ? `1px solid ${borderColor}`
        : '1px solid transparent',
  };

  const bottomNavStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(navBgColor, navBgOpacity),
    ...blurCss(navBlurPx),
    borderColor,
    boxShadow: navBgOpacity > 0.05 ? '0 2px 12px rgba(15, 23, 42, 0.04)' : 'none',
  };

  const subBarStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(navBgColor, navBgOpacity),
    ...blurCss(navBlurPx),
    borderBottom:
      navBgOpacity > 0.04 || navBlurPx > 0
        ? `1px solid ${borderColor}`
        : '1px solid transparent',
  };

  const inputStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(inputBgColor, inputBgOpacity),
    ...blurCss(inputBlurPx),
    borderColor: inputBorderColor,
    color: inputTextColor,
  };

  const actionBarStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(actionBarBgColor, actionBarOpacity),
    ...blurCss(actionBarBlurPx),
    borderColor: actionBarBorderColor,
    color: actionBarTextColor,
  };

  const toolbarStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(actionBarBgColor, toolbarOpacity),
    ...blurCss(toolbarBlurPx),
    borderColor: actionBarBorderColor,
    color: actionBarTextColor,
  };

  const glassCardStyle: React.CSSProperties = {
    backgroundColor: hexToRgba('#ffffff', glassOpacity),
    ...blurCss(glassBlur),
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
