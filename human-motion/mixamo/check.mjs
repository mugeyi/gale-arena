import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AnimationMixer, Vector3, Line3 } from "three";
import fs from "node:fs";
const gl = await new GLTFLoader().parseAsync(
  new Uint8Array(fs.readFileSync(".work/mix/mix.glb")).buffer,
  "",
);
const sk = gl.scene.getObjectByName("Uniform").skeleton;
const mixer = new AnimationMixer(gl.scene);
for (const clip of gl.animations) {
  mixer.stopAllAction();
  const action = mixer.clipAction(clip).play();
  let data = [];
  for (let i = 0; i <= Math.round(clip.duration * 60); i++) {
    action.time = Math.min(i / 60, clip.duration - 1e-6);
    mixer.update(0);
    gl.scene.updateMatrixWorld(true);
    function pt(n, x = 0, y = 0, z = 0) {
      const j = sk.bones.findIndex((b) => b.name === n),
        m = sk.bones[j].matrixWorld;
      return new Vector3(x, y, z)
        .transformDirection(m.clone().multiply(sk.boneInverses[j]))
        .multiplyScalar(Math.hypot(x, y, z))
        .add(new Vector3().setFromMatrixPosition(m));
    }
    const tip = pt("WeaponR", 0.152, 0.933),
      line = new Line3(pt("WeaponR", 0, 0.1), tip);
    const head = pt("Head", 0, 0.065);
    const sole = Math.min(
      ...["FootR", "FootL"].flatMap((n) =>
        [-0.074, 0.174].map((x) => pt(n, x, -0.082).y),
      ),
    );
    data.push({
      i,
      head: line
        .closestPointToPoint(head, true, new Vector3())
        .distanceTo(head),
      ground: tip.y,
      reach: tip.x,
      sole,
    });
  }
  console.log(
    clip.name,
    ...["head", "ground", "reach", "sole"].map((n) => {
      const s = n === "reach" ? -1 : 1;
      const a = data.reduce((a, b) => (s * a[n] < s * b[n] ? a : b));
      return n + " " + a[n].toFixed(3) + "@" + a.i;
    }),
  );
}
