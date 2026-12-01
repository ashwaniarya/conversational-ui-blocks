import type { ComponentType } from 'react'
import { LineChart as RechartsLine, BarChart as RechartsBar, Line, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

type Video = { title: string; channel: string; duration: string }

function VideoList({ videos = [] }: { videos?: Video[] }) {
  return (
    <ul className="video-list">
      {videos.map((video) => (
        <li key={video.title}>
          <span className="video-thumb" aria-hidden="true">&#9654;</span>
          <span className="video-meta">
            <strong>{video.title}</strong>
            <small>
              {video.channel} &middot; {video.duration}
            </small>
          </span>
        </li>
      ))}
    </ul>
  )
}

type ChartProps = { data?: Record<string, string | number>[]; x: string; y: string }

function LineChart({ data = [], x, y }: ChartProps) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <RechartsLine data={data}>
        <XAxis dataKey={x} />
        <YAxis />
        <Tooltip />
        {/* data is replaced on every chunk; animation would replay from zero each time */}
        <Line dataKey={y} stroke="#378ADD" isAnimationActive={false} />
      </RechartsLine>
    </ResponsiveContainer>
  )
}

function BarChart({ data = [], x, y }: ChartProps) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <RechartsBar data={data}>
        <XAxis dataKey={x} />
        <YAxis />
        <Tooltip />
        <Bar dataKey={y} fill="#1D9E75" isAnimationActive={false} />
      </RechartsBar>
    </ResponsiveContainer>
  )
}

type Slot = { component: string; props: Record<string, unknown> }
type Kpi = { label: string; value: string; change: string }

export function Block({ component, props }: Slot) {
  const Renderer = componentRegistry[component]
  return Renderer ? <Renderer {...props} /> : <UnknownComponent name={component} />
}

function SalesDashboard({ title, kpis = [], slots = {} }: { title?: string; kpis?: Kpi[]; slots?: Record<string, Slot> }) {
  return (
    <section className="dashboard">
      <h3>{title}</h3>
      <div className="kpi-row">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="kpi"><small>{kpi.label}</small><strong>{kpi.value}</strong><span>{kpi.change}</span></div>
        ))}
      </div>
      {Object.entries(slots).map(([slotId, slot]) => <Block key={slotId} {...slot} />)}
    </section>
  )
}

export const componentRegistry: Record<string, ComponentType<any>> = { VideoList, SalesDashboard, LineChart, BarChart }

export function UnknownComponent({ name }: { name: string }) {
  return (
    <div className="unknown-component" role="note">
      No renderer for <code>{name}</code>. The answer above still stands.
    </div>
  )
}
