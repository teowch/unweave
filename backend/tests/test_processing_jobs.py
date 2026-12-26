from flask import Flask

from persistence import Database
from persistence.project_repository import ProjectRepository
from routes import audio_routes
from services.FileService import FileService
from services.ProjectService import ProjectService
from services.SSEMessageHandler import SSEMessageHandler
from services.SSEManager import SSEManager

try:
    from persistence.processing_job_repository import ProcessingJobRepository
except ImportError:
    ProcessingJobRepository = None


JOB_STATES = {
    "running",
    "completed",
    "failed",
    "interrupted",
    "awaiting_recovery",
    "recovering",
    "discarded",
}

BATCH_STATES = {
    "pending",
    "running",
    "completed",
    "failed",
    "interrupted",
    "cleaning",
    "rerunning",
}


def _create_repository(library_root):
    assert ProcessingJobRepository is not None, "ProcessingJobRepository is not implemented"
    return ProcessingJobRepository(Database(str(library_root)))


def _seed_project_snapshot(library_root, sample_project_row):
    database = Database(str(library_root))
    project_repository = ProjectRepository(database)
    project_repository.replace_project_snapshot(
        sample_project_row,
        [
            {
                "project_id": sample_project_row["id"],
                "relative_path": "original/song.wav",
                "role": "original",
            }
        ],
    )


def _create_audio_route_client(
    library_root,
    tmp_path,
    monkeypatch,
    repository,
    sse_manager=None,
    active_job_ids=None,
):
    project_service = ProjectService(
        str(library_root),
        project_repository=ProjectRepository(Database(str(library_root))),
        processing_job_repository=repository,
    )
    for job_id in active_job_ids or ():
        project_service.mark_processing_job_active(job_id)
    file_service = FileService(project_service, str(tmp_path / "uploads"))
    sse_manager = sse_manager or SSEManager()

    monkeypatch.setattr(audio_routes, "project_service", project_service)
    monkeypatch.setattr(audio_routes, "file_service", file_service)
    monkeypatch.setattr(audio_routes, "sse_manager", sse_manager)

    app = Flask(__name__)
    app.register_blueprint(audio_routes.audio_bp, url_prefix="/api")

    return app.test_client()


def test_active_job_guard_rejects_second_running_job(
    library_root,
    sample_processing_job_row,
):
    repository = _create_repository(library_root)
    repository.create_job(sample_processing_job_row)

    with_state_conflict = {
        **sample_processing_job_row,
        "id": "job-002",
        "project_id": "project-002",
    }

    try:
        repository.create_job(with_state_conflict)
    except Exception as exc:
        assert "active" in str(exc).lower() or "unique" in str(exc).lower()
    else:
        raise AssertionError("Expected a second active processing job to be rejected")


def test_lifecycle_persists_job_and_batch_state_transitions(
    library_root,
    sample_project_row,
    sample_processing_job_row,
    sample_processing_batch_rows,
):
    assert JOB_STATES == {
        "running",
        "completed",
        "failed",
        "interrupted",
        "awaiting_recovery",
        "recovering",
        "discarded",
    }
    assert BATCH_STATES == {
        "pending",
        "running",
        "completed",
        "failed",
        "interrupted",
        "cleaning",
        "rerunning",
    }

    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)

    repository.create_job(sample_processing_job_row)
    repository.replace_batches(sample_processing_job_row["id"], sample_processing_batch_rows)
    repository.update_batch_state(
        sample_processing_job_row["id"],
        batch_order=2,
        state="running",
        started_at="2026-03-27T12:03:00Z",
    )
    repository.update_batch_state(
        sample_processing_job_row["id"],
        batch_order=2,
        state="completed",
        finished_at="2026-03-27T12:04:00Z",
        cleanup_required=False,
    )
    repository.update_job_state(
        sample_processing_job_row["id"],
        "completed",
        finished_at="2026-03-27T12:05:00Z",
    )

    snapshot = repository.get_job_snapshot(sample_processing_job_row["id"])

    assert snapshot["job"]["state"] == "completed"
    assert snapshot["job"]["finished_at"] == "2026-03-27T12:05:00Z"
    assert snapshot["job"]["completion_acknowledged_at"] is None
    assert [step["order"] for step in snapshot["steps"]] == [1, 2]
    assert snapshot["steps"][0]["id"] == "htdemucs_6s"
    assert snapshot["steps"][0]["kind"] == "module"
    assert snapshot["steps"][0]["progress"] == 100
    assert snapshot["steps"][1]["state"] == "completed"
    assert snapshot["steps"][1]["progress"] == 100
    assert snapshot["overall_progress"] == 100


