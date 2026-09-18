import type {
  PlatformSettings,
} from '../types/platformSettings'
import { api } from './client'

export function getPlatformSettings() {
  return api.get<PlatformSettings>(
    '/api/v1/platform/settings',
  )
}
