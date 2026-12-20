import * as T from 'three'

// One seamless, linear data tile shared by the ground and the sky. The four
// channels store weathering, soil grain, dry stems and rounded gravel relief.
export function passTile(random) {
  const n = 512,
    data = new Uint8Array(n * n * 4)
  const at = (x, y) => 4 * ((x & 511) + n * (y & 511))
  // Keep the original grit tile's random draw count so scenery stays put.
  for (let i = 1; i < data.length; i += 4) data[i] = random() * 256
  const fade = (t) => t * t * (3 - 2 * t)
  function octave(x, y, scale) {
    const u = x - (x % scale),
      v = y - (y % scale)
    const a = fade((x - u) / scale),
      b = fade((y - v) / scale)
    const row = (j) => data[at(u, j) + 1] * (1 - a) + data[at(u + scale, j) + 1] * a
    return row(v) * (1 - b) + row(v + scale) * b
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      data[at(x, y)] =
        0.39 * octave(x, y, 64) +
        0.25 * octave(x, y, 32) +
        0.16 * octave(x, y, 16) +
        0.11 * octave(x, y, 8) +
        0.06 * octave(x, y, 4) +
        0.03 * octave(x, y, 2)
    }
  let state = 731
  const pick = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 19000; i++) {
    const x = pick() * n,
      y = pick() * n,
      a = pick() * Math.PI * 2
    const dx = Math.cos(a),
      dy = Math.sin(a),
      size = 2 + pick() * 11
    const value = 45 + 210 * pick()
    for (let j = 0; j < size; j++) {
      const k = at(Math.floor(x + dx * j), Math.floor(y + dy * j)) + 2
      data[k] = Math.max(data[k], value * (1 - j / size))
    }
  }
  for (let i = 0; i < 3500; i++) {
    const x = Math.floor(pick() * n),
      y = Math.floor(pick() * n)
    const radius = 1 + Math.pow(pick(), 4) * 5,
      aspect = 0.48 + 0.52 * pick(),
      tilt = pick() - 0.5
    const strength = 100 + 155 * pick()
    for (let j = -6; j <= 6; j++)
      for (let k = -6; k <= 6; k++) {
        const h = 1 - ((k + j * tilt) ** 2 + (j / aspect) ** 2) / (radius * radius)
        if (h <= 0) continue
        const id = at(x + k, y + j) + 3
        data[id] = Math.max(data[id], strength * Math.sqrt(h))
      }
  }
  const tile = new T.DataTexture(data, n, n)
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.generateMipmaps = true
  tile.minFilter = T.LinearMipmapLinearFilter
  tile.magFilter = T.LinearFilter
  tile.anisotropy = 4
  tile.needsUpdate = true
  return tile
}

