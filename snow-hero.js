/* ============================================================
   Desktop Snow — сцена первого экрана (Three.js r160)
   • снег с деформацией: симуляция следа в GPU (FBO ping-pong 512×512)
   • курсор: аналитическое пересечение с рельефом (без Raycaster)
   • перспективно-плотная сетка 200×200, InstancedMesh для елей
   • GLB-модели Hyper3D Rodin, низкий лунный свет, дымка на горизонте
   ============================================================ */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const canvas = document.getElementById('snowfield');
if (canvas) init();

function init() {
  const hero = canvas.parentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEBUG = /[?&]debug/.test(location.search);
  const STILL = /[?&]still/.test(location.search);
  const FORCE_HQ = /[?&]hq/.test(location.search);   /* полное качество даже на программном GL (проверка) */

  /* ---------------- детект программного рендерера ---------------- */

  let softGL = false;
  /* мобильный профиль: узкий вьюпорт или тач-экран размером с телефон */
  const isMobile = window.matchMedia('(max-width: 768px)').matches ||
    (('ontouchstart' in window) && window.innerWidth <= 900);
  try {
    const probe = document.createElement('canvas');
    const pctx = probe.getContext('webgl2') || probe.getContext('webgl');
    if (pctx) {
      const ext = pctx.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? String(pctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      softGL = !FORCE_HQ && /swiftshader|llvmpipe|software|basic render/i.test(name);
      const lose = pctx.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch (e) { softGL = false; }

  /* ---------------- рендерер ---------------- */

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: false, powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (isMobile || softGL) ? 1 : 1.25));
  renderer.setClearColor(0x040a14, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  /* PCF (не PCFSoft): только он учитывает shadow.radius в r160 */
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;   /* сцена статична: одна карта на загрузку */

  /* небо: одна функция и для купола, и для воздушной перспективы тумана */
  const SKY = {
    top: new THREE.Color(0x02050c),
    mid: new THREE.Color(0x0a172b),
    bottom: new THREE.Color(0x071120),
    glow: new THREE.Color(0x35597f),
    moon: new THREE.Vector3(0.75, 0.375, -0.516).normalize()
  };
  const v3 = function (c) {
    const a = c.isColor ? [c.r, c.g, c.b] : [c.x, c.y, c.z];
    return 'vec3(' + a.map(function (n) { return n.toFixed(5); }).join(', ') + ')';
  };
  const SKY_GLSL = [
    'vec3 skyAces(vec3 x){ x *= 0.6; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
    'vec3 skyColor(vec3 dr){',
    '  float h = dr.y;',
    '  vec3 c = mix(' + v3(SKY.bottom) + ', ' + v3(SKY.mid) + ', smoothstep(-0.02, 0.18, h));',
    '  c = mix(c, ' + v3(SKY.top) + ', smoothstep(0.14, 0.78, h));',
    /* широкое рассеянное лунное свечение: без диска, только мягкий градиент */
    '  float m = max(dot(dr, ' + v3(SKY.moon) + '), 0.0);',
    '  float g = (pow(m, 3.2) * 0.55 + pow(m, 1.35) * 0.14) * smoothstep(-0.10, 0.16, h);',
    '  c += ' + v3(SKY.glow) + ' * g;',
    /* дымка у горизонта: широкая + узкая полоса, в которой тонут дальние хребты */
    '  c += vec3(0.022, 0.035, 0.052) * smoothstep(0.20, 0.0, abs(h));',
    '  c += vec3(0.012, 0.018, 0.026) * smoothstep(0.07, 0.0, abs(h));',
    '  return pow(skyAces(c * 1.15), vec3(1.0 / 2.2));',
    '}'
  ].join('\n');

  /* туман: экспоненциальный по дистанции, но цвет берётся у неба за фрагментом,
     поэтому дальние горы растворяются в небе, а не темнеют пятном.
     FOG_MUL (define материала) ослабляет туман для собора */
  (function installSkyFog() {
    const C = THREE.ShaderChunk;
    C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogWDir;\n#endif';
    C.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogWDir = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;\n#endif';
    C.fog_pars_fragment = [
      '#ifdef USE_FOG',
      '\tuniform vec3 fogColor;',
      '\tvarying float vFogDepth;',
      '\tvarying vec3 vFogWDir;',
      '\t#ifdef FOG_EXP2',
      '\t\tuniform float fogDensity;',
      '\t#else',
      '\t\tuniform float fogNear;',
      '\t\tuniform float fogFar;',
      '\t#endif',
      SKY_GLSL,
      '#endif'
    ].join('\n');
    C.fog_fragment = [
      '#ifdef USE_FOG',
      '\t#ifdef FOG_EXP2',
      '\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
      '\t#else',
      '\t\tfloat fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
      '\t#endif',
      /* слоистая дымка долины: стелется низко и копится с расстоянием, поэтому
         ближние ели, средний план снега и собор с вершинами разделяются по глубине */
      '\tfloat fogDistV = length( vFogWDir );',
      '\tfloat fogPool = exp( - max( cameraPosition.y + vFogWDir.y, 0.0 ) / 4.5 );',
      '\tfloat fogValley = ( 1.0 - exp( - fogDistV * 0.016 * fogPool ) ) * smoothstep( 25.0, 55.0, fogDistV );',
      '\tfogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - 0.55 * fogValley );',
      '\t#ifdef FOG_MUL',
      '\t\tfogFactor *= FOG_MUL;',
      '\t#endif',
      '\tvec3 fogSky = mix( fogColor, skyColor( normalize( vFogWDir ) ), 0.85 );',
      '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogSky, fogFactor );',
      '#endif'
    ].join('\n');
  })();

  const scene = new THREE.Scene();
  const FOG_DENSITY = 0.0148;
  scene.fog = new THREE.FogExp2(0x0b1626, FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
  const CAM_BASE = new THREE.Vector3(0, 3.0, 9.0);
  const PARALLAX_X = 0.25;
  const PARALLAX_Y = 0.08;
  camera.position.copy(CAM_BASE);
  camera.lookAt(0, 1.15, -14);
  const CAM_QUAT = camera.quaternion.clone();
  /* портретная рамка: отодвигаемся и поднимаем взгляд, чтобы в кадр входили
     собор на скале, края передних елей и открытое поле под текстом */
  const CAM_PORTRAIT = new THREE.Vector3(-7.5, 4.4, 11.5);
  const _pCam = camera.clone();
  _pCam.position.copy(CAM_PORTRAIT);
  _pCam.lookAt(-14.5, 2.6, -38);
  const CAM_QUAT_P = _pCam.quaternion.clone();
  let portraitMix = 0, portraitTarget = 0;

  /* ---------------- сглаживание ----------------
     Прямой проход в экранный буфер: нативное MSAA из контекста (antialias: true).
     Композер и FXAA убраны — они стоили лишний полноэкранный RT и проход. */
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  let sceneFrames = 0;   // debug counter includes one-time/resize/manual draws
  function renderFrame() {
    renderer.render(scene, camera);
    if (DEBUG) sceneFrames++;
  }

  /* низкий скользящий лунный свет: жёсткий контровой ключ сбоку-сзади */
  const MOON_DIR = new THREE.Vector3(-34, 15, -18).normalize();
  const moonLight = new THREE.DirectionalLight(0xd8ebff, 2.8);
  /* плотная теневая камера 60×46 м (≈34 текселя/м); центр сдвинут на видимую
     долину: ближний снег, ели-рамки, утёс и средний план в ней целиком */
  const SHADOW_CENTER = new THREE.Vector3(10.3, 0, -23.2);
  moonLight.target.position.copy(SHADOW_CENTER);
  moonLight.position.copy(SHADOW_CENTER).addScaledVector(MOON_DIR, 75);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 130;
  moonLight.shadow.camera.left = -30;
  moonLight.shadow.camera.right = 30;
  moonLight.shadow.camera.top = 24;
  moonLight.shadow.camera.bottom = -22;
  moonLight.shadow.camera.updateProjectionMatrix();
  moonLight.shadow.bias = -0.0003;
  moonLight.shadow.normalBias = 0.015;
  moonLight.shadow.radius = 2.5;
  /* статичная карта теней: 6.6 млн треугольников не перерисовываются в неё каждый кадр */
  moonLight.shadow.autoUpdate = false;
  scene.add(moonLight);
  scene.add(moonLight.target);
  // The light and target never move. Keep their baked transforms in world
  // space while the camera and spruce branches animate.
  for (const object of [moonLight, moonLight.target]) {
    object.updateMatrixWorld(true);
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
  }
  function refreshShadows() {
    renderer.shadowMap.needsUpdate = true;
    moonLight.shadow.needsUpdate = true;
  }
  /* небесная подсветка убрана до минимума: тени должны быть глубокими */
  const hemi = new THREE.HemisphereLight(0x264673, 0x040811, 0.15);
  scene.add(hemi);
  /* слабый заполняющий: только чтобы теневые стороны не были абсолютно чёрными */
  const fill = new THREE.DirectionalLight(0x9cc0e4, 0.5);
  fill.position.set(16, 9, 24);   /* мягкий фронтальный подъём теней */
  scene.add(fill);

  const pointer = { x: 0, y: 0 };
  let time = 0;
  /* панель героя: метель (0..1, плавно к цели) и таймер сброса следов */
  const fx = { blizz: 0, blizzTarget: 0, clearT: 0 };

  /* ---------------- утилиты ---------------- */

  function rand(seed) {
    let s = seed;
    return function () {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }

  function radialTex(size, stops) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (st) { grad.addColorStop(st[0], st[1]); });
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /* ---------------- рельеф: крупные барханы, без мелкой ряби ---------------- */

  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    function h(ix, iy) {
      let n = (ix * 374761393 + iy * 668265263) | 0;
      n = (n ^ (n >> 13)) | 0;
      n = (n * 1274126177) | 0;
      return (((n ^ (n >> 16)) >>> 0) / 4294967296);
    }
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    const ab = a + (b - a) * u;
    return ab + ((c + (d - c) * u) - ab) * v;
  }

  /* мягкие округлые сугробы: две изотропные октавы + слабый warp */
  function terrainHeight(x, z) {
    const wx = x + (vnoise(x * 0.033 + 3.1, z * 0.033 - 1.7) - 0.5) * 11.0;
    const wz = z + (vnoise(x * 0.030 - 2.3, z * 0.030 + 4.9) - 0.5) * 11.0;
    let h = 0;
    h += (vnoise(wx * 0.050 + 11.0, wz * 0.050 - 3.0) - 0.5) * 3.05;
    h += (vnoise(wx * 0.112 - 5.0, wz * 0.112 + 7.0) - 0.5) * 0.95;
    /* долина: плавный подъём к боковым краям кадра + мягкие холмы вдали */
    const ex = Math.max(0, Math.abs(x) - 15);
    h += Math.min(10.0, Math.pow(ex / 26, 1.55) * 13.0);
    const far = Math.max(0, Math.min(1, (-42 - z) / 38));
    h += far * far * (2.6 + vnoise(x * 0.05 + 7.0, 3.0) * 1.6);
    return h;
  }

  /* ---------------- геометрия поля: плотность у камеры ---------------- */

  const NEAR_Z = 7.0, FAR_Z = -74.0;
  const FIELD_W = 150;
  const SEG_X = 200, SEG_Z = 200;
  /* столбцы сгущены к центру долины (там рисует курсор): ~0.12 м у центра против
     0.63 м при равномерной сетке, к боковым склонам ~1 м. uv.x = x / FIELD_W + 0.5 */
  const GRID_A = 0.3;
  function gridX(u) {
    const s = u * 2 - 1;
    return 0.5 * FIELD_W * (GRID_A * s + (1 - GRID_A) * s * s * s);
  }

  const snowGeo = (function buildGrid() {
    const cols = SEG_X + 1, rows = SEG_Z + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uvs = new Float32Array(cols * rows * 2);
    const idx = new Uint32Array(SEG_X * SEG_Z * 6);
    let k = 0;

    for (let r = 0; r < rows; r++) {
      const vES = r / SEG_Z;
      const t = Math.pow(vES, 1.85);            /* линейная доля по z */
      const z = NEAR_Z + (FAR_Z - NEAR_Z) * t;
      for (let c = 0; c < cols; c++) {
        const x = gridX(c / SEG_X);
        const i = (r * cols + c);
        pos[i * 3] = x;
        pos[i * 3 + 1] = terrainHeight(x, z);
        pos[i * 3 + 2] = z;
        uvs[i * 2] = x / FIELD_W + 0.5;
        uvs[i * 2 + 1] = t;
      }
    }
    for (let r = 0; r < SEG_Z; r++) {
      for (let c = 0; c < SEG_X; c++) {
        const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
        idx[k++] = a; idx[k++] = b; idx[k++] = d;
        idx[k++] = b; idx[k++] = e; idx[k++] = d;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  })();

  /* ---------------- симуляция следа на GPU (ping-pong) ---------------- */

  const SIM = (softGL || isMobile) ? 512 : 1024;   /* телефон: 512×512 хватает, экономит память */
  let simOK = true;
  let rtA = null, rtB = null;
  /* float-таргет убирает ступеньки квантования; если драйвер не умеет — HalfFloat */
  const canFloatRT = !!(renderer.capabilities && renderer.capabilities.isWebGL2 &&
    renderer.extensions && renderer.extensions.has('EXT_color_buffer_float'));
  const RT_TYPE = THREE.HalfFloatType;   /* WebGL2 без OES_texture_float_linear даёт Nearest — берём half + linear */
  try {
    const opts = {
      type: RT_TYPE,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false
    };
    rtA = new THREE.WebGLRenderTarget(SIM, SIM, opts);
    rtB = new THREE.WebGLRenderTarget(SIM, SIM, opts);
    // Render-target data stores metres, not the scene's blue clear color.
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(rtA);
    renderer.clear();
    renderer.setRenderTarget(rtB);
    renderer.clear();
  } catch (e) {
    simOK = false;
  } finally {
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x040a14, 1);
  }

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /* Одна капсула связывает предыдущую и текущую позицию курсора за кадр. */
  const SEG_MAX = 1;
  const segBuf = [];
  for (let i = 0; i < SEG_MAX; i++) segBuf.push(new THREE.Vector4());
  const CRATER_R = 1.65;   /* м: в ~3.7 раза шире следа */
  const simMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    defines: { SEG_MAX: SEG_MAX },
    uniforms: {
      uPrev: { value: null },
      uSeg: { value: segBuf },
      uSegCount: { value: 0 },
      uCrater: { value: new THREE.Vector4(0, 0, 0, 0) },   /* xy: uv, z: активен, w: сила */
      uRadius: { value: 0.0056 },
      uDepth: { value: 0.30 },
      uRim: { value: 0.075 },
      uCraterR: { value: CRATER_R / (NEAR_Z - FAR_Z) },
      uCraterDepth: { value: 0.90 },
      uCraterLip: { value: 0.20 },
      /* заполнение: экспонента + постоянная скорость; борозда 0.30 м уходит за ~7.9 с,
         воронка 0.22 м — за ~6.8 с, равномерно, без «провала» в первую секунду */
      uFillTau: { value: 4.5 },
      uFillRate: { value: 0.014 },
      uDiff: { value: 0.04 },
      uDt: { value: 0.016 },
      uTexel: { value: 1 / SIM },
      uClear: { value: 0 },
      uAspect: { value: FIELD_W / (NEAR_Z - FAR_Z) }
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform sampler2D uPrev;',
      'uniform vec4 uSeg[SEG_MAX]; uniform int uSegCount; uniform vec4 uCrater;',
      'uniform float uRadius; uniform float uDepth; uniform float uRim;',
      'uniform float uCraterR; uniform float uCraterDepth; uniform float uCraterLip;',
      'uniform float uFillTau; uniform float uFillRate;',
      'uniform float uDiff; uniform float uDt; uniform float uAspect;',
      'uniform float uTexel; uniform float uClear;',
      'varying vec2 vUv;',
      /* расстояние до отрезка в координатах (u, v*aspect) */
      'float segDist(vec2 p, vec2 a, vec2 b) {',
      '  vec2 pa = p - a, ba = b - a;',
      '  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);',
      '  return length(pa - ba * h);',
      '}',
      'void main(){',
      '  float h = texture2D(uPrev, vUv).r;',
      '  vec2 tx = vec2(uTexel);',
      '  float gL = texture2D(uPrev, vUv + vec2(-tx.x, 0.0)).r;',
      '  float gR = texture2D(uPrev, vUv + vec2(tx.x, 0.0)).r;',
      '  float gD = texture2D(uPrev, vUv + vec2(0.0, -tx.y)).r;',
      '  float gU = texture2D(uPrev, vUv + vec2(0.0, tx.y)).r;',
      '  float gLD = texture2D(uPrev, vUv + vec2(-tx.x, -tx.y)).r;',
      '  float gRD = texture2D(uPrev, vUv + vec2(tx.x, -tx.y)).r;',
      '  float gLU = texture2D(uPrev, vUv + vec2(-tx.x, tx.y)).r;',
      '  float gRU = texture2D(uPrev, vUv + vec2(tx.x, tx.y)).r;',
      '  float lap = (gR + gL + gU + gD) * 0.25 - h;',
      /* каждый кадр, независимо от мыши: диффузия + заполнение к нулю
         d|h|/dt = -|h|/tau - rate (решение в замкнутом виде, не зависит от FPS) */
      '  h += lap * min(0.9, (uDiff + uClear * 0.6) * uDt * 60.0);',
      '  float gauss = (h * 4.0 + (gL + gR + gD + gU) * 2.0 + (gLD + gRD + gLU + gRU)) / 16.0;',
      '  h = mix(h, gauss, 0.18);',
      '  float c = uFillRate * uFillTau;',
      '  float a = max(0.0, (abs(h) + c) * exp(-uDt / uFillTau) - c);',
      '  a *= exp(-uDt * uClear * 3.0);',
      '  h = a < 0.0004 ? 0.0 : sign(h) * a;',
      '  vec2 p = vec2(vUv.x * uAspect, vUv.y);',
      '  float bmask = step(0.0039, vUv.x) * step(0.0039, vUv.y) * step(vUv.x, 0.9961) * step(vUv.y, 0.9961);',
      /* штамп меняет снег только под кистью: вне неё h не трогаем
         (раньше min(h, -0) и подъём к валику стирали старые следы по всему полю) */
      '  if (uSegCount > 0) {',
      '    float dm = 1e9;',
      '    for (int i = 0; i < SEG_MAX; i++) {',
      '      if (i >= uSegCount) break;',
      '      dm = min(dm, segDist(p, uSeg[i].xy * vec2(uAspect, 1.0), uSeg[i].zw * vec2(uAspect, 1.0)));',
      '    }',
      '    float d = dm / uRadius;',
      /* вдавленная середина: гаусс с плавным хвостом */
      '    float carve = -uDepth * exp(-d * d * 1.35) * (1.0 - smoothstep(1.3, 2.3, d));',
      '    h = mix(h, min(h, carve), smoothstep(0.002, 0.03, -carve) * bmask);',
      /* выдавленный рыхлый валик по обе стороны; частично засыпает старые мелкие борозды */
      '    float rimS = exp(-pow((d - 1.6) / 0.45, 2.0)) * smoothstep(0.9, 1.5, d) * bmask;',
      '    h = mix(h, max(h, uRim * rimS), rimS * smoothstep(-0.06, 0.0, h));',
      '  }',
      /* клик: круглая чаша с мягким бортиком */
      '  if (uCrater.z > 0.5) {',
      '    float d = length(p - uCrater.xy * vec2(uAspect, 1.0)) / uCraterR;',
      '    float q = max(0.0, 1.0 - d * d);',
      '    float bowl = -uCraterDepth * uCrater.w * q * q;',
      '    h = mix(h, min(h, bowl), smoothstep(0.002, 0.02, -bowl) * bmask);',
      /* бортик шире текселя карты (0.15 м по x), иначе он теряется между отсчётами */
      '    float lipS = exp(-pow((d - 1.18) / 0.34, 2.0)) * smoothstep(0.75, 1.05, d) * bmask;',
      '    h = mix(h, max(h, uCraterLip * uCrater.w * lipS), lipS * smoothstep(-0.06, 0.0, h));',
      '  }',
      '  gl_FragColor = vec4(h, 0.0, 0.0, 1.0);',
      '}'
    ].join('\n')
  });
  const simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), simMat);
  simQuad.frustumCulled = false;
  simScene.add(simQuad);

  let simRead = rtA, simWrite = rtB;
  simMat.uniforms.uPrev.value = simRead.texture;

  /* ---------------- снег ---------------- */

  /* снег: MeshStandardMaterial + собственные инъекции (рельеф, нормали следа,
     микрорельеф кристаллов, искры) — так работают реальные тени и PBR */
  const snowUniforms = {
    uHm: { value: null },
    uAmp: { value: 1.0 },
    uNear: { value: NEAR_Z },
    uFar: { value: FAR_Z },
    uFieldW: { value: FIELD_W },
    uSimTexel: { value: 1 / SIM },
    uLightDir: { value: MOON_DIR },
    uGlint: { value: new THREE.Color(0xdfeeff) },
    /* позёмка по поверхности: накопленный снос ветром (м) и сила; тёплый отсвет окон */
    uDriftOff: { value: 0 },
    uDrift: { value: 1 },
    uWarmPos: { value: new THREE.Vector3(0, -999, 0) },
    uWarm: { value: 0 }
  };

  const snowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xa8bdd4),
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.8,
    dithering: true
  });

  const SNOW_NOISE = [
    'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float vn(vec2 p){',
    '  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float a = h21(i), b = h21(i + vec2(1.0, 0.0));',
    '  float c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}'
  ].join('\n');

  snowMat.onBeforeCompile = function (shader) {
    Object.assign(shader.uniforms, snowUniforms);

    shader.vertexShader = [
      'uniform sampler2D uHm;',
      'uniform float uAmp;',
      'varying vec2 vHmUv;',
      'varying float vDef;',
      'varying vec3 vWPos;',
      'varying vec3 vWNrm;'
    ].join('\n') + '\n' + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      [
        'vec3 objectNormal = vec3( normal );',
        'vWNrm = normalize( mat3( modelMatrix ) * objectNormal );'
      ].join('\n')
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      [
        'vec3 transformed = vec3( position );',
        'vHmUv = uv;',
        // The height-map target uses LinearFilter: this is one bilinear fetch.
        'float hDef = clamp(texture2D( uHm, uv ).r, -0.85, 0.85);',
        'vDef = hDef;',
        'float edgeMask = smoothstep(0.05, 0.18, uv.x) * (1.0 - smoothstep(0.82, 0.95, uv.x)) * smoothstep(0.0, 0.015, uv.y) * (1.0 - smoothstep(0.82, 0.95, uv.y));',
        'transformed.y += hDef * uAmp * edgeMask;',
        'vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'
      ].join('\n')
    );

    shader.fragmentShader = [
      'uniform sampler2D uHm;',
      'uniform float uNear; uniform float uFar; uniform float uFieldW; uniform float uSimTexel;',
      'uniform vec3 uLightDir; uniform vec3 uGlint;',
      'uniform float uDriftOff; uniform float uDrift; uniform vec3 uWarmPos; uniform float uWarm;',
      'varying vec2 vHmUv; varying float vDef; varying vec3 vWPos; varying vec3 vWNrm;',
      'float gMoonVis = 1.0;',                 /* видимость луны (тень) из цикла освещения */
      'vec3 gSnowNW = vec3(0.0, 1.0, 0.0);',   /* мировая нормаль снега с вмятинами */
      'float gHmC = 0.0;',                     /* высота следа во фрагменте (м, < 0 — борозда) */
      'float gHmLap = 0.0;',                   /* вогнутость: > 0 на дне борозды */
      SNOW_NOISE
    ].join('\n') + '\n' + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      [
        '#include <normal_fragment_begin>',
        '{',
        /* 9 выборок на радиусе 1.75 текселя, ядро Собеля: сглаживание поперёк
           (1-2-1) и центральная разность вдоль — без ступенек текселей */
        '  float tr = 3.0 * uSimTexel;',
        '  float hC = texture2D(uHm, vHmUv).r;',
        '  float hL = texture2D(uHm, vHmUv + vec2(-tr, 0.0)).r, hR = texture2D(uHm, vHmUv + vec2(tr, 0.0)).r;',
        '  float hD = texture2D(uHm, vHmUv + vec2(0.0, -tr)).r, hU = texture2D(uHm, vHmUv + vec2(0.0, tr)).r;',
        '  float hLD = texture2D(uHm, vHmUv + vec2(-tr, -tr)).r, hRD = texture2D(uHm, vHmUv + vec2(tr, -tr)).r;',
        '  float hLU = texture2D(uHm, vHmUv + vec2(-tr, tr)).r, hRU = texture2D(uHm, vHmUv + vec2(tr, tr)).r;',
        '  float gx = ((hRD + 2.0 * hR + hRU) - (hLD + 2.0 * hL + hLU)) / 8.0;',
        '  float gz = ((hLU + 2.0 * hU + hRU) - (hLD + 2.0 * hD + hRD)) / 8.0;',
        '  float edgeMask = smoothstep(0.05, 0.18, vHmUv.x) * (1.0 - smoothstep(0.82, 0.95, vHmUv.x)) * smoothstep(0.0, 0.015, vHmUv.y) * (1.0 - smoothstep(0.82, 0.95, vHmUv.y));',
        /* dh/dx = gx / (tr * W); v растёт к дальнему краю (z убывает), отсюда знак по z */
        '  vec3 nW = normalize(vWNrm + vec3(-gx / (tr * uFieldW), 0.0, gz / (tr * (uNear - uFar))) * 0.95 * edgeMask);',
        '  gHmC = hC * edgeMask;',
        '  gHmLap = ((hL + hR + hU + hD) * 0.25 - hC) * edgeMask;',
        '  float inGroove = smoothstep(0.01, 0.20, -gHmC);',
        '  float onRim = smoothstep(0.012, 0.06, gHmC);',
        /* кристаллический микрорельеф, две октавы; в утрамбованной борозде глаже,
           на рыхлом валике пушистее; гаснет там, где октава мельче пикселя */
        '  float micro = mix(1.0, 0.45, inGroove) * (1.0 + 0.8 * onRim);',
        '  vec2 mp = vWPos.xz * 26.0;',
        '  float fw = max(fwidth(mp.x), fwidth(mp.y));',
        '  vec2 gq = vec2(vn(mp) - 0.5, vn(mp + 19.7) - 0.5) * (1.0 - smoothstep(0.16, 0.62, fw));',
        '  vec2 mp2 = vWPos.xz * 71.0;',
        '  float fw2 = max(fwidth(mp2.x), fwidth(mp2.y));',
        '  gq += vec2(vn(mp2 + 7.3) - 0.5, vn(mp2 + 41.1) - 0.5) * 0.55 * (1.0 - smoothstep(0.16, 0.62, fw2));',
        '  nW = normalize(nW + vec3(gq.x, 0.0, gq.y) * 0.06 * micro);',
        '  gSnowNW = nW;',
        '  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);',
        '}'
      ].join('\n')
    );

    /* видимость луны: тот же getShadow, что гасит directLight, — без второй выборки */
    const DIR_SHADOW = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      THREE.ShaderChunk.lights_fragment_begin.replace(DIR_SHADOW,
        '{ float shMoon = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0; float ndlMoon = max(dot(normal, directLight.direction), 0.0); shMoon = mix(1.0, shMoon, smoothstep(0.02, 0.18, ndlMoon)); directLight.color *= shMoon; gMoonVis = min(gMoonVis, shMoon); }')
    );

    /* тени елей и следы курсора: насыщенный холодный синий вместо чёрных провалов */
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      [
        '{',
        /* тени: глубокий индиго вместо серо-чёрного; освещённый луной снег — бледно-голубой */
        '  float shade = 1.0 - gMoonVis;',
        '  outgoingLight += diffuseColor.rgb * vec3(0.007, 0.008, 0.026) * shade;',
        '  outgoingLight *= mix(vec3(1.0), vec3(0.82, 0.84, 1.06), shade * 0.85);',
        '  vec3 Vw = normalize(cameraPosition - vWPos);',
        '  vec3 Lw = normalize(uLightDir);',
        /* след: AO на дне утрамбованной борозды (глубина + вогнутость) в сине-индиговом тоне */
        '  float inGr = smoothstep(0.01, 0.24, -gHmC);',
        '  float concav = clamp(gHmLap * 16.0, 0.0, 1.0);',
        '  outgoingLight *= (1.0 - 0.30 * inGr - 0.22 * concav) * mix(vec3(1.0), vec3(0.76, 0.80, 1.08), inGr);',
        /* выдавленный валик: чуть светлее и с лунным бликом на гребне */
        '  float onRim = smoothstep(0.010, 0.055, gHmC);',
        '  float rimLit = max(dot(gSnowNW, Lw), 0.0) * gMoonVis;',
        '  float rimSheen = pow(max(dot(reflect(-Lw, gSnowNW), Vw), 0.0), 6.0);',
        '  outgoingLight *= 1.0 + 0.10 * onRim;',
        '  outgoingLight += vec3(0.62, 0.72, 0.92) * onRim * rimLit * (0.035 + 0.10 * rimSheen);',
        /* гребни сугробов: тонкий холодный контровой блик там, где склон смотрит на луну
           под скользящим взглядом (только ближний и средний план) */
        '  float dcamR = length(cameraPosition - vWPos);',
        '  float slope = smoothstep(0.03, 0.14, 1.0 - gSnowNW.y);',
        '  float fres = pow(1.0 - clamp(dot(gSnowNW, Vw), 0.0, 1.0), 3.0);',
        '  float crest = slope * fres * rimLit * (1.0 - smoothstep(18.0, 45.0, dcamR));',
        '  outgoingLight += vec3(0.58, 0.70, 0.95) * crest * 0.10;',
        /* позёмка: вытянутые по ветру полосы снежной пыли скользят по насту,
           ловят луну и (у собора) тёплый свет окон */
        '  float dcamS = length(cameraPosition - vWPos);',
        '  vec2 sp = vec2(vWPos.x * 0.32 - uDriftOff * 0.32, vWPos.z * 1.9);',
        /* у скользящего взгляда полоса уже пикселя — гасим по экранной частоте, иначе муар */
        '  float stAA = 1.0 - smoothstep(0.12, 0.35, max(fwidth(sp.y), fwidth(sp.x) * 3.0));',
        '  float st = vn(sp) * 0.65 + vn(sp * 2.3 + 11.0) * 0.35;',
        '  st = smoothstep(0.55, 0.95, st) * stAA * smoothstep(4.0, 9.0, dcamS) * (1.0 - smoothstep(20.0, 38.0, dcamS));',
        '  vec3 wv = vWPos - uWarmPos;',
        '  float warmW = uWarm * exp(-dot(wv.xz, wv.xz) / 98.0);',
        '  vec3 stCol = vec3(0.55, 0.66, 0.80) * (0.35 + 0.65 * gMoonVis) + vec3(1.0, 0.55, 0.24) * warmW;',
        '  outgoingLight += stCol * st * uDrift * 0.035;',
        '}',
        '#include <opaque_fragment>'
      ].join('\n')
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      [
        '#include <dithering_fragment>',
        /* кристаллы: у каждой ячейки ~1.7 см своя «грань»; вспышка зависит от
           направления взгляда, поэтому искры мерцают при параллаксе камеры */
        '{',
        '  vec3 Vw = normalize(cameraPosition - vWPos);',
        '  vec3 Lw = normalize(uLightDir);',
        '  vec2 gp = vWPos.xz * 60.0;',
        '  vec2 gc = floor(gp);',
        '  float r1 = h21(gc), r2 = h21(gc + 17.31), r3 = h21(gc + 41.73);',
        '  vec2 jit = vec2(h21(gc + 3.1), h21(gc + 7.9)) * 0.6 + 0.2;',
        '  float pt = smoothstep(0.26, 0.05, length(gp - gc - jit));',
        '  vec3 fac = normalize(vec3(r1 - 0.5, 1.0, r2 - 0.5));',
        '  float ph = fract(r3 * 23.0 + dot(Vw, fac) * 9.0 + dot(Lw, fac) * 3.0);',
        '  float flash = smoothstep(0.93, 1.0, ph) * step(0.5, r3);',
        '  float spec = pow(max(dot(reflect(-Lw, gSnowNW), Vw), 0.0), 24.0);',
        '  float dcam = length(cameraPosition - vWPos);',
        '  float nearF = 1.0 - smoothstep(5.0, 26.0, dcam);',
        '  float aa = 1.0 - smoothstep(0.30, 0.85, max(fwidth(gp.x), fwidth(gp.y)));',
        '  float glint = pt * flash * nearF * aa * (0.25 + 0.75 * gMoonVis) * (0.7 + spec * 3.0);',
        '  gl_FragColor.rgb += uGlint * glint * 1.15;',
        '}'
      ].join('\n')
    );
  };
  snowMat.customProgramCacheKey = function () { return 'snow-standard-v4'; };

  snowUniforms.uHm.value = simRead.texture;

  const snow = new THREE.Mesh(snowGeo, snowMat);
  snow.frustumCulled = false;
  snow.receiveShadow = true;
  scene.add(snow);

  /* ---------------- небо, луна, звёзды ---------------- */

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(240, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        SKY_GLSL,
        'varying vec3 vPos;',
        'void main(){ gl_FragColor = vec4(skyColor(normalize(vPos)), 1.0); }'
      ].join('\n')
    })
  );
  sky.frustumCulled = false;
  scene.add(sky);

  /* общее время сцены для мерцания звёзд и позёмки */
  const uSceneTime = { value: 0 };
  /* половина высоты буфера в пикселях: тот же масштаб размера точек, что у PointsMaterial */
  const uHalfH = { value: 450 };

  (function stars() {
    const N = 360;
    const p = new Float32Array(N * 3);
    const ph = new Float32Array(N * 3);   /* фаза, скорость мерцания, яркость */
    const rnd = rand(717);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 150 + rnd() * 60;
      p[i * 3] = Math.cos(a) * r;
      p[i * 3 + 1] = 26 + rnd() * 96;
      p[i * 3 + 2] = Math.sin(a) * r - 30;
      ph[i * 3] = rnd() * Math.PI * 2;
      ph[i * 3 + 1] = 0.6 + rnd() * 2.2;
      ph[i * 3 + 2] = 0.7 + rnd() * 0.3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aTw', new THREE.BufferAttribute(ph, 3));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: uSceneTime, uHalfH: uHalfH, uColor: { value: new THREE.Color(0xbfd6ef) } },
      vertexShader: [
        'attribute vec3 aTw;',
        'uniform float uTime; uniform float uHalfH;',
        'varying float vA;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = 0.85 * uHalfH / max(1.0, -mv.z);',
        /* сцинтилляция: две несоизмеримые частоты, у горизонта сильнее (толще атмосфера) */
        '  float lowSky = 1.0 - smoothstep(30.0, 90.0, position.y);',
        '  float tw = sin(uTime * aTw.y + aTw.x) * sin(uTime * aTw.y * 0.37 + aTw.x * 1.7);',
        '  vA = 0.42 * aTw.z * (1.0 + tw * mix(0.22, 0.40, lowSky));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'varying float vA;',
        'void main(){',
        '  float a = clamp(1.0 - 2.0 * length(gl_PointCoord - 0.5), 0.0, 1.0) * vA;',
        '  gl_FragColor = vec4(uColor, a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    }));
    pts.frustumCulled = false;
    scene.add(pts);
  })();

  /* перистые облака: тонкое ночное свечение в верхней правой части неба */
  (function cirrus() {
    const tex = radialTex(256, [
      [0, 'rgba(64, 96, 146, 0.55)'],
      [0.5, 'rgba(44, 70, 112, 0.22)'],
      [1, 'rgba(30, 50, 80, 0)']
    ]);
    const spots = [
      { x: 62, y: 62, z: -190, sx: 230, sy: 74, o: 0.26 },
      { x: 104, y: 82, z: -200, sx: 180, sy: 52, o: 0.18 },
      { x: 18, y: 88, z: -210, sx: 210, sy: 46, o: 0.12 }
    ];
    spots.forEach(function (sp) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        opacity: sp.o, fog: false
      }));
      s.scale.set(sp.sx, sp.sy, 1);
      s.position.set(sp.x, sp.y, sp.z);
      scene.add(s);
    });
  })();

  /* приземная дымка: слой над дальним краем поля и у подножия гор */
  function mistLayer(zPos, yPos, w, hExtra, opacity, colorHex) {
    const geo = new THREE.PlaneGeometry(w, 1, 1, 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: opacity }
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;',
        'void main(){',
        '  float a = smoothstep(0.0, 0.62, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));',
        '  a *= uOpacity;',
        '  gl_FragColor = vec4(pow(max(uColor, 0.0), vec3(1.0 / 2.2)), a);',
        '}'
      ].join('\n')
    });
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(1, hExtra, 1);
    m.position.set(0, yPos, zPos);
    scene.add(m);
    return m;
  }
  mistLayer(-44, 1.2, 260, 8.0, 0.55, 0x0e1c2e);
  mistLayer(-56, 1.8, 300, 10.5, 0.5, 0x0e1c2e);
  mistLayer(-68, 2.4, 340, 13.0, 0.45, 0x0d1a2a);

  /* ---------------- GLB-модели ---------------- */

  const models = { loaded: 0, failed: [], trees: 0, instances: 0 };
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://unpkg.com/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  /* плавные нормали: усредняем по совпадающим позициям (Rodin отдаёт фасетку) */
  function smoothNormals(geo) {
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    if (!pos) return geo;
    if (!nrm) { geo.computeVertexNormals(); return geo; }
    const keyOf = function (i) {
      return Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000);
    };
    const buckets = new Map();
    for (let i = 0; i < pos.count; i++) {
      const k = keyOf(i);
      let arr = buckets.get(k);
      if (!arr) { arr = []; buckets.set(k, arr); }
      arr.push(i);
    }
    const out = new Float32Array(pos.count * 3);
    buckets.forEach(function (list) {
      let x = 0, y = 0, z = 0;
      for (let j = 0; j < list.length; j++) {
        const i = list[j];
        x += nrm.getX(i); y += nrm.getY(i); z += nrm.getZ(i);
      }
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      x /= l; y /= l; z /= l;
      for (let j = 0; j < list.length; j++) {
        const i = list[j];
        out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
      }
    });
    geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
    return geo;
  }

  function bumpAnisoTex(tex) {
    if (tex && tex.isTexture && tex.anisotropy !== maxAniso) {
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
    }
  }

  function dimMaterials(root, tint, opts) {
    const o = opts || {};
    root.traverse(function (o2) {
      if (!o2.isMesh) return;
      if (o2.geometry && o.keepNormals !== true) smoothNormals(o2.geometry);
      const mats = Array.isArray(o2.material) ? o2.material : [o2.material];
      mats.forEach(function (m) {
        if (!m) return;
        bumpAnisoTex(m.map); bumpAnisoTex(m.normalMap); bumpAnisoTex(m.roughnessMap);
        bumpAnisoTex(m.metalnessMap); bumpAnisoTex(m.aoMap); bumpAnisoTex(m.emissiveMap);
        if ('flatShading' in m) m.flatShading = false;
        if (m.color) m.color.multiplyScalar(0.92);
        if ('roughness' in m) m.roughness = (o.roughness != null ? o.roughness : 0.85);
        if ('metalness' in m) { m.metalness = 0.03; m.metalnessMap = null; }
        if (m.emissive && m.emissive.getHex() !== 0 && o.keepEmissive !== true) m.emissive.setHex(0x000000);
        if ('envMapIntensity' in m) m.envMapIntensity = (o.env != null ? o.env : 0.25);
        m.fog = true;
        m.needsUpdate = true;
      });
      o2.castShadow = true;
      o2.receiveShadow = true;
    });
    return root;
  }

  function boxOf(root) {
    const b = new THREE.Box3().setFromObject(root);
    const s = new THREE.Vector3();
    b.getSize(s);
    return { box: b, size: s };
  }

  /* контактная тень: мягкое холодно-синее пятно под объектом (реальная тень есть,
     пятно только «сажает» ствол в снег) */
  const contactTex = radialTex(128, [
    [0, 'rgba(6, 14, 30, 0.55)'],
    [0.55, 'rgba(6, 14, 30, 0.22)'],
    [1, 'rgba(6, 14, 30, 0)']
  ]);
  const contactGeo = new THREE.PlaneGeometry(1, 1);
  const SHADOW_DIR_X = -MOON_DIR.x, SHADOW_DIR_Z = -MOON_DIR.z;
  const SHADOW_LEN = Math.hypot(SHADOW_DIR_X, SHADOW_DIR_Z) || 1;
  const SHADOW_ANGLE = Math.atan2(SHADOW_DIR_X / SHADOW_LEN, SHADOW_DIR_Z / SHADOW_LEN);

  function contactShadow(x, z, size, op, stretch) {
    const st = stretch || 2.6;
    const m = new THREE.Mesh(contactGeo, new THREE.MeshBasicMaterial({
      map: contactTex, transparent: true, depthWrite: false, opacity: op, color: 0xffffff
    }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -SHADOW_ANGLE;
    m.position.set(x + (SHADOW_DIR_X / SHADOW_LEN) * size * 0.22, terrainHeight(x, z) + 0.07,
                   z + (SHADOW_DIR_Z / SHADOW_LEN) * size * 0.22);
    m.scale.set(size * 0.85, size * st, 1);
    scene.add(m);
  }

  /* ---------- ели: жёсткие пружинящие лапы (vertex) и сбитый снег (fragment) ----------
     Касание поворачивает ярус кроны вокруг вертикальной оси ствола (yaw) с лёгким
     наклоном кончиков (pitch). Поворот сохраняет расстояния внутри лапы, поэтому
     ветка качается как упругая древесина, а не тянется «желе». Угол растёт от ствола
     к кончику по реальному радиусу модели (uTreeMaxR) и спадает по высоте от яруса
     касания. Слоты смешиваются нормированным soft-max: угол не больше самого
     сильного слота и не больше BRANCH_YAW (никакого += наложения). */

  const BRANCH_N = 12, CLEAR_N = 20;
  const BRANCH_LIFE = 0.9;     /* exp(-6.2 * 0.9) ≈ 0.4 % */
  const BRANCH_YAW = 0.085;    /* рад: предел поворота яруса вокруг ствола */
  const BRANCH_PITCH = 0.05;   /* рад: предел наклона кончиков */
  const BRANCH_TIER = 1.5;     /* м: вертикальный охват касания (полный вес в пределах 0.45 м) */
  const CLEAR_R = 1.2;
  const CLEAR_ON = 0.15, CLEAR_HOLD = 2.5, CLEAR_BACK = 3.5;

  const uBranchPosArr = [], uBranchDirArr = [], uBranchTreeArr = [], uSnowClearArr = [];
  for (let i = 0; i < BRANCH_N; i++) {
    uBranchPosArr.push(new THREE.Vector4(0, -999, 0, 0));   /* xyz: точка касания, w: пружина со знаком */
    uBranchDirArr.push(new THREE.Vector4(0, 0, 0, 0));      /* x: доля yaw, y: доля pitch, w: огибающая (вес) */
    uBranchTreeArr.push(new THREE.Vector4(0, 0, 0, 0));     /* xy: ось ствола задетой ели (мир) */
  }
  for (let i = 0; i < CLEAR_N; i++) uSnowClearArr.push(new THREE.Vector4(0, -999, 0, 0));
  const branchUniforms = {
    uBranchPos: { value: uBranchPosArr },
    uBranchDir: { value: uBranchDirArr },
    uBranchTree: { value: uBranchTreeArr },
    uSnowClear: { value: uSnowClearArr },
    uBranchCount: { value: 0 },
    uClearCount: { value: 0 }
  };

  const PINE_VERT_PARS = [
    '#define BRANCH_N ' + BRANCH_N,
    '#define BRANCH_YAW ' + BRANCH_YAW.toFixed(4),
    '#define BRANCH_PITCH ' + BRANCH_PITCH.toFixed(4),
    '#define BRANCH_TIER ' + BRANCH_TIER.toFixed(3),
    'uniform vec4 uBranchPos[BRANCH_N];',
    'uniform vec4 uBranchDir[BRANCH_N];',
    'uniform vec4 uBranchTree[BRANCH_N];',
    'uniform int uBranchCount;',
    'uniform vec2 uTreeAxis;',
    'uniform float uTreeMaxR;',
    'uniform float uTreeMinY;',
    'uniform float uTreeMaxY;',
    'varying vec3 vWorldPosP;',
    'varying vec3 vWNrm;',
    'varying vec2 vTreeRY;'
  ].join('\n');

  /* до begin_vertex: угол считается здесь, чтобы повернуть и нормаль */
  const PINE_NRM_MAIN = [
    '#include <beginnormal_vertex>',
    'mat4 instM = mat4(1.0);',
    '#ifdef USE_INSTANCING',
    '  instM = instanceMatrix;',
    '#endif',
    'mat4 treeM = modelMatrix * instM;',
    'vec2 bRel = position.xz - uTreeAxis;',
    'float bR = length(bRel);',
    'float bYaw = 0.0;',
    'float bPitch = 0.0;',
    '{',
    /* консоль: ствол закреплён, угол растёт к кончику лапы */
    '  float lever = smoothstep(0.16 * uTreeMaxR, 0.90 * uTreeMaxR, bR);',
    '  if (uBranchCount > 0 && lever > 0.0) {',
    '    vec3 trunkW = (treeM * vec4(uTreeAxis.x, position.y, uTreeAxis.y, 1.0)).xyz;',
    '    float wSum = 0.0;',
    '    vec2 vSum = vec2(0.0);',
    '    for (int bi = 0; bi < BRANCH_N; bi++) {',
    '      if (bi >= uBranchCount) break;',
    '      float envB = uBranchDir[bi].w;',
    '      if (envB <= 1e-4) continue;',
    /* только задетая ель: ось её ствола совпадает с осью этого инстанса */
    '      float same = 1.0 - smoothstep(0.05, 0.3, distance(trunkW.xz, uBranchTree[bi].xy));',
    /* ярус: полный вес у высоты касания, к соседним ярусам спадает */
    '      float tier = 1.0 - smoothstep(0.3 * BRANCH_TIER, BRANCH_TIER, abs(trunkW.y - uBranchPos[bi].y));',
    '      float g = same * tier;',
    '      if (g <= 1e-4) continue;',
    '      float w = envB * g;',
    '      w *= w; w *= w;',
    '      wSum += w;',
    '      vSum += w * (uBranchPos[bi].w * g) * uBranchDir[bi].xy;',
    '    }',
    '    if (wSum > 0.0) {',
    '      vec2 bend = vSum / wSum * lever;',
    '      bYaw = clamp(bend.x * BRANCH_YAW, -BRANCH_YAW, BRANCH_YAW);',
    '      bPitch = clamp(bend.y * BRANCH_PITCH, -BRANCH_PITCH, BRANCH_PITCH);',
    '    }',
    '  }',
    '}',
    /* нормаль: наклон в радиальной плоскости, затем yaw — как у вершины */
    'vec2 bDir = bR > 1e-5 ? bRel / bR : vec2(1.0, 0.0);',
    'if (bPitch != 0.0) {',
    '  float nr = dot(objectNormal.xz, bDir);',
    '  vec2 nt = objectNormal.xz - nr * bDir;',
    '  float cP = cos(bPitch), sP = sin(bPitch);',
    '  float nr2 = nr * cP - objectNormal.y * sP;',
    '  objectNormal.y = nr * sP + objectNormal.y * cP;',
    '  objectNormal.xz = nt + nr2 * bDir;',
    '}',
    'if (bYaw != 0.0) {',
    '  float cY = cos(bYaw), sY = sin(bYaw);',
    '  objectNormal.xz = vec2(cY * objectNormal.x + sY * objectNormal.z, -sY * objectNormal.x + cY * objectNormal.z);',
    '}'
  ].join('\n');

  const PINE_VERT_MAIN = [
    '#include <begin_vertex>',
    '{',
    '  vec2 rel = transformed.xz - uTreeAxis;',
    '  if (bPitch != 0.0) {',
    '    transformed.y += length(rel) * sin(bPitch);',
    '    rel *= cos(bPitch);',
    '  }',
    '  if (bYaw != 0.0) {',
    '    float cY = cos(bYaw), sY = sin(bYaw);',
    '    rel = vec2(cY * rel.x + sY * rel.y, -sY * rel.x + cY * rel.y);',
    '  }',
    '  transformed.xz = uTreeAxis + rel;',
    '  vTreeRY = vec2(bR / uTreeMaxR, clamp((position.y - uTreeMinY) / max(uTreeMaxY - uTreeMinY, 1e-4), 0.0, 1.0));',
    '  vWorldPosP = (treeM * vec4(transformed, 1.0)).xyz;',
    '  vWNrm = normalize(mat3(treeM) * objectNormal);',
    '}'
  ].join('\n');

  const PINE_FRAG_PARS = [
    '#define CLEAR_N ' + CLEAR_N,
    '#define CLEAR_R ' + CLEAR_R.toFixed(3),
    'uniform vec4 uSnowClear[CLEAR_N];',
    'uniform int uClearCount;',
    'uniform vec3 uMoonW;',
    'varying vec3 vWorldPosP;',
    'varying vec3 vWNrm;',
    'varying vec2 vTreeRY;'
  ].join('\n');

  /* холодный контровой свет луны по силуэтам лап: тонкая кромка там, где лапа
     уходит от взгляда и смотрит в сторону луны; снежные кромки ярче, дальние ели
     без кромки (иначе искрит) */
  const PINE_RIM = [
    '{',
    '  vec3 Vv = normalize(vViewPosition);',
    '  vec3 Lv = normalize((viewMatrix * vec4(uMoonW, 0.0)).xyz);',
    '  float fres = pow(1.0 - clamp(dot(normal, Vv), 0.0, 1.0), 2.5);',
    '  float toMoon = smoothstep(-0.15, 0.65, dot(normal, Lv));',
    '  float snowy = 0.35 + 0.65 * smoothstep(0.15, 0.55, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));',
    '  float distF = 1.0 - smoothstep(18.0, 55.0, length(vViewPosition));',
    '  outgoingLight += vec3(0.58, 0.70, 0.95) * fres * toMoon * snowy * distF * 0.30;',
    '}',
    '#include <opaque_fragment>'
  ].join('\n');

  const PINE_FRAG_MAIN = [
    '#include <map_fragment>',
    '{',
    '  vec3 nW = normalize(vWNrm);',
    '  float lumS = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
    /* «снег на лапе»: светлое и смотрит вверх */
    '  float snowMask = smoothstep(0.15, 0.55, nW.y) * smoothstep(0.20, 0.50, lumS);',
    '  float clearW = 0.0;',
    '  for (int ci = 0; ci < CLEAR_N; ci++) {',
    '    if (ci >= uClearCount) break;',
    '    float cw = uSnowClear[ci].w;',
    '    if (cw <= 0.001) continue;',
    '    float f = 1.0 - smoothstep(0.3 * CLEAR_R, CLEAR_R, distance(vWorldPosP, uSnowClear[ci].xyz));',
    '    clearW = max(clearW, cw * f);',
    '  }',
    /* сбитый снег: −40 % яркости в холодный затенённый тон (никакой зелени) */
    '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lumS) * vec3(0.54, 0.60, 0.72), clearW * snowMask);',
    /* радиальная AO: глубже у ствола и снизу лап, кончики открыты луне */
    '  float rOut = smoothstep(0.10, 0.90, vTreeRY.x);',
    '  float under = smoothstep(-0.60, 0.35, nW.y);',
    '  float ao = mix(0.50, 1.0, rOut) * mix(0.72, 1.0, under);',
    '  ao = mix(ao, 1.0, 0.25 * vTreeRY.y);',
    '  diffuseColor.rgb *= mix(vec3(0.46, 0.54, 0.70), vec3(1.0), ao);',
    '}'
  ].join('\n');

  const swayTrees = [];
  const snowMats = [];
  function pineMaterial(mat, bounds) {
    if (mat.__snowHook) return mat;
    mat.__snowHook = true;
    snowMats.push(mat);
    const treeU = {
      uTreeAxis: { value: new THREE.Vector2(bounds.cx, bounds.cz) },
      uTreeMaxR: { value: bounds.maxR },
      uTreeMinY: { value: bounds.minY },
      uTreeMaxY: { value: bounds.maxY }
    };
    mat.userData.treeU = treeU;
    mat.onBeforeCompile = function (shader) {
      mat.userData.shader = shader;
      Object.assign(shader.uniforms, branchUniforms, treeU);
      shader.vertexShader = PINE_VERT_PARS + '\n' + shader.vertexShader
        .replace('#include <beginnormal_vertex>', PINE_NRM_MAIN)
        .replace('#include <begin_vertex>', PINE_VERT_MAIN);
      shader.fragmentShader = PINE_FRAG_PARS + '\n' + shader.fragmentShader
        .replace('#include <map_fragment>', PINE_FRAG_MAIN)
        .replace('#include <opaque_fragment>', PINE_RIM);
      shader.uniforms.uMoonW = { value: MOON_DIR };
    };
    mat.customProgramCacheKey = function () { return 'pineSpringV4'; };
    mat.needsUpdate = true;
    return mat;
  }

  /* геометрия прототипа один раз на модель: узел GLB запекается в вершины,
     габариты кроны меряются по надземной половине (пивот модели в середине
     высоты, нижняя половина утоплена в рельеф размещением ниже) */
  const pineCache = new WeakMap();
  function bakedPine(proto) {
    let c = pineCache.get(proto);
    if (c) return c;
    proto.updateWorldMatrix(true, true);
    const parts = [];
    const full = new THREE.Box3();
    proto.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      g.computeBoundingBox();
      full.union(g.boundingBox);
      parts.push({ geo: g, src: o });
    });
    const cx = (full.min.x + full.max.x) * 0.5, cz = (full.min.z + full.max.z) * 0.5;
    const cutY = (full.min.y + full.max.y) * 0.5;
    const vis = new THREE.Box3();
    const v = new THREE.Vector3();
    parts.forEach(function (p) {
      const pos = p.geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (v.y >= cutY) vis.expandByPoint(v);
      }
    });
    const maxR = Math.max(vis.max.x - cx, cx - vis.min.x, vis.max.z - cz, cz - vis.min.z);
    c = {
      parts: parts,
      bounds: { cx: cx, cz: cz, minY: cutY, maxY: vis.max.y, maxR: Math.max(maxR, 1e-3), sizeY: full.max.y - full.min.y }
    };
    pineCache.set(proto, c);
    return c;
  }

  function instanceTrees(proto, spots, heightBase, tintMul, shadowMul) {
    if (!spots || !spots.length) return;             /* пустой список — не создаём InstancedMesh */
    const baked = bakedPine(proto);
    const bd = baked.bounds;
    const s = heightBase / Math.max(0.0001, bd.sizeY);
    const root = new THREE.Group();

    const insts = baked.parts.map(function (p) {
      let mat = p.src.material;
      if (tintMul && tintMul !== 1) {
        mat = mat.clone();
        if (mat.color) mat.color.multiplyScalar(tintMul);
      }
      mat = pineMaterial(mat, bd);
      const inst = new THREE.InstancedMesh(p.geo, mat, spots.length);
      inst.frustumCulled = true;   /* кроны отсекаются, если вне кадра */
      inst.castShadow = true;
      inst.receiveShadow = false;                    /* без self-shadow acne на лапах */
      root.add(inst);
      models.instances++;
      return inst;
    });

    const place = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eul = new THREE.Euler();
    const tp = new THREE.Vector3(), ts = new THREE.Vector3(), ax = new THREE.Vector3();
    spots.forEach(function (sp, i) {
      const sc = s * sp.s;
      const baseY = terrainHeight(sp.x, sp.z) - 0.35;
      eul.set(0, sp.r, 0);
      q.setFromEuler(eul);
      place.compose(tp.set(sp.x, baseY, sp.z), q, ts.set(sc, sc, sc));
      insts.forEach(function (inst) { inst.setMatrixAt(i, place); });
      ax.set(bd.cx * sc, 0, bd.cz * sc).applyQuaternion(q);
      swayTrees.push({
        ax: sp.x + ax.x, az: sp.z + ax.z,            /* ось ствола в мире */
        y0: baseY + bd.minY * sc, y1: baseY + bd.maxY * sc,
        R: bd.maxR * sc, h: heightBase * sp.s,
        shedUntil: 0
      });
      contactShadow(sp.x, sp.z, (shadowMul || 5.4) * sp.s, 0.42, 3.0);
    });
    insts.forEach(function (inst) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();   /* корректный радиус по всем инстансам */
    });
    scene.add(root);
    models.trees += spots.length;
  }

  /* ---------- точки для леса, скал и гор ---------- */

  const CLIFF_X = -22.5, CLIFF_Z = -52;
  const CLIFF_TOP_Y = terrainHeight(CLIFF_X, CLIFF_Z) + 3.5;
  const CATH_H = 13.0;

  function farRow(seed, count) {
    const rnd = rand(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const x = -44 + 88 * (i + 0.5) / count + (rnd() - 0.5) * 6;
      const z = -46 - rnd() * 9;
      out.push({ x: x, z: z, s: 0.7 + rnd() * 0.3, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  function midGroup(seed, count, side, zNear, zFar) {
    const rnd = rand(seed);
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < 300) {
      const z = zNear - rnd() * (zNear - zFar);
      const aDeg = side < 0 ? (24 + rnd() * 9) : (17 + rnd() * 15);
      const x = side * Math.tan(aDeg * Math.PI / 180) * (9 - z);
      if (Math.hypot(x - CLIFF_X, z - CLIFF_Z) < 16) continue;
      out.push({ x: x, z: z, s: 0.9 + rnd() * 0.35, r: rnd() * Math.PI * 2 });
    }
    return out;
  }



  /* ---------- лес: 34 ели + 12 у подножия (46) ---------- */

  function baseRow(seed, count) {
    const rnd = rand(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const x = 2 + 40 * (i + 0.4) / count + (rnd() - 0.5) * 5;
      const z = -48 - rnd() * 12;
      out.push({ x: x, z: z, s: 0.75 + rnd() * 0.3, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  /* высокие ели-рамки строго у боковых краёв вьюпорта (угол 30–33°) */
  function frameRow(seed, side, count) {
    const rnd = rand(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const z = -13 - rnd() * 7;
      const x = side * (0.58 + rnd() * 0.06) * (9 - z);
      out.push({ x: x, z: z, s: 0.95 + rnd() * 0.25, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  /* ели у правого подножия утёса: прикрывают переход скалы в долину */
  function cliffFootRow(seed, count) {
    const rnd = rand(seed);
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < 200) {
      const x = -14 + rnd() * 9.5;
      const z = -44 - rnd() * 9;
      if (x > -9 && z > -48) continue;           /* не залезаем на светлый склон */
      if (Math.hypot(x - CLIFF_X, z - CLIFF_Z) < 5.5) continue;
      out.push({ x: x, z: z, s: 0.9 + rnd() * 0.25, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  /* ели в дымке у подножия утёса и в разрыве до гор */
  function valleyRow(seed, count) {
    const rnd = rand(seed);
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < 200) {
      const x = -32 + rnd() * 46;
      const z = -34 - rnd() * 12;
      if (Math.hypot(x - CLIFF_X, z - CLIFF_Z) < 12) continue;
      out.push({ x: x, z: z, s: 0.8 + rnd() * 0.25, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  /* две тёмные ели у правого нижнего края (обрамление без предметов в центре) */
  function rightEdge(seed, count) {
    const rnd = rand(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const z = -8 - rnd() * 4;
      const x = (0.60 + rnd() * 0.04) * (9 - z);
      out.push({ x: x, z: z, s: 0.9 + rnd() * 0.2, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  function cliffRow(seed, count) {
    const rnd = rand(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const z = -42 - rnd() * 12;
      const x = -32 + rnd() * 16;
      if (Math.hypot(x - CLIFF_X, z - CLIFF_Z) < 7) continue;
      out.push({ x: x, z: z, s: 0.8 + rnd() * 0.3, r: rnd() * Math.PI * 2 });
    }
    return out;
  }

  /* ---------- загрузка: все GLB → карта теней → плавное появление canvas ---------- */

  function loadGLB(name, url, onLoad) {
    return new Promise(function (resolve) {
      loader.load(url, function (gltf) {
        try {
          onLoad(gltf);
          // The fallback can reveal before a slow GLB. Seed its matrices too.
          if (!scene.matrixWorldAutoUpdate) scene.updateMatrixWorld(true);
          models.loaded++;
        } catch (e) {
          models.failed.push(name);
          console.error(name, e);
        }
        resolve();
      }, undefined, function (err) {
        models.failed.push(name);
        console.error(name, err);
        resolve();
      });
    });
  }

  /* скала и хребет за ней: холодный сланцево-снежный тон; бурые пятна текстуры
     уходят, остаётся только её яркость (рельеф, трещины, снег на уступах) */
  const CLIFF_TINT = 0x8fa4bf;
  const CLIFF_GAIN = 4.6;
  const RIDGE_GAIN = 3.4;      /* хребет остаётся тёмным, как раньше (×1.35 к исходнику) */
  function slateCliff(m, gain) {
    if (!m || !m.color) return;
    const g = gain || CLIFF_GAIN;
    m.color.set(CLIFF_TINT);
    m.roughness = 0.90;
    m.onBeforeCompile = function (shader) {
      shader.uniforms.uWarmPos = { value: warmSrcPos };
      shader.uniforms.uWarm = snowUniforms.uWarm;
      shader.vertexShader = 'varying vec3 vCliffW;\n' + shader.vertexShader.replace('#include <project_vertex>', [
        '#include <project_vertex>',
        'vCliffW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'
      ].join('\n'));
      shader.fragmentShader = 'uniform vec3 uWarmPos;\nuniform float uWarm;\nvarying vec3 vCliffW;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', [
          '#ifdef USE_MAP',
          '  vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
          '  float texL = dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );',
          '  diffuseColor.rgb *= vec3( texL * ' + g.toFixed(3) + ' );',
          '#endif'
        ].join('\n'))
        /* общий точечный свет окон на скале давал широкую бурую заливку: здесь он
           выключен и заменён локальным янтарным пятном у самых окон */
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
          .replace('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0'))
        .replace('#include <opaque_fragment>', [
          /* лунный и небесный свет — холодный сланец */
          'outgoingLight = mix( outgoingLight, vec3( dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) ) ) * vec3( 0.86, 0.95, 1.12 ), 0.75 );',
          /* тёплый свет витражей: быстро гаснет с расстоянием, ярче на гранях к окнам
             и на снежных уступах (светлое альбедо) */
          '{',
          '  vec3 toL = uWarmPos - vCliffW;',
          '  float dl = length(toL);',
          '  vec3 nWc = normalize((vec4(normal, 0.0) * viewMatrix).xyz);',
          '  float facing = 0.30 + 0.70 * max(dot(nWc, toL / max(dl, 1e-3)), 0.0);',
          '  float fall = exp(-dl * dl / 40.0);',
          '  outgoingLight += diffuseColor.rgb * vec3(1.0, 0.60, 0.28) * (0.80 * uWarm * fall * facing);',
          '}',
          '#include <opaque_fragment>'
        ].join('\n'));
    };
    m.customProgramCacheKey = function () { return 'slateCliffV3:' + g; };
    m.needsUpdate = true;
  }

  /* тёплый свет окон собора (задаётся при загрузке, пульсирует в stepLogic) */
  const WARM_I = 30, WARM_SPILL = 0.55, WARM_GLOW = 0.42;
  let warmLight = null, warmSpill = null, warmGlow = null;
  const warmSrcPos = new THREE.Vector3(0, -999, 0);   /* окна собора в мире: для позёмки */

  const modelLoads = [
    loadGLB('snow-pine-a', 'assets/models/snow-pine-a.glb?v=3', function (gltf) {
      dimMaterials(gltf.scene, 0x8797ab, { roughness: 0.88, env: 0.25 });
      instanceTrees(gltf.scene, farRow(101, 9), 11.5, 0.5);            /* дальний силуэтный ряд */
      instanceTrees(gltf.scene, midGroup(102, 3, -1, -38, -54), 12.0); /* у подножия горы */
      instanceTrees(gltf.scene, midGroup(103, 5, 1, -28, -52), 11.0);  /* правый средний план */
      instanceTrees(gltf.scene, baseRow(104, 4), 9.5, 0.55);           /* подножие гор, центр-право */
      instanceTrees(gltf.scene, cliffRow(105, 5), 10.0, 0.5);          /* у основания утёса */
      instanceTrees(gltf.scene, cliffFootRow(110, 2), 9.8, 0.5);       /* правое подножие */
      instanceTrees(gltf.scene, frameRow(106, -1, 2), 13.5, 0.9);      /* ели-рамки слева */
      instanceTrees(gltf.scene, frameRow(107, 1, 2), 13.5, 0.9);       /* ели-рамки справа */
      instanceTrees(gltf.scene, valleyRow(108, 3), 10.0, 0.55);        /* дымка у подножия */
      instanceTrees(gltf.scene, rightEdge(109, 1), 11.0, 0.35);        /* правая кромка */
    }),

    loadGLB('snow-pine-b', 'assets/models/snow-pine-b.glb?v=3', function (gltf) {
      dimMaterials(gltf.scene, 0x7f8fa4, { roughness: 0.88, env: 0.25 });
      instanceTrees(gltf.scene, farRow(201, 9), 10.5, 0.45);
      instanceTrees(gltf.scene, midGroup(202, 3, -1, -36, -52), 10.5);
      instanceTrees(gltf.scene, midGroup(203, 5, 1, -26, -50), 9.5);
      instanceTrees(gltf.scene, baseRow(204, 4), 8.5, 0.5);
      instanceTrees(gltf.scene, cliffRow(205, 5), 9.0, 0.45);
      instanceTrees(gltf.scene, cliffFootRow(210, 2), 9.0, 0.45);
      instanceTrees(gltf.scene, frameRow(206, -1, 2), 12.0, 0.85);
      instanceTrees(gltf.scene, frameRow(207, 1, 2), 12.0, 0.85);
      instanceTrees(gltf.scene, valleyRow(208, 3), 9.5, 0.5);
      instanceTrees(gltf.scene, rightEdge(209, 1), 10.0, 0.3);
    }),

    /* ---------- заснеженная скала под собором ---------- */
    loadGLB('cathedral-cliff', 'assets/models/cathedral-cliff.glb?v=3', function (gltf) {
      dimMaterials(gltf.scene, 0xffffff, { roughness: 0.9, env: 0.25 });
      const root = gltf.scene;
      const b = boxOf(root);
      const CLIFF_H = 16;
      const sc = CLIFF_H / Math.max(0.0001, b.size.y);
      root.scale.setScalar(sc);
      root.scale.x *= 1.12; root.scale.z *= 1.12;   /* узкая полка строго под собором */
      const b2 = boxOf(root);
      root.position.y = CLIFF_TOP_Y - b2.box.max.y;   /* вершина ровно под фундамент */
      const holder = new THREE.Group();
      holder.add(root);
      holder.position.set(CLIFF_X, 0, CLIFF_Z);
      holder.rotation.y = 0.22;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        const mm = Array.isArray(o.material) ? o.material : [o.material];
        mm.forEach(function (m) { slateCliff(m, CLIFF_GAIN); });
      });
      scene.add(holder);
      models.cliffTop = Math.round(CLIFF_TOP_Y * 100) / 100;
      contactShadow(CLIFF_X, CLIFF_Z, 21, 0.4, 2.4);
    }),

    /* ---------- собор на вершине скалы ---------- */
    loadGLB('gothic-cathedral', 'assets/models/gothic-cathedral.glb?v=3', function (gltf) {
      dimMaterials(gltf.scene, 0x93a6bc, { keepNormals: true, roughness: 0.88, env: 0.25 });
      const root = gltf.scene;
      const b = boxOf(root);
      const sc = CATH_H / Math.max(0.0001, b.size.y);
      root.scale.setScalar(sc);
      const b2 = boxOf(root);
      root.position.y -= b2.box.min.y + 0.8;   /* фундамент слегка утоплен в скалу */

      const holder = new THREE.Group();
      holder.add(root);
      holder.position.set(CLIFF_X, CLIFF_TOP_Y, CLIFF_Z);
      holder.rotation.y = 0.30;

      /* собор светлее общего приглушения и меньше тонет в тумане: фасад и тёплые окна читаются */
      root.traverse(function (o) {
        if (!o.isMesh) return;
        const mm = Array.isArray(o.material) ? o.material : [o.material];
        mm.forEach(function (m) {
          if (!m) return;
          if (m.color) m.color.multiplyScalar(2.9);
          m.defines = Object.assign({}, m.defines, { FOG_MUL: '0.70' });
          m.needsUpdate = true;
        });
      });

      /* тёплый свет только в окнах: мягкая подсветка фасада, без шара над крышей;
         интенсивность пульсирует в stepLogic (свечи) */
      warmLight = new THREE.PointLight(0xff9d3b, WARM_I, 20, 2);
      warmLight.position.set(0, CATH_H * 0.30, 3.4);
      holder.add(warmLight);

      scene.add(holder);
      holder.updateMatrixWorld(true);
      warmLight.getWorldPosition(warmSrcPos);
      const cb = new THREE.Box3().setFromObject(holder);
      models.cathTopY = Math.round(cb.max.y * 100) / 100;
      models.cathMinY = Math.round(cb.min.y * 100) / 100;

      /* мягкий отсвет окон на снегу перед фасадом */
      const spillPos = new THREE.Vector3(CLIFF_X, 0, CLIFF_Z).add(
        new THREE.Vector3(0, 0, 6.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.30)
      );
      const spill = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), new THREE.MeshBasicMaterial({
        map: radialTex(128, [[0, 'rgba(255, 160, 70, 0.5)'], [0.45, 'rgba(255, 130, 40, 0.16)'], [1, 'rgba(255, 120, 30, 0)']]),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: WARM_SPILL, fog: false
      }));
      spill.rotation.x = -Math.PI / 2;
      spill.position.set(spillPos.x, terrainHeight(spillPos.x, spillPos.z) + 0.09, spillPos.z);
      scene.add(spill);
      warmSpill = spill;
      /* позёмка у подножия ловит тот же тёплый свет */
      snowUniforms.uWarmPos.value.copy(spill.position);
      snowUniforms.uWarm.value = 1;

      /* свет витражей, рассеянный в морозной дымке: мягкий янтарный ореол чуть ниже
         окон, стоит на 80 % пути от камеры к окнам — ложится на скалу под собором,
         а ближние ели его закрывают */
      const toWin = warmSrcPos.clone().sub(CAM_BASE);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: radialTex(128, [[0, 'rgba(255, 176, 96, 0.60)'], [0.32, 'rgba(255, 146, 64, 0.22)'], [0.7, 'rgba(255, 128, 48, 0.05)'], [1, 'rgba(255, 120, 40, 0)']]),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: WARM_GLOW, fog: false
      }));
      glow.position.copy(CAM_BASE).addScaledVector(toWin, 0.8);
      glow.position.y -= 1.0;
      glow.scale.set(15 * 0.8, 12 * 0.8, 1);
      scene.add(glow);
      warmGlow = glow;
    }),

    /* ---------- горный хребет на горизонте ---------- */
    loadGLB('mountain-range', 'assets/models/mountain-range.glb?v=3', function (gltf) {
      dimMaterials(gltf.scene, 0xffffff, { roughness: 0.9, env: 0.25 });
      const proto = gltf.scene;
      /* один раз осветляем общий материал: клоны делят его на всех */
      proto.traverse(function (o) {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) { if (m && m.color) m.color.multiplyScalar(3.2); });
      });
      const b = boxOf(proto);
      const s = 22 / Math.max(0.0001, b.size.y);
      const spots = [
        { x: -64, z: -92, mul: 1.15, r: 0.18 },
        { x: -21, z: -92, mul: 1.3, r: -0.1 },
        { x: 21, z: -92, mul: 1.25, r: 0.22 },
        { x: 64, z: -92, mul: 1.1, r: 0.4 }
      ];
      spots.forEach(function (sp) {
        const inst = proto.clone(true);
        inst.scale.setScalar(s * sp.mul);
        inst.scale.x *= 1.8;                     /* широкий хребет во всю ширину */
        inst.rotation.y = sp.r;
        inst.position.set(sp.x, 0, sp.z);
        const bb = new THREE.Box3().setFromObject(inst);
        inst.position.y = -7.5 - bb.min.y;       /* ниже на 4.5: только силуэт в дымке */
        scene.add(inst);
      });
      models.mountains = spots.length;
    }),

    /* ---------- тёмный хребет сразу за утёсом ---------- */
    loadGLB('ridge', 'assets/models/ridge.glb?v=5', function (gltf) {
      dimMaterials(gltf.scene, 0xffffff, { keepNormals: true, roughness: 0.92, env: 0.2 });
      const root = gltf.scene;
      const b = boxOf(root);
      const s = 26 / Math.max(0.0001, b.size.y);
      root.scale.setScalar(s);
      root.traverse(function (o) {
        if (!o.isMesh) return;
        const mm = Array.isArray(o.material) ? o.material : [o.material];
        mm.forEach(function (m) { slateCliff(m, RIDGE_GAIN); });   /* без бурых пятен за левой елью */
      });
      const holder = new THREE.Group();
      holder.add(root);
      holder.scale.set(4.6, 0.9, 1.6);
      holder.position.set(-14, -3.2, -63);
      scene.add(holder);
    })
  ];

  /* ---------------- снежная пыль из-под курсора ---------------- */

  const DUST = softGL ? 90 : 220;
  const dustPos = new Float32Array(DUST * 3);
  const dustVel = new Float32Array(DUST * 3);
  const dustLife = new Float32Array(DUST);
  let dustCur = 0;
  for (let i = 0; i < DUST; i++) dustPos[i * 3 + 1] = -999;

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 0.07,
    map: radialTex(48, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]),
    transparent: true, opacity: 0.42, depthWrite: false, sizeAttenuation: true, color: 0xe8f3ff
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  function spawnDust(x, y, z, n) {
    for (let k = 0; k < n; k++) {
      const i = dustCur;
      dustCur = (dustCur + 1) % DUST;
      dustPos[i * 3] = x + (Math.random() - 0.5) * 0.55;
      dustPos[i * 3 + 1] = y + 0.08;
      dustPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.55;
      dustVel[i * 3] = (Math.random() - 0.5) * 1.1;
      dustVel[i * 3 + 1] = 0.8 + Math.random() * 1.3;
      dustVel[i * 3 + 2] = (Math.random() - 0.5) * 1.1;
      dustLife[i] = 0.55 + Math.random() * 0.5;
    }
  }

  /* ---------------- осыпание снега, импульсы веток и зоны сбитого снега ---------------- */

  const SHED = 400;   /* кольцевой пул частиц: без аллокаций в рантайме */
  const SHED_SETTLE = 0.35;                     /* с: тает, коснувшись сугроба */
  const shedPos = new Float32Array(SHED * 3);
  const shedVel = new Float32Array(SHED * 3);
  const shedLife = new Float32Array(SHED);      /* > 0 летит, < 0 лёг и тает, 0 свободен */
  const shedDrag = new Float32Array(SHED);
  const shedSeed = new Float32Array(SHED);
  const shedSize = new Float32Array(SHED);
  const shedAlpha = new Float32Array(SHED);    /* непрозрачность по типу: пыль / хлопья / комья */
  const shedFade = new Float32Array(SHED);
  let shedCur = 0, shedAlive = 0, shedDirty = false;
  for (let i = 0; i < SHED; i++) shedPos[i * 3 + 1] = -999;

  const shedGeo = new THREE.BufferGeometry();
  shedGeo.setAttribute('position', new THREE.BufferAttribute(shedPos, 3).setUsage(THREE.DynamicDrawUsage));
  shedGeo.setAttribute('aSize', new THREE.BufferAttribute(shedSize, 1).setUsage(THREE.DynamicDrawUsage));
  shedGeo.setAttribute('aFade', new THREE.BufferAttribute(shedFade, 1).setUsage(THREE.DynamicDrawUsage));
  const shedMat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 800 } },          /* пикселей на метр на дистанции 1 м (см. resize) */
    vertexShader: [
      'attribute float aSize;',
      'attribute float aFade;',
      'uniform float uPx;',
      'varying float vA;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  float d = max(0.5, -mv.z);',
      '  gl_PointSize = max(1.5, aSize * uPx / d);',
      '  vA = aFade * (1.0 - 0.7 * smoothstep(25.0, 90.0, d));',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'varying float vA;',
      'void main(){',
      '  vec2 uv = gl_PointCoord - 0.5;',
      /* мягкий гауссов комок, а не диск */
      '  float a = exp(-dot(uv, uv) * 14.0) * vA;',
      /* освещён луной сверху, снизу холоднее; яркость как у снега на лапах */
      '  float lit = mix(0.80, 1.0, smoothstep(0.35, -0.25, uv.y));',
      '  gl_FragColor = vec4(vec3(0.74, 0.80, 0.90) * lit, a);',
      '}'
    ].join('\n'),
    transparent: true, depthWrite: false
  });

  const shedPts = new THREE.Points(shedGeo, shedMat);
  shedGeo.setDrawRange(0, 0);
  shedPts.frustumCulled = false;
  scene.add(shedPts);

  const branchSlots = [];
  for (let i = 0; i < BRANCH_N; i++) branchSlots.push({ age: 99, strength: 0, wx: 0, wy: -999, wz: 0, ax: 0, az: 0, yaw: 0, pitch: 0 });
  const clearSlots = [];
  for (let i = 0; i < CLEAR_N; i++) clearSlots.push({ age: 99, wx: 0, wy: -999, wz: 0 });

  function smooth01(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }
  /* жёсткая, сильно задемпфированная пружина: холодная лапа отщёлкивает назад */
  function branchEnv(sB) { return sB.age >= BRANCH_LIFE ? 0 : sB.strength * Math.exp(-6.2 * sB.age); }
  /* вес затемнения в шейдере: 0.15 с нарастание, держится до 2.5 с, возврат 3.5 с */
  function clearWeight(age) {
    if (age >= CLEAR_HOLD + CLEAR_BACK) return 0;
    if (age < CLEAR_ON) return smooth01(age / CLEAR_ON);
    if (age < CLEAR_HOLD) return 1;
    return 1 - smooth01((age - CLEAR_HOLD) / CLEAR_BACK);
  }
  /* «снега ещё нет» для решения об осыпании: без фазы нарастания */
  function snowMissing(age) {
    if (age >= CLEAR_HOLD + CLEAR_BACK) return 0;
    if (age < CLEAR_HOLD) return 1;
    return 1 - smooth01((age - CLEAR_HOLD) / CLEAR_BACK);
  }

  function pushBranch(hit, dir, strength, tree) {
    /* занимаем самый затухший слот: живые пружины не обрываются на полувзмахе */
    let k = 0, low = Infinity;
    for (let i = 0; i < BRANCH_N; i++) {
      const e = branchEnv(branchSlots[i]);
      if (e < low) { low = e; k = i; }
    }
    const sB = branchSlots[k];
    sB.age = 0; sB.strength = strength;
    branchUniforms.uBranchCount.value = Math.max(branchUniforms.uBranchCount.value, k + 1);
    sB.wx = hit.x; sB.wy = hit.y; sB.wz = hit.z;
    sB.ax = tree.ax; sB.az = tree.az;
    /* +yaw ведёт точку (rx, rz) вдоль (rz, -rx): берём касательную долю взмаха */
    const rx = hit.x - tree.ax, rz = hit.z - tree.az;
    const rl = Math.hypot(rx, rz) || 1;
    sB.yaw = Math.max(-1, Math.min(1, (dir.x * rz - dir.z * rx) / rl * 1.4));
    /* задетая лапа приседает, взмах вверх приподнимает кончики */
    sB.pitch = Math.max(-1, Math.min(1, dir.y * 0.9 - 0.45 * (1 - Math.abs(sB.yaw))));
  }

  function pushClear(hit) {
    let k = 0;
    for (let i = 1; i < CLEAR_N; i++) if (clearSlots[i].age > clearSlots[k].age) k = i;
    const c = clearSlots[k];
    c.age = 0; c.wx = hit.x; c.wy = hit.y; c.wz = hit.z;
    branchUniforms.uClearCount.value = Math.max(branchUniforms.uClearCount.value, k + 1);
  }

  function clearAt(x, y, z) {
    let m = 0;
    for (let i = 0; i < CLEAR_N; i++) {
      const c = clearSlots[i];
      const w = snowMissing(c.age);
      if (w <= 0) continue;
      const d = Math.hypot(x - c.wx, y - c.wy, z - c.wz);
      m = Math.max(m, w * (1 - smooth01((d - 0.3 * CLEAR_R) / (0.7 * CLEAR_R))));
    }
    return m;
  }

  function updateSway(dt) {
    let branchUsed = 0, clearUsed = 0;
    const branchCount = branchUniforms.uBranchCount.value;
    const clearCount = branchUniforms.uClearCount.value;
    if (!branchCount && !clearCount) return;
    for (let i = 0; i < branchCount; i++) {
      const sB = branchSlots[i];
      if (sB.age >= BRANCH_LIFE) continue;
      sB.age += dt;
      if (sB.age >= BRANCH_LIFE) { uBranchPosArr[i].w = 0; uBranchDirArr[i].w = 0; continue; }
      /* 30 мс атаки — без щелчка в первом кадре; дальше затухающая пружина в обе стороны */
      const env = branchEnv(sB) * Math.min(1, sB.age / 0.03);
      const amp = env * Math.cos(18.0 * sB.age);
      uBranchPosArr[i].set(sB.wx, sB.wy, sB.wz, amp);
      uBranchDirArr[i].set(sB.yaw, sB.pitch, 0, env);
      uBranchTreeArr[i].set(sB.ax, sB.az, 0, 0);
      branchUsed = i + 1;
    }
    for (let i = 0; i < clearCount; i++) {
      const c = clearSlots[i];
      if (c.age >= CLEAR_HOLD + CLEAR_BACK) continue;
      c.age += dt;
      if (c.age >= CLEAR_HOLD + CLEAR_BACK) { uSnowClearArr[i].w = 0; continue; }
      uSnowClearArr[i].set(c.wx, c.wy, c.wz, clearWeight(c.age));
      clearUsed = i + 1;
    }
    branchUniforms.uBranchCount.value = branchUsed;
    branchUniforms.uClearCount.value = clearUsed;
  }

  function spawnShed(hit, dir, tree, strength) {
    const n = 35 + Math.floor(Math.random() * 11);
    let ox = hit.x - tree.ax, oz = hit.z - tree.az;       /* наружу от ствола */
    const ol = Math.hypot(ox, oz) || 1;
    ox /= ol; oz /= ol;
    const kick = 0.3 + 0.45 * strength;
    for (let k = 0; k < n; k++) {
      const i = shedCur; shedCur = (shedCur + 1) % SHED;
      const i3 = i * 3;
      const kind = Math.random();
      let size, drag, vy, alpha;
      if (kind < 0.62) {         /* пыль */
        size = 0.05 + Math.random() * 0.06; drag = 1.7 + Math.random() * 0.8; vy = Math.random() * 0.6; alpha = 0.5 + Math.random() * 0.2;
      } else if (kind < 0.9) {   /* хлопья */
        size = 0.09 + Math.random() * 0.07; drag = 0.9 + Math.random() * 0.5; vy = -Math.random() * 0.5; alpha = 0.75;
      } else {                   /* комья */
        size = 0.15 + Math.random() * 0.10; drag = 0.22 + Math.random() * 0.2; vy = -0.4 - Math.random() * 0.8; alpha = 0.9;
      }
      const u = Math.random() * 2 - 1, ph = Math.random() * Math.PI * 2;
      const rr = Math.cbrt(Math.random()) * 0.35, sx = Math.sqrt(1 - u * u);
      shedPos[i3] = hit.x + sx * Math.cos(ph) * rr + ox * 0.08;
      shedPos[i3 + 1] = hit.y + u * rr * 0.6;
      shedPos[i3 + 2] = hit.z + sx * Math.sin(ph) * rr + oz * 0.08;
      shedVel[i3] = dir.x * kick + ox * 0.35 + (Math.random() - 0.5) * 0.5;
      shedVel[i3 + 1] = vy;
      shedVel[i3 + 2] = dir.z * kick + oz * 0.35 + (Math.random() - 0.5) * 0.5;
      shedLife[i] = 7.0;
      shedDrag[i] = drag;
      shedSeed[i] = Math.random() * 100;
      shedSize[i] = size;
      shedAlpha[i] = alpha;
      shedFade[i] = 0;
    }
    shedDirty = true;
  }

  /* клик по снегу: 14–20 пылинок взлетают из воронки и оседают обратно */
  function spawnPuff(x, y, z) {
    const n = 35 + Math.floor(Math.random() * 11);
    for (let k = 0; k < n; k++) {
      const i = shedCur; shedCur = (shedCur + 1) % SHED;
      const i3 = i * 3;
      const a = Math.random() * Math.PI * 2;
      const out = 0.4 + Math.random() * 0.9;
      shedPos[i3] = x + Math.cos(a) * 0.12;
      shedPos[i3 + 1] = y + 0.05;
      shedPos[i3 + 2] = z + Math.sin(a) * 0.12;
      shedVel[i3] = Math.cos(a) * out;
      shedVel[i3 + 1] = 1.2 + Math.random() * 1.6;
      shedVel[i3 + 2] = Math.sin(a) * out;
      shedLife[i] = 4.0;
      shedDrag[i] = 1.6 + Math.random() * 1.0;     /* мелкая пыль: сильное сопротивление воздуха */
      shedSeed[i] = Math.random() * 100;
      shedSize[i] = 0.04 + Math.random() * 0.09;
      shedAlpha[i] = 0.55 + Math.random() * 0.3;
      shedFade[i] = 0;
    }
    shedDirty = true;
  }

  function updateShed(dt) {
    if (!shedAlive && !shedDirty) return;
    let alive = 0, last = 0;
    const wind = pointer.x * 0.2 + fx.blizz * 2.2;
    for (let i = 0; i < SHED; i++) {
      const L = shedLife[i];
      if (L === 0) continue;
      const i3 = i * 3;
      if (L < 0) {                               /* лёг на снег и тает */
        const nl = L + dt;
        if (nl >= 0) { shedLife[i] = 0; shedFade[i] = 0; shedPos[i3 + 1] = -999; continue; }
        shedLife[i] = nl;
        shedFade[i] = shedAlpha[i] * (-nl / SHED_SETTLE);
        last = i + 1;
        alive++;
        continue;
      }
      shedLife[i] = L - dt;
      const k = shedDrag[i], sd = shedSeed[i], age = 7.0 - shedLife[i];
      /* гравитация g = -5.8 и линейное сопротивление воздуха; мягкий снос */
      shedVel[i3 + 1] += (-5.8 - k * shedVel[i3 + 1]) * dt;
      const driftX = wind + Math.sin(age * 2.3 + sd) * 0.22 * k;
      const driftZ = Math.cos(age * 1.9 + sd * 1.7) * 0.16 * k;
      const relax = Math.min(1, k * 0.9 * dt);
      shedVel[i3] += (driftX - shedVel[i3]) * relax;
      shedVel[i3 + 2] += (driftZ - shedVel[i3 + 2]) * relax;
      shedPos[i3] += shedVel[i3] * dt;
      shedPos[i3 + 1] += shedVel[i3 + 1] * dt;
      shedPos[i3 + 2] += shedVel[i3 + 2] * dt;
      shedFade[i] = Math.min(shedAlpha[i], shedFade[i] + dt / 0.06);
      const ground = terrainHeight(shedPos[i3], shedPos[i3 + 2]) + 0.03;
      if (shedPos[i3 + 1] <= ground) {
        shedPos[i3 + 1] = ground;
        shedLife[i] = -SHED_SETTLE;
      } else if (shedLife[i] <= 0) {
        shedLife[i] = -SHED_SETTLE;
      }
      last = i + 1;
      alive++;
    }
    shedAlive = alive;
    shedGeo.setDrawRange(0, last);
    shedGeo.attributes.position.needsUpdate = true;
    if (shedDirty) shedGeo.attributes.aSize.needsUpdate = true;
    shedDirty = false;
    shedGeo.attributes.aFade.needsUpdate = true;
  }

  const _rayO = new THREE.Vector3(), _rayD = new THREE.Vector3(), _rayV = new THREE.Vector3();
  const _swipe = new THREE.Vector3(), _hitP = new THREE.Vector3();
  const _camRight = new THREE.Vector3(), _camUp = new THREE.Vector3();

  function insideCrown(t, px, pz, oy, dx, dy, dz, s) {
    const y = oy + dy * s;
    if (y < t.y0 || y > t.y1) return false;
    const rc = t.R * 0.92 * Math.min(1, (t.y1 - y) / ((t.y1 - t.y0) * 0.95));
    const rx = px + dx * s, rz = pz + dz * s;
    return rx * rx + rz * rz <= rc * rc;
  }

  /* луч → первая точка на поверхности кроны (конус по реальным габаритам ели) */
  function hitTree(t, o, d) {
    const px = o.x - t.ax, pz = o.z - t.az;
    const a = d.x * d.x + d.z * d.z;
    if (a < 1e-9) return -1;
    const b = px * d.x + pz * d.z;
    const c = px * px + pz * pz - t.R * t.R;
    const disc = b * b - a * c;
    if (disc <= 0) return -1;
    const sq = Math.sqrt(disc);
    let t0 = (-b - sq) / a;
    const t1 = (-b + sq) / a;
    if (t1 <= 0) return -1;
    if (t0 < 0) t0 = 0;
    const N = 24;
    let prev = t0, found = -1;
    for (let k = 0; k <= N; k++) {
      const s = t0 + (t1 - t0) * k / N;
      if (insideCrown(t, px, pz, o.y, d.x, d.y, d.z, s)) { found = s; break; }
      prev = s;
    }
    if (found < 0) return -1;
    let lo = prev, hi = found;
    for (let k = 0; k < 6; k++) {
      const m = (lo + hi) * 0.5;
      if (insideCrown(t, px, pz, o.y, d.x, d.y, d.z, m)) hi = m; else lo = m;
    }
    return hi;
  }

  function pointerRay(nx, ny) {
    _rayO.copy(camera.position);
    _rayV.set(nx, ny, 0.5).unproject(camera);
    _rayD.copy(_rayV).sub(_rayO).normalize();
  }

  function touchPines(dx, dy, power) {
    if (!swayTrees.length) return 0;
    let bestT = Infinity, bestTree = null;
    for (let k = 0; k < swayTrees.length; k++) {
      const th = hitTree(swayTrees[k], _rayO, _rayD);
      if (th >= 0 && th < bestT) { bestT = th; bestTree = swayTrees[k]; }
    }
    if (!bestTree) return 0;
    _hitP.copy(_rayO).addScaledVector(_rayD, bestT);

    /* шаг ~0.65 м вдоль пути курсора: рядом с живым импульсом новый не ставим */
    for (let i = 0; i < BRANCH_N; i++) {
      const sB = branchSlots[i];
      if (sB.age > 0.35) continue;
      if (Math.hypot(_hitP.x - sB.wx, _hitP.y - sB.wy, _hitP.z - sB.wz) < 0.65) return 2;
    }

    _camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    _camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    _swipe.copy(_camRight).multiplyScalar(dx).addScaledVector(_camUp, dy);
    if (_swipe.lengthSq() < 1e-10) _swipe.set(0, 1, 0);
    _swipe.normalize();

    /* сила 0.5..1 по скорости курсора за кадр (ndc/кадр); клик — полная */
    const strength = (power || 1) > 1 ? 1 : Math.min(1, 0.5 + Math.hypot(dx, dy) * 12);
    pushBranch(_hitP, _swipe, strength, bestTree);

    /* осыпание — только там, где на лапе ещё лежит снег */
    if (bestTree.shedUntil <= time && clearAt(_hitP.x, _hitP.y, _hitP.z) < 0.2) {
      spawnShed(_hitP, _swipe, bestTree, strength);
      pushClear(_hitP);
      bestTree.shedUntil = time + 0.1;
    }
    return 1;
  }

  /* ---------------- снегопад: слои на GPU ---------------- */

  /* позиции считаются в вершинном шейдере из зерна и накопленных сносов ветра
     и падения: каждый кадр в буферы ничего не пишется. Три слоя дают глубину:
     редкие крупные «боке» у камеры, чёткие хлопья среднего плана, мелкая
     дальняя пыль. Цвет: тёплый янтарь у окон собора, холодное серебро луны
     в остальной долине, ярче против луны (рассеяние вперёд). */
  const fallU = {
    uTime: uSceneTime,
    uFall: { value: 0 },
    uWind: { value: 0 },
    uSway: { value: 1 },
    uPx: shedMat.uniforms.uPx,
    uWarmPos: { value: warmSrcPos },
    uWarm: snowUniforms.uWarm,
    uMoon: { value: MOON_DIR }
  };
  const FALL_VERT = [
    'attribute vec4 aSeed;',          /* xyz: место в объёме 0..1, w: случайное */
    'attribute vec2 aProp;',          /* x: размер (м), y: множитель скорости */
    'uniform float uTime; uniform float uFall; uniform float uWind; uniform float uSway; uniform float uPx;',
    'uniform vec3 uWarmPos; uniform float uWarm; uniform vec3 uMoon;',
    'uniform vec3 uBoxMin; uniform vec3 uBoxSize; uniform float uAlpha; uniform float uFlutter;',
    'varying float vA; varying vec3 vCol;',
    'void main(){',
    '  float spd = aProp.y;',
    '  float ph = aSeed.w * 6.2831853;',
    '  float y = uBoxSize.y - mod(aSeed.y * uBoxSize.y + uFall * spd, uBoxSize.y);',
    '  vec3 p = uBoxMin + vec3(aSeed.x * uBoxSize.x, y, aSeed.z * uBoxSize.z);',
    /* турбулентность: два несоизмеримых синусных поля по пространству и времени
       (дешёвый «завиток»), плюс быстрое кружение самой снежинки */
    '  vec2 sw = vec2(sin(uTime * 0.9 * spd + p.y * 0.55 + ph) + 0.5 * sin(uTime * 2.1 + p.z * 0.8 + ph * 1.7),',
    '                 cos(uTime * 0.7 * spd + p.y * 0.43 + ph * 1.3) + 0.5 * cos(uTime * 1.7 + p.x * 0.6 + ph));',
    '  p.x += uWind * (0.7 + 0.3 * spd) + sw.x * 0.22 * uSway;',
    '  p.z += sw.y * 0.16 * uSway;',
    '  p.x += uFlutter * sin(uTime * 3.1 * spd + ph * 3.0);',
    '  p.z += uFlutter * cos(uTime * 2.7 * spd + ph * 2.0);',
    '  float rx = mod(p.x - uBoxMin.x, uBoxSize.x);',
    '  p.x = uBoxMin.x + rx;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  float d = -mv.z;',
    '  float sz = aProp.x * uPx / max(d, 0.3);',
    '  gl_PointSize = clamp(sz, 1.0, 110.0);',
    /* мельче 1.5 px — гасим яркость, а не мерцаем */
    '  float sub = clamp(sz / 1.5, 0.0, 1.0);',
    '  float edge = smoothstep(0.0, 1.2, y) * (1.0 - smoothstep(uBoxSize.y - 2.0, uBoxSize.y, y))',
    '             * smoothstep(0.0, 0.08, rx / uBoxSize.x) * (1.0 - smoothstep(0.92, 1.0, rx / uBoxSize.x));',
    '  float near = smoothstep(0.7, 1.8, d);',
    '  float haze = 1.0 - 0.75 * smoothstep(25.0, 95.0, d);',
    '  vec3 wv = p - uWarmPos;',
    '  float warm = clamp(uWarm * exp(-dot(wv, wv) / 70.0), 0.0, 0.85);',
    '  float fwd = pow(max(dot(normalize(p - cameraPosition), uMoon), 0.0), 4.0);',
    '  vCol = mix(vec3(0.78, 0.86, 0.98) * (1.0 + 0.18 * fwd), vec3(1.0, 0.70, 0.40), warm);',
    '  vA = uAlpha * sub * edge * near * haze * (0.75 + 0.25 * aSeed.w) * (1.0 + 0.6 * fwd + 0.8 * warm);',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  const FALL_FRAG = [
    'varying float vA; varying vec3 vCol;',
    'void main(){',
    '  vec2 uv = gl_PointCoord - 0.5;',
    '  float r = length(uv);',
    '#ifdef BOKEH',
    /* расфокус: ровный диск со слегка светлым краем */
    '  float a = smoothstep(0.5, 0.40, r) * (0.82 + 0.18 * smoothstep(0.22, 0.44, r));',
    '#else',
    '  float a = exp(-r * r * 18.0);',
    '#endif',
    '  gl_FragColor = vec4(vCol, a * vA);',
    '  #include <tonemapping_fragment>',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  const FALL_LAYERS = [
    /* чёткие хлопья среднего плана */
    { n: softGL ? 420 : 1100, extra: 1.7, min: [-40, 0, -48], size: [80, 22, 52], s: [0.045, 0.10], v: [0.6, 1.6], a: 0.62, fl: 0.035 },
    /* мелкая дальняя пыль: глубина долины */
    { n: softGL ? 240 : 650, extra: 1.5, min: [-60, 0, -82], size: [120, 30, 36], s: [0.09, 0.17], v: [0.5, 1.2], a: 0.42, fl: 0.0 },
    /* редкие крупные боке у камеры: 3–8.5 м от объектива, не крупнее ~55 px */
    { n: softGL ? 14 : 38, extra: 1.6, min: [-6, 0.4, 0.5], size: [12, 6.0, 5.5], s: [0.08, 0.16], v: [0.25, 0.65], a: 0.12, fl: 0.05, bokeh: true }
  ];
  if (isMobile) FALL_LAYERS.forEach(function (L) { L.n = Math.round(L.n * 0.5); });
  const flakes = [];
  (function buildSnowfall() {
    const rnd = rand(313);
    FALL_LAYERS.forEach(function (L) {
      const n = Math.round(L.n * L.extra);
      const seed = new Float32Array(n * 4);
      const prop = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = rnd();
        prop[i * 2] = L.s[0] + Math.pow(rnd(), 1.7) * (L.s[1] - L.s[0]);
        prop[i * 2 + 1] = L.v[0] + rnd() * (L.v[1] - L.v[0]);
      }
      const g = new THREE.BufferGeometry();
      /* position не используется шейдером, но нужен three для числа вершин */
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
      g.setAttribute('aProp', new THREE.BufferAttribute(prop, 2));
      g.setDrawRange(0, L.n);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        defines: L.bokeh ? { BOKEH: 1 } : {},
        uniforms: Object.assign({
          uBoxMin: { value: new THREE.Vector3(L.min[0], L.min[1], L.min[2]) },
          uBoxSize: { value: new THREE.Vector3(L.size[0], L.size[1], L.size[2]) },
          uAlpha: { value: L.a },
          uFlutter: { value: L.fl }
        }, fallU),
        vertexShader: FALL_VERT,
        fragmentShader: FALL_FRAG
      });
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false;
      scene.add(pts);
      flakes.push({ geo: g, mat: mat, a: L.a, base: L.n, n: n });
    });
  })();

  function updateSnowfall(dt) {
    fallU.uFall.value += (1 + 1.3 * fx.blizz) * dt;
    fallU.uWind.value += (pointer.x * 0.2 + fx.blizz * 3.2) * dt * 1.6;
    fallU.uSway.value = 1 + 2.2 * fx.blizz;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.geo.setDrawRange(0, f.base + Math.round((f.n - f.base) * fx.blizz));
      f.mat.uniforms.uAlpha.value = f.a * (1 + 0.3 * fx.blizz);
    }
  }

  /* ---------------- позёмка: ветровой снег у самой поверхности ---------------- */

  const SPIN = softGL ? 360 : 1100;
  const SPIN_BASE = Math.round(SPIN * 0.55);
  const SP_X0 = -36, SP_X1 = 36, SP_Z0 = -50, SP_Z1 = 5;
  /* высоты рельефа сеткой 0.5 м: позёмке не нужно звать terrainHeight каждый кадр */
  const LUT_S = 0.5;
  const LUT_W = Math.ceil((SP_X1 - SP_X0) / LUT_S) + 2;
  const LUT_H = Math.ceil((SP_Z1 - SP_Z0) / LUT_S) + 2;
  const groundLut = new Float32Array(LUT_W * LUT_H);
  for (let j = 0; j < LUT_H; j++) {
    for (let i = 0; i < LUT_W; i++) groundLut[j * LUT_W + i] = terrainHeight(SP_X0 + i * LUT_S, SP_Z0 + j * LUT_S);
  }
  function groundAt(x, z) {
    const gx = (x - SP_X0) / LUT_S, gz = (z - SP_Z0) / LUT_S;
    const i = Math.max(0, Math.min(LUT_W - 2, Math.floor(gx)));
    const j = Math.max(0, Math.min(LUT_H - 2, Math.floor(gz)));
    const tx = Math.min(1, Math.max(0, gx - i)), tz = Math.min(1, Math.max(0, gz - j));
    const k = j * LUT_W + i;
    const a = groundLut[k], b = groundLut[k + 1], c = groundLut[k + LUT_W], d = groundLut[k + LUT_W + 1];
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  }

  const spinPos = new Float32Array(SPIN * 3);
  const spinLift = new Float32Array(SPIN);
  const spinSpd = new Float32Array(SPIN);
  const spinPh = new Float32Array(SPIN);
  const spinAttr = new Float32Array(SPIN * 2);   /* длина штриха (м), зерно */
  (function buildSpin() {
    const rnd = rand(911);
    for (let i = 0; i < SPIN; i++) {
      const z = SP_Z1 - Math.pow(rnd(), 1.6) * (SP_Z1 - SP_Z0);   /* гуще у камеры */
      const x = SP_X0 + rnd() * (SP_X1 - SP_X0);
      spinLift[i] = 0.04 + Math.pow(rnd(), 2.2) * 0.7;              /* в основном у самого наста */
      spinSpd[i] = 0.7 + rnd() * 0.6;
      spinPh[i] = rnd() * 100;
      spinPos[i * 3] = x;
      spinPos[i * 3 + 1] = groundAt(x, z) + spinLift[i];
      spinPos[i * 3 + 2] = z;
      spinAttr[i * 2] = 0.05 + rnd() * 0.11;
      spinAttr[i * 2 + 1] = rnd();
    }
  })();
  const spinGeo = new THREE.BufferGeometry();
  spinGeo.setAttribute('position', new THREE.BufferAttribute(spinPos, 3).setUsage(THREE.DynamicDrawUsage));
  spinGeo.setAttribute('aSp', new THREE.BufferAttribute(spinAttr, 2));
  spinGeo.setDrawRange(0, SPIN_BASE);
  const spinMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uPx: shedMat.uniforms.uPx,
      uTime: uSceneTime,
      uAlpha: { value: 0.22 },
      uStretch: { value: 1 },
      uWarmPos: { value: warmSrcPos },
      uWarm: snowUniforms.uWarm,
      uWispC: { value: new THREE.Vector2(0, 1) }
    },
    vertexShader: [
      'attribute vec2 aSp;',
      'uniform float uPx; uniform float uTime; uniform float uAlpha; uniform float uStretch;',
      'uniform vec3 uWarmPos; uniform float uWarm; uniform vec2 uWispC;',
      'varying float vA; varying float vWarm; varying float vStretch;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  float d = max(0.5, -mv.z);',
      '  gl_PointSize = clamp(aSp.x * 2.2 * uPx / d, 1.5, 48.0);',
      '  float flick = 0.65 + 0.35 * sin(uTime * (1.3 + aSp.y * 2.0) + aSp.y * 40.0);',
      /* свет окон собора: 3D-спад; подсвеченные окнами частицы не гаснут с дальностью */
      '  vec3 wv = position - uWarmPos;',
      '  vWarm = uWarm * exp(-dot(wv, wv) / 60.0);',
      '  float far = 1.0 - smoothstep(38.0, 70.0, d);',
      '  vA = uAlpha * flick * smoothstep(2.0, 6.0, d) * mix(far, 1.0, clamp(vWarm * 1.4, 0.0, 1.0));',
      '#ifdef WISP',
      /* шлейф с утёса: плавно появляется и тает на краях полосы (без «телепорта») */
      '  vA *= 1.0 - smoothstep(0.6, 1.0, abs(position.x - uWispC.x) / uWispC.y);',
      '#endif',
      '  vStretch = uStretch;',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'varying float vA; varying float vWarm; varying float vStretch;',
      'void main(){',
      '  vec2 uv = gl_PointCoord - 0.5;',
      /* штрих, вытянутый по ветру: длинный по x, тонкий по y */
      '  float a = exp(-(uv.x * uv.x * 9.0 / vStretch + uv.y * uv.y * 70.0)) * vA;',
      '  vec3 col = mix(vec3(0.72, 0.80, 0.92), vec3(1.0, 0.70, 0.38), clamp(vWarm, 0.0, 1.0));',
      '  gl_FragColor = vec4(col, a);',
      '}'
    ].join('\n')
  });
  const spinPts = new THREE.Points(spinGeo, spinMat);
  spinPts.frustumCulled = false;
  scene.add(spinPts);

  /* у собора ветер срывает снег с кромки утёса: шлейф проходит перед окнами
     и подсвечивается их тёплым светом */
  const WISP = softGL ? 40 : 110;
  const WISP_BASE = Math.round(WISP * 0.55);
  const WX0 = CLIFF_X - 7, WX1 = CLIFF_X + 9;
  const wispPos = new Float32Array(WISP * 3);
  const wispLift = new Float32Array(WISP);
  const wispSpd = new Float32Array(WISP);
  const wispPh = new Float32Array(WISP);
  const wispAttr = new Float32Array(WISP * 2);
  (function buildWisps() {
    const rnd = rand(1213);
    for (let i = 0; i < WISP; i++) {
      wispPos[i * 3] = WX0 + rnd() * (WX1 - WX0);
      wispPos[i * 3 + 2] = CLIFF_Z + 5 + rnd() * 5;     /* перед фасадом, не внутри собора */
      wispLift[i] = 0.3 + Math.pow(rnd(), 1.4) * 4.5;
      wispSpd[i] = 0.6 + rnd() * 0.7;
      wispPh[i] = rnd() * 100;
      wispPos[i * 3 + 1] = CLIFF_TOP_Y + wispLift[i];
      wispAttr[i * 2] = 0.07 + rnd() * 0.12;
      wispAttr[i * 2 + 1] = rnd();
    }
  })();
  const wispGeo = new THREE.BufferGeometry();
  wispGeo.setAttribute('position', new THREE.BufferAttribute(wispPos, 3).setUsage(THREE.DynamicDrawUsage));
  wispGeo.setAttribute('aSp', new THREE.BufferAttribute(wispAttr, 2));
  wispGeo.setDrawRange(0, WISP_BASE);
  spinMat.uniforms.uWispC.value.set((WX0 + WX1) * 0.5, (WX1 - WX0) * 0.5);
  const wispMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: { WISP: 1 },
    uniforms: spinMat.uniforms,
    vertexShader: spinMat.vertexShader,
    fragmentShader: spinMat.fragmentShader
  });
  const wispPts = new THREE.Points(wispGeo, wispMat);
  wispPts.frustumCulled = false;
  scene.add(wispPts);

  function updateSpindrift(dt, windSpin) {
    const n = SPIN_BASE + Math.round((SPIN - SPIN_BASE) * fx.blizz);
    spinGeo.setDrawRange(0, n);
    const span = SP_X1 - SP_X0;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const z = spinPos[i3 + 2];
      /* порывы бегут волной вдоль долины */
      const gust = 0.55 + 0.45 * Math.sin(time * 0.8 - spinPos[i3] * 0.12 + z * 0.21);
      let x = spinPos[i3] + windSpin * spinSpd[i] * (0.4 + 0.6 * gust) * dt * 1.8;
      if (x > SP_X1) x -= span; else if (x < SP_X0) x += span;
      spinPos[i3] = x;
      spinPos[i3 + 1] = groundAt(x, z) + spinLift[i] * (0.8 + 0.4 * gust) + Math.sin(time * 2.1 + spinPh[i]) * 0.03;
    }
    spinGeo.attributes.position.needsUpdate = true;

    const nw = WISP_BASE + Math.round((WISP - WISP_BASE) * fx.blizz);
    wispGeo.setDrawRange(0, nw);
    const wspan = WX1 - WX0;
    for (let i = 0; i < nw; i++) {
      const i3 = i * 3;
      const gust = 0.55 + 0.45 * Math.sin(time * 0.9 + wispPh[i]);
      let x = wispPos[i3] + windSpin * wispSpd[i] * (0.4 + 0.6 * gust) * dt * 1.4;
      if (x > WX1) x -= wspan; else if (x < WX0) x += wspan;
      wispPos[i3] = x;
      /* шлейф оседает по ветру от кромки */
      const k = (x - WX0) / wspan;
      wispPos[i3 + 1] = CLIFF_TOP_Y + wispLift[i] * (1 - 0.35 * k) + Math.sin(time * 1.7 + wispPh[i]) * 0.12;
    }
    wispGeo.attributes.position.needsUpdate = true;
    spinMat.uniforms.uAlpha.value = 0.22 + 0.30 * fx.blizz;
    spinMat.uniforms.uStretch.value = 1 + 1.2 * fx.blizz;
  }

  /* ---------------- курсор: аналитика, без Raycaster ---------------- */

  const cursorPt = new THREE.Vector3();
  const hitUv = { u: 0, v: 0 };
  let havePrevUv = false, prevU = 0, prevV = 0;
  let lastNdcX = 0, lastNdcY = 0, haveLastNdc = false;
  /* очередь штампов на ближайший шаг симуляции */
  let segCount = 0;
  const crater = { on: false, u: 0, v: 0, s: 1, age: 0, life: 0 };
  function queueSeg(ua, va, ub, vb) {
    /* один отрезок-капсула за кадр: начало первого события, конец последнего —
       никаких наложенных круглых штампов и колец на валике */
    if (segCount === 0) segBuf[0].set(ua, va, ub, vb);
    else { segBuf[0].z = ub; segBuf[0].w = vb; }
    segCount = 1;
  }

  function inStampZone(u, v) {
    /* v=0 is the camera-side edge of the field: only a micro margin there */
    return u >= 0.10 && u <= 0.90 && v >= 0.01 && v <= 0.90;
  }

  function projectToSnow() {
    const rayDir = _rayD;
    if (rayDir.y > -0.02) return null;
    let t = (0 - camera.position.y) / rayDir.y;
    let x = 0, z = 0, h = 0;
    for (let i = 0; i < 3; i++) {
      x = camera.position.x + rayDir.x * t;
      z = camera.position.z + rayDir.z * t;
      if (z < FAR_Z || Math.abs(x) > FIELD_W * 0.5) return null;
      if (z > NEAR_Z - 0.05) z = NEAR_Z - 0.05;   /* bottom edge: clicks at the screen rim */
      /* рисуем только в центральной долине: боковые склоны и дальний вал не интерактивны */
      if (Math.abs(x) > 24 || z < -52) return null;
      h = terrainHeight(x, z);
      t = (h - camera.position.y) / rayDir.y;
    }
    cursorPt.set(x, h, z);
    hitUv.u = x / FIELD_W + 0.5;
    hitUv.v = (z - NEAR_Z) / (FAR_Z - NEAR_Z);
    return hitUv;
  }

  // Latest coordinates win for hover/trails. A queued left click takes one
  // frame's ray budget at its own coordinates, even with a stationary mouse.
  let pointerDirty = false, pointerDown = false, pointerCut = false;
  let moveX = 0, moveY = 0, downX = 0, downY = 0;

  function overUi(e) {
    return !!(e.target && e.target.closest &&
      e.target.closest('a, button, input, select, textarea, .hero-actions, .hero-pill, .nav, .cta-row'));
  }

  function cutPointer() {
    pointerCut = true;
    pointerDirty = false;
  }

  function processPointer() {
    if (pointerCut) { pointerCut = false; havePrevUv = false; haveLastNdc = false; }
    if (!pointerDown && !pointerDirty) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pressed = pointerDown;
    const x = pressed ? downX : moveX, y = pressed ? downY : moveY;
    const nx = ((x - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((y - rect.top) / rect.height) * 2;
    // If a different hover point arrived after the click, consume it next
    // frame so neither the click nor a fast swipe gets lost.
    if (!pressed || (moveX === x && moveY === y)) pointerDirty = false;
    pointerDown = false;
    pointer.x = nx;
    pointer.y = ny;
    pointerRay(nx, ny);
    const touchesTree = touchPines(pressed ? 0.02 : (haveLastNdc ? nx - lastNdcX : 0),
                                   pressed ? -0.02 : (haveLastNdc ? ny - lastNdcY : 0),
                                   pressed ? 2.6 : 1);
    lastNdcX = nx; lastNdcY = ny; haveLastNdc = true;
    if (pressed && touchesTree) return;
    const uv = projectToSnow();
    if (!uv || !inStampZone(uv.u, uv.v)) { havePrevUv = false; return; }
    if (pressed) {
      crater.on = true; crater.u = uv.u; crater.v = uv.v; crater.s = 1;
      crater.age = 0; crater.life = 7.5;
      spawnPuff(cursorPt.x, cursorPt.y, cursorPt.z);
    } else if (havePrevUv) {
      queueSeg(prevU, prevV, uv.u, uv.v);
      spawnDust(cursorPt.x, cursorPt.y, cursorPt.z, 2);
    }
    havePrevUv = true; prevU = uv.u; prevV = uv.v;
  }

  hero.addEventListener('pointermove', function (e) {
    if (overUi(e)) { cutPointer(); return; }
    moveX = e.clientX; moveY = e.clientY; pointerDirty = true;
  }, { passive: true });
  hero.addEventListener('pointerleave', cutPointer, { passive: true });
  hero.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || overUi(e)) return;
    downX = e.clientX; downY = e.clientY; pointerDown = true;
  }, { passive: true });

  /* ---------------- панель: «Сбросить следы» и «Метель» ---------------- */

  function clearTrails() {
    fx.clearT = 1.4;   /* ~1 с ускоренного затухания и сглаживания следов */
    cutPointer();
  }
  function setBlizzard(on) {
    fx.blizzTarget = on ? 1 : 0;
    const b = document.getElementById('blizzardBtn');
    if (b) b.setAttribute('aria-pressed', String(!!on));
    return !!on;
  }
  (function bindPill() {
    const clearBtn = document.getElementById('clearTrails');
    const blizBtn = document.getElementById('blizzardBtn');
    if (clearBtn) clearBtn.addEventListener('click', clearTrails);
    if (blizBtn) blizBtn.addEventListener('click', function () { setBlizzard(fx.blizzTarget < 0.5); });
    if (reduceMotion) hero.classList.add('is-static');   /* без анимации кнопкам нечего показать */
  })();

  /* ---------------- resize ---------------- */

  function resize() {
    const rect = hero.getBoundingClientRect();
    const W = Math.max(320, Math.round(rect.width));
    const H = Math.max(280, Math.round(rect.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (isMobile || softGL) ? 1 : 1.25));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    const portrait = (W / H) < 1.0;
    portraitTarget = portrait ? 1 : 0;
    portraitMix = portraitTarget;   /* без промежуточных кадров: кадр должен быть верным сразу */
    camera.fov = portrait ? 64 : (W < 700 ? 58 : 46);
    camera.updateProjectionMatrix();
    /* ставим позу сразу: в still-режиме и при повороте экрана кадр не ждёт анимации */
    if (portrait) { camera.position.copy(CAM_PORTRAIT); camera.quaternion.copy(CAM_QUAT_P); }
    else { camera.position.copy(CAM_BASE); camera.quaternion.copy(CAM_QUAT); }
    /* размер хлопьев осыпания в метрах → пиксели буфера */
    shedMat.uniforms.uPx.value = (H * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    uHalfH.value = H * renderer.getPixelRatio() * 0.5;
  }

  /* ---------------- кадр ---------------- */

  let raf = 0, lastTs = 0, fps = 0, fpsAcc = 0, fpsFrames = 0;
  let logicMs = 0, frameDt = 0;
  let camFrozen = false;   /* только debug: стабильный кадр для сравнения снимков */

  // Stop the ping-pong pass once the map is flat. At the shader's maximum
  // (0.90 m), d|h|/dt = -|h|/4.5 - 0.014 reaches zero in ~12.3 s;
  // diffusion only lowers the largest magnitude and clear accelerates it.
  let simRemaining = 0;
  function stepSim(dt) {
    if (!simOK) { segCount = 0; crater.on = false; return; }
    if (segCount || crater.life > 0) simRemaining = 13;
    if (simRemaining <= 0) return;
    simRemaining -= dt;
    const u = simMat.uniforms;
    u.uPrev.value = simRead.texture;
    u.uDt.value = dt;
    u.uSegCount.value = segCount;
    if (crater.life > 0) {
      crater.age += dt;
      const k = Math.max(0, 1 - crater.age / crater.life);
      u.uCrater.value.set(crater.u, crater.v, k > 0.001 ? 1 : 0, k);
      if (k <= 0.001) crater.life = 0;
    } else {
      u.uCrater.value.set(crater.u, crater.v, 0, 0);
    }
    renderer.setRenderTarget(simWrite);
    renderer.render(simScene, simCam);
    renderer.setRenderTarget(null);
    const tmp = simRead; simRead = simWrite; simWrite = tmp;
    snowUniforms.uHm.value = simRead.texture;
    segCount = 0;
    crater.on = false;
  }

  function stepLogic(dt) {
    const tA = DEBUG ? performance.now() : 0;
    time += dt;
    uSceneTime.value = time;

    processPointer();

    /* метель и сброс следов: плавные переходы */
    fx.blizz += (fx.blizzTarget - fx.blizz) * (1 - Math.exp(-dt / 0.9));
    if (fx.clearT > 0) fx.clearT = Math.max(0, fx.clearT - dt);
    simMat.uniforms.uClear.value = fx.clearT > 0 ? Math.min(1, fx.clearT / 0.35) : 0;
    scene.fog.density = FOG_DENSITY * (1 + 0.35 * fx.blizz);

    if (portraitTarget > 0 || portraitMix > 0.001) {
      portraitMix += (portraitTarget - portraitMix) * (1 - Math.exp(-dt * 4.5));
    }
    if (!camFrozen) {
      const tx = CAM_BASE.x + (CAM_PORTRAIT.x - CAM_BASE.x) * portraitMix + pointer.x * PARALLAX_X;
      const ty = CAM_BASE.y + (CAM_PORTRAIT.y - CAM_BASE.y) * portraitMix + pointer.y * PARALLAX_Y;
      const tz = CAM_BASE.z + (CAM_PORTRAIT.z - CAM_BASE.z) * portraitMix;
      camera.position.x += (tx - camera.position.x) * 0.05;
      camera.position.y += (ty - camera.position.y) * 0.05;
      camera.position.z += (tz - camera.position.z) * 0.05;
    }
    if (portraitMix > 0.001) camera.quaternion.slerpQuaternions(CAM_QUAT, CAM_QUAT_P, portraitMix);
    else camera.quaternion.copy(CAM_QUAT);

    stepSim(dt);

    updateSnowfall(dt);

    /* позёмка: частицы у наста + полосы по самому снегу (шейдер) */
    const windSpin = 0.9 + pointer.x * 0.5 + fx.blizz * 4.2;
    updateSpindrift(dt, windSpin);
    snowUniforms.uDriftOff.value += windSpin * dt * 1.2;
    snowUniforms.uDrift.value = 1 + 2.2 * fx.blizz;

    /* свечи в окнах собора: мягкая неровная пульсация (±~8 %) */
    const pulse = 1 + 0.05 * Math.sin(time * 1.7) * Math.sin(time * 0.63 + 1.1)
                    + 0.03 * Math.sin(time * 4.3 + Math.sin(time * 1.9) * 2.0);
    if (warmLight) warmLight.intensity = WARM_I * pulse;
    if (warmSpill) warmSpill.material.opacity = WARM_SPILL * pulse;
    if (warmGlow) warmGlow.material.opacity = WARM_GLOW * pulse;
    if (warmLight) snowUniforms.uWarm.value = pulse;

    let alive = 0;
    for (let i = 0; i < DUST; i++) {
      if (dustLife[i] <= 0) continue;
      alive++;
      dustLife[i] -= dt;
      const i3 = i * 3;
      dustVel[i3 + 1] -= 2.0 * dt;
      dustPos[i3] += dustVel[i3] * dt;
      dustPos[i3 + 1] += dustVel[i3 + 1] * dt;
      dustPos[i3 + 2] += dustVel[i3 + 2] * dt;
      if (dustLife[i] <= 0) dustPos[i3 + 1] = -999;
    }
    if (alive || dustMat.opacity > 0.01) {
      dustGeo.attributes.position.needsUpdate = true;
      dustMat.opacity = alive ? Math.min(0.42, 0.1 + alive / DUST * 1.2) : 0;
    }

    updateSway(dt);
    updateShed(dt);

    if (DEBUG) logicMs = logicMs * 0.9 + (performance.now() - tA) * 0.1;
  }

  /* диагностика: ?fps=1 показывает счётчик кадров и время кадра */
  const FPS_HUD = (function () {
    let on = false;
    try { on = new URLSearchParams(location.search).get('fps') === '1'; } catch (e) { on = false; }
    if (!on) return null;
    const d = document.createElement('div');
    d.id = 'fps-hud';
    d.style.cssText = 'position:fixed;left:12px;top:calc(var(--nav-h,64px) + 10px + env(safe-area-inset-top,0px));z-index:9999;' +
      'font:500 11.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.02em;' +
      'color:rgba(226,240,255,.86);background:rgba(6,10,18,.55);border:1px solid rgba(255,255,255,.12);' +
      'border-radius:8px;padding:5px 9px;' +
      'pointer-events:none;white-space:nowrap';
    d.textContent = 'FPS —';
    document.body.appendChild(d);
    return d;
  })();
  let hudAcc = 0, hudN = 0;
  function updateFps(dt) {
    if (!FPS_HUD) return;
    hudAcc += dt; hudN++;
    if (hudAcc >= 0.5) {
      const fps = hudN / hudAcc;
      FPS_HUD.textContent = 'FPS ' + fps.toFixed(1) + ' · ' + (1000 / fps).toFixed(1) + ' ms';
      hudAcc = 0; hudN = 0;
    }
  }

  function renderOnce() {
    renderFrame();
  }

  const staticScene = reduceMotion || STILL;
  let heroVisible = !('IntersectionObserver' in window);
  let modelsSettled = false, compiling = false, revealPending = false, revealed = false;
  let resizePending = true, staticRepaintPending = false;

  function canRender() {
    return heroVisible && !document.hidden;
  }

  function frame(ts) {
    raf = 0;
    if (!canRender()) return;
    const realDt = lastTs && ts > lastTs ? (ts - lastTs) / 1000 : 0;
    lastTs = ts;
    const dt = realDt ? Math.min(realDt, 0.05) : 0.016;
    if (DEBUG) frameDt = dt;
    if (realDt) updateFps(realDt);

    fpsAcc += realDt; if (realDt) fpsFrames++;
    if (fpsAcc >= 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

    stepLogic(dt);
    renderOnce();
    raf = requestAnimationFrame(frame);
  }

  function requestReveal() {
    revealPending = true;
    syncLifecycle();
  }

  function syncLifecycle() {
    if (!canRender()) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (staticScene && revealed) staticRepaintPending = true;
      return;
    }

    const resized = resizePending;
    if (resized) { resizePending = false; resize(); }
    if (!revealed && revealPending) {
      refreshShadows();
      renderOnce();
      // Objects, models and lights are static in world space. The camera
      // updates separately; snow and branch motion use buffers or uniforms.
      scene.matrixWorldAutoUpdate = false;
      revealed = true;
      canvas.classList.add('is-ready');
      models.readyMs = Math.round(performance.now());
    } else if (!revealed && modelsSettled && !compiling) {
      compiling = true;
      if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) {
        renderer.compileAsync(scene, camera).then(requestReveal, requestReveal);
      } else {
        renderer.compile(scene, camera);
        requestReveal();
      }
    } else if (revealed && staticScene && (resized || staticRepaintPending)) {
      staticRepaintPending = false;
      renderOnce();
    }

    if (revealed && !staticScene && !raf) {
      // The clock starts at resume, not at the last frame before hiding.
      lastTs = performance.now();
      fpsAcc = 0; fpsFrames = 0; hudAcc = 0; hudN = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  function requestResize() {
    resizePending = true;
    syncLifecycle();
  }

  if ('ResizeObserver' in window) {
    let resizeTimer = 0;
    const ro = new ResizeObserver(function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(requestResize, 110);
    });
    ro.observe(hero);
  } else {
    window.addEventListener('resize', requestResize);
  }

  if ('IntersectionObserver' in window) {
    const visibility = new IntersectionObserver(function (entries) {
      const entry = entries[entries.length - 1];
      heroVisible = entry.isIntersecting && entry.intersectionRatio >= 0.01;
      syncLifecycle();
    }, { threshold: 0.01 });
    visibility.observe(hero);
  }
  document.addEventListener('visibilitychange', syncLifecycle);

  Promise.all(modelLoads).then(function () {
    modelsSettled = true;
    syncLifecycle();
  });
  setTimeout(requestReveal, 15000);   /* зависшая сеть: первый видимый кадр не ждёт бесконечно */
  syncLifecycle();

  /* ---------------- debug ---------------- */

  if (DEBUG) {
    const r2 = function (v) { return Math.round(v * 100) / 100; };
    window.__snowHero = {
      ready: function () { return revealed && canvas.classList.contains('is-ready'); },
      stats: function () {
        return {
          mode: 'three:' + THREE.REVISION,
          sceneFrames: sceneFrames,
          frameDt: frameDt,
          rafActive: raf !== 0,
          heroVisible: heroVisible,
          sim: simOK ? 'gpu:' + SIM : 'off',
          softGL: softGL,
          fps: Math.round(fps * 10) / 10,
          logicMs: Math.round(logicMs * 100) / 100,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          cathTop: models.cathTopY || null,
          cliffTop: models.cliffTop || null,
          mountains: models.mountains || 0,
          trees: models.trees,
          treeInst: models.instances,
          models: models.loaded,
          failed: models.failed,
          readyMs: models.readyMs || null,
          shed: shedAlive,
          shadowType: renderer.shadowMap.type,
          shadowAuto: moonLight.shadow.autoUpdate,
          shadowPending: moonLight.shadow.needsUpdate,
          pixelRatio: renderer.getPixelRatio(),
          grid: [SEG_X, SEG_Z],
          blizz: Math.round(fx.blizz * 100) / 100,
          clearT: Math.round(fx.clearT * 100) / 100,
          warm: warmLight ? Math.round(warmLight.intensity * 100) / 100 : null,
          cam: [r2(camera.position.x), r2(camera.position.y)]
        };
      },
      /* след в world-координатах: ставит капсулу напрямую, без мыши */
      drawTrail: function (x0, z0, x1, z1, steps) {
        const n = steps || 10;
        for (let i = 0; i < n; i++) {
          const tA2 = i / n, tB2 = (i + 1) / n;
          const uA = (x0 + (x1 - x0) * tA2) / FIELD_W + 0.5;
          const vA = (z0 + (z1 - z0) * tA2 - NEAR_Z) / (FAR_Z - NEAR_Z);
          const uB = (x0 + (x1 - x0) * tB2) / FIELD_W + 0.5;
          const vB = (z0 + (z1 - z0) * tB2 - NEAR_Z) / (FAR_Z - NEAR_Z);
          if (!inStampZone(uA, vA) || !inStampZone(uB, vB)) continue;
          queueSeg(uA, vA, uB, vB);
          stepSim(0.016);
        }
        renderOnce();
        return 'ok';
      },
      setPointer: function (x, y) { pointer.x = x; pointer.y = y; return [x, y]; },
      craterAt: function (x, z) {
        const u = x / FIELD_W + 0.5, v = (z - NEAR_Z) / (FAR_Z - NEAR_Z);
        if (!inStampZone(u, v)) return 'out';
        crater.on = true; crater.u = u; crater.v = v; crater.s = 1;
        crater.age = 0; crater.life = 7.5;
        stepSim(0.016);
        renderOnce();
        return 'ok';
      },
      freezeCamera: function (on) { camFrozen = !!on; camera.position.copy(CAM_BASE); camera.updateMatrixWorld(); return camFrozen; },
      /* продвинуть физику без RAF (детерминированные кадры для проверки) */
      fpsHudTick: function (dt) { updateFps(dt || 0.016); return FPS_HUD ? FPS_HUD.textContent : null; },
      advance: function (sec, noRender) {
        let left = sec || 0.2;
        while (left > 0.0001) {
          const step = Math.min(1 / 60, left);
          stepLogic(step);
          left -= step;
        }
        if (!noRender) renderOnce();
        return { shed: shedAlive, branches: branchSlots.filter(function (b) { return b.age < BRANCH_LIFE; }).length };
      },
      branchInfo: function () {
        return {
          active: branchSlots.filter(function (b) { return b.age < BRANCH_LIFE; }).length,
          clear: clearSlots.filter(function (c) { return c.age < CLEAR_HOLD + CLEAR_BACK; }).length,
          shed: shedAlive,
          amp: uBranchPosArr.map(function (v) { return Math.round(v.w * 1000) / 1000; }),
          hits: branchSlots.filter(function (b) { return b.age < BRANCH_LIFE; }).map(function (b) { return [r2(b.wx), r2(b.wy), r2(b.wz)]; })
        };
      },
      /* экранные координаты крон: центр видимой кроны и полуширина в px */
      treeScreen: function () {
        const out = [];
        const v = new THREE.Vector3(), e = new THREE.Vector3();
        swayTrees.forEach(function (t, i) {
          const yc = t.y0 + (t.y1 - t.y0) * 0.35;
          v.set(t.ax, yc, t.az).project(camera);
          e.set(t.ax + t.R * 0.6, yc, t.az).project(camera);
          if (v.z > 1) return;
          out.push({ i: i, x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth), y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight),
                     r: Math.round(Math.abs(e.x - v.x) * 0.5 * window.innerWidth), R: r2(t.R), H: r2(t.y1 - t.y0) });
        });
        return out;
      },
      pineBounds: function () {
        const seen = {};
        return snowMats.map(function (mm) {
          const u = mm.userData.treeU;
          return { maxR: +u.uTreeMaxR.value.toFixed(3), minY: +u.uTreeMinY.value.toFixed(3), maxY: +u.uTreeMaxY.value.toFixed(3) };
        }).filter(function (b) { const k = b.maxR + '/' + b.maxY; if (seen[k]) return false; seen[k] = 1; return true; });
      },
      uProbe: function () {
        const sh = snowMats[0] && snowMats[0].userData.shader;
        return {
          hasShader: !!sh,
          vert: sh ? sh.vertexShader.indexOf('uBranchPos') !== -1 : false,
          frag: sh ? sh.fragmentShader.indexOf('uSnowClear') !== -1 : false,
          maxR: sh ? sh.uniforms.uTreeMaxR.value : null
        };
      },
      pulse: function (x, y, z, sx, sy, sz) {
        let best = null, bd = Infinity;
        swayTrees.forEach(function (t) { const d = Math.hypot(t.ax - x, t.az - z); if (d < bd) { bd = d; best = t; } });
        if (!best) return 'no-tree';
        pushBranch(new THREE.Vector3(x, y, z), new THREE.Vector3(sx || 0, sy || 0.4, sz || 0).normalize(), 1.0, best);
        return 'ok';
      },
      blizzard: function (on) { return setBlizzard(on); },
      clearTrails: function () { clearTrails(); return 'ok'; },
      /* текущие углы пружин (рад) по слотам: проверка предела BRANCH_YAW */
      bendInfo: function () {
        return branchSlots.map(function (b, i) {
          const amp = uBranchPosArr[i].w;
          return { yaw: Math.round(amp * b.yaw * BRANCH_YAW * 10000) / 10000, pitch: Math.round(amp * b.pitch * BRANCH_PITCH * 10000) / 10000, age: Math.round(b.age * 100) / 100 };
        }).filter(function (s) { return s.age < BRANCH_LIFE; });
      },
      /* экранная проекция мировой точки — для проверки кадрирования */
      project: function (x, y, z) {
        const v = new THREE.Vector3(x, y, z).project(camera);
        return [Math.round((v.x * 0.5 + 0.5) * window.innerWidth),
                Math.round((-v.y * 0.5 + 0.5) * window.innerHeight)];
      },
      /* покрытие теневой камеры: где лежат ели и собор в её координатах */
      lightSpace: function () {
        const cam = moonLight.shadow.camera;
        moonLight.updateMatrixWorld(); moonLight.target.updateMatrixWorld();
        cam.position.setFromMatrixPosition(moonLight.matrixWorld);
        cam.lookAt(moonLight.target.getWorldPosition(new THREE.Vector3()));
        cam.updateMatrixWorld();
        const inv = cam.matrixWorldInverse;
        const pts = [];
        swayTrees.forEach(function (t) { pts.push([t.ax, t.y1, t.az], [t.ax, t.y0, t.az]); });
        const v = new THREE.Vector3();
        let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, out = 0;
        pts.forEach(function (p) {
          v.set(p[0], p[1], p[2]).applyMatrix4(inv);
          mnx = Math.min(mnx, v.x); mxx = Math.max(mxx, v.x); mny = Math.min(mny, v.y); mxy = Math.max(mxy, v.y);
          if (v.x < cam.left || v.x > cam.right || v.y < cam.bottom || v.y > cam.top) out++;
        });
        return { x: [r2(mnx), r2(mxx)], y: [r2(mny), r2(mxy)], outside: out, of: pts.length };
      },
      /* все 12 исходных GLB: HTTP + полный разбор (Draco, WebP) */
      verifyModels: function () {
        const names = ['cathedral-cliff', 'gothic-cathedral', 'gothic-lantern', 'mountain-range', 'ridge', 'snow-fence',
                       'snow-pine-a', 'snow-pine-b', 'snow-rocks', 'tower', 'tree-a', 'tree-b'];
        return Promise.all(names.map(function (n) {
          const url = 'assets/models/' + n + '.glb';
          return fetch(url, { method: 'HEAD' }).then(function (r) {
            return loader.loadAsync(url).then(function (g) {
              let verts = 0;
              g.scene.traverse(function (o) { if (o.isMesh) verts += o.geometry.attributes.position.count; });
              return { name: n, http: r.status, ok: true, verts: verts };
            }, function (e) { return { name: n, http: r.status, ok: false, err: String(e) }; });
          });
        }));
      },
      renderNow: function () { renderOnce(); return 'ok'; },
      /* экранная точка → uv карты следов (для проб глубины в тестах) */
      snowUv: function (px, py) {
        const rect = canvas.getBoundingClientRect();
        pointerRay(((px - rect.left) / rect.width) * 2 - 1, 1 - ((py - rect.top) / rect.height) * 2);
        const uv = projectToSnow();
        return uv ? [uv.u, uv.v, r2(cursorPt.x), r2(cursorPt.y), r2(cursorPt.z)] : null;
      },
      simProbe: function (u, v) {
        if (!simOK) return 'no-sim';
        const buf = new Uint16Array(4);
        renderer.readRenderTargetPixels(simRead, Math.floor(u * (SIM - 1)), Math.floor(v * (SIM - 1)), 1, 1, buf);
        const half = (function (h) {
          const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
          if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
          if (e === 31) return f ? NaN : s * Infinity;
          return s * Math.pow(2, e - 15) * (1 + f / 1024);
        })(buf[0]);
        return Math.round(half * 10000) / 10000;
      }
    };
  }
}



