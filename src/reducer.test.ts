import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyMergePatch, initialState, reduceEvent, splitEventType, type StreamEvent } from './reducer.ts'
import { buildScenario } from './mockStream.ts'

const replay = (events: StreamEvent[]) => events.reduce(reduceEvent, initialState)

test('splitEventType parses <block>_<phase> and leaves payload events whole', () => {
  assert.deepEqual(splitEventType('tool_call_start'), { block: 'tool_call', phase: 'start' })
  assert.deepEqual(splitEventType('component_end'), { block: 'component', phase: 'end' })
  assert.deepEqual(splitEventType('answer_chunk'), { block: 'answer', phase: 'chunk' })
  assert.deepEqual(splitEventType('suggestions_chunk'), { block: 'suggestions', phase: 'chunk' })
  assert.deepEqual(splitEventType('error'), { block: 'error', phase: null })
})

test('full happy-path stream produces every block and closes them all', () => {
  const finalState = replay(buildScenario('happy').map((timed) => timed.event))
  assert.equal(finalState.finished, true)
  assert.equal(finalState.error, null)
  assert.deepEqual(finalState.openBlocks, [])
  assert.equal(finalState.thinking.length, 2)
  assert.equal(finalState.tools[0].status, 'ok')
  assert.ok(finalState.answer.length > 0)
  assert.equal(finalState.components.length, 1)
  assert.equal(finalState.components[0].component, 'VideoList')
  assert.equal(finalState.components[0].done, true)
  assert.equal(finalState.suggestions.length, 3)
})

test('component block opens on start and closes by block_id on end', () => {
  const opened = replay([
    { type: 'response_start', crid: 'r1' },
    { type: 'component_start', crid: 'r1', block_id: 'b1', component: 'VideoList', props: { videos: [] } },
    { type: 'component_start', crid: 'r1', block_id: 'b2', component: 'VideoList', props: { videos: [] } },
  ])
  assert.deepEqual(opened.openBlocks, ['response', 'component:b1', 'component:b2'])
  const closedFirst = reduceEvent(opened, { type: 'component_end', crid: 'r1', block_id: 'b1' })
  assert.deepEqual(closedFirst.openBlocks, ['response', 'component:b2'])
  assert.deepEqual(closedFirst.components.map((rendered) => rendered.done), [true, false])
})

test('error mid-stream ends the response and keeps what already arrived', () => {
  const failed = replay(buildScenario('error').map((timed) => timed.event))
  assert.ok(failed.error)
  assert.ok(failed.answer.length > 0)
  assert.equal(failed.finished, true)
  assert.deepEqual(failed.openBlocks, [])
  assert.equal(failed.suggestions.length, 0)
})

test('unknown component still lands in state for the fallback to render', () => {
  const finalState = replay(buildScenario('unknown').map((timed) => timed.event))
  assert.equal(finalState.components[0].component, 'PriceChart')
})

test('events from a stale crid are ignored', () => {
  const started = replay([{ type: 'response_start', crid: 'r2' }])
  assert.equal(reduceEvent(started, { type: 'answer_chunk', crid: 'r1', content: 'stale' }).answer, '')
})

const LIFECYCLE_EVENT = /^[a-z_]+_(start|chunk|end)$/

test('every scenario uses only <block>_start|chunk|end events (plus terminal error)', () => {
  for (const scenario of ['happy', 'unknown', 'error', 'bakery'] as const) {
    for (const { event } of buildScenario(scenario)) {
      assert.ok(LIFECYCLE_EVENT.test(event.type) || event.type === 'error', `${scenario}: one-shot event ${event.type}`)
    }
  }
})

test('bakery: parallel tools resolve out of order, reviews error is non-fatal', () => {
  const events = buildScenario('bakery').map((timed) => timed.event)
  const endOrder = events.filter((event) => event.type === 'tool_call_end').map((event) => event.call_id)
  assert.deepEqual(endOrder, ['call-2', 'call-3', 'call-1'])

  const finalState = replay(events)
  assert.equal(finalState.error, null)
  assert.equal(finalState.finished, true)
  assert.deepEqual(finalState.openBlocks, [])
  assert.deepEqual(
    finalState.tools.map((call) => [call.tool, call.status]),
    [['fetch_sales', 'ok'], ['fetch_products', 'ok'], ['fetch_reviews', 'error']],
  )
  assert.match(finalState.answer, /Reviews did not load/)
})

test('bakery: streamed dashboard state equals the component_end props', () => {
  const events = buildScenario('bakery').map((timed) => timed.event)
  const endEvent = events.find((event) => event.type === 'component_end')!
  const beforeEnd = replay(events.slice(0, events.indexOf(endEvent)))
  assert.deepEqual(beforeEnd.components[0].props, endEvent.props)
  const finalState = replay(events)
  assert.equal(finalState.components[0].component, 'SalesDashboard')
  assert.deepEqual(finalState.components[0].props, endEvent.props)
  assert.equal(finalState.components[0].done, true)
})

