// Cloudflare Pages Function (Leon 21.12.): hält die Google-Drive-Anmeldung dauerhaft. Die App holt sich einmal einen
// „Refresh-Token“ (Anmeldung mit access_type=offline) und tauscht ihn hier gegen neue Zugangs-Tokens (je 1 Stunde).
// Dafür braucht Google das Client-Secret – das liegt nur hier als Umgebungsvariable GOOGLE_CLIENT_SECRET bei Cloudflare,
// nie in der App. Die Funktion speichert nichts; der Refresh-Token bleibt im Browser des Nutzers.
import { GOOGLE_CLIENT_ID } from '../../src/lib/googleConfig';

interface Env {
  GOOGLE_CLIENT_SECRET?: string;
}
interface Ctx {
  request: Request;
  env: Env;
}

const antwort = (x: unknown, status = 200) =>
  new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Ist die dauerhafte Anmeldung eingerichtet? */
export const onRequestGet = ({ env }: Ctx) => antwort({ dauerhaft: !!env.GOOGLE_CLIENT_SECRET });

export const onRequestPost = async ({ request, env }: Ctx) => {
  if (!env.GOOGLE_CLIENT_SECRET) return antwort({ error: 'kein_secret' }, 501);
  const selbst = new URL(request.url).origin;
  const herkunft = request.headers.get('Origin');
  if (herkunft && herkunft !== selbst) return antwort({ error: 'herkunft' }, 403);
  let b: { code?: string; redirect_uri?: string; refresh_token?: string };
  try {
    b = await request.json();
  } catch {
    return antwort({ error: 'anfrage' }, 400);
  }
  const p = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET });
  if (b.code && b.redirect_uri) {
    // nur Rücksprünge auf diese App
    if (new URL(b.redirect_uri).origin !== selbst) return antwort({ error: 'redirect_uri' }, 400);
    p.set('grant_type', 'authorization_code');
    p.set('code', b.code);
    p.set('redirect_uri', b.redirect_uri);
  } else if (b.refresh_token) {
    p.set('grant_type', 'refresh_token');
    p.set('refresh_token', b.refresh_token);
  } else return antwort({ error: 'anfrage' }, 400);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: p });
  const j = (await r.json()) as Record<string, unknown>;
  return antwort({ access_token: j.access_token, expires_in: j.expires_in, refresh_token: j.refresh_token, error: j.error }, r.status);
};
