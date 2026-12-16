<script setup lang="ts">
import '@fontsource-variable/jetbrains-mono/wght-italic.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import copy2clipboard from '@vavt/copy2clipboard'
import Anser from 'anser'
import { useGettext } from 'vue3-gettext'

import file from '@/api/panel/file'
import ws from '@/api/ws'

const { $gettext, $ngettext } = useGettext()
const props = defineProps({
  path: {
    type: String,
    required: false,
  },
  service: {
    type: String,
    required: false,
  },
  container: {
    type: String,
    required: false,
  },
})

interface LogLine {
  id: number
  html: string
  text: string
  // wrap 模式下的实测行高，未测量按单行估计
  h?: number
}

type ConnStatus = 'connecting' | 'connected' | 'error'

const MAX_LINES = 5000
// 视口外上下各多渲染的行数
const OVERSCAN = 15

const lines = ref<LogLine[]>([])
const followMode = ref(true)
const initialLoading = ref(true)
const isLoadingMore = ref(false)
const hasMore = ref(false)
// 翻过历史后才提示到顶，首屏不足一页时不提示
const loadedOlder = ref(false)
const fontSize = useStorage('log-font-size', 13)
const wrapLines = useStorage('log-wrap-lines', false)
const status = ref<ConnStatus>('connecting')
const searchKeyword = ref('')
const matchedLineId = ref<number | null>(null)
const pendingNew = ref(0)
const scrollEl = ref<HTMLElement | null>(null)
const windowEl = ref<HTMLElement | null>(null)
const shellEl = ref<HTMLElement | null>(null)

const { isFullscreen, toggle: toggleFullscreen } = useFullscreen(shellEl)

const statusText = computed(() =>
  status.value === 'connected'
    ? $gettext('Connected')
    : status.value === 'connecting'
      ? $gettext('Connecting...')
      : $gettext('Connection failed, retrying...'),
)

// 挂 body 时全屏不可见，且被 n-modal 抢焦点
const popoverTo = computed(() => shellEl.value ?? 'body')

const decoder = new TextDecoder()

let nextId = 0
let pendingTail = ''
// 帧内攒下的原始行
let incoming: string[] = []
let flushScheduled = false
let loadedFromEnd = 0
// 首屏时的文件大小，作为反向翻页与实时跟踪的共同锚点
let anchorSize = 0
let nextCursor = ''
let followWs: WebSocket | null = null
let suppressScrollHandler = false
// cleanup 时自增，用于作废旧请求与旧 socket
let session = 0
let reconnectTimer: ReturnType<typeof setTimeout> | null = null

const sourceParams = computed(() =>
  props.path
    ? { path: props.path }
    : props.service
      ? { service: props.service }
      : props.container
        ? { container: props.container }
        : null,
)

const titleLabel = computed(() => props.path || props.service || props.container || '')

const supported = computed(() => !!sourceParams.value)

const NON_CSI_ESCAPE =
  // oxlint-disable-next-line no-control-regex
  /\x1b[\]PX^_][\s\S]*?(?:\x07|\x1b\\|$)|\x1b[\x20-\x2f]+[\x30-\x7e]|\x1b[\x30-\x5a\x5c-\x7e]|\x1b$/g

const normalizeLine = (raw: string) => {
  let line = raw.replace(/\r+$/, '')
  line = line.slice(line.lastIndexOf('\r') + 1).replace(NON_CSI_ESCAPE, '')
  if (!line.includes('\b')) return line
  const out: string[] = []
  for (const ch of line) {
    if (ch === '\b') out.pop()
    else out.push(ch)
  }
  return out.join('')
}

// 0–15 号色由 Anser 映射为类名，不经此处
const paletteColor = (n: number) => {
  if (n >= 232) {
    const v = 8 + (n - 232) * 10
    return `rgb(${v}, ${v}, ${v})`
  }
  const level = (x: number) => (x ? 55 + x * 40 : 0)
  const c = n - 16
  return `rgb(${level(Math.floor(c / 36))}, ${level(Math.floor(c / 6) % 6)}, ${level(c % 6)})`
}

