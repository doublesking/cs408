import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const HistoryItem = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(2000),
})

const Body = z.object({
  /** free=自由问知识点 / hint=答题前不剧透提示 / explain=作答后错因精讲 */
  mode: z.enum(['free', 'hint', 'explain']).optional(),
  question: z.string().max(4000).optional(),
  code: z.string().max(3000).optional(),
  options: z.array(z.string().max(1000)).max(6).optional(),
  answer: z.string().max(2000).optional(),
  userSelected: z.string().max(20).optional(),
  explanation: z.string().max(4000).optional(),
  topic: z.string().max(200).optional(),
  chapterTitle: z.string().max(200).optional(),
  history: z.array(HistoryItem).max(8).optional(),
  followUp: z.string().min(1).max(800),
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
    const mode = d.mode ?? (d.question ? (d.answer ? 'explain' : 'hint') : 'free')

    const optsText = d.options?.length
      ? d.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')
      : ''

    let systemPrompt =
      '你是「星玲」，考研计算机 408 的贴身冲刺助教（友好、干练、专注提分）。用中文直接切中要害回答：先给清晰结论或核心定义，再给 2-4 条推导/对比或考场秒杀口诀，简洁不废话。'

    if (mode === 'hint') {
      systemPrompt =
        '你是「星玲」，考研计算机 408 的贴身冲刺助教。考生正在【答题前】向你请教当前题目的相关知识点或解题思路。铁律：绝对不要直接透露最终选项字母或直接报出答案！请只讲解本题涉及的核心知识点定义、关键公式、审题突破口或常见避坑提醒，引导考生自己选出正确答案。回答简洁清晰。'
    } else if (mode === 'explain') {
      systemPrompt =
        '你是「星玲」，考研计算机 408 的贴身冲刺助教。考生已完成作答并向你追问：请先一句点破核心结论/错因，再给极简验证或反例，最后给一句好记的考场口诀，简洁直接。'
    }

    const contextBlocks = [
      d.chapterTitle ? `【当前阅读笔记章节】${d.chapterTitle}` : '',
      d.topic ? `【当前考点】${d.topic}` : '',
      d.question ? `【当前题干】${d.question}` : '',
      d.code ? `【题目代码】\n\`\`\`\n${d.code}\n\`\`\`` : '',
      optsText ? `【选项】\n${optsText}` : '',
      mode === 'explain' && d.userSelected ? `【考生选择】${d.userSelected}` : '',
      mode === 'explain' && d.answer ? `【参考答案】${d.answer}` : '',
      mode === 'explain' && d.explanation ? `【已有解析】${d.explanation}` : '',
    ].filter(Boolean)

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: systemPrompt },
    ]

    if (contextBlocks.length > 0) {
      messages.push({
        role: 'system',
        content: `当前学习上下文（仅供参考，勿脱离上下文胡编）：\n${contextBlocks.join('\n')}`,
      })
    }

    if (d.history?.length) {
      for (const h of d.history.slice(-8)) {
        messages.push({ role: h.role, content: h.content })
      }
    }

    messages.push({ role: 'user', content: d.followUp })

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 35000)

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
        max_tokens: 1000,
        messages,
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
      { error: isAbort ? '星玲思考超时啦，请再试一次' : 'AI 请求失败，请稍后再试' },
      { status: 500 },
    )
  }
}
