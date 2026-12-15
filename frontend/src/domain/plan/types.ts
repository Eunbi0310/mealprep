/**
 * 판·통 도메인 형 (모두 prep-service yaml 형을 그대로 씀, 3.1 "임의로 추정하지 않음")
 */
import type { PrepBody, PrepSchema } from '@/types/api'

export type TodayResponse = PrepSchema<'TodayResponse'>
export type TodayStatus = TodayResponse['status']
export type PlanSnapshot = PrepSchema<'PlanSnapshot'>
export type SnapshotContainer = PrepSchema<'PlanSnapshotContainer'>
export type ContainerStatus = PrepSchema<'ContainerStatus'>
export type ContainerMenu = PrepSchema<'ContainerMenu'>
export type Progress = PrepSchema<'Progress'>
export type StatusChangeRequest = PrepBody<'changeContainerStatus'>
export type StatusChangeResponse = PrepSchema<'StatusChangeResponse'>
export type AdjustContainerCountRequest = PrepBody<'adjustContainerCount'>
export type ContainersResponse = PrepSchema<'ContainersResponse'>
export type PlanGuideResponse = PrepSchema<'PlanGuideResponse'>
export type IntRange = PrepSchema<'IntRange'>
export type MyMenuSummary = PrepSchema<'MyMenuSummary'>
export type RecordContainersRequest = PrepBody<'recordContainers'>

export type BlankFillRequest = PrepBody<'fillBlanks'>
export type BlankFillResponse = PrepSchema<'BlankFillResponse'>
export type ReflectionRequest = PrepBody<'recordReflection'>
export type ReflectionResponse = PrepSchema<'ReflectionResponse'>
export type BulkStatusChangeRequest = PrepBody<'bulkChangeContainerStatus'>
export type BulkStatusChangeResponse = PrepSchema<'BulkStatusChangeResponse'>
export type ResultCorrectionRequest = PrepBody<'correctPlanResult'>
export type ResultCorrectionResponse = PrepSchema<'ResultCorrectionResponse'>

/**
 * 기기에 먼저 남긴 바뀜 (보낼 목록 한 건의 내용). 보낼 목록(services/outbox)이 이 모양에 보낼 정보를 붙여 저장함
 * - statusChange = P11, adjustCount = P10, blankFill = P18 (15 빈칸 메우기), reflection = P19 (16 까닭과 양)
 * - recordContainers = P09 (08 만든 통 기록). containers = 화면에 바로 얹을 통 목록 (메뉴 이름 포함, 서버 응답 전)
 */
export type PendingChange =
  | { kind: 'statusChange'; planId: number; containerId: number; body: StatusChangeRequest }
  | { kind: 'adjustCount'; planId: number; body: AdjustContainerCountRequest }
  | { kind: 'recordContainers'; planId: number; body: RecordContainersRequest; containers: SnapshotContainer[] }
  | { kind: 'blankFill'; planId: number; body: BlankFillRequest }
  | { kind: 'reflection'; planId: number; body: ReflectionRequest }
  /** P12 지난 통 몰아 체크 (돌아옴 카드, UFR-PREP-240) */
  | { kind: 'bulkStatusChange'; planId: number; body: BulkStatusChangeRequest }
