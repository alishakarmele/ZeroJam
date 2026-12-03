import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const canvas = document.getElementById('world-canvas');
const heroOverlay = document.getElementById('heroOverlay');
const replayBtn = document.getElementById('replayBtn');

// ==========================================
// 1. RENDERER, SCENE, CAMERA & BLOOM
// ==========================================
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ReinhardToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.02);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);

// Post-processing Bloom for golden light glow
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  1.1,
  0.55,
  0.15
);
composer.addPass(bloomPass);

// ==========================================
// 2. GOLDEN PARTICLE WORLD GLOBE (100% SELF-CONTAINED)
// ==========================================
const globeGroup = new THREE.Group();
globeGroup.rotation.z = 0.22;
globeGroup.rotation.x = 0.18;
scene.add(globeGroup);

const GLOBE_RADIUS = 2.65;

// Pitch-black inner occluder sphere
const coreSphere = new THREE.Mesh(
  new THREE.SphereGeometry(GLOBE_RADIUS * 0.992, 64, 64),
  new THREE.MeshBasicMaterial({ color: 0x010101 })
);
globeGroup.add(coreSphere);

// Golden Rim Shader (bright warm gold horizon glow on upper right)
const rimMaterial = new THREE.ShaderMaterial({
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.FrontSide,
  uniforms: {
    uColor: { value: new THREE.Color(0xffbe3b) },
    uLightDir: { value: new THREE.Vector3(0.55, 0.78, 0.35).normalize() }
  },
  vertexShader: `
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vViewPosition = -mvPosition.xyz;
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    uniform vec3 uLightDir;
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    void main() {
      vec3 viewDir = normalize(vViewPosition);
      float fresnel = pow(1.0 - max(dot(viewDir, vNormal), 0.0), 3.6);
      float directional = smoothstep(-0.2, 0.9, dot(vNormal, uLightDir));
      float intensity = fresnel * (0.35 + 1.35 * directional);
      gl_FragColor = vec4(uColor * intensity, intensity * 0.9);
    }
  `
});
globeGroup.add(
  new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS * 1.012, 64, 64), rimMaterial)
);

