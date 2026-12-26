import { globSync, readFileSync, writeFileSync } from 'node:fs'

import PO from 'pofile'

for (const file of globSync('src/locales/*.po')) {
  const { items } = PO.parse(readFileSync(file, 'utf8'))
  const catalog: Record<string, string | string[]> = {}
  for (const { msgctxt, msgid, msgstr, flags, obsolete } of items) {
    if (!msgstr[0] || flags.fuzzy || obsolete) continue
    catalog[msgctxt ? `${msgctxt}\u0004${msgid}` : msgid] = msgstr.length > 1 ? msgstr : msgstr[0]
  }
  writeFileSync(file.replace(/\.po$/, '.json'), JSON.stringify(catalog))
}
