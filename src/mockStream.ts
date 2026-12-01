import type { StreamEvent } from './reducer.ts'

export type Scenario = 'happy' | 'unknown' | 'error'
export type TimedEvent = { delayMs: number; event: StreamEvent }

const videos = [
  { title: 'Sourdough from scratch, no mixer', channel: 'Slow Kitchen', duration: '14:02' },
  { title: 'The 3 mistakes that flatten your loaf', channel: 'Crumb Lab', duration: '8:47' },
  { title: 'Shaping a batard, explained slowly', channel: 'Weekend Baker', duration: '6:15' },
]

const answerText = 'I found three short videos that cover starter, shaping and the most common mistakes. Start with the first one.'

export function buildScenario(scenario: Scenario): TimedEvent[] {
  const crid = `r_${scenario}`
  const at = (delayMs: number, type: string, fields: Record<string, any> = {}): TimedEvent => ({
    delayMs,
    event: { type, crid, ...fields },
  })
  const answerChunks = answerText.match(/\S+\s*/g) ?? []

  const beforeComponent: TimedEvent[] = [
    at(0, 'response_start'),
    at(150, 'processing_start'),
    at(400, 'thinking', { content: 'The user wants beginner sourdough videos.' }),
    at(500, 'thinking', { content: 'Search for short, well-rated tutorials.' }),
    at(300, 'tool_call_start'),
    at(100, 'tool_call', { tool: 'search_videos', call_id: 'call_1' }),
    at(900, 'tool_result', { call_id: 'call_1', content: '3 videos found' }),
    at(100, 'tool_call_end'),
    at(200, 'processing_end'),
    at(150, 'answer_start'),
    ...answerChunks.map((chunk) => at(60, 'answer_chunk', { content: chunk })),
  ]
  if (scenario === 'error') {
    return [...beforeComponent.slice(0, -6), at(400, 'error', { message: 'Upstream model timed out' })]
  }
  return [
    ...beforeComponent,
    at(100, 'answer_end', { full_answer: answerText }),
    at(200, 'component_start', {
      block_id: 'block_1',
      component: scenario === 'unknown' ? 'PriceChart' : 'VideoList',
      props: { videos },
    }),
    at(300, 'component_end', { block_id: 'block_1' }),
    at(200, 'suggestions', {
      questions: ['How do I feed a starter?', 'Show me rye recipes', 'Why is my crumb dense?'],
    }),
    at(100, 'response_end'),
  ]
}
