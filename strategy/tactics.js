// Source templates only. "expand" materializes every dependency in the
// author's own editable file. Tournament input contains only checked data.
const libraries = {
  geometry: {
    functions: {
      距离: { params: ['x', 'z', 'tx', 'tz'], body: '=hypot($tx - $x, $tz - $z)' },
      角差: { params: ['a', 'b'], body: '=(($a - $b) % 360 + 540) % 360 - 180' },
      接近速度: {
        params: ['dx', 'dz', 'dvx', 'dvz'],
        body: '= -($dx * $dvx + $dz * $dvz) / max(0.001, hypot($dx,$dz))',
      },
    },
  },
  terrain: {
    needs: ['geometry'],
    functions: {
      高差: { params: ['x', 'z', 'tx', 'tz'], body: '=height($tx,$tz) - height($x,$z)' },
      分段用时: {
        params: ['x', 'z', 'tx', 'tz', '速度'],
        body: '=距离($x,$z,$tx,$tz) / (max(0.1,$速度) * pace($x,$z,$tx - $x,$tz - $z))',
      },
    },
  },
  threat: {
    needs: ['geometry'],
    team: [
      '// 根据当前相对速度估计进入主帅八米圈的时间。999 表示没有接近的骑兵。',
      'each @主 in allies { if (@主.role == 5) { @帅速横 = @主.vx; @帅速侧 = @主.vz; } }',
      '@预警秒 = 999; @威胁槽 = -1;',
      'each @骑 in enemies {',
      '  if (!@骑.mounted) { continue; }',
      '  @余距 = 距离(@骑.x,@骑.z,lord.x,lord.z) - 8;',
      '  @迫近 = 接近速度(@骑.x - lord.x,@骑.z - lord.z,@骑.vx - @帅速横,@骑.vz - @帅速侧);',
      '  if (@余距 > 0 && @迫近 <= 0) { continue; }',
      '  @估时 = max(0,@余距) / max(0.001,@迫近);',
      '  if (@估时 < @预警秒) { @预警秒 = @估时; @威胁槽 = @骑.slot; }',
      '}',
    ],
  },
  strength: {
    needs: ['geometry'],
    tables: [
      ['友数', 50],
      ['友血', 50],
      ['敌数', 50],
    ],
    team: [
      '// 按存活敌人槽位索引，半径十二米，敌数包含圆心本人。',
      'each @中心 in enemies {',
      '  @邻兵 = 0; @邻血 = 0;',
      '  each @援 in allies {',
      '    if (距离(@中心.x,@中心.z,@援.x,@援.z) <= 12) { @邻兵 = @邻兵 + 1; @邻血 = @邻血 + @援.hp; }',
      '  }',
      '  友数[@中心.slot] = @邻兵; 友血[@中心.slot] = @邻血;',
      '  敌数[@中心.slot] = countIn(enemies,@中心.x,@中心.z,12);',
      '}',
    ],
  },
  phase: {
    needs: ['threat'],
    tables: [
      ['开局', 6],
      ['现役', 6],
      ['警戒', 1],
    ],
    team: [
      '// 保留开局编制，另计剩余角色与实际骑乘状态。',
      'for @种 in 6 { 现役[@种] = 0; }',
      '@骑乘数 = 0; @失马数 = 0;',
      'each @员 in allies {',
      '  现役[@员.role] = 现役[@员.role] + 1;',
      '  @骑乘数 = @骑乘数 + @员.mounted; @失马数 = @失马数 + @员.unhorsed;',
      '}',
      'if (time == 0) { for @类 in 6 { 开局[@类] = 现役[@类]; } }',
      '// 四秒内触发，超过六秒才开始解除，连续六拍无威胁后归队。',
      'if (@预警秒 <= 4) { 警戒[0] = 6; } else { if (@预警秒 > 6) { 警戒[0] = max(0,警戒[0] - 1); } }',
      '@回援 = 警戒[0] > 0;',
    ],
  },
  match: {
    needs: ['strength'],
    tables: [
      ['占用', 50],
      ['指派', 50],
    ],
    team: [
      '// 名册顺序贪心匹配。先比较登记人数，再按距离和局部支援打分。平分保留较早者。',
      'each @标 in enemies { 占用[@标.slot] = 0; }',
      'each @兵 in allies {',
      '  @最少 = 51; @最佳 = 1000000; @首选 = -1;',
      '  each @敌 in enemies {',
      '    @已派 = 占用[@敌.slot];',
      '    if (@已派 > @最少) { continue; }',
      '    @代价 = 距离(@兵.x,@兵.z,@敌.x,@敌.z) + 敌数[@敌.slot] * 0.4 - 友数[@敌.slot] * 0.2;',
      '    if (@已派 < @最少 || @代价 < @最佳) { @最少 = @已派; @最佳 = @代价; @首选 = @敌.slot; }',
      '  }',
      '  指派[@兵.slot] = @首选;',
      '  if (@首选 >= 0) { 占用[@首选] = @最少 + 1; }',
      '}',
    ],
  },
}

export function expandTactics(input) {
  const { tactics, ...out } = structuredClone(input)
  if (input.source !== 'gale-source/2' || !Array.isArray(tactics) || !tactics.length)
    throw Error('tactics 需要 gale-source/2 与非空模块列表')
  const planner = (out.planner ??= {})
  const team = typeof planner.team === 'string' ? [planner.team] : (planner.team ?? [])
  if (
    !Array.isArray(team) ||
    !team.every((x) => typeof x === 'string') ||
    !Array.isArray(planner.tables ?? [])
  )
    throw Error('战术库需要文本形式的 team 与数组形式的 tables')
  const functions = (out.functions ??= {})
  const included = new Set()
  const tables = [],
    lines = []
  function include(name) {
    if (typeof name !== 'string' || !Object.hasOwn(libraries, name))
      throw Error('未知战术模块，可选 ' + Object.keys(libraries).join(', '))
    if (included.has(name)) return
    const mod = libraries[name]
    for (const dep of mod.needs ?? []) include(dep)
    included.add(name)
    for (const [key, fn] of Object.entries(mod.functions ?? {})) {
      if (Object.hasOwn(functions, key)) throw Error('战术函数重名 · ' + key)
      functions[key] = structuredClone(fn)
    }
    tables.push(...structuredClone(mod.tables ?? []))
    if (mod.team) lines.push('// ' + name, ...mod.team)
  }
  for (const name of tactics) include(name)
  planner.tables = [...tables, ...(planner.tables ?? [])]
  planner.team = [...lines, ...team]
  return out
}
