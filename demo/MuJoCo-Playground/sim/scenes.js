// MJCF scene definitions for the MuJoCo Playground demo.
// Models are hand-authored compact XML (primitives only: plane / sphere /
// capsule / cylinder / box) so no external mesh assets are needed and the
// whole demo stays self-contained.

// mjtObj enum values used with mj_name2id (MuJoCo C API ordering).
export const OBJ_BODY = 1;
export const OBJ_GEOM = 5;

// ---------------------------------------------------------------------------
// Scene 1 — "Push Bot": a capsule humanoid held upright by joint servos.
// Shove it with the mouse; toggle the balance assist to see how an ankle /
// hip strategy keeps it standing (a crude PD around the capture point).
// ---------------------------------------------------------------------------
const PUSHBOT_XML = `
<mujoco model="pushbot">
  <compiler angle="degree"/>
  <option timestep="0.004" gravity="0 0 -9.81"/>
  <default>
    <joint damping="1.5" armature="0.01"/>
    <geom friction="1.4 0.005 0.0001" density="700"/>
    <position kp="140" kv="9"/>
  </default>
  <worldbody>
    <light pos="0 -1.5 3.5" dir="0.35 0.4 -1" diffuse=".9 .9 .9"/>
    <light pos="2 2 3" dir="-0.4 -0.4 -1" diffuse=".5 .5 .55"/>
    <geom name="floor" type="plane" size="7 7 0.1" rgba=".93 .93 .95 1"/>
    <body name="torso" pos="0 0 0.88">
      <freejoint name="root"/>
      <geom name="torso_geom" type="capsule" fromto="0 0 -.14 0 0 .18" size=".16" rgba=".86 .30 .24 1"/>
      <body name="head" pos="0 0 .36">
        <geom type="sphere" size=".11" rgba=".96 .78 .60 1"/>
      </body>
      <!-- passive arms: they swing when the robot is shoved -->
      <body name="uarm_l" pos=".27 0 .10">
        <joint name="shoulder_l" type="hinge" axis="1 0 0" range="-110 110" damping="1"/>
        <geom type="capsule" fromto="0 0 0 0 0 -.26" size=".055" rgba=".96 .78 .60 1"/>
        <body name="farm_l" pos="0 0 -.29">
          <joint name="elbow_l" type="hinge" axis="0 1 0" range="-130 10" damping=".5"/>
          <geom type="capsule" fromto="0 0 0 0 0 -.24" size=".045" rgba=".93 .71 .52 1"/>
        </body>
      </body>
      <body name="uarm_r" pos="-.27 0 .10">
        <joint name="shoulder_r" type="hinge" axis="1 0 0" range="-110 110" damping="1"/>
        <geom type="capsule" fromto="0 0 0 0 0 -.26" size=".055" rgba=".96 .78 .60 1"/>
        <body name="farm_r" pos="0 0 -.29">
          <joint name="elbow_r" type="hinge" axis="0 1 0" range="-130 10" damping=".5"/>
          <geom type="capsule" fromto="0 0 0 0 0 -.24" size=".045" rgba=".93 .71 .52 1"/>
        </body>
      </body>
      <!-- legs: hip pitch / hip roll / knee / ankle, all servo driven -->
      <body name="thigh_l" pos=".11 0 -.16">
        <joint name="hip_y_l" type="hinge" axis="0 1 0" range="-80 70"/>
        <joint name="hip_x_l" type="hinge" axis="1 0 0" range="-28 28"/>
        <geom type="capsule" fromto="0 0 0 0 0 -.32" size=".07" rgba=".24 .44 .78 1"/>
        <body name="shin_l" pos="0 0 -.35">
          <joint name="knee_l" type="hinge" axis="0 1 0" range="-140 5"/>
          <geom type="capsule" fromto="0 0 0 0 0 -.30" size=".055" rgba=".30 .56 .96 1"/>
          <body name="foot_l" pos="0 0 -.33">
            <joint name="ankle_l" type="hinge" axis="0 1 0" range="-42 42"/>
            <geom type="box" pos=".05 0 -.025" size=".13 .09 .032" rgba=".13 .13 .15 1"/>
          </body>
        </body>
      </body>
      <body name="thigh_r" pos="-.11 0 -.16">
        <joint name="hip_y_r" type="hinge" axis="0 1 0" range="-80 70"/>
        <joint name="hip_x_r" type="hinge" axis="1 0 0" range="-28 28"/>
        <geom type="capsule" fromto="0 0 0 0 0 -.32" size=".07" rgba=".24 .44 .78 1"/>
        <body name="shin_r" pos="0 0 -.35">
          <joint name="knee_r" type="hinge" axis="0 1 0" range="-140 5"/>
          <geom type="capsule" fromto="0 0 0 0 0 -.30" size=".055" rgba=".30 .56 .96 1"/>
          <body name="foot_r" pos="0 0 -.33">
            <joint name="ankle_r" type="hinge" axis="0 1 0" range="-42 42"/>
            <geom type="box" pos=".05 0 -.025" size=".13 .09 .032" rgba=".13 .13 .15 1"/>
          </body>
        </body>
      </body>
    </body>
  </worldbody>
  <actuator>
    <position name="a_hip_y_l" joint="hip_y_l"/>
    <position name="a_hip_y_r" joint="hip_y_r"/>
    <position name="a_hip_x_l" joint="hip_x_l"/>
    <position name="a_hip_x_r" joint="hip_x_r"/>
    <position name="a_knee_l" joint="knee_l"/>
    <position name="a_knee_r" joint="knee_r"/>
    <position name="a_ankle_l" joint="ankle_l"/>
    <position name="a_ankle_r" joint="ankle_r"/>
  </actuator>
</mujoco>
`;

