from flask import Blueprint, jsonify, request
from services.container import audio_service, project_service, file_service, sse_manager, processing_admission
from services.SSEMessageHandler import SSEMessageHandler
from modules import MODULE_REGISTRY, validate_modules, get_modules_for_api
from services.SSEManager import useSSEManager
import json
import secrets
from urllib.parse import urlparse
from werkzeug.utils import secure_filename
import os
import threading
from functools import wraps
from uuid import uuid4
from datetime import datetime
from utils.sanitize import get_ascii_prefix, sanitize_filename
from AudioProcessor import SilentVocalTrack
from services.import_control import ImportCancelled, can_cancel, new_import, request_cancel
from services.youtube import BROWSERS, YouTubeVerificationRequired, direct_video_link, youtube_cookie_stream
from services.youtube_window import browser_executable


def is_valid_url(url: str) -> bool:
    """Validates that a URL has a valid HTTP/HTTPS scheme and netloc."""
    try:
        parsed = urlparse(url)
        return parsed.scheme in ('http', 'https') and bool(parsed.netloc)
    except Exception:
        return False

audio_bp = Blueprint('audio', __name__)

WORKFLOW_MAP = MODULE_REGISTRY


def _exclusive_processing(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        lease = processing_admission.acquire()
        if lease is None:
            return _get_active_job_conflict() or (jsonify({
                'error': 'Processing is already starting or finishing. Please retry shortly.',
                'code': 'job_already_active',
                'active_job': None,
            }), 409)
        try:
            return view(*args, processing_lease=lease, **kwargs)
        finally:
            lease.close()
    return wrapped


def _get_active_job_conflict():
    active_snapshot = project_service.get_active_processing_job_snapshot()
    if not active_snapshot:
        return None

    job = active_snapshot["job"]
    return jsonify({
        'error': 'job already active',
        'code': 'job_already_active',
        'active_job': active_snapshot,
        'job_id': job['id'],
        'project_id': job['project_id'],
    }), 409


def _separation_error(project_id, error):
    # Check ownership while this request still holds the processing lease.
    # A user can resume or discard the job before the client sees this response.
    payload = {"error": str(error), "project_id": project_id}
    snapshot = project_service.get_active_processing_job_snapshot()
    job = snapshot["job"] if snapshot else None
    if (job and job["project_id"] == project_id
            and job["state"] in {"awaiting_recovery", "interrupted", "recovering"}):
        payload["recovery_job_id"] = job["id"]
    return jsonify(payload), 500


@audio_bp.route('/modules', methods=['GET'])
def get_modules():
    return jsonify({'modules': get_modules_for_api()}), 200


@audio_bp.route('/active', methods=['GET'])
def get_active_processing():
    active_snapshot = project_service.get_active_processing_job_snapshot()
    download = getattr(audio_service, 'model_download', None)
    if (active_snapshot and download and active_snapshot['job']['state'] == 'running'
            and download['job_id'] == active_snapshot['job']['id']):
        active_snapshot = {**active_snapshot, 'model_download': download}
    if active_snapshot and can_cancel(active_snapshot['job']['project_id']):
        active_snapshot = {**active_snapshot, 'can_cancel': True}
    if active_snapshot and getattr(audio_service, "sign_in_job", None) == active_snapshot['job']['id']:
        active_snapshot = {**active_snapshot, "waiting_for_sign_in": True}
    return jsonify({'active_job': active_snapshot}), 200


@audio_bp.route('/processing/<job_id>/cancel', methods=['POST'])
def cancel_import(job_id):
    job = project_service.get_active_processing_job_snapshot()
    if (not job or job['job']['id'] != job_id or job['job']['state'] != 'running'
            or not request_cancel(job['job']['project_id'])):
        return jsonify(error='This separation is no longer cancellable.'), 409
    return jsonify(stopping=True), 202


@audio_bp.route('/processing/<job_id>/recover', methods=['POST'])
@_exclusive_processing
def recover_processing(job_id, processing_lease):
    data = request.get_json(silent=True) or {}
    recovery_mode = data.get("recoveryMode")
    if recovery_mode not in {"safe_resume", "rerun_from_source"}:
        return jsonify({'error': 'recoveryMode must be one of: safe_resume, rerun_from_source'}), 400

    try:
        snapshot = audio_service.recover_processing_job(job_id, recovery_mode)
        if not snapshot:
            return jsonify({'error': 'Processing job not found'}), 404

        project_id = snapshot["job"]["project_id"]
        sse_manager.create(project_id)
        handler = SSEMessageHandler(project_id, sse_manager)
        worker_lease = processing_lease.fork()

        def run_recovery():
            try:
                audio_service.execute_recovery(job_id, handler)
            finally:
                try:
                    sse_manager.close(project_id)
                finally:
                    worker_lease.close()

        try:
            threading.Thread(target=run_recovery, name=f"recovery-{job_id}", daemon=True).start()
        except Exception:
            try:
                project_service.update_processing_job_state(job_id, "awaiting_recovery")
                sse_manager.close(project_id)
            finally:
                worker_lease.close()
            raise

        sse_manager.publish(
            snapshot["job"]["project_id"],
            "processing_updated",
            {
                "job_id": snapshot["job"]["id"],
                "project_id": snapshot["job"]["project_id"],
                "state": snapshot["job"]["state"],
            },
        )
        return jsonify({
            **snapshot,
            "recovery": project_service.get_recovery_decision(job_id),
        }), 200
    except FileNotFoundError:
        return jsonify({'error': 'Processing job not found'}), 404
    except ValueError as exc:
        decision = project_service.get_recovery_decision(job_id)
        payload = {'error': str(exc)}
        if decision:
            payload["recovery"] = decision
        return jsonify(payload), 409


@audio_bp.route('/processing/<job_id>/discard', methods=['POST'])
@_exclusive_processing
def discard_processing(job_id, processing_lease):
    snapshot = project_service.get_processing_job_snapshot(job_id)
    if not snapshot:
        return jsonify({'error': 'Processing job not found'}), 404

    project_id = snapshot["job"]["project_id"]
    try:
        discarded = project_service.discard_recoverable_job(job_id)
    except ValueError as exc:
        return jsonify({'error': str(exc)}), 409
    if not discarded:
        return jsonify({'error': 'Processing job not found'}), 404

    sse_manager.publish(
        project_id,
        "processing_updated",
        {
            "job_id": job_id,
            "project_id": project_id,
            "state": "discarded",
        },
    )
    return jsonify({"discarded": True}), 200


@audio_bp.route('/processing/<job_id>/acknowledge', methods=['POST'])
def acknowledge_processing_completion(job_id):
    snapshot = project_service.acknowledge_processing_completion(job_id)
    if not snapshot:
        return jsonify({'error': 'Processing job not found'}), 404
    sse_manager.publish(
        snapshot["job"]["project_id"],
        "processing_updated",
        {
            "job_id": snapshot["job"]["id"],
            "project_id": snapshot["job"]["project_id"],
            "state": snapshot["job"]["state"],
        },
    )
    return jsonify(snapshot), 200

@audio_bp.route('/process', methods=['POST'])
@_exclusive_processing
def process_audio(processing_lease):
    active_job_conflict = _get_active_job_conflict()
    if active_job_conflict:
        return active_job_conflict

    if 'file' not in request.files:
        return jsonify({'error': 'No file part'}), 400

    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400

    modules_json = request.form.get('modules')
    if not modules_json:
        return jsonify({'error': 'modules field is required'}), 400

    temp_project_id = request.form.get('temp_project_id')
    if not temp_project_id:
        return jsonify({'error': 'temp_project_id field is required'}), 400

    try:
        modules_to_run = json.loads(modules_json)
    except json.JSONDecodeError:
        return jsonify({'error': 'modules must be valid JSON'}), 400

    invalid = validate_modules(modules_to_run)
    if invalid:
        return jsonify({'error': f'Invalid modules: {invalid}'}), 400

    with useSSEManager(sse_manager, temp_project_id) as (_sse_manager, state):
        sse_message_handler = SSEMessageHandler(temp_project_id, _sse_manager)

        filename = sanitize_filename(secure_filename(file.filename))
        original_display_name = os.path.splitext(file.filename)[0]
        original_display_name = request.form.get('name', '').strip()[:80] or original_display_name
        filename_no_ext = os.path.splitext(filename)[0]
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        project_id = f"{timestamp}_{get_ascii_prefix(filename_no_ext)}_{uuid4().hex[:12]}"

        output_folder = project_service.create_project_folder(project_id)
        original_path = os.path.join(output_folder, filename)
        file.save(original_path)

        state["job_id"] = project_id
        sse_message_handler.set_project_id(project_id)

        try:
            with new_import(project_id):
                result = audio_service.process_separation(project_id, filename, modules_to_run, sse_message_handler, display_name=original_display_name)
            return jsonify(result), 200
        except SilentVocalTrack as exc:
            return jsonify(error=str(exc), project_id=project_id, unavailable=True), 422
        except ImportCancelled as exc:
            project_service.discard_project(project_id)
            return jsonify(error=str(exc), cancelled=True), 409
        except Exception as e:
            import traceback
            traceback.print_exc()
            return _separation_error(project_id, e)

def _desktop_request():
    key = 'UNWEAVE_SESSION' if os.environ.get('ELECTRON_MODE') == '1' else 'UNWEAVE_DESKTOP_TOKEN'
    expected = os.environ.get(key, '')
    supplied = request.headers.get('X-Unweave-Desktop', '')
    return bool(expected) and supplied.isascii() and secrets.compare_digest(expected, supplied)


@audio_bp.route('/process-url', methods=['POST'])
@_exclusive_processing
def process_url(processing_lease):
    active_job_conflict = _get_active_job_conflict()
    if active_job_conflict:
        return active_job_conflict

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'A JSON object is required'}), 400
    url = data.get('url')
    modules_to_run = data.get('modules', [])
    temp_project_id = data.get('temp_project_id')

    if not url:
        return jsonify({'error': 'No URL provided'}), 400
    if not is_valid_url(url):
        return jsonify({'error': 'Invalid URL format. Must be http:// or https://'}), 400
    if not modules_to_run:
        return jsonify({'error': 'modules required'}), 400
    if not isinstance(modules_to_run, list) or not all(isinstance(module, str) for module in modules_to_run):
        return jsonify({'error': 'modules must be a list of module names'}), 400
    invalid = validate_modules(modules_to_run)
    if invalid:
        return jsonify({'error': f'Invalid modules: {invalid}'}), 400
    if not temp_project_id:
        return jsonify({'error': 'temp_project_id required'}), 400

    options = {}
    if 'youtube_browser' in data:
        if not _desktop_request():
            return jsonify(error="Open Unweave on your desktop to sign in."), 403
        browser = data['youtube_browser']
        video = direct_video_link(url)
        if not video or not isinstance(browser, str) or browser not in BROWSERS or 'youtube_cookies' in data:
            return jsonify(error="Choose one browser and a direct YouTube video link."), 400
        url = video
        options['youtube_browser'] = browser
    if 'youtube_cookies' in data:
        try:
            options['youtube_cookies'] = youtube_cookie_stream(url, data['youtube_cookies'])
        except ValueError as exc:
            return jsonify(error=str(exc), code=YouTubeVerificationRequired.code), 400

    project_id = None
    try:
        with useSSEManager(sse_manager, temp_project_id) as (_sse_manager, state):
            sse_message_handler = SSEMessageHandler(temp_project_id, _sse_manager)
            timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
            project_id = f"{timestamp}_{get_ascii_prefix(temp_project_id)}_{uuid4().hex[:12]}"
            state["job_id"] = project_id
            sse_message_handler.set_project_id(project_id)
            if isinstance(data.get('name'), str) and data['name'].strip():
                options['display_name'] = data['name'].strip()[:80]
            with new_import(project_id):
                result = audio_service.process_url(project_id, url, modules_to_run, sse_message_handler, **options)
            return jsonify(result), 200
    except YouTubeVerificationRequired as exc:
        browsers = []
        if _desktop_request() and direct_video_link(url):
            browsers = [key for key in BROWSERS if browser_executable(key)]
        return jsonify(error=str(exc), code=exc.code, project_id=project_id, youtube_browsers=browsers), 422
    except SilentVocalTrack as exc:
        return jsonify(error=str(exc), project_id=project_id, unavailable=True), 422
    except ImportCancelled as exc:
        project_service.discard_project(project_id)
        return jsonify(error=str(exc), cancelled=True), 409
    except Exception as e:
        import traceback
        traceback.print_exc()
        return _separation_error(project_id, e)