test('component_chunk on one nested slot leaves sibling slots and tiles untouched', () => {
  const trend = { component: 'LineChart', props: { x: 'week', y: 'revenue', data: [{ week: 'W1', revenue: 3900 }] } }
  const top = { component: 'BarChart', props: { x: 'product', y: 'units', data: [] } }
  const streamed = replay([
    { type: 'response_start', crid: 'r1' },
    { type: 'component_start', crid: 'r1', block_id: 'b1', component: 'SalesDashboard', props: { title: 'November', kpis: [{ label: 'Orders' }], slots: { trend, top } } },
    { type: 'component_chunk', crid: 'r1', block_id: 'b1', delta: { slots: { top: { props: { data: [{ product: 'Croissant', units: 820 }] } } } } },
  ])
  assert.deepEqual(streamed.components[0].props, {
    title: 'November',
    kpis: [{ label: 'Orders' }],
    slots: { trend, top: { component: 'BarChart', props: { x: 'product', y: 'units', data: [{ product: 'Croissant', units: 820 }] } } },
  })
})

test('tool results land on their call_id regardless of arrival order', () => {
  const finalState = replay([
    { type: 'response_start', crid: 'r1' },
    { type: 'tool_call_start', crid: 'r1', call_id: 'a', tool: 'first' },
    { type: 'tool_call_start', crid: 'r1', call_id: 'b', tool: 'second' },
    { type: 'tool_call_end', crid: 'r1', call_id: 'b', status: 'error', content: 'boom' },
  ])
  assert.deepEqual(finalState.openBlocks, ['response', 'tool_call:a'])
  assert.deepEqual(
    finalState.tools.map((call) => [call.call_id, call.status, call.result]),
    [['a', 'running', undefined], ['b', 'error', 'boom']],
  )
})

test('applyMergePatch follows RFC 7396', () => {
  assert.deepEqual(applyMergePatch({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 9, d: null }, e: 4 }), { a: 1, b: { c: 9 }, e: 4 })
  assert.deepEqual(applyMergePatch({ steps: ['x', 'y'] }, { steps: ['z'] }), { steps: ['z'] })
  assert.deepEqual(applyMergePatch({ a: 1 }, 'scalar'), 'scalar')
})

test('component_chunk merge-patches props, component_end props override', () => {
  const streamed = replay([
    { type: 'response_start', crid: 'r1' },
    { type: 'component_start', crid: 'r1', block_id: 'b1', component: 'RecipeCard', props: { title: 'Loaf', steps: [] } },
    { type: 'component_chunk', crid: 'r1', block_id: 'b1', delta: { steps: ['mix'] } },
    { type: 'component_chunk', crid: 'r1', block_id: 'b1', delta: { steps: ['mix', 'fold'], note: 'warm' } },
  ])
  assert.deepEqual(streamed.components[0].props, { title: 'Loaf', steps: ['mix', 'fold'], note: 'warm' })
  const ended = reduceEvent(streamed, { type: 'component_end', crid: 'r1', block_id: 'b1', props: { title: 'Loaf', steps: ['final'] } })
  assert.deepEqual(ended.components[0].props, { title: 'Loaf', steps: ['final'] })
  assert.equal(ended.components[0].done, true)
})

test('component_chunk grows a nested chart data array by resending it whole', () => {
  const trend = { component: 'LineChart', props: { x: 'week', y: 'revenue', data: [] } }
  const streamed = replay([
    { type: 'response_start', crid: 'r1' },
    { type: 'component_start', crid: 'r1', block_id: 'b1', component: 'SalesDashboard', props: { title: 'November', slots: { trend } } },
    { type: 'component_chunk', crid: 'r1', block_id: 'b1', delta: { slots: { trend: { props: { data: [{ week: 'W1', revenue: 3900 }] } } } } },
    { type: 'component_chunk', crid: 'r1', block_id: 'b1', delta: { slots: { trend: { props: { data: [{ week: 'W1', revenue: 3900 }, { week: 'W2', revenue: 4300 }] } } } } },
  ])
  assert.deepEqual(streamed.components[0].props.slots.trend, {
    component: 'LineChart',
    props: { x: 'week', y: 'revenue', data: [{ week: 'W1', revenue: 3900 }, { week: 'W2', revenue: 4300 }] },
  })
  assert.equal(streamed.components[0].props.title, 'November')
})

test('suggestions build from chunks, suggestions_end list is authoritative', () => {
  const streamed = replay([
    { type: 'response_start', crid: 'r1' },
    { type: 'suggestions_start', crid: 'r1', block_id: 's1' },
    { type: 'suggestions_chunk', crid: 'r1', block_id: 's1', content: 'One?' },
    { type: 'suggestions_chunk', crid: 'r1', block_id: 's1', content: 'Tow?' },
  ])
  assert.deepEqual(streamed.suggestions, ['One?', 'Tow?'])
  assert.deepEqual(streamed.openBlocks, ['response', 'suggestions:s1'])
  const ended = reduceEvent(streamed, { type: 'suggestions_end', crid: 'r1', block_id: 's1', questions: ['One?', 'Two?'] })
  assert.deepEqual(ended.suggestions, ['One?', 'Two?'])
  assert.deepEqual(ended.openBlocks, ['response'])
})
