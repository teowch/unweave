"""Cooperative cancellation, limited to fresh imports owned by this process."""
from contextlib import contextmanager
from threading import Lock


class ImportCancelled(Exception):
    pass


_lock = Lock()
_imports = {}


@contextmanager
def new_import(project_id):
    with _lock:
        _imports[project_id] = False
    try:
        yield
    finally:
        with _lock:
            _imports.pop(project_id, None)


def can_cancel(project_id):
    with _lock:
        return project_id in _imports


def request_cancel(project_id):
    with _lock:
        if project_id not in _imports:
            return False
        _imports[project_id] = True
        return True


def checkpoint(project_id, *, finishing=False):
    with _lock:
        if _imports.get(project_id):
            raise ImportCancelled("Separation cancelled.")
        if finishing:
            _imports.pop(project_id, None)
