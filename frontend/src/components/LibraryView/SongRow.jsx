import { useDraggable, useDroppable } from '@dnd-kit/core'
import { useCombinedRefs } from '@dnd-kit/utilities'
import { useContextMenu } from '../ContextMenu/useContextMenu'
import Icon from '../common/Icon'
import TrackCard from './TrackCard'

export default function SongRow({ item, recent, action, selected, dragIds, favorite, onFavorite, draggable, index, rows, move }) {
  const { openMenu } = useContextMenu()
  const { listeners, setNodeRef: dragRef, isDragging } = useDraggable({
    id: item.id, data: { item, index, ids: dragIds }, disabled: !draggable,
  })
  const { setNodeRef: dropRef, isOver, active } = useDroppable({
    id: 'song:' + item.id, data: { item }, disabled: !move,
  })
  const ref = useCombinedRefs(dragRef, dropRef)
  const favoriteLabel = (favorite ? 'Remove from favorites' : 'Add to favorites') + ' · ' + item.name
  const target = isOver && !isDragging ? (active.data.current.index < index ? 'after' : 'before') : undefined
  function reorder(e) {
    const box = e.currentTarget.getBoundingClientRect()
    openMenu(box.left, box.bottom, [
      { label: 'Move up', disabled: index === 0, onClick: () => move(item.id, rows[index - 1].id) },
      { label: 'Move down', disabled: index === rows.length - 1, onClick: () => move(item.id, rows[index + 1].id) },
    ])
  }
  return (
    <div ref={ref} className={recent ? 'resume-wrap' : 'library-row'}
      data-dragging={isDragging || (selected && active?.data.current?.ids) ? true : undefined}
      data-target={target} data-picked={selected || undefined}>
      {move && (
        <button className="icon move-song" title="Drag or click to reorder" aria-label={'Reorder ' + item.name}
          onMouseDown={listeners?.onMouseDown} onTouchStart={listeners?.onTouchStart} onClick={reorder}>
          <Icon name="grip" />
        </button>
      )}
      <TrackCard item={item} recent={recent} selected={selected}
        action={{ ...action, onMouseDown: listeners?.onMouseDown, onTouchStart: selected ? listeners?.onTouchStart : undefined }} />
      {onFavorite && (
        <button className="icon favorite-song" title={favoriteLabel} aria-label={favoriteLabel}
          aria-pressed={favorite} onClick={onFavorite}>
          <Icon name="heart" />
        </button>
      )}
    </div>
  )
}