@audio_bp.route('/project/<project_id>/run-modules', methods=['POST'])
@_exclusive_processing
def run_additional_modules(project_id, processing_lease):
    active_job_conflict = _get_active_job_conflict()
    if active_job_conflict:
        return active_job_conflict

    data = request.json
    modules_to_run = data.get('modules', [])

    project_snapshot = project_service.get_sqlite_project_snapshot(project_id)
    if not project_snapshot:
        return jsonify({'error': 'Project not found'}), 404

    filename = project_snapshot['history'].get('original')
    if not filename:
        return jsonify({'error': 'Original file unknown'}), 500

    try:
        with useSSEManager(sse_manager, project_id) as (_sse_manager, state):
            sse_message_handler = SSEMessageHandler(project_id, _sse_manager)
            result = audio_service.process_separation(
                project_id, filename, modules_to_run, sse_message_handler, requested_by="separate_more"
            )
            return jsonify(result), 200
    except SilentVocalTrack as exc:
        return jsonify(error=str(exc), project_id=project_id, unavailable=True), 422
    except Exception as e:
        return _separation_error(project_id, e)

@audio_bp.route('/unify', methods=['POST'])
def unify_tracks():
    data = request.json
    project_id = data.get('id')
    track_names = data.get('tracks')

    try:
        new_track = audio_service.unify_tracks(project_id, track_names)
        return jsonify({'message': 'Unify successful', 'new_track': new_track}), 200
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
