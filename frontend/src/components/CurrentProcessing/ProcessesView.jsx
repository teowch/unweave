import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { splitInfo } from '../../services/parts'
import { PageHeader } from '../common/Header'
import PartList from '../common/PartList'
import Cover from '../common/Cover'
import Icon from '../common/Icon'
import CurrentProcessing from './CurrentProcessing'
import './CurrentProcessing.css'

function description(modules, additional) {
  return [additional ? 'Separate more' : 'New song', ...modules.map((id) => splitInfo({ id }).label)].join(' · ')
}

function QueueSong({ item }) {
  return (
    <>
      <Cover song={item} />
      <span className="queue-song">
        <strong>{item.name || item.url}</strong>
        <span className="small">{description(item.modules, item.projectId)}</span>
        {item.state !== 'waiting' && <span className="small" role="alert">{item.error}</span>}
      </span>
    </>
  )
}

function WaitingRow({ item, queue, firstId, sortable }) {
  const name = item.name || item.url
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled: !sortable, data: { name } })
  return (
    <li ref={setNodeRef} className="queue-entry" data-dragging={isDragging || undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}>
      {sortable ? (
        <button className="queue-drag" ref={setActivatorNodeRef} {...attributes} {...listeners}
          title="Drag to reorder" aria-label={'Reorder · ' + name}>
          <Icon name="grip" size={16} />
          <QueueSong item={item} />
        </button>
      ) : <QueueSong item={item} />}
      <div className="queue-actions">
        {item.id !== firstId && (
          <button className="icon process-next" title="Process next" aria-label={'Process next · ' + name}
            onClick={() => queue.move(item.id, firstId)}>
            <Icon name="processNext" size={18} />
          </button>
        )}
        <button className="icon cancel-queued" title="Cancel" aria-label={'Cancel · ' + name}
          onClick={() => queue.change(item.id, null)}>
          <Icon name="close" size={18} />
        </button>
      </div>
    </li>
  )
}

function keepInQueue({ transform, draggingNodeRect, containerNodeRect }) {
  if (!draggingNodeRect || !containerNodeRect) return transform
  const top = containerNodeRect.top - draggingNodeRect.top
  const bottom = containerNodeRect.bottom - draggingNodeRect.bottom
  return { ...transform, x: 0, y: Math.max(top, Math.min(transform.y, bottom)) }
}

const announcements = {
  onDragStart: ({ active }) => 'Picked up ' + active.data.current.name,
  onDragOver: ({ over }) => over && 'Position ' + (over.data.current.sortable.index + 1),
  onDragEnd: ({ active, over }) => over
    ? active.data.current.name + ' moved to position ' + (over.data.current.sortable.index + 1)
    : 'Reordering cancelled',
  onDragCancel: () => 'Reordering cancelled',
}