// ---------------------------------------------------------------------------
// Scene 2 — "Arm & Blocks": six-axis arm driven by position servos with a
// per-joint slider panel; three light blocks to sweep off the table.
// ---------------------------------------------------------------------------
const ARM_XML = `
<mujoco model="arm">
  <compiler angle="degree"/>
  <option timestep="0.004" gravity="0 0 -9.81"/>
  <default>
    <geom friction="1 0.005 0.0001" density="900"/>
    <joint damping="2" armature="0.03"/>
    <position kp="90" kv="6"/>
  </default>
  <worldbody>
    <light pos="0 -1.5 3.5" dir="0.3 0.4 -1" diffuse=".9 .9 .9"/>
    <light pos="2 2.5 3" dir="-.5 -.5 -1" diffuse=".5 .5 .55"/>
    <geom name="floor" type="plane" size="5 5 0.1" rgba=".93 .93 .95 1"/>
    <!-- workbench -->
    <body name="table" pos=".45 0 .02">
      <geom name="tabletop" type="box" size=".45 .34 .02" rgba=".55 .42 .30 1" friction=".7"/>
    </body>
    <!-- three blocks stacked into a tower, inside the arm's sweep radius -->
    <body name="block_a" pos=".50 0 .10">
      <freejoint/>
      <geom type="box" size=".06 .06 .06" mass=".25" rgba=".91 .58 .10 1" friction=".6"/>
    </body>
    <body name="block_b" pos=".50 0 .22">
      <freejoint/>
      <geom type="box" size=".06 .06 .06" mass=".25" rgba=".16 .66 .48 1" friction=".6"/>
    </body>
    <body name="block_c" pos=".50 0 .34">
      <freejoint/>
      <geom type="box" size=".06 .06 .06" mass=".25" rgba=".83 .25 .38 1" friction=".6"/>
    </body>
    <body name="ball_a" pos="-.35 .35 .07">
      <freejoint/>
      <geom type="sphere" size=".07" mass=".15" rgba=".40 .55 .90 1" friction=".5"/>
    </body>
    <!-- the arm: J1 yaw / J2 shoulder / J3 elbow / J4-J6 wrist -->
    <body name="base" pos="0 0 .02">
      <geom name="base_geom" type="cylinder" size=".17 .02" rgba=".16 .17 .20 1"/>
      <body name="column" pos="0 0 .04">
        <joint name="j1" type="hinge" axis="0 0 1" range="-170 170"/>
        <geom name="column_geom" type="cylinder" size=".07" fromto="0 0 0 0 0 .32" rgba=".22 .44 .78 1"/>
        <body name="upper" pos="0 0 .32">
          <joint name="j2" type="hinge" axis="0 1 0" range="-45 85"/>
          <geom type="capsule" fromto="0 0 0 0 0 .30" size=".055" rgba=".30 .56 .96 1"/>
          <body name="fore" pos="0 0 .30">
            <joint name="j3" type="hinge" axis="0 1 0" range="-130 130"/>
            <geom type="capsule" fromto="0 0 0 0 0 .26" size=".045" rgba=".30 .56 .96 1"/>
            <body name="wrist" pos="0 0 .26">
              <joint name="j4" type="hinge" axis="0 1 0" range="-110 110"/>
              <joint name="j5" type="hinge" axis="0 0 1" range="-170 170"/>
              <joint name="j6" type="hinge" axis="1 0 0" range="-170 170"/>
              <geom type="cylinder" size=".038" fromto="0 0 0 0 0 .10" rgba=".85 .85 .88 1"/>
              <body name="ee" pos="0 0 .10">
                <geom type="box" pos="0 0 .045" size=".028 .07 .03" rgba=".90 .30 .22 1"/>
                <geom type="box" pos="0 0 .045" size=".07 .028 .03" rgba=".90 .30 .22 1"/>
              </body>
            </body>
          </body>
        </body>
      </body>
    </body>
  </worldbody>
  <actuator>
    <position name="a1" joint="j1" ctrlrange="-170 170"/>
    <position name="a2" joint="j2" ctrlrange="-45 85"/>
    <position name="a3" joint="j3" ctrlrange="-130 130"/>
    <position name="a4" joint="j4" ctrlrange="-110 110"/>
    <position name="a5" joint="j5" ctrlrange="-170 170"/>
    <position name="a6" joint="j6" ctrlrange="-170 170"/>
  </actuator>
</mujoco>
`;

