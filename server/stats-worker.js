import { parentPort, workerData } from 'node:worker_threads'
import { instanceStats } from './metrics.js'

// Host and volume probes may block. Return only the fields used by the staff UI.
parentPort.on('message', () => {
  const { ram, disk, saves, cpuPercent } = instanceStats(workerData)
  parentPort.postMessage({ ram, disk: { free: disk.free }, saves, cpuPercent })
})
