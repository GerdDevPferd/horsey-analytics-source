// Der Rule-Bot als eigener Prozess über UCI. So blockiert langes Rechnen die Verbindung nicht,
// und neue Stufen kommen allein durch eine neue Engine dazu.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

export interface Antwort { zug: string; /** ganze Begründung */ en: string; de: string; /** nur der Grund, in einem Satz */ kurz: { en: string; de: string } }

export class Maschine {
  private p: ChildProcessWithoutNullStreams;
  private warten: { fertig: (z: string[]) => void; fehler: (e: Error) => void; bis: string; zeilen: string[] } | null = null;
  private tot: Error | null = null;

  constructor(datei: string) {
    this.p = spawn(process.execPath, [datei], { stdio: 'pipe', windowsHide: true });
    let stderr = '';
    this.p.stderr.on('data', (d) => { stderr = (stderr + d).slice(-500); });
    this.p.stdin.on('error', () => {});
    createInterface({ input: this.p.stdout }).on('line', (z) => {
      const w = this.warten;
      if (!w) return;
      w.zeilen.push(z);
      if (z.startsWith(w.bis)) { this.warten = null; w.fertig(w.zeilen); }
    });
    const ende = (e: Error) => { this.tot = e; this.warten?.fehler(e); this.warten = null; };
    this.p.on('error', ende);
    this.p.on('exit', () => ende(new Error('Engine beendet. ' + stderr)));
  }

  private frage(befehle: string[], bis: string): Promise<string[]> {
    if (this.tot) return Promise.reject(this.tot);
    return new Promise((fertig, fehler) => {
      this.warten = { fertig, fehler, bis, zeilen: [] };
      this.p.stdin.write(befehle.join('\n') + '\n');
    });
  }

  get lebt() { return !this.tot; }

  /** höchste Stufe, wie die Engine sie meldet */
  async hoechsteStufe(): Promise<number> {
    const z = (await this.frage(['uci'], 'uciok')).find((x) => x.startsWith('option name Skill '));
    return Number(z?.match(/ max (\d+)/)?.[1] ?? 1);
  }

  async denke(startFen: string, zuege: string[], stufe: number): Promise<Antwort> {
    const pos = `position ${startFen === 'startpos' ? 'startpos' : 'fen ' + startFen}${zuege.length ? ' moves ' + zuege.join(' ') : ''}`;
    const z = await this.frage([`setoption name Skill value ${stufe}`, 'setoption name Language value both', pos, 'go'], 'bestmove');
    const en = z.find((x) => x.startsWith('info string skill '))?.split(' | ').slice(2).join(' | ') ?? '';
    const zeile = (anfang: string) => z.find((x) => x.startsWith(anfang))?.slice(anfang.length) ?? '';
    return { zug: z[z.length - 1].split(' ')[1], en, de: zeile('info string de | '), kurz: { en: zeile('info string short en | '), de: zeile('info string short de | ') } };
  }

  ende() { this.p.kill(); }
}
