'use client'

import * as React from 'react'
import { Check, Copy, ShieldCheck, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { letterOf } from '@/data/types'
import type { Question } from '@/data/types'
import { useUI } from '@/lib/store'

function buildCopyPrompt(q: Question, answered: boolean, userSelected?: string | null): string {
  const opts = q.options?.map((o, i) => `${letterOf(i)}. ${o}`).join('\n') ?? ''
  if (!answered) {
    return [
      `我正在做考研 408 题目（${q.id}，考点：${q.topic}），请【不要直接透露答案】，只讲本题涉及的知识点、核心公式和审题切入点：`,
      '',
      `【题干】${q.question}`,
      q.code ? `\`\`\`${q.code.lang}\n${q.code.text}\n\`\`\`` : '',
      opts ? `【选项】\n${opts}` : '',
    ]
      .filter((line) => line !== undefined)
      .join('\n')
  }
  return [
    `我在刷考研 408 真题（${q.id}，考点：${q.topic}），请帮我用最直白的方式讲透这道题，并给一句考场秒杀口诀：`,
    '',
    `【题干】${q.question}`,
    q.code ? `\`\`\`${q.code.lang}\n${q.code.text}\n\`\`\`` : '',
    opts ? `【选项】\n${opts}` : '',
    userSelected ? `【我的选择】${userSelected}` : '',
    `【参考答案】${q.type === 'single' ? q.answer : (q.answerText ?? '')}`,
    `【原解析】${q.explanation}`,
    '',
    '请重点帮我讲清：1) 为什么我选的（或常见干扰项）是错的；2) 举一个极简小例子验证；3) 下次怎么 10 秒内秒杀同类题。',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
}

/** 题卡内快捷入口：答题前可一键唤起星玲问考点（不剧透），答题后可一键复盘或复制给外部 AI */
export function QuestionAiHelper({
  q,
  answered,
  userSelected,
}: {
  q: Question
  answered: boolean
  userSelected?: string | null
}) {
  const askPet = useUI((s) => s.askPet)
  const [copied, setCopied] = React.useState(false)

  const copyContext = async () => {
    try {
      await navigator.clipboard.writeText(buildCopyPrompt(q, answered, userSelected))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* 忽略剪贴板权限拒绝 */
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!answered ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 border-emerald-500/40 bg-emerald-500/[0.06] font-mono text-xs text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
          onClick={() => askPet('这道题考什么知识点？请给个审题思路提示（别说答案）')}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          答题前问星玲（考点/不剧透）
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 border-primary/40 bg-primary/[0.06] font-mono text-xs text-primary hover:bg-primary/15"
          onClick={() => askPet()}
        >
          <Sparkles className="h-3.5 w-3.5" />
          让星玲讲透这题
        </Button>
      )}

      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1.5 font-mono text-xs text-muted-foreground"
        onClick={copyContext}
      >
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        {copied ? '已复制 Prompt' : '复制给外部 AI'}
      </Button>
    </div>
  )
}
