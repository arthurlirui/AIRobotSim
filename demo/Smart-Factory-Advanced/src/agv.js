// AGV logistics — automated guided vehicles circulating a closed loop,
// servicing the cell output stands and the warehouse dock. Each vehicle
// brakes into a dock when it has work (load a finished crate / unload at the
// warehouse), dwells while the crate transfers, then accelerates away.
import * as THREE from 'three';

const CHASSIS_MAT = new THREE.MeshStandardMaterial({ color: 0x2b3a4d, metalness: 0.6, roughness: 0.35 });
const TRIM_MAT = new THREE.MeshStandardMaterial({ color: 0x7792a8, metalness: 0.7, roughness: 0.3 });
const DECK_MAT = new THREE.MeshStandardMaterial({ color: 0x1c2836, metalness: 0.55, roughness: 0.45 });
const LED_MAT = new THREE.MeshStandardMaterial({
  color: 0x43c8d8, emissive: 0x43c8d8, emissiveIntensity: 1.2, roughness: 0.3,
});

const CRUISE_SPEED = 5.0;      // m/s
const BRAKE_DISTANCE = 5.5;    // m
const DOCK_DWELL = 2.4;        // s
const TRANSFER_DURATION = 0.9; // s
const MAX_CARGO = 2;           // crates stacked per vehicle

function mesh(geometry, material, position, castShadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...position);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

function createAGVBody(scene, id) {
  const group = new THREE.Group();
  group.name = `AGV-${id}`;
  scene.add(group);

  group.add(mesh(new THREE.BoxGeometry(1.35, 0.22, 0.85), CHASSIS_MAT, [0, 0.21, 0]));
  group.add(mesh(new THREE.BoxGeometry(1.42, 0.05, 0.92), TRIM_MAT, [0, 0.335, 0]));
  group.add(mesh(new THREE.BoxGeometry(1.2, 0.06, 0.76), DECK_MAT, [0, 0.38, 0]));

  for (const [dx, dz] of [[-0.48, 0.34], [0.48, 0.34], [-0.48, -0.34], [0.48, -0.34]]) {
    const wheel = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 14), new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.85 }), [dx, 0.13, dz]);
    wheel.rotation.x = Math.PI / 2;
    group.add(wheel);
  }

  group.add(mesh(new THREE.BoxGeometry(0.1, 0.08, 0.16), LED_MAT, [0.62, 0.27, 0], false));
  const led = mesh(new THREE.SphereGeometry(0.05, 10, 8), LED_MAT, [0, 0.46, -0.36], false);
  group.add(led);

  return { group, led };
}

