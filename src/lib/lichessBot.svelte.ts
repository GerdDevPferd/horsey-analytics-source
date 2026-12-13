// Regel-Gegner als Lichess-Bot (offizielle Bot-API), läuft im Browser-Tab, solange er offen ist.
// Ablauf: /api/stream/event liefert Herausforderungen und Partiestarts; je Partie /api/bot/game/stream/{id}
// lesen und am Zug mit dem gewählten Level ziehen. Das Konto muss ein Bot-Konto sein (einmalig, nicht umkehrbar).
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { ndjson } from './games';
import { toEngineUci } from './engine';
import * as RG from './regelGegner';
import { t } from './i18n.svelte';

const API = 'https://lichess.org';

export interface BotEinstellungen {
  token: string;
  level: RG.Level;
  /** nach jedem Zug die Regel in den Partie-Chat schreiben */
  chat: boolean;
  /** leer = alle; sonst nur Herausforderungen dieser Lichess-Namen (Komma) */
  nurVon: string;
  /** deutsch oder englisch für den Chat */
  erklaere: (e: RG.Entscheidung) => string;
  /** Begrüßung im Chat */
  hallo: string;
}

export interface BotStatus {
  laeuft: boolean;
  name: string;
  partien: Record<string, { gegner: string; farbe: string; zuege: number; ende?: string }>;
  log: string[];
}

export const botStatus: BotStatus = $state({ laeuft: false, name: '', partien: {}, log: [] });
const MAX_PARTIEN = 3;

let stopper: AbortController | null = null;
let einst: BotEinstellungen | null = null;

const log = (s: string) => {
  const zeit = new Date().toLocaleTimeString();
  botStatus.log = [`${zeit} ${s}`, ...botStatus.log].slice(0, 60);
};

