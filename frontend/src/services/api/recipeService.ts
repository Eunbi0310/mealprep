/**
 * recipe-service API (v1.0 확정 1개: R04, 로그인 없이 GET)
 */
import type { RecipeJson } from '@/types/api'
import { apiRequest } from './client'

export const recipeService = {
  /** R04 공통 보관 안내 3줄 (08 만든 통, 14 보관 안내 다시 보기) */
  getCommonStorageGuide: (signal?: AbortSignal) =>
    apiRequest<RecipeJson<'getCommonStorageGuide'>>('recipe', '/api/recipes/storage-guides/common', { signal }),
}