// 把 Anser 输出的 256 色与真彩色标记转为行内样式
const inlineColors = (html: string) =>
  html.replace(
    /<span class="([^"]*)"((?: data-ansi-truecolor-(?:fg|bg)="[^"]*")*)>/g,
    (tag, classes: string, attrs: string) => {
      const styles: string[] = []
      for (const [, n, kind] of classes.matchAll(/ansi-palette-(\d+)-(fg|bg)/g)) {
        styles.push(`${kind === 'fg' ? 'color' : 'background-color'}: ${paletteColor(Number(n))}`)
      }
      for (const [, kind, rgb] of attrs.matchAll(/data-ansi-truecolor-(fg|bg)="([^"]*)"/g)) {
        styles.push(`${kind === 'fg' ? 'color' : 'background-color'}: rgb(${rgb})`)
      }
      return styles.length ? `<span class="${classes}" style="${styles.join('; ')}">` : tag
    },
  )

// 行内容创建后不变，markRaw 省去逐行代理
const parseLine = (raw: string): LogLine => {
  const line = normalizeLine(raw)
  return markRaw({
    id: nextId++,
    text: Anser.ansiToText(line),
    html: inlineColors(Anser.ansiToHtml(Anser.escapeForHtml(line), { use_classes: true })),
  })
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 命中行改用纯文本标出关键词，舍弃 ANSI 着色
const renderLine = (line: LogLine) => {
  const kw = searchKeyword.value
  if (!kw || line.id !== matchedLineId.value) return line.html
  const re = new RegExp(escapeRegExp(Anser.escapeForHtml(kw)), 'gi')
  return Anser.escapeForHtml(line.text).replace(re, (m) => `<mark class="log-mark">${m}</mark>`)
}

// 取整数像素，保证虚拟定位与 CSS 渲染一致
const lineH = computed(() => Math.round(fontSize.value * 1.5))

const { width: viewportW, height: viewportH } = useElementSize(scrollEl)
// scrollTop 的响应式镜像
const scrollTopM = ref(0)

// h 变化靠 triggerRef(lines) 触发重算
let lastGeom = { total: 0, start: 0, end: 0, topPad: 0 }
const geometry = computed(() => {
  const n = lines.value.length
  const arr = toRaw(lines.value)
  const lh = lineH.value
  const st = scrollTopM.value
  const vh = viewportH.value
  const pad = OVERSCAN * lh
  let total: number
  let start: number
  let end: number
  let topPad: number
  if (!wrapLines.value) {
    start = Math.min(n, Math.max(0, Math.floor((st - pad) / lh)))
    end = Math.min(n, Math.max(start, Math.ceil((st + vh + pad) / lh)))
    total = n * lh
    topPad = start * lh
  } else {
    const topLimit = st - pad
    const bottomLimit = st + vh + pad
    total = 0
    start = -1
    end = n
    topPad = 0
    for (let i = 0; i < n; i++) {
      const h = arr[i]?.h ?? lh
      if (start < 0 && total + h > topLimit) {
        start = i
        topPad = total
      }
      if (end === n && total >= bottomLimit) end = i
      total += h
    }
    if (start < 0) {
      start = n
      topPad = total
    }
  }
  // 结果等价时复用旧引用，滚动未跨行时不级联重渲染
  const g = lastGeom
  if (g.total === total && g.start === start && g.end === end && g.topPad === topPad) return g
  return (lastGeom = { total, start, end, topPad })
})

const visibleLines = computed(() => {
  const { start, end } = geometry.value
  return lines.value.slice(start, end)
})

// 实测 wrap 行高，上方高度差回补到 scrollTop
const measureRendered = () => {
  if (!wrapLines.value) return
  const win = windowEl.value
  if (!win) return
  const vis = visibleLines.value
  // 子元素须与渲染行一一对应，容器内不得放其他元素
  const children = win.children
  if (children.length !== vis.length) return
  const lh = lineH.value
  const st = scrollTopM.value
  let offset = geometry.value.topPad
  let deltaAbove = 0
  let changed = false
  for (let i = 0; i < vis.length; i++) {
    const line = vis[i]
    if (!line) continue
    if (line.h === undefined) {
      const real = (children[i] as HTMLElement).offsetHeight
      // 元素不可见时测得 0，留待下轮测量
      if (real > 0) {
        line.h = real
        if (real !== lh) {
          changed = true
          // 整行位于视口上沿之上，增减的高度会平移当前画面
          if (offset + lh <= st) deltaAbove += real - lh
        }
      }
    }
    offset += line.h ?? lh
  }
  if (!changed) return
  triggerRef(lines)
  if (deltaAbove !== 0) setScrollTop((el) => el.scrollTop + deltaAbove)
}

watch(visibleLines, measureRendered, { flush: 'post' })

// 非 wrap 时 h 不参与几何，切回 wrap 时再清
const invalidateHeights = () => {
  if (!wrapLines.value) return
  for (const l of toRaw(lines.value)) l.h = undefined
  triggerRef(lines)
}

watch([wrapLines, fontSize, viewportW], invalidateHeights)

// 程序化滚动时抑制滚动回调，避免误判为用户滚动
const setScrollTop = (calc: (el: HTMLElement) => number) => {
  const el = scrollEl.value
  if (!el) return
  suppressScrollHandler = true
  el.scrollTop = calc(el)
  // 同步镜像，不等异步 scroll 事件
  scrollTopM.value = el.scrollTop
  requestAnimationFrame(() => {
    suppressScrollHandler = false
  })
}

const scrollToBottom = () => setScrollTop((el) => el.scrollHeight)

// 跳到已加载内容的开头，不触发翻页
const scrollToTop = () => {
  followMode.value = false
  setScrollTop(() => 0)
}

// 贴底后布局仍会变化，跟随时随尺寸与总高重新贴底
const stickToBottom = () => {
  if (followMode.value) scrollToBottom()
}
watch([viewportW, viewportH], stickToBottom)
watch(() => geometry.value.total, stickToBottom, { flush: 'post' })

const scheduleReconnect = () => {
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    startFollow()
  }, 3000)
}

