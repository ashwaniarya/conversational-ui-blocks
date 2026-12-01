import type { StreamEvent } from './reducer.ts'

export type Scenario = 'happy' | 'unknown' | 'error' | 'bakery'
export type TimedEvent = { delayMs: number; event: StreamEvent }

export const userPrompts: Record<Scenario, string> = {
  happy: 'Find me beginner sourdough videos',
  unknown: 'Find me beginner sourdough videos',
  error: 'Find me beginner sourdough videos',
  bakery: 'How did the bakery do this month?',
}

const videos = [
  { title: 'Sourdough from scratch, no mixer', channel: 'Slow Kitchen', duration: '14:02' },
  { title: 'The 3 mistakes that flatten your loaf', channel: 'Crumb Lab', duration: '8:47' },
  { title: 'Shaping a batard, explained slowly', channel: 'Weekend Baker', duration: '6:15' },
]

const answerText = 'I found three short videos that cover starter, shaping and the most common mistakes. Start with the first one.'

const kpis = [
  { label: 'Revenue', value: '$18,400', change: '+12%' },
  { label: 'Orders', value: '1,240', change: '+8%' },
]
const weeklyRevenue = [
  { week: 'W1', revenue: 3900 },
  { week: 'W2', revenue: 4300 },
  { week: 'W3', revenue: 4700 },
  { week: 'W4', revenue: 5500 },
]
const topProducts = [
  { product: 'Croissant', units: 820 },
  { product: 'Sourdough', units: 610 },
  { product: 'Cinnamon roll', units: 450 },
]
const bakeryAnswerParts = ['Revenue is up 12% on October. ', 'Week 4 was the best week, and croissants led. ', 'Reviews did not load, so I left feedback out.']

const dashboardProps = (trendData: object[], topData: object[], kpiTiles: object[]) => ({
  title: 'November',
  kpis: kpiTiles,
  slots: {
    trend: { component: 'LineChart', props: { x: 'week', y: 'revenue', data: trendData } },
    top: { component: 'BarChart', props: { x: 'product', y: 'units', data: topData } },
  },
})

const wordChunks = (text: string) => text.match(/\S+\s*/g) ?? []

const suggestionEvents = (at: EventFactory, questions: string[]): TimedEvent[] => [
  at(200, 'suggestions_start', { block_id: 'suggest_1' }),
  ...questions.map((question) => at(120, 'suggestions_chunk', { block_id: 'suggest_1', content: question })),
  at(80, 'suggestions_end', { block_id: 'suggest_1', questions }),
]

type EventFactory = (delayMs: number, type: string, fields?: Record<string, any>) => TimedEvent

function factoryFor(crid: string): EventFactory {
  return (delayMs, type, fields = {}) => ({ delayMs, event: { type, crid, ...fields } })
}

function buildBakeryScenario(at: EventFactory): TimedEvent[] {
  const answerChunk = (index: number) => at(250, 'answer_chunk', { content: bakeryAnswerParts[index], contentType: 'str' })
  const slotPatch = (slotId: string, data: object[]) => at(300, 'component_chunk', { block_id: 'block_1', delta: { slots: { [slotId]: { props: { data } } } } })
  return [
    at(0, 'response_start'),
    at(150, 'processing_start', { query: userPrompts.bakery }),
    at(200, 'tool_call_start', { call_id: 'call-1', tool: 'fetch_sales' }),
    at(50, 'tool_call_start', { call_id: 'call-2', tool: 'fetch_products' }),
    at(50, 'tool_call_start', { call_id: 'call-3', tool: 'fetch_reviews' }),
    at(500, 'tool_call_end', { call_id: 'call-2', status: 'ok', content: '12 products', contentType: 'str' }),
    at(400, 'tool_call_end', { call_id: 'call-3', status: 'error', content: 'reviews timed out', contentType: 'str' }),
    at(400, 'tool_call_end', { call_id: 'call-1', status: 'ok', content: '30 days of sales', contentType: 'str' }),
    at(200, 'processing_end', { status: 'success' }),
    at(150, 'answer_start'),
    at(100, 'component_start', { block_id: 'block_1', component: 'SalesDashboard', props: dashboardProps([], [], []) }),
    answerChunk(0),
    at(300, 'component_chunk', { block_id: 'block_1', delta: { kpis } }),
    slotPatch('trend', weeklyRevenue.slice(0, 2)),
    answerChunk(1),
    slotPatch('trend', weeklyRevenue),
    slotPatch('top', topProducts),
    answerChunk(2),
    at(200, 'answer_end', { full_answer: bakeryAnswerParts.join(''), tools_used: ['fetch_sales', 'fetch_products'] }),
    at(100, 'component_end', { block_id: 'block_1', props: dashboardProps(weeklyRevenue, topProducts, kpis) }),
    at(100, 'response_end', { status: 'success' }),
  ]
}

export function buildScenario(scenario: Scenario): TimedEvent[] {
  if (scenario === 'bakery') return buildBakeryScenario(factoryFor('789'))
  const at = factoryFor(`r_${scenario}`)
  const answerChunks = wordChunks(answerText)

  const beforeComponent: TimedEvent[] = [
    at(0, 'response_start'),
    at(150, 'processing_start'),
    at(100, 'thinking_start'),
    at(300, 'thinking_chunk', { content: 'The user wants beginner sourdough videos.' }),
    at(500, 'thinking_chunk', { content: 'Search for short, well-rated tutorials.' }),
    at(100, 'thinking_end'),
    at(300, 'tool_call_start', { call_id: 'call_1', tool: 'search_videos' }),
    at(900, 'tool_call_end', { call_id: 'call_1', status: 'ok', content: '3 videos found' }),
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
    at(300, 'component_end', { block_id: 'block_1', props: { videos } }),
    ...suggestionEvents(at, ['How do I feed a starter?', 'Show me rye recipes', 'Why is my crumb dense?']),
    at(100, 'response_end'),
  ]
}
