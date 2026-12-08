import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const GRID_SIZE = 15;
const TILE_COUNT = GRID_SIZE * GRID_SIZE;
const SPACING = 1.08;
const HOVER_RADIUS = 3.4;
const MAX_RIPPLES = 3;

interface Ripple {
  originX: number;
  originZ: number;
  startTime: number;
  strength: number;
}

const COLOR_REST_LOW = new THREE.Color('#2C1430');
const COLOR_REST_HIGH = new THREE.Color('#3E183D');
const COLOR_PLUM = new THREE.Color('#4B0E3A');
const COLOR_BERRY = new THREE.Color('#A8245B');
const COLOR_VERMILION = new THREE.Color('#D84326');
const COLOR_OCHRE = new THREE.Color('#E5A454');

const LoginMatrixScene: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 800;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#09070B', 0.042);

    const baseCamX = 0;
    const baseCamY = 5.8;
    const baseCamZ = 8.4;
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
    camera.position.set(baseCamX, baseCamY, baseCamZ);
    camera.lookAt(0, -0.2, 0);

    // Grazing 3D lighting so tile tops and side bevels separate cleanly
    const hemiLight = new THREE.HemisphereLight('#D49446', '#2A0D2E', 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#F4A261', 2.2);
    keyLight.position.set(7, 4.5, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#D92B6B', 1.8);
    rimLight.position.set(-7, 4.2, -5);
    scene.add(rimLight);

    const cursorLight = new THREE.PointLight('#E5A454', 4.5, 14, 1.4);
    cursorLight.position.set(0, 2.2, 0);
    scene.add(cursorLight);

    // Single InstancedMesh for all 225 tiles
    const geometry = new THREE.BoxGeometry(0.86, 0.34, 0.86);
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.18,
      emissive: new THREE.Color('#220B1F'),
      emissiveIntensity: 0.45,
    });

    const mesh = new THREE.InstancedMesh(geometry, material, TILE_COUNT);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const baseX = new Float32Array(TILE_COUNT);
    const baseZ = new Float32Array(TILE_COUNT);
    const edgeFalloffs = new Float32Array(TILE_COUNT);
    const tileHeights = new Float32Array(TILE_COUNT);
    const tileVelocities = new Float32Array(TILE_COUNT);
    const tileRotX = new Float32Array(TILE_COUNT);
    const tileRotZ = new Float32Array(TILE_COUNT);

    const dummy = new THREE.Object3D();
    const tempColor = new THREE.Color();
    const halfGrid = ((GRID_SIZE - 1) * SPACING) / 2;
    const maxGridRadius = Math.hypot(halfGrid, halfGrid);

    let idx = 0;
    for (let row = 0; row < GRID_SIZE; row++) {
      for (let col = 0; col < GRID_SIZE; col++) {
        const x = col * SPACING - halfGrid;
        const z = row * SPACING - halfGrid;
        baseX[idx] = x;
        baseZ[idx] = z;

        const edgeNorm = Math.min(1, Math.hypot(x, z) / maxGridRadius);
        edgeFalloffs[idx] = Math.max(0.18, 1 - Math.pow(edgeNorm, 2.1) * 0.72);

        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, COLOR_REST_LOW);
        idx++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);

    // Mathematical ground plane raycasting
    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ndc = new THREE.Vector2(0, 0);
    const hitPoint = new THREE.Vector3();

    let hasPointer = false;
    let lastPointerLeaveTime = -10;
    let pointerWorldX = 0;
    let pointerWorldZ = 0;
    let blendFocusX = 0;
    let blendFocusZ = 0;
    let parallaxTargetX = 0;
    let parallaxTargetY = 0;
    let lastAutoPulseTime = 0;
    const ripples: Ripple[] = [];

    const clock = new THREE.Clock();
    let elapsedTime = 0;

    const updatePointerFromEvent = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      ndc.set(nx, ny);
      parallaxTargetX = nx * 0.45;
      parallaxTargetY = ny * 0.32;

      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        hasPointer = true;
        pointerWorldX = hitPoint.x;
        pointerWorldZ = hitPoint.z;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointerFromEvent(e);
    };

    const onPointerLeave = () => {
      hasPointer = false;
      lastPointerLeaveTime = elapsedTime;
      parallaxTargetX = 0;
      parallaxTargetY = 0;
    };

    const onPointerDown = (e: PointerEvent) => {
      updatePointerFromEvent(e);
      if (!hasPointer) return;
      if (ripples.length >= MAX_RIPPLES) {
        ripples.shift();
      }
      ripples.push({
        originX: pointerWorldX,
        originZ: pointerWorldZ,
        startTime: elapsedTime,
        strength: 1.0,
      });
    };

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);
    container.addEventListener('pointerdown', onPointerDown);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0 && renderer) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    let animId = 0;
    let disposed = false;

    const computeEnergyColor = (
      energy: number,
      waveNorm: number,
      edgeFalloff: number,
      out: THREE.Color
    ) => {
      const clamped = Math.max(0, Math.min(1, energy));
      if (clamped <= 0.05) {
        out.copy(COLOR_REST_LOW).lerp(COLOR_REST_HIGH, waveNorm);
      } else if (clamped < 0.34) {
        out.copy(COLOR_REST_HIGH).lerp(COLOR_PLUM, clamped / 0.34);
      } else if (clamped < 0.6) {
        out.copy(COLOR_PLUM).lerp(COLOR_BERRY, (clamped - 0.34) / 0.26);
      } else if (clamped < 0.84) {
        out.copy(COLOR_BERRY).lerp(COLOR_VERMILION, (clamped - 0.6) / 0.24);
      } else {
        out.copy(COLOR_VERMILION).lerp(COLOR_OCHRE, (clamped - 0.84) / 0.16);
      }

      // Softly blend outer perimeter tiles toward dark plum glow
      if (edgeFalloff < 0.95) {
        out.lerp(COLOR_REST_LOW, (1 - edgeFalloff) * 0.72);
      }
    };

    const renderFrame = () => {
      if (disposed || !renderer) return;
      if (document.hidden) {
        animId = 0;
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.05);
      elapsedTime += dt;

      // Damped camera parallax
      camera.position.x += (baseCamX + parallaxTargetX - camera.position.x) * 0.06;
      camera.position.y += (baseCamY + parallaxTargetY - camera.position.y) * 0.06;
      camera.lookAt(0, -0.2, 0);

      // Roaming figure-8 / Lissajous idle focal point
      const roamX = Math.sin(elapsedTime * 0.55) * 3.6;
      const roamZ = Math.sin(elapsedTime * 1.1) * 2.4;

      const isUsingPointer = hasPointer || elapsedTime - lastPointerLeaveTime < 1.5;
      const targetFocusX = isUsingPointer ? pointerWorldX : roamX;
      const targetFocusZ = isUsingPointer ? pointerWorldZ : roamZ;

      blendFocusX += (targetFocusX - blendFocusX) * 0.075;
      blendFocusZ += (targetFocusZ - blendFocusZ) * 0.075;

      cursorLight.position.x = blendFocusX;
      cursorLight.position.z = blendFocusZ;
      cursorLight.position.y = 2.2;
      cursorLight.intensity += ((hasPointer ? 5.6 : 4.5) - cursorLight.intensity) * 0.08;

      // Auto soft radial pulse every 4.5s when idle
      if (!hasPointer && elapsedTime - lastAutoPulseTime >= 4.5) {
        lastAutoPulseTime = elapsedTime;
        const rRow = 3 + Math.floor(Math.random() * (GRID_SIZE - 6));
        const rCol = 3 + Math.floor(Math.random() * (GRID_SIZE - 6));
        if (ripples.length >= MAX_RIPPLES) {
          ripples.shift();
        }
        ripples.push({
          originX: rCol * SPACING - halfGrid,
          originZ: rRow * SPACING - halfGrid,
          startTime: elapsedTime,
          strength: 0.72,
        });
      }

      // Prune expired ripples (> 2.6s)
      for (let r = ripples.length - 1; r >= 0; r--) {
        if (elapsedTime - ripples[r].startTime > 2.6) {
          ripples.splice(r, 1);
        }
      }

      const sigmaSq2 = 2 * (HOVER_RADIUS * 0.58) * (HOVER_RADIUS * 0.58);

      for (let i = 0; i < TILE_COUNT; i++) {
        const x = baseX[i];
        const z = baseZ[i];
        const edgeFalloff = edgeFalloffs[i];

        // Continuous 3D diagonal idle undulation (0.35 - 0.72 units)
        const waveA = Math.sin(x * 0.42 + z * 0.42 - elapsedTime * 1.25) * 0.5 + 0.5;
        const waveB = Math.cos(x * 0.28 - z * 0.36 + elapsedTime * 0.8) * 0.5 + 0.5;
        const idleWave = (waveA * 0.48 + waveB * 0.24) * edgeFalloff;

        let targetH = idleWave;
        let energy = (waveA * 0.22 + waveB * 0.12) * edgeFalloff;
        let targetRotX = Math.cos(x * 0.42 + z * 0.42 - elapsedTime * 1.25) * 0.04;
        let targetRotZ = -Math.sin(x * 0.28 - z * 0.36 + elapsedTime * 0.8) * 0.04;

        // Rolling focal wave (tracks live pointer or roaming idle orbit)
        const dx = x - blendFocusX;
        const dz = z - blendFocusZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < HOVER_RADIUS * HOVER_RADIUS * 2.4) {
          const influence = Math.exp(-distSq / sigmaSq2) * edgeFalloff;
          const liftBoost = hasPointer ? 1.15 : 0.82;
          targetH += influence * liftBoost;
          energy = Math.max(energy, influence * (hasPointer ? 0.98 : 0.84));
          targetRotX += Math.max(-0.24, Math.min(0.24, dz * influence * 0.1));
          targetRotZ += Math.max(-0.24, Math.min(0.24, -dx * influence * 0.1));
        }

        // Expanding radial shockwaves (click or auto-pulse)
        for (let r = 0; r < ripples.length; r++) {
          const rp = ripples[r];
          const age = elapsedTime - rp.startTime;
          const radius = age * 6.5;
          const dist = Math.hypot(x - rp.originX, z - rp.originZ);
          const ringDelta = dist - radius;
          const band = Math.exp(-(ringDelta * ringDelta) / 1.25);
          const fade = Math.max(0, 1 - age / 2.6);
          const pulse = band * fade * rp.strength * edgeFalloff;
          if (pulse > 0.01) {
            targetH += pulse * 1.05;
            energy = Math.min(1, energy + pulse * 0.95);
          }
        }

        // Spring-damped vertical physics
        const force = (targetH - tileHeights[i]) * 165;
        tileVelocities[i] = (tileVelocities[i] + force * dt) * Math.exp(-10.5 * dt);
        tileHeights[i] += tileVelocities[i] * dt;

        tileRotX[i] += (targetRotX - tileRotX[i]) * 0.15;
        tileRotZ[i] += (targetRotZ - tileRotZ[i]) * 0.15;

        const perimeterScale = 0.68 + 0.32 * edgeFalloff;
        dummy.position.set(x, tileHeights[i], z);
        dummy.rotation.set(tileRotX[i], 0, tileRotZ[i]);
        dummy.scale.set(perimeterScale, perimeterScale, perimeterScale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        computeEnergyColor(energy, waveA, edgeFalloff, tempColor);
        mesh.setColorAt(i, tempColor);
      }

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

      renderer.render(scene, camera);
      animId = requestAnimationFrame(renderFrame);
    };

    const onVisibilityChange = () => {
      if (!document.hidden && !disposed && animId === 0) {
        clock.getDelta();
        animId = requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    animId = requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      if (animId) cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('pointerdown', onPointerDown);

      geometry.dispose();
      material.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  if (webglUnavailable) return null;

  return <div ref={containerRef} className="w-full h-full" aria-hidden="true" />;
};

export default LoginMatrixScene;
