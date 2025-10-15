import * as THREE from "https://unpkg.com/three@0.169.0/build/three.module.js"
import * as CANNON from "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js"

import { EffectComposer } from "https://unpkg.com/three@0.169.0/examples/jsm/postprocessing/EffectComposer.js"
import { RenderPass } from "https://unpkg.com/three@0.169.0/examples/jsm/postprocessing/RenderPass.js"
import { ShaderPass } from "https://unpkg.com/three@0.169.0/examples/jsm/postprocessing/ShaderPass.js"
import { UnrealBloomPass } from "https://unpkg.com/three@0.169.0/examples/jsm/postprocessing/UnrealBloomPass.js"
import { RGBShiftShader } from "https://unpkg.com/three@0.169.0/examples/jsm/shaders/RGBShiftShader.js"


const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a0a);
scene.fog = new THREE.Fog(0x0a0010, 10, 80);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(0, 3, 6);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 1.5, 0.4, 0.85);
bloomPass.threshold = 0.1;
bloomPass.strength = 0.5;
bloomPass.radius = 0.4;
composer.addPass(bloomPass);

const rgbPass = new ShaderPass(RGBShiftShader);
rgbPass.uniforms["amount"].value = 0.002;
composer.addPass(rgbPass);

const floorSize = 50;
const floorGeo = new THREE.PlaneGeometry(floorSize, floorSize, 50, 50);
const floorMat = new THREE.MeshBasicMaterial({ color: 0x9b00ff, wireframe: true });
const floorMesh = new THREE.Mesh(floorGeo, floorMat);
floorMesh.rotation.x = -Math.PI / 2;
scene.add(floorMesh);

const world = new CANNON.World();
world.gravity.set(0, -9.82, 0);
const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

const ballGeo = new THREE.SphereGeometry(0.5, 32, 32);
const ballMat = new THREE.MeshStandardMaterial({ color: 0x9b00ff, emissive: 0x9b00ff, emissiveIntensity: 0.8 });
const ballMesh = new THREE.Mesh(ballGeo, ballMat);
scene.add(ballMesh);

const ballBody = new CANNON.Body({
  mass: 1,
  shape: new CANNON.Sphere(0.5),
  position: new CANNON.Vec3(0, 1, 0),
  linearDamping: 0.35,
});
world.addBody(ballBody);

const dirLight = new THREE.DirectionalLight(0x9b00ff, 1);
dirLight.position.set(5, 10, 5);
scene.add(dirLight);

const keys = {};
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
});
window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

const initialCamOffset = new THREE.Vector3(0, 5, 7);
const camSpherical = new THREE.Spherical();
camSpherical.setFromVector3(initialCamOffset);

let targetRadius = camSpherical.radius;
const minRadius = 4;
const maxRadius = 8.75;

window.addEventListener("wheel", (e) => {
  const delta = e.deltaY * 0.02;
  targetRadius = THREE.MathUtils.clamp(targetRadius + delta, minRadius, maxRadius);
});

let isRotating = false;
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("mousedown", (e) => {
  if (e.button === 2) isRotating = true;
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 2) isRotating = false;
});
window.addEventListener("mousemove", (e) => {
  if (!isRotating) return;
  const sens = 0.005;
  camSpherical.theta -= e.movementX * sens;
  camSpherical.phi -= e.movementY * sens;
  camSpherical.phi = Math.max(0.1, Math.min(Math.PI - 0.1, camSpherical.phi));
});

let sprintLerp = 0;
let stamina = 1;
let regenTimer = 0;

const staminaBar = document.createElement("div");
staminaBar.style.position = "absolute";
staminaBar.style.left = "20px";
staminaBar.style.bottom = "20px";
staminaBar.style.width = "100px";
staminaBar.style.height = "6px";
staminaBar.style.background = "rgba(255,255,255,0.2)";
staminaBar.style.border = "1px solid rgba(255,255,255,0.5)";
staminaBar.style.zIndex = "10";
document.body.appendChild(staminaBar);

const staminaFill = document.createElement("div");
staminaFill.style.height = "100%";
staminaFill.style.width = "100%";
staminaFill.style.background = "#ffffff";
staminaBar.appendChild(staminaFill);

function moveBall(delta) {
  const walkForce = 5;
  const sprintMultiplier = 2;

  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3();
  right.crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

  let moveDir = new THREE.Vector3();
  if (keys["KeyW"]) moveDir.add(forward);
  if (keys["KeyS"]) moveDir.sub(forward);
  if (keys["KeyA"]) moveDir.sub(right);
  if (keys["KeyD"]) moveDir.add(right);

  const isMoving = moveDir.length() > 0;

  const wantsSprint = (keys["ShiftLeft"] || keys["ShiftRight"]) && stamina > 0 && isMoving;
  const targetSprint = wantsSprint ? 1 : 0;
  sprintLerp = THREE.MathUtils.lerp(sprintLerp, targetSprint, Math.min(1, delta / 0.15));
  const force = walkForce * (1 + sprintLerp * (sprintMultiplier - 1));

  if (isMoving) {
    moveDir.normalize();
    ballBody.velocity.x = THREE.MathUtils.lerp(ballBody.velocity.x, moveDir.x * force, 0.2);
    ballBody.velocity.z = THREE.MathUtils.lerp(ballBody.velocity.z, moveDir.z * force, 0.2);
  } else {
    ballBody.velocity.x = THREE.MathUtils.lerp(ballBody.velocity.x, 0, 0.12);
    ballBody.velocity.z = THREE.MathUtils.lerp(ballBody.velocity.z, 0, 0.12);
  }

  if (keys["Space"] && Math.abs(ballBody.position.y - 0.5) < 0.05) {
    ballBody.velocity.y = 6;
  }

  if (wantsSprint && isMoving) {
    stamina -= delta / 10;
    stamina = Math.max(0, stamina);
    regenTimer = 0;
  } else {
    if (regenTimer < 2) regenTimer += delta;
    else {
      stamina += delta / 15;
      stamina = Math.min(1, stamina);
    }
  }

  const targetFOV = 75 + sprintLerp * 25;
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFOV, Math.min(1, delta / 0.3));
  camera.updateProjectionMatrix();
  bloomPass.radius = THREE.MathUtils.lerp(0.4, 5, sprintLerp);

  staminaFill.style.width = `${stamina * 100}%`;
}

const clock = new THREE.Clock();
const minCamHeight = 0.5;

function animate() {
  const delta = clock.getDelta();
  world.step(1 / 60, delta);
  moveBall(delta);

  ballMesh.position.copy(ballBody.position);
  ballMesh.quaternion.copy(ballBody.quaternion);

  camSpherical.radius = THREE.MathUtils.lerp(camSpherical.radius, targetRadius, 0.12);

  const offset = new THREE.Vector3().setFromSpherical(camSpherical);
  let desiredPos = ballMesh.position.clone().add(offset);
  if (desiredPos.y < minCamHeight) desiredPos.y = minCamHeight;
  camera.position.copy(desiredPos);
  camera.lookAt(ballMesh.position);

  composer.render();
  requestAnimationFrame(animate);
}

animate();