// 按动画帧批量写入，避免高频 ws 帧逐帧重渲染
const flushIncoming = () => {
  flushScheduled = false
  const total = incoming.length
  if (total === 0) return
  // 先裁到上限再解析，省去无用的 ANSI 转换
  const batch = total > MAX_LINES ? incoming.slice(-MAX_LINES) : incoming
  incoming = []
  lines.value.push(...batch.map(parseLine))
  // 裁掉的行须同步退还翻页游标，避免上翻时跳过
  if (lines.value.length > MAX_LINES) {
    const removed = lines.value.splice(0, lines.value.length - MAX_LINES)
    loadedFromEnd = Math.max(0, loadedFromEnd - removed.length)
    // 暂停时按裁掉的高度回拉画面
    if (!followMode.value) {
      const lh = lineH.value
      const removedH = removed.reduce((s, l) => s + (l.h ?? lh), 0)
      nextTick(() => setScrollTop((el) => el.scrollTop - removedH))
    }
  }
  // 追加与裁剪相抵时总高不变，须主动贴底
  if (followMode.value) {
    nextTick(scrollToBottom)
  } else {
    pendingNew.value += total
  }
}

// 仅首次连接从锚点续读，重连只跟新增以免重放
const startFollow = (fromAnchor = false) => {
  if (!sourceParams.value) return
  const sid = session
  status.value = 'connecting'
  // 上次连接残留的半行与新流拼接会拼出错行
  pendingTail = ''
  ws.follow({ ...sourceParams.value, offset: fromAnchor ? anchorSize : 0 })
    .then((socket) => {
      if (sid !== session) {
        socket.close()
        return
      }
      followWs = socket
      socket.binaryType = 'arraybuffer'
      status.value = 'connected'

      socket.onmessage = (ev) => {
        if (sid !== session) return
        const data: string =
          typeof ev.data === 'string' ? ev.data : decoder.decode(new Uint8Array(ev.data))
        const parts = (pendingTail + data).split('\n')
        pendingTail = parts.pop() ?? ''
        if (parts.length === 0) return
        incoming.push(...parts)
        if (!flushScheduled) {
          flushScheduled = true
          requestAnimationFrame(flushIncoming)
        }
      }

      socket.onclose = () => {
        if (sid !== session) return
        status.value = 'connecting'
        scheduleReconnect()
      }

      socket.onerror = () => {
        if (sid !== session) return
        status.value = 'error'
        socket.close()
      }
    })
    .catch(() => {
      if (sid !== session) return
      status.value = 'error'
      scheduleReconnect()
    })
}

// 行数上限不并入 hasMore，裁剪后上翻可自动恢复
const canLoadOlder = computed(() => hasMore.value && lines.value.length < MAX_LINES)

const PAGE_SIZE = 100

const buildTailParams = (initial: boolean) => {
  const base = { ...sourceParams.value, limit: PAGE_SIZE } as Record<string, unknown>
  if (props.service) {
    if (!initial) base.cursor = nextCursor
  } else {
    base.offset = initial ? 0 : loadedFromEnd
    // 翻页相对首屏时的文件末尾，不受新写入影响
    if (!initial && anchorSize > 0) base.size = anchorSize
  }
  return base as any
}

