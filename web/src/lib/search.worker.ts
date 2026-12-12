import { setDataBase } from './requests'
import { queryPlayers } from './playerSearch'

self.onmessage = ({ data }: MessageEvent<{ base: string; query: string; limit: number }>) => {
  setDataBase(data.base)
  void queryPlayers(data.query, data.limit, result => self.postMessage(result))
}
