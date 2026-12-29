import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// ============================================================================
// Yinhu STEM Classroom Constants (Blender Z-up -> Three.js Y-up)
// Blender X[-4.60..+4.60] -> Three X[-4.60..+4.60] (West -> East)
// Blender Y[-5.40..+5.40] -> Three Z[+5.40..-5.40] (Back Cabinets -> Front Smartboard)
// Blender Z[0.00..+3.55]  -> Three Y[0.00..+3.55]  (Floor -> Ceiling)
// ============================================================================
const ROOM = { xMin: -4.60, xMax: 4.60, zMin: -5.40, zMax: 5.40, height: 3.55 };
const STAND_HEIGHT = 1.56;
const SIT_HEIGHT = 1.08;
const WALL_MARGIN = 0.34;
const DEFAULT_EXPOSURE = -0.38;
const DOOR_OPEN_RAD = THREE.MathUtils.degToRad(82.0);

// 3 Ceiling Light Rows (Front Z=-1.30, Middle Z=+1.30, Back Z=+3.85) x 3 troffers across X
const CEILING_ROWS_XZ = {
  row1: [{ x: -2.55, z: -1.30 }, { x: 0.0, z: -1.30 }, { x: 2.55, z: -1.30 }],
  row2: [{ x: -2.55, z:  1.30 }, { x: 0.0, z:  1.30 }, { x: 2.55, z:  1.30 }],
  row3: [{ x: -2.55, z:  3.85 }, { x: 0.0, z:  3.85 }, { x: 2.55, z:  3.85 }],
};

// 5 Desk Cluster Centers (Three.js X, Z) for 2D floorplan minimap
const CLUSTERS_XZ = [
  { x: -0.65, z:  2.30 },
  { x: -2.75, z: -1.05 },
  { x: -0.05, z: -1.45 },
  { x:  2.15, z:  1.15 },
  { x:  2.75, z: -2.05 },
];

// 6 Curated Camera Viewpoints
const PRESETS = [
  { name: 'Wide Front',    pos: new THREE.Vector3(-1.95, 1.62,  4.85), target: new THREE.Vector3( 0.85, 1.28, -2.40) },
  { name: 'Back Cabinets', pos: new THREE.Vector3( 1.65, 1.64, -4.45), target: new THREE.Vector3(-0.50, 1.22,  2.50) },
  { name: 'Desk Cluster',  pos: new THREE.Vector3(-2.12, 1.32,  0.82), target: new THREE.Vector3(-2.80, 0.58, -1.55) },
  { name: 'East Cubbies',  pos: new THREE.Vector3( 0.75, 1.38, -4.05), target: new THREE.Vector3( 3.65, 1.15,  1.80) },
  { name: 'Front Board',   pos: new THREE.Vector3(-0.15, 1.55,  0.55), target: new THREE.Vector3( 0.20, 1.62, -5.10) },
  { name: 'Overview',      pos: new THREE.Vector3( 3.75, 2.65,  4.45), target: new THREE.Vector3(-0.65, 1.05, -1.55) },
];

const AUTO_POS_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-2.30, 1.58,  4.20),
    new THREE.Vector3( 1.90, 1.58,  4.10),
    new THREE.Vector3( 3.10, 1.58,  0.60),
    new THREE.Vector3( 2.10, 1.58, -3.50),
    new THREE.Vector3(-1.60, 1.58, -3.60),
    new THREE.Vector3(-3.30, 1.58,  0.40),
  ],
  true,
  'catmullrom',
  0.5
);

const AUTO_TARGET_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3( 0.40, 1.35, -3.80),
    new THREE.Vector3(-0.60, 1.25, -4.20),
    new THREE.Vector3(-0.50, 1.15,  1.50),
    new THREE.Vector3(-0.60, 1.25,  4.60),
    new THREE.Vector3( 2.80, 1.20,  1.20),
    new THREE.Vector3( 0.80, 1.25, -2.50),
  ],
  true,
  'catmullrom',
  0.5
);

const RENDER_MODES = ['baked', 'unlit', 'wireframe', 'random'];

// ============================================================================
// Renderer, Scene, Sky Dome & Camera
// ============================================================================
const canvas = document.getElementById('webgl-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = Math.pow(2, DEFAULT_EXPOSURE);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8dcf0);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.06, 120);
camera.rotation.order = 'YXZ';

const extHemi = new THREE.HemisphereLight(0xfff8eb, 0x6b7c5c, 1.8);
scene.add(extHemi);
const extSun = new THREE.DirectionalLight(0xfff1d6, 2.4);
extSun.position.set(16, 18, 6);
scene.add(extSun);

// Procedural Day / Starry Night Sky Dome
const skyUniforms = { uDayFactor: { value: 1.0 } };
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(68, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      varying vec3 vDir;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 dayHorizon = vec3(1.15, 1.12, 1.05);
        vec3 dayZenith  = vec3(0.42, 0.68, 1.10);
        vec3 dayCol = mix(dayHorizon, dayZenith, pow(clamp(vDir.y, 0.0, 1.0), 0.55));
        if (vDir.y < 0.0) dayCol = mix(dayHorizon, vec3(0.48, 0.46, 0.42), clamp(-vDir.y * 3.0, 0.0, 1.0));

        vec3 nightHorizon = vec3(0.032, 0.052, 0.11);
        vec3 nightZenith  = vec3(0.008, 0.014, 0.038);
        vec3 nightCol = mix(nightHorizon, nightZenith, pow(clamp(vDir.y, 0.0, 1.0), 0.6));
        if (vDir.y > 0.04) {
          float star = step(0.9965, hash(floor(vDir * 240.0)));
          nightCol += vec3(0.75, 0.84, 1.0) * star * smoothstep(0.04, 0.25, vDir.y);
        }

        vec3 col = mix(nightCol, dayCol, uDayFactor);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
);
scene.add(skyDome);

const maxAniso = renderer.capabilities.getMaxAnisotropy();

// ============================================================================
// Navigation, Lighting, Blinds, Doors & Custom Screen State
// ============================================================================
const nav = {
  yaw: 0,
  pitch: 0,
  velocity: new THREE.Vector3(),
  keys: new Set(),
  flyMode: false,
  seated: false,
  targetEyeY: STAND_HEIGHT,
  isPointerLocked: false,
  isDragging: false,
  lastPointerX: 0,
  lastPointerY: 0,
  hudHidden: false,
  autoMode: false,
  autoT: 0,
  renderMode: 'baked',
  timeOfDay: 'day',
  lights: {
    row1: true,
    row2: true,
    row3: true,
    board: true,
  },
  env: {
    westBlinds: 1.0,  // target openness in [0.0 = Closed .. 1.0 = Open]
    eastBlinds: 1.0,
    neDoor: true,     // true = Open (82 deg), false = Closed (0 deg)
    seDoor: true,
  },
  screen: {
    hasCustom: false,
    fitMode: 'contain', // 'contain' | 'cover'
    fileName: '',
    imgObj: null,
  },
};

// 15-Sampler Dynamic Keyframe Linear HDR Pass Uniforms
// Smoothly blends across all 25 Cycles OptiX baked passes (5 blind keyframes x Day/Night + Doors + 4 Lights)
const sharedUniforms = {
  uBase:      { value: 1.0 },
  uEastA:     { value: 0.0 },
  uEastB:     { value: 1.0 },
  uEastAlt:   { value: 0.0 },
  uWestA:     { value: 0.0 },
  uWestB:     { value: 1.0 },
  uWestAlt:   { value: 0.0 },
  uDoorNE:    { value: 1.0 },
  uDoorSE:    { value: 1.0 },
  uDoorNEAlt: { value: 0.0 },
  uDoorSEAlt: { value: 0.0 },
  uRow1:      { value: 1.0 },
  uRow2:      { value: 1.0 },
  uRow3:      { value: 1.0 },
  uBoard:     { value: 1.0 },
  uDayFactor: { value: 1.0 },
};

// 1x1 zero-radiance texture representing 0% closed blind state
const blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
blackTex.colorSpace = THREE.NoColorSpace;
blackTex.needsUpdate = true;

// Animated 3D references & live animation state
const animRefs = {
  doorNE: null,
  doorSE: null,
  doorNEAngle: DOOR_OPEN_RAD,
  doorSEAngle: -DOOR_OPEN_RAD,
  westOpenAnim: 1.0,
  eastOpenAnim: 1.0,
  westCurtains: [],
  eastCurtains: [],
  westBacklit: { value: 0.0 },
  eastBacklit: { value: 0.0 },
  smartboardMesh: null,
  smartboardUniforms: null,
};

// Track all baked ShaderMaterials so we dynamically bind adjacent keyframe textures per frame
const bakedAtlasRecords = [];
let lastBindingKey = '';

function lookAtTarget(pos, target) {
  camera.position.copy(pos);
  const dir = new THREE.Vector3().subVectors(target, pos).normalize();
  nav.yaw = Math.atan2(-dir.x, -dir.z);
  nav.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.99, 0.99));
  camera.rotation.set(nav.pitch, nav.yaw, 0, 'YXZ');
}

