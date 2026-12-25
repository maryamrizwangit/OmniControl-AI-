// One-time setup: downloads the hand + face tracking engine and models into this folder.
// Run:  node setup.mjs   (needs Node 18+ and internet). Safe to run again: it only fetches what is missing.
import { execSync } from "node:child_process";
import fs from "node:fs";
const V = "0.10.14", have = f => fs.existsSync(f);
fs.mkdirSync("lib", { recursive: true }); fs.mkdirSync("model", { recursive: true });
if (!have("lib/vision_bundle.mjs") || !have("lib/wasm")) {
  execSync(`npm install @mediapipe/tasks-vision@${V} --no-save --prefix .setup`, { stdio: "inherit" });
  const src = ".setup/node_modules/@mediapipe/tasks-vision";
  if (!have(`${src}/vision_bundle.mjs`)) throw new Error("vision_bundle.mjs not found. Files: " + fs.readdirSync(src));
  fs.copyFileSync(`${src}/vision_bundle.mjs`, "lib/vision_bundle.mjs");
  fs.cpSync(`${src}/wasm`, "lib/wasm", { recursive: true });
  fs.rmSync(".setup", { recursive: true, force: true });
} else console.log("✓ engine already here");
async function model(name, url, required) {
  if (have(`model/${name}`)) return console.log(`✓ ${name} already here`);
  const r = await fetch(url);
  if (!r.ok) { if (required) throw new Error(`${name} download failed: ${r.status}`); return console.log(`! ${name} could not be downloaded (${r.status}); face control will be unavailable`); }
  fs.writeFileSync(`model/${name}`, Buffer.from(await r.arrayBuffer())); console.log(`✓ ${name}`);
}
const G = "https://storage.googleapis.com/mediapipe-models";
await model("hand_landmarker.task", `${G}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, true);
await model("face_landmarker.task", `${G}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, false);   // for head & face control
console.log("Done. Now load this folder in chrome://extensions");
