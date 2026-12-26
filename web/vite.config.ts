import path from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'
import { compression } from 'vite-plugin-compression2'

import { getProxyConfigs } from './config/proxy-config.ts'

const createProxy = (type: ProxyType): Record<string, ProxyOptions> =>
  Object.fromEntries(
    getProxyConfigs(type).map(({ prefix, ...options }) => [
      prefix,
      {
        changeOrigin: true,
        ...options,
        rewrite: (url) => url.slice(prefix.length),
      },
    ]),
  )

export default defineConfig(({ mode }) => {
  const { VITE_PUBLIC_PATH, VITE_USE_PROXY, VITE_PROXY_TYPE } = loadEnv(mode, process.cwd())

  return {
    base: VITE_PUBLIC_PATH,
    resolve: {
      alias: {
        '@': path.resolve('src'),
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      compression({
        algorithms: ['brotliCompress'],
        deleteOriginalAssets: true,
        skipIfLargerOrEqual: true,
      }),
    ],
    server: {
      host: '0.0.0.0',
      proxy: VITE_USE_PROXY === 'true' ? createProxy(VITE_PROXY_TYPE as ProxyType) : undefined,
    },
    build: {
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1024,
      rolldownOptions: {
        treeshake: {
          // 汇总导出不把无关的 store 带进首屏
          moduleSideEffects: [{ test: /src\/stores\/index\.ts$/, sideEffects: false }],
        },
      },
    },
  }
})
