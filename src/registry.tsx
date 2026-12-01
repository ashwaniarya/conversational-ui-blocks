import type { ComponentType } from 'react'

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

export const componentRegistry: Record<string, ComponentType<any>> = { VideoList, RecipeCard }

export function UnknownComponent({ name }: { name: string }) {
  return (
    <div className="unknown-component" role="note">
      No renderer for <code>{name}</code>. The answer above still stands.
    </div>
  )
}
