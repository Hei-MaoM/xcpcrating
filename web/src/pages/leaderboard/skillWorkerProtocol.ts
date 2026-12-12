import type { SkillAxisKey, PanelScope } from '../../lib/data'
import type { SkillLeaderboardRow } from './skillBoardPresentation'

export interface SkillBoardQuery {
  mode: 'official'
  tier: PanelScope
  axis: SkillAxisKey
  query: string
  page: number
  pageSize: number
}

export interface SkillBoardPage {
  rows: SkillLeaderboardRow[]
  total: number
  totalPages: number
  page: number
}

export type SkillWorkerRequest =
  | { type: 'init'; base: string }
  | ({ type: 'query'; id: number } & SkillBoardQuery)

export type SkillWorkerResponse =
  | ({ type: 'result'; id: number } & SkillBoardPage)
  | { type: 'error'; id: number; message: string }
