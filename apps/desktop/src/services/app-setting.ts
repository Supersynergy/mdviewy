import { withStartupDeadline } from '@/boot/recovery'
import { logger } from '@/helper/logger'
import useAppSettingStore from '@/stores/useAppSettingStore'
import { invoke } from '@tauri-apps/api/core'
import { emit } from '@tauri-apps/api/event'

let settingsLoaded = false

export const appSettingStoreSetup = async () => {
  const { setSettingData } = useAppSettingStore.getState()

  const settingData = await withStartupDeadline(invoke<Record<string, any>>('get_app_conf'), 'Settings')
  if (!settingData || typeof settingData !== 'object' || Array.isArray(settingData)) {
    throw new Error('Invalid settings response')
  }

  logger.info('Loaded app setting data:', settingData)

  setSettingData(settingData)
  settingsLoaded = true

  return settingData
}

export const writeSettingData = async (item: Pick<Setting.SettingItem, 'key' | 'afterWrite'>, value: any) => {
  // A temporary startup fallback must never overwrite unread preferences.
  const settingData = settingsLoaded ? useAppSettingStore.getState().settingData : await appSettingStoreSetup()

  const newSettingData = {
    ...settingData,
    [item.key]: value,
  }

  await invoke('save_app_conf', { data: newSettingData, label: 'mdviewy' })

  emit('app_conf_change')

  if (item.afterWrite) {
    item.afterWrite(value)
  }
}

const appSettingService = {
  appSettingStoreSetup,
  writeSettingData,
}

export default appSettingService
