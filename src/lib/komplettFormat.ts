// JSON kann keine Map/Set/Date – als markierte Objekte ablegen
export function ersetzer(_k: string, v: unknown): unknown {
  if (v instanceof Map) return { __t: 'Map', v: [...v] };
  if (v instanceof Set) return { __t: 'Set', v: [...v] };
  if (v instanceof Date) return { __t: 'Date', v: v.toISOString() };
  return v;
}
export function wiederbeleber(_k: string, v: unknown): unknown {
  if (v && typeof v === 'object' && '__t' in (v as object)) {
    const o = v as { __t: string; v: unknown };
    if (o.__t === 'Map') return new Map(o.v as [unknown, unknown][]);
    if (o.__t === 'Set') return new Set(o.v as unknown[]);
    if (o.__t === 'Date') return new Date(o.v as string);
  }
  return v;
}
