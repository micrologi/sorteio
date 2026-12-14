import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createNameCardTexture } from './cardTexture.js';

export const DRAW_DURATION_MS = 10000;

function easeOutCubic(x) {
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuart(x) {
  return 1 - Math.pow(1 - x, 4);
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function pickCryptoRandomIndex(length) {
  if (length <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - (maxUint32 % length);
  const buffer = new Uint32Array(1);
  let value;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return value % length;
}

export class DrawScene {
  constructor(container, { soundEngine, onTick, onComplete }) {
    this.container = container;
    this.soundEngine = soundEngine;
    this.onTick = onTick;
    this.onComplete = onComplete;

    this.mode = 'idle'; // 'idle' | 'drawing' | 'winner'
    this.names = [];
    this.cards = [];
    this.winnerIndex = -1;
    this.highlightedIndex = -1;

    this.drawStartTime = 0;
    this.lastScannerJumpTime = 0;
    this.vortexAngleOffset = 0;
    this.lastFrameTime = performance.now();
    this.entryStartTime = performance.now();

    this.cameraStartPos = new THREE.Vector3();
    this.cameraTargetPos = new THREE.Vector3(0, 0, 18);

    this.confettiParticles = [];
    this.shockwaves = [];

    this._initScene();
    this._initBackground();
    this._initCenterRings();
    this._bindEvents();
    this._animate();
  }

  _initScene() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#040714');
    this.scene.fog = new THREE.FogExp2('#040714', 0.014);

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 220);
    this.camera.position.set(0, 1.5, 19);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 38;
    this.controls.autoRotate = false;

    // Iluminação espacial
    const ambient = new THREE.AmbientLight('#b8c7ff', 1.25);
    this.scene.add(ambient);

    this.keyLight = new THREE.PointLight('#38bdf8', 35, 60);
    this.keyLight.position.set(10, 8, 12);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.PointLight('#a855f7', 35, 60);
    this.rimLight.position.set(-10, -6, -8);
    this.scene.add(this.rimLight);

    // Pós-processamento com Bloom sutil (mantém texto legível e bordas brilhantes)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.55, 0.78);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.cardsGroup = new THREE.Group();
    this.scene.add(this.cardsGroup);

    this.effectsGroup = new THREE.Group();
    this.scene.add(this.effectsGroup);
  }

  _initBackground() {
    // Campo de estrelas 3D em profundidade
    const starCount = 1400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color('#7dd3fc'),
      new THREE.Color('#c4b5fd'),
      new THREE.Color('#ffffff'),
      new THREE.Color('#67e8f9'),
    ];

    for (let i = 0; i < starCount; i++) {
      const r = 24 + Math.random() * 85;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const starMat = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    this.starField = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starField);
  }

  _initCenterRings() {
    this.ringsGroup = new THREE.Group();

    const ringSpecs = [
      { radius: 2.3, tube: 0.025, color: '#38bdf8', opacity: 0.35 },
      { radius: 3.1, tube: 0.02, color: '#818cf8', opacity: 0.28 },
      { radius: 3.9, tube: 0.018, color: '#2dd4bf', opacity: 0.22 },
    ];

    const initialRotations = [
      [Math.PI / 3, 0.35, 0.2],
      [-Math.PI / 4, 1.15, 0.55],
      [0.75, -0.85, 1.05],
    ];

    this.gyroRings = ringSpecs.map((spec, idx) => {
      const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 16, 96);
      const mat = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const rot = initialRotations[idx];
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      this.ringsGroup.add(mesh);
      return mesh;
    });

    // Núcleo luminoso central
    const coreGeo = new THREE.IcosahedronGeometry(0.55, 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    this.centerCore = new THREE.Mesh(coreGeo, coreMat);
    this.ringsGroup.add(this.centerCore);

    this.scene.add(this.ringsGroup);
  }

  _bindEvents() {
    this._onResize = () => {
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.composer.setSize(width, height);
      this.bloomPass.resolution.set(width, height);
    };
    window.addEventListener('resize', this._onResize);
  }

  /**
   * Atualiza os cards 3D no espaço com a lista de nomes informada.
   * @param {string[]} names
   */
  setNames(names) {
    this._clearCards();
    this._clearCelebrationEffects();

    this.names = [...names];
    this.mode = 'idle';
    this.winnerIndex = -1;
    this.highlightedIndex = -1;
    this.controls.enabled = true;
    this.entryStartTime = performance.now();

    const count = this.names.length;
    if (count === 0) return;

    // Raio da esfera se adapta suavemente à quantidade de participantes
    const sphereRadius = Math.max(5.5, Math.min(13.5, 4.2 + Math.sqrt(count) * 1.45));
    const cardScaleFactor = count > 45 ? 0.8 : count > 24 ? 0.92 : 1.05;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    const cardGeo = new THREE.PlaneGeometry(3.2 * cardScaleFactor, 1.0 * cardScaleFactor);

    this.names.forEach((name, i) => {
      const texture = createNameCardTexture(name, i);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(cardGeo, material);

      // Distribuição Fibonacci Sphere para espaçamento uniforme 3D
      const y = count === 1 ? 0 : 1 - (i / (count - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;

      const basePos = new THREE.Vector3(
        Math.cos(theta) * radiusAtY * sphereRadius,
        y * sphereRadius * 0.85,
        Math.sin(theta) * radiusAtY * sphereRadius
      );

      mesh.position.copy(basePos);
      mesh.scale.setScalar(0.001);
      this.cardsGroup.add(mesh);

      this.cards.push({
        index: i,
        name,
        mesh,
        defaultTexture: texture,
        winnerTexture: null,
        basePos,
        orbitAngle: (i / count) * Math.PI * 2,
        orbitYOffset: (i / Math.max(1, count - 1) - 0.5) * 9.5,
        orbitRadius: 4.5 + (i % 3) * 2.2,
        phase: i * 0.73,
        currentPos: basePos.clone(),
      });
    });

    // Ajusta distância ideal da câmera para enquadrar toda a esfera acima do HUD inferior
    const idealDistance = Math.max(17, sphereRadius * 2.38);
    this.camera.position.set(0, 0.6, idealDistance);
    this.controls.target.set(0, -0.85, 0);
    this.controls.update();
  }

  _clearCards() {
    if (this.cards.length === 0) return;

    const sharedGeo = this.cards[0]?.mesh.geometry;
    for (const card of this.cards) {
      this.cardsGroup.remove(card.mesh);
      card.defaultTexture?.dispose();
      card.winnerTexture?.dispose();
      card.mesh.material.dispose();
    }
    sharedGeo?.dispose();
    this.cards = [];
  }

  _clearCelebrationEffects() {
    for (const p of this.confettiParticles) {
      this.effectsGroup.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.confettiParticles = [];

    for (const sw of this.shockwaves) {
      this.effectsGroup.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      sw.mesh.material.dispose();
    }
    this.shockwaves = [];
  }

  /**
   * Inicia o sorteio animado de 10 segundos.
   */
  startDraw() {
    if (this.mode === 'drawing' || this.cards.length === 0) return false;

    this._clearCelebrationEffects();

    // Restaura texturas padrão caso venha de um sorteio anterior
    for (const card of this.cards) {
      if (card.mesh.material.map !== card.defaultTexture) {
        card.mesh.material.map = card.defaultTexture;
        card.mesh.material.needsUpdate = true;
      }
      card.mesh.material.color.set('#ffffff');
      card.mesh.material.opacity = 1;
      card.currentPos.copy(card.mesh.position);
    }

    this.winnerIndex = pickCryptoRandomIndex(this.cards.length);
    this.highlightedIndex = -1;
    this.mode = 'drawing';
    this.drawStartTime = performance.now();
    this.lastScannerJumpTime = this.drawStartTime;
    this.vortexAngleOffset = 0;

    this.controls.enabled = false;
    this.cameraStartPos.copy(this.camera.position);

    this.soundEngine?.playStart();
    return true;
  }

  /**
   * Retorna os cards para a formação orbital de espera.
   */
  resetToIdle() {
    if (this.mode === 'drawing') return;
    this._clearCelebrationEffects();
    this.mode = 'idle';
    this.winnerIndex = -1;
    this.highlightedIndex = -1;
    this.controls.enabled = true;

    for (const card of this.cards) {
      if (card.mesh.material.map !== card.defaultTexture) {
        card.mesh.material.map = card.defaultTexture;
        card.mesh.material.needsUpdate = true;
      }
      card.mesh.material.color.set('#ffffff');
      card.mesh.material.opacity = 1;
    }
  }

  _spawnCelebrationBurst(origin) {
    // Onda de choque luminosa 3D
    const ringGeo = new THREE.RingGeometry(0.4, 0.75, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.copy(origin);
    ringMesh.lookAt(this.camera.position);
    this.effectsGroup.add(ringMesh);
    this.shockwaves.push({
      mesh: ringMesh,
      age: 0,
      maxAge: 1.35,
    });

    // Explosão de confetes/estrelas 3D
    const confettiColors = ['#fbbf24', '#38bdf8', '#c084fc', '#34d399', '#f472b6', '#fef08a'];
    const totalParticles = 220;

    for (let i = 0; i < totalParticles; i++) {
      const geo =
        i % 3 === 0
          ? new THREE.OctahedronGeometry(0.11 + Math.random() * 0.08, 0)
          : new THREE.PlaneGeometry(0.18 + Math.random() * 0.14, 0.1 + Math.random() * 0.08);
      const mat = new THREE.MeshBasicMaterial({
        color: confettiColors[i % confettiColors.length],
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);

      const speed = 4.5 + Math.random() * 11;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      const velocity = new THREE.Vector3(
        speed * Math.sin(phi) * Math.cos(theta),
        speed * Math.sin(phi) * Math.sin(theta) * 0.85 + 2.2,
        speed * Math.cos(phi) * 0.75
      );

      this.effectsGroup.add(mesh);
      this.confettiParticles.push({
        mesh,
        velocity,
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        ),
        age: 0,
        maxAge: 2.8 + Math.random() * 1.4,
      });
    }
  }

  _finishDraw() {
    this.mode = 'winner';
    const winnerCard = this.cards[this.winnerIndex];
    if (!winnerCard) return;

    if (!winnerCard.winnerTexture) {
      winnerCard.winnerTexture = createNameCardTexture(winnerCard.name, winnerCard.index, {
        winner: true,
      });
    }

    winnerCard.mesh.material.map = winnerCard.winnerTexture;
    winnerCard.mesh.material.color.set('#ffffff');
    winnerCard.mesh.material.opacity = 1;
    winnerCard.mesh.material.needsUpdate = true;

    this._spawnCelebrationBurst(winnerCard.mesh.position);
    this.soundEngine?.playWinner();
    this.onComplete?.(winnerCard.name, winnerCard.index);
  }

  _updateEffects(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const p = clamp01(sw.age / sw.maxAge);
      const scale = 1 + easeOutCubic(p) * 18;
      sw.mesh.scale.setScalar(scale);
      sw.mesh.material.opacity = (1 - p) * 0.9;
      sw.mesh.lookAt(this.camera.position);

      if (p >= 1) {
        this.effectsGroup.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.confettiParticles.length - 1; i >= 0; i--) {
      const p = this.confettiParticles[i];
      p.age += dt;
      const life = clamp01(p.age / p.maxAge);

      p.velocity.y -= 5.2 * dt; // gravidade suave
      p.velocity.multiplyScalar(1 - 0.55 * dt); // arrasto do ar
      p.mesh.position.addScaledVector(p.velocity, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
      p.mesh.material.opacity = life > 0.65 ? 1 - (life - 0.65) / 0.35 : 1;

      if (life >= 1) {
        this.effectsGroup.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.confettiParticles.splice(i, 1);
      }
    }
  }

  _updateIdle(now, dt) {
    this.controls.update();

    // Rotação suave do conjunto orbital
    this.cardsGroup.rotation.y += dt * 0.16;
    this.cardsGroup.rotation.x = Math.sin(now * 0.00035) * 0.08;

    const entryElapsed = (now - this.entryStartTime) / 1000;

    for (const card of this.cards) {
      const delay = card.index * 0.025;
      const entryProgress = clamp01((entryElapsed - delay) / 0.65);
      const entryScale = easeOutCubic(entryProgress);

      const bob = Math.sin(now * 0.0018 + card.phase) * 0.28;
      const targetPos = new THREE.Vector3(card.basePos.x, card.basePos.y + bob, card.basePos.z);
      card.mesh.position.lerp(targetPos, Math.min(1, dt * 5));
      card.mesh.scale.lerp(new THREE.Vector3(entryScale, entryScale, entryScale), Math.min(1, dt * 8));

      card.mesh.lookAt(this.camera.position);
    }

    // Anéis centrais em rotação tranquila
    this.gyroRings.forEach((ring, idx) => {
      ring.rotation.x += dt * (0.22 + idx * 0.08);
      ring.rotation.y += dt * (0.18 - idx * 0.1);
    });
    this.centerCore.rotation.y += dt * 0.45;
    this.centerCore.rotation.x += dt * 0.25;
  }

  _updateDrawing(now, dt) {
    const elapsedMs = now - this.drawStartTime;
    const progress = clamp01(elapsedMs / DRAW_DURATION_MS);
    const remainingSeconds = Math.max(0, (DRAW_DURATION_MS - elapsedMs) / 1000);

    this.onTick?.(progress, remainingSeconds);

    // Curva de velocidade do vórtice: acelera até ~45%, pico, desacelera até 100%
    const speedCurve =
      progress < 0.35
        ? 0.6 + easeInOutCubic(progress / 0.35) * 5.2
        : progress < 0.7
          ? 5.8
          : 5.8 * (1 - easeOutCubic((progress - 0.7) / 0.3)) + 0.15;

    this.vortexAngleOffset += dt * speedCurve;

    // Reseta rotação do grupo para controlar posição exata no espaço mundial
    this.cardsGroup.rotation.set(0, 0, 0);

    // Scanner saltando entre candidatos durante a varredura
    const jumpIntervalMs = progress < 0.72 ? 95 : 95 + easeInOutCubic((progress - 0.72) / 0.28) * 260;
    if (progress < 0.94 && now - this.lastScannerJumpTime >= jumpIntervalMs && this.cards.length > 1) {
      this.lastScannerJumpTime = now;
      let nextIdx;
      do {
        nextIdx = Math.floor(Math.random() * this.cards.length);
      } while (nextIdx === this.highlightedIndex);
      this.highlightedIndex = nextIdx;
      this.soundEngine?.playTick(clamp01(speedCurve / 5.8));
    } else if (progress >= 0.94) {
      if (this.highlightedIndex !== this.winnerIndex) {
        this.highlightedIndex = this.winnerIndex;
        this.soundEngine?.playTick(1);
      }
    }

    // Movimento cinematográfico da câmera durante os 10 segundos
    const camOrbitAngle = progress * Math.PI * 2.2;
    const camRadius = 19.5 - Math.sin(progress * Math.PI) * 3.5;
    const camDesired = new THREE.Vector3(
      Math.sin(camOrbitAngle) * (progress > 0.78 ? camRadius * (1 - (progress - 0.78) / 0.22) : camRadius * 0.65),
      Math.sin(progress * Math.PI * 2) * 2.8 * (1 - progress * 0.7),
      progress > 0.78
        ? THREE.MathUtils.lerp(Math.cos(camOrbitAngle) * camRadius, 13.5, easeOutCubic((progress - 0.78) / 0.22))
        : Math.cos(camOrbitAngle) * camRadius
    );
    this.camera.position.lerp(camDesired, Math.min(1, dt * 3.8));
    this.camera.lookAt(0, 0, 0);

    // Posicionamento dos cards no vórtice 3D e convergência final
    const convergencePhase = clamp01((progress - 0.72) / 0.28);
    const convergenceEase = easeInOutCubic(convergencePhase);

    for (const card of this.cards) {
      const isWinner = card.index === this.winnerIndex;
      const isHighlighted = card.index === this.highlightedIndex;

      // Posição em espiral dupla / vórtice ciclônico
      const angle = card.orbitAngle + this.vortexAngleOffset * (1 + (card.index % 3) * 0.14);
      const helixWave = Math.sin(angle * 2 + card.phase) * 1.9;
      const radiusBoost = Math.sin(progress * Math.PI) * 2.5;
      const r = card.orbitRadius + radiusBoost + (isWinner ? 0 : convergenceEase * 5.2);
      const y = card.orbitYOffset * (1 - progress * 0.25) + helixWave;

      const vortexPos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

      if (isWinner && convergencePhase > 0) {
        // Vencedor avança suavemente para o palco frontal (0, 0.2, 5.2)
        const stagePos = new THREE.Vector3(0, 0.2, 5.2);
        card.currentPos.lerpVectors(vortexPos, stagePos, convergenceEase);
        card.mesh.position.lerp(card.currentPos, Math.min(1, dt * 9));

        const targetScale = THREE.MathUtils.lerp(1.15, 1.88, easeOutCubic(convergencePhase));
        card.mesh.scale.setScalar(targetScale);

        card.mesh.lookAt(this.camera.position);
        // Giro triunfal de 360 graus ao chegar no centro
        card.mesh.rotateY(convergenceEase * Math.PI * 2);
        card.mesh.material.opacity = 1;
        card.mesh.material.color.set(progress > 0.85 ? '#fde68a' : '#ffffff');
      } else {
        card.mesh.position.lerp(vortexPos, Math.min(1, dt * 7));
        card.mesh.lookAt(this.camera.position);

        const baseScale = isHighlighted ? 1.24 : 0.92;
        const targetScale = baseScale * (1 - convergenceEase * 0.34);
        card.mesh.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, dt * 10));

        card.mesh.material.opacity = 1 - convergenceEase * 0.72;
        card.mesh.material.color.set(isHighlighted ? '#7dd3fc' : '#ffffff');
      }
    }

    // Anéis giroscópicos aceleram com o vórtice
    this.gyroRings.forEach((ring, idx) => {
      ring.rotation.x += dt * speedCurve * (0.45 + idx * 0.18);
      ring.rotation.y += dt * speedCurve * (0.38 - idx * 0.14);
      ring.rotation.z += dt * speedCurve * 0.22;
    });
    this.centerCore.rotation.y += dt * speedCurve * 0.8;
    this.centerCore.scale.setScalar(1 + Math.sin(now * 0.015) * 0.18);

    if (elapsedMs >= DRAW_DURATION_MS) {
      this._finishDraw();
    }
  }

  _updateWinner(now, dt) {
    this.camera.position.lerp(new THREE.Vector3(0, 0.2, 13.5), Math.min(1, dt * 4));
    this.camera.lookAt(0, 0, 0);

    for (const card of this.cards) {
      if (card.index === this.winnerIndex) {
        const floatY = 0.25 + Math.sin(now * 0.0024) * 0.22;
        card.mesh.position.lerp(new THREE.Vector3(0, floatY, 5.2), Math.min(1, dt * 6));
        card.mesh.scale.lerp(new THREE.Vector3(1.92, 1.92, 1.92), Math.min(1, dt * 6));
        card.mesh.lookAt(this.camera.position);
        card.mesh.material.opacity = 1;
      } else {
        // Demais participantes orbitam suavemente ao fundo
        const angle = card.orbitAngle + now * 0.00022;
        const r = card.orbitRadius + 6.5;
        const bgPos = new THREE.Vector3(Math.cos(angle) * r, card.orbitYOffset * 0.8, Math.sin(angle) * r - 4);
        card.mesh.position.lerp(bgPos, Math.min(1, dt * 3));
        card.mesh.scale.lerp(new THREE.Vector3(0.62, 0.62, 0.62), Math.min(1, dt * 4));
        card.mesh.lookAt(this.camera.position);
        card.mesh.material.opacity = 0.24;
      }
    }

    this.gyroRings.forEach((ring, idx) => {
      ring.rotation.x += dt * (0.25 + idx * 0.06);
      ring.rotation.y += dt * 0.2;
    });
    this.centerCore.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 4));
  }

  _animate() {
    this._rafId = requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // Movimento suave das estrelas e luzes
    this.starField.rotation.y += dt * 0.018;
    this.keyLight.position.x = Math.cos(now * 0.0007) * 14;
    this.keyLight.position.z = Math.sin(now * 0.0007) * 14;
    this.rimLight.position.x = Math.cos(now * 0.0005 + Math.PI) * 14;

    if (this.mode === 'idle') {
      this._updateIdle(now, dt);
    } else if (this.mode === 'drawing') {
      this._updateDrawing(now, dt);
    } else if (this.mode === 'winner') {
      this._updateWinner(now, dt);
    }

    this._updateEffects(dt);
    this.composer.render();
  }

  dispose() {
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this._clearCards();
    this._clearCelebrationEffects();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
