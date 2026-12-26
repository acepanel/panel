import { http } from '@/utils/http'

export default {
  registryConfig: (): any => http.get('/apps/podman/registry_config'),
  saveRegistryConfig: (config: string): any =>
    http.post('/apps/podman/registry_config', { config }),
  storageConfig: (): any => http.get('/apps/podman/storage_config'),
  saveStorageConfig: (config: string): any => http.post('/apps/podman/storage_config', { config }),
}
