import { build, preview } from 'vite'

await build()
const server = await preview({ preview: { port: 0 } })
process.send(server.httpServer.address().port)
