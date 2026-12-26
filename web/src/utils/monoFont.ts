import '@fontsource-variable/jetbrains-mono/wght-italic.css'
import '@fontsource-variable/jetbrains-mono/wght.css'

/** 等宽字体可用后完成，加载失败也完成，此后测得的字符宽度才准确 */
export async function loadMonoFont() {
  await document.fonts.load("1em 'JetBrains Mono Variable'").catch(() => [])
}
