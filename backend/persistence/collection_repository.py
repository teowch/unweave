from uuid import uuid4


def _name(value):
    name = value.strip() if isinstance(value, str) else ""
    if not 1 <= len(name) <= 60 or not name.isprintable():
        raise ValueError("Enter a collection name of 1 to 60 characters.")
    if name.casefold() in ("all songs", "favorites"):
        raise ValueError("Choose a different collection name.")
    return name


def _ids(value):
    if not isinstance(value, list) or not all(isinstance(i, str) and i for i in value):
        raise ValueError("Expected a list of song IDs.")
    return list(dict.fromkeys(value))


def _append(db, collection_id, ids, start=0):
    db.executemany(
        "INSERT INTO collection_songs (collection_id, project_id, position) VALUES (?, ?, ?)",
        ((collection_id, song, pos) for pos, song in enumerate(ids, start)),
    )


class CollectionRepository:
    def __init__(self, database):
        self.database = database

    def list_collections(self):
        groups = {}
        with self.database.transaction() as db:
            for row in db.execute("""
                SELECT c.id, c.name, s.project_id
                FROM collections c LEFT JOIN collection_songs s ON c.id = s.collection_id
                -- Older collections share position zero until the first reorder.
                ORDER BY c.id <> 'favorites', c.position, c.rowid, s.position
            """):
                group = groups.setdefault(row["id"], dict(id=row["id"], name=row["name"], songIds=[]))
                if row["project_id"] is not None:
                    group["songIds"].append(row["project_id"])
        return list(groups.values())

    def create(self, name, song_ids):
        group_id, name, ids = uuid4().hex, _name(name), _ids(song_ids)
        with self.database.transaction() as db:
            db.execute("""INSERT INTO collections (id, name, name_key, position)
                          SELECT ?, ?, ?, COALESCE(MAX(position), 0) + 1 FROM collections""",
                       (group_id, name, name.casefold()))
            _append(db, group_id, ids)
        return dict(id=group_id, name=name, songIds=ids)

    def reorder(self, order):
        ids = _ids(order)
        with self.database.transaction() as db:
            db.execute("BEGIN IMMEDIATE")
            current = {row["id"] for row in db.execute("SELECT id FROM collections WHERE id <> 'favorites'")}
            if len(ids) != len(order) or set(ids) != current:
                raise ValueError("Include every custom collection exactly once.")
            db.executemany("UPDATE collections SET position = ? WHERE id = ?", enumerate(ids, 1))

    def update(self, group_id, change):
        if len(change) != 1 or not change.keys() <= {"name", "add", "remove", "order"}:
            raise ValueError("Specify one collection change.")
        with self.database.transaction() as db:
            # Read the order and apply the change under one write lock.
            db.execute("BEGIN IMMEDIATE")
            group = db.execute("SELECT name FROM collections WHERE id = ?", (group_id,)).fetchone()
            if not group:
                raise KeyError(group_id)
            name = group["name"]
            rows = db.execute(
                "SELECT project_id, position FROM collection_songs WHERE collection_id = ? ORDER BY position",
                (group_id,),
            ).fetchall()
            ids = [row["project_id"] for row in rows]
            if "name" in change:
                if group_id == "favorites":
                    raise ValueError("Favorites cannot be renamed.")
                name = _name(change["name"])
                db.execute("UPDATE collections SET name = ?, name_key = ? WHERE id = ?",
                           (name, name.casefold(), group_id))
            elif "add" in change:
                existing = set(ids)
                added = [i for i in _ids(change["add"]) if i not in existing]
                _append(db, group_id, added, rows[-1]["position"] + 1 if rows else 0)
                ids.extend(added)
            elif "remove" in change:
                removed = set(_ids(change["remove"]))
                db.executemany("DELETE FROM collection_songs WHERE collection_id = ? AND project_id = ?",
                               ((group_id, song) for song in removed))
                ids = [i for i in ids if i not in removed]
            else:
                order = _ids(change["order"])
                if len(order) != len(change["order"]) or set(order) != set(ids):
                    raise ValueError("The songs have changed. Refresh the collection and try again.")
                db.executemany("UPDATE collection_songs SET position = ? WHERE collection_id = ? AND project_id = ?",
                               ((pos, group_id, song) for pos, song in enumerate(order)))
                ids = order
        return dict(id=group_id, name=name, songIds=ids)

    def delete(self, group_id):
        if group_id == "favorites":
            raise ValueError("Favorites cannot be deleted.")
        with self.database.transaction() as db:
            if not db.execute("DELETE FROM collections WHERE id = ?", (group_id,)).rowcount:
                raise KeyError(group_id)
