import { defineConfig, loadEnv } from 'vite'

import { setupVitePlugins } from './config/plugins.ts'
import { createViteProxy } from './config/proxy.ts'
import { convertEnv, getRootPath, getSrcPath } from './config/utils.ts'

export default defineConfig(({ mode }) => {
  const srcPath = getSrcPath()
  const rootPath = getRootPath()

  const viteEnv = convertEnv(loadEnv(mode, process.cwd()))

  const { VITE_PORT, VITE_PUBLIC_PATH, VITE_USE_PROXY, VITE_PROXY_TYPE } = viteEnv
  return {
    base: VITE_PUBLIC_PATH,
    resolve: {
      alias: [
        { find: '~', replacement: rootPath },
        { find: '@', replacement: srcPath },
        // 剔除 vue3-gettext 附带的 pofile
        { find: 'pofile', replacement: `${rootPath}/config/pofile-stub.ts` },
        // 避免 vuedraggable 的 UMD 构建引入带编译器的 vue
        { find: /^vue$/, replacement: 'vue/dist/vue.runtime.esm-bundler.js' }
      ]
    },
    plugins: setupVitePlugins(),
    server: {
      host: '0.0.0.0',
      port: VITE_PORT,
      open: false,
      proxy: createViteProxy(VITE_USE_PROXY, VITE_PROXY_TYPE as ProxyType)
    },
    build: {
      reportCompressedSize: false,
      sourcemap: false,
      chunkSizeWarningLimit: 1024
    }
  }
})
