import { set } from './db';

export async function openInEditor(farbe: 'white' | 'black', sans: string[]) {
  await set('editor-goto', { farbe, sans });
  location.hash = '#editor';
}