def test_active_job_snapshot_returns_canonical_ordered_steps(
    library_root,
    sample_project_row,
    sample_processing_job_row,
    sample_processing_batch_rows,
):
    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)
    repository.create_job(sample_processing_job_row)
    repository.replace_batches(sample_processing_job_row["id"], sample_processing_batch_rows)

    project_service = ProjectService(
        str(library_root),
        project_repository=None,
        processing_job_repository=repository,
    )
    project_service.mark_processing_job_active(sample_processing_job_row["id"])

    active_snapshot = project_service.get_active_processing_job_snapshot()

    assert active_snapshot["job"]["project_id"] == sample_project_row["id"]
    assert active_snapshot["job"]["state"] == "running"
    assert active_snapshot["project"] == {
        "id": sample_project_row["id"],
        "name": sample_project_row["name"],
        "thumbnail": sample_project_row["thumbnail"],
    }
    assert [step["id"] for step in active_snapshot["steps"]] == [
        "htdemucs_6s",
        "male_female",
    ]
    assert active_snapshot["steps"][0] == {
        "id": "htdemucs_6s",
        "kind": "module",
        "label": "Demucs v4: htdemucs_6s",
        "state": "completed",
        "progress": 100,
        "order": 1,
    }
    assert active_snapshot["steps"][1]["label"] == "Roformer Model: BS Roformer | Male-Female by aufr33"
    assert active_snapshot["steps"][1]["progress"] == 0
    assert active_snapshot["overall_progress"] == 50


def test_create_processing_job_marks_running_job_as_active(
    library_root,
    sample_project_row,
    sample_processing_job_row,
):
    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)

    project_service = ProjectService(
        str(library_root),
        project_repository=None,
        processing_job_repository=repository,
    )

    project_service.create_processing_job(sample_processing_job_row)

    assert project_service.is_processing_job_active(sample_processing_job_row["id"]) is True


def test_active_job_snapshot_route_returns_canonical_payload(
    library_root,
    tmp_path,
    monkeypatch,
    sample_project_row,
    sample_processing_job_row,
    sample_processing_batch_rows,
):
    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)
    repository.create_job(sample_processing_job_row)
    repository.replace_batches(sample_processing_job_row["id"], sample_processing_batch_rows)
    client = _create_audio_route_client(
        library_root,
        tmp_path,
        monkeypatch,
        repository,
        active_job_ids=[sample_processing_job_row["id"]],
    )

    response = client.get("/api/active")

    payload = response.get_json()

    assert response.status_code == 200
    assert payload["active_job"]["job"]["id"] == sample_processing_job_row["id"]
    assert payload["active_job"]["job"]["state"] == "running"
    assert payload["active_job"]["job"]["completion_acknowledged_at"] is None
    assert [step["order"] for step in payload["active_job"]["steps"]] == [1, 2]
    assert payload["active_job"]["steps"][0]["kind"] == "module"
    assert payload["active_job"]["steps"][0]["progress"] == 100
    assert payload["active_job"]["steps"][1]["label"] == "Roformer Model: BS Roformer | Male-Female by aufr33"
    assert payload["active_job"]["overall_progress"] == 50


def test_active_job_snapshot_route_includes_download_step_for_url_jobs(
    library_root,
    tmp_path,
    monkeypatch,
    sample_project_row,
    sample_processing_job_row,
    sample_processing_batch_rows,
):
    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)
    repository.create_job({
        **sample_processing_job_row,
        "source_type": "url",
        "source_name": "https://example.com/audio",
    })
    repository.replace_batches(sample_processing_job_row["id"], sample_processing_batch_rows)
    client = _create_audio_route_client(
        library_root,
        tmp_path,
        monkeypatch,
        repository,
        active_job_ids=[sample_processing_job_row["id"]],
    )

    response = client.get("/api/active")

    payload = response.get_json()

    assert response.status_code == 200
    assert payload["active_job"]["job"]["state"] == "running"
    assert payload["active_job"]["steps"][0] == {
        "id": "download",
        "kind": "download",
        "label": "Download",
        "state": "pending",
        "progress": 0,
        "order": 1,
    }
    assert payload["active_job"]["steps"][1]["id"] == "htdemucs_6s"
    assert payload["active_job"]["steps"][2]["id"] == "male_female"
    assert payload["active_job"]["overall_progress"] == 33


