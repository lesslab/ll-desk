import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { pickUiLang, tr, withUiLang } from '../src/lib/uilang';

describe('staff interface language', () => {
  it('follows the cookie, then the browser', () => {
    expect(pickUiLang(undefined, 'zh-CN,zh;q=0.9')).toBe('zh');
    expect(pickUiLang('en', 'zh-CN')).toBe('en');
    expect(pickUiLang(undefined, 'de')).toBe('en');
  });

  it('keeps spacing and leaves unknown text alone', () => {
    expect(withUiLang('zh', () => tr(' Settings '))).toBe(' 设置 ');
    expect(withUiLang('zh', () => tr('constructor'))).toBe('constructor');
    expect(tr('Settings')).toBe('Settings');
  });

  it('switches and stays on this site', async () => {
    const res = await SELF.fetch('https://example.com/ui-lang?to=zh', { redirect: 'manual', headers: { Referer: 'https://evil.example.net/x' } });
    expect(res.headers.get('location')).toBe('/');
    expect(res.headers.get('set-cookie')).toContain('fd_lang=zh');
    const login = await SELF.fetch('https://example.com/setup', { headers: { cookie: 'fd_lang=zh' } });
    expect(await login.text()).toContain('lang="zh-CN"');
  });
});