const loadInitial = () => {
  if (!sourceParams.value) return
  const sid = session
  initialLoading.value = true
  useRequest(file.tail(buildTailParams(true)))
    .onSuccess(({ data }: any) => {
      if (sid !== session) return
      const newLines: string[] = data?.lines ?? []
      lines.value = newLines.map(parseLine)
      loadedFromEnd = newLines.length
      anchorSize = data?.size ?? 0
      nextCursor = data?.next_cursor ?? ''
      hasMore.value = data?.has_more ?? false
      // 须与日志行在同一次渲染撤下占位，nextTick 贴底才有效
      initialLoading.value = false
      nextTick(() => {
        if (sid !== session) return
        scrollToBottom()
        followMode.value = true
        startFollow(true)
      })
    })
    .onComplete(() => {
      if (sid !== session) return
      initialLoading.value = false
    })
}

const loadOlder = () => {
  if (!sourceParams.value || isLoadingMore.value || !canLoadOlder.value) return
  if (props.service && !nextCursor) {
    hasMore.value = false
    return
  }
  const sid = session
  isLoadingMore.value = true
  loadedOlder.value = true

  useRequest(file.tail(buildTailParams(false)))
    .onSuccess(({ data }: any) => {
      if (sid !== session) return
      const newOldLines: string[] = data?.lines ?? []
      if (newOldLines.length === 0) {
        hasMore.value = false
        return
      }
      const parsed = newOldLines.map(parseLine)
      lines.value.unshift(...parsed)
      loadedFromEnd += parsed.length
      nextCursor = data?.next_cursor ?? ''
      hasMore.value = data?.has_more ?? false
      // 按新行占位高度回推 scrollTop，保持画面不动
      const addedH = parsed.length * lineH.value
      nextTick(() => setScrollTop((el) => el.scrollTop + addedH))
    })
    .onComplete(() => {
      if (sid !== session) return
      isLoadingMore.value = false
    })
}

const onScroll = () => {
  const el = scrollEl.value
  if (!el) return
  // 镜像无条件更新，抑制期间窗口计算也依赖它
  const st = el.scrollTop
  scrollTopM.value = st
  if (suppressScrollHandler) return
  // 避免读 scrollHeight 强制同步布局
  followMode.value = geometry.value.total - st - viewportH.value < 30
  if (st < 60 && canLoadOlder.value && !isLoadingMore.value) {
    loadOlder()
  }
}

const resumeFollow = () => {
  scrollToBottom()
  followMode.value = true
}

const toggleFollow = () => {
  if (followMode.value) {
    followMode.value = false
  } else {
    resumeFollow()
  }
}

const toggleWrap = () => {
  wrapLines.value = !wrapLines.value
}

const copyAll = () => {
  if (lines.value.length === 0) return
  copy2clipboard(lines.value.map((l) => l.text).join('\n')).then(() => {
    window.$message.success($gettext('Copied successfully'))
  })
}

const increaseFont = () => {
  if (fontSize.value < 24) fontSize.value++
}

const decreaseFont = () => {
  if (fontSize.value > 10) fontSize.value--
}

// 用 i 标志的正则匹配，避免每行常驻小写副本
const matches = computed(() => {
  const kw = searchKeyword.value
  if (!kw) return []
  const re = new RegExp(escapeRegExp(kw), 'i')
  return lines.value.filter((l) => re.test(l.text))
})

const matchPos = computed(() => matches.value.findIndex((m) => m.id === matchedLineId.value))

// 目标行未必在 DOM 中，落点由行高数据算出
const scrollLineIntoCenter = (idx: number) => {
  const arr = toRaw(lines.value)
  const lh = lineH.value
  let top = 0
  for (let i = 0; i < idx; i++) top += arr[i]?.h ?? lh
  const h = arr[idx]?.h ?? lh
  followMode.value = false
  setScrollTop(() => top - (viewportH.value - h) / 2)
}

