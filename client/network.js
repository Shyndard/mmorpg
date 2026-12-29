import { sequenced } from '../shared/transactions.js'
import { entityStream } from '../shared/stream.js'
import server from '../config/server.json' with { type: 'json' }
export function connect(join, input, handle, lost) {
  const decode = entityStream()
  const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/')
  let nextPing = 0,
    active = false
  let epoch,
    tx = 0
  function send(data) {
    if (epoch && sequenced(data.op)) data = { ...data, epoch, tx: ++tx }
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  const timer = setInterval(() => {
    if (!active) return
    const t = performance.now()
    if (t > nextPing) {
      send({ op: 'ping', t })
      nextPing = t + 2000
    }
    const movement = input()
    if (movement) send(movement)
  }, 1000 / server.tickRate)
  const timeout = setTimeout(() => {
    if (!active) socket.close()
  }, 12000)
  socket.onopen = () => send({ ...join, transactions: true, delta: true, stream: 2 })
  socket.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.op === 'welcome') {
      active = true
      epoch = msg.epoch
    }
    handle(decode(msg))
  }
  function cleanup() {
    clearInterval(timer)
    clearTimeout(timeout)
    socket.onmessage = null
    socket.onclose = null
  }
  socket.onclose = () => {
    cleanup()
    lost()
  }
  return {
    send,
    close() {
      cleanup()
      socket.close()
    },
  }
}
