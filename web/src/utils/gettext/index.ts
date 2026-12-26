type Params<T extends string> = Record<ParamKeys<T>, string | number>
type ParamKeys<T extends string> = T extends `${string}%{${infer Key}}${infer Rest}`
  ? Trim<Key> | ParamKeys<Rest>
  : never
type Trim<T extends string> = T extends ` ${infer Rest}` | `${infer Rest} ` ? Trim<Rest> : T

// 带上下文的键为 `上下文\u0004msgid`，数组为各复数形式
type Catalog = Record<string, string | string[]>

// 由 gettext:compile 生成
const catalogs = import.meta.glob<Catalog>('@/locales/*.json', { import: 'default' })

export const locales = {
  en: 'English',
  zh_CN: '简体中文',
  zh_TW: '繁體中文',
  ru_RU: 'Русский',
  vi_VN: 'Tiếng Việt',
}

let current = 'zh_CN'
let catalog: Catalog = {}

export async function setCurrent(language: string) {
  catalog = (await catalogs[`/src/locales/${language}.json`]?.()) ?? {}
  current = language
}

export function getCurrent() {
  return current
}

// msgstr 的下标顺序，与 Crowdin 的 Plural-Forms 一致
const pluralCategories: Intl.LDMLPluralRule[] = ['zero', 'one', 'two', 'few', 'many', 'other']

function pluralIndex(n: number) {
  const rules = new Intl.PluralRules(current.replace('_', '-'))
  const used = rules.resolvedOptions().pluralCategories
  return pluralCategories.filter((category) => used.includes(category)).indexOf(rules.select(n))
}

function translate(key: string, untranslated: string, n: number, params?: Record<string, unknown>) {
  const entry = catalog[key]
  const message = (Array.isArray(entry) ? entry[pluralIndex(n)] : entry) || untranslated
  if (!params) return message
  return message.replace(/%\{(.+?)\}/g, (_, name: string) =>
    String(params[name.trim()] ?? name.trim()),
  )
}

export function $gettext<T extends string>(msgid: T, params?: Params<T>) {
  return translate(msgid, msgid, 1, params)
}

export function $pgettext<T extends string>(context: string, msgid: T, params?: Params<T>) {
  return translate(`${context}\u0004${msgid}`, msgid, 1, params)
}

export function $ngettext<T extends string, P extends string>(
  msgid: T,
  plural: P,
  n: number,
  params?: Params<T> & Params<P>,
) {
  return translate(msgid, n === 1 ? msgid : plural, n, params)
}