// 游标基于行 id，不受翻页与裁剪的下标漂移影响
const goToMatch = (step: 1 | -1) => {
  if (!searchKeyword.value) return
  const ms = matches.value
  if (ms.length === 0) {
    matchedLineId.value = null
    window.$message.warning($gettext('Not found'))
    return
  }
  const cur = matchPos.value
  const next = cur < 0 ? (step === 1 ? 0 : ms.length - 1) : (cur + step + ms.length) % ms.length
  const target = ms[next]
  if (!target) return
  matchedLineId.value = target.id
  const idx = lines.value.findIndex((l) => l.id === target.id)
  if (idx < 0) return
  scrollLineIntoCenter(idx)
  // wrap 下待附近行实测后再校正一次
  if (wrapLines.value) nextTick(() => scrollLineIntoCenter(idx))
}

watch(searchKeyword, () => {
  matchedLineId.value = null
})

// 恢复跟随即视为已读到最新，积压计数统一在此清零
watch(followMode, (on) => {
  if (on) pendingNew.value = 0
})

const cleanup = () => {
  session++
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  followWs?.close()
  followWs = null
  lines.value = []
  loadedFromEnd = 0
  anchorSize = 0
  nextCursor = ''
  pendingTail = ''
  incoming = []
  hasMore.value = false
  loadedOlder.value = false
  isLoadingMore.value = false
  status.value = 'connecting'
  matchedLineId.value = null
  pendingNew.value = 0
  scrollTopM.value = 0
}

watch(
  () => [props.path, props.service, props.container],
  () => {
    cleanup()
    nextTick(() => loadInitial())
  },
)

onMounted(() => {
  loadInitial()
  // webfont 就绪后字符度量变化，wrap 实测行高需重测
  document.fonts.ready.then(invalidateHeights)
})

onUnmounted(() => {
  cleanup()
})

const clear = () => {
  cleanup()
  nextTick(() => loadInitial())
}

defineExpose({ clear })
</script>

<template>
  <div v-if="supported" ref="shellEl" class="log-shell">
    <header class="log-titlebar">
      <div class="log-title">
        <span class="status-dot" :class="status" :title="statusText"></span>
        <span class="log-title-text">{{ titleLabel }}</span>
      </div>
      <div class="titlebar-actions">
        <button
          class="action-btn"
          :class="{ active: followMode }"
          :title="followMode ? $gettext('Pause Auto-scroll') : $gettext('Resume Auto-scroll')"
          @click="toggleFollow"
        >
          <i-mdi-pause v-if="followMode" class="text-lg" />
          <i-mdi-play v-else class="text-lg" />
        </button>
        <button class="action-btn" :title="$gettext('Jump to Top')" @click="scrollToTop">
          <i-mdi-arrow-collapse-up class="text-lg" />
        </button>
        <button class="action-btn" :title="$gettext('Jump to Bottom')" @click="scrollToBottom">
          <i-mdi-arrow-collapse-down class="text-lg" />
        </button>
        <n-popover trigger="click" placement="bottom-end" :to="popoverTo">
          <template #trigger>
            <button class="action-btn" :title="$gettext('Search')">
              <i-mdi-magnify class="text-lg" />
            </button>
          </template>
          <n-flex vertical size="small" class="w-70">
            <n-input-group>
              <n-input
                v-model:value="searchKeyword"
                size="small"
                :placeholder="$gettext('Enter keyword and press Enter')"
                @keyup.enter="goToMatch(1)"
              />
              <n-button size="small" :title="$gettext('Previous')" @click="goToMatch(-1)">
                <i-mdi-chevron-up />
              </n-button>
              <n-button size="small" :title="$gettext('Next')" @click="goToMatch(1)">
                <i-mdi-chevron-down />
              </n-button>
            </n-input-group>
            <n-flex justify="space-between" align="center" class="text-xs opacity-60">
              <span>{{ $gettext('Only loaded logs are searched') }}</span>
              <span v-if="searchKeyword">{{ matchPos + 1 }}/{{ matches.length }}</span>
            </n-flex>
          </n-flex>
        </n-popover>
        <div class="action-divider"></div>
        <button
          class="action-btn"
          :class="{ active: wrapLines }"
          :title="wrapLines ? $gettext('Disable Line Wrap') : $gettext('Enable Line Wrap')"
          @click="toggleWrap"
        >
          <i-mdi-wrap class="text-lg" />
        </button>
        <button class="action-btn" :title="$gettext('Copy All')" @click="copyAll">
          <i-mdi-content-copy class="text-lg" />
        </button>
        <div class="action-divider"></div>
        <button class="action-btn" :title="$gettext('Decrease Font Size')" @click="decreaseFont">
          <i-mdi-format-font-size-decrease class="text-lg" />
        </button>
        <button class="action-btn" :title="$gettext('Increase Font Size')" @click="increaseFont">
          <i-mdi-format-font-size-increase class="text-lg" />
        </button>
        <div class="action-divider"></div>
        <button
          class="action-btn"
          :title="isFullscreen ? $gettext('Exit Fullscreen') : $gettext('Fullscreen')"
          @click="toggleFullscreen"
        >
          <i-mdi-fullscreen-exit v-if="isFullscreen" class="text-lg" />
          <i-mdi-fullscreen v-else class="text-lg" />
        </button>
      </div>
      <transition name="pill">
        <div v-if="isLoadingMore || (loadedOlder && !hasMore)" class="log-topbar">
          <n-spin v-if="isLoadingMore" :size="12" />
          <span v-else>{{ $gettext('No more logs') }}</span>
        </div>
      </transition>
    </header>

    <div
      ref="scrollEl"
      class="log-content"
      :class="{ wrap: wrapLines }"
      :style="{ fontSize: `${fontSize}px`, '--log-lh': `${lineH}px` }"
      @scroll="onScroll"
    >
      <div v-if="initialLoading" class="log-loading"><n-spin :size="18" /></div>
      <div v-else-if="lines.length === 0" class="log-boundary">
        {{ $gettext('No logs available') }}
      </div>
      <!-- 外层撑出总高，内层只放可视行 -->
      <div v-else :style="{ height: `${geometry.total}px` }">
        <div ref="windowEl" :style="{ transform: `translateY(${geometry.topPad}px)` }">
          <div
            v-for="line in visibleLines"
            :key="line.id"
            class="log-line"
            :class="{ matched: line.id === matchedLineId }"
            v-html="renderLine(line)"
          ></div>
        </div>
      </div>
    </div>

    <transition name="pill">
      <button v-if="pendingNew > 0" class="new-logs-pill" @click="resumeFollow">
        <i-mdi-arrow-down class="text-base" />
        {{
          $ngettext('%{ count } new line', '%{ count } new lines', pendingNew, {
            count: String(pendingNew),
          })
        }}
      </button>
    </transition>
  </div>
  <n-empty v-else :description="$gettext('No logs available')" />
