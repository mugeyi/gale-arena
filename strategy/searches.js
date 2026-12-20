// Editable, deterministic search examples. Each size controls one real search axis.
// Only the compiled plan is needed at match time.
const builders = {
  route(n) {
    // 64 lateral cells, dynamic programming with two rolling rows.
    return {
      name: '渡隘寻路',
      planner: {
        tables: [
          ['路费', 128],
          ['路标', 128],
          ['方向', 1],
        ],
        team: [
          '// 每五秒重算。每列只保留继续前进所需的两个滚动行。',
          'if (time % 5 == 0) {',
          '  for @j in 64 { 路费[@j] = abs(@j - 32) * 2; 路标[@j] = @j; }',
          '  for @段 in ' + n + ' {',
          '    @横 = -42 + (@段 + 1) * 74 / ' + n + ';',
          '    @前 = (@段 % 2) * 64; @后 = 64 - @前;',
          '    for @格 in 64 {',
          '      @侧 = @格 - 32; @邻 = @前 + @格;',
          '      @父 = @邻; @最小 = 路费[@父];',
          '      if (@格 > 0 && 路费[@邻 - 1] + 0.1 < @最小) { @父 = @邻 - 1; @最小 = 路费[@父] + 0.1; }',
          '      if (@格 < 63 && 路费[@邻 + 1] + 0.1 < @最小) { @父 = @邻 + 1; @最小 = 路费[@父] + 0.1; }',
          '      @敌压 = countIn(enemies,@横,@侧,12); @友援 = countIn(allies,@横,@侧,9);',
          '      @地形 = 1 / pace(@横,@侧,1,0);',
          '      路费[@后 + @格] = @最小 + @地形 + max(0,@敌压 - 0.4 * @友援);',
          '      路标[@后 + @格] = if(@横 < -8,@格,路标[@父]);',
          '    }',
          '  }',
          '  @终点 = 1000000;',
          '  for @k in 64 {',
          '    @分 = 路费[@后 + @k] + abs(@k - 32);',
          '    if (@分 < @终点) { @终点 = @分; 方向[0] = 路标[@后 + @k] - 32; }',
          '  }',
          '}',
        ],
      },
      rules: [
        { group: 'lord', mode: 'hold', at: [-28, 0] },
        { group: ['lance', 'rider'], mode: 'move', until: 6, at: [-8, '=方向[0]'], cols: 6 },
        { group: '*', mode: 'attack' },
      ],
    }
  },
  match(n) {
    return {
      name: '多轮竞标',
      planner: {
        coordination: [],
        tables: [
          ['标价', 50],
          ['投标', 50],
          ['中选', 50],
        ],
        team: [
          '// 每轮按距离、目标生命和上一轮价格投标。需求越多，下轮价格越高。',
          'each @标 in enemies { 标价[@标.slot] = 0; }',
          'for @轮 in ' + n + ' {',
          '  each @清 in enemies { 投标[@清.slot] = 0; }',
          '  each @友 in allies {',
          '    @最低 = 1000000; @选 = -1;',
          '    each @敌 in enemies {',
          '      @分 = hypot(@友.x - @敌.x,@友.z - @敌.z) + 0.04 * @敌.hp + 标价[@敌.slot];',
          '      if (@分 < @最低) { @最低 = @分; @选 = @敌.slot; }',
          '    }',
          '    中选[@友.slot] = @选; 投标[@选] = 投标[@选] + 1;',
          '  }',
          '  each @调 in enemies { 标价[@调.slot] = 标价[@调.slot] + max(0,投标[@调.slot] - 1) / (@轮 + 1); }',
          '}',
        ],
        unit: 'prefer(中选[me.slot]);',
      },
      rules: [{ group: '*', mode: 'attack', targetLimit: 2 }],
    }
  },
  forecast(n) {
    return {
      name: '预判相遇',
      planner: {
        tables: [
          ['相遇', 50],
          ['落点', 50],
        ],
        team: [
          '// 只用当前公开位置与速度。比较未来四秒内各采样点到主帅的距离。',
          'each @主 in allies { if (@主.role == 5) { @vx = @主.vx; @vz = @主.vz; } }',
          '@距离 = 1000000; @风险 = -1;',
          'each @敌 in enemies {',
          '  @最近 = 1000000; @时刻 = 0;',
          '  @dx = @敌.x - lord.x; @dz = @敌.z - lord.z;',
          '  @横速 = @敌.vx - @vx; @侧速 = @敌.vz - @vz;',
          '  for @点 in ' + n + ' {',
          '    @秒 = (@点 + 1) * 4 / ' + n + ';',
          '    @距 = hypot(@dx + @秒 * @横速,@dz + @秒 * @侧速);',
          '    if (@距 < @最近) { @最近 = @距; @时刻 = @秒; }',
          '  }',
          '  相遇[@敌.slot] = @时刻; 落点[@敌.slot] = @最近;',
          '  if (@最近 < @距离) { @距离 = @最近; @风险 = @敌.slot; }',
          '}',
        ],
      },
      rules: [
        { group: 'lord', mode: 'hold', at: [-23, 0] },
        {
          group: ['guard', 'pike'],
          mode: 'hold',
          anchor: 'lord',
          at: [4, 0],
          if: '=@距离 < 16',
          quota: 5,
          score: '=落点[it.slot] + 相遇[it.slot]',
        },
        { group: '*', mode: 'attack' },
      ],
    }
  },
}

export function searchSource(task, size) {
  if (!Object.hasOwn(builders, task)) throw Error('样例可选 route、match、forecast')
  if (!Number.isInteger(size) || size < 1 || size > 8192)
    throw Error('搜索规模须为 1 至 8192 的整数')
  return { source: 'gale-source/2', ...builders[task](size) }
}
