import { AsyncLocalStorage } from 'node:async_hooks';
import { zh } from './ui-zh';

/** Language of the staff interface for the current request. Customer pages and emails use lib/i18n.ts. */
export type UiLang = 'en' | 'zh';
export const UI_LANG_COOKIE = 'fd_lang';

const store = new AsyncLocalStorage<UiLang>();

export const uiLang = (): UiLang => store.getStore() ?? 'en';
export const withUiLang = <T>(lang: UiLang, run: () => T): T => store.run(lang, run);

export function pickUiLang(cookie: string | undefined, acceptLanguage: string | undefined): UiLang {
  if (cookie === 'zh' || cookie === 'en') return cookie;
  return /^\s*zh\b/i.test(acceptLanguage ?? '') ? 'zh' : 'en';
}

/** Translates one piece of interface text, keeping the spaces around it. Unknown text stays English. */
export function tr(text: string): string {
  if (uiLang() === 'en') return text;
  const key = text.replace(/\s+/g, ' ').trim();
  const hit = Object.hasOwn(zh, key) ? zh[key] : undefined;
  return hit === undefined ? text : text.replace(text.trim(), () => hit);
}
