from concurrent.futures import ThreadPoolExecutor
import threading
from pathlib import Path

import pytest

from persistence import Database
from persistence.processing_job_repository import ProcessingJobRepository
from persistence.project_repository import ProjectRepository
from services.ProjectService import ProjectService


@pytest.fixture
def projects(tmp_path):
    library = str(tmp_path / "Library")
    database = Database(library)
    return ProjectService(
        library,
        project_repository=ProjectRepository(database),
        processing_job_repository=ProcessingJobRepository(database),
    )


@pytest.mark.parametrize("transition", ["create", "restart"])
@pytest.mark.parametrize("reader", ["active", "recoverable"])
def test_poll_during_running_commit_does_not_interrupt_live_job(projects, monkeypatch, transition, reader):
    repository = projects.processing_job_repository
    job = {"id": "live-job", "project_id": "project", "state": "running"}
    if transition == "restart":
        repository.create_job({**job, "state": "awaiting_recovery"})

    committed = threading.Event()
    release_writer = threading.Event()
    reader_started = threading.Event()
    reader_finished = threading.Event()
    method_name = "create_job" if transition == "create" else "update_job_state"
    original = getattr(repository, method_name)

    def pause_after_commit(*args, **kwargs):
        original(*args, **kwargs)
        committed.set()
        assert release_writer.wait(5), "Writer was not released"

    monkeypatch.setattr(repository, method_name, pause_after_commit)

    def write():
        if transition == "create":
            projects.create_processing_job(job)
        else:
            projects.update_processing_job_state(job["id"], "running")

    def read():
        reader_started.set()
        try:
            if reader == "active":
                return projects.get_active_processing_job_snapshot()
            return projects.get_recoverable_processing_job_snapshot()
        finally:
            reader_finished.set()

    with ThreadPoolExecutor(max_workers=2) as executor:
        writer = executor.submit(write)
        try:
            assert committed.wait(5)
            poller = executor.submit(read)
            assert reader_started.wait(5)
            # A poll must not observe the committed row until its live owner is registered.
            assert not reader_finished.wait(0.1)
        finally:
            release_writer.set()
        writer.result(timeout=5)
        snapshot = poller.result(timeout=5)

    assert projects.is_processing_job_active(job["id"])
    assert projects.get_processing_job_snapshot(job["id"])["job"]["state"] == "running"
    if reader == "active":
        assert snapshot["job"]["state"] == "running"
        assert "recovery" not in snapshot
    else:
        assert snapshot is None


def test_default_running_state_registers_live_owner(projects):
    projects.create_processing_job({"id": "default-job", "project_id": "project"})

    assert projects.is_processing_job_active("default-job")
    assert projects.get_active_processing_job_snapshot()["job"]["state"] == "running"


def test_discard_of_live_job_returns_conflict_and_preserves_source(projects, monkeypatch):
    from flask import Flask
    from routes import audio_routes

    folder = Path(projects.create_project_folder("project"))
    source = folder / "song.wav"
    source.write_bytes(b"source audio")
    projects.create_processing_job({"id": "live-job", "project_id": "project"})
    monkeypatch.setattr(audio_routes, "project_service", projects)
    app = Flask(__name__)
    app.register_blueprint(audio_routes.audio_bp, url_prefix="/api")

    response = app.test_client().post("/api/processing/live-job/discard")

    assert response.status_code == 409
    assert "already running" in response.get_json()["error"]
    assert source.read_bytes() == b"source audio"
    assert projects.get_processing_job_snapshot("live-job")["job"]["state"] == "running"


def test_discard_waits_for_accepted_recovery_and_cannot_delete_it(projects, monkeypatch):
    from services.AudioService import AudioService

    folder = Path(projects.create_project_folder("project"))
    source = folder / "song.wav"
    source.write_bytes(b"source audio")
    projects.create_processing_job({"id": "job", "project_id": "project", "state": "awaiting_recovery"})
    service = AudioService.__new__(AudioService)
    service.project_service = projects
    service._recovery_lock = threading.Lock()
    preparing = threading.Event()
    release_recovery = threading.Event()
    discard_started = threading.Event()
    discard_finished = threading.Event()

    def prepare(job_id, recovery_mode, handler):
        preparing.set()
        assert release_recovery.wait(5)
        projects.update_processing_job_state(job_id, "running")
        return projects.get_processing_job_snapshot(job_id)

    monkeypatch.setattr(service, "_prepare_recovery", prepare)

    def discard():
        discard_started.set()
        try:
            return projects.discard_recoverable_job("job")
        finally:
            discard_finished.set()

    with ThreadPoolExecutor(max_workers=2) as executor:
        recovery = executor.submit(service.recover_processing_job, "job", "safe_resume")
        try:
            assert preparing.wait(5)
            deletion = executor.submit(discard)
            assert discard_started.wait(5)
            assert not discard_finished.wait(0.1)
        finally:
            release_recovery.set()
        assert recovery.result(timeout=5)["job"]["state"] == "running"
        with pytest.raises(ValueError, match="already running"):
            deletion.result(timeout=5)

    assert source.read_bytes() == b"source audio"
    assert projects.get_processing_job_snapshot("job")["job"]["state"] == "running"
