<script setup>
// Live simulation tab: scenario config -> /ws/sim live stream -> 3D viewport.
import { ref, reactive, computed, onBeforeUnmount } from 'vue'
import { useSimStore } from '../stores/sim'
import { fetchCatalog } from '../api'
import SimViewport from '../components/SimViewport.vue'

const store = useSimStore()
const catalog = ref(null)
fetchCatalog().then((c) => (catalog.value = c)).catch(() => {})

const cfg = reactive({
  nObstacles: 5,
  size: 10,
  terrain: 'procedural',
  difficulty: 0.5,
  trafficCount: 16,
  twinMode: true,
  twinEdges: [
    { edge: '1003-1004', speed: 4.0 },
    { edge: '1004-1005', speed: 2.7 },
  ],
  egoVehicle: true,
  egoOrigin: [-200, 0, 0],
  egoDest: [200, 150, 0],
  robots: [
    { name: 'r0', type: 'wheeled', position: [-4, 0, 0] },
    { name: 'r1', type: 'wheeled', position: [-4, 2, 0] },
  ],
  useComm: true,
  algorithmKind: 'navigation',
  algorithmName: 'potential_field',
  goal: [4, 0, 0],
  stepsPerRequest: 1,
  speedHz: 10,
})

const isCity = computed(() => cfg.terrain === 'city')

let timer = null
const running = ref(false)

const algoList = computed(() =>
  catalog.value?.algorithms[cfg.algorithmKind] ?? [])

function buildConfig() {
  const env = cfg.terrain === 'procedural'
    ? { procedural: { n_obstacles: cfg.nObstacles, size: cfg.size } }
    : cfg.terrain === 'city'
      ? { city: { source: 'mini' } }
      : { terrain: cfg.terrain,
          terrain_kwargs: { difficulty: cfg.difficulty } }
  const algos = []
  let robots = cfg.robots.map((r) => ({
    name: r.name, type: r.type,
    position: r.position, max_speed: 2.0 }))
  if (isCity.value && cfg.egoVehicle) {
    // ego 车辆:A* 路由 + Pure Pursuit 驾驶栈,取代默认轮式机器人
    robots = [{ name: 'ego', type: 'vehicle',
                position: cfg.egoOrigin, max_speed: 30.0 }]
    algos.push({ kind: 'driving', name: 'astar_frenet',
                 config: { robot_id: 'ego', origin: cfg.egoOrigin,
                           destination: cfg.egoDest, cruise_speed: 9.0 } })
  } else if (cfg.algorithmKind && cfg.algorithmName) {
    const ac = { kind: cfg.algorithmKind, name: cfg.algorithmName,
                 config: { robot_id: 'r0', goal: cfg.goal } }
    algos.push(ac)
  }
  return {
    env,
    robots,
    algorithms: algos,
    comm: cfg.useComm ? { channel: 'free_space' } : null,
    traffic: cfg.terrain === 'city'
      ? { n: cfg.trafficCount, desired_speed: 8.0, seed: 0 }
      : null,
    twin: (cfg.terrain === 'city' && cfg.twinMode)
      ? { edges: Object.fromEntries(
          cfg.twinEdges.map((e) => [e.edge, { speed: e.speed }])) }
      : null,
    world: { dt: 0.1, seed: 0, lidar_rays: 36, lidar_range: 6.0 },
  }
}

function start() {
  // 重建场景必须先停掉旧 interval，否则旧定时器继续对新会话发 step，
  // 再点"播放"会叠加第二个 interval（双倍速、且无法停止）
  if (timer) { clearInterval(timer); timer = null }
  running.value = false
  store.connect(buildConfig())
}
function stop() {
  if (timer) { clearInterval(timer); timer = null }
  running.value = false
  store.disconnect()
}
function playPause() {
  if (running.value) {
    clearInterval(timer); timer = null; running.value = false
  } else {
    timer = setInterval(
      () => store.stepOnce(cfg.stepsPerRequest), 1000 / cfg.speedHz)
    running.value = true
  }
}
function reset() { store.reset() }
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const metricRows = computed(() => {
  const f = store.frame
  if (!f || !f.algorithms) return []
  return Object.entries(f.algorithms).flatMap(([alg, m]) =>
    Object.entries(m).map(([k, v]) => ({
      name: `${alg.split(' ')[0]}.${k}`, value: v })))
})