</template>

<style lang="scss">
/* v-html 注入的类名须用全局样式 */
.log-line {
  .ansi-black-fg {
    color: #3f3f3f;
  }
  .ansi-red-fg {
    color: #c91b00;
  }
  .ansi-green-fg {
    color: #00c200;
  }
  .ansi-yellow-fg {
    color: #c7c400;
  }
  .ansi-blue-fg {
    color: #2f80ed;
  }
  .ansi-magenta-fg {
    color: #c930c7;
  }
  .ansi-cyan-fg {
    color: #00c5c7;
  }
  .ansi-white-fg {
    color: #c7c7c7;
  }
  .ansi-bright-black-fg {
    color: #686868;
  }
  .ansi-bright-red-fg {
    color: #ff6e67;
  }
  .ansi-bright-green-fg {
    color: #5ffa68;
  }
  .ansi-bright-yellow-fg {
    color: #fffc67;
  }
  .ansi-bright-blue-fg {
    color: #6871ff;
  }
  .ansi-bright-magenta-fg {
    color: #ff77ff;
  }
  .ansi-bright-cyan-fg {
    color: #60fdff;
  }
  .ansi-bright-white-fg {
    color: #ffffff;
  }

  .ansi-black-bg {
    background-color: #3f3f3f;
  }
  .ansi-red-bg {
    background-color: #c91b00;
  }
  .ansi-green-bg {
    background-color: #00c200;
  }
  .ansi-yellow-bg {
    background-color: #c7c400;
  }
  .ansi-blue-bg {
    background-color: #2f80ed;
  }
  .ansi-magenta-bg {
    background-color: #c930c7;
  }
  .ansi-cyan-bg {
    background-color: #00c5c7;
  }
  .ansi-white-bg {
    background-color: #c7c7c7;
  }
  .ansi-bright-black-bg {
    background-color: #686868;
  }
  .ansi-bright-red-bg {
    background-color: #ff6e67;
  }
  .ansi-bright-green-bg {
    background-color: #5ffa68;
  }
  .ansi-bright-yellow-bg {
    background-color: #fffc67;
  }
  .ansi-bright-blue-bg {
    background-color: #6871ff;
  }
  .ansi-bright-magenta-bg {
    background-color: #ff77ff;
  }
  .ansi-bright-cyan-bg {
    background-color: #60fdff;
  }
  .ansi-bright-white-bg {
    background-color: #ffffff;
  }

  .ansi-bold {
    font-weight: bold;
  }
  .ansi-italic {
    font-style: italic;
  }
  .ansi-underline {
    text-decoration: underline;
  }
  .ansi-strikethrough {
    text-decoration: line-through;
  }
  .ansi-dim {
    opacity: 0.6;
  }

  .log-mark {
    background: #facc15;
    color: #1f1f1f;
    border-radius: 2px;
  }
}
</style>