// Soft glowing dot sprite
function createDotTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 224, 130, 0.95)');
  grad.addColorStop(0.7, 'rgba(245, 158, 11, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

const dotTexture = createDotTexture();

// Built-in World Continent Polygons (Lat/Lng bounding blobs for instant offline rendering)
const continentBlobs = [
  // North America
  { lat: 52, lng: -110, rLat: 18, rLng: 32 },
  { lat: 40, lng: -98, rLat: 14, rLng: 24 },
  { lat: 24, lng: -102, rLat: 9, rLng: 10 },
  { lat: 68, lng: -42, rLat: 10, rLng: 16 }, // Greenland
  // South America
  { lat: -8, lng: -60, rLat: 14, rLng: 16 },
  { lat: -24, lng: -58, rLat: 16, rLng: 11 },
  { lat: -42, lng: -68, rLat: 12, rLng: 6 },
  // Europe
  { lat: 50, lng: 14, rLat: 11, rLng: 20 },
  { lat: 62, lng: 22, rLat: 8, rLng: 16 },
  // Africa
  { lat: 20, lng: 16, rLat: 15, rLng: 24 },
  { lat: 0, lng: 22, rLat: 14, rLng: 16 },
  { lat: -20, lng: 24, rLat: 14, rLng: 12 },
  // Asia
  { lat: 58, lng: 85, rLat: 15, rLng: 55 },
  { lat: 36, lng: 102, rLat: 16, rLng: 28 },
  { lat: 21, lng: 78, rLat: 11, rLng: 10 }, // India
  { lat: 14, lng: 102, rLat: 9, rLng: 9 },
  // Australia
  { lat: -25, lng: 134, rLat: 10, rLng: 16 }
];

function isLand(lat, lng) {
  // Organic coastline noise using trig harmonics
  const warpLat = lat + Math.sin(lng * 0.14) * 4.5 + Math.cos(lat * 0.2) * 3.0;
  const warpLng = lng + Math.cos(lat * 0.15) * 5.5 + Math.sin(lng * 0.18) * 3.5;

  for (const b of continentBlobs) {
    const dLat = (warpLat - b.lat) / b.rLat;
    const dLng = (warpLng - b.lng) / b.rLng;
    if (dLat * dLat + dLng * dLng <= 1.0) {
      return true;
    }
  }
  return false;
}

// Generate 22,000 Fibonacci Sphere Points immediately
const landPositions = [];
const landColors = [];
const oceanPositions = [];

const totalSamples = 22000;
const goldenRatio = (1 + Math.sqrt(5)) / 2;

const brightGold = new THREE.Color(0xffe07d);
const warmAmber = new THREE.Color(0xf59e0b);
const deepOrange = new THREE.Color(0xd97706);

for (let i = 0; i < totalSamples; i++) {
  const theta = (2 * Math.PI * i) / goldenRatio;
  const phi = Math.acos(1 - (2 * (i + 0.5)) / totalSamples);

  const x = Math.sin(phi) * Math.cos(theta);
  const y = Math.cos(phi);
  const z = Math.sin(phi) * Math.sin(theta);

  const lat = 90 - (phi * 180) / Math.PI;
  const lng = (((theta * 180) / Math.PI) % 360) - 180;

  if (isLand(lat, lng)) {
    landPositions.push(x * GLOBE_RADIUS, y * GLOBE_RADIUS, z * GLOBE_RADIUS);
    const rand = Math.random();
    const c = rand > 0.65 ? brightGold : rand > 0.25 ? warmAmber : deepOrange;
    landColors.push(c.r, c.g, c.b);
  } else if (Math.random() < 0.08) {
    oceanPositions.push(x * GLOBE_RADIUS, y * GLOBE_RADIUS, z * GLOBE_RADIUS);
  }
}

const landGeo = new THREE.BufferGeometry();
landGeo.setAttribute('position', new THREE.Float32BufferAttribute(landPositions, 3));
landGeo.setAttribute('color', new THREE.Float32BufferAttribute(landColors, 3));

const landMat = new THREE.PointsMaterial({
  size: 0.046,
  map: dotTexture,
  vertexColors: true,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  blending: THREE.AdditiveBlending
});
globeGroup.add(new THREE.Points(landGeo, landMat));

const oceanGeo = new THREE.BufferGeometry();
oceanGeo.setAttribute('position', new THREE.Float32BufferAttribute(oceanPositions, 3));
const oceanMat = new THREE.PointsMaterial({
  size: 0.026,
  color: 0x94a3b8,
  transparent: true,
  opacity: 0.22,
  depthWrite: false
});
globeGroup.add(new THREE.Points(oceanGeo, oceanMat));

// ==========================================
// 3. DASHED ORBITAL RINGS & STARDUST
// ==========================================
function addDashedOrbit(radius, tiltX, tiltZ, colorHex, opacity = 0.35) {
  const pts = [];
  const segments = 160;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineDashedMaterial({
    color: colorHex,
    dashSize: 0.14,
    gapSize: 0.12,
    transparent: true,
    opacity
  });
  const line = new THREE.Line(geo, mat);
  line.computeLineDistances();
  line.rotation.x = tiltX;
  line.rotation.z = tiltZ;
  globeGroup.add(line);
  return line;
}

const orbit1 = addDashedOrbit(GLOBE_RADIUS * 1.04, 0.55, -0.35, 0xe2e8f0, 0.38);
const orbit2 = addDashedOrbit(GLOBE_RADIUS * 1.08, -0.75, 0.42, 0xfbbf24, 0.28);
const orbit3 = addDashedOrbit(GLOBE_RADIUS * 1.02, 1.15, 0.15, 0x94a3b8, 0.22);