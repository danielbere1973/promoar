import { createHmac, timingSafeEqual } from 'crypto'

// Nonce firmado para autenticar el aviso de "huella de bot" desde el cliente
// (ver POST /api/bot-signal/route.ts) sin exponer VTEX_SESSION_SECRET al
// browser. El servidor genera el nonce al renderizar la página de detalle
// (app/promos/[slug]/page.tsx, app/comercios/[slug]/page.tsx) y lo pasa como
// prop a un componente cliente; el cliente lo reenvía tal cual al reportar
// sospecha de bot. Sin esto, cualquiera podría pegarle al endpoint con un IP
// ajeno y banearlo (o falsear bot_suspected en el tracking de otro usuario).
//
// Formato: `${expiresAtMs}.${hex(hmac)}`. HMAC sobre `expiresAtMs` solo (no
// hace falta atar el nonce a la IP/slug — el peor caso de reuso es reportar
// una sospecha de bot un poco tarde, no una escalada de privilegios).
const TTL_MS = 10 * 60_000 // 10 minutos — más que de sobra para que cargue la página y corra el chequeo de fingerprint en el cliente

function getSecret(): string {
  const secret = process.env.VTEX_SESSION_SECRET
  if (!secret) throw new Error('VTEX_SESSION_SECRET no configurado')
  return secret
}

function sign(expiresAtMs: number): string {
  return createHmac('sha256', getSecret()).update(String(expiresAtMs)).digest('hex')
}

export function createBotSignalNonce(): string {
  const expiresAtMs = Date.now() + TTL_MS
  return `${expiresAtMs}.${sign(expiresAtMs)}`
}

export function verifyBotSignalNonce(nonce: string | null | undefined): boolean {
  if (!nonce) return false
  const dotIndex = nonce.indexOf('.')
  if (dotIndex <= 0) return false
  const expiresAtRaw = nonce.slice(0, dotIndex)
  const providedSig = nonce.slice(dotIndex + 1)
  const expiresAtMs = Number(expiresAtRaw)
  if (!Number.isFinite(expiresAtMs)) return false
  if (Date.now() > expiresAtMs) return false

  const expectedSig = sign(expiresAtMs)
  const a = Buffer.from(providedSig)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
