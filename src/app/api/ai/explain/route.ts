import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const Body = z.object({
  question: z.string().min(1).max(4000),
  options: z.array(z.string().max(1000)).max(6).optional(),
  answer: z.string().max(2000).optional(),
  userSelected: z.string().max(20).optional(),
  explanation: z.string().max(4000).optional(),
  topic: z.string().max(200).optional(),
  followUp: z.string().min(1).max(600),
})

function aiConfig() {
  const apiKey = process.env.AI_API_KEY?.trim() || ''
  const baseUrl = (process.env.AI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const model = process.env.AI_MODEL?.trim() || 'gpt-4o-mini'
  return { apiKey, baseUrl, model, enabled: apiKey.length > 0 }
}

export async function GET() {
  const { enabled, model } = aiConfig()
  return NextResponse.json({ enabled, model: enabled ? model : null })
}

export async function POST(req: NextRequest) {
  const { apiKey, baseUrl, model, enabled } = aiConfig()
  if (!enabled) {
    return NextResponse.json(
      { error: '服务端未配置 AI_API_KEY，可使用「复制给 AI 追问」按钮' },
      { status: 503 },
    )
  }

  try {
    const parsed = Body.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({ error: '请求参数格式不合法' }, { status: 400 })
    }
    const d = parsed.data
    const optsText = d.options?.length
      ? d.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')
      : ''

    const userContent = [
      d.topic ? `【考点】${d.topic}` : '',
      `【题干】${d.question}`,
      optsText ? `【选项】\n${optsText}` : '',
      d.userSelected ? `【我的选择】${d.userSelected}` : '',
      d.answer ? `【参考答案】${d.answer}` : '',
      d.explanation ? `【已有解析】${d.explanation}` : '',
      `【我的追问】${d.followUp}`,
    ]
      .filter(Boolean)
      .join('\n\n')

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30000)

    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 900,
        messages: [
          {
            role: 'system',
            content:
              '你是考研计算机 408 冲刺辅导教练。请用中文直接切中要害回答考生追问：先给结论或直觉反例，再给 2-4 条核心推导或秒杀口诀，简洁清晰，不写废话。',
          },
          { role: 'user', content: userContent },
        ],
      }),
    }).finally(() => clearTimeout(timer))

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `AI 接口返回异常（HTTP ${upstream.status}），请检查 AI_BASE_URL / AI_MODEL 配置` },
        { status: 502 },
      )
    }

    const json = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const reply = json.choices?.[0]?.message?.content?.trim()
    if (!reply) {
      return NextResponse.json({ error: 'AI 未返回有效内容' }, { status: 502 })
    }
    return NextResponse.json({ reply })
  } catch (e) {
    const isAbort = e instanceof Error && e.name === 'AbortError'
    return NextResponse.json(
      { error: isAbort ? 'AI 响应超时，请重试' : 'AI 追问请求失败，请稍后再试' },
      { status: 500 },
    )
  }
}
