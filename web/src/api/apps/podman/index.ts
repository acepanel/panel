import { http } from '@/utils'

export default {
  registryConfig: (): any => http.Get('/apps/podman/registry_config'),
  saveRegistryConfig: (config: string): any =>
    http.Post('/apps/podman/registry_config', { config }),
  storageConfig: (): any => http.Get('/apps/podman/storage_config'),
  saveStorageConfig: (config: string): any => http.Post('/apps/podman/storage_config', { config }),
}