function fmt(v) {
  return typeof v === 'number' ? v.toFixed(3) : String(v)
}
</script>

<template>
  <div class="sim-view">
    <aside class="config panel">
      <h3>场景配置</h3>
      <label>环境
        <select v-model="cfg.terrain">
          <option value="procedural">程序化障碍场景</option>
          <option value="city">城市街景（mini city + 交通流）</option>
          <option v-for="t in catalog?.terrains ?? []" :key="t" :value="t">
            {{ t }}
          </option>
        </select>
      </label>
      <label v-if="cfg.terrain === 'procedural'">障碍数量
        <input type="range" v-model.number="cfg.nObstacles" min="0" max="20" />
        <span class="muted">{{ cfg.nObstacles }}</span>
      </label>
      <label v-if="isCity">交通流车辆数
        <input type="range" v-model.number="cfg.trafficCount" min="0" max="60" />
        <span class="muted">{{ cfg.trafficCount }}</span>
      </label>
      <label v-if="isCity">自动驾驶 ego 车辆
        <input type="checkbox" v-model="cfg.egoVehicle" />
      </label>
      <label v-if="isCity">数字孪生模式(KPI + 真实路况校准)
        <input type="checkbox" v-model="cfg.twinMode" />
      </label>
      <template v-if="isCity && cfg.twinMode">
        <label v-for="(e, i) in cfg.twinEdges" :key="e.edge"
               class="twin-edge">
          真实路况 {{ e.edge }}
          <div class="row">
            <input type="number" v-model.number="cfg.twinEdges[i].speed"
                   step="0.5" min="0" max="15" />
            <span class="muted">m/s</span>
          </div>
        </label>
      </template>
      <template v-if="isCity && cfg.egoVehicle">
        <label>起点 (x, y)
          <div class="row">
            <input type="number" v-model.number="cfg.egoOrigin[0]" />
            <input type="number" v-model.number="cfg.egoOrigin[1]" />
          </div>
        </label>
        <label>终点 (x, y)
          <div class="row">
            <input type="number" v-model.number="cfg.egoDest[0]" />
            <input type="number" v-model.number="cfg.egoDest[1]" />
          </div>
        </label>
      </template>
      <label v-if="!isCity && cfg.terrain !== 'procedural'">难度
        <input type="range" v-model.number="cfg.difficulty" min="0" max="1" step="0.1" />
        <span class="muted">{{ cfg.difficulty }}</span>
      </label>
      <label v-if="!isCity">场地尺寸
        <input type="number" v-model.number="cfg.size" min="4" max="30" />
      </label>
      <label>启用通信网络
        <input type="checkbox" v-model="cfg.useComm" />
      </label>

      <h3 style="margin-top:14px">算法</h3>
      <label>类型
        <select v-model="cfg.algorithmKind">
          <option v-for="k in Object.keys(catalog?.algorithms ?? {})"
                  :key="k" :value="k">{{ k }}</option>
        </select>
      </label>
      <label>算法
        <select v-model="cfg.algorithmName">
          <option v-for="a in algoList" :key="a.name" :value="a.name">
            {{ a.name }}
          </option>
        </select>
      </label>
      <label v-if="cfg.algorithmKind === 'navigation'">目标点
        <div class="row">
          <input type="number" v-model.number="cfg.goal[0]" />
          <input type="number" v-model.number="cfg.goal[1]" />
          <input type="number" v-model.number="cfg.goal[2]" />
        </div>
      </label>

      <div class="actions">
        <button class="btn" @click="start"
                :disabled="store.status === 'connecting'">
          {{ store.world ? '重建场景' : '连接仿真' }}
        </button>
        <button class="btn ghost" @click="stop" v-if="store.ws">断开</button>
      </div>
      <p v-if="store.error" class="error">{{ store.error }}</p>
    </aside>

    <section class="stage">
      <SimViewport />
      <div class="playbar panel">
        <button class="btn" @click="playPause" :disabled="!store.world">
          {{ running ? '⏸ 暂停' : '▶ 播放' }}
        </button>
        <button class="btn ghost" @click="store.stepOnce(1)"
                :disabled="!store.world">单步</button>
        <button class="btn ghost" @click="reset" :disabled="!store.world">
          重置
        </button>
        <label>倍速
          <input type="range" v-model.number="cfg.speedHz" min="1" max="60" />
          <span class="muted">{{ cfg.speedHz }} Hz</span>
        </label>
        <span class="status" :data-s="store.status">{{ store.status }}</span>
        <span class="muted">t = {{ store.simTime.toFixed(2) }} s ·
          step {{ store.step }}</span>
      </div>
    </section>

    <aside class="metrics panel">
      <h3>实时指标</h3>
      <div v-if="store.world" class="world-info">
        <p v-for="r in store.world.robots" :key="r.id">
          <b>{{ r.id }}</b> <span class="muted">{{ r.kind }}</span>
        </p>
        <p class="muted">算法: {{ store.world.algorithms.join(', ') }}</p>
        <p class="muted">通信: {{ store.world.has_comm ? '已启用' : '无' }}</p>
        <p v-if="store.world.has_traffic" class="muted">
          交通流: {{ (store.frame?.traffic ?? []).length }} 辆车运行中
        </p>
        <p v-if="store.world.is_twin" class="muted twin-badge">
          数字孪生模式:活跃块调度 + TwinSync 校准
        </p>
      </div>
      <div v-if="store.kpi" class="kpi-block">
        <h4>城市 KPI(实时)</h4>
        <table class="kpi-table">
          <tbody>
            <tr><td>交通均速</td><td class="num">{{ store.kpi.traffic.mean_speed.toFixed(2) }} m/s</td></tr>
            <tr><td>流量率</td><td class="num">{{ (store.kpi.traffic.flow_fraction * 100).toFixed(0) }} %</td></tr>
            <tr><td>车辆数</td><td class="num">{{ store.kpi.traffic.n_vehicles }}</td></tr>
            <tr><td>任务进度</td><td class="num">{{ (store.kpi.mission.mean_progress * 100).toFixed(1) }} %</td></tr>
            <tr><td>能耗</td><td class="num">{{ store.kpi.energy.kwh.toFixed(3) }} kWh</td></tr>
            <tr><td>碳排放</td><td class="num">{{ store.kpi.energy.co2_kg.toFixed(3) }} kg CO₂</td></tr>
          </tbody>
        </table>
      </div>
      <table v-if="metricRows.length">
        <tbody>
          <tr v-for="m in metricRows" :key="m.name">
            <td>{{ m.name }}</td>
            <td class="num">{{ fmt(m.value) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">等待仿真帧…</p>
    </aside>
  </div>
</template>

<style scoped>
.sim-view {
  display: grid;
  grid-template-columns: 260px 1fr 240px;
  gap: 12px;
  height: 100%;
  padding: 12px;
}
.config { display: flex; flex-direction: column; gap: 8px; overflow-y: auto; }
.config label, .playbar label {
  display: flex; flex-direction: column; gap: 4px; font-size: 13px;
}
.config .row { display: flex; gap: 6px; }
.stage { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.stage > :first-child { flex: 1; min-height: 0; }
.playbar {
  display: flex; align-items: center; gap: 14px;
  flex-wrap: wrap; padding: 10px 14px;
}
.playbar label { flex-direction: row !important; align-items: center; gap: 8px; }
.status { font-weight: 600; }
.status[data-s="live"] { color: var(--ok); }
.status[data-s="error"] { color: #ff4d6d; }
.status[data-s="connecting"] { color: var(--warn); }
.metrics { overflow-y: auto; }
.metrics table { width: 100%; border-collapse: collapse; font-size: 12px; }
.metrics td { padding: 3px 4px; border-bottom: 1px solid var(--border); }
.metrics td.num { text-align: right; font-family: Consolas, monospace; }
.error { color: #ff4d6d; font-size: 12px; }
.actions { display: flex; gap: 8px; margin-top: 10px; }
.world-info p { margin: 4px 0; font-size: 13px; }
.twin-badge { color: #4d9fff; font-weight: 600; }
.kpi-block h4 { margin: 12px 0 6px; font-size: 13px; }
.kpi-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.kpi-table td { padding: 3px 4px; border-bottom: 1px solid var(--border); }
.kpi-table td.num { text-align: right; font-family: Consolas, monospace; }
.twin-edge { font-size: 12px; }
</style>
