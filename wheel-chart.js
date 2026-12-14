// Velocities from the two simulations share the same linear time and speed axes.
export function speedPlot(canvas, input, tip) {
  const g = canvas.getContext('2d')
  const ink = ['#f1c378', '#80d6d3']
  let width,
    height,
    lines,
    until,
    top,
    tick = 0,
    entries,
    areas
  const x = (t) => 32 + (t * (width - 46)) / until
  const y = (v) => height - 22 - (v * (height - 31)) / top
  const format = (v) => (v == null ? '—' : v.toFixed(2))
  function resize() {
    const scale = Math.min(2, devicePixelRatio)
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    g.setTransform(scale, 0, 0, scale, 0, 0)
    draw(tick)
  }
  new ResizeObserver(resize).observe(canvas)
  function draw(now) {
    if (!lines || !width) return
    tick = now
    g.clearRect(0, 0, width, height)
    g.font = '11px "Microsoft YaHei", sans-serif'
    g.textBaseline = 'middle'
    g.textAlign = 'right'
    for (const { from, to } of areas) {
      g.fillStyle = '#80d6d329'
      g.fillRect(x(from), y(top), x(to) - x(from), y(0) - y(top))
      g.fillStyle = '#80d6d380'
      g.fillRect(x(from), y(top), 1, y(0) - y(top))
    }
    const level = height < 80 ? top : top / 2
    for (let speed = 0; speed <= top; speed += level) {
      g.fillStyle = '#99acae'
      g.fillText(speed, 24, y(speed))
      g.fillStyle = '#bacfc931'
      g.fillRect(x(0), Math.round(y(speed)), width - 46, 1)
    }
    g.textAlign = 'center'
    const spacing = [1, 2, 5, 10, 15, 20, 30, 60].find((s) => (s * 20 * (width - 46)) / until > 46) ?? 60
    for (let sec = 0; x(sec * 20) < width - 14; sec += spacing) {
      g.fillStyle = '#97a9aa'
      g.fillText(sec + 's', x(sec * 20), height - 8)
      g.fillStyle = '#9cbfc51b'
      g.fillRect(x(sec * 20), y(top), 1, y(0) - y(top))
    }
    // Draw the dashed line last so identical speeds show both colours.
    for (let i = 1; i >= 0; i--) {
      const row = lines[i]
      g.strokeStyle = ink[i]
      g.fillStyle = ink[i]
      g.lineWidth = 1.7
      g.setLineDash(i ? [] : [5, 3])
      g.beginPath()
      let prev = false
      for (let j = 0; j < row.length; j++) {
        const v = row[j]
        if (v == null) {
          prev = false
          continue
        }
        if (prev) g.lineTo(x(j), y(v))
        else g.moveTo(x(j), y(v))
        prev = true
      }
      g.stroke()
      g.setLineDash([])
      for (const t of entries[i]) {
        if (row[t] == null) continue
        const px = x(t),
          py = y(row[t])
        g.beginPath()
        g.moveTo(px, py - 4)
        g.lineTo(px + 4, py)
        g.lineTo(px, py + 4)
        g.lineTo(px - 4, py)
        g.closePath()
        g.fill()
        g.lineWidth = 0.8
        g.strokeStyle = '#0d191e'
        g.stroke()
      }
    }
    const point = x(now)
    g.fillStyle = '#fff9e7'
    g.fillRect(point - 0.6, 3, 1.2, height - 20)
    g.beginPath()
    g.moveTo(point - 4, 1)
    g.lineTo(point + 4, 1)
    g.lineTo(point, 7)
    g.fill()
    for (let i = 0; i < 2; i++) {
      const v = lines[i][Math.round(now)]
      if (v == null) continue
      g.beginPath()
      g.fillStyle = ink[i]
      g.arc(point, y(v), 4, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = 1.25
      g.strokeStyle = '#071415'
      g.stroke()
    }
  }
  input.onpointermove = (e) => {
    if (!lines) return
    const px = e.clientX - input.getBoundingClientRect().left
    const t = Math.max(0, Math.min(until, Math.round((until * px) / input.clientWidth)))
    tip.textContent =
      (t / 20).toFixed(2) + ' s　 A ' + format(lines[0][t]) + '　 B ' + format(lines[1][t]) + ' m/s'
    tip.hidden = false
    const half = tip.offsetWidth / 2
    tip.style.left = Math.max(half, Math.min(width - half, px + 32)) + 'px'
  }
  input.onpointerleave = () => (tip.hidden = true)
  input.onpointerup = () => (tip.hidden = true)
  return {
    draw,
    set(people, end, differences) {
      until = end
      lines = people.map((p) => p.pace)
      entries = people.map((p) => p.hits ?? p.charges)
      areas = differences ?? people[1].orders
      top = Math.max(10, Math.ceil(Math.max(...lines.flat()) / 2) * 2)
      input.max = end
      resize()
    },
  }
}
