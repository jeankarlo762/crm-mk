import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import multipart from '@fastify/multipart'
import { z } from 'zod'
import { authenticate, requireRole } from '../shared/http/auth'
import { httpError } from '../shared/http/errors'
import { idParam } from '../shared/http/validation'
import * as docs from '../services/customer-document.service'

const uploadOptions = { bodyLimit: docs.MAX_DOCUMENT_BYTES + 512 * 1024 }
const attachQuery = z.object({
  markSigned: z.enum(['true', 'false']).default('true'),
  customerId: z.string().min(1).max(64).optional(),
})

async function readFile(request: FastifyRequest) {
  const part = await request.file()
  if (!part) throw httpError(400, 'Envie o arquivo no campo "file"')
  // toBuffer lança 413 se passar do limite configurado no multipart.
  return { filename: part.filename, buffer: await part.toBuffer() }
}

/** Entrega o arquivo guardado: tipo fixo (já validado no upload), sem sniffing e com nome seguro. */
function sendFile(reply: FastifyReply, file: { fileName: string; mimeType: string; data: Uint8Array | Buffer }) {
  return reply
    .header('Content-Type', file.mimeType)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .header('Content-Disposition', `attachment; filename="${encodeURIComponent(file.fileName)}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`)
    .send(Buffer.from(file.data))
}

/** Documentos de clientes e contratos assinados: ADMIN e MANAGER (contêm dados contratuais). */
export async function documentRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  app.addHook('preHandler', requireRole('ADMIN', 'MANAGER'))
  await app.register(multipart, { limits: { fileSize: docs.MAX_DOCUMENT_BYTES, files: 1, fields: 5 } })

  // Contrato assinado: guarda no contrato e na ficha do cliente (e, por padrão, dá baixa no contrato).
  app.post('/contracts/:id/signed', uploadOptions, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const q = attachQuery.parse(request.query)
    const file = await readFile(request)
    const out = await docs.attachSignedContract(id, file, request.user.id, { markAsSigned: q.markSigned === 'true', customerId: q.customerId })
    return reply.status(201).send(out)
  })

  app.get('/contracts/:id/signed', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return sendFile(reply, await docs.getSignedContractFile(id))
  })

  // Ficha do cliente
  app.get('/customers/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await docs.listCustomerDocuments(id))
  })

  app.post('/customers/:id', uploadOptions, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.status(201).send(await docs.uploadCustomerDocument(id, await readFile(request), request.user.id))
  })

  app.get('/:id/download', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return sendFile(reply, await docs.getDocumentFile(id))
  })

  app.delete('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await docs.removeDocument(id, request.user.id)
    return reply.send({ success: true })
  })
}
