/// <reference lib="webworker" />
import { fetchJson, setDataBase } from '../../lib/requests'
import { loadSkillPage } from './skillWorkerCore'
import type { SkillWorkerRequest, SkillWorkerResponse } from './skillWorkerProtocol'

const scope = self as DedicatedWorkerGlobalScope
function post(message: SkillWorkerResponse) { scope.postMessage(message) }

scope.onmessage = async ({ data }: MessageEvent<SkillWorkerRequest>) => {
  if (data.type === 'init') return setDataBase(data.base)
  const { id } = data
  try {
    const result = await loadSkillPage(data, fetchJson)
    post({ type: 'result', id, ...result })
  } catch (error) {
    post({ type: 'error', id, message: String(error) })
  }
}
