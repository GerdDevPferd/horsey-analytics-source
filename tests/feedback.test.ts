import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FEEDBACK_MAIL } from '../src/lib/feedbackConfig';

const ORT = 'https://app.test';
let F: typeof import('../functions/api/feedback');
let resend: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  vi.resetModules(); // die Bremse zählt je Modul
  F = await import('../functions/api/feedback');
  resend = vi.fn(async () => new Response('{"id":"1"}'));
  vi.stubGlobal('fetch', resend);
});
afterEach(() => vi.unstubAllGlobals());

const sende = (body: unknown, { origin = ORT as string | null, key = 'k', ip = '1' } = {}) =>
  F.onRequestPost({
    env: { RESEND_API_KEY: key },
    request: new Request(`${ORT}/api/feedback`, { method: 'POST', headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
const post = () => JSON.parse(resend.mock.calls[0][1].body);

test('anonym: geht an Leon, ohne Antwortadresse und ohne IP', async () => {
  expect((await sende({ text: 'Brett\nhängt', info: 'Stand 1' }, { ip: '203.0.113.9' })).status).toBe(200);
  expect(post()).toMatchObject({ to: [FEEDBACK_MAIL], subject: 'Horsey Analytics – Feedback: Brett hängt' });
  expect(post().reply_to).toBeUndefined();
  expect(post().text).toContain('Anonym');
  expect(post().text).not.toContain('Protokoll');
  expect(JSON.stringify(resend.mock.calls[0])).not.toContain('203.0.113.9');
});

test('mit Adresse und Protokoll, langes Protokoll nur mit seinem Ende', async () => {
  await sende({ text: 'x', mail: 'a@b.de', log: 'ANFANG' + 'y'.repeat(30_000) + 'ENDE' });
  expect(post().reply_to).toBe('a@b.de');
  expect(post().text).toContain('ENDE');
  expect(post().text).not.toContain('ANFANG');
});

test('weist Unbrauchbares ab, ohne etwas zu senden', async () => {
  expect((await sende({ text: '  ' })).status).toBe(400);
  expect((await sende({ text: 'x', falle: 'spam' })).status).toBe(400);
  expect((await sende({ text: 'x', mail: 'a@b.de, c@d.de' })).status).toBe(400);
  expect((await sende({ text: 'x'.repeat(10_001) })).status).toBe(413);
  expect((await sende('null')).status).toBe(400);
  expect((await sende({ text: 'x' }, { origin: 'https://fremd.test' })).status).toBe(403);
  expect((await sende({ text: 'x' }, { origin: null })).status).toBe(403);
  expect((await sende({ text: 'x' }, { key: '' })).status).toBe(501);
  expect(resend).not.toHaveBeenCalled();
});

test('bremst Massensendungen je Adresse', async () => {
  for (let i = 0; i < 5; i++) expect((await sende({ text: 'x' })).status).toBe(200);
  expect((await sende({ text: 'x' })).status).toBe(429);
  expect((await sende({ text: 'x' }, { ip: '2' })).status).toBe(200);
});

test('meldet, wenn Resend ablehnt oder nicht antwortet', async () => {
  resend.mockResolvedValueOnce(new Response('', { status: 403 }));
  expect((await sende({ text: 'x' })).status).toBe(502);
  resend.mockRejectedValueOnce(new Error('Netz'));
  expect((await sende({ text: 'x' })).status).toBe(502);
});
