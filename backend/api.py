import os
import sys
import logging
import threading
from flask import Flask, jsonify
from flask_cors import CORS

from utils.ffmpeg_setup import ffmpeg_paths

ELECTRON_MODE = os.environ.get('ELECTRON_MODE') == '1'
if sys.platform == 'darwin':
    os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '1')

ffmpeg_bin, ffprobe_bin = ffmpeg_paths()
os.environ['PATH'] = os.path.dirname(ffmpeg_bin) + os.pathsep + os.environ.get('PATH', '')

# Setup Flask
app = Flask(__name__)

# CORS: Allow known frontend origins + Electron custom protocol
CORS(app, origins=['null', 'file://'] if ELECTRON_MODE else [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    f"http://localhost:{os.environ.get('FRONTEND_PORT', '5173')}",
    f"http://127.0.0.1:{os.environ.get('FRONTEND_PORT', '5173')}",
    'app://*',       # Electron file:// via custom scheme
    'unweave://*',   # Custom protocol
])

if ELECTRON_MODE:
    # Desktop renderers and EventSource use a new unguessable path on every launch.
    # Reject other callers before Flask, including preflight and multipart parsing.
    from werkzeug.middleware.dispatcher import DispatcherMiddleware
    from werkzeug.wrappers import Response
    prefix = '/' + os.environ['UNWEAVE_SESSION']
    app.wsgi_app = DispatcherMiddleware(Response(status=404), {prefix: app.wsgi_app})
    logging.getLogger('werkzeug').setLevel(logging.ERROR)

# ── Health endpoint for Electron sidecar ──
@app.route('/api/health')
def health():
    if ELECTRON_MODE:
        from services.container import audio_service
        return jsonify(status="ok", pid=os.getpid(), device=audio_service.processor.provider.lower())
    return jsonify({"status": "ok"})

# Import Routes
from routes.projects_routes import projects_bp
from routes.collections_routes import collections_bp
from routes.audio_routes import audio_bp
from routes.sse_routes import sse_bp
from routes.settings_routes import settings_bp

# Register Blueprints
app.register_blueprint(projects_bp, url_prefix='/api')
app.register_blueprint(collections_bp, url_prefix='/api')
app.register_blueprint(audio_bp, url_prefix='/api')
app.register_blueprint(sse_bp, url_prefix='/api')
app.register_blueprint(settings_bp, url_prefix='/api')

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    debug = not ELECTRON_MODE and os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'
    if ELECTRON_MODE:
        # The pipe closes even if Electron is terminated without before-quit.
        def watch_parent():
            sys.stdin.buffer.read()
            os._exit(0)
        threading.Thread(target=watch_parent, daemon=True).start()
    print(f"Starting API on port {port}... (debug={debug})")
    app.run(debug=debug, port=port)
