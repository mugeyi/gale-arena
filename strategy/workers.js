import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { pair } from '../arena.js'

// Only the parent writes results. An interrupted worker can never leave a half-pair.
if (!isMainThread && workerData?.authorTest) {
  parentPort.on('message', async ({ batch, job }) => {
    try {
      parentPort.postMessage({ row: await pair(workerData.specs[batch], job) })
    } catch (e) {
      parentPort.postMessage({ error: e.message })
    }
  })
}

export async function compute(specs, jobs, count, save) {
  let next = 0
  const workers = []
  try {
    await Promise.all(
      Array.from(
        { length: Math.min(count, jobs.length) },
        () =>
          new Promise((done, fail) => {
            const worker = new Worker(new URL('./workers.js', import.meta.url), {
              workerData: { authorTest: true, specs },
            })
            workers.push(worker)
            let current
            function send() {
              current = jobs[next++]
              if (current) worker.postMessage(current)
              else done()
            }
            worker.on('error', fail)
            worker.on('exit', (code) => {
              if (current) fail(Error('工作线程中断 · ' + code))
            })
            worker.on('message', ({ row, error }) => {
              try {
                if (error) throw Error(error)
                save(current, row)
                send()
              } catch (e) {
                fail(e)
              }
            })
            send()
          }),
      ),
    )
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
}
