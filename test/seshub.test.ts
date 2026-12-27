import { env, SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canReplyByMail, sendMail } from '../src/lib/mailer';
import { scoped } from '../src/lib/db';
import { fromAddress } from '../src/lib/tickets';
import type { WorkspaceRow } from '../src/lib/context';
import { makeWorkspace } from './helpers';

const configured = {
  EMAIL_DRIVER: 'seshub',
  SES_HUB_URL: 'https://mail.example.com/api/sendEmail',
  SES_HUB_KEY: 'test-key',
  CF_ACCESS_CLIENT_ID: 'test-id',
  CF_ACCESS_CLIENT_SECRET: 'test-secret',
};
const mail = { to: 'a@example.com', from: '客服 <support@example.com>', subject: '你好\r\nBcc: evil@example.com', text: 'Hi <b>' };

afterEach(() => vi.restoreAllMocks());

async function send(vars: Record<string, string>) {
  const w = await makeWorkspace();
  return sendMail({ ...env, ...vars } as typeof env, scoped(env.DB, w.workspaceId), mail);
}

describe('ses-hub driver', () => {
  it('posts the message with its credentials and no header injection', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ data: { messageId: 'm1' } }));
    expect(await send(configured)).toEqual({ status: 'sent' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(configured.SES_HUB_URL);
    expect((init!.headers as Record<string, string>)['X-Hub-Key']).toBe('test-key');
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ from: mail.from, to: mail.to, attachments: [] });
    expect(body.subject).not.toContain('\n');
    expect(body.body).toContain('<html>');
    expect(body.body).toContain('Hi &lt;b&gt;');
  });

  it.each([
    ['an Access login redirect', new Response(null, { status: 302, headers: { Location: 'https://login.example.com' } })],
    ['a server error', new Response('no', { status: 500 })],
    ['an answer without a message id', Response.json({ data: {} })],
  ])('records %s as failed', async (_name, answer) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await send(configured)).status).toBe('failed');
  });

  it('names what is missing and calls nothing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await send({ ...configured, SES_HUB_KEY: '' });
    expect(r.error).toBe('SES_HUB_KEY not set');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never nests one display name inside another', () => {
    const w = { name: '客服', email_from: 'Old Name <support@example.com>' } as WorkspaceRow;
    expect(fromAddress(env, w)).toBe('"客服" <support@example.com>');
  });

  it('does not promise replies by mail', () => {
    expect(canReplyByMail({ ...env, EMAIL_DRIVER: 'seshub' } as typeof env)).toBe(false);
    expect(canReplyByMail(env)).toBe(true);
  });
});

describe('customer language', () => {
  it("answers in the customer's language, not the workspace's", async () => {
    const w = await makeWorkspace();
    const res = await SELF.fetch(`https://example.com/w/${w.slug}/new`, { headers: { 'Accept-Language': 'zh-CN' } });
    const csrf = /name="_csrf" value="([^"]+)"/.exec(await res.text())![1]!;
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    await SELF.fetch(`https://example.com/w/${w.slug}/new`, {
      method: 'POST',
      headers: { 'Accept-Language': 'zh-CN', cookie, origin: 'https://example.com' },
      body: new URLSearchParams({ _csrf: csrf, email: 'c@example.com', subject: 'help', body: 'help me' }),
    });
    const row = await env.DB.prepare('SELECT locale FROM tickets WHERE workspace_id = ?1').bind(w.workspaceId).first<{ locale: string }>();
    expect(row?.locale).toBe('zh');
  });
});
