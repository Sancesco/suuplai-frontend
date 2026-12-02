import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { enviarCorreoHtml } from '@/lib/gmail'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Relevo interno de correo: otras apps de Suuplai (el CRM del agente) mandan reportes desde la
// cuenta de Gmail ya conectada en /outbound. Protegido con INTERNO_CORREO_SECRET (Bearer).
// Body: { para: string[] | 'yo', asunto, html }.  'yo' = a la propia cuenta conectada (pruebas).
export async function POST(req: Request) {
  const secreto = process.env.INTERNO_CORREO_SECRET
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) return NextResponse.json({ ok: false, error: 'no autorizado' }, { status: 401 })
  const sb = getSupabaseAdmin(); if (!sb) return NextResponse.json({ ok: false, error: 'no config' }, { status: 500 })
  const b = await req.json().catch(() => null)
  const asunto = String(b?.asunto ?? '').slice(0, 250), html = String(b?.html ?? '')
  if (!asunto || !html) return NextResponse.json({ ok: false, error: 'falta asunto o html' }, { status: 400 })
  const { data } = await sb.from('outbound_config').select('clave,valor')
  const m = new Map((data ?? []).map((r: { clave: string; valor: unknown }) => [r.clave, r.valor]))
  const from = String(m.get('from_email') || 'santiago@suups.com.mx'), fromNombre = String(m.get('from_nombre') || 'Santiago Céspedes')
  const para: string[] = b?.para === 'yo' ? [from] : (Array.isArray(b?.para) ? b.para : []).map((x: unknown) => String(x).trim()).filter((x: string) => /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(x)).slice(0, 5)
  if (!para.length) return NextResponse.json({ ok: false, error: 'sin destinatarios válidos' }, { status: 400 })
  try {
    const id = await enviarCorreoHtml(sb, { from, fromNombre, to: para, subject: asunto, html })
    return NextResponse.json({ ok: true, id, de: from, para })
  } catch (e) {
    return NextResponse.json({ ok: false, error: String((e as Error)?.message ?? e) }, { status: 502 })
  }
}
