import { globSync, readFileSync, writeFileSync } from 'node:fs'

import PO from 'pofile'
import { type ESTree, parseSync, Visitor } from 'vite'

type Field = 'msgctxt' | 'msgid' | 'msgid_plural'

// 翻译函数的前几个实参依次对应的条目字段
const functions = new Map<string, Field[]>([
  ['$gettext', ['msgid']],
  ['$pgettext', ['msgctxt', 'msgid']],
  ['$ngettext', ['msgid', 'msgid_plural']],
])

// 字面量、无插值模板串及其拼接的值，其余返回 null
function evaluate(node?: ESTree.Node): string | null {
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' ? node.value : null
    case 'TemplateLiteral':
      return node.expressions.length ? null : node.quasis[0]!.value.cooked
    case 'ParenthesizedExpression':
      return evaluate(node.expression)
    case 'BinaryExpression': {
      const left = evaluate(node.left)
      const right = evaluate(node.right)
      return node.operator === '+' && left !== null && right !== null ? left + right : null
    }
    default:
      return null
  }
}

const pot = new PO()
pot.headers['Content-Type'] = 'text/plain; charset=UTF-8'
const items = new Map<string, InstanceType<typeof PO.Item>>()

const files = globSync('src/**/*.{ts,tsx}').sort((a, b) => a.localeCompare(b, 'en'))
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  const { program, errors } = parseSync(file, source)
  if (errors.length) throw new Error(`${file} 解析失败：${errors[0]!.message}`)

  new Visitor({
    CallExpression({ callee, arguments: args }) {
      const name = callee.type === 'MemberExpression' ? callee.property : callee
      const fields = name.type === 'Identifier' && functions.get(name.name)
      if (!fields) return

      const reference = `${file}:${source.slice(0, name.start).split('\n').length}`
      const values = fields.map((_, index) => evaluate(args[index]))
      if (values.includes(null)) {
        console.warn(`${reference} 的参数不是字符串字面量，已跳过`)
        return
      }

      const key = fields.map((field, index) => field + values[index]).join('\0')
      let item = items.get(key)
      if (!item) {
        item = Object.assign(
          new PO.Item(),
          Object.fromEntries(fields.map((field, index) => [field, values[index]])),
        )
        items.set(key, item)
        pot.items.push(item)
      }
      item.references.push(reference)
    },
  }).visit(program)
}

writeFileSync('src/locales/frontend.pot', pot.toString())
console.info(`已从 ${files.length} 个文件提取 ${pot.items.length} 条文案`)
