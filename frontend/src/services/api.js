import axios from 'axios';
import { isLocalEngine, readYouTubeCookies } from './youtube';

// ── Environment Detection ──
// In Electron: preload.js exposes window.electronAPI
// The packaged backend has a per-launch loopback address.
const isElectron = typeof window !== 'undefined' && window.electronAPI?.isElectron;
export { isElectron };

export const BASE = (isElectron && window.electronAPI.backendUrl) || import.meta.env.VITE_BACKEND_URL || 'http://127.0.0.1:5000';
export const API_BASE = `${BASE}/api`;
export const SSE_BASE = `${BASE}/api/sse`;

// Global Axios interceptor for centralized error handling
axios.interceptors.response.use(
    (response) => response,
    (error) => {
        // Extract error message from response
        const message = error.response?.data?.error
            || error.response?.data?.message
            || error.message
            || 'An unexpected error occurred';

        // Log all API errors for debugging
        console.error('[API Error]', {
            url: error.config?.url?.replace(BASE, ''),
            status: error.response?.status,
            message: message
        });

        // Network errors (no response)
        if (!error.response) {
            console.error('[API Error] Network error - server may be offline');
        }

        // Preserve original error structure but ensure message is accessible
        error.userMessage = message;
        return Promise.reject(error);
    }
);

/**
 * Get list of stems
 */
export const getStems = async () => {
    const response = await axios.get(`${API_BASE}/stems`);
    return response.data;
};

/**
 * Load all tracks
 */
export const loadAllTracks = async () => {
    const response = await axios.get(`${API_BASE}/load-all-tracks`);
    return response.data;
};

/**
 * Get available processing modules
 * @returns {Promise<Object>} Response data with modules list
 */
export const getModules = async () => {
    const response = await axios.get(`${API_BASE}/modules`);
    return response.data;
};

/**
 * Download a specific stem audio file as a blob
 * @param {string} trackId - The track ID
 * @param {string} stemName - The stem name/filename
 * @returns {Promise<Blob>} The audio file blob
 */
export const downloadStem = async (trackId, stemName) => {
    const response = await axios.get(`${API_BASE}/download/${trackId}/${stemName}`, {
        responseType: 'blob'
    });
    return response.data;
};

/**
 * Upload and process an audio file
 * @param {File} file - The audio file to process
 * @param {Array<string>} modules - Array of module IDs to run (required)
 * @param {string} temp_project_id - Temporary project ID for SSE tracking
 * @returns {Promise<Object>} Response data with track ID
 */
export const processFile = async (file, modules, temp_project_id, name) => {
    const formData = new FormData();
    formData.append('file', file);
    if (name) formData.append('name', name);
    formData.append('modules', JSON.stringify(modules));
    formData.append('temp_project_id', temp_project_id);
    const response = await axios.post(`${API_BASE}/process`, formData);
    return response.data;
};

/**
 * Process audio from a URL (e.g., YouTube)
 * @param {string} url - The URL to process audio from
 * @param {Array<string>} modules - Array of module IDs to run (required)
 * @param {string} temp_project_id - Unique ID for SSE tracking
 * @param {string} name - Optional song name
 * @param {File} [cookieFile] - User-selected YouTube export for this attempt only
 * @param {string} [browser] - Open a new sign-in window for this attempt only
 * @returns {Promise<Object>} Response data with track ID
 */
export const processUrl = async (url, modules, temp_project_id, name, cookieFile, browser) => {
    const data = { url, modules, temp_project_id, name };
    const token = isElectron && isLocalEngine(BASE) && window.electronAPI.desktopToken;
    const headers = token ? { 'X-Unweave-Desktop': token } : {};
    if (browser) data.youtube_browser = browser;
    if (cookieFile) data.youtube_cookies = await readYouTubeCookies(cookieFile, BASE);
    const response = await axios.post(`${API_BASE}/process-url`, data, { headers });
    return response.data;
};

/**
 * Get track history/library
 * @returns {Promise<Array>} Array of tracks
 */
export const getHistory = async () => {
    const response = await axios.get(`${API_BASE}/history`);
    return response.data;
};

export async function getCollections() {
    return (await axios.get(`${API_BASE}/collections`)).data;
}

export async function createCollection(name, songIds) {
    return (await axios.post(`${API_BASE}/collections`, { name, songIds })).data;
}

export async function reorderCollections(order) {
    await axios.patch(`${API_BASE}/collections`, { order });
}

export async function updateCollection(id, change) {
    return (await axios.patch(`${API_BASE}/collections/${encodeURIComponent(id)}`, change)).data;
}

export async function deleteCollection(id) {
    await axios.delete(`${API_BASE}/collections/${encodeURIComponent(id)}`);
}

/**
 * Unify selected stems into a single track
 * @param {string} trackId - The track ID
 * @param {Array<string>} stemNames - Array of stem names to unify
 * @returns {Promise<Object>} Response data
 */
export const unifyStems = async (trackId, stemNames) => {
    const response = await axios.post(`${API_BASE}/unify`, {
        id: trackId,
        tracks: stemNames
    });
    return response.data;
};

/**
 * Download all files for a track as a ZIP archive
 * @param {string} trackId - The track ID
 * @returns {Promise<Blob>} The ZIP file blob
 */
export const downloadZip = async (trackId) => {
    const response = await axios.get(`${API_BASE}/zip/${trackId}`, {
        responseType: 'blob'
    });
    return response.data;
};

