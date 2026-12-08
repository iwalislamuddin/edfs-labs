import { lang, setLang, type Lang } from '../i18n'

/** Sakelar bahasa ID/EN (tetap di pojok kanan atas). */
export default function LangSwitch() {
  const opt = (l: Lang, label: string) => (
    <button className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => lang !== l && setLang(l)}>
      {label}
    </button>
  )
  return (
    <div className="lang-switch" role="group" aria-label="Language">
      {opt('id', 'ID')}
      {opt('en', 'EN')}
    </div>
  )
}
