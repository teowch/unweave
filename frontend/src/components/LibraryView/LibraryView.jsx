import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useSensor, useSensors } from '@dnd-kit/core'
import { read } from '../../services/studio'
import { ALL, FAVORITES, libraryGroups, membership, moveItem, selectSong, songList } from '../../services/library'
import { PageHeader } from '../common/Header'
import ContextMenu, { MenuButton } from '../ContextMenu/ContextMenu'
import Icon from '../common/Icon'
import Cover from '../common/Cover'
import SongRow from './SongRow'
import SongDialog from '../common/SongDialog'
import { useLibraryActions } from './useLibraryActions'
import { useCollections } from './useCollections'
import CollectionSidebar, { CollectionArt } from './CollectionSidebar'
import CollectionDialog from './CollectionDialog'
import './LibraryView.css'

function SongHint({ input, sortable }) {
  return (
    <div id="song-hint" className="song-hint">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.75"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <g style={{ display: input !== 'mouse' ? 'none' : undefined }}>
          <rect x="5" y="2" width="14" height="20" rx="7" />
          <path d="M12 2v8H5M12 10h7" />
          <path d="M12 2a7 7 0 0 1 7 7v1h-7Z" fill="currentColor" stroke="none" />
        </g>
        <g style={{ display: input !== 'touch' ? 'none' : undefined }}>
          <path d="M4 8a5 5 0 1 1 10 0M7 15V7a2 2 0 0 1 4 0v5m0-2a1.8 1.8 0 0 1 3.6 0v2m0-1a1.8 1.8 0 0 1 3.5.3v1.8m0-.8a1.7 1.7 0 0 1 3.4.3v3.5c0 4-2 6-6 6h-2.8a6 6 0 0 1-4.6-2l-5-5a1.8 1.8 0 0 1 2.6-2.5L7 14" />
        </g>
        <g style={{ display: input !== 'keyboard' ? 'none' : undefined }}>
          <rect x="1.5" y="5" width="21" height="14" rx="2.5" />
          <path d="M5 9h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M5 12h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M8 15.5h8" />
        </g>
      </svg>
      {input === 'touch'
        ? 'Touch and hold a song for more options.'
        : input === 'keyboard'
          ? 'Press Shift + F10 for song options.'
          : <span><span className="drag-hint">{sortable ? 'Drag songs to reorder. ' : 'Drag a song to a collection. '}</span>Right-click to rename or delete a song.</span>}
    </div>
  )
}

function libraryCollisions(args) {
  // A collection can move past the open collection. A song can only be added to a different one.
  const movingGroup = args.active.data.current?.group
  const droppableContainers = args.droppableContainers.filter(({ data }) => {
    const { group, current } = data.current
    return movingGroup ? group && group.id !== FAVORITES && group.id !== ALL : !current
  })
  const hits = pointerWithin({ ...args, droppableContainers })
  if (hits.length || !movingGroup || !args.pointerCoordinates) return hits
  // Between rows, insert after the row above when moving down, or before the row below when moving up.
  const { x, y } = args.pointerCoordinates
  const origin = args.droppableRects.get(args.active.id)
  if (!origin) return hits
  const pointerCoordinates = { x, y: y + (y < origin.top ? 6 : -6) }
  return pointerWithin({ ...args, droppableContainers, pointerCoordinates })
}

function followPointer({ transform, activatorEvent, activeNodeRect, active }) {
  if (active?.data.current?.group) return { ...transform, x: 0 }
  if (!activeNodeRect || !activatorEvent) return transform
  const pointer = activatorEvent.touches?.[0] || activatorEvent
  return { ...transform, x: transform.x + pointer.clientX - activeNodeRect.left + 12,
    y: transform.y + pointer.clientY - activeNodeRect.top + 8 }
}