function goToPreset(idx) {
  const p = PRESETS[idx];
  if (!p) return;
  if (nav.autoMode) toggleAutoMode(false);
  lookAtTarget(p.pos, p.target);
  nav.targetEyeY = p.pos.y;
  nav.velocity.set(0, 0, 0);
  document.querySelectorAll('.preset-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
}

lookAtTarget(PRESETS[0].pos, PRESETS[0].target);

// ============================================================================
// 25-Pass Dynamic Keyframe Additive Linear HDR Lightmap Shader (15 Samplers <= 16 WebGL2 limit)
// ============================================================================
const LIGHTMAP_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LIGHTMAP_FRAG = /* glsl */ `
  uniform sampler2D tBase;
  uniform sampler2D tEastA;
  uniform sampler2D tEastB;
  uniform sampler2D tEastAlt;
  uniform sampler2D tWestA;
  uniform sampler2D tWestB;
  uniform sampler2D tWestAlt;
  uniform sampler2D tDoorNE;
  uniform sampler2D tDoorSE;
  uniform sampler2D tDoorNEAlt;
  uniform sampler2D tDoorSEAlt;
  uniform sampler2D tRow1;
  uniform sampler2D tRow2;
  uniform sampler2D tRow3;
  uniform sampler2D tBoard;

  uniform float uBase;
  uniform float uEastA;
  uniform float uEastB;
  uniform float uEastAlt;
  uniform float uWestA;
  uniform float uWestB;
  uniform float uWestAlt;
  uniform float uDoorNE;
  uniform float uDoorSE;
  uniform float uDoorNEAlt;
  uniform float uDoorSEAlt;
  uniform float uRow1;
  uniform float uRow2;
  uniform float uRow3;
  uniform float uBoard;
  uniform float uBacklit;
  uniform float uMaxRad;
  varying vec2 vUv;

  vec3 decodeRad(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(2.2)) * uMaxRad;
  }

  void main() {
    vec3 lin = uBase      * decodeRad(texture2D(tBase,      vUv).rgb)
             + uEastA     * decodeRad(texture2D(tEastA,     vUv).rgb)
             + uEastB     * decodeRad(texture2D(tEastB,     vUv).rgb)
             + uEastAlt   * decodeRad(texture2D(tEastAlt,   vUv).rgb)
             + uWestA     * decodeRad(texture2D(tWestA,     vUv).rgb)
             + uWestB     * decodeRad(texture2D(tWestB,     vUv).rgb)
             + uWestAlt   * decodeRad(texture2D(tWestAlt,   vUv).rgb)
             + uDoorNE    * decodeRad(texture2D(tDoorNE,    vUv).rgb)
             + uDoorSE    * decodeRad(texture2D(tDoorSE,    vUv).rgb)
             + uDoorNEAlt * decodeRad(texture2D(tDoorNEAlt, vUv).rgb)
             + uDoorSEAlt * decodeRad(texture2D(tDoorSEAlt, vUv).rgb)
             + uRow1      * decodeRad(texture2D(tRow1,      vUv).rgb)
             + uRow2      * decodeRad(texture2D(tRow2,      vUv).rgb)
             + uRow3      * decodeRad(texture2D(tRow3,      vUv).rgb)
             + uBoard     * decodeRad(texture2D(tBoard,     vUv).rgb);

    // Warm sun-filtered fabric translucency as curtains draw closed in daytime
    lin += uBacklit * vec3(0.18, 0.145, 0.115);

    gl_FragColor = vec4(lin, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createAdditiveLightmapMaterial(passTextures, maxRad, backlitUniform = null) {
  const frames = {
    dayEast:   [blackTex, passTextures.day_east_25,   passTextures.day_east_50,   passTextures.day_east_75,   passTextures.day_east_100],
    dayWest:   [blackTex, passTextures.day_west_25,   passTextures.day_west_50,   passTextures.day_west_75,   passTextures.day_west_100],
    nightEast: [blackTex, passTextures.night_east_25, passTextures.night_east_50, passTextures.night_east_75, passTextures.night_east_100],
    nightWest: [blackTex, passTextures.night_west_25, passTextures.night_west_50, passTextures.night_west_75, passTextures.night_west_100],
    dayDoorNE: passTextures.day_door_ne,
    dayDoorSE: passTextures.day_door_se,
    nightDoorNE: passTextures.night_door_ne,
    nightDoorSE: passTextures.night_door_se,
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tBase:      { value: passTextures.base_ambient },
      tEastA:     { value: frames.dayEast[3] },
      tEastB:     { value: frames.dayEast[4] },
      tEastAlt:   { value: frames.nightEast[4] },
      tWestA:     { value: frames.dayWest[3] },
      tWestB:     { value: frames.dayWest[4] },
      tWestAlt:   { value: frames.nightWest[4] },
      tDoorNE:    { value: frames.dayDoorNE },
      tDoorSE:    { value: frames.dayDoorSE },
      tDoorNEAlt: { value: frames.nightDoorNE },
      tDoorSEAlt: { value: frames.nightDoorSE },
      tRow1:      { value: passTextures.row1 },
      tRow2:      { value: passTextures.row2 },
      tRow3:      { value: passTextures.row3 },
      tBoard:     { value: passTextures.board },
      uBase:      sharedUniforms.uBase,
      uEastA:     sharedUniforms.uEastA,
      uEastB:     sharedUniforms.uEastB,
      uEastAlt:   sharedUniforms.uEastAlt,
      uWestA:     sharedUniforms.uWestA,
      uWestB:     sharedUniforms.uWestB,
      uWestAlt:   sharedUniforms.uWestAlt,
      uDoorNE:    sharedUniforms.uDoorNE,
      uDoorSE:    sharedUniforms.uDoorSE,
      uDoorNEAlt: sharedUniforms.uDoorNEAlt,
      uDoorSEAlt: sharedUniforms.uDoorSEAlt,
      uRow1:      sharedUniforms.uRow1,
      uRow2:      sharedUniforms.uRow2,
      uRow3:      sharedUniforms.uRow3,
      uBoard:     sharedUniforms.uBoard,
      uBacklit:   backlitUniform || { value: 0.0 },
      uMaxRad:    { value: maxRad },
    },
    vertexShader: LIGHTMAP_VERT,
    fragmentShader: LIGHTMAP_FRAG,
    side: THREE.DoubleSide,
    toneMapped: true,
  });

  bakedAtlasRecords.push({ mat, frames });
  return mat;
}

// ============================================================================
// Interactive Smartboard Screen Material (Default UI + Custom Image Import!)
// ============================================================================
const SCREEN_CANVAS_W = 1920;
const SCREEN_CANVAS_H = 1080;
const screenCanvas = document.createElement('canvas');
screenCanvas.width = SCREEN_CANVAS_W;
screenCanvas.height = SCREEN_CANVAS_H;
const screenCtx = screenCanvas.getContext('2d');
const screenCanvasTex = new THREE.CanvasTexture(screenCanvas);
screenCanvasTex.colorSpace = THREE.SRGBColorSpace;
screenCanvasTex.flipY = false;
screenCanvasTex.anisotropy = maxAniso;

let defaultScreenImg = null;

function renderImageToSmartboardCanvas(img, fitMode) {
  screenCtx.fillStyle = '#070a10';
  screenCtx.fillRect(0, 0, SCREEN_CANVAS_W, SCREEN_CANVAS_H);
  if (!img || !img.width || !img.height) return;

  const canvasAR = SCREEN_CANVAS_W / SCREEN_CANVAS_H;
  const imgAR = img.width / img.height;
  let drawW, drawH, dx, dy;

  if (fitMode === 'cover') {
    if (imgAR > canvasAR) {
      drawH = SCREEN_CANVAS_H;
      drawW = drawH * imgAR;
    } else {
      drawW = SCREEN_CANVAS_W;
      drawH = drawW / imgAR;
    }
  } else {
    // contain (letterbox cleanly so nothing gets cropped or stretched!)
    if (imgAR > canvasAR) {
      drawW = SCREEN_CANVAS_W;
      drawH = drawW / imgAR;
    } else {
      drawH = SCREEN_CANVAS_H;
      drawW = drawH * imgAR;
    }
  }
  dx = (SCREEN_CANVAS_W - drawW) * 0.5;
  dy = (SCREEN_CANVAS_H - drawH) * 0.5;
  screenCtx.drawImage(img, dx, dy, drawW, drawH);
  screenCanvasTex.needsUpdate = true;
}

function createSmartboardScreenMaterial() {
  const uniforms = {
    tScreen:   { value: screenCanvasTex },
    uPower:    sharedUniforms.uBoard,
    uAmbient:  sharedUniforms.uDayFactor,
  };
  animRefs.smartboardUniforms = uniforms;
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScreen;
      uniform float uPower;
      uniform float uAmbient;
      varying vec2 vUv;

      void main() {
        vec3 texCol = texture2D(tScreen, vUv).rgb;
        // Convert sRGB canvas sample to linear radiance for AgX pipeline
        vec3 linOn = pow(max(texCol, vec3(0.0)), vec3(2.2)) * 1.38;
        // Dark glossy powered-off LCD screen with subtle diagonal ambient room reflection
        float sheen = 0.015 + 0.025 * uAmbient * smoothstep(0.0, 1.0, vUv.x * 0.6 + vUv.y * 0.4);
        vec3 linOff = vec3(0.016, 0.020, 0.026) + vec3(sheen);
        vec3 col = mix(linOff, linOn, clamp(uPower, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
}

// Load default Seewo/Windows classroom desktop onto smartboard canvas
{
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    defaultScreenImg = img;
    if (!nav.screen.hasCustom) {
      renderImageToSmartboardCanvas(defaultScreenImg, 'cover');
    }
  };
  img.src = './textures/smartboard_ui.png';
}

// ============================================================================
// Inspection Shading Mode Materials (Unlit / Wireframe / Random)
// ============================================================================
const meshRecords = [];
const windowGlassMaterials = [];
const cabinetGlassMaterials = [];
let classroomRoot = null;

function hashColor(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return new THREE.Color().setHSL((Math.abs(h) % 360) / 360, 0.58, 0.54);
}

function getUnlitMaterial(objName, matName) {
  if (matName.includes('Glass_Window')) {
    return new THREE.MeshBasicMaterial({ color: 0xaad0e6, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  }
  if (matName.includes('Glass_Cabinet')) {
    return new THREE.MeshBasicMaterial({ color: 0xb4cfd4, transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  }
  let hex = 0xd8dce0;
  if (objName.includes('Chair_SageGreen')) hex = 0x76a882;
  else if (objName.includes('Chair') || objName.includes('Desk') || objName.includes('BlueDoor')) hex = 0x2574db;
  else if (objName.startsWith('Floor_')) hex = 0x8f8e89;
  else if (objName.startsWith('Baseboard_') || objName.startsWith('Win_') || objName.startsWith('West_Rail') || objName.startsWith('West_Baluster') || objName.startsWith('Door_')) hex = 0x2a2d32;
  else if (objName.startsWith('Curtain_')) hex = 0x7d6b5e;
  else if (objName.startsWith('Cubby_')) hex = 0xc9a374;
  else if (objName.startsWith('Chalkboard_')) hex = 0x27322c;
  else if (objName.startsWith('Smartboard_Display')) hex = 0x3b8eea;
  else if (objName.startsWith('Ceiling_Light_')) hex = 0xfafafa;
  else if (objName.includes('Leaves')) hex = 0x6ea644;
  else if (objName.includes('Bark')) hex = 0x5c4332;
  return new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, toneMapped: false });
}

function setRenderMode(mode) {
  nav.renderMode = mode;
  for (const rec of meshRecords) {
    if (mode === 'baked') rec.mesh.material = rec.bakedMat;
    else if (mode === 'unlit') rec.mesh.material = rec.unlitMat;
    else if (mode === 'wireframe') rec.mesh.material = rec.wireMat;
    else if (mode === 'random') rec.mesh.material = rec.randomMat;
  }
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.renderMode === mode);
  });
}

// ============================================================================
// Load Manifest, 13-Pass HDR Lightmaps & Draco GLB Scene
// ============================================================================
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const loadingOverlay = document.getElementById('loading-overlay');

function setProgress(pct, label) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  progressFill.style.width = `${clamped}%`;
  progressText.textContent = label ? `${clamped}% — ${label}` : `${clamped}%`;
}

async function initScene() {
  try {
    setProgress(4, 'Loading 25-pass lightmap manifest...');
    const manifestRes = await fetch('./lightmaps/manifest.json');
    const manifest = await manifestRes.json();

    const texLoader = new THREE.TextureLoader();
    const totalTex = manifest.passes.length * manifest.atlases.length;
    let loadedTex = 0;

    const atlasTextures = {};
    const texPromises = [];
    for (const atlas of manifest.atlases) {
      atlasTextures[atlas] = {};
      for (const pass of manifest.passes) {
        const url = `./lightmaps/${pass}/${atlas}.webp`;
        const p = new Promise((resolve, reject) => {
          texLoader.load(
            url,
            (tex) => {
              tex.colorSpace = THREE.NoColorSpace;
              tex.flipY = false;
              tex.anisotropy = maxAniso;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              tex.needsUpdate = true;
              atlasTextures[atlas][pass] = tex;
              loadedTex += 1;
              setProgress(5 + (loadedTex / totalTex) * 65, `Cycles HDR maps (${loadedTex}/${totalTex})`);
              resolve();
            },
            undefined,
            reject
          );
        });
        texPromises.push(p);
      }
    }

    await Promise.all(texPromises);
    const atlasMaterials = {};
    for (const atlas of manifest.atlases) {
      atlasMaterials[atlas] = createAdditiveLightmapMaterial(atlasTextures[atlas], manifest.maxRad);
    }
    // Dedicated backlit variants for the animated West & East accordion curtains so closed blinds softly glow in daytime sun
    const westCurtainMat = createAdditiveLightmapMaterial(
      atlasTextures.Atlas_Movables, manifest.maxRad, animRefs.westBacklit
    );
    const eastCurtainMat = createAdditiveLightmapMaterial(
      atlasTextures.Atlas_Movables, manifest.maxRad, animRefs.eastBacklit
    );
    const smartboardScreenMat = createSmartboardScreenMaterial();

    setProgress(72, 'Loading 3D classroom geometry...');
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('./draco/');
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const gltf = await new Promise((resolve, reject) => {
      gltfLoader.load(
        './models/yinhu_stem_classroom.glb',
        resolve,
        (xhr) => {
          if (xhr.lengthComputable) {
            setProgress(72 + (xhr.loaded / xhr.total) * 24, 'Loading 3D classroom geometry...');
          }
        },
        reject
      );
    });

    classroomRoot = gltf.scene;
    classroomRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const matName = origMat ? origMat.name : '';

      let bakedMat = origMat;
      if (obj.name === 'Smartboard_Display' || matName.includes('Smartboard_Screen')) {
        bakedMat = smartboardScreenMat;
        animRefs.smartboardMesh = obj;
      } else if (obj.name.startsWith('Curtain_West_')) {
        bakedMat = westCurtainMat;
        animRefs.westCurtains.push(obj);
      } else if (obj.name.startsWith('Curtain_East_')) {
        bakedMat = eastCurtainMat;
        animRefs.eastCurtains.push(obj);
      } else {
        const m = matName.match(/^Mat_Baked_(Atlas_[A-Za-z0-9_]+)/);
        if (m && atlasMaterials[m[1]]) {
          bakedMat = atlasMaterials[m[1]];
        } else if (matName.includes('Glass_Window')) {
          bakedMat = new THREE.MeshPhysicalMaterial({
            color: 0xd8ecf8,
            transparent: true,
            opacity: 0.14,
            roughness: 0.04,
            metalness: 0.05,
            reflectivity: 0.75,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          windowGlassMaterials.push(bakedMat);
        } else if (matName.includes('Glass_Cabinet')) {
          bakedMat = new THREE.MeshPhysicalMaterial({
            color: 0xdcecef,
            transparent: true,
            opacity: 0.22,
            roughness: 0.06,
            metalness: 0.05,
            reflectivity: 0.85,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          cabinetGlassMaterials.push(bakedMat);
        } else if (origMat) {
          origMat.side = THREE.DoubleSide;
        }
      }

      if (obj.name === 'Door_NE_Leaf') {
        animRefs.doorNE = obj;
        obj.rotation.y = nav.env.neDoor ? DOOR_OPEN_RAD : 0;
      } else if (obj.name === 'Door_SE_Leaf') {
        animRefs.doorSE = obj;
        obj.rotation.y = nav.env.seDoor ? -DOOR_OPEN_RAD : 0;
      }

      obj.material = bakedMat;
      meshRecords.push({
        mesh: obj,
        bakedMat,
        unlitMat: getUnlitMaterial(obj.name, matName),
        wireMat: new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, toneMapped: false }),
        randomMat: new THREE.MeshBasicMaterial({ color: hashColor(obj.name), side: THREE.DoubleSide, toneMapped: false }),
      });
    });

    scene.add(classroomRoot);
    if (typeof manifest.exposure === 'number') {
      renderer.toneMappingExposure = Math.pow(2, manifest.exposure);
    }

    applyCurtainAccordionScales();
    setProgress(100, 'Ready');
    setTimeout(() => loadingOverlay.classList.add('fade-out'), 220);
    setTimeout(() => loadingOverlay.classList.add('hidden'), 720);
  } catch (err) {
    console.error('Failed to initialize Yinhu STEM Classroom:', err);
    progressText.textContent = `Error loading scene: ${err.message}`;
  }
}

initScene();

// ============================================================================
// Lighting, Animated Blinds, Doors & Screen Image UI Controls
// ============================================================================
const brandMeta = document.getElementById('brand-meta');
const brandDot = document.getElementById('brand-dot');
const btnLightsAll = document.getElementById('btn-lights-all');
const sliderWestBlinds = document.getElementById('slider-west-blinds');
const sliderEastBlinds = document.getElementById('slider-east-blinds');

function applyCurtainAccordionScales() {
  // Exact match to Blender Cycles bake_and_export_yinhu.py (Blender local Y -> Three.js local Z)
  const wOpen = animRefs.westOpenAnim;
  const wSx = 1.0 + (0.36 - 1.0) * wOpen;
  const wSz = 1.0 + (1.75 - 1.0) * wOpen;
  for (const o of animRefs.westCurtains) {
    o.scale.set(wSx, 1.0, wSz);
  }

  const eOpen = animRefs.eastOpenAnim;
  const eSx = 1.0 + (0.25 - 1.0) * eOpen;
  const eSz = 1.0 + (1.80 - 1.0) * eOpen;
  for (const o of animRefs.eastCurtains) {
    o.scale.set(eSx, 1.0, eSz);
  }
}

function updateHUDState() {
  const isDay = nav.timeOfDay === 'day';
  brandDot.classList.toggle('night', !isDay);

  document.querySelectorAll('.time-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.time === nav.timeOfDay);
  });
  document.querySelectorAll('.light-btn').forEach((btn) => {
    btn.classList.toggle('active', Boolean(nav.lights[btn.dataset.light]));
  });

  const wPct = Math.round(nav.env.westBlinds * 100);
  const ePct = Math.round(nav.env.eastBlinds * 100);
  if (sliderWestBlinds) sliderWestBlinds.value = String(wPct);
  if (sliderEastBlinds) sliderEastBlinds.value = String(ePct);

  document.querySelectorAll('.env-btn').forEach((btn) => {
    const key = btn.dataset.env;
    if (key === 'westBlinds') {
      const active = wPct > 0;
      btn.classList.toggle('active', active);
      btn.innerHTML = `<span class="env-dot"></span>West ${wPct}%`;
    } else if (key === 'eastBlinds') {
      const active = ePct > 0;
      btn.classList.toggle('active', active);
      btn.innerHTML = `<span class="env-dot"></span>East ${ePct}%`;
    } else if (key === 'neDoor') {
      const isOpen = Boolean(nav.env.neDoor);
      btn.classList.toggle('active', isOpen);
      btn.innerHTML = `<span class="env-dot"></span>Front`;
    } else if (key === 'seDoor') {
      const isOpen = Boolean(nav.env.seDoor);
      btn.classList.toggle('active', isOpen);
      btn.innerHTML = `<span class="env-dot"></span>Back`;
    }
  });

  const onKeys = Object.entries(nav.lights).filter(([, v]) => v).map(([k]) => k);
  const allOff = onKeys.length === 0;
  btnLightsAll.textContent = allOff ? 'All On (L)' : 'All Off (L)';

  const timeLabel = isDay ? 'Daytime' : 'Nighttime';
  const lightLabel = onKeys.length === 4 ? 'All Lights On' : allOff ? 'Lights Off' : `${onKeys.length}/4 Lights On`;
  const extras = [];
  if (wPct < 100 || ePct < 100) {
    if (wPct === 0 && ePct === 0) extras.push('Blinds Closed');
    else extras.push(`Blinds W:${wPct}% E:${ePct}%`);
  }
  const doorsClosed = (!nav.env.neDoor ? 1 : 0) + (!nav.env.seDoor ? 1 : 0);
  if (doorsClosed === 2) extras.push('Doors Closed');
  else if (doorsClosed === 1) extras.push(nav.env.neDoor ? 'Back Door Closed' : 'Front Door Closed');

  brandMeta.textContent = [timeLabel, lightLabel, ...extras].join(' • ');
}

function setTimeOfDay(mode) {
  nav.timeOfDay = mode === 'night' ? 'night' : 'day';
  updateHUDState();
}
function toggleTimeOfDay() { setTimeOfDay(nav.timeOfDay === 'day' ? 'night' : 'day'); }
function toggleLight(key) {
  if (!(key in nav.lights)) return;
  nav.lights[key] = !nav.lights[key];
  updateHUDState();
}
function toggleAllLights() {
  const anyOn = Object.values(nav.lights).some(Boolean);
  for (const k of Object.keys(nav.lights)) nav.lights[k] = !anyOn;
  updateHUDState();
}
function setBlindTarget(side, value01) {
  const clamped = THREE.MathUtils.clamp(value01, 0.0, 1.0);
  if (side === 'westBlinds') nav.env.westBlinds = clamped;
  else if (side === 'eastBlinds') nav.env.eastBlinds = clamped;
  updateHUDState();
}
function toggleEnv(key) {
  if (!(key in nav.env)) return;
  if (key === 'westBlinds' || key === 'eastBlinds') {
    nav.env[key] = nav.env[key] > 0.5 ? 0.0 : 1.0;
  } else {
    nav.env[key] = !nav.env[key];
  }
  updateHUDState();
}

document.querySelectorAll('.time-btn').forEach((btn) => btn.addEventListener('click', () => setTimeOfDay(btn.dataset.time)));
document.querySelectorAll('.light-btn').forEach((btn) => btn.addEventListener('click', () => toggleLight(btn.dataset.light)));
document.querySelectorAll('.env-btn').forEach((btn) => btn.addEventListener('click', () => toggleEnv(btn.dataset.env)));
if (sliderWestBlinds) {
  sliderWestBlinds.addEventListener('input', (e) => setBlindTarget('westBlinds', Number(e.target.value) / 100));
}
if (sliderEastBlinds) {
  sliderEastBlinds.addEventListener('input', (e) => setBlindTarget('eastBlinds', Number(e.target.value) / 100));
}
btnLightsAll.addEventListener('click', toggleAllLights);
document.querySelectorAll('.mode-btn').forEach((btn) => btn.addEventListener('click', () => setRenderMode(btn.dataset.renderMode)));
document.querySelectorAll('.preset-btn').forEach((btn) => btn.addEventListener('click', () => goToPreset(Number(btn.dataset.preset))));

// ============================================================================
// Smartboard Custom Image Import (File Picker + Drag & Drop!)
// ============================================================================
const btnImportScreen = document.getElementById('btn-import-screen');
const inputScreenImage = document.getElementById('input-screen-image');
const btnScreenFit = document.getElementById('btn-screen-fit');
const btnScreenReset = document.getElementById('btn-screen-reset');
const screenStatus = document.getElementById('screen-status');
const dropOverlay = document.getElementById('drop-overlay');

function applyCustomScreenImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      nav.screen.hasCustom = true;
      nav.screen.imgObj = img;
      nav.screen.fileName = file.name;
      renderImageToSmartboardCanvas(img, nav.screen.fitMode);
      // Auto-turn on Board & Screen so user immediately sees their image!
      if (!nav.lights.board) {
        nav.lights.board = true;
        updateHUDState();
      }
      btnScreenFit.classList.remove('hidden');
      btnScreenReset.classList.remove('hidden');
      btnScreenFit.textContent = nav.screen.fitMode === 'contain' ? 'Fit: Contain' : 'Fit: Cover';
      screenStatus.textContent = `Showing: ${file.name} (${img.width}×${img.height})`;
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

btnImportScreen.addEventListener('click', () => inputScreenImage.click());
inputScreenImage.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) applyCustomScreenImageFile(file);
  inputScreenImage.value = '';
});

btnScreenFit.addEventListener('click', () => {
  nav.screen.fitMode = nav.screen.fitMode === 'contain' ? 'cover' : 'contain';
  btnScreenFit.textContent = nav.screen.fitMode === 'contain' ? 'Fit: Contain' : 'Fit: Cover';
  if (nav.screen.imgObj) {
    renderImageToSmartboardCanvas(nav.screen.imgObj, nav.screen.fitMode);
  }
});

btnScreenReset.addEventListener('click', () => {
  nav.screen.hasCustom = false;
  nav.screen.imgObj = null;
  nav.screen.fileName = '';
  if (defaultScreenImg) renderImageToSmartboardCanvas(defaultScreenImg, 'cover');
  btnScreenFit.classList.add('hidden');
  btnScreenReset.classList.add('hidden');
  screenStatus.textContent = 'Default desktop • or drop any image';
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth += 1;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (file && file.type.startsWith('image/')) {
    applyCustomScreenImageFile(file);
  }
});

// ============================================================================
// Auto Pan, Walk/Fly, Sit/Stand, Screenshot & HUD Toggles
// ============================================================================
const btnAuto = document.getElementById('btn-auto');
const btnMode = document.getElementById('btn-mode');
const btnHeight = document.getElementById('btn-height');
const btnHud = document.getElementById('btn-hud');
const btnShowHud = document.getElementById('btn-show-hud');
const btnScreenshot = document.getElementById('btn-screenshot');
const modeBadge = document.getElementById('mode-badge');
const hudEl = document.getElementById('hud');
const shutterFlash = document.getElementById('shutter-flash');
const crosshair = document.getElementById('crosshair');

function toggleAutoMode(force) {
  nav.autoMode = typeof force === 'boolean' ? force : !nav.autoMode;
  btnAuto.classList.toggle('active', nav.autoMode);
}
function toggleFlyMode() {
  nav.flyMode = !nav.flyMode;
  btnMode.classList.toggle('active', nav.flyMode);
  btnMode.textContent = nav.flyMode ? 'Walk Mode (F)' : 'Fly Mode (F)';
  modeBadge.textContent = nav.flyMode ? 'FLY' : 'WALK';
}
function toggleSitStand() {
  nav.seated = !nav.seated;
  nav.targetEyeY = nav.seated ? SIT_HEIGHT : STAND_HEIGHT;
  btnHeight.classList.toggle('active', nav.seated);
  btnHeight.textContent = nav.seated ? 'Stand (C)' : 'Sit (C)';
}
function toggleHud() {
  nav.hudHidden = !nav.hudHidden;
  hudEl.classList.toggle('hidden', nav.hudHidden);
  btnShowHud.classList.toggle('hidden', !nav.hudHidden);
}
function takeScreenshot() {
  shutterFlash.classList.add('flash');
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `yinhu_stem_classroom_${nav.timeOfDay}_${Date.now()}.png`;
    a.click();
    setTimeout(() => shutterFlash.classList.remove('flash'), 60);
  });
}

btnAuto.addEventListener('click', () => toggleAutoMode());
btnMode.addEventListener('click', toggleFlyMode);
btnHeight.addEventListener('click', toggleSitStand);
btnHud.addEventListener('click', toggleHud);
btnShowHud.addEventListener('click', toggleHud);
btnScreenshot.addEventListener('click', takeScreenshot);

// ============================================================================
// Pointer Look & Hover Inspector
// ============================================================================
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const inspectPill = document.getElementById('inspect-pill');
const inspectName = document.getElementById('inspect-name');

function prettifyObjName(raw) {
  if (!raw) return '—';
  if (raw.includes('Chair_SageGreen')) return 'Sage-Green Ergonomic Chair';
  if (raw.includes('Chair')) return 'Blue Ergonomic Student Chair';
  if (raw.includes('Desk')) return 'Trapezoidal Modular Desk';
  if (raw.includes('Teacher_Mobile')) return 'Teacher Mobile Lectern Table';
  if (raw === 'Smartboard_Display') return 'Interactive Smartboard (Click Import Image)';
  if (raw.startsWith('Smartboard_')) return 'Interactive Smartboard Frame';
  if (raw.startsWith('Chalkboard_')) return 'Slate Chalkboard';
  if (raw.startsWith('Control_')) return 'Wall Control Cabinet';
  if (raw.startsWith('Rules_Poster')) return 'Classroom Rules Poster';
  if (raw.startsWith('Cubby_')) return 'East Birch Open Cubbies';
  if (raw.startsWith('STEAM_Plaque')) return 'STEAM Practice Base Plaque';
  if (raw.startsWith('Lab_Box')) return 'Digital Lab Control Box';
  if (raw.startsWith('BackCab_')) return '6-Bay STEM Display Cabinet';
  if (raw.startsWith('Poster_Mars')) return 'Mars Surface Map Poster';
  if (raw.startsWith('Poster_Solar')) return 'Solar System Poster';
  if (raw.startsWith('Ceiling_Light')) return 'Parabolic Louver LED Troffer';
  if (raw.startsWith('BoardLight')) return 'Blackboard Linear Wash Light';
  if (raw.startsWith('Fan_')) return '3-Blade Ceiling Fan';
  if (raw.startsWith('Curtain_West')) return `West Window Blinds (${Math.round(animRefs.westOpenAnim * 100)}% Open)`;
  if (raw.startsWith('Curtain_East')) return `East Window Blinds (${Math.round(animRefs.eastOpenAnim * 100)}% Open)`;
  if (raw.startsWith('West_Rail') || raw.startsWith('West_Baluster')) return 'Window Safety Railing';
  if (raw.startsWith('Win_')) return 'Aluminum Window Frame';
  if (raw.startsWith('Door_NE')) return 'Front-East Corridor Door';
  if (raw.startsWith('Door_SE')) return 'Back-East Corridor Door';
  if (raw.startsWith('Exit_Sign')) return 'Emergency Exit Sign';
  if (raw.startsWith('Stool_')) return 'Stacked Lab Stools';
  if (raw.startsWith('Floor_')) return 'Polished Epoxy Floor';
  return raw.replace(/_/g, ' ');
}

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (nav.autoMode) toggleAutoMode(false);
  nav.isDragging = true;
  nav.lastPointerX = e.clientX;
  nav.lastPointerY = e.clientY;
});
window.addEventListener('mouseup', () => { nav.isDragging = false; });
canvas.addEventListener('dblclick', () => {
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  else canvas.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => {
  nav.isPointerLocked = document.pointerLockElement === canvas;
  crosshair.classList.toggle('hidden', !nav.isPointerLocked);
});

let lastInspectCheck = 0;
window.addEventListener('mousemove', (e) => {
  if (nav.isPointerLocked) {
    if (nav.autoMode) toggleAutoMode(false);
    nav.yaw -= e.movementX * 0.0022;
    nav.pitch = THREE.MathUtils.clamp(nav.pitch - e.movementY * 0.0022, -1.42, 1.42);
    return;
  }
  if (nav.isDragging) {
    const dx = e.clientX - nav.lastPointerX;
    const dy = e.clientY - nav.lastPointerY;
    nav.lastPointerX = e.clientX;
    nav.lastPointerY = e.clientY;
    nav.yaw -= dx * 0.0036;
    nav.pitch = THREE.MathUtils.clamp(nav.pitch - dy * 0.0036, -1.42, 1.42);
    return;
  }
  const now = performance.now();
  if (classroomRoot && !nav.hudHidden && now - lastInspectCheck > 90) {
    lastInspectCheck = now;
    pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(classroomRoot, true).filter((h) => h.object.visible);
    if (hits.length > 0 && hits[0].distance < 16) {
      inspectName.textContent = prettifyObjName(hits[0].object.name);
      inspectPill.classList.remove('hidden');
    } else {
      inspectPill.classList.add('hidden');
    }
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (nav.autoMode) toggleAutoMode(false);
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(nav.flyMode ? nav.pitch : 0, nav.yaw, 0, 'YXZ'));
    camera.position.addScaledVector(forward, -e.deltaY * 0.0022);
    clampCameraPosition();
  },
  { passive: false }
);

// ============================================================================
// Keyboard Controls (WASD + Arrows + Lights + Blinds + Doors + Screen Import)
// ============================================================================
function updateKeycapUI(code, pressed) {
  const el = document.querySelector(`.keycap[data-key="${code}"]`);
  if (el) el.classList.toggle('pressed', pressed);
}

window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  nav.keys.add(e.code);
  updateKeycapUI(e.code, true);

  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    if (nav.autoMode) toggleAutoMode(false);
  }
  if (e.repeat) return;

  if (e.code === 'Digit1') goToPreset(0);
  else if (e.code === 'Digit2') goToPreset(1);
  else if (e.code === 'Digit3') goToPreset(2);
  else if (e.code === 'Digit4') goToPreset(3);
  else if (e.code === 'Digit5') goToPreset(4);
  else if (e.code === 'Digit6') goToPreset(5);
  else if (e.code === 'Digit7') toggleLight('row1');
  else if (e.code === 'Digit8') toggleLight('row2');
  else if (e.code === 'Digit9') toggleLight('row3');
  else if (e.code === 'Digit0') toggleLight('board');
  else if (e.code === 'KeyL') toggleAllLights();
  else if (e.code === 'KeyT') toggleTimeOfDay();
  else if (e.code === 'KeyZ') toggleEnv('westBlinds');
  else if (e.code === 'KeyX') toggleEnv('eastBlinds');
  else if (e.code === 'KeyN') toggleEnv('neDoor');
  else if (e.code === 'KeyB') toggleEnv('seDoor');
  else if (e.code === 'KeyI') inputScreenImage.click();
  else if (e.code === 'KeyF') toggleFlyMode();
  else if (e.code === 'KeyC') toggleSitStand();
  else if (e.code === 'KeyP') toggleAutoMode();
  else if (e.code === 'KeyH') toggleHud();
  else if (e.code === 'KeyK') takeScreenshot();
  else if (e.code === 'KeyM') {
    const nextIdx = (RENDER_MODES.indexOf(nav.renderMode) + 1) % RENDER_MODES.length;
    setRenderMode(RENDER_MODES[nextIdx]);
  }
});

window.addEventListener('keyup', (e) => {
  nav.keys.delete(e.code);
  updateKeycapUI(e.code, false);
});
window.addEventListener('blur', () => {
  nav.keys.clear();
  nav.isDragging = false;
  document.querySelectorAll('.keycap').forEach((el) => el.classList.remove('pressed'));
});

function clampCameraPosition() {
  camera.position.x = THREE.MathUtils.clamp(camera.position.x, ROOM.xMin + WALL_MARGIN, ROOM.xMax - WALL_MARGIN);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, ROOM.zMin + WALL_MARGIN, ROOM.zMax - WALL_MARGIN);
  if (nav.flyMode) {
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.35, ROOM.height - 0.25);
  }
}

// ============================================================================
// Live 2D Floorplan Minimap (Shows Blinds, Doors, Lights & Player Cone!)
// ============================================================================
const miniCanvas = document.getElementById('minimap');
const miniCtx = miniCanvas.getContext('2d');

function worldToMini(wx, wz) {
  const pad = 14;
  const w = miniCanvas.width - pad * 2;
  const h = miniCanvas.height - pad * 2;
  const nx = (wx - ROOM.xMin) / (ROOM.xMax - ROOM.xMin);
  const nz = (wz - ROOM.zMin) / (ROOM.zMax - ROOM.zMin);
  return [pad + nx * w, pad + nz * h];
}

function drawMinimap() {
  const ctx = miniCtx;
  const W = miniCanvas.width;
  const H = miniCanvas.height;
  ctx.clearRect(0, 0, W, H);

  const [x0, y0] = worldToMini(ROOM.xMin, ROOM.zMin);
  const [x1, y1] = worldToMini(ROOM.xMax, ROOM.zMax);
  ctx.fillStyle = nav.timeOfDay === 'day' ? 'rgba(30, 41, 59, 0.9)' : 'rgba(13, 18, 32, 0.96)';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);

  // West Window Blinds indicator (live animated opening gap!)
  const [, wy0] = worldToMini(ROOM.xMin, -4.75);
  const [, wy1] = worldToMini(ROOM.xMin,  4.75);
  const wGlassCol = nav.timeOfDay === 'day' ? '#7dd3fc' : '#4f46e5';
  ctx.strokeStyle = wGlassCol;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x0, wy0); ctx.lineTo(x0, wy1); ctx.stroke();
  const wClosedFrac = 1.0 - animRefs.westOpenAnim * 0.64;
  ctx.strokeStyle = '#a88974';
  ctx.lineWidth = 3.6;
  const wSpan = wy1 - wy0;
  for (let i = 0; i < 4; i++) {
    const segStart = wy0 + (i / 4) * wSpan;
    const segMid = segStart + (0.5 / 4) * wSpan;
    const halfDraw = (0.5 / 4) * wSpan * wClosedFrac;
    ctx.beginPath(); ctx.moveTo(x0, segStart); ctx.lineTo(x0, segStart + halfDraw); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, segMid + ((0.5 / 4) * wSpan - halfDraw)); ctx.lineTo(x0, segStart + (1 / 4) * wSpan); ctx.stroke();
  }

  // East Window Blinds indicator (center-parting animated gap!)
  const [, ey0] = worldToMini(ROOM.xMax, -3.55);
  const [, ey1] = worldToMini(ROOM.xMax,  3.55);
  ctx.strokeStyle = wGlassCol;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x1, ey0); ctx.lineTo(x1, ey1); ctx.stroke();
  const eHalf = (ey1 - ey0) * 0.5 * (1.0 - animRefs.eastOpenAnim * 0.75);
  ctx.strokeStyle = '#a88974';
  ctx.lineWidth = 3.6;
  ctx.beginPath(); ctx.moveTo(x1, ey0); ctx.lineTo(x1, ey0 + eHalf); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x1, ey1 - eHalf); ctx.lineTo(x1, ey1); ctx.stroke();

  // Two East Doors (green = Open, red/amber = Closed)
  const doorSpecs = [
    { open: nav.env.neDoor, z0: -5.20, z1: -4.12 },
    { open: nav.env.seDoor, z0:  4.12, z1:  5.20 },
  ];
  for (const ds of doorSpecs) {
    const [, dy0] = worldToMini(ROOM.xMax, ds.z0);
    const [, dy1] = worldToMini(ROOM.xMax, ds.z1);
    ctx.strokeStyle = ds.open ? '#34d399' : '#f87171';
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(x1, dy0); ctx.lineTo(x1, dy1); ctx.stroke();
  }

  // Front Smartboard & Chalkboard
  const [sb0] = worldToMini(-2.22, ROOM.zMin);
  const [sb1] = worldToMini( 0.18, ROOM.zMin);
  ctx.fillStyle = nav.lights.board ? '#38bdf8' : '#334155';
  ctx.fillRect(sb0, y0 + 1, sb1 - sb0, 4);
  const [cb0] = worldToMini(0.19, ROOM.zMin);
  const [cb1] = worldToMini(2.35, ROOM.zMin);
  ctx.fillStyle = '#3f5248';
  ctx.fillRect(cb0, y0 + 1, cb1 - cb0, 4);

  // Back 6-Bay Display Cabinets & East Cubbies
  const [bc0, bcy] = worldToMini(-3.95, ROOM.zMax - 0.50);
  const [bc1] = worldToMini(3.13, ROOM.zMax);
  ctx.fillStyle = 'rgba(37, 116, 219, 0.72)';
  ctx.fillRect(bc0, bcy, bc1 - bc0, y1 - bcy);
  const [ec0] = worldToMini(ROOM.xMax - 0.46, 0);
  ctx.fillStyle = 'rgba(217, 179, 126, 0.65)';
  ctx.fillRect(ec0, ey0, x1 - ec0, ey1 - ey0);

  // 5 Desk clusters
  ctx.fillStyle = 'rgba(56, 152, 240, 0.52)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
  ctx.lineWidth = 1;
  for (const c of CLUSTERS_XZ) {
    const [cx, cy] = worldToMini(c.x, c.z);
    ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Ceiling Light Row Status Dots
  for (const [rKey, lamps] of Object.entries(CEILING_ROWS_XZ)) {
    const isOn = nav.lights[rKey];
    for (const lp of lamps) {
      const [lx, ly] = worldToMini(lp.x, lp.z);
      ctx.beginPath(); ctx.arc(lx, ly, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = isOn ? '#fbbf24' : 'rgba(100, 116, 139, 0.45)';
      ctx.fill();
    }
  }

  // Player position & FOV cone
  const [px, py] = worldToMini(camera.position.x, camera.position.z);
  const lookDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, nav.yaw, 0, 'YXZ'));
  const ang = Math.atan2(lookDir.z, lookDir.x);

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
  grad.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 26, -0.52, 0.52); ctx.closePath(); ctx.fill();
  ctx.restore();

  ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.8; ctx.stroke();
}

// ============================================================================
// Main Render Loop (25-Pass Per-Frame HDR Interpolation + Animated Blinds & Doors)
// ============================================================================
const clock = new THREE.Clock();
updateHUDState();

function moveTowards(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  const kLight = 1.0 - Math.exp(-dt * 9.0);
  const kDoor = 1.0 - Math.exp(-dt * 7.5);
  const isDay = nav.timeOfDay === 'day' ? 1.0 : 0.0;

  sharedUniforms.uDayFactor.value = THREE.MathUtils.lerp(sharedUniforms.uDayFactor.value, isDay, kLight);
  const dF = sharedUniforms.uDayFactor.value;
  const nF = 1.0 - dF;

  // Smooth constant-speed drapery glide (~1.15s full draw) + gentle ease near target
  const blindStep = dt * 0.88;
  const prevWest = animRefs.westOpenAnim;
  const prevEast = animRefs.eastOpenAnim;
  animRefs.westOpenAnim = moveTowards(animRefs.westOpenAnim, nav.env.westBlinds, blindStep);
  animRefs.eastOpenAnim = moveTowards(animRefs.eastOpenAnim, nav.env.eastBlinds, blindStep);
  if (animRefs.westOpenAnim !== prevWest || animRefs.eastOpenAnim !== prevEast) {
    applyCurtainAccordionScales();
  }

  // Smoothly swing hinged East-wall door leaves around their real vertical hinges
  animRefs.doorNEAngle = THREE.MathUtils.lerp(animRefs.doorNEAngle, nav.env.neDoor ? DOOR_OPEN_RAD : 0.0, kDoor);
  animRefs.doorSEAngle = THREE.MathUtils.lerp(animRefs.doorSEAngle, nav.env.seDoor ? -DOOR_OPEN_RAD : 0.0, kDoor);
  if (animRefs.doorNE) animRefs.doorNE.rotation.y = animRefs.doorNEAngle;
  if (animRefs.doorSE) animRefs.doorSE.rotation.y = animRefs.doorSEAngle;

  // Dynamic 25-pass -> 15-sampler keyframe binding & exact per-frame Cycles GI interpolation!
  const dayDom = dF >= 0.5;
  const domF = dayDom ? dF : nF;
  const altF = dayDom ? nF : dF;

  const eScaled = animRefs.eastOpenAnim * 4.0;
  const ek0 = Math.min(3, Math.floor(eScaled));
  const ek1 = ek0 + 1;
  const ef = eScaled - ek0;
  const eAltIdx = Math.min(4, Math.round(eScaled));

  const wScaled = animRefs.westOpenAnim * 4.0;
  const wk0 = Math.min(3, Math.floor(wScaled));
  const wk1 = wk0 + 1;
  const wf = wScaled - wk0;
  const wAltIdx = Math.min(4, Math.round(wScaled));

  const bindKey = `${dayDom ? 1 : 0}_${ek0}_${wk0}_${eAltIdx}_${wAltIdx}`;
  if (bindKey !== lastBindingKey && bakedAtlasRecords.length > 0) {
    lastBindingKey = bindKey;
    for (const rec of bakedAtlasRecords) {
      const u = rec.mat.uniforms;
      const f = rec.frames;
      const eDom = dayDom ? f.dayEast : f.nightEast;
      const eAlt = dayDom ? f.nightEast : f.dayEast;
      const wDom = dayDom ? f.dayWest : f.nightWest;
      const wAlt = dayDom ? f.nightWest : f.dayWest;
      u.tEastA.value     = eDom[ek0];
      u.tEastB.value     = eDom[ek1];
      u.tEastAlt.value   = eAlt[eAltIdx];
      u.tWestA.value     = wDom[wk0];
      u.tWestB.value     = wDom[wk1];
      u.tWestAlt.value   = wAlt[wAltIdx];
      u.tDoorNE.value    = dayDom ? f.dayDoorNE : f.nightDoorNE;
      u.tDoorSE.value    = dayDom ? f.dayDoorSE : f.nightDoorSE;
      u.tDoorNEAlt.value = dayDom ? f.nightDoorNE : f.dayDoorNE;
      u.tDoorSEAlt.value = dayDom ? f.nightDoorSE : f.dayDoorSE;
    }
  }

  const doorNEOpen = THREE.MathUtils.clamp(animRefs.doorNEAngle / DOOR_OPEN_RAD, 0.0, 1.0);
  const doorSEOpen = THREE.MathUtils.clamp(-animRefs.doorSEAngle / DOOR_OPEN_RAD, 0.0, 1.0);

  sharedUniforms.uEastA.value     = domF * (1.0 - ef);
  sharedUniforms.uEastB.value     = domF * ef;
  sharedUniforms.uEastAlt.value   = altF * (eAltIdx > 0 ? Math.min(1.0, animRefs.eastOpenAnim / (eAltIdx * 0.25)) : 0.0);
  sharedUniforms.uWestA.value     = domF * (1.0 - wf);
  sharedUniforms.uWestB.value     = domF * wf;
  sharedUniforms.uWestAlt.value   = altF * (wAltIdx > 0 ? Math.min(1.0, animRefs.westOpenAnim / (wAltIdx * 0.25)) : 0.0);
  sharedUniforms.uDoorNE.value    = domF * doorNEOpen;
  sharedUniforms.uDoorSE.value    = domF * doorSEOpen;
  sharedUniforms.uDoorNEAlt.value = altF * doorNEOpen;
  sharedUniforms.uDoorSEAlt.value = altF * doorSEOpen;

  sharedUniforms.uRow1.value  = THREE.MathUtils.lerp(sharedUniforms.uRow1.value,  nav.lights.row1  ? 1.0 : 0.0, kLight);
  sharedUniforms.uRow2.value  = THREE.MathUtils.lerp(sharedUniforms.uRow2.value,  nav.lights.row2  ? 1.0 : 0.0, kLight);
  sharedUniforms.uRow3.value  = THREE.MathUtils.lerp(sharedUniforms.uRow3.value,  nav.lights.row3  ? 1.0 : 0.0, kLight);
  sharedUniforms.uBoard.value = THREE.MathUtils.lerp(sharedUniforms.uBoard.value, nav.lights.board ? 1.0 : 0.0, kLight);

  // Subtle warm sun-filtered fabric translucency proportional to how closed each curtain is during Daytime
  animRefs.westBacklit.value = dF * (1.0 - animRefs.westOpenAnim) * 0.85;
  animRefs.eastBacklit.value = dF * (1.0 - animRefs.eastOpenAnim) * 1.05;

  // Sync Sky Dome, Exterior Trees & Glass with smooth Day/Night factor
  skyUniforms.uDayFactor.value = dF;
  extHemi.intensity = THREE.MathUtils.lerp(0.14, 1.85, dF);
  extHemi.color.setRGB(
    THREE.MathUtils.lerp(0.18, 1.0, dF),
    THREE.MathUtils.lerp(0.26, 0.97, dF),
    THREE.MathUtils.lerp(0.55, 0.92, dF)
  );
  extSun.intensity = THREE.MathUtils.lerp(0.16, 2.45, dF);
  extSun.color.setRGB(
    THREE.MathUtils.lerp(0.45, 1.0, dF),
    THREE.MathUtils.lerp(0.62, 0.94, dF),
    THREE.MathUtils.lerp(1.0,  0.84, dF)
  );
  for (const gm of windowGlassMaterials) {
    gm.opacity = THREE.MathUtils.lerp(0.28, 0.13, dF);
    gm.color.setRGB(
      THREE.MathUtils.lerp(0.12, 0.85, dF),
      THREE.MathUtils.lerp(0.18, 0.92, dF),
      THREE.MathUtils.lerp(0.32, 0.97, dF)
    );
  }
  for (const gm of cabinetGlassMaterials) {
    gm.opacity = THREE.MathUtils.lerp(0.26, 0.20, dF);
  }

  // Camera movement (Auto Pan OR WASD/Arrow walkthrough)
  if (nav.autoMode) {
    nav.autoT = (nav.autoT + dt * 0.022) % 1.0;
    lookAtTarget(AUTO_POS_CURVE.getPointAt(nav.autoT), AUTO_TARGET_CURVE.getPointAt(nav.autoT));
  } else {
    const moveFwd = (nav.keys.has('KeyW') || nav.keys.has('ArrowUp') ? 1 : 0) -
                    (nav.keys.has('KeyS') || nav.keys.has('ArrowDown') ? 1 : 0);
    const moveStrafe = (nav.keys.has('KeyD') || nav.keys.has('ArrowRight') ? 1 : 0) -
                       (nav.keys.has('KeyA') || nav.keys.has('ArrowLeft') ? 1 : 0);
    const moveUp = nav.flyMode
      ? ((nav.keys.has('KeyE') || nav.keys.has('Space') ? 1 : 0) - (nav.keys.has('KeyQ') ? 1 : 0))
      : 0;

    const speed = nav.keys.has('ShiftLeft') || nav.keys.has('ShiftRight') ? 4.4 : 2.35;
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(nav.flyMode ? nav.pitch : 0, nav.yaw, 0, 'YXZ'));
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, nav.yaw, 0, 'YXZ'));

    const desired = new THREE.Vector3();
    desired.addScaledVector(forward, moveFwd);
    desired.addScaledVector(right, moveStrafe);
    if (nav.flyMode) desired.y += moveUp;
    if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(speed);

    nav.velocity.lerp(desired, 1.0 - Math.exp(-dt * 10.5));
    camera.position.addScaledVector(nav.velocity, dt);

    if (!nav.flyMode) {
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, nav.targetEyeY, 1.0 - Math.exp(-dt * 8.0));
    }
    clampCameraPosition();
    camera.rotation.set(nav.pitch, nav.yaw, 0, 'YXZ');
  }

  renderer.render(scene, camera);
  if (!nav.hudHidden) drawMinimap();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