def test_completed_job_remains_visible_until_completion_acknowledged(
    library_root,
    tmp_path,
    monkeypatch,
    sample_project_row,
    sample_processing_job_row,
    sample_processing_batch_rows,
):
    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)
    repository.create_job({
        **sample_processing_job_row,
        "state": "completed",
        "finished_at": "2026-03-27T12:05:00Z",
    })
    repository.replace_batches(sample_processing_job_row["id"], sample_processing_batch_rows)
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, repository)

    before_ack_response = client.get("/api/active")
    ack_response = client.post(f"/api/processing/{sample_processing_job_row['id']}/acknowledge")
    after_ack_response = client.get("/api/active")

    assert before_ack_response.status_code == 200
    assert before_ack_response.get_json()["active_job"]["job"]["state"] == "completed"
    assert (
        before_ack_response.get_json()["active_job"]["job"]["completion_acknowledged_at"]
        is None
    )
    assert ack_response.status_code == 200
    assert ack_response.get_json()["job"]["completion_acknowledged_at"] is not None
    assert after_ack_response.status_code == 200
    assert after_ack_response.get_json()["active_job"] is None


def test_acknowledgement_route_publishes_processing_updated(
    library_root,
    tmp_path,
    monkeypatch,
    sample_project_row,
    sample_processing_job_row,
    sample_processing_batch_rows,
):
    repository = _create_repository(library_root)
    _seed_project_snapshot(library_root, sample_project_row)
    repository.create_job({
        **sample_processing_job_row,
        "state": "completed",
        "finished_at": "2026-03-27T12:05:00Z",
    })
    repository.replace_batches(sample_processing_job_row["id"], sample_processing_batch_rows)

    published = []

    class StubSSEManager:
        def publish(self, project_id, event, data):
            published.append((project_id, event, data))

    client = _create_audio_route_client(
        library_root,
        tmp_path,
        monkeypatch,
        repository,
        sse_manager=StubSSEManager(),
    )

    response = client.post(f"/api/processing/{sample_processing_job_row['id']}/acknowledge")

    assert response.status_code == 200
    assert published == [
        (
            sample_processing_job_row["project_id"],
            "processing_updated",
            {
                "job_id": sample_processing_job_row["id"],
                "project_id": sample_processing_job_row["project_id"],
                "state": "completed",
            },
        )
    ]


def test_processing_lifecycle_sse_uses_invalidation_event_name_only():
    published = []

    class StubSSEManager:
        def publish(self, project_id, event, data):
            published.append((project_id, event, data))

        def close(self, project_id):
            return None

        def create(self, project_id):
            return None

    handler = SSEMessageHandler("temp-123", StubSSEManager())

    handler.set_project_id("project-001")
    handler.publish_processing_updated("job-001", "project-001", "running")

    assert published[0] == ("temp-123", "id_changed", {"new_id": "project-001"})
    assert published[1] == (
        "project-001",
        "processing_updated",
        {
            "job_id": "job-001",
            "project_id": "project-001",
            "state": "running",
        },
    )
    assert all(event not in {"download", "module_processing", "model_downloading"} for _, event, _ in published[1:])


def test_active_job_guard_rejects_processing_route_when_job_exists(
    library_root,
    tmp_path,
    monkeypatch,
    sample_processing_job_row,
):
    repository = _create_repository(library_root)
    repository.create_job(sample_processing_job_row)
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, repository)

    response = client.post(
        "/api/process-url",
        json={
            "url": "https://example.com/audio",
            "modules": ["htdemucs_6s"],
            "temp_project_id": "temp-123",
        },
    )

    payload = response.get_json()

    assert response.status_code == 409
    assert payload["error"] == "job already active"
    assert payload["code"] == "job_already_active"
    assert payload["job_id"] == sample_processing_job_row["id"]
    assert payload["project_id"] == sample_processing_job_row["project_id"]


def test_failed_url_download_releases_job_and_allows_retry(library_root, tmp_path, monkeypatch):
    from services.AudioService import AudioService

    repository = _create_repository(library_root)
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, repository)
    attempted_jobs = []

    def fail_download(url, handler, job_id=None, *, youtube_cookies=None):
        attempted_jobs.append(job_id)
        raise RuntimeError("Could not resolve the audio server's address (DNS).")

    service = AudioService.__new__(AudioService)
    service.project_service = audio_routes.project_service
    service.file_service = audio_routes.file_service
    service.download_url = fail_download
    monkeypatch.setattr(audio_routes, "audio_service", service)

    for temp_id in ("aaaaa", "bbbbb"):
        response = client.post("/api/process-url", json={
            "url": "https://www.youtube.com/watch?v=433S3tuuB94",
            "modules": ["htdemucs_4s"],
            "temp_project_id": temp_id,
        })
        assert response.status_code == 500
        assert "DNS" in response.get_json()["error"]
        job = repository.get_job_snapshot(attempted_jobs[-1])["job"]
        assert job["state"] == "failed"
        assert job["download_state"] == "failed"
        assert job["finished_at"] is not None
        assert client.get("/api/active").get_json()["active_job"] is None
        assert not audio_routes.project_service.get_active_job_ids()

    assert len(attempted_jobs) == 2


