import { frameSource } from './match-frames.js'

let battle, next
self.onmessage = ({ data }) => {
  if (data.battle) {
    battle = data.battle
    next = frameSource(battle)
  }
  while (!battle.result && battle.tick < data.until) {
    const frame = next()
    self.postMessage(frame, [frame.paths.buffer, frame.values.buffer])
  }
}
