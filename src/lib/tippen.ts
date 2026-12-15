// Ob ein Element Tastatureingaben selbst braucht (Textfeld, Auswahlliste). Häkchen, Knöpfe und Schieber zählen nicht:
// Nach einem Klick darauf sollen Pfeiltasten & Co. wieder die Züge steuern (Leon 15.12.).
export function tippt(el: EventTarget | null | undefined): boolean {
  const e = el as HTMLElement | null;
  if (!e?.tagName) return false;
  if (e.isContentEditable) return true;
  if (e.tagName === 'TEXTAREA' || e.tagName === 'SELECT') return true;
  if (e.tagName === 'INPUT') return !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test((e as HTMLInputElement).type);
  return false;
}

/** Fokus aus einem Formularfeld nehmen (Klick aufs Brett), damit die Tasten wieder dem Brett gehören */
export function fokusFreigeben(innerhalb?: HTMLElement | null) {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || (innerhalb && innerhalb.contains(a))) return;
  if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(a.tagName)) a.blur();
}
