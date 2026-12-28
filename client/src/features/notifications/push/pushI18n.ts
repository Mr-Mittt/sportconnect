import i18next from 'i18next';
import enumsEn from '@/locales/en/enums.json';
import enumsVi from '@/locales/vi/enums.json';

/**
 * CLIENT-PWA-2: the service worker's own i18next, loaded with the `enums` namespace only (the notification sentences, en and vi), so the
 * worker bundle does not carry the app's other 15 namespaces. The worker never runs the app's `i18n.ts` (that one reads `localStorage` and
 * the DOM). The language is switched per push, from the payload's `lang`.
 */
export function initPushI18n(): Promise<unknown> {
  return i18next.init({
    resources: { en: { enums: enumsEn }, vi: { enums: enumsVi } },
    lng: 'en',
    fallbackLng: 'en',
    ns: ['enums'],
    defaultNS: 'enums',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}
