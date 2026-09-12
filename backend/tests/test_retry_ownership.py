"""Force a retry into the gap between inner failure and outer cleanup."""

from unittest.mock import Mock

import pytest

from test_recovery_execution import execution_context, fake_download  # noqa: F401


def test_old_owner_cannot_release_new_attempt(execution_context):
    _, projects, _, _ = execution_context
    old = projects.mark_processing_job_active("job")
    assert projects.mark_processing_job_active("job") is old
    projects.clear_processing_job_active("job", old)
    new = projects.mark_processing_job_active("job")
    assert new is not old
    projects.clear_processing_job_active("job", old)
    assert projects.owns_processing_job("job", new)
    projects.clear_processing_job_active("job", new)
    assert not projects.is_processing_job_active("job")


@pytest.mark.parametrize("entrypoint", ["url", "recovery"])
def test_retry_survives_previous_nested_failure_cleanup(execution_context, monkeypatch, entrypoint):
    service, projects, _, _ = execution_context
    handler = Mock()
    if entrypoint == "recovery":
        with pytest.raises(RuntimeError, match="simulated"):
            service.process_separation("recovery-test", "song.wav", ["lead_backing"], handler)
        job_id = projects.get_active_processing_job_snapshot()["job"]["id"]
        service.recover_processing_job(job_id, "rerun_from_source")
        service.processor.execute_module = Mock(side_effect=RuntimeError("second attempt failed"))
    else:
        fake_download(service)

    clear = projects.clear_processing_job_active
    retried = {}

    def release_after_retry(job_id, owner=None):
        # Terminal state already released the old token. Before its inner finally
        # returns, another request accepts the retry and creates a fresh owner.
        if owner is not None and not retried:
            retried["accepted"] = service.recover_processing_job(job_id, "rerun_from_source")
            retried["owner"] = projects.get_processing_job_owner(job_id)
            retried["snapshot"] = projects.get_processing_job_snapshot(job_id)
            retried["job_id"] = job_id
        clear(job_id, owner)

    monkeypatch.setattr(projects, "clear_processing_job_active", release_after_retry)
    if entrypoint == "url":
        with pytest.raises(RuntimeError, match="simulated"):
            service.process_url("url-test", "https://example.com/song", ["lead_backing"], handler)
    else:
        service.execute_recovery(job_id, handler)

    assert retried
    assert projects.owns_processing_job(retried["job_id"], retried["owner"])
    assert projects.get_processing_job_snapshot(retried["job_id"]) == retried["snapshot"]
    assert projects.get_active_processing_job_snapshot()["job"]["state"] == "running"
