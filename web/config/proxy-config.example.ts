const proxyConfigMappings: Record<ProxyType, ProxyConfig[]> = {
  dev: [
    {
      prefix: '/api/ws',
      target: 'wss://localhost:8888/api/ws',
      changeOrigin: true,
      secure: false,
      ws: true,
    },
    {
      prefix: '/api',
      target: 'https://localhost:8888/api',
      changeOrigin: true,
      secure: false,
    },
  ],
  test: [
    {
      prefix: '/api',
      target: 'https://localhost:8888/api',
    },
  ],
  prod: [
    {
      prefix: '/api',
      target: 'https://localhost:8888/api',
    },
  ],
}

export function getProxyConfigs(envType: ProxyType = 'dev'): ProxyConfig[] {
  return proxyConfigMappings[envType]
}
