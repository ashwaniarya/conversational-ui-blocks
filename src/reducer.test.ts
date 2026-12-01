import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialState, reduceEvent, splitEventType, type StreamEvent } from './reducer.ts'
import { buildScenario } from './mockStream.ts'

const replay = (events: StreamEvent[]) => events.reduce(reduceEvent, initialState)

test('splitEventType parses <block>_<phase> and leaves payload events whole', () => {
  assert.deepEqual(splitEventType('tool_call_start'), { block: 'tool_call', phase: 'start' })
  assert.deepEqual(splitEventType('component_end'), { block: 'component', phase: 'end' })
  assert.deepEqual(splitEventType('answer_chunk'), { block: 'answer', phase: 'chunk' })
  assert.deepEqual(splitEventType('tool_call'), { block: 'tool_call', phase: null })
  assert.deepEqual(splitEventType('suggestions'), { block: 'suggestions', phase: null })
})

test('full happy-path stream produces every block and closes them all', () => {
  const finalState = replay(buildScenario('happy').map((timed) => timed.event))
  assert.equal(finalState.finished, true)
  assert.equal(finalState.error, null)
  assert.deepEqual(finalState.openBlocks, [])
  assert.equal(finalState.thinking.length, 2)
  assert.equal(finalState.tools[0].done, true)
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
