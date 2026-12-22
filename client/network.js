import server from '../config/server.json' with { type: 'json' }
export function connect(join, input, handle, lost) {
  const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/')
  let nextPing = 0,
    active = false
  function send(data) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  const timer = setInterval(() => {
    if (!active) return
    const t = performance.now()
    if (t > nextPing) {
      send({ op: 'ping', t })
      nextPing = t + 2000
    }
    send(input())
  }, 1000 / server.tickRate)
  const timeout = setTimeout(() => {
    if (!active) socket.close()
  }, 12000)
  socket.onopen = () => send(join)
  socket.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.op === 'welcome') active = true
    handle(msg)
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
