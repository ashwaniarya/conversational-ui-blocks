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

function RecipeCard({ title, steps = [] }: { title?: string; steps?: string[] }) {
  return (
    <div className="recipe-card">
      <strong>{title}</strong>
      <ol>
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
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
        <Line dataKey={y} isAnimationActive={false} />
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
        <Bar dataKey={y} isAnimationActive={false} />
      </RechartsBar>
    </ResponsiveContainer>
  )
}

export const componentRegistry: Record<string, ComponentType<any>> = { VideoList, RecipeCard, LineChart, BarChart }

export function UnknownComponent({ name }: { name: string }) {
  return (
    <div className="unknown-component" role="note">
      No renderer for <code>{name}</code>. The answer above still stands.
    </div>
  )
}
