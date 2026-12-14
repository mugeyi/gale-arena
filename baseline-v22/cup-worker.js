import { tournament, replayMatch } from './arena.js'
self.onmessage = async ({ data }) => {
  try {
    if (data.action === 'play')
      self.postMessage({ archive: await replayMatch(data.cup, data.index, data.swap) })
    else
      self.postMessage({ cup: await tournament(data.input, (n, total) => self.postMessage({ n, total })) })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
