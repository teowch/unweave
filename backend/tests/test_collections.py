import pytest
from flask import Flask

from persistence import Database
from persistence.collection_repository import CollectionRepository
from persistence.project_repository import ProjectRepository
from routes import collections_routes


@pytest.fixture
def library(library_root, monkeypatch, sample_project_row):
    database = Database(str(library_root))
    projects = ProjectRepository(database)
    for song in ("a", "b", "c"):
        projects.upsert_project(dict(sample_project_row, id=song))
    monkeypatch.setattr(collections_routes, "collection_repository", CollectionRepository(database))
    app = Flask(__name__)
    app.register_blueprint(collections_routes.collections_bp, url_prefix="/api")
    return app.test_client(), projects


def test_shared_songs_keep_separate_orders_after_reopening(library):
    client, projects = library
    url = "/api/collections"
    first = client.post(url, json={"name": "  Friday set  ", "songIds": ["a", "b"]}).get_json()
    other = client.post(url, json={"name": "Guitar", "songIds": ["b", "a"]}).get_json()
    path = url + "/" + first["id"]
    assert first["name"] == "Friday set"
    assert client.patch(path, json={"add": ["a", "c", "c"]}).get_json()["songIds"] == ["a", "b", "c"]
    assert client.patch(path, json={"order": ["c", "a", "b"]}).status_code == 200
    assert client.patch(path, json={"remove": ["a"]}).get_json()["songIds"] == ["c", "b"]
    assert client.patch(path, json={"add": ["a"]}).status_code == 200
    assert client.patch(path, json={"name": "Saturday"}).status_code == 200
    projects.rename_project("a", "New title")
    projects.database.bootstrap()
    groups = CollectionRepository(projects.database).list_collections()
    assert groups[1:] == [dict(first, name="Saturday", songIds=["c", "b", "a"]), other]
    assert client.delete(path).status_code == 204
    assert client.get(url).get_json()[1:] == [other]
    assert projects.get_project("a")["name"] == "New title"


def test_favorites_and_deleted_songs(library):
    client, projects = library
    url = "/api/collections"
    favorites = url + "/favorites"
    assert client.delete(favorites).status_code == 400
    assert client.patch(favorites, json={"name": "Mine"}).status_code == 400
    assert client.patch(favorites, json={"add": ["a", "b"]}).status_code == 200
    client.post(url, json={"name": "Vocals", "songIds": ["a"]})
    with projects.database.transaction() as db:
        db.execute("DELETE FROM projects WHERE id = 'a'")
    assert [group["songIds"] for group in client.get(url).get_json()] == [["b"], []]
    assert client.patch(favorites, json={"remove": ["b"]}).get_json()["songIds"] == []


def test_invalid_edits_leave_membership_intact(library):
    client, _ = library
    url = "/api/collections"
    group = client.post(url, json={"name": "Été", "songIds": ["a", "b"]}).get_json()
    path = url + "/" + group["id"]
    for name in ("  ", "All songs", "FAVORITES", 42, "a" * 61):
        assert client.post(url, json={"name": name}).status_code == 400
    assert client.post(url, json={"name": "été"}).status_code == 409
    for change in ({"order": ["a"]}, {"order": ["a", "c"]}, {"order": ["a", "b", "b"]},
                   {"add": "a"}, {"remove": [{}]}, {}, {"name": "Test", "add": []}):
        assert client.patch(path, json=change).status_code == 400
    assert client.patch(path, json={"add": ["c", "gone"]}).status_code == 409
    assert client.post(url, json={"name": "Test", "songIds": ["gone"]}).status_code == 409
    assert client.patch(url + "/gone", json={"add": []}).status_code == 404
    assert client.get(url).get_json()[1:] == [group]


def test_sidebar_order_persists_without_reordering_songs(library):
    client, projects = library
    url = "/api/collections"
    first, second, third = [
        client.post(url, json={"name": name, "songIds": ["b", "a"]}).get_json()
        for name in ("Friday", "Guitar", "Vocals")
    ]
    order = [third["id"], first["id"], second["id"]]
    assert client.patch(url, json={"order": order}).status_code == 204
    projects.database.bootstrap()
    assert CollectionRepository(projects.database).list_collections()[1:] == [third, first, second]
    assert client.delete(url + "/" + first["id"]).status_code == 204
    new = client.post(url, json={"name": "Later"}).get_json()
    groups = client.get(url).get_json()
    assert groups[0]["id"] == "favorites"
    assert groups[1:] == [third, second, new]


def test_invalid_sidebar_order_is_rejected_without_changes(library):
    client, _ = library
    url = "/api/collections"
    first, second = [client.post(url, json={"name": name}).get_json()["id"] for name in ("First", "Second")]
    before = client.get(url).get_json()
    for invalid in (None, "string", [], [second], [second, first, first], [second, "gone"],
                    ["favorites", second, first], [second, first, "all"]):
        assert client.patch(url, json={"order": invalid}).status_code == 400
    assert client.get(url).get_json() == before


def test_sidebar_migration_keeps_existing_creation_order(library_root):
    database = Database(str(library_root))
    with database.transaction() as db:
        db.execute("CREATE TABLE collections (id TEXT PRIMARY KEY, name TEXT, name_key TEXT UNIQUE)")
        db.executemany("INSERT INTO collections VALUES (?, ?, ?)",
                       [("favorites", "Favorites", "favorites"), ("z", "Z", "z"), ("a", "A", "a")])
    database.bootstrap()
    repository = CollectionRepository(database)
    new = repository.create("New", [])
    assert [g["id"] for g in repository.list_collections()] == ["favorites", "z", "a", new["id"]]
