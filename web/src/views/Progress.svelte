<script lang="ts">
  // Trainer › Fortschritt: Lernstand je Repertoire-Datei und Wiederholungen der letzten Wochen.
  import { t } from '../lib/i18n.svelte';
  import type { LoadedRep } from '../lib/repertoires';
  import * as TR from '../lib/trainer';

  let { reps, data }: { reps: LoadedRep[]; data: TR.TrainerData | null } = $props();

  const STAGES: { id: TR.Stage; color: string }[] = [
    { id: 'neu', color: '#c5cad3' },
    { id: 'lern', color: '#e0a43a' },
    { id: 'kurz', color: '#a8d5ad' },
    { id: 'mittel', color: '#58a86f' },
    { id: 'sicher', color: '#1f6b41' },
  ];

  const rows = $derived.by(() => {
    if (!data) return [];
    const now = Date.now() / 1000;
    return reps.map((r) => {
      const cards = TR.buildCards([{ name: r.name, color: r.color, games: r.games }]);
      const by: Record<TR.Stage, number> = { neu: 0, lern: 0, kurz: 0, mittel: 0, sicher: 0 };
      let due = 0;
      let right = 0;
      let wrong = 0;
      for (const k of cards.keys()) {
        const x = data.karten[k];
        by[TR.stage(x)]++;
        if (x && (x.faellig ?? 0) <= now) due++;
        right += x?.richtig ?? 0;
        wrong += x?.falsch ?? 0;
      }
      return { name: r.file.path.replace(/\.pgn$/i, ''), color: r.color, total: cards.size, by, due, rate: right + wrong ? Math.round((right * 100) / (right + wrong)) : null };
    });
  });

  // Wiederholungen je Tag, letzte 28 Tage
  const days = $derived.by(() => {
    const out: { day: string; n: number; f: number }[] = [];
    const v = data?.verlauf ?? {};
    for (let i = 27; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const e = v[key] ?? {};
      out.push({ day: key, n: (e.rep ?? 0) + (e.partie ?? 0), f: (e.rep_f ?? 0) + (e.partie_f ?? 0) });
    }
    return out;
  });
  const maxDay = $derived(Math.max(1, ...days.map((d) => d.n)));
</script>

<div class="progress">
  <section class="panel">
    <h2>{t('pr.byFile')}</h2>
    <div class="legend">
      {#each STAGES as s}<span><i style:background={s.color}></i>{t(`pr.${s.id}` as never)}</span>{/each}
    </div>
    <table>
      <thead>
        <tr>
          <th>{t('pr.file')}</th>
          <th class="num">{t('pr.positions')}</th>
          <th>{t('pr.state')}</th>
          <th class="num">{t('tr.due')}</th>
          <th class="num">{t('pr.right')}</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as r}
          <tr>
            <td>{r.color === 'white' ? '♔' : '♚'} {r.name}</td>
            <td class="num">{r.total}</td>
            <td class="barcell">
              <div class="bar">
                {#each STAGES as s}
                  {#if r.by[s.id]}<span style:width="{(r.by[s.id] * 100) / r.total}%" style:background={s.color} title="{t(`pr.${s.id}` as never)}: {r.by[s.id]}"></span>{/if}
                {/each}
              </div>
            </td>
            <td class="num">{r.due}</td>
            <td class="num">{r.rate === null ? '–' : `${r.rate} %`}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section class="panel">
    <h2>{t('pr.history')}</h2>
    <div class="chart" role="img" aria-label={t('pr.history')}>
      {#each days as d}
        <div class="col" title="{d.day}: {d.n} ({d.f} {t('pr.wrongs')})">
          <span class="ok" style:height="{((d.n - d.f) * 100) / maxDay}%"></span>
          <span class="bad" style:height="{(d.f * 100) / maxDay}%"></span>
        </div>
      {/each}
    </div>
    <div class="axis muted"><span>{days[0]?.day.slice(5)}</span><span>{t('pr.today')}</span></div>
  </section>
</div>

<style>
  .progress {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 900px;
  }
  h2 {
    font-size: 15px;
    margin: 0 0 10px;
  }
  .legend {
    display: flex;
    gap: 14px;
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 8px;
    flex-wrap: wrap;
  }
  .legend i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 5px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th {
    text-align: left;
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--line);
    padding: 4px 6px;
  }
  td {
    padding: 5px 6px;
    border-bottom: 1px solid var(--line);
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .barcell {
    width: 40%;
  }
  .bar {
    display: flex;
    height: 12px;
    border-radius: 3px;
    overflow: hidden;
    background: var(--line);
  }
  .chart {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 120px;
  }
  .col {
    flex: 1;
    height: 100%;
    display: flex;
    flex-direction: column-reverse;
  }
  .ok {
    background: #58a86f;
    border-radius: 2px 2px 0 0;
  }
  .bad {
    background: #e0a43a;
  }
  .axis {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    margin-top: 4px;
  }
</style>