function WaitingQueue({ items, queue }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[keepInQueue]}
      accessibility={{ announcements }} onDragEnd={({ active, over }) => {
        if (over && over.id !== active.id) queue.move(active.id, over.id)
      }}>
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        <ol className="waiting-queue" aria-label="Up next">
          {items.map((item) => (
            <WaitingRow key={item.id} item={item} queue={queue} firstId={items[0].id} sortable={items.length > 1} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function StoppedRow({ item, queue }) {
  const navigate = useNavigate()
  return (
    <li className="queue-entry">
      <QueueSong item={item} />
      <div className="queue-actions">
        {item.resultId && <button className="soft" onClick={() => navigate('/library/' + item.resultId)}>Open saved parts</button>}
        {item.state === 'error' && (
          <button className="soft" onClick={() => queue.change(item.id, { state: 'waiting', error: null })}>Retry</button>
        )}
        <button className="quiet-action" onClick={() => queue.change(item.id, null)}>Dismiss</button>
      </div>
    </li>
  )
}

const resultLabels = {
  vocal_instrumental: 'Vocals & instrumental',
  lead_backing: 'Lead & backing vocals',
  male_female: 'Male & female vocals',
  male_female_secondary: 'Male & female vocals (alternate)',
}

function CompletionTime({ value }) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const now = new Date()
  const today = date.toDateString() === now.toDateString()
  const label = date.toLocaleString(undefined, {
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    month: today ? undefined : 'short',
    day: today ? undefined : 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  return <time className="small tabular" dateTime={value} title={date.toLocaleString()}>{label}</time>
}

function CompletedList({ items, idle, clear }) {
  const navigate = useNavigate()
  const [showTracks, setShowTracks] = useState(false)
  return (
    <section aria-labelledby="completed-heading">
      <div className="process-heading completed-heading flex">
        <h3 id="completed-heading">Completed <span>{items.length}</span></h3>
        <button className="push quiet-action" aria-expanded={showTracks} aria-controls="completed-list"
          title="All tracks currently available in each song" onClick={() => setShowTracks(!showTracks)}>
          {showTracks ? 'Hide tracks' : 'Show tracks'} <Icon name="down" size={14} />
        </button>
        <button className="quiet-action" onClick={clear} title="Keep songs in your library">Clear list</button>
      </div>
      <ul id="completed-list">
        {items.map(({ jobId, song, additional, modules, finishedAt }, index) => {
          const presets = modules.map((id) => resultLabels[id] || splitInfo({ id }).label)
          const summary = [additional && 'Separate more', ...presets].filter(Boolean).join(' · ')
          return (
            <li key={jobId}>
              <button
                className={'track-card completed-song' + (index === 0 && idle ? ' job finished' : '')}
                aria-label={'Open mix for ' + song.name}
                aria-describedby={'result-' + jobId + (showTracks ? ' tracks-' + jobId : '')}
                onClick={() => navigate('/library/' + song.id)}
              >
                <Cover song={song} />
                <span className="result-info" id={'result-' + jobId}>
                  <strong aria-hidden="true">{song.name}</strong>
                  <CompletionTime value={finishedAt} />
                  {summary && <span className="result-summary small">{summary}</span>}
                </span>
                <span className="result-tracks" id={'tracks-' + jobId} hidden={!showTracks}>
                  <PartList stems={song.stems || []} size={15} />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function ProcessesView({ queue, songs, results, clear, error }) {
  const navigate = useNavigate()
  const job = queue.status?.isFinished ? null : queue.status
  const waiting = queue.items.filter((item) => item.state === 'waiting')
  const stopped = queue.items.filter((item) => item.state !== 'waiting')
  const completed = results.map((item) => ({
    ...item, song: songs.find((song) => song.id === item.projectId),
  })).filter((item) => item.song)
  return (
    <div className="studio processes">
      <section className="library" aria-label="Processes">
        <PageHeader title="Processes">
          <button className="solid push" onClick={() => navigate('/split')}>
            <Icon name="add" size={18} /> Add song
          </button>
        </PageHeader>
        {error && <p role="alert">{error}</p>}
        {job ? (
          <section aria-label="Separation" className="job active-job">
            <Cover song={songs.find((song) => song.id === job.projectId)
              || { id: job.projectId, name: job.projectName, original: job.original }} />
            <CurrentProcessing job={job} modules={queue.running?.modules} key={queue.running?.id || job.jobId} />
          </section>
        ) : !completed.length && !waiting.length && !stopped.length && (
          <div className="empty-library">
            <Icon name="separate" size={28} />
            <h3>No separations yet</h3>
            <span className="small">Add a song or choose Separate more in the mixer to see progress here.</span>
          </div>
        )}
        {(job || waiting.length > 0) && (
          <section>
            <h3 className="process-heading">Up next <span>{waiting.length}</span></h3>
            {waiting.length ? (
              <WaitingQueue items={waiting} queue={queue} />
            ) : <p className="small">No other separations queued.</p>}
          </section>
        )}
        {stopped.length > 0 && (
          <section>
            <h3 className="process-heading">Stopped</h3>
            <ul aria-label="Stopped">
              {stopped.map((item) => <StoppedRow key={item.id} item={item} queue={queue} />)}
            </ul>
          </section>
        )}
        {completed.length > 0 && <CompletedList items={completed} idle={!job} clear={clear} />}
      </section>
    </div>
  )
}