async function api(pfad: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(API + pfad, {
    ...init,
    headers: { Authorization: `Bearer ${einst!.token}`, ...(init.headers ?? {}) },
    signal: stopper?.signal,
  });
  if (!res.ok && res.status !== 404) throw new Error(`${pfad}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res;
}
const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

/** Kontoname und ob es schon ein Bot ist */
export async function konto(token: string): Promise<{ name: string; bot: boolean }> {
  const r = await fetch(API + '/api/account', { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return { name: j.username, bot: j.title === 'BOT' };
}

/** Konto dauerhaft zum Bot machen (nur Konten ohne Partien) */
export async function zumBot(token: string): Promise<void> {
  const r = await fetch(API + '/api/bot/account/upgrade', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
}

export async function starten(e: BotEinstellungen) {
  if (botStatus.laeuft) return;
  einst = e;
  stopper = new AbortController();
  botStatus.laeuft = true;
  botStatus.partien = {};
  try {
    const k = await konto(e.token);
    botStatus.name = k.name;
    if (!k.bot) throw new Error(t('rg.bot.keinBot'));
    log(t('rg.bot.log.online', { name: k.name, l: e.level }));
    // Ereignis-Strom; bricht er ab (Netz), nach kurzer Pause neu verbinden
    while (botStatus.laeuft) {
      try {
        const res = await api('/api/stream/event');
        for await (const ev of ndjson(res)) {
          if (!botStatus.laeuft) break;
          const typ = ev.type as string;
          if (typ === 'challenge') herausforderung(ev.challenge as Record<string, any>);
          else if (typ === 'gameStart') partie((ev.game as Record<string, any>).gameId ?? (ev.game as Record<string, any>).id);
        }
      } catch (ex) {
        if (!botStatus.laeuft) break;
        log(t('rg.bot.log.verbindung', { f: String(ex) }));
      }
      await new Promise((r) => setTimeout(r, 5000));
    }
  } catch (ex) {
    if (botStatus.laeuft) log(t('rg.bot.log.fehler', { f: String(ex) }));
  } finally {
    botStatus.laeuft = false;
    log(t('rg.bot.log.offline'));
  }
}

export function stoppen() {
  botStatus.laeuft = false;
  stopper?.abort();
}

async function herausforderung(c: Record<string, any>) {
  const von = String(c.challenger?.name ?? '');
  if (von.toLowerCase() === botStatus.name.toLowerCase()) return; // eigene Herausforderung
  const variante = c.variant?.key;
  const erlaubt = einst!.nurVon.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  let grund = '';
  if (variante !== 'standard' && variante !== 'fromPosition') grund = 'standard';
  else if (erlaubt.length && !erlaubt.includes(von.toLowerCase())) grund = 'generic';
  else if (Object.values(botStatus.partien).filter((p) => !p.ende).length >= MAX_PARTIEN) grund = 'later';
  try {
    if (grund) {
      await api(`/api/challenge/${c.id}/decline`, form({ reason: grund }));
      log(t('rg.bot.log.abgelehnt', { name: von, grund }));
    } else {
      await api(`/api/challenge/${c.id}/accept`, { method: 'POST' });
      log(t('rg.bot.log.angenommen', { name: von }));
    }
  } catch (ex) {
    log(String(ex));
  }
}

/** Einen anderen Spieler oder Bot herausfordern (z. B. für eine Wertung gegen andere Bots) */
export async function herausfordern(name: string, minuten: number, inkrement: number, gewertet: boolean) {
  const r = await api(`/api/challenge/${encodeURIComponent(name)}`, form({ rated: String(gewertet), 'clock.limit': String(minuten * 60), 'clock.increment': String(inkrement), color: 'random' }));
  log(t('rg.bot.log.gefordert', { name, tc: `${minuten}+${inkrement}${gewertet ? ' ' + t('rg.bot.gewertet') : ''}`, s: r.status }));
}

async function partie(id: string) {
  if (!id || botStatus.partien[id]) return;
  botStatus.partien[id] = { gegner: '', farbe: '', zuege: 0 };
  let startFen = INITIAL_FEN;
  let meine: 'white' | 'black' = 'white';
  let begruesst = false;
  try {
    const res = await api(`/api/bot/game/stream/${id}`);
    for await (const ev of ndjson(res)) {
      if (!botStatus.laeuft) break;
      let st: Record<string, any> | null = null;
      if (ev.type === 'gameFull') {
        const g = ev as Record<string, any>;
        startFen = g.initialFen && g.initialFen !== 'startpos' ? g.initialFen : INITIAL_FEN;
        meine = String(g.white?.id ?? '').toLowerCase() === botStatus.name.toLowerCase() ? 'white' : 'black';
        const gegner = meine === 'white' ? g.black : g.white;
        botStatus.partien[id] = { gegner: gegner?.name ?? gegner?.id ?? (gegner?.aiLevel ? 'Stockfish ' + gegner.aiLevel : '?'), farbe: meine, zuege: 0 };
        log(t('rg.bot.log.partie', { id, name: botStatus.partien[id].gegner }));
        st = g.state;
        if (!begruesst) {
          begruesst = true;
          chat(id, einst!.hallo);
        }
      } else if (ev.type === 'gameState') st = ev;
      if (!st) continue;
      if (st.status && st.status !== 'started' && st.status !== 'created') {
        botStatus.partien[id] = { ...botStatus.partien[id], ende: String(st.status) + (st.winner ? ' · ' + st.winner : '') };
        log(t('rg.bot.log.ende', { id, s: String(st.status) }));
        break;
      }
      const zuege = String(st.moves ?? '').split(' ').filter(Boolean);
      const pos = Chess.fromSetup(parseFen(startFen).unwrap()).unwrap();
      for (const u of zuege) pos.play(normalizeMove(pos, parseUci(u)!));
      botStatus.partien[id] = { ...botStatus.partien[id], zuege: zuege.length };
      if (pos.turn !== meine || pos.isEnd()) continue;
      const e = RG.waehle(pos, einst!.level, { zufall: true });
      if (!e) continue;
      const fen = makeFen(pos.toSetup());
      await api(`/api/bot/game/${id}/move/${toEngineUci(fen, e.uci)}`, { method: 'POST' });
      if (einst!.chat) chat(id, einst!.erklaere(e).slice(0, 140));
    }
  } catch (ex) {
    if (botStatus.laeuft) log(t('rg.bot.log.partieFehler', { id, f: String(ex) }));
  }
}

function chat(id: string, text: string) {
  api(`/api/bot/game/${id}/chat`, form({ room: 'player', text })).catch(() => {});
}