export function passGround(tile, weather, side = T.FrontSide) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    side,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.landTile = { value: tile }
    shader.uniforms.seconds = weather.seconds
    shader.uniforms.tracks = weather.tracks
    const varying = 'varying vec2 landXZ; varying float landHeight; varying float shelter;\n'
    shader.vertexShader =
      varying +
      'attribute float contact;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nlandXZ=position.xz;landHeight=position.y;shelter=contact;',
      )
    shader.fragmentShader =
      varying +
      'uniform sampler2D landTile; uniform sampler2D tracks; uniform float seconds;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec2 p=landXZ;
      // Independent scales break up repetition from a few centimetres to the valley floor.
      float climate=texture2D(landTile,p*.0061).r;
      float turf=texture2D(landTile,p*.032).r;
      vec4 gravel=texture2D(landTile,mat2(.8,.6,-.6,.8)*p*.091);
      vec4 fine=texture2D(landTile,p*.245);
      float soil=.51*turf+.32*gravel.r+.17*fine.r;
      float grain=fine.g-.5;
      float wear=soil-.5+.16*grain;
      // Same centre line as road() in world.js. Width, shoulders and ruts
      // vary independently, without changing the height sampled by units.
      float crossRoad=p.x-2.*sin(p.y*.19)-.19*p.y;
      float edge=abs(crossRoad)+2.6*wear+1.2*(turf-.5);
      float reach=1.-smoothstep(46.,60.,abs(p.y));
      float path=reach*(1.-smoothstep(1.25,2.95,edge));
      float shoulder=reach*(1.-smoothstep(.18,1.12,abs(edge-2.04)));
      float offset=abs(crossRoad+.07*sin(p.y*1.51)+.18*(gravel.r-.5));
      float groove=abs(offset-1.06-.065*sin(p.y*.83));
      float aa=min(.45,fwidth(crossRoad));
      float rut=reach*(1.-smoothstep(.055,.19+aa,groove))*(.18+.82*smoothstep(.23,.59,turf));
      float rim=reach*(1.-smoothstep(.0,.11+aa,abs(groove-.225)));
      float dry=smoothstep(.33,.77,.53*climate+.47*soil+.13*(fine.r-.5));
      float bare=max(path,smoothstep(.63,.83,soil+.16*(climate-.5)+grain*.09));
      float stones=clamp(.1+.7*shoulder+.25*bare+.64*smoothstep(.51,.72,gravel.r)-.4*rut,0.,1.);
      float rock=min(1.,stones*(.86*gravel.a+.57*fine.a));
      float straw=(1.-bare)*(fine.b+.42*gravel.b);
      vec3 sod=diffuseColor.rgb*mix(vec3(.30,.56,.48),vec3(1.09,.936,.72),dry);
      vec3 clay=mix(vec3(.175,.103,.058),vec3(.44,.31,.18),smoothstep(.23,.74,soil+.07*grain));
      vec3 albedo=mix(sod,clay,bare);
      albedo=mix(albedo,vec3(.36,.308,.225),rock);
      albedo+=vec3(.29,.191,.073)*straw;
      // Expose bedrock only on the outer slopes, beyond the playable field.
      float perimeter=smoothstep(0.,9.,max(abs(p.x)-76.,abs(p.y)-52.));
      vec3 slopeNormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      float grade=1.-abs(dot(slopeNormal,viewMatrix[1].xyz));
      float cliff=perimeter*smoothstep(.07,.35,grade+.38*wear+.24*(turf-.5)+.27*(climate-.5));
      float bedding=landHeight*1.75+.21*p.x+.14*p.y+1.9*gravel.r+.48*fine.r;
      float seam=1.-smoothstep(.03,.19,abs(fract(bedding)-.5));
      vec3 shale=mix(vec3(.077,.072,.064),vec3(.295,.263,.214),smoothstep(.2,.77,soil));
      albedo=mix(albedo,shale*(1.-.23*seam),cliff);
      float brokenLight=smoothstep(.36,.62,texture2D(landTile,p*.004+vec2(.31,.57)-seconds*vec2(.0024,.00078)).r);
      albedo*=mix(vec3(.48,.64,.82),vec3(1.15,1.08,1.),brokenLight);
      albedo*=1.+.27*grain+.45*(fine.r-.5)+.31*(gravel.r-.5)-.43*rut+.14*rim;
      float pressed=texture2D(tracks,p/vec2(160.,120.)+.5).r;
      albedo*=shelter*(1.-pressed*.29);
      diffuseColor.rgb=max(vec3(.006),albedo);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.96-.15*rut-.22*rock+.08*grain,.55,1.);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      // Bump in world metres, fading before the relief becomes subpixel.
      float closeUp=1.-smoothstep(.025,.118,max(fwidth(p.x),fwidth(p.y)));
      float relief=(.032*rock+.01*straw+.0028*grain+.035*wear)*closeUp-.037*rut+.012*rim;
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 rx=cross(dy,normal),ry=cross(normal,dx);
      float det=dot(dx,rx);
      vec3 gradient=rx*dFdx(relief)+ry*dFdy(relief);
      normal=normalize(normal-sign(det)*gradient/max(abs(det),.000001));
      `,
        )
  }
  return material
}

export function passSky(tile, sun, weather) {
  return new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      landTile: { value: tile },
      seconds: weather.seconds,
      sunward: { value: sun.clone().normalize() },
    },
    vertexShader: `varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
    varying vec3 dir;
    uniform vec3 sunward;
    uniform float seconds;
    uniform sampler2D landTile;
    void main(){
      vec3 p=normalize(dir);
      float sun=max(dot(p,sunward),0.);
      float up=max(p.y,0.);
      vec3 col=mix(vec3(.92,.804,.624),vec3(.032,.153,.341),smoothstep(.012,.63,pow(up,.7)));
      vec2 uv=p.xz/(up+.09)*vec2(.081,.134)-seconds*vec2(.0013,.0006);
      float billow=texture2D(landTile,uv*1.6).r;
      float cloud=texture2D(landTile,uv+.046*billow).r*.61+texture2D(landTile,uv*3.48).r*.26+.13*billow;
      float veil=smoothstep(.448,.637,cloud)*smoothstep(.04,.21,up);
      col=mix(col,mix(vec3(.37,.46,.56),vec3(1.,.94,.806),smoothstep(.44,.69,cloud+.12*(billow-.5))),veil*.89);
      col+=vec3(1.,.788,.492)*(.32*pow(sun,7.)+.66*pow(sun,78.)+2.*pow(sun,1700.));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`,
  })
}
