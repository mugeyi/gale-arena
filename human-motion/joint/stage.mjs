// Apply only the presentation hooks to a new copy of the sealed round-nine pack.
// Never change the published trial, its rules, source GLBs or reference curves.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
export const old = resolve('.work/combat-joint-1797700429061')
const name = process.env.JOINT_MOTION_OUTPUT || 'motion-joint-' + Date.now()
assert(/^motion-joint-[a-zA-Z0-9_-]+$/.test(name))
export const output = resolve('.work', name)
export const current = join(output, 'lab')
export const sha = (v) => createHash('sha256').update(v).digest('hex')
export const hash = (x) => sha(JSON.stringify(x))
export const prior = JSON.parse(readFileSync(join(old, 'trial.json')))
export const archive = '.experiments/joint-lifecycle-1797700749518'
const modulePath = 'human-motion/joint/movement.js'
export function stage() {
  assert.equal(prior.build, '2a28a91519dff9a4865518fd02834a9957ce3f2f9fa1f676ec0dcadc182bfe24')
  assert.equal(hash(prior.files), prior.build)
  assert.equal(prior.node, process.version)
  assert(!existsSync(join(output, 'film.json')), 'Use a new JOINT_MOTION_OUTPUT')
  const files = { ...prior.files },
    changed = {}
  function save(f, b) {
    const path = join(current, f)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, b)
    files[f] = changed[f] = sha(b)
  }
  for (const [f, h] of Object.entries(prior.files)) {
    const b = readFileSync(join(old, f))
    assert.equal(sha(b), h, f)
    const path = join(current, f)
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, b)
    } else if (
      ![
        'combat-lab/trial/server.mjs',
        'view-motion.js',
        'art.js',
        'company.js',
        'pike-grip.js',
        'combat-lab/actors.js',
        'sword-shield.js',
        'horse-runtime.js',
      ].includes(f)
    )
      assert.equal(sha(readFileSync(path)), h, f)
  }
  function edit(f, ...edits) {
    let body = readFileSync(join(old, f), 'utf8')
    for (const [src, replacement] of edits) {
      assert.equal(body.split(src).length, 2, src)
      body = body.replace(src, () => replacement)
    }
    save(f, body)
  }
  save(modulePath, readFileSync(new URL('movement.js', import.meta.url)))
  edit('combat-lab/trial/server.mjs', [
    '  const manifest={',
    "  put('human-motion/joint/movement.js')\n  const manifest={",
  ])
  edit(
    'view-motion.js',
    [
      'cancel = u.k < 3 && h.wind',
      "cancel = (u.k < 3 || (b.trial?.joint && u.k === 4 && !u.mounted && u.field?.mode === 'shoot')) && h.wind",
    ],
    [
      's.space = clearance(b, u)',
      "s.space = clearance(b, u)\n    if(b.trial?.joint){\n      if(u.k===1)s.cover=u.cover\n      s.contacts=b.notes.filter(n=>n.id===u.id && (n.hit || n.code==='yield'))\n    }",
    ],
    [
      'pikeRank(u, b.units, s.braced)',
      'pikeRank(u,b.units,s.braced || (b.trial?.joint?.pair?Math.min(1,(u.setTicks||0)/6):0))',
    ],
    [
      'pikeRank(u, b.units, +!!u.braced)',
      'pikeRank(u,b.units,+!!u.braced || (b.trial?.joint?.pair?Math.min(1,(u.setTicks||0)/6):0))',
    ],
  )
  edit('horse-runtime.js', [
    'Upper|Carpus|Elbow|Hock|Fetlock|Stifle',
    'Upper|Carpus|Elbow|Hock|Fetlock|Stifle|Neck[012]',
  ])
  edit(
    'art.js',
    ['s=>gear(s,k,-1,near),human.left,col)', 's=>gear(s,k,-1,near),human.buckler??human.left,col)'],
    ['human.shaft ?? human.right,col)', 'human.longarm ?? human.shaft ?? human.right,col)'],
    ['u.animEnd ?? (u.secondary ?', 'u.animEnd ?? (b.trial?.joint || u.secondary ?'],
    [
      'const interrupt = cancel?.hurt',
      "const withheld = b.trial?.joint && cancel && cancel.end===cancel.tick+1 && u.field?.mode==='shoot' && u.field.end===cancel.end\n      const interrupt = (cancel?.hurt || withheld)",
    ],
    [
      'keep: 1 - ease(cancel.age / (k === 2 ? 4 : 3.5))',
      'keep: 1 - ease(cancel.age / (k === 2 || (b.trial?.joint && k === 4 && !m) ? 4 : 3.5))',
    ],
    [
      'const letDown = interrupt && k === 2',
      'const letDown = interrupt && (k === 2||withheld||b.trial?.joint&&k===4&&!m)',
    ],
    [
      'human?.state.bow && holding && acting.age < 0',
      'human?.state.bow && holding && (acting.age < 0||state.letDown)',
    ],
    ['rank: rankAt(b, u, f),', 'joint: b.trial?.joint ? b : null,\n        rank: rankAt(b, u, f),'],
    [
      "if (!carryLance) part('gear31',",
      "if (human?.longarm) part('gear31', (s) => gear(s, 3, 1), human.longarm, col)\n          else if (!carryLance) part('gear31',",
    ],

    [
      "part('sabre3', cavalryBlade, hands, col, ...blade.p, ...blade.r)",
      "if (human?.sidearm) part('sabre3', cavalryBlade, human.right, col)\n          else part('sabre3', cavalryBlade, hands, col, ...blade.p, ...blade.r)",
    ],
    [
      'const place = (name, make, space, slot) => part(name, make, space, col, ...slot.p, ...slot.r)',
      "const place = (name, make, space, slot) => human?.sidearm && (name === 'sabre3' || name.startsWith('great')) ? part(name, make, human.right, col) : part(name, make, space, col, ...slot.p, ...slot.r)",
    ],
  )
  edit(
    'company.js',
    [
      'import { holdPike, prepareGrip }',
      "import { dismounted } from './combat-lab/joint/keys.js'\nimport { guide, prepare, easeLance } from './human-motion/joint/movement.js'\nimport { holdPike, prepareGrip }",
    ],
    [
      'const extension = m ? 1 :',
      "const onFoot = s.joint && k === 4 && !m && u.field?.mode==='shoot'\n          const extension = m || onFoot ? 1 :",
    ],
    ['const guided = !s.letDown && !s.air', 'const guided = (!s.letDown || onFoot) && !s.air'],
    [
      'const align = guided ? extension * prepared',
      'const align = guided ? extension * (1-(s.letDown?.relax??0)) * prepared',
    ],
    [
      'let departure\n          if (align)',
      'if(onFoot){\n            // Sight up to the fixed J departure without putting the nock above the head.\n            const raise=prepared*(1-ease((age-.1)/1.55))*(1-(s.letDown?.relax??0))\n            frame.multiply(new M().makeRotationZ(.69*raise))\n            axis.z-=.085*raise\n            axis.normalize()\n          }\n          let departure\n          if (align)',
    ],
    [
      'departure = drawPoint(u, s.endTick, angle, speed).applyAxisAngle',
      'departure = (onFoot ? new V(...dismounted) : drawPoint(u, s.endTick, angle, speed)).applyAxisAngle',
    ],
    [
      'const state = plan(s, t, source.clips',
      'if(s.joint)easeLance(s,t)\n      const state = plan(s, t, source.clips',
    ],
    [
      'Math.max(state.brace, 0.19 * moving) * free',
      'Math.max(state.brace, 0.19 * moving) * free * (1-(s.yield||0))',
    ],
    [
      'const sword = arsenal && s.sword',
      'if (s.joint) prepare(a,s,t)\n      const sword = arsenal && s.sword',
    ],
    ['      return human\n', '      if (s.joint) guide(a,s,t,human,reach)\n      return human\n'],
  )
  edit('sword-shield.js', [
    "(suffix === '/base' ? 0.59 : 0.24) * weight",
    "(suffix === '/base' ? 0.59 : 0.24) * weight * (1 - (s.jointCut||0))",
  ])
  edit(
    'pike-grip.js',
    [
      'control.guide *= 1 - ease((age + 0.54) / 0.54)',
      '{const fade=s.joint ? 0.36 : 0.54; control.guide *= 1 - ease((age+fade)/fade)}',
    ],
    [
      'const { hand, axis } = polePose(s.base, human.right, control, plate)',
      'const {hand,axis}=control.aim ?? polePose(s.base,human.right,control,plate)',
    ],
  )
  edit(
    'combat-lab/actors.js',
    [
      "[name+'fine',name],left)",
      "[name+'fine',name],root.userData.jointPose?.buckler?new V(...root.userData.jointPose.buckler):left)",
    ],
    [
      'const shift=u.k===1 ? (root.userData.pike?.rear??0) : 0',
      'const shift=u.k===1 ? (root.userData.pike?.rear??0) : (root.userData.jointPose?.pull??0)',
    ],
  )
  const meta = { ...prior, files, build: hash(files), motionOf: prior.build }
  const manifest = {
    head: prior.head,
    engine: prior.base.engine,
    node: process.version,
    game: prior.base.build,
    previous: prior.build,
    build: meta.build,
    changed,
    rules: prior.candidates,
  }
  writeFileSync(join(current, 'trial.json'), JSON.stringify(meta))
  writeFileSync(join(output, 'source.json'), JSON.stringify(manifest, null, 2))
  return manifest
}
if (import.meta.main) console.log(stage().build, output)
