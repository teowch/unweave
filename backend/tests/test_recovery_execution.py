import threading
from pathlib import Path
from unittest.mock import Mock

import pytest

from modules import get_module
from persistence import Database
from persistence.project_repository import ProjectRepository
from persistence.processing_job_repository import ProcessingJobRepository
from services.AudioService import AudioService
from services.FileService import FileService
from services.ProjectService import ProjectService


def fake_download(service):
    def download(url, handler, job_id, *, youtube_cookies=None):
        target = Path(service.file_service.upload_folder) / "download song.wav"
        target.write_text("downloaded original")
        return str(target), target.name, None, "Downloaded song"
    service.download_url = download


def test_url_failure_is_finalized_once(execution_context):
    service, projects, _, _ = execution_context
    fake_download(service)
    handler = Mock()
    with pytest.raises(RuntimeError, match="simulated inference"):
        service.process_url("url-test", "https://example.com/song", ["lead_backing"], handler)
    snapshot = projects.get_active_processing_job_snapshot()
    assert snapshot["job"]["state"] == "awaiting_recovery"
    assert snapshot["job"]["download_state"] == "completed"
    assert snapshot["batches"][1]["error_message"] == "simulated inference failure"
    failures = [call for call in handler.publish_processing_updated.call_args_list
                if call.args[-1] == "awaiting_recovery"]
    assert len(failures) == 1
    assert not projects.get_active_job_ids()


def test_download_is_not_complete_until_source_is_stored(execution_context, monkeypatch):
    service, projects, _, _ = execution_context
    fake_download(service)
    monkeypatch.setattr("services.AudioService.shutil.move", Mock(side_effect=OSError("disk unavailable")))
    with pytest.raises(OSError, match="disk unavailable"):
        service.process_url("url-test", "https://example.com/song", ["htdemucs_4s"], Mock())
    job = projects.list_processing_jobs_for_project("url-test")[0]["job"]
    assert job["state"] == "failed"
    assert job["download_state"] == "failed"
    assert job["finished_at"] is not None
    assert not projects.get_active_job_ids()


def test_plan_storage_failure_releases_live_job(execution_context, monkeypatch):
    service, projects, _, _ = execution_context
    service.download_url = Mock()
    monkeypatch.setattr(projects, "replace_processing_batches", Mock(side_effect=RuntimeError("plan unavailable")))
    with pytest.raises(RuntimeError, match="plan unavailable"):
        service.process_url("url-test", "https://example.com/song", ["htdemucs_4s"], Mock())
    assert projects.list_processing_jobs_for_project("url-test")[0]["job"]["state"] == "failed"
    assert not projects.get_active_job_ids()
    service.download_url.assert_not_called()


@pytest.fixture
def execution_context(tmp_path, monkeypatch):
    database = Database(str(tmp_path / "Library"))
    projects = ProjectService(str(tmp_path / "Library"),
        project_repository=ProjectRepository(database),
        processing_job_repository=ProcessingJobRepository(database))
    service = AudioService.__new__(AudioService)
    service.project_service = projects
    service.file_service = FileService(projects, str(tmp_path / "uploads"))
    service._recovery_lock = threading.Lock()
    calls = []

    def execute(module_name, input_path, output_dir, **kwargs):
        assert Path(input_path).is_file()
        calls.append(module_name)
        outputs = {}
        for stem, name in get_module(module_name)["custom_output_names"].items():
            target = Path(output_dir) / f"{name}.flac"
            target.write_text(f"generated {len(calls)}")
            outputs[stem] = str(target)
        if module_name == "lead_backing" and calls.count(module_name) == 1:
            raise RuntimeError("simulated inference failure")
        return outputs

    service.processor = Mock(output_format="flac", execute_module=execute)
    monkeypatch.setattr("services.AudioService.precompute_waveforms_for_outputs", lambda *args: None)
    folder = Path(projects.create_project_folder("recovery-test"))
    (folder / "song.wav").write_text("original")
    return service, projects, folder, calls


@pytest.mark.parametrize("mode", ["safe_resume", "rerun_from_source"])
def test_recovery_executes_batches_and_completes(execution_context, mode):
    service, projects, folder, calls = execution_context
    with pytest.raises(RuntimeError, match="simulated"):
        service.process_separation("recovery-test", "song.wav", ["lead_backing"], Mock())
    job = projects.get_active_processing_job_snapshot()
    assert job["job"]["state"] == "awaiting_recovery"
    job_id = job["job"]["id"]
    completed_batch = job["batches"][0]
    completed_output = folder / "base_vocals.vocal.flac"
    completed_bytes = completed_output.read_bytes()
    if mode == "safe_resume":
        projects.update_processing_batch_state(job_id, 2, "interrupted",
            output_paths=["lead_vocals.vocal.flac", "backing_vocals.vocal.flac"])

    accepted = service.recover_processing_job(job_id, mode)
    assert accepted["job"]["state"] == "running"
    with pytest.raises(ValueError, match="already running"):
        service.recover_processing_job(job_id, mode)
    assert not (folder / "lead_vocals.vocal.flac").exists()
    service.execute_recovery(job_id, Mock())
    result = projects.get_processing_job_snapshot(job_id)
    assert result["job"]["state"] == "completed"
    assert [batch["state"] for batch in result["batches"]] == ["completed", "completed"]
    assert (folder / "lead_vocals.vocal.flac").is_file()
    assert not projects.is_processing_job_active(job_id)
    if mode == "safe_resume":
        assert calls == ["vocal_instrumental", "lead_backing", "lead_backing"]
        assert completed_output.read_bytes() == completed_bytes
        assert result["batches"][0] == completed_batch
    else:
        assert calls == ["vocal_instrumental", "lead_backing", "vocal_instrumental", "lead_backing"]


