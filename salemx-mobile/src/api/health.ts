import type {
  HealthResponse,
} from '../types/health'
import { api } from './client'

export function getHealth() {
  return api.get<HealthResponse>(
    '/health',
  )
}