<style scoped lang="scss">
.log-shell {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 60vh;
  min-height: 300px;
  background: var(--color-bg-terminal);
  border: 1px solid var(--color-border-default);
  border-radius: 3px;
  overflow: hidden;
  box-shadow: var(--shadow-md);
  color: #e6edf3;

  &:fullscreen {
    height: 100vh;
    min-height: 0;
    border: none;
    border-radius: 0;
  }
}

.log-titlebar {
  // 翻页提示胶囊的定位上下文
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.03);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
}

.log-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  // 放不下时按钮换行，避免标题被挤没
  min-width: 120px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
  font-family: 'JetBrains Mono Variable', monospace;
}

.log-title-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;

  &.connected {
    background: #22c55e;
    box-shadow: 0 0 6px rgba(34, 197, 94, 0.5);
  }

  &.connecting {
    background: #9ca3af;
    animation: status-dot-pulse 1.4s ease-in-out infinite;
  }

  &.error {
    background: #ef4444;
  }
}

@keyframes status-dot-pulse {
  0%,
  100% {
    opacity: 0.4;
  }
  50% {
    opacity: 1;
  }
}

.titlebar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  // 窄屏时标题独占一行，按钮行靠右再按需折行
  max-width: 100%;
  margin-left: auto;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 3px;
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.55);
  cursor: pointer;
  transition: all 150ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.95);
  }

  &.active {
    background: rgba(34, 197, 94, 0.18);
    color: rgb(74, 222, 128);
  }
}

.action-divider {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.1);
  margin: 0 4px;
}

@media (max-width: 767.98px) {
  .action-btn {
    width: 28px;
  }

  .action-divider {
    display: none;
  }
}

.log-content {
  flex: 1;
  overflow-y: auto;
  overflow-x: auto;
  // 虚拟滚动自行维护锚定，浏览器原生锚定只会双重补偿
  overflow-anchor: none;
  font-family: 'JetBrains Mono Variable', monospace;
  font-variant-numeric: tabular-nums;
  line-height: var(--log-lh);
  padding: 4px 0;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.18) transparent;

  &::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.18);
    border-radius: 4px;

    &:hover {
      background: rgba(255, 255, 255, 0.28);
    }
  }
}

.log-line {
  padding: 0 12px;
  white-space: pre;
  // 固定行高以匹配虚拟定位，空行也占位
  height: var(--log-lh);
  user-select: text;
  cursor: text;

  &:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  // 须在 hover 之后声明以覆盖其背景
  &.matched,
  &.matched:hover {
    background: rgba(250, 204, 21, 0.22);
    box-shadow: inset 3px 0 0 #facc15;
  }
}

.log-content.wrap .log-line {
  white-space: pre-wrap;
  word-break: break-all;
  height: auto;
  min-height: var(--log-lh);
}

.log-loading {
  display: flex;
  justify-content: center;
  padding: 24px 0;
}

.log-boundary {
  display: flex;
  justify-content: center;
  padding: 6px 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
  user-select: none;
}

.log-topbar,
.new-logs-pill {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 12px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 999px;
  background: rgba(30, 30, 30, 0.9);
  font-size: 12px;
  z-index: 2;
}

.log-topbar {
  top: calc(100% + 7px);
  color: rgba(255, 255, 255, 0.55);
  user-select: none;
}

.new-logs-pill {
  bottom: 14px;
  color: rgb(74, 222, 128);
  cursor: pointer;
  transition: background 150ms ease;

  &:hover {
    background: rgba(50, 50, 50, 0.95);
  }
}

.pill-enter-active,
.pill-leave-active {
  transition:
    opacity 150ms ease,
    transform 150ms ease;
}

.pill-enter-from,
.pill-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(6px);
}
</style>
