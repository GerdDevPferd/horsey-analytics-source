// Cloudflare Pages Function (Leon 24.12.): nimmt das Feedback-Formular entgegen und schickt es über Resend per E-Mail an
// Leon. Der Schlüssel liegt nur bei Cloudflare (Umgebungsvariable RESEND_API_KEY). Ohne eigene Domain stellt Resend nur an
// die Adresse des Resend-Kontos zu, es muss also mit FEEDBACK_MAIL angelegt sein. Die Funktion speichert und
// protokolliert nichts; die IP-Adresse steht nur kurz im Arbeitsspeicher, um Massensendungen zu bremsen.
import { FEEDBACK_MAIL } from '../../src/lib/feedbackConfig';

interface Env {
  RESEND_API_KEY?: string;
}
interface Ctx {
  request: Request;
  env: Env;
}

const MAX_ANFRAGE = 200_000; // Zeichen
const MAX_TEXT = 10_000;
const MAX_LOG = 20_000;
const FENSTER = 10 * 60_000;
const JE_ADRESSE = 5; // Nachrichten je Fenster
const INSGESAMT = 30;

const antwort = (x: unknown, status = 200) =>
  new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

let gesendet: { ip: string; zeit: number }[] = [];
/** Bremse je Cloudflare-Instanz; die feste Obergrenze setzt das Tageskontingent bei Resend */
function gebremst(ip: string): boolean {
  const jetzt = Date.now();
  gesendet = gesendet.filter((x) => jetzt - x.zeit < FENSTER);
  if (gesendet.length >= INSGESAMT || gesendet.filter((x) => x.ip === ip).length >= JE_ADRESSE) return true;
  gesendet.push({ ip, zeit: jetzt });
  return false;
}

const feld = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

/** Ist der Versand eingerichtet? */
export const onRequestGet = ({ env }: Ctx) => antwort({ bereit: !!env.RESEND_API_KEY });

export const onRequestPost = async ({ request, env }: Ctx) => {
  if (!env.RESEND_API_KEY) return antwort({ error: 'kein_schluessel' }, 501);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return antwort({ error: 'herkunft' }, 403);
  let b: Record<string, unknown>;
  try {
    const roh = await request.text();
    if (roh.length > MAX_ANFRAGE) return antwort({ error: 'zu_lang' }, 413);
    b = JSON.parse(roh);
    if (!b || typeof b !== 'object') throw new Error();
  } catch {
    return antwort({ error: 'anfrage' }, 400);
  }
  const text = feld(b.text);
  const mail = feld(b.mail);
  const log = feld(b.log).slice(-MAX_LOG);
  // „falle“ ist ein unsichtbares Feld, das nur Programme ausfüllen
  if (!text || feld(b.falle)) return antwort({ error: 'anfrage' }, 400);
  if (text.length > MAX_TEXT) return antwort({ error: 'zu_lang' }, 413);
  if (mail && (mail.length > 254 || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(mail))) return antwort({ error: 'mail' }, 400);
  if (gebremst(request.headers.get('CF-Connecting-IP') ?? '')) return antwort({ error: 'zu_viele' }, 429);

  const anfang = text.replace(/\s+/g, ' ');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Horsey Analytics <onboarding@resend.dev>',
      to: [FEEDBACK_MAIL],
      ...(mail ? { reply_to: mail } : {}),
      subject: `Horsey Analytics – Feedback: ${anfang.length > 60 ? anfang.slice(0, 60) + '…' : anfang}`,
      text: `${text}\n\n---\n${mail ? `Antwort an: ${mail}` : 'Anonym (keine Adresse angegeben)'}\n${feld(b.info).slice(0, 1000)}${log ? `\n\n--- Protokoll ---\n${log}` : ''}\n`,
    }),
  }).catch(() => null);
  return r?.ok ? antwort({ ok: true }) : antwort({ error: 'versand', status: r?.status }, 502);
};
