from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import threading
from unittest.mock import Mock

import pytest
from flask import Flask

from persistence import Database
from persistence.processing_job_repository import ProcessingJobRepository
from persistence.project_repository import ProjectRepository
from routes import audio_routes
from services.ProcessingAdmission import ProcessingAdmission
from services.import_control import can_cancel, checkpoint, new_import
from services.ProjectService import ProjectService


@pytest.fixture
def admission_context(tmp_path, monkeypatch):
    library = tmp_path / "Library"
    database = Database(str(library))
    projects = ProjectService(str(library), project_repository=ProjectRepository(database),
                              processing_job_repository=ProcessingJobRepository(database))
    service = Mock(model_download=None)
    service.process_separation.side_effect = lambda project_id, *args, **kwargs: {"id": project_id}

    def process_url(project_id, *args):
        projects.create_project_folder(project_id)
        return {"id": project_id}

    service.process_url.side_effect = process_url
    monkeypatch.setattr(audio_routes, "project_service", projects)
    monkeypatch.setattr(audio_routes, "audio_service", service)
    monkeypatch.setattr(audio_routes, "processing_admission", ProcessingAdmission())
    monkeypatch.setattr(audio_routes, "sse_manager", Mock())
    app = Flask(__name__)
    app.register_blueprint(audio_routes.audio_bp, url_prefix="/api")
    return app, projects, service, library


def submit(app, kind):
    with app.test_client() as client:
        if kind == "url":
            return client.post("/api/process-url", json={"url": "https://example.com/song",
                "modules": ["htdemucs_4s"], "temp_project_id": "same-source"})
        return client.post("/api/process", data={"file": (BytesIO(b"original"), "song.wav"),
            "modules": '["htdemucs_4s"]', "temp_project_id": "same-source"})


@pytest.mark.parametrize("winner", ["file", "url"])
@pytest.mark.parametrize("loser", ["file", "url"])
def test_simultaneous_submission_rejected_before_folder_creation(admission_context, monkeypatch, winner, loser):
    app, projects, _, library = admission_context
    existing = {folder.name for folder in library.iterdir() if folder.is_dir()}
    entering = threading.Event()
    release = threading.Event()
    original = projects.create_project_folder
    created = []

    def pause_before_folder(project_id):
        entering.set()
        assert release.wait(5)
        created.append(project_id)
        return original(project_id)

    monkeypatch.setattr(projects, "create_project_folder", pause_before_folder)
    with ThreadPoolExecutor(max_workers=1) as executor:
        accepted = executor.submit(submit, app, winner)
        try:
            assert entering.wait(5)
            rejected = submit(app, loser)
            assert rejected.status_code == 409
            assert rejected.get_json()["code"] == "job_already_active"
            assert created == []
        finally:
            release.set()
        assert accepted.result(timeout=5).status_code == 200
    assert len(created) == 1
    assert {folder.name for folder in library.iterdir() if folder.is_dir()} - existing == set(created)


@pytest.mark.parametrize("kind", ["file", "url"])
def test_same_second_uploads_have_distinct_folders(admission_context, monkeypatch, kind):
    app, _, _, library = admission_context
    existing = {folder.name for folder in library.iterdir() if folder.is_dir()}
    clock = Mock()
    clock.now.return_value.strftime.return_value = "20260911000000"
    monkeypatch.setattr(audio_routes, "datetime", clock)
    first = submit(app, kind)
    second = submit(app, kind)
    assert first.status_code == second.status_code == 200
    assert first.get_json()["id"] != second.get_json()["id"]
    assert len({folder.name for folder in library.iterdir() if folder.is_dir()} - existing) == 2


def test_model_download_is_only_shown_for_the_running_job(admission_context, monkeypatch):
    app, projects, service, _ = admission_context
    snapshot = {"job": {"id": "current", "state": "running", "project_id": "example"}}
    monkeypatch.setattr(projects, "get_active_processing_job_snapshot", lambda: snapshot)
    client = app.test_client()
    service.model_download = {"job_id": "current", "filename": "weights.th", "progress": 25}
    assert client.get("/api/active").get_json()["active_job"]["model_download"] == service.model_download
    snapshot["job"]["state"] = "completed"
    assert "model_download" not in client.get("/api/active").get_json()["active_job"]
    snapshot["job"].update(id="next", state="running")
    assert "model_download" not in client.get("/api/active").get_json()["active_job"]


