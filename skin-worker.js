// Each range is published only after all input matrices are final. Messages
// are FIFO, so a completed prefix can be read without waiting for later rigs.
let input, output, status
const binds = []
self.onmessage = ({ data }) => {
  if (data.input) {
    ;({ input, output, status } = data)
    return
  }
  if (data.bind) {
    binds.push(data.bind)
    return
  }
  const { start, end, stride } = data
  for (let row = start; row < end; row++) {
    const bind = binds[Atomics.load(status, row + 1)]
    for (let i = 0, p = row * stride; i < bind.length; i += 16, p += 16) {
      for (let j = 0; j < 16; j += 4) {
        const x = bind[i+j], y = bind[i+j+1], z = bind[i+j+2], w = bind[i+j+3]
        for (let k = p; k < p + 4; k++) {
          output[k+j] = input[k]*x + input[k+4]*y + input[k+8]*z + input[k+12]*w
        }
      }
    }
  }
  Atomics.store(status, 0, end)
}
