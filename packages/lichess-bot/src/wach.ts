// Verhindert unter Windows, dass der PC in den Ruhezustand geht, solange der Bot läuft (siehe paket/wach-halten.ps1).
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** Startet den Hilfsprozess; true, sobald die Sperre steht. Er endet von selbst mit diesem Programm. */
export function halteWach(ordner: string, powershell = POWERSHELL): Promise<boolean> {
  return new Promise((fertig) => {
    const p = spawn(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(ordner, 'wach-halten.ps1'), '-BotPid', String(process.pid)], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    p.on('error', () => fertig(false));
    p.on('exit', () => fertig(false));
    p.stdout.on('data', (d) => {
      fertig(String(d).includes('wach'));
      // Der Hilfsprozess soll das Ende des Bots nicht aufhalten
      p.stdout.destroy();
      p.unref();
    });
  });
}