// ---------------------------------------------------------------------------
// Scene 3 — "Block Tower": a Jenga-ish tower plus loose balls; pure contact
// playground, grab things with the mouse and watch the solver work.
// ---------------------------------------------------------------------------
function towerXML() {
  let bodies = "";
  const n = 10;
  for (let i = 0; i < n; i++) {
    const z = 0.062 + i * 0.124;
    const rot = i % 2 === 0 ? 0 : 90;
    const color = i % 2 === 0 ? ".83 .60 .32" : ".62 .40 .22";
    bodies += `
    <body name="slab_${i}" pos="0 0 ${z}" euler="0 0 ${rot}">
      <freejoint/>
      <geom type="box" size=".19 .032 .06" mass=".30" rgba="${color} 1" friction=".9"/>
    </body>`;
  }
  const balls = [".9", "0", "-.55"].
    map((x, i) => `
    <body name="ball_${i}" pos="${x} ${i % 2 ? 0.3 : -0.3} .07">
      <freejoint/>
      <geom type="sphere" size=".07" mass=".2" rgba=".40 .55 .90 1" friction=".5"/>
    </body>`).
    join("");
  return `
<mujoco model="tower">
  <compiler angle="degree"/>
  <option timestep="0.004" gravity="0 0 -9.81"/>
  <default>
    <geom density="600"/>
  </default>
  <worldbody>
    <light pos="0 -1.5 3.5" dir="0.3 0.4 -1" diffuse=".9 .9 .9"/>
    <light pos="2 2 3" dir="-.4 -.4 -1" diffuse=".5 .5 .55"/>
    <geom name="floor" type="plane" size="6 6 0.1" rgba=".93 .93 .95 1"/>
    ${bodies}${balls}
  </worldbody>
</mujoco>
`;
}

// ---------------------------------------------------------------------------
// Scene registry
// ---------------------------------------------------------------------------
export const SCENES = [
  {
    id: "pushbot",
    xml: PUSHBOT_XML,
    label: "Push Bot",
    hint: "Drag the robot to shove it. Servos hold the pose; BALANCE ASSIST adds an ankle/hip reflex.",
    camera: { pos: [2.6, -3.0, 1.9], target: [0, 0, 0.85] },
    controls: { type: "assist" },
  },
  {
    id: "arm",
    xml: ARM_XML,
    label: "Arm & Blocks",
    hint: "Drive the six-axis arm with the sliders, or grab links and blocks with the mouse.",
    camera: { pos: [1.5, -1.9, 1.5], target: [0.3, 0, 0.4] },
    controls: { type: "joints" },
  },
  {
    id: "tower",
    xml: towerXML(),
    label: "Block Tower",
    hint: "Grab a slab and pull it out, or just bowl the whole thing over.",
    camera: { pos: [1.8, -2.4, 1.6], target: [0, 0, 0.6] },
    controls: { type: "none" },
  },
];

export function sceneById(id) {
  return SCENES.find((s) => s.id === id);
}
