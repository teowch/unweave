import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ALL, FAVORITES } from '../../services/library'
import Cover from '../common/Cover'
import Icon from '../common/Icon'
import SelectDisplay from '../common/SelectDisplay'

export function CollectionArt({ group }) {
  if (group.id === ALL) return <Icon name="music" />
  if (group.id === FAVORITES) return <Icon name="heart" />
  return (
    <span className="collection-art">
      {group.songs.length
        ? group.songs.slice(0, 2).map(song => <Cover key={song.id} song={song} />)
        : <Icon name="folder" />}
    </span>
  )
}

const collectionKey = group => 'collection:' + group.id
const collectionLabel = group => `${group.name} (${group.songs.length})`

function SidebarItem({ group, current, onChoose, handlers, onAction, songCount, onMove }) {
  const { isOver, setNodeRef, listeners, isDragging, transform, transition, active } = useSortable({
    id: collectionKey(group),
    data: { group, current },
    disabled: { draggable: !onMove, droppable: group.id === ALL },
  })
  const choose = () => onChoose(group.id)
  function actions() {
    const favorites = group.id === FAVORITES
    const add = {
      label: 'Add songs', icon: <Icon name="add" size={16} />,
      disabled: group.songs.length === songCount, onClick: () => onAction('pick', group),
    }
    const duplicate = {
      label: favorites ? 'Save as collection' : 'Duplicate', icon: <Icon name="copy" size={16} />,
      onClick: () => onAction('duplicate', group),
    }
    if (favorites) return [add, duplicate]
    return [
      add,
      { label: 'Rename', icon: <Icon name="pencil" size={16} />, onClick: () => onAction('rename', group) },
      duplicate,
      { separator: true },
      { label: 'Delete collection', danger: true, icon: <Icon name="trash" size={16} />, onClick: () => onAction('delete', group) },
    ]
  }
  const menu = group.id === ALL ? { onClick: choose } : handlers(choose, actions, 'collection-' + group.id)
  const hint = onMove ? 'Drag to reorder or press Alt + ↑ / ↓. Right-click or hold for options.'
    : 'Right-click or hold for collection options'
  function handleKey(e) {
    if (onMove && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      onMove(e.key === 'ArrowUp' ? -1 : 1)
    } else menu.onKeyDown?.(e)
  }
  return (
    <button ref={setNodeRef} className="collection-link" aria-current={current ? 'true' : undefined}
      data-target={(isOver && !!active?.data.current?.item) || undefined} data-group={group.id} {...menu}
      data-dragging={isDragging || undefined} style={{ transform: CSS.Translate.toString(transform), transition }}
      onMouseDown={listeners?.onMouseDown} onKeyDown={handleKey}
      aria-keyshortcuts={onMove ? 'Shift+F10 Alt+ArrowUp Alt+ArrowDown' : menu['aria-keyshortcuts']}
      title={group.id !== ALL ? hint : undefined}>
      <CollectionArt group={group} />
      <span className="group-name">{group.name}</span>
      <span className="collection-count small tabular">
        <span>{group.songs.length}</span>
        {onMove && (
          <span className="collection-grip" onTouchStart={listeners?.onTouchStart}
            onPointerDown={e => { if (e.pointerType === 'touch') e.stopPropagation() }}>
            <Icon name="grip" />
          </span>
        )}
      </span>
    </button>
  )
}

export default function CollectionSidebar({ groups, current, onChoose, onCreate, handlers, onAction, onMove, ready, failed, retry }) {
  const pinned = groups.filter(g => g.id === ALL || g.id === FAVORITES)
  const custom = groups.filter(g => g.id !== ALL && g.id !== FAVORITES)
  const item = (group, index) => (
    <SidebarItem key={group.id} group={group} current={group.id === current.id} onChoose={onChoose}
      handlers={handlers} onAction={onAction} songCount={groups[0].songs.length}
      onMove={onMove && custom.length > 1 && index >= 0 ? offset => {
        const neighbor = custom[index + offset]
        if (neighbor) onMove(group.id, neighbor.id)
      } : undefined} />
  )
  const create = (
    <button className="icon push" title="New collection" aria-label="New collection"
      onClick={onCreate} disabled={!ready}><Icon name="add" /></button>
  )
  return (
    <aside className="collection-sidebar" aria-label="Library">
      <nav aria-label="Browse songs">
        {pinned.map(group => item(group, -1))}
        <div className="collection-heading flex"><h3>Collections</h3>{create}</div>
        <SortableContext items={custom.map(collectionKey)} strategy={verticalListSortingStrategy}>
          {custom.map(item)}
        </SortableContext>
        {ready && groups.length === 2 && (
          <button className="first-collection" onClick={onCreate}>Create a collection</button>
        )}
      </nav>
      <div className="compact-groups">
        <SelectDisplay className="collection-picker" display={collectionLabel(current)} title={current.name}
          aria-label="View collection" value={current.id} onChange={e => onChoose(e.target.value)}>
          {groups.map(group => <option key={group.id} value={group.id}>{collectionLabel(group)}</option>)}
        </SelectDisplay>
        {create}
      </div>
      {failed && (
        <div className="collection-error" role="alert">
          Could not load collections. <button className="soft" onClick={retry}>Retry</button>
        </div>
      )}
    </aside>
  )
}