export default function LibraryView({ items: available, view, setView, refresh, loading, error, queue, dismiss }) {
  const navigate = useNavigate()
  const content = useRef(null)
  const [edit, setEdit] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [selection, setSelection] = useState(null)
  const [toolbarIds, setToolbarIds] = useState(null)
  const [drag, setDrag] = useState(null)
  const [dragging, setDragging] = useState(false)
  const library = useCollections()
  const { collections, failed, saving, notice } = library
  const groups = useMemo(() => libraryGroups(available, collections || []), [available, collections])
  const group = groups.find(g => g.id === view.id) || groups[0]
  const custom = group.id !== ALL && group.id !== FAVORITES
  const favorites = groups.find(g => g.id === FAVORITES)
  const favoriteIds = new Set(favorites?.songIds)
  const { search, sort } = view
  const { input, setInput, collectionHandlers, songHandlers, songMenu, closeSongMenu } = useLibraryActions()
  const availableIds = useMemo(() => {
    if (!selection || group.id === ALL) return selection?.ids
    const members = new Set(group.songIds)
    return selection.ids.filter(id => members.has(id))
  }, [selection, group])
  // Keep the menu's targets even when removing them from the open collection hides their rows.
  const picked = toolbarIds ?? songMenu?.ids ?? (selection?.viaButton || availableIds?.length ? availableIds : null)
  const selectedIds = new Set(picked)
  // Shortcut selection keeps the card and rows under the pointer in their original positions.
  const { last, rows } = songList(group, view, read('recent', []), selection?.viaButton)
  const sortable = custom && rows.length > 1 && !picked && !search.trim() && sort === 'order'
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      // A vertical swipe on a selected song should still scroll the list.
      activationConstraint: { distance: picked ? { x: 6 } : 6 },
      bypassActivationConstraint: ({ activeNode }) => !!picked && !!activeNode.data.current?.group,
    }),
  )
  const pending = Boolean(queue.status && !queue.status.isFinished) || queue.items.some((item) => item.state === 'waiting')
  const busy = (id) => (queue.status?.projectId === id && !queue.status.isFinished)
    || queue.items.some((item) => item.projectId === id && item.state === 'waiting')
  function choose(id) {
    setView({ id, search: '', sort: id === ALL || id === FAVORITES ? 'date' : 'order' })
    setSelection(null)
    if (content.current) content.current.scrollTop = 0
  }
  function importSong(files) {
    choose(ALL)
    if (!files) navigate('/split')
    else navigate('/split', { state: files.length === 1 ? { file: files[0] } : { multipleFiles: true } })
  }
  function openDialog(mode, options) {
    library.clearError()
    setDialog({ mode, ...options })
  }
  function finishDialog(id) {
    setDialog(null)
    // A sidebar action can target a different collection while this view has a search or selection.
    if (dialog.target && dialog.target.id !== group.id && dialog.mode !== 'duplicate') return
    if (id) choose(id)
  }
  function toggleFavorites(ids) {
    if (ids.every(id => favoriteIds.has(id))) library.update(FAVORITES, { remove: ids }, 'Removed from Favorites', { add: ids })
    else library.add(favorites, ids)
  }
  async function removeSongs(ids) {
    if (await library.update(group.id, { remove: ids }, 'Removed from ' + group.name)) setSelection(null)
  }
  function collectionMenu(ids, toolbar = false) {
    const destinations = groups.filter(g => g.id !== ALL && (toolbar || g.id !== FAVORITES))
    const submenu = destinations.map(g => {
      const checked = membership(g, ids)
      return {
        id: g.id, label: g.name, icon: <CollectionArt group={g} />, checked,
        hint: checked === 'mixed' ? 'Some selected songs are here. Click to add the rest.' : undefined,
        onClick: () => library.setMembership(g.id, ids, checked !== true),
      }
    })
    if (submenu.length) submenu.push({ separator: true })
    submenu.push({
      label: 'New collection', icon: <Icon name="add" size={16} />,
      onClick: () => openDialog('create', { ids }),
    })
    return { label: 'Add to collection', icon: !toolbar && <Icon name="folder" size={16} />, submenu }
  }
  function songActions({ song, ids }) {
    const targets = ids ?? [song.id]
    const allFavorites = targets.every(id => favoriteIds.has(id))
    const actions = collections ? [
      collectionMenu(targets),
      { label: allFavorites ? 'Remove from favorites' : 'Add to favorites',
        icon: <Icon name="heart" size={16} />,
        onClick: () => toggleFavorites(targets) },
      ...(custom ? [{
        label: 'Remove from collection', icon: <Icon name="close" size={16} />,
        disabled: membership(group, targets) === false, onClick: () => removeSongs(targets),
      }] : []),
    ] : []
    if (ids) return actions
    return [
      ...actions,
      ...(actions.length ? [{ separator: true }] : []),
      { label: 'Rename', icon: <Icon name="pencil" size={16} />, onClick: () => setEdit({ song, action: 'rename' }) },
      { separator: true },
      { label: 'Delete', icon: <Icon name="trash" size={16} />, danger: true, onClick: () => setEdit({ song, action: 'delete' }) },
    ]
  }
  function move(from, to) {
    const order = moveItem(group.songIds, from, to)
    if (order !== group.songIds) library.update(group.id, { order }, 'Set order updated', { order: group.songIds })
  }
  function drop({ active, over }) {
    setDrag(null)
    const source = active.data.current
    const target = over?.data.current
    if (source.group) {
      if (target?.group) library.move(source.group.id, target.group.id)
    } else if (target?.group) library.add(target.group, source.ids ?? [source.item.id])
    else if (sortable && target?.item) move(active.id, target.item.id)
  }
  function clickSong(event, id) {
    if (!picked && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      navigate('/library/' + id)
      return
    }
    if (!collections) return
    const visible = last ? [last, ...rows] : rows
    setSelection(selectSong(visible, id, picked ? { ...selection, ids: picked } : null, event))
  }
  function card(item, recent = false, index) {
    const selected = picked ? selectedIds.has(item.id) : undefined
    const onClick = event => clickSong(event, item.id)
    return (
      <SongRow key={item.id} item={item} recent={recent} index={index} rows={rows}
        selected={selected} dragIds={selected ? picked : undefined} favorite={favoriteIds.has(item.id)}
        onFavorite={!picked && favorites ? () => toggleFavorites([item.id]) : null}
        draggable={(!picked || selected) && !!collections && !saving} move={sortable ? move : null}
        action={picked && !selected ? { onClick } : songHandlers(onClick, item, picked)}
      />
    )
  }
  return (
    <div
      className="studio songs-page"
      onKeyDown={e => { if (e.key === 'Escape' && !dialog && !edit && !drag && !songMenu && !toolbarIds) setSelection(null) }}
      onPointerDown={(e) => setInput(e.pointerType === 'touch' ? 'touch' : 'mouse')}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' && input !== 'mouse') setInput('mouse')
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const { files } = e.dataTransfer
        if (files.length) importSong(files)
      }}
    >
      <DndContext sensors={sensors} collisionDetection={libraryCollisions} onDragEnd={drop}
        onDragStart={({ active }) => setDrag(active.data.current)} onDragCancel={() => setDrag(null)}>
        <CollectionSidebar groups={groups} current={group} onChoose={choose} handlers={collectionHandlers}
          onMove={saving ? undefined : library.move}
          onAction={(mode, target) => openDialog(mode, { target })}
          onCreate={() => openDialog('create')} ready={!!collections} failed={failed} retry={library.retry} />
        <section className="library" aria-label="Songs" ref={content}>
          <PageHeader>
            <div className="library-title flex">
              <h2>{group.name}</h2>
              {custom && (
                <button className="icon edit-collection" title="Edit collection" aria-label="Edit collection"
                  onClick={() => openDialog('edit')}><Icon name="pencil" size={15} /></button>
              )}
            </div>
            {(group.songs.length > 0 || search) && (
              <label className="song-search">
                <Icon name="search" size={16} />
                <input aria-label="Search songs" type="search" placeholder="Search songs" value={search}
                  onChange={e => setView({ ...view, search: e.target.value })} />
              </label>
            )}
            <button
              className={'solid' + (dragging ? ' over' : '')}
              data-do="add"
              onClick={() => custom && available.length ? openDialog('pick') : importSong()}
            >
              <Icon name="add" size={18} /> {custom && available.length && !dragging ? 'Add songs' : 'Add song'}
            </button>
          </PageHeader>
          {error ? (
            <div className="empty-library" role="alert">
              <p>Could not load your songs.</p>
              <button className="soft" onClick={refresh}>
                Retry
              </button>
            </div>
          ) : loading || (!collections && !failed) ? (
            <p role="status">Loading songs…</p>
          ) : !available.length && pending ? (
            <div className="empty-library">
              <h3>Your songs will appear here when ready</h3>
              <button className="soft" onClick={() => navigate('/processes')}>View processes</button>
            </div>
          ) : !available.length ? (
            <div className="empty-library">
              <Icon name="music" size={28} />
              <h3>No songs yet</h3>
              <span className="small">Add a song to start mixing.</span>
            </div>
          ) : (
            <>
              {last && (
                <section className="last-opened">
                  <h3>Last opened</h3>
                  {card(last, true)}
                </section>
              )}
              {(rows.length > 0 || picked || search) && (
                <div className="list-head flex">
                  {picked ? (
                    <>
                      <h3 id="song-hint" aria-live="polite">{picked.length} selected</h3>
                      <MenuButton className="assign-songs" item={toolbarIds ? collectionMenu(toolbarIds, true) : { label: 'Add to collection' }}
                        disabled={!picked.length || !!drag || !!songMenu}
                        onOpenChange={open => setToolbarIds(open ? picked : null)} />
                      {group.id !== ALL && <button disabled={!picked.length || saving}
                        title={'Remove from ' + group.name} onClick={() => removeSongs(picked)}>Remove</button>}
                      <button onClick={() => setSelection(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <h3>{search.trim() ? 'Search results' : last ? 'Other songs' : 'Songs'} <span className="small tabular">{rows.length}</span></h3>
                      <label className="select-with-icon sort-songs">
                        <Icon name="sort" size={16} />
                        <select aria-label="Sort songs" value={sort} onChange={e => setView({ ...view, sort: e.target.value })}>
                          {custom && <option value="order">Set order</option>}
                          <option value="date">Date added</option>
                          <option value="title">Title A–Z</option>
                          <option value="recent">Recently opened</option>
                        </select>
                      </label>
                      {collections && (
                        <button onClick={() => setSelection({ ids: [], viaButton: true })}
                          title={(/Mac/.test(navigator.platform) ? 'Command' : 'Ctrl') + '+click to toggle songs. Shift+click to select a range.'}>
                          <Icon name="select" size={16} /> Select
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
              {rows.map((item, index) => card(item, false, index))}
              {!rows.length && !last && (
                <div className="empty-library">
                  {search.trim() ? (
                    <><h3>No matching songs</h3><button className="soft" onClick={() => setView({ ...view, search: '' })}>Clear search</button></>
                  ) : custom ? (
                    <><h3>No songs in this collection</h3><span className="small">Choose Add songs to pick from your library.</span></>
                  ) : (
                    <><h3>No favorites yet</h3><span className="small">Use the heart beside a song to save it here.</span></>
                  )}
                </div>
              )}
              {!picked && (rows.length > 0 || last) && <SongHint input={input} sortable={sortable} />}
            </>
          )}
        </section>
        <DragOverlay dropAnimation={null} modifiers={[followPointer]}>
          {drag?.item && (
            <div className="drag-song flex">
              <Cover song={drag.item} />
              {drag.ids?.length > 1 ? drag.ids.length + ' songs' : drag.item.name}
            </div>
          )}
          {drag?.group && (
            <div className="collection-link collection-preview">
              <CollectionArt group={drag.group} />
              <span className="group-name">{drag.group.name}</span>
              <Icon name="grip" />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {songMenu && createPortal(
        <ContextMenu key={songMenu.song.id} x={songMenu.x} y={songMenu.y}
          items={songActions(songMenu)} onClose={closeSongMenu} />,
        document.body,
      )}
      {library.error && !dialog && (
        <div className="library-notice" role="alert">{library.error}
          <button onClick={library.clearError}>Dismiss</button>
        </div>
      )}
      {notice && !library.error && (
        <div className="library-notice" role="status">{notice.message}
          {notice.undo && <button onClick={notice.undo}>Undo</button>}
        </div>
      )}
      {dialog && (
        <CollectionDialog dialog={dialog} library={library} group={dialog.target || group} groups={groups} songs={available}
          onClose={() => { setDialog(null); library.clearError() }}
          onDone={finishDialog} />
      )}
      {edit && (
        <SongDialog
          {...edit}
          processing={busy(edit.song.id)}
          onClose={() => setEdit(null)}
          onSave={async (removed) => {
            if (removed) {
              library.forgetSong(edit.song.id)
              if (edit.song.id === queue.status?.projectId) await dismiss(true)
              queue.items
                .filter((item) => (item.projectId || item.resultId) === edit.song.id)
                .forEach((item) => queue.change(item.id, null))
            }
            await refresh()
          }}
        />
      )}
    </div>
  )
}
