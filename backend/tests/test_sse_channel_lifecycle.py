from services.SSEManager import SSEManager
from services.SSEMessageHandler import SSEMessageHandler


def test_retry_replaces_closed_channel_without_an_old_consumer():
    manager = SSEManager()
    manager.create("job")
    manager.close("job")
    manager.create("job")
    manager.publish("job", "processing_updated", {"state": "running"})

    stream = manager.subscribe("job")
    assert '"state": "running"' in next(stream)
    manager.close("job")
    assert "event: done" in next(stream)


def test_late_old_consumer_cannot_remove_retry_channel():
    manager = SSEManager()
    manager.create("job")
    manager.publish("job", "processing_updated", {"state": "failed"})
    previous = manager.subscribe("job")
    assert '"state": "failed"' in next(previous)

    manager.close("job")
    manager.create("job")
    manager.publish("job", "processing_updated", {"state": "running"})
    assert "event: done" in next(previous)

    current = manager.subscribe("job")
    assert '"state": "running"' in next(current)
    manager.close("job")
    assert "event: done" in next(current)


def test_temp_channel_can_deliver_redirect_and_close_before_subscription():
    manager = SSEManager()
    manager.create("temporary")
    handler = SSEMessageHandler("temporary", manager)
    handler.set_project_id("project")
    handler.publish_processing_updated("job", "project", "running")

    temporary = manager.subscribe("temporary")
    assert '"new_id": "project"' in next(temporary)
    assert "event: done" in next(temporary)
    project = manager.subscribe("project")
    assert '"state": "running"' in next(project)
    manager.close("project")
    assert "event: done" in next(project)


def test_create_preserves_events_for_an_open_channel():
    manager = SSEManager()
    manager.create("job")
    manager.publish("job", "processing_updated", {"state": "running"})
    manager.create("job")
    stream = manager.subscribe("job")
    assert '"state": "running"' in next(stream)
    manager.close("job")
    manager.close("job")
    assert "event: done" in next(stream)
