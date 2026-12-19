import { chromium } from "playwright";
import { serve } from "../../server.js";
import { once } from "node:events";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const dir = ".work/mix/";
const manifest = JSON.parse(fs.readFileSync(dir + "manifest.json"));
const server = serve(0);
await once(server, "listening");
const url = "http://127.0.0.1:" + server.address().port;
const film = process.argv.includes("--film");
try {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-gpu", "--use-angle=d3d11"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 640, height: 540 },
    });
    page.on("pageerror", (e) => console.error(e.message));
    await page.route(url + "/probe", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<style>body{margin:0}</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas style="width:640px;height:540px"></canvas>',
      }),
    );
    await page.route(url + "/mix.glb", (r) =>
      r.fulfill({ path: dir + "mix.glb", contentType: "model/gltf-binary" }),
    );
    await page.goto(url + "/probe");
    await page.evaluate(async (manifest) => {
      const T = await import("three"),
        { world } = await import("/world.js"),
        { init, ground } = await import("/sim.js"),
        { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const loader = new GLTFLoader();
      const w = world(document.querySelector("canvas")),
        r = w.renderer;
      w.free();
      let scene;
      const render = r.render.bind(r);
      r.render = (s, c) => {
        scene = s;
        return render(s, c);
      };
      const files = [
        "/human-motion/mocap/sword.glb",
        "/mix.glb",
        "/human-motion/v4/company.glb",
      ];
      const [cmu, mix, v4] = await Promise.all(
        files.map((f) => loader.loadAsync(f)),
      );
      const b = init(17);
      Object.assign(b.units[0], { x: -34, px: -34, z: -7.5, pz: -7.5 });
      w.controls.target.set(-34, 1, -7.5);
      w.camera.position.set(-34, 1.4, -3.5);
      w.draw(
        {
          ...b,
          units: b.units.map((v, i) => (i ? { ...v, hp: 0, dead: -200 } : v)),
          mounts: b.mounts.map(() => null),
          arrows: [],
        },
        0,
      );
      const hero = scene.getObjectByName("Soldier-0");
      const root = cmu.scene;
      scene.add(root);
      hero.visible = false;
      for (const n of ["hood1", "Uniform", "sallet1"]) {
        const o = root.getObjectByName(n),
          ref = hero.getObjectByName(n);
        o.material = ref.material;
        o.geometry = ref.geometry;
        o.visible = ref.visible;
        o.frustumCulled = false;
        o.castShadow = true;
      }
      for (const o of scene.children)
        if (o.isInstancedMesh && o.name.startsWith("gear")) o.visible = false;
      const gear = [
        ["gear01", "WeaponR"],
        ["gear0-1fine", "WeaponL"],
      ].map(([name, joint]) => {
        const o = scene.getObjectByName(name);
        const prop = new T.InstancedMesh(o.geometry, o.material, 1);
        if (o.instanceColor) prop.instanceColor = o.instanceColor.clone();
        prop.frustumCulled = false;
        prop.castShadow = true;
        scene.add(prop);
        return [prop, joint];
      });
      const mixer = new T.AnimationMixer(root);
      const actions = Object.fromEntries(
        [
          ...cmu.animations,
          ...mix.animations,
          ...v4.animations.filter((a) => a.name === "Block"),
        ].map((c) => [c.name, mixer.clipAction(c)]),
      );
      const canvas = document.createElement("canvas"),
        ctx = canvas.getContext("2d");
      canvas.width = 1280;
      canvas.height = 540;
      const V = T.Vector3,
        sk = root.getObjectByName("Uniform").skeleton;
      const floor = new T.Mesh(
        new T.PlaneGeometry(9, 9),
        new T.MeshStandardMaterial({ color: 0x807665 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(-34, ground(-34, -7.5) + 0.32, -7.5);
      floor.receiveShadow = true;
      scene.add(floor);
      const grid = new T.GridHelper(9, 18, 0x665e50, 0x726858);
      scene.add(grid);
      window.frame = (name, i, yaw) => {
        const move = ["Walk", "Run"].includes(name),
          power = name === "Power",
          block = name === "Block";
        const N = manifest[name].frames - 1;
        const dist = power ? 5.7 : move ? 3.6 : 4.65;
        const x = -34 + (power ? 0.45 : move ? 0.15 : 0.25),
          y = floor.position.y + 1.01,
          z = -7.5;
        w.camera.position.set(
          x - dist * Math.sin(yaw),
          y + 0.24,
          z + dist * Math.cos(yaw),
        );
        w.camera.lookAt(x, y, z);
        for (let side = 0; side < 2; side++) {
          const key = side
            ? "Mix" + name
            : block
              ? "Block"
              : move
                ? "CMU" + name
                : "CMUCut";
          const a = actions[key],
            duration = a.getClip().duration;
          let time = (i - (block ? 12 : 0)) / 60;
          if (move)
            time +=
              duration *
              (side
                ? name === "Walk"
                  ? 47 / 65
                  : 33 / 42
                : (name === "Walk" ? 199 - 104 : 96 - 29) /
                  (name === "Walk" ? 132 : 91));
          else if (!side)
            time +=
              (block ? 0.3 : 78 / 120) -
              { Cross: 50, Down: 37, Power: 84, Block: 6 }[name] / 60;
          const t = move
            ? time % duration
            : Math.max(0, Math.min(duration - 0.00001, time));
          mixer.stopAllAction();
          a.play();
          a.time = t;
          mixer.update(0);
          root.position.set(-34, floor.position.y, z);
          root.updateMatrixWorld(true);
          grid.position.copy(floor.position);
          grid.position.y += 0.002;
          if (move)
            grid.position.x -=
              (((i / 60) * (side ? manifest[name].travel : 1.53)) / duration) %
              0.5;
          for (const [o, n] of gear) {
            const j = sk.bones.findIndex((b) => b.name === n),
              m = sk.bones[j].matrixWorld;
            o.setMatrixAt(
              0,
              m
                .clone()
                .multiply(sk.boneInverses[j])
                .setPosition(new V().setFromMatrixPosition(m)),
            );
            o.instanceMatrix.needsUpdate = true;
          }
          render(scene, w.camera);
          ctx.drawImage(r.domElement, 640 * side, 0, 640, 540);
          if (!move && (time < 0 || time > duration)) {
            ctx.fillStyle = "rgba(12,24,32,0.82)";
            ctx.fillRect(side * 640 + 15, 496, 118, 32);
            ctx.fillStyle = "white";
            ctx.font = "16px Microsoft YaHei";
            ctx.fillText(
              time < 0 ? "起始帧等待" : "结束帧停留",
              side * 640 + 28,
              518,
            );
          }
        }
        return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
      };
    }, manifest);
    let parts = [];
    for (const [name, label, hit] of [
      ["Walk", "持盾行走", 20],
      ["Run", "持盾奔跑", 13],
      ["Cross", "交叉斩", 50],
      ["Down", "下劈", 40],
      ["Power", "重斩", 85],
      ["Block", "格挡受击", 10],
    ]) {
      for (const [view, yaw] of [
        ["side", 0],
        ["angle", -0.87],
      ]) {
        const id = name + view;
        const count =
          name === "Walk"
            ? 132
            : name === "Run"
              ? 92
              : name === "Block"
                ? 61
                : manifest[name].frames;
        for (const i of film
          ? Array.from({ length: count }, (_, j) => j)
          : [hit]) {
          const jpg = await page.evaluate(
            (args) => window.frame(...args),
            [name, i, yaw],
          );
          fs.writeFileSync(
            dir + id + String(i).padStart(3, "0") + ".jpg",
            Buffer.from(jpg, "base64"),
          );
        }
        console.log(id);
        if (!film) continue;
        const title = (s, x, c) =>
          "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
          s +
          "':fontcolor=" +
          c +
          ":fontsize=21:y=11:x=" +
          x;
        const vf = [
          "pad=1280:592:0:52:color=0x152331",
          title(
            name === "Block"
              ? "现版  /  架盾"
              : "现版 CMU  /  " +
                  (["Run", "Walk"].includes(name) ? label : "挥刀"),
            22,
            "white",
          ),
          title("Mixamo  /  " + label, 662, "0xffd88c"),
          title(
            (view === "side" ? "侧面" : "斜前") + "    0.5×",
            1100,
            "white",
          ),
          "drawbox=x=639:y=52:w=2:h=540:color=white@0.6:t=fill",
        ].join(",");
        execFileSync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-y",
            "-framerate",
            "30",
            "-i",
            id + "%03d.jpg",
            "-frames:v",
            String(count),
            "-vf",
            vf,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            id + ".mp4",
          ],
          { cwd: dir },
        );
        parts.push("file '" + id + ".mp4'");
      }
    }
    if (film) {
      fs.writeFileSync(dir + "parts.txt", parts.join("\n"));
      execFileSync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-f",
          "concat",
          "-i",
          "parts.txt",
          "-c",
          "copy",
          "-movflags",
          "+faststart",
          "comparison.mp4",
        ],
        { cwd: dir },
      );
    }
  } finally {
    await browser.close();
  }
} finally {
  server.close();
}
