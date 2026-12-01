import type { StreamEvent } from './reducer.ts'

export type Scenario = 'happy' | 'unknown' | 'error' | 'bake'
export type TimedEvent = { delayMs: number; event: StreamEvent }

export const userPrompts: Record<Scenario, string> = {
  happy: 'Find me beginner sourdough videos',
  unknown: 'Find me beginner sourdough videos',
  error: 'Find me beginner sourdough videos',
  bake: 'Plan my weekend bake',
}

const videos = [
  { title: 'Sourdough from scratch, no mixer', channel: 'Slow Kitchen', duration: '14:02' },
  { title: 'The 3 mistakes that flatten your loaf', channel: 'Crumb Lab', duration: '8:47' },
  { title: 'Shaping a batard, explained slowly', channel: 'Weekend Baker', duration: '6:15' },
]

const answerText = 'I found three short videos that cover starter, shaping and the most common mistakes. Start with the first one.'

const recipe = {
  title: 'Weekend country loaf',
  steps: [
    'Fri 9pm: feed the starter',
    'Sat 9am: mix flour, water and levain',
    'Sat 10am-2pm: four sets of folds',
    'Sat 3pm: shape, then cold-proof overnight',
    'Sun 9am: bake 45 min in a Dutch oven',
  ],
}

const bakeAnswerText =
  'Here is a two-day plan built around one country loaf, with videos for the tricky steps. I could not check your pantry, so confirm you have bread flour and salt before Friday.'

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

function buildBakeScenario(at: EventFactory): TimedEvent[] {
  const answerChunks = wordChunks(bakeAnswerText)
  const streamedBody: TimedEvent[] = []
  // weave answer words, recipe steps and the video list so several blocks are open at the same time
  answerChunks.forEach((chunk, index) => {
    streamedBody.push(at(60, 'answer_chunk', { content: chunk }))
    if (index % 5 === 2) {
      const stepCount = Math.floor(index / 5) + 1
      if (stepCount <= recipe.steps.length) {
        streamedBody.push(at(80, 'component_chunk', { block_id: 'block_2', delta: { steps: recipe.steps.slice(0, stepCount) } }))
      }
    }
    if (index === 4) streamedBody.push(at(80, 'component_chunk', { block_id: 'block_1', delta: { videos: videos.slice(0, 2) } }))
    if (index === 12) streamedBody.push(at(80, 'component_chunk', { block_id: 'block_1', delta: { videos } }))
  })
  return [
    at(0, 'response_start'),
    at(150, 'processing_start'),
    at(100, 'thinking_start'),
    at(300, 'thinking_chunk', { content: 'A weekend bake needs a recipe, a schedule and help with hard steps.' }),
    at(400, 'thinking_chunk', { content: 'Search videos and recipes in parallel, and check the pantry.' }),
    at(100, 'thinking_end'),
    at(150, 'tool_call_start', { call_id: 'call_videos', tool: 'search_videos' }),
    at(50, 'tool_call_start', { call_id: 'call_recipes', tool: 'search_recipes' }),
    at(50, 'tool_call_start', { call_id: 'call_pantry', tool: 'check_pantry' }),
    at(500, 'tool_call_end', { call_id: 'call_recipes', status: 'ok', content: '1 recipe found' }),
    at(400, 'tool_call_end', { call_id: 'call_pantry', status: 'error', content: 'pantry service unavailable' }),
    at(400, 'tool_call_end', { call_id: 'call_videos', status: 'ok', content: '3 videos found' }),
    at(200, 'processing_end'),
    at(150, 'answer_start'),
    at(50, 'component_start', { block_id: 'block_1', component: 'VideoList', props: { videos: [] } }),
    at(50, 'component_start', { block_id: 'block_2', component: 'RecipeCard', props: { title: recipe.title, steps: [] } }),
    ...streamedBody,
    at(100, 'answer_end', { full_answer: bakeAnswerText }),
    at(100, 'component_end', { block_id: 'block_1', props: { videos } }),
    at(100, 'component_end', { block_id: 'block_2', props: recipe }),
    ...suggestionEvents(at, ['Make it a rye loaf', 'Scale it to two loaves', 'What if my starter is slow?']),
    at(100, 'response_end'),
  ]
}

export function buildScenario(scenario: Scenario): TimedEvent[] {
  const at = factoryFor(`r_${scenario}`)
  if (scenario === 'bake') return buildBakeScenario(at)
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
