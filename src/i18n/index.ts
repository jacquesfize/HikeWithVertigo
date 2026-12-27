import { createI18n } from 'vue-i18n'
import { en } from './en'
import { fr } from './fr'

export type Locale = 'fr' | 'en'
const saved = localStorage.getItem('locale')

export const i18n = createI18n({
  legacy: false,
  locale: (saved === 'en' ? 'en' : 'fr') as Locale,
  fallbackLocale: 'fr',
  messages: { fr, en },
})
document.documentElement.lang = i18n.global.locale.value

export function setLocale(locale: Locale) {
  i18n.global.locale.value = locale
  localStorage.setItem('locale', locale)
  document.documentElement.lang = locale
}