export function createAGVFleet(scene, { waypoints, docks, count = 2 }) {
  const curve = new THREE.CatmullRomCurve3(
    waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'catmullrom',
    0.35,
  );
  const length = curve.getLength();

  // Paint the loop on the floor so the route is readable.
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 220, 0.05, 6, true),
    new THREE.MeshBasicMaterial({ color: 0x155e75, transparent: true, opacity: 0.5 }),
  );
  tube.position.y = 0.05;
  scene.add(tube);

  // Resolve each dock to a curve parameter u by nearest-point sampling.
  const SAMPLES = 800;
  const dockUs = docks.map((dock) => {
    let bestU = 0;
    let bestDist = Infinity;
    for (let i = 0; i < SAMPLES; i += 1) {
      const u = i / SAMPLES;
      const p = curve.getPointAt(u);
      const d = p.distanceTo(new THREE.Vector3(dock.position[0], 0, dock.position[1]));
      if (d < bestDist) {
        bestDist = d;
        bestU = u;
      }
    }
    return { ...dock, u: bestU, reservedBy: null };
  });

  const fleet = [];
  for (let i = 0; i < count; i += 1) {
    const { group, led } = createAGVBody(scene, i + 1);
    fleet.push({
      id: i + 1,
      group,
      led,
      u: i / count,
      state: 'CRUISE',
      stopU: null,
      dwell: 0,
      ramp: 1,
      cargo: [],
      transfers: [],
    });
  }

  function needsService(agv, dock) {
    if (dock.reservedBy && dock.reservedBy !== agv) return false;
    if (dock.type === 'warehouse') return agv.cargo.length > 0;
    return agv.cargo.length + (agv.transfer ? 1 : 0) < MAX_CARGO && dock.cell.standCrate != null;
  }

  function forwardDistance(fromU, toU) {
    return (((toU - fromU) % 1) + 1) % 1 * length;
  }

  function startTransfer(agv, crate, fromWorld, toParent, toLocal, onDone) {
    scene.attach(crate);
    agv.transfers.push({ crate, fromWorld: fromWorld.clone(), toParent, toLocal: toLocal.clone(), t: 0, onDone });
  }

  function updateTransfers(agv, dt) {
    for (let i = agv.transfers.length - 1; i >= 0; i -= 1) {
      const tr = agv.transfers[i];
      tr.t += dt;
      const k = Math.min(tr.t / TRANSFER_DURATION, 1);
      const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      if (tr.toParent === 'deck') {
        // Lift from the stand onto the AGV deck.
        const deckWorld = agv.group.localToWorld(tr.toLocal.clone());
        tr.crate.position.lerpVectors(tr.fromWorld, deckWorld, eased);
        tr.crate.position.y += Math.sin(k * Math.PI) * 0.25;
        if (k >= 1) {
          agv.group.attach(tr.crate);
          tr.crate.position.copy(tr.toLocal);
          agv.cargo.push(tr.crate);
          agv.transfers.splice(i, 1);
          if (tr.onDone) tr.onDone();
        }
      } else {
        // Unload from the deck into the warehouse dock, then despawn.
        tr.crate.position.lerpVectors(tr.fromWorld, tr.toLocal, eased);
        if (k >= 1) {
          scene.remove(tr.crate);
          agv.transfers.splice(i, 1);
          if (tr.onDone) tr.onDone();
        }
      }
    }
  }

  function update(dt, hooks = {}) {
    for (const agv of fleet) {
      updateTransfers(agv, dt);

      if (agv.state === 'DOCKED') {
        agv.dwell -= dt;
        agv.led.material.emissiveIntensity = 1.2 + Math.sin(performance.now() * 0.01) * 0.5;
        if (agv.dwell <= 0) {
          agv.state = 'CRUISE';
          agv.ramp = 0;
          const dock = dockUs.find((d) => d.reservedBy === agv);
          if (dock) dock.reservedBy = null;
        }
      } else {
        // Find the next dock ahead that needs service.
        let target = null;
        for (const dock of dockUs) {
          if (!needsService(agv, dock)) continue;
          const dist = forwardDistance(agv.u, dock.u);
          if (dist < BRAKE_DISTANCE) {
            target = { dock, dist };
            break;
          }
        }

        let speed = CRUISE_SPEED * agv.ramp;
        if (agv.ramp < 1) agv.ramp = Math.min(1, agv.ramp + dt * 0.8);

        if (target && target.dist < 0.12) {
          agv.u = target.dock.u;
          agv.state = 'DOCKED';
          agv.dwell = DOCK_DWELL;
          target.dock.reservedBy = agv;

          if (target.dock.type === 'cell' && agv.cargo.length + agv.transfers.length < MAX_CARGO) {
            const crate = target.dock.cell.takeStandCrate();
            if (crate) {
              const slot = agv.cargo.length + agv.transfers.length;
              startTransfer(agv, crate, crate.position, 'deck', new THREE.Vector3(0, 0.44 + slot * 0.34, 0), null);
            }
          } else if (target.dock.type === 'warehouse' && agv.cargo.length > 0) {
            for (const crate of agv.cargo.splice(0, agv.cargo.length)) {
              const dockPos = new THREE.Vector3(target.dock.position[0], 0.5, target.dock.position[1]);
              startTransfer(agv, crate, crate.getWorldPosition(new THREE.Vector3()), 'dock', dockPos, () => {
                if (hooks.onShipped) hooks.onShipped(agv);
              });
            }
          }
          speed = 0;
        } else if (target) {
          // Decelerate proportionally to the remaining distance.
          speed = Math.min(speed, Math.max(0.35, CRUISE_SPEED * (target.dist / BRAKE_DISTANCE)));
        }

        agv.u = (agv.u + (speed * dt) / length) % 1;
        const point = curve.getPointAt(agv.u);
        const tangent = curve.getTangentAt(agv.u);
        agv.group.position.set(point.x, 0, point.z);
        agv.group.rotation.y = Math.atan2(tangent.x, tangent.z);
        agv.led.material.emissiveIntensity = agv.state === 'DOCKED' ? 1.8 : 0.9;
      }
    }
  }

  return { curve, length, dockUs, fleet, update };
}
