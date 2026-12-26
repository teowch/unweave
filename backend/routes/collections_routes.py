import sqlite3

from flask import Blueprint, jsonify, request

from services.container import collection_repository


collections_bp = Blueprint("collections", __name__)


@collections_bp.errorhandler(ValueError)
def invalid_change(error):
    return jsonify(error=str(error)), 400


@collections_bp.errorhandler(KeyError)
def missing_collection(_error):
    return jsonify(error="Collection not found."), 404


@collections_bp.errorhandler(sqlite3.IntegrityError)
def conflict(error):
    if "FOREIGN KEY" in str(error):
        return jsonify(error="A selected song is no longer in the library."), 409
    return jsonify(error="That collection name is already in use."), 409


def _body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("Expected collection details.")
    return data


@collections_bp.get("/collections")
def list_collections():
    return jsonify(collection_repository.list_collections())


@collections_bp.post("/collections")
def create_collection():
    data = _body()
    return jsonify(collection_repository.create(data.get("name"), data.get("songIds", []))), 201


@collections_bp.patch("/collections")
def reorder_collections():
    collection_repository.reorder(_body().get("order"))
    return "", 204


@collections_bp.patch("/collections/<group_id>")
def update_collection(group_id):
    return jsonify(collection_repository.update(group_id, _body()))


@collections_bp.delete("/collections/<group_id>")
def delete_collection(group_id):
    collection_repository.delete(group_id)
    return "", 204