def test_youtube_verification_retry_uses_one_in_memory_cookie_jar(library_root, tmp_path, monkeypatch):
    import yt_dlp
    from services.AudioService import AudioService

    repository = _create_repository(library_root)
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, repository)
    service = AudioService.__new__(AudioService)
    service.project_service = audio_routes.project_service
    service.file_service = audio_routes.file_service
    monkeypatch.setattr(audio_routes, "audio_service", service)
    seen = []

    def blocked(ydl, url, download):
        assert download
        assert "cookiesfrombrowser" not in ydl.params
        assert not ydl.cookiejar.get_cookie_header("https://example.com/")
        assert not ydl.cookiejar.get_cookie_header("http://www.youtube.com/")
        seen.append(ydl.cookiejar.get_cookie_header(url))
        raise yt_dlp.utils.DownloadError(
            "ERROR: [youtube] example: Sign in to confirm you’re not a bot. "
            "Use --cookies-from-browser or --cookies for the authentication."
        )

    monkeypatch.setattr(yt_dlp.YoutubeDL, "extract_info", blocked)
    body = {"url": "https://www.youtube.com/watch?v=example", "temp_project_id": "retry",
            "modules": ["htdemucs_6s"]}
    cookies = ("# Netscape HTTP Cookie File\r\n"
               "#HttpOnly_.youtube.com\tTRUE\t/\tFALSE\t0\tTEST\tmock-session\r\n")
    for extra in ({}, {"youtube_cookies": cookies}, {}):
        response = client.post("/api/process-url", json={**body, **extra})
        assert response.status_code == 422
        data = response.get_json()
        assert data["code"] == "youtube_verification_required"
        assert "sign-in" in data["error"]
        assert ("fresh" in data["error"]) == bool(extra)
        assert "--cookies" not in data["error"]
        assert "mock-session" not in response.text
        job = service.project_service.list_processing_jobs_for_project(data["project_id"])[0]
        assert job["job"]["download_state"] == "failed"
        assert "mock-session" not in str(job)
        assert client.get("/api/active").get_json()["active_job"] is None
    assert seen == [None, "TEST=mock-session", None]


def test_invalid_youtube_cookies_are_rejected_before_processing(library_root, tmp_path, monkeypatch):
    from unittest.mock import Mock

    repository = _create_repository(library_root)
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, repository)
    service = Mock()
    monkeypatch.setattr(audio_routes, "audio_service", service)
    link = "https://youtu.be/example"
    cookies = "# HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tTEST\tmock-session"
    for url, contents in [
        ("https://youtube.com.example.com/watch", cookies),
        ("https://youtube.com@example.com/", cookies),
        (link, "cookies.txt"),
        (link, cookies.replace(".youtube.com", ".example.com")),
        (link, cookies.replace("\t0\t", "\t1\t")),
        (link, cookies.replace("\t0\t", "\tinvalid\t")),
        (link, cookies + "\textra"),
        (link, cookies + "x" * 131072),
    ]:
        response = client.post("/api/process-url", json={
            "url": url, "modules": ["htdemucs_6s"], "temp_project_id": "invalid", "youtube_cookies": contents,
        })
        assert response.status_code == 400
        assert response.get_json()["code"] == "youtube_verification_required"
        assert "mock-session" not in response.text
    service.process_url.assert_not_called()


def test_url_rejects_invalid_plans_before_starting_work(library_root, tmp_path, monkeypatch):
    from unittest.mock import Mock

    repository = _create_repository(library_root)
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, repository)
    service = Mock()
    monkeypatch.setattr(audio_routes, "audio_service", service)
    for modules in ([], "htdemucs_4s", [123], ["unknown_module"]):
        response = client.post("/api/process-url", json={
            "url": "https://example.com/song", "modules": modules, "temp_project_id": "validation",
        })
        assert response.status_code == 400
    for body in ([], "invalid"):
        assert client.post("/api/process-url", json=body).status_code == 400
    service.process_url.assert_not_called()
    assert not audio_routes.project_service.get_active_job_ids()
