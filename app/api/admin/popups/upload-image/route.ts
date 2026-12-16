export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { put } from '@vercel/blob'
import { getServerSession } from 'next-auth'
import { prisma } from '@/lib/prisma'

async function isAuthorized(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get('Authorization') || ''
  const secret = process.env.VTEX_SESSION_SECRET
  if (secret && auth === `Bearer ${secret}`) return true

  const session = await getServerSession()
  if (!session?.user?.email) return false
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { role: true },
  })
  return user?.role === 'ADMIN'
}

// POST — sube una imagen de popup y devuelve su URL pública
export async function POST(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const formData = await req.formData()
  const archivo = formData.get('file')
  if (!(archivo instanceof File)) return NextResponse.json({ error: 'Archivo inválido' }, { status: 400 })
  if (!archivo.type.startsWith('image/')) return NextResponse.json({ error: 'Solo se pueden subir imágenes' }, { status: 400 })

  try {
    const blob = await put(`popups/${archivo.name}`, archivo, {
      access: 'public',
      addRandomSuffix: true,
      token: process.env.BLOB_READ_WRITE_TOKEN_POPUPS_READ_WRITE_TOKEN,
    })
    return NextResponse.json({ url: blob.url })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error al subir la imagen' }, { status: 500 })
  }
}
