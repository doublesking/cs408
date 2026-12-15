import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`
    return NextResponse.json({ ok: true, status: 'healthy' })
  } catch (e) {
    console.error('[health]', e)
    return NextResponse.json({ ok: false, status: 'unhealthy' }, { status: 503 })
  }
}
