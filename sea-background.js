import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uQuality;
  uniform float uWaveScale;

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vCrest;

  const float PI = 3.14159265359;
  const float GRAVITY = 9.81;

  void addWave(
    vec3 base,
    vec2 direction,
    float wavelength,
    float amplitude,
    float steepness,
    float speed,
    inout vec3 displaced,
    inout vec3 tangent,
    inout vec3 binormal,
    inout float crest
  ) {
    vec2 d = normalize(direction);
    float a = amplitude * uWaveScale;
    float k = 2.0 * PI / wavelength;
    float omega = sqrt(GRAVITY * k) * speed;
    // Keep the irregular wave directions, then advect the whole field from
    // screen-right to screen-left like the reference footage.
    vec2 advectedPosition = base.xz + vec2(uTime * 0.82, 0.0);
    float phase = k * dot(d, advectedPosition) - omega * uTime * 0.22;
    float sine = sin(phase);
    float cosine = cos(phase);
    float horizontal = steepness * a;

    displaced.xz += d * horizontal * cosine;
    displaced.y += a * sine;

    tangent += vec3(
      -d.x * d.x * horizontal * k * sine,
      d.x * a * k * cosine,
      -d.x * d.y * horizontal * k * sine
    );
    binormal += vec3(
      -d.x * d.y * horizontal * k * sine,
      d.y * a * k * cosine,
      -d.y * d.y * horizontal * k * sine
    );
    crest += max(sine, 0.0) * a;
  }

  void main() {
    vec3 base = position;
    vec3 displaced = base;
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    float crest = 0.0;

    addWave(base, vec2(0.94, 0.34), 10.9, 0.21, 0.18, 0.76, displaced, tangent, binormal, crest);
    addWave(base, vec2(-0.68, 0.74), 7.9, 0.145, 0.15, 0.90, displaced, tangent, binormal, crest);
    addWave(base, vec2(0.25, 0.97), 5.8, 0.095, 0.13, 1.04, displaced, tangent, binormal, crest);

    if (uQuality > 0.5) {
      addWave(base, vec2(0.98, -0.18), 4.35, 0.052, 0.10, 1.16, displaced, tangent, binormal, crest);
      addWave(base, vec2(-0.16, 0.99), 3.25, 0.029, 0.075, 1.30, displaced, tangent, binormal, crest);
      addWave(base, vec2(-0.82, -0.57), 2.55, 0.018, 0.055, 1.38, displaced, tangent, binormal, crest);
      addWave(base, vec2(0.58, -0.81), 2.05, 0.012, 0.040, 1.46, displaced, tangent, binormal, crest);
    }

    vec3 localNormal = normalize(cross(binormal, tangent));
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
    vWaveHeight = displaced.y;
    vCrest = crest;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uDetail;
  uniform sampler2D uFlowTexture;
  uniform vec2 uResolution;
  uniform vec3 uCameraPosition;
  uniform vec3 uSunDirection;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uFarColor;
  uniform vec3 uSkyColor;
  uniform vec3 uRidgeColor;
  uniform vec3 uSunColor;

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vCrest;

  mat2 rotation(float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return mat2(c, -s, s, c);
  }

  vec4 sampleDetail(vec2 p, float scale, float angle, vec2 velocity) {
    mat2 turn = rotation(angle);
    vec2 uv = turn * p * scale + velocity * uTime;
    vec4 sampleValue = texture2D(uFlowTexture, uv);
    vec2 gradient = rotation(-angle) * (sampleValue.rg * 2.0 - 1.0);
    return vec4(gradient, sampleValue.ba * 2.0 - 1.0);
  }

  void main() {
    vec2 p = vWorldPosition.xz;
    vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    float distanceLight = smoothstep(0.0, 1.0, screenUv.y);

    vec2 stretchedP = vec2(p.x * 0.92, p.y);
    vec4 drift = sampleDetail(stretchedP, 0.013, -0.10, vec2(0.0080, -0.0012));
    vec2 warpedP = stretchedP + drift.xy * 0.66;
    vec4 detailA = sampleDetail(warpedP, 0.074, 0.035, vec2(0.0200, -0.0030));
    vec2 foldedP = warpedP + detailA.xy * 0.24;
    vec4 detailB = sampleDetail(foldedP, 0.145, -0.23, vec2(0.0300, 0.0045));
    vec4 detailC = sampleDetail(foldedP - detailB.xy * 0.10, 0.260, 0.29, vec2(0.0400, 0.0060));

    vec2 microGradient = detailA.xy * 0.192 + detailB.xy * 0.098;
    if (uDetail > 0.5) {
      microGradient += detailC.xy * 0.043;
    }
    microGradient *= mix(1.62, 0.76, distanceLight);

    vec3 normal = normalize(vWorldNormal + vec3(-microGradient.x, 0.0, -microGradient.y));
    vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);
    vec3 lightDirection = normalize(uSunDirection);
    vec3 halfVector = normalize(lightDirection + viewDirection);
    float facing = clamp(dot(normal, viewDirection), 0.0, 1.0);
    float fresnel = 0.02 + 0.78 * pow(1.0 - facing, 5.0);

    float textureHeight = detailA.z * 0.50 + detailB.w * 0.32 + detailC.z * 0.18;
    float heightLight = clamp(vWaveHeight * 0.25 + textureHeight * 0.125, -0.18, 0.24);
    float farMix = smoothstep(0.03, 0.98, distanceLight);
    vec3 water = mix(uDeepColor, uMidColor, 0.24 + farMix * 0.42);
    water = mix(water, uFarColor, farMix * farMix * 0.28);
    water += uMidColor * max(heightLight, 0.0) * 0.46;
    water *= 1.0 + min(heightLight, 0.0) * 0.11;
    float basinShadow = 1.0 - smoothstep(-0.15, 0.015, heightLight);
    water *= 1.0 - basinShadow * 0.12;
    vec3 fillDirection = normalize(vec3(-0.42, 0.82, -0.38));
    float surfaceLight = clamp(dot(normal, fillDirection) * 0.5 + 0.5, 0.0, 1.0);
    water *= mix(0.84, 1.10, surfaceLight);

    vec3 reflectedSky = mix(uMidColor, uSkyColor, 0.22 + farMix * 0.60);
    float slope = 1.0 - clamp(normal.y, 0.0, 1.0);
    vec3 coolDirection = normalize(vec3(-0.28, 0.92, -0.30));
    float broadSheen = pow(max(dot(normal, coolDirection), 0.0), 7.0);
    float skyAmount = clamp(fresnel * 0.78 + slope * 0.64 + broadSheen * 0.30, 0.0, 0.86);
    vec3 color = mix(water, reflectedSky, skyAmount);

    float crestMask = smoothstep(-0.24, 0.58, vWaveHeight + vCrest * 0.28);
    float coolSheen = pow(max(dot(normal, coolDirection), 0.0), 62.0);
    float ridgeBreakup = smoothstep(-0.10, 0.43, detailA.w + detailB.z * 0.45);
    float microSlope = length(microGradient);
    color += uRidgeColor * (
      coolSheen * (0.24 + ridgeBreakup * 0.58) * (0.36 + crestMask * 0.64)
      + broadSheen * 0.050
    );
    float crestTrace = smoothstep(0.022, 0.15, slope)
      * (1.0 - smoothstep(0.30, 0.56, slope))
      * smoothstep(-0.16, 0.36, textureHeight + vWaveHeight * 0.24);
    color += uRidgeColor
      * crestTrace
      * ridgeBreakup
      * (0.18 + crestMask * 0.82)
      * mix(0.135, 0.052, distanceLight);

    float normalToSun = max(dot(normal, halfVector), 0.0);
    float specularCore = pow(normalToSun, 260.0);
    float specularHalo = pow(normalToSun, 92.0);
    float reflectionCenter = 0.705 + drift.x * 0.012;
    float reflectionWidth = mix(0.060, 0.032, distanceLight);
    float sunColumn = exp(-pow((screenUv.x - reflectionCenter) / reflectionWidth, 2.0));
    float glintField = detailA.w * 0.28 + detailB.z * 0.42 + detailC.w * 0.30;
    float glintWave = sin(p.x * 1.70 + p.y * 0.38 + uTime * 0.72)
      * sin(p.y * 2.30 - p.x * 0.21 + uTime * 0.94);
    float glitterBreakup = smoothstep(0.48, 0.78, 0.5 + glintWave * 0.42 + glintField * 0.16);
    float shardMask = smoothstep(0.025, 0.16, slope)
      * (1.0 - smoothstep(0.34, 0.60, slope));
    float sunFragments = (specularCore * 4.4 + specularHalo * 0.46)
      * sunColumn
      * (0.08 + glitterBreakup * 0.92)
      * (0.30 + crestMask * 0.70);
    sunFragments += sunColumn
      * pow(normalToSun, 138.0)
      * shardMask
      * glitterBreakup
      * (0.32 + crestMask * 0.68)
      * 1.55;
    sunFragments += sunColumn
      * shardMask
      * glitterBreakup
      * smoothstep(0.025, 0.18, slope)
      * (0.24 + crestMask * 0.76)
      * 1.85;
    sunFragments += sunColumn
      * glitterBreakup
      * smoothstep(-0.12, 0.30, textureHeight + vWaveHeight * 0.24)
      * (0.18 + ridgeBreakup * 0.82)
      * 1.30;
    sunFragments *= mix(0.28, 1.0, distanceLight);
    color += uSunColor * sunFragments;

    float nearDepth = smoothstep(0.34, 0.0, screenUv.y);
    color = mix(color, uDeepColor, nearDepth * 0.015);
    gl_FragColor = vec4(color, 0.985);
  }
