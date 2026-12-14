/**
 * API 형 모음 (openapi-typescript가 yaml에서 만든 형을 다시 내보냄)
 * - 형 다시 만들기: `npm run gen:api` (docs/design/api/*.yaml이 바뀌면)
 * - 쓰는 법: PrepSchema<'TodayResponse'>, PrepJson<'getToday'>
 */
import type { components as PrepComponents, operations as PrepOperations } from '@/services/api/generated/prep-service'
import type {
  components as RecipeComponents,
  operations as RecipeOperations,
} from '@/services/api/generated/recipe-service'

export type { ApiErrorCode, ApiErrorShape, FieldError } from '@/services/api/errors'

export type PrepSchema<K extends keyof PrepComponents['schemas']> = PrepComponents['schemas'][K]
export type RecipeSchema<K extends keyof RecipeComponents['schemas']> = RecipeComponents['schemas'][K]

/** 성공(200·201) 응답 JSON 형 */
type SuccessJson<Op> = Op extends { responses: infer R }
  ? R extends { 200: { content: { 'application/json': infer J } } }
    ? J
    : R extends { 201: { content: { 'application/json': infer J } } }
      ? J
      : never
  : never

/** 요청 본문 JSON 형 */
type RequestJson<Op> = Op extends { requestBody?: { content: { 'application/json': infer B } } } ? B : never

export type PrepJson<K extends keyof PrepOperations> = SuccessJson<PrepOperations[K]>
export type PrepBody<K extends keyof PrepOperations> = RequestJson<PrepOperations[K]>
export type RecipeJson<K extends keyof RecipeOperations> = SuccessJson<RecipeOperations[K]>
