// Live simulation store: owns the /ws/sim WebSocket connection and the
// latest world state (terrain, robots, lidar, comm links, algorithm metrics).
import { defineStore } from 'pinia'

export const useSimStore = defineStore('sim', {
  state: () => ({
    ws: null,
    status: 'idle',          // idle | connecting | live | paused | error
    error: '',
    world: null,             // {robots, algorithms, dt, has_comm, terrain}
    city: null,              // city geometry {buildings, roads} when env is a CityMap
    frame: null,             // latest frame from the server
    kpi: null,               // latest CityKPI snapshot (twin mode)
    step: 0,
    simTime: 0,
  }),
  actions: {
    connect(config) {
      this.disconnect()
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      this.status = 'connecting'
      this.error = ''
      const ws = new WebSocket(`${proto}://${location.host}/ws/sim`)
      this.ws = ws
      ws.onopen = () => ws.send(JSON.stringify({ type: 'create', config }))
      ws.onmessage = (ev) => this._onMessage(JSON.parse(ev.data))
      ws.onerror = () => {
        this.status = 'error'
        this.error = 'WebSocket 连接失败（后端未启动？）'
      }
      ws.onclose = () => {
        if (this.status !== 'error') this.status = 'idle'
      }
    },
    disconnect() {
      if (this.ws) {
        // 摘掉旧 socket 的回调：close 事件是异步触发的，留着会把新
        // 连接的 'connecting' 状态错误地改回 'idle'
        this.ws.onclose = null
        this.ws.onerror = null
        this.ws.close()
        this.ws = null
      }
      this.status = 'idle'
    },
    stepOnce(n = 1) {
      if (this.ws && this.ws.readyState === 1)
        this.ws.send(JSON.stringify({ type: 'step', n }))
    },
    reset() {
      if (this.ws && this.ws.readyState === 1)
        this.ws.send(JSON.stringify({ type: 'reset' }))
    },
    _onMessage(msg) {
      switch (msg.type) {
        case 'created':
          this.world = msg
          this.city = msg.city && msg.city.buildings ? msg.city : null
          this.kpi = null
          this.frame = null
          this.step = 0
          this.simTime = 0
          this.status = 'live'
          break
        case 'frame':
          this.frame = msg
          if (msg.kpi && msg.kpi.latest) this.kpi = msg.kpi.latest
          this.step = msg.step
          this.simTime = msg.t
          break
        case 'paused':
          this.status = 'paused'
          break
        case 'error':
          this.error = msg.message
          break
      }
    },
  },
})