`;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeWaveSet(count, seed, minimumFrequency, maximumFrequency, spread, crossShare) {
  const random = seededRandom(seed);
  const waves = [];
  for (let index = 0; index < count; index += 1) {
    const crossWave = random() < crossShare;
    const preferredAngle = crossWave ? 0 : Math.PI * 0.5;
    const angle = preferredAngle + (random() - 0.5) * (crossWave ? spread * 1.7 : spread);
    const frequency = Math.round(
      minimumFrequency * Math.pow(maximumFrequency / minimumFrequency, random()),
    );
    let x = Math.round(Math.cos(angle) * frequency);
    let y = Math.round(Math.sin(angle) * frequency);
    if (x === 0 && y === 0) x = 1;
    const length = Math.hypot(x, y);
    waves.push({
      amplitude: (0.72 + random() * 0.56) / Math.pow(length, 1.26),
      phase: random() * Math.PI * 2,
      x,
      y,
    });
  }
  return waves;
}

function createFlowTexture(size) {
  const primaryWaves = makeWaveSet(28, 17321, 2, 13, 2.80, 0.45);
  const secondaryWaves = makeWaveSet(22, 91873, 4, 20, 3.14, 0.50);
  const primaryAmplitude = primaryWaves.reduce((sum, wave) => sum + wave.amplitude, 0);
  const primarySlope = primaryWaves.reduce((sum, wave) => sum + wave.amplitude * Math.hypot(wave.x, wave.y), 0);
  const secondaryAmplitude = secondaryWaves.reduce((sum, wave) => sum + wave.amplitude, 0);
  const data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      let height = 0;
      let gradientX = 0;
      let gradientY = 0;
      let secondaryHeight = 0;

      for (const wave of primaryWaves) {
        const phase = tau * (wave.x * u + wave.y * v) + wave.phase;
        const sine = Math.sin(phase);
        const cosine = Math.cos(phase);
        height += wave.amplitude * sine;
        gradientX += wave.amplitude * wave.x * cosine;
        gradientY += wave.amplitude * wave.y * cosine;
      }
      for (const wave of secondaryWaves) {
        const phase = tau * (wave.x * u + wave.y * v) + wave.phase;
        secondaryHeight += wave.amplitude * Math.sin(phase);
      }

      const offset = (y * size + x) * 4;
      data[offset] = Math.round((Math.tanh((gradientX / primarySlope) * 4.0) * 0.5 + 0.5) * 255);
      data[offset + 1] = Math.round((Math.tanh((gradientY / primarySlope) * 4.0) * 0.5 + 0.5) * 255);
      data[offset + 2] = Math.round((height / primaryAmplitude * 0.5 + 0.5) * 255);
      data[offset + 3] = Math.round((secondaryHeight / secondaryAmplitude * 0.5 + 0.5) * 255);
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function canUseWebGL2() {
  const canvas = document.createElement('canvas');
  return Boolean(canvas.getContext('webgl2'));
}

function getPixelRatio(width, height, lowPower) {
  const ratioLimit = lowPower ? 1.1 : 1.75;
  const pixelBudget = lowPower ? 1600 * 900 : 2560 * 1440;
  const budgetRatio = Math.sqrt(pixelBudget / Math.max(width * height, 1));
  return Math.max(0.65, Math.min(window.devicePixelRatio, ratioLimit, budgetRatio));
}

function initSeaBackground(host) {
  const pointer = { x: 0, y: 0 };

  if (!canUseWebGL2()) {
    host.classList.add('is-fallback');
    host.dataset.renderState = 'fallback';
    return;
  }

  const isTouchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
  const lowPower = isTouchDevice || navigator.hardwareConcurrency <= 4;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const geometrySegments = lowPower ? 76 : 168;
  let renderer;

  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !lowPower,
      powerPreference: 'high-performance',
    });
  } catch {
    host.classList.add('is-fallback');
    host.dataset.renderState = 'fallback';
    return;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000);
  camera.position.set(0, 9.6, 14.0);
  const lookAt = new THREE.Vector3(0, -0.26, -7.0);
  camera.lookAt(lookAt);

  const geometry = new THREE.PlaneGeometry(240, 240, geometrySegments, geometrySegments);
  geometry.rotateX(-Math.PI / 2);
  const flowTexture = createFlowTexture(lowPower ? 96 : 256);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    dithering: true,
    uniforms: {
      uTime: { value: 0 },
      uDetail: { value: lowPower || reducedMotion ? 0 : 1 },
      uQuality: { value: lowPower ? 0 : 1 },
      uWaveScale: { value: lowPower ? 0.82 : 1 },
      uFlowTexture: { value: flowTexture },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uCameraPosition: { value: camera.position.clone() },
      uSunDirection: { value: new THREE.Vector3(-0.82, 2.7, -1.72).normalize() },
      uDeepColor: { value: new THREE.Color('#0054a5') },
      uMidColor: { value: new THREE.Color('#008fd3') },
      uFarColor: { value: new THREE.Color('#28a5df') },
      uSkyColor: { value: new THREE.Color('#8dd9ee') },
      uRidgeColor: { value: new THREE.Color('#66c9ed') },
      uSunColor: { value: new THREE.Color('#ffd39a') },
    },
    vertexShader,
    fragmentShader,
  });
  scene.add(new THREE.Mesh(geometry, material));

  const drawingBufferSize = new THREE.Vector2();
  const motionScale = reducedMotion ? 0.14 : 0.82;
  let animationFrame = 0;
  let elapsedTime = 0;
  let lastFrameTime = performance.now();
  let currentX = 0;
  let currentY = 0;
  let contextAvailable = true;
  let activePixelRatio = 0;
  let active = host.closest('#app')?.dataset.currentScreen !== 'china';

  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    const pixelRatio = getPixelRatio(width, height, lowPower);
    if (Math.abs(pixelRatio - activePixelRatio) > 0.01) {
      activePixelRatio = pixelRatio;
      renderer.setPixelRatio(pixelRatio);
    }
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(drawingBufferSize);
    material.uniforms.uResolution.value.copy(drawingBufferSize);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  };

  const onPointerMove = (event) => {
    pointer.x = event.clientX / Math.max(window.innerWidth, 1) * 2 - 1;
    pointer.y = event.clientY / Math.max(window.innerHeight, 1) * 2 - 1;
  };

  const render = (now) => {
    if (!active || !contextAvailable || document.hidden) return;
    const delta = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;
    elapsedTime += delta * motionScale;
    currentX += (pointer.x - currentX) * 0.018;
    currentY += (pointer.y - currentY) * 0.018;
    camera.position.x = currentX * (lowPower ? 0.14 : 0.28);
    camera.position.y = 9.6 + currentY * 0.08;
    camera.position.z = 14.0 + currentY * 0.10;
    camera.lookAt(lookAt.x + currentX * 0.09, lookAt.y, lookAt.z);
    material.uniforms.uTime.value = elapsedTime;
    material.uniforms.uCameraPosition.value.copy(camera.position);
    renderer.render(scene, camera);
    animationFrame = requestAnimationFrame(render);
  };

  const startRendering = () => {
    cancelAnimationFrame(animationFrame);
    if (!active || !contextAvailable || document.hidden) return;
    lastFrameTime = performance.now();
    host.dataset.renderState = 'running';
    animationFrame = requestAnimationFrame(render);
  };

  const stopRendering = () => {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    host.dataset.renderState = 'paused';
  };

  const setActive = (nextActive) => {
    active = nextActive;
    host.classList.toggle('is-paused', !active);
    if (active) startRendering();
    else stopRendering();
  };

  const onScreenChange = (event) => setActive(event.detail.screen !== 'china');
  const onVisibilityChange = () => {
    if (document.hidden) stopRendering();
    else startRendering();
  };
  const onContextLost = (event) => {
    event.preventDefault();
    contextAvailable = false;
    stopRendering();
    host.classList.add('is-fallback');
  };
  const onContextRestored = () => {
    contextAvailable = true;
    host.classList.remove('is-fallback');
    resize();
    startRendering();
  };

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('lianshen:screenchange', onScreenChange);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
  document.addEventListener('visibilitychange', onVisibilityChange);
  resize();
  setActive(active);

  window.addEventListener('pagehide', () => {
    stopRendering();
    observer.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('lianshen:screenchange', onScreenChange);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    geometry.dispose();
    flowTexture.dispose();
    material.dispose();
    renderer.dispose();
  }, { once: true });
}

const seaBackground = document.querySelector('[data-sea-background]');
if (seaBackground) initSeaBackground(seaBackground);
