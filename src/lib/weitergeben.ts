// Dateien aus der App herausgeben: am Handy über das Teilen-Menü („In Dateien sichern“, Drive, Mail …), sonst als Download.

export function geraetName(): string {
  const ua = navigator.userAgent;
  const handy = /iPhone|iPad|Android|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  return handy ? 'Handy' : 'PC';
}

/** Datei weitergeben: Teilen-Menü (Handy: AirDrop, Mail, Drive …), sonst herunterladen */
export async function weitergeben(f: File): Promise<'geteilt' | 'geladen' | 'abgebrochen'> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [f] }) && geraetName() === 'Handy') {
    try {
      await nav.share({ files: [f], title: f.name });
      return 'geteilt';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'abgebrochen';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'geladen';
}

/** Link weitergeben: am Handy über das Teilen-Menü, sonst in die Zwischenablage */
export async function linkWeitergeben(url: string): Promise<'geteilt' | 'kopiert' | 'abgebrochen' | 'fehler'> {
  if (typeof navigator.share === 'function' && geraetName() === 'Handy') {
    try {
      await navigator.share({ url });
      return 'geteilt';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'abgebrochen';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'kopiert';
  } catch {
    return 'fehler';
  }
}