def test_missing_local_source_disables_rerun(execution_context):
    service, projects, folder, _ = execution_context
    with pytest.raises(RuntimeError):
        service.process_separation("recovery-test", "song.wav", ["lead_backing"], Mock())
    job_id = projects.get_active_processing_job_snapshot()["job"]["id"]
    (folder / "song.wav").unlink()
    decision = projects.get_recovery_decision(job_id)
    assert not decision["canRerunFromSource"]
    assert not decision["canSafeResume"]
    with pytest.raises(ValueError, match="source is missing"):
        service.recover_processing_job(job_id, "rerun_from_source")


def test_url_recovery_downloads_again_and_runs_saved_plan(execution_context):
    service, projects, folder, calls = execution_context
    (folder / "song.wav").unlink()
    repository = projects.processing_job_repository
    repository.create_job({"id": "url-job", "project_id": "recovery-test", "state": "awaiting_recovery",
        "source_type": "url", "source_name": "https://example.com/song"})
    projects.replace_processing_batches("url-job", [{"module_id": "vocal_instrumental", "batch_order": 1}])

    def download(url, handler, job_id, *, youtube_cookies=None):
        assert url == "https://example.com/song"
        target = Path(service.file_service.upload_folder) / "download.wav"
        target.write_text("downloaded original")
        return str(target), target.name, None, "Downloaded song"

    service.download_url = download
    service.recover_processing_job("url-job", "rerun_from_source")
    service.execute_recovery("url-job", Mock())
    assert calls == ["vocal_instrumental"]
    result = projects.get_processing_job_snapshot("url-job")
    assert result["job"]["state"] == "completed"
    assert result["job"]["download_state"] == "completed"
    assert (folder / "download.wav").exists()


def test_recovery_worker_failure_returns_to_recovery(execution_context):
    service, projects, _, _ = execution_context
    with pytest.raises(RuntimeError):
        service.process_separation("recovery-test", "song.wav", ["lead_backing"], Mock())
    job_id = projects.get_active_processing_job_snapshot()["job"]["id"]
    service.recover_processing_job(job_id, "rerun_from_source")
    service.processor.execute_module = Mock(side_effect=RuntimeError("still unavailable"))
    handler = Mock()
    service.execute_recovery(job_id, handler)
    assert projects.get_processing_job_snapshot(job_id)["job"]["state"] == "awaiting_recovery"
    assert not projects.is_processing_job_active(job_id)
    handler.send_error.assert_called_once_with("still unavailable")
    failures = [call for call in handler.publish_processing_updated.call_args_list
                if call.args[-1] == "awaiting_recovery"]
    assert len(failures) == 1
    assert "still unavailable" in projects.get_recovery_decision(job_id)["recoveryMessage"]


def test_url_without_saved_steps_does_not_offer_a_noop_rerun(execution_context):
    _, projects, _, _ = execution_context
    projects.processing_job_repository.create_job({
        "id": "old-url-job", "project_id": "recovery-test", "state": "awaiting_recovery",
        "source_type": "url", "source_name": "https://example.com/song",
    })
    decision = projects.get_recovery_decision("old-url-job")
    assert not decision["canRerunFromSource"]
    assert "No saved processing steps" in decision["recoveryMessage"]


def test_cleanup_paths_are_persisted_before_inference_can_be_interrupted(execution_context):
    service, projects, _, _ = execution_context

    def inspect_checkpoint(**kwargs):
        snapshot = projects.get_active_processing_job_snapshot()
        batch = snapshot["batches"][0]
        assert batch["state"] == "running"
        assert batch["cleanup_required"]
        assert batch["output_paths"] == ["base_vocals.vocal.flac", "base_instrumental.instrumental.flac"]
        assert projects.get_recovery_decision(snapshot["job"]["id"])["canSafeResume"] is True
        raise RuntimeError("stop after inspecting the durable checkpoint")

    service.processor.execute_module = inspect_checkpoint
    with pytest.raises(RuntimeError, match="durable checkpoint"):
        service.process_separation("recovery-test", "song.wav", ["vocal_instrumental"], Mock())
