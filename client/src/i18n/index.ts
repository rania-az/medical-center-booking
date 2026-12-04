import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { el } from './el';
import { en } from './en';

const LANG_KEY = 'medcenter.lang';
const saved = localStorage.getItem(LANG_KEY);

i18n.use(initReactI18next).init({
  resources: { el: { translation: el }, en: { translation: en } },
  lng: saved === 'en' || saved === 'el' ? saved : 'el',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (lng) => {
  localStorage.setItem(LANG_KEY, lng);
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
