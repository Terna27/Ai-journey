import { api } from './client'

import type {
  PublicHomePromotions,
} from '../types/homePromotion'

export function getHomePromotions() {
  return api.get<PublicHomePromotions>(
    '/api/v1/home/promotions',
  )
}
