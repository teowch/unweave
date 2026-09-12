import threading


class ProcessingAdmission:
    """Reserve the desktop backend through request, worker, and SSE cleanup."""

    def __init__(self):
        self._lock = threading.Lock()
        self._current = None

    def acquire(self):
        with self._lock:
            if self._current is not None:
                return None
            self._current = _Reservation()
            return _Lease(self, self._current)


class _Reservation:
    def __init__(self):
        self.holders = 1


class _Lease:
    def __init__(self, admission, reservation):
        self._admission = admission
        self._reservation = reservation
        self._closed = False

    def fork(self):
        """Give an asynchronous worker its own share of the reservation."""
        with self._admission._lock:
            if self._closed:
                raise RuntimeError("Processing reservation is already closed")
            self._reservation.holders += 1
            return _Lease(self._admission, self._reservation)

    def close(self):
        with self._admission._lock:
            if self._closed:
                return
            self._closed = True
            self._reservation.holders -= 1
            if self._reservation.holders == 0:
                self._admission._current = None
