import { t } from './i18n.svelte';

const GRUND = {
  matt: 'es.g.matt',
  patt: 'es.g.patt',
  wiederholung: 'es.g.wdh',
  '50': 'es.g.f50',
  '20': 'es.g.f20',
  material: 'es.g.mat',
  aufgegeben: 'es.g.auf',
  koenig_allein: 'es.g.allein',
} as const;
/** Warum ein Endspiel zu Ende ist, als Text */
export const esGrund = (g: string): string => (g in GRUND ? t(GRUND[g as keyof typeof GRUND]) : '');