def test_cancel_is_limited_to_an_active_fresh_import(admission_context, monkeypatch):
    app, projects, service, library = admission_context
    client = app.test_client()
    target = "/api/processing/current/cancel"
    assert client.post(target).status_code == 409

    def cancel(project_id, *args, **kwargs):
        snapshot = {"job": {"id": "current", "state": "running", "project_id": project_id}}
        monkeypatch.setattr(projects, "get_active_processing_job_snapshot", lambda: snapshot)
        assert client.get("/api/active").get_json()["active_job"]["can_cancel"]
        assert client.post("/api/processing/old/cancel").status_code == 409
        assert client.post(target).status_code == 202
        checkpoint(project_id)

    service.process_separation.side_effect = cancel
    result = submit(app, "file")
    assert result.status_code == 409 and "cancelled" in result.get_json()["error"]
    project_id = service.process_separation.call_args.args[0]
    assert not can_cancel(project_id)
    assert not (library / project_id).exists()
    assert client.post(target).status_code == 409
    with new_import(project_id):
        checkpoint(project_id, finishing=True)
        assert client.post(target).status_code == 409


@pytest.mark.parametrize("kind", ["file", "url"])
@pytest.mark.parametrize("owns_recovery", [True, False])
def test_only_own_interrupted_import_hands_retry_to_recovery(admission_context, monkeypatch, kind, owns_recovery):
    app, projects, service, _ = admission_context

    def fail(project_id, *args, **kwargs):
        snapshot = {"job": {"state": "awaiting_recovery", "id": "interrupted",
                            "project_id": project_id if owns_recovery else "another-song"}}
        monkeypatch.setattr(projects, "get_active_processing_job_snapshot", lambda: snapshot)
        raise RuntimeError("separation failed")

    process = service.process_url if kind == "url" else service.process_separation
    process.side_effect = fail
    response = submit(app, kind)
    assert response.status_code == 500
    data = response.get_json()
    assert data["project_id"] == process.call_args.args[0]
    assert data.get("recovery_job_id") == ("interrupted" if owns_recovery else None)


def test_failed_request_releases_admission(admission_context):
    app, _, service, _ = admission_context
    service.process_separation.side_effect = RuntimeError("failed")
    assert submit(app, "file").status_code == 500
    service.process_separation.side_effect = lambda project_id, *args, **kwargs: {"id": project_id}
    assert submit(app, "file").status_code == 200


def test_recovery_keeps_admission_through_worker_and_sse_cleanup(admission_context):
    app, _, service, _ = admission_context
    working = threading.Event()
    finish_work = threading.Event()
    closing = threading.Event()
    finish_close = threading.Event()
    closed = threading.Event()
    workers = []
    service.recover_processing_job.return_value = {"job": {"id": "job", "project_id": "project", "state": "running"}}

    def execute(*args):
        workers.append(threading.current_thread())
        working.set()
        assert finish_work.wait(5)

    def close(*args):
        closing.set()
        assert finish_close.wait(5)
        closed.set()

    service.execute_recovery.side_effect = execute
    audio_routes.sse_manager.close.side_effect = close
    try:
        response = app.test_client().post("/api/processing/job/recover", json={"recoveryMode": "safe_resume"})
        assert response.status_code == 200
        assert working.wait(5)
        assert submit(app, "file").status_code == 409
        finish_work.set()
        assert closing.wait(5)
        assert submit(app, "url").status_code == 409
    finally:
        finish_work.set()
        finish_close.set()
    assert closed.wait(5)
    workers[0].join(5)
    assert not workers[0].is_alive()
    assert submit(app, "file").status_code == 200


def test_recovery_thread_start_failure_releases_admission(admission_context, monkeypatch):
    app, _, service, _ = admission_context
    service.recover_processing_job.return_value = {"job": {"id": "job", "project_id": "project", "state": "running"}}
    monkeypatch.setattr(audio_routes.threading, "Thread", Mock(return_value=Mock(start=Mock(side_effect=RuntimeError("no worker")))))
    assert app.test_client().post("/api/processing/job/recover", json={"recoveryMode": "safe_resume"}).status_code == 500
    assert submit(app, "file").status_code == 200


def test_worker_finishing_before_response_does_not_release_request_lease():
    admission = ProcessingAdmission()
    request = admission.acquire()
    worker = request.fork()
    worker.close()
    worker.close()  # Cleanup is idempotent.
    assert admission.acquire() is None
    request.close()
    replacement = admission.acquire()
    assert replacement is not None
    request.close()  # Stale cleanup cannot release a later reservation.
    assert admission.acquire() is None
    replacement.close()
