// Nicht fertig gewordene Läufe wieder aufnehmen (Leon 21.12.): je Merk-Schlüssel, wie der Lauf neu startet.
// Wird erst beim Wiederaufnehmen geladen; die Läufe reihen sich ganz normal in die Warteschlange ein.
import type { Merk } from './prozesse.svelte';
import type { ProgFilter } from './batch.svelte';
import type { RbFilter } from './builder.svelte';

export async function fortsetzen(m: Merk): Promise<void> {
  const a = m.args ?? [];
  const B = await import('./batch.svelte');
  const alle = async () => (await import('./repertoires')).loadAll();
  switch (m.key) {
    case 'partien':
      await (await import('./gamesRun.svelte')).pruefen(a[0] === 'repertoires' ? 'repertoires' : 'voll');
      return;
    case 'rate':
      await B.rateGames();
      return;
    case 'prog':
      await B.runPrognosis(a[0] as ProgFilter, (a[1] as 'db' | 'sf') ?? 'db', !!a[2]);
      return;
    case 'weak':
      await B.runWeak(await alle(), () => {});
      return;
    case 'traps':
      await B.runTraps(await alle(), String(a[0] ?? ''), () => {});
      return;
    case 'critical': {
      const TR = await import('./trainer');
      const karten = TR.buildCards((await alle()).map((r) => ({ name: r.name, color: r.color, games: r.games })));
      await B.runCritical([...karten.values()], () => {});
      return;
    }
    case 'tactics':
      await B.runTactics(() => {});
      return;
    case 'endgames':
      await B.runEndgames(() => {});
      return;
    case 'vorteil':
      await B.runVorteil(() => {});
      return;
    case 'blunder':
      await B.runBlunderVor(Number(a[0]) || 30);
      return;
    case 'zahlen':
      await (await import('./abdeckungLauf.svelte')).zahlenHolen((a[0] as string[]) ?? [], a[1] as RbFilter);
      return;
    case 'rc':
      await (await import('./abdeckungLauf.svelte')).repCheckLaufen();
      return;
  }
}