/**
 * Download selected stems as a ZIP archive
 * @param {string} trackId - The track ID
 * @param {Array<string>} stemNames - Array of stem names to include
 * @returns {Promise<Blob>} The ZIP file blob
 */
export const downloadSelectedZip = async (trackId, stemNames) => {
    const response = await axios.post(`${API_BASE}/zip-selected`, {
        id: trackId,
        tracks: stemNames
    }, {
        responseType: 'blob'
    });
    return response.data;
};

/**
 * Delete a track
 * @param {string} trackId - The track ID
 * @returns {Promise<Object>} Response data
 */
export const deleteTrack = async (trackId) => {
    const response = await axios.delete(`${API_BASE}/delete/${trackId}`);
    return response.data;
};

export async function renameTrack(id, name) {
    return (await axios.patch(`${API_BASE}/project/${encodeURIComponent(id)}`, { name })).data;
}

export async function exportAudio(id, options) {
    return (await axios.post(`${API_BASE}/project/${encodeURIComponent(id)}/export`, options, { responseType: 'blob' })).data;
}




/**
 * Run additional modules on an existing project
 * @param {string} trackId - The track/project ID
 * @param {Array<string>} modules - Array of module IDs to run
 * @returns {Promise<Object>} Response with executed modules and updated stems
 */
export const runModules = async (trackId, modules) => {
    const response = await axios.post(`${API_BASE}/project/${trackId}/run-modules`, { modules });
    return response.data;
};

/**
 * Get project status including executed modules
 * @param {string} trackId - The track/project ID
 * @returns {Promise<Object>} Response with executed_modules and original_file
 */
export const getProjectStatus = async (trackId) => {
    const response = await axios.get(`${API_BASE}/project/${trackId}/status`);
    return response.data;
};

/**
 * Get the canonical project snapshot used by the editor.
 * @param {string} trackId - The track/project ID
 * @returns {Promise<Object>} Project snapshot with history and status data
 */
export const getProject = async (trackId) => {
    const response = await axios.get(`${API_BASE}/project/${trackId}`);
    const snapshot = response.data;
    const history = snapshot.history || {};
    const status = snapshot.status || {};

    return {
        ...history,
        files: snapshot.files || [],
        project: snapshot.project || null,
        state: snapshot.state || null,
        executed_modules: status.executed_modules || [],
        available_modules: status.available_modules || [],
        original_file: status.original_file || history.original || null,
    };
};

/**
 * Get the canonical active processing snapshot.
 * @returns {Promise<Object>} Backend payload with active_job
 */
export const getActiveJob = async () => {
    const response = await axios.get(`${API_BASE}/active`);
    return response.data;
};

/**
 * Acknowledge a finished processing snapshot so it stops appearing globally.
 * @param {string} jobId - Processing job ID
 * @returns {Promise<Object>} Response payload
 */
export const acknowledgeProcessing = async (jobId) => {
    const response = await axios.post(`${API_BASE}/processing/${jobId}/acknowledge`);
    return response.data;
};

/**
 * Recover interrupted processing using the selected backend recovery mode.
 * @param {string} jobId - Processing job ID
 * @param {'safe_resume'|'rerun_from_source'|'discard_only'} mode - Recovery path
 * @returns {Promise<Object>} Response payload
 */
export const recoverProcessing = async (jobId, mode) => {
    const response = await axios.post(`${API_BASE}/processing/${jobId}/recover`, { recoveryMode: mode });
    return response.data;
};

/**
 * Discard interrupted processing and delete the backing project.
 * @param {string} jobId - Processing job ID
 * @returns {Promise<Object>} Response payload
 */
export const discardProcessing = async (jobId) => {
    const response = await axios.post(`${API_BASE}/processing/${jobId}/discard`);
    return response.data;
};

export const cancelSeparation = jobId => axios.post(`${API_BASE}/processing/${encodeURIComponent(jobId)}/cancel`);

/**
 * Get system information for settings page
 * @returns {Promise<Object>} System info object
 */
export const getSystemInfo = async () => {
    const response = await axios.get(`${API_BASE}/settings/system-info`);
    return response.data;
};

/**
 * Get precomputed waveform peaks for a stem.
 * Returns stereo min/max peak data (~15 KB JSON) instead of
 * requiring the frontend to decode the full audio file.
 * Falls back to on-demand computation for older projects.
 *
 * @param {string} projectId - Project ID
 * @param {string} stemName  - Stem filename (e.g. 'vocals.flac')
 * @returns {Promise<Object>} { duration, sample_rate, channels, peaks: [[[min,max],...], ...] }
 */
export const getWaveform = async (projectId, stemName) => {
    const response = await axios.get(`${API_BASE}/waveform/${projectId}/${stemName}`);
    return response.data;
};

/**
 * Get the direct audio URL for a stem.
 * In Electron mode: returns a unweave:// protocol URL (streams from disk).
 * In web mode: returns null (caller should use downloadStem + blob URL instead).
 *
 * @param {string} projectId - Project ID
 * @param {string} stemName  - Stem filename (e.g. 'vocals.flac')
 * @returns {string|null} Direct audio URL or null
 */
export const getStemAudioUrl = (projectId, stemName) => {
    if (isElectron) {
        return `unweave://audio/${encodeURIComponent(projectId)}/${encodeURIComponent(stemName)}`;
    }
    return null;
};
