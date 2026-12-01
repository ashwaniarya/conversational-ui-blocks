export type StreamEvent = { type: string; crid: string; [field: string]: any }

export type ToolStatus = 'running' | 'ok' | 'error'
export type ToolCall = { call_id: string; tool: string; status: ToolStatus; result?: string }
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

const isPlainObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// RFC 7396: objects merge recursively, null deletes a key, arrays and scalars replace
export function applyMergePatch(target: any, patch: any): any {
  if (!isPlainObject(patch)) return patch
  const merged: Record<string, any> = isPlainObject(target) ? { ...target } : {}
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key]
    else merged[key] = applyMergePatch(merged[key], value)
  }
  return merged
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
  // block_id / call_id keep parallel instances of the same block kind apart
  const instanceId = event.block_id ?? event.call_id
  const blockKey = instanceId ? `${block}:${instanceId}` : block
  let next = state
  if (phase === 'start') next = { ...state, openBlocks: [...state.openBlocks, blockKey] }
  if (phase === 'end') next = { ...state, openBlocks: state.openBlocks.filter((openKey) => openKey !== blockKey) }

  const updateComponent = (update: (rendered: RenderedComponent) => RenderedComponent) =>
    next.components.map((rendered) => (rendered.block_id === event.block_id ? update(rendered) : rendered))

  switch (event.type) {
    case 'thinking_chunk':
      return { ...next, thinking: [...next.thinking, event.content] }
    case 'tool_call_start':
      return { ...next, tools: [...next.tools, { call_id: event.call_id, tool: event.tool, status: 'running' }] }
    case 'tool_call_end':
      return {
        ...next,
        tools: next.tools.map((call) =>
          call.call_id === event.call_id ? { ...call, status: event.status === 'error' ? 'error' : 'ok', result: event.content } : call,
        ),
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
    case 'component_chunk':
      return { ...next, components: updateComponent((rendered) => ({ ...rendered, props: applyMergePatch(rendered.props, event.delta) })) }
    case 'component_end':
      return {
        ...next,
        components: updateComponent((rendered) => ({ ...rendered, props: event.props ?? rendered.props, done: true })),
      }
    case 'suggestions_start':
      return { ...next, suggestions: [] }
    case 'suggestions_chunk':
      return { ...next, suggestions: [...next.suggestions, event.content] }
    case 'suggestions_end':
      return { ...next, suggestions: event.questions ?? next.suggestions }
    case 'error':
      return { ...next, error: event.message ?? 'Something went wrong', openBlocks: [], finished: true }
    case 'response_end':
      return { ...next, openBlocks: [], finished: true }
    default:
      return next
  }
}
