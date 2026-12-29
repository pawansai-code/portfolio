import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { Loader2, Sparkles } from 'lucide-react';
import droneModelUrl from '../assets/Drone.glb';

export const Drone3D: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let animationFrameId: number;
    const scene = new THREE.Scene();

    // Drone flight hierarchy
    const flightPivot = new THREE.Group();
    const droneGroup = new THREE.Group();
    flightPivot.add(droneGroup);
    scene.add(flightPivot);

    // Initial container measurements
    const initialWidth = container.clientWidth || 400;
    const initialHeight = container.clientHeight || 550;

    // Camera setup (perspective angled slightly above drone for dramatic hero view)
    const camera = new THREE.PerspectiveCamera(
      38,
      initialWidth / initialHeight,
      0.1,
      100
    );
    camera.position.set(0, 1.15, 3.65);
    camera.lookAt(0, 0, 0);

    // Renderer (completely transparent background)
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(initialWidth, initialHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.maxWidth = '100%';
    renderer.domElement.style.maxHeight = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    // Dynamic Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.6);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
    keyLight.position.set(3, 5, 4);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const cyanRim = new THREE.DirectionalLight(0x06b6d4, 2.8);
    cyanRim.position.set(-4, 3, -2);
    scene.add(cyanRim);

    const blueFill = new THREE.DirectionalLight(0x3b82f6, 2.2);
    blueFill.position.set(3, 2, -3);
    scene.add(blueFill);

    const underGlow = new THREE.DirectionalLight(0x38bdf8, 1.5);
    underGlow.position.set(0, -2, 1);
    scene.add(underGlow);

    // Navigation strobe lights attached to drone
    const portNavLight = new THREE.PointLight(0xef4444, 2.5, 4);
    portNavLight.position.set(-1.2, 0.1, 0);
    droneGroup.add(portNavLight);

    const starboardNavLight = new THREE.PointLight(0x10b981, 2.5, 4);
    starboardNavLight.position.set(1.2, 0.1, 0);
    droneGroup.add(starboardNavLight);

    const beaconLight = new THREE.PointLight(0x38bdf8, 2.0, 4);
    beaconLight.position.set(0, -0.25, -0.5);
    droneGroup.add(beaconLight);

    // Ground telemetry altitude scanning ring (Holographic LIDAR ring)
    const lidarGroup = new THREE.Group();
    lidarGroup.position.y = -1.1;

    const ringGeo = new THREE.RingGeometry(0.85, 0.9, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    lidarGroup.add(ringMesh);

    const innerRingGeo = new THREE.RingGeometry(0.4, 0.44, 36);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    });
    const innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRingMesh.rotation.x = -Math.PI / 2;
    lidarGroup.add(innerRingMesh);

    scene.add(lidarGroup);

    // GLTFLoader + DRACOLoader
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    const clock = new THREE.Clock();

    // Rotors array for continuous high-speed spinning
    const activeRotors: { group: THREE.Group; dir: number }[] = [];

    // Interactive Drag & Tilt Controls
    let isDragging = false;
    let previousMouseX = 0;
    let targetRotationY = -0.3; // Default pleasant 3/4 hero angle
    let currentRotationY = -0.3;
    let targetBankX = 0;
    let currentBankX = 0;
    let targetPitchZ = 0;
    let currentPitchZ = 0;
    let targetHoverYaw = 0;
    let currentHoverYaw = 0;

    loader.load(
      droneModelUrl,
      (gltf) => {
        const rawModel = gltf.scene;

        // Clean up Blender non-drone elements (Cutter tools, default camera, lights)
        const toRemove: THREE.Object3D[] = [];
        rawModel.traverse((child) => {
          if (
            child.name &&
            (child.name.toLowerCase().includes('cutter') ||
              child.name === 'Light' ||
              child.name === 'Camera')
          ) {
            toRemove.push(child);
          }
        });
        toRemove.forEach((c) => {
          if (c.parent) c.parent.remove(c);
        });

        // Hide all static, merged propeller meshes (both Cylinder_001 and Cylinder_028)
        ['Cylinder_001', 'Cylinder_028'].forEach((name) => {
          const staticProps = rawModel.getObjectByName(name);
          if (staticProps) {
            staticProps.visible = false;
          }
        });

        // Compute drone bounds and center
        const box = new THREE.Box3().setFromObject(rawModel);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());

        // Center model geometry inside droneGroup
        rawModel.position.set(-center.x, -center.y, -center.z);

        // Normalize scale for crisp proportional framing
        const maxDim = Math.max(size.x, size.y, size.z);
        const targetScale = 2.45 / (maxDim || 1);
        droneGroup.scale.setScalar(targetScale);

        // Position navigation lights based on model bounds
        portNavLight.position.set(-size.x * 0.45 * targetScale, 0.05, 0);
        starboardNavLight.position.set(size.x * 0.45 * targetScale, 0.05, 0);
        beaconLight.position.set(0, -size.y * 0.3 * targetScale, -size.z * 0.4 * targetScale);

        // Build all 6 dynamic high-speed spinning propeller rotor assemblies (Hexacopter configuration)
        const rotorCoords = [
          { x: 0.4871, y: 0.183, z: 0.7445, dir: 1 },    // Front-Right (CW)
          { x: 0.8858, y: 0.183, z: -0.0035, dir: -1 },  // Mid-Right (CCW)
          { x: 0.4871, y: 0.183, z: -0.7445, dir: 1 },   // Rear-Right (CW)
          { x: -0.4871, y: 0.183, z: -0.7445, dir: -1 }, // Rear-Left (CCW)
          { x: -0.8858, y: 0.183, z: -0.0035, dir: 1 },  // Mid-Left (CW)
          { x: -0.4871, y: 0.183, z: 0.7445, dir: -1 },  // Front-Left (CCW)
        ];

        // Shared rotor materials
        const bladeGeo = new THREE.BoxGeometry(0.022, 0.004, 0.43);
        const bladeMat = new THREE.MeshStandardMaterial({
          color: 0x111827,
          roughness: 0.35,
          metalness: 0.6,
        });

        const capGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.02, 16);
        const capMat = new THREE.MeshStandardMaterial({
          color: 0x06b6d4, // Anodized cyan motor cap
          metalness: 0.8,
          roughness: 0.25,
        });

        const blurDiscGeo = new THREE.CircleGeometry(0.215, 32);
        const blurDiscMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });

        rotorCoords.forEach((coord) => {
          const rotorAssembly = new THREE.Group();
          rotorAssembly.position.set(coord.x, coord.y, coord.z);

          // Carbon-fiber dual blade
          const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
          bladeMesh.castShadow = true;
          rotorAssembly.add(bladeMesh);

          // Center motor spinner cap
          const capMesh = new THREE.Mesh(capGeo, capMat);
          capMesh.position.y = 0.008;
          rotorAssembly.add(capMesh);

          // High-speed aerodynamic propeller motion blur disc
          const blurDisc = new THREE.Mesh(blurDiscGeo, blurDiscMat);
          blurDisc.rotation.x = -Math.PI / 2;
          blurDisc.position.y = 0.002;
          rotorAssembly.add(blurDisc);

          rawModel.add(rotorAssembly);
          activeRotors.push({ group: rotorAssembly, dir: coord.dir });
        });

        // Enhance materials
        rawModel.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (mesh.material) {
              const mat = mesh.material as THREE.MeshStandardMaterial;
              if (mat.roughness !== undefined) {
                mat.roughness = Math.min(mat.roughness, 0.55);
              }
            }
          }
        });

        droneGroup.add(rawModel);
        setLoading(false);
      },
      (xhr) => {
        if (xhr.total > 0) {
          setLoadProgress(Math.round((xhr.loaded / xhr.total) * 100));
        }
      },
      (err) => {
        console.error('Error loading Drone 3D model:', err);
        setLoading(false);
      }
    );

    // Mouse Interaction strictly within the drone canvas container
    const handleMouseDown = (e: MouseEvent) => {
      isDragging = true;
      previousMouseX = e.clientX;
      window.addEventListener('mousemove', handleWindowDragMove);
      window.addEventListener('mouseup', handleWindowDragEnd);
    };

    // Dragging rotation only active while mouse is held down
    const handleWindowDragMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaX = e.clientX - previousMouseX;
      targetRotationY += deltaX * 0.01;
      previousMouseX = e.clientX;
    };

    const handleWindowDragEnd = () => {
      isDragging = false;
      targetBankX = 0;
      targetPitchZ = 0;
      window.removeEventListener('mousemove', handleWindowDragMove);
      window.removeEventListener('mouseup', handleWindowDragEnd);
    };

    // Raycaster for detecting when cursor hovers directly within the 3D drone model
    const raycaster = new THREE.Raycaster();
    const mouseVector = new THREE.Vector2();

    // Cursor hover rotation & banking ONLY triggers when hovering directly within the drone visual model area
    const handleContainerMouseMove = (e: MouseEvent) => {
      if (isDragging) return;
      const rect = container.getBoundingClientRect();

      // Guard check: strictly ensure cursor is within container boundaries
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      ) {
        targetBankX = 0;
        targetPitchZ = 0;
        targetHoverYaw = 0;
        return;
      }

      const rawX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const rawY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

      mouseVector.set(rawX, rawY);
      raycaster.setFromCamera(mouseVector, camera);
      const hits = raycaster.intersectObjects(droneGroup.children, true);

      // ONLY respond when cursor is hovering directly within the 3D drone model geometry
      if (hits.length > 0) {
        const clampedX = Math.max(-1, Math.min(1, rawX));
        const clampedY = Math.max(-1, Math.min(1, rawY));
        targetBankX = clampedX * 0.22;
        targetPitchZ = clampedY * 0.16;
        targetHoverYaw = clampedX * 0.22; // Smooth hover rotation within drone area
      } else {
        // Outside the visual drone model area: completely neutral, 0 rotation, 0 tilt
        targetBankX = 0;
        targetPitchZ = 0;
        targetHoverYaw = 0;
      }
    };

    const handleContainerMouseLeave = () => {
      // Immediately reset hover rotation and banking when mouse leaves drone area
      targetBankX = 0;
      targetPitchZ = 0;
      targetHoverYaw = 0;
    };

    // Touch Interaction
    let touchStartX = 0;
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        isDragging = true;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isDragging && e.touches.length === 1) {
        const deltaX = e.touches[0].clientX - touchStartX;
        targetRotationY += deltaX * 0.015;
        touchStartX = e.touches[0].clientX;
      }
    };

    const handleTouchEnd = () => {
      isDragging = false;
      targetBankX = 0;
      targetPitchZ = 0;
      targetHoverYaw = 0;
    };

    // Listeners confined strictly to the 3D container (no window-wide hover events)
    container.addEventListener('mousedown', handleMouseDown);
    container.addEventListener('mousemove', handleContainerMouseMove);
    container.addEventListener('mouseleave', handleContainerMouseLeave);
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('touchend', handleTouchEnd);
    container.addEventListener('touchcancel', handleTouchEnd);

    // Responsive container resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.contentRect.width;
        const height = entry.contentRect.height;
        if (width > 0 && height > 0) {
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.setSize(width, height);
        }
      }
    });
    resizeObserver.observe(container);

    // Render / Flight Simulation Loop
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      const time = clock.getElapsedTime();

      // Realistic flight controller micro-oscillations & hovering altitude wave (clean vertical hover)
      const hoverY = Math.sin(time * 2.2) * 0.11 + Math.cos(time * 3.8) * 0.02;
      const hoverRoll = Math.sin(time * 1.6) * 0.025;
      const hoverPitch = Math.cos(time * 1.9) * 0.02;

      // Smooth damping for user drag, hover yaw rotation, and aerodynamic banking
      currentRotationY += (targetRotationY - currentRotationY) * 0.06;
      currentHoverYaw += (targetHoverYaw - currentHoverYaw) * 0.06;
      currentBankX += (targetBankX - currentBankX) * 0.06;
      currentPitchZ += (targetPitchZ - currentPitchZ) * 0.06;

      // Apply flight dynamics - rotation Y ONLY responds within drone area or via direct drag
      droneGroup.position.y = hoverY;
      droneGroup.rotation.z = hoverRoll - currentBankX;
      droneGroup.rotation.x = hoverPitch + currentPitchZ;
      droneGroup.rotation.y = currentRotationY + currentHoverYaw;

      // Spin active drone propellers at high speed
      activeRotors.forEach(({ group, dir }) => {
        group.rotation.y += 0.55 * dir;
      });

      // Aviation strobe lights pulse
      const strobeTime = (time * 1.5) % 1.0;
      const isStrobe = strobeTime < 0.12;
      beaconLight.intensity = isStrobe ? 4.5 : 0.8;
      portNavLight.intensity = isStrobe ? 3.5 : 1.2;
      starboardNavLight.intensity = isStrobe ? 3.5 : 1.2;

      // Animate Ground LIDAR Telemetry Rings
      ringMesh.rotation.z += 0.007;
      innerRingMesh.rotation.z -= 0.012;
      const lidarPulse = 1 + Math.sin(time * 2.5) * 0.04;
      lidarGroup.scale.set(lidarPulse, lidarPulse, lidarPulse);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      container.removeEventListener('mousedown', handleMouseDown);
      container.removeEventListener('mousemove', handleContainerMouseMove);
      container.removeEventListener('mouseleave', handleContainerMouseLeave);
      window.removeEventListener('mousemove', handleWindowDragMove);
      window.removeEventListener('mouseup', handleWindowDragEnd);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);

      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      dracoLoader.dispose();
      renderer.dispose();
      scene.clear();
    };
  }, []);

  return (
    <div className="relative w-full h-[540px] sm:h-[600px] lg:h-[640px] flex items-center justify-center select-none bg-transparent overflow-hidden">
      
      {/* 3D Canvas Mount Point */}
      <div 
        ref={mountRef} 
        className="w-full h-full cursor-grab active:cursor-grabbing bg-transparent overflow-hidden" 
      />

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-transparent z-20">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-3 text-cyan-500 shadow-md">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <p className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Summoning Autonomous Drone ({loadProgress}%)</span>
          </p>
        </div>
      )}

    </div>
  );
};
