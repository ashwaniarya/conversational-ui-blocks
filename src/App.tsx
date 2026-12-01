import { useEffect, useReducer, useRef, useState } from 'react'
import { initialState, reduceEvent, type StreamEvent } from './reducer.ts'
import { buildScenario, userPrompts, type Scenario } from './mockStream.ts'
import { componentRegistry, UnknownComponent } from './registry.tsx'

const SPEEDS = [1, 3]

export function App() {
  const [scenario, setScenario] = useState<Scenario>('happy')
  const [speed, setSpeed] = useState(1)
  const [runId, setRunId] = useState(0)
  const [state, dispatch] = useReducer(reduceEvent, initialState)
  const [eventLog, setEventLog] = useState<StreamEvent[]>([])
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    const timedEvents = buildScenario(scenario)
    setEventLog([])
    let nextIndex = 0
    let timer: ReturnType<typeof setTimeout>
    const playNext = () => {
      if (nextIndex >= timedEvents.length) return
      const { delayMs, event } = timedEvents[nextIndex++]
      timer = setTimeout(() => {
        dispatch(event)
        setEventLog((log) => [...log, event])
        playNext()
      }, delayMs / speedRef.current)
    }
    playNext()
    return () => clearTimeout(timer)
  }, [scenario, runId])

  const logPaneRef = useRef<HTMLElement>(null)
  // scrollTop, not scrollIntoView: scrollIntoView would also scroll the host page when embedded in an iframe
  useEffect(() => {
    if (logPaneRef.current) logPaneRef.current.scrollTop = logPaneRef.current.scrollHeight
  }, [eventLog])

  const isThinking = state.openBlocks.includes('processing')
  const isAnswering = state.openBlocks.includes('answer')

  return (
    <div className="demo">
      <header className="toolbar">
        <select value={scenario} onChange={(change) => setScenario(change.target.value as Scenario)} aria-label="Scenario">
          <option value="happy">Happy path</option>
          <option value="unknown">Unknown component</option>
          <option value="error">Error mid-stream</option>
          <option value="bake">Plan my weekend bake</option>
        </select>
        <button onClick={() => setRunId((id) => id + 1)}>Replay</button>
        <button onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label="Playback speed">
          {speed}x
        </button>
      </header>

      <div className="panes">
        <section className="chat" aria-label="Rendered response">
          <div className="bubble user">{userPrompts[scenario]}</div>
          <div className="bubble assistant">
            {state.thinking.length > 0 && (
              <details open={isThinking}>
                <summary>{isThinking ? 'Thinking...' : `Thought for ${state.thinking.length} steps`}</summary>
                <ul className="thinking">
                  {state.thinking.map((thought, index) => (
                    <li key={index}>{thought}</li>
                  ))}
                </ul>
              </details>
            )}

            {state.tools.map((call) => (
              <div key={call.call_id} className="tool-row">
                <span className={`dot tool-${call.status}`} aria-hidden="true" />
                <code>{call.tool}</code>
                <span className={`tool-result tool-${call.status}`}>{call.status === 'running' ? 'running...' : call.result}</span>
              </div>
            ))}

            {state.answer && (
              <p className="answer">
                {state.answer}
                {isAnswering && <span className="caret" aria-hidden="true" />}
              </p>
            )}

            {state.components.map((rendered) => {
              const Renderer = componentRegistry[rendered.component]
              return (
                <div key={rendered.block_id} className="component-block">
                  {Renderer ? <Renderer {...rendered.props} /> : <UnknownComponent name={rendered.component} />}
                </div>
              )
            })}

            {state.error && (
              <div className="error" role="alert">
                {state.error}. <button onClick={() => setRunId((id) => id + 1)}>Retry</button>
              </div>
            )}

            {state.suggestions.length > 0 && (
              <div className="chips">
                {state.suggestions.map((question) => (
                  <button key={question} className="chip">
                    {question}
                  </button>
                ))}
              </div>
            )}

            {!state.finished && state.openBlocks.length > 0 && <div className="open-blocks">open: {state.openBlocks.join(', ')}</div>}
          </div>
        </section>

        <section ref={logPaneRef} className="log" aria-label="Raw event log">
          <h2>Event stream</h2>
          <ol>
            {eventLog.map((event, index) => {
              const { type, crid, ...payload } = event
              const payloadText = JSON.stringify(payload)
              return (
                <li key={index} className={type.startsWith('component') ? 'highlight' : type === 'error' ? 'bad' : ''}>
                  <span className="event-type">{type}</span>
                  {payloadText !== '{}' && <span className="event-payload">{payloadText}</span>}
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </div>
  )
}
