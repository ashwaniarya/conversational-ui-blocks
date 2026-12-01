export type StreamEvent = { type: string; crid: string; [field: string]: any }

export type ToolCall = { call_id: string; tool: string; result?: string; done: boolean }
export type RenderedComponent = { block_id: string; component: string; props: Record<string, any>; done: boolean }

export type ResponseState = {
  crid: string | null
  openBlocks: string[]
  thinking: string[]
  tools: ToolCall[]
  answer: string
  components: RenderedComponent[]
  suggestions: string[]
  error: string | null
  finished: boolean
}

export const initialState: ResponseState = {
  crid: null,
  openBlocks: [],
  thinking: [],
  tools: [],
  answer: '',
  components: [],
  suggestions: [],
  error: null,
  finished: false,
}

const LIFECYCLE_PHASES = ['start', 'chunk', 'end']

export function splitEventType(type: string): { block: string; phase: string | null } {
  const separatorIndex = type.lastIndexOf('_')
  const phase = type.slice(separatorIndex + 1)
  if (separatorIndex > 0 && LIFECYCLE_PHASES.includes(phase)) return { block: type.slice(0, separatorIndex), phase }
  return { block: type, phase: null }
}

export function reduceEvent(state: ResponseState, event: StreamEvent): ResponseState {
  if (event.type === 'response_start') return { ...initialState, crid: event.crid, openBlocks: ['response'] }
  // events from an older response must not leak into the current bubble
  if (state.crid !== null && event.crid !== state.crid) return state

  const { block, phase } = splitEventType(event.type)
  // a component is one more block; block_id keeps two components of the same kind apart
  const blockKey = block === 'component' ? `component:${event.block_id}` : block
  let next = state
  if (phase === 'start') next = { ...state, openBlocks: [...state.openBlocks, blockKey] }
  if (phase === 'end') next = { ...state, openBlocks: state.openBlocks.filter((openKey) => openKey !== blockKey) }

  switch (event.type) {
    case 'thinking':
      return { ...next, thinking: [...next.thinking, event.content] }
    case 'tool_call':
      return { ...next, tools: [...next.tools, { call_id: event.call_id, tool: event.tool, done: false }] }
    case 'tool_result':
      return {
        ...next,
        tools: next.tools.map((call) => (call.call_id === event.call_id ? { ...call, result: event.content, done: true } : call)),
      }
    case 'answer_chunk':
      return { ...next, answer: next.answer + event.content }
    case 'answer_end':
      return { ...next, answer: event.full_answer ?? next.answer }
    case 'component_start':
      return {
        ...next,
        components: [...next.components, { block_id: event.block_id, component: event.component, props: event.props ?? {}, done: false }],
      }
    case 'component_end':
      return {
        ...next,
        components: next.components.map((rendered) => (rendered.block_id === event.block_id ? { ...rendered, done: true } : rendered)),
      }
    case 'suggestions':
      return { ...next, suggestions: event.questions ?? [] }
    case 'error':
      return { ...next, error: event.message ?? 'Something went wrong', openBlocks: [], finished: true }
    case 'response_end':
      return { ...next, openBlocks: [], finished: true }
    default:
      return next
  }
}
