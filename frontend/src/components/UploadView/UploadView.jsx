import React, { useEffect, useRef, useState } from 'react';
import { getModules, processFile, processUrl } from '../../services/api';
import { DEFAULT_PRESET, SEPARATION_PRESETS, resolveModules, toggleModuleSelection, validateAudioSource } from '../../services/moduleSelection';
import ProgressBar from '../common/ProgressBar';
import './UploadView.css';

const STEP_STATUS_MAP = {
    pending: 'idle',
    running: 'running',
    completed: 'complete',
    failed: 'error',
};

const UploadView = ({
    onUploadSuccess,
    activeJob,
    isInteractionLocked,
    processingRefreshError,
    onProcessingStarted,
    onProcessingReset
}) => {
    const [mode, setMode] = useState('file');
    const [file, setFile] = useState(null);
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);
    const [dragActive, setDragActive] = useState(false);
    const [modules, setModules] = useState([]);
    const [selectedModules, setSelectedModules] = useState(new Set());

    const [preset, setPreset] = useState(DEFAULT_PRESET);
    const [modulesLoading, setModulesLoading] = useState(true);
    const [modulesError, setModulesError] = useState(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const submittingRef = useRef(false);
    const controlsLocked = isInteractionLocked || isLoading;

    useEffect(() => {
        let cancelled = false;
        const fetchModules = async () => {
            try {
                const data = await getModules();
                if (cancelled) return;
                const available = Array.isArray(data.modules) ? data.modules : [];
                setModules(available);
                setSelectedModules(new Set(resolveModules([DEFAULT_PRESET], available) || []));
                setPreset(DEFAULT_PRESET);
                setModulesError(available.length ? null : 'No separation options are available. Retry loading them.');
            } catch {
                if (!cancelled) setModulesError('Could not load separation options. Check the backend connection and retry.');
            } finally {
                if (!cancelled) setModulesLoading(false);
            }
        };
        fetchModules();
        return () => { cancelled = true; };
    }, [loadAttempt]);

    const retryModules = () => {
        setModulesLoading(true);
        setModulesError(null);
        setLoadAttempt(attempt => attempt + 1);
    };

    const choosePreset = (id) => {
        const selection = resolveModules([id], modules);
        if (controlsLocked || !selection) return;
        setSelectedModules(new Set(selection));
        setPreset(id);
        setError(null);
    };

    const handleModuleToggle = (moduleId) => {
        if (controlsLocked) return;
        setPreset('custom');
        setSelectedModules(previous => new Set(toggleModuleSelection(previous, moduleId, modules)));
        setError(null);
    };

    const handleDrag = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (controlsLocked) return;
        if (event.type === 'dragenter' || event.type === 'dragover') {
            setDragActive(true);
        } else if (event.type === 'dragleave') {
            setDragActive(false);
        }
    };

    const handleDrop = (event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragActive(false);
        if (controlsLocked) return;
        if (event.dataTransfer.files && event.dataTransfer.files[0]) {
            setError(null);
            setFile(event.dataTransfer.files[0]);
            setMode('file');
        }
    };

    const handleUpload = async () => {
        if (controlsLocked || submittingRef.current || modulesLoading || modulesError) {
            return;
        }

        const sourceError = validateAudioSource(mode, file, url);
        if (sourceError) {
            setError(sourceError);
            return;
        }
        submittingRef.current = true;
        setIsLoading(true);
        setError(null);

        try {
            const modulesArray = resolveModules(selectedModules, modules);
            if (!modulesArray || modulesArray.length === 0) {
                setError('Please select at least one processing module');
                return;
            }

            const tempProjectId = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

            if (onProcessingStarted) {
                await onProcessingStarted(tempProjectId);
            }
            if (mode === 'file') {
                await processFile(file, modulesArray, tempProjectId);
            } else {
                await processUrl(url.trim(), modulesArray, tempProjectId);
            }

            if (onUploadSuccess) {
                await onUploadSuccess();
            }
        } catch (err) {
            if (err.response?.data?.error === 'job already active' && err.response?.data?.active_job) {
                setError(null);
                if (onProcessingStarted) {
                    await onProcessingStarted(err.response.data.active_job);
                }
                return;
            }

            setError(err.response?.data?.error || 'Error processing request');
            if (onProcessingReset) {
                onProcessingReset();
            }
        } finally {
            submittingRef.current = false;
            setIsLoading(false);
        }
    };

    const modulesByCategory = modules.reduce((accumulator, module) => {
        const category = module.category || 'Uncategorized';
        if (!accumulator[category]) accumulator[category] = [];
        accumulator[category].push(module);
        return accumulator;
    }, {});

    const renderModuleCheckbox = (module, level = 0) => {
        const isChecked = selectedModules.has(module.id);
        const children = modules.filter((item) => item.dependsOn === module.id);

        return (
            <div key={module.id} className={level === 0 ? 'module-sublist' : 'module-sublist-child'} style={{ marginLeft: `${level * 20}px` }}>
                <label className="module-checkbox">
                    <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={controlsLocked || !resolveModules([module.id], modules)}
                        onChange={() => handleModuleToggle(module.id)}
                    />
                    <span>{module.description}</span>
                </label>
                {children.map((child) => renderModuleCheckbox(child, level + 1))}
            </div>
        );
    };

    const visibleJob = activeJob || null;
    const visibleError = error || processingRefreshError;
    const orderedSteps = Array.isArray(visibleJob?.steps) ? visibleJob.steps : [];
    const isSnapshotMode = Boolean(visibleJob);
    const currentStepLabel = visibleJob?.currentStep?.label || 'Preparing';
    const currentStepProgress = visibleJob?.currentStep?.progress ?? visibleJob?.overallProgress ?? 0;

    return (
        <div className="upload-view fade-in">
            <div className="upload-card">
                {isSnapshotMode ? (
                    <>
                        <header className="processing-header">
                            <div className="processing-badge">{visibleJob.isFinished ? 'Finished' : 'Current Processing'}</div>
                            <h2>{`Processing ${visibleJob.projectName}`}</h2>
                            <p className="subtitle">Your completed steps are saved as separation progresses.</p>
                            <p className="processing-summary">{`${visibleJob.overallProgress}% overall`}</p>
                            <p className="processing-current-step">{`${currentStepLabel} - ${currentStepProgress}%`}</p>
                        </header>

                        <div className="progress-section">
                            <ProgressBar
                                label="Overall Progress"
                                percentage={visibleJob.overallProgress}
                                status={visibleJob.isFinished ? 'complete' : 'running'}
                            />

                            {orderedSteps.map((step) => (
                                <ProgressBar
                                    key={step.id}
                                    label={step.label}
                                    percentage={step.progress}
                                    status={STEP_STATUS_MAP[step.state] || 'idle'}
                                />
                            ))}
                        </div>
                    </>
                ) : (
                    <>
                        <header>
                            <h2>Add a song</h2>
                            <p className="subtitle">Separate a song to practise a part or use its stems in a remix.</p>
                            {isInteractionLocked ? <p className="subtitle">Resolve the interrupted recovery prompt before starting a new project.</p> : null}
                        </header>

                        <div className="input-area">
                            <div className="mode-switcher">
                                <button
                                    className={`switcher-btn ${mode === 'file' ? 'active' : ''}`}
                                    onClick={() => { setMode('file'); setError(null); }}
                                    disabled={controlsLocked}
                                >
                                    File Upload
                                </button>
                                <button
                                    className={`switcher-btn ${mode === 'url' ? 'active' : ''}`}
                                    onClick={() => { setMode('url'); setError(null); }}
                                    disabled={controlsLocked}
                                >
                                    Song URL
                                </button>
                            </div>

                            {mode === 'file' ? (
                                <div
                                    className={`drop-zone ${dragActive ? 'drag-active' : ''} ${file ? 'has-file' : ''}`}
                                    onDragEnter={handleDrag}
                                    onDragLeave={handleDrag}
                                    onDragOver={handleDrag}
                                    onDrop={handleDrop}
                                >
                                    <input
                                        type="file"
                                        accept=".mp3,.wav,.ogg,.flac"
                                        onChange={(event) => { setFile(event.target.files[0]); setError(null); }}
                                        disabled={controlsLocked}
                                        id="file-input"
                                        className="hidden-input"
                                        aria-label="Audio file"
                                        key={file?.name || 'file-input'}
                                    />
                                    <label htmlFor="file-input">
                                        {file ? (
                                            <div className="file-selected">
                                                <span className="icon">🎵</span>
                                                <span className="filename">{file.name}</span>
                                                <span className="change-text">Click to change</span>
                                            </div>
                                        ) : (
                                            <div className="placeholder">
                                                <span className="icon">📂</span>
                                                <p>Drag & Drop audio file here</p>
                                                <span className="sub">or click to browse</span>
                                            </div>
                                        )}
                                    </label>
                                </div>
                            ) : (
                                <div className="url-section">
                                    <input
                                        type="url"
                                        aria-label="Song URL"
                                        placeholder="Paste an audio or video URL..."
                                        value={url}
                                        onChange={(event) => { setUrl(event.target.value); setError(null); }}
                                        disabled={controlsLocked}
                                        className="styled-input"
                                    />
                                </div>
                            )}
                        </div>

                        <section className="processing-options" aria-label="Separation options" aria-busy={modulesLoading}>
                            <h3>What would you like to separate?</h3>
                            {modulesLoading ? <p role="status">Loading separation options...</p> : modulesError ? (
                                <div role="alert">
                                    <p>{modulesError}</p>
                                    <button className="btn btn-secondary" onClick={retryModules} disabled={controlsLocked}>Retry options</button>
                                </div>
                            ) : (
                                <>
                                    <div className="separation-presets">
                                        {SEPARATION_PRESETS.map(option => {
                                            const available = Boolean(resolveModules([option.id], modules));
                                            return (
                                                <button key={option.id} className="separation-preset"
                                                    aria-pressed={preset === option.id} aria-label={option.label}
                                                    disabled={controlsLocked || !available} onClick={() => choosePreset(option.id)}>
                                                    <strong>{option.label}{option.id === DEFAULT_PRESET ? <span className="preset-default">Default</span> : null}</strong>
                                                    <span>{option.description}</span>
                                                    {!available ? <span>Unavailable</span> : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <p className="selection-summary" role="status">
                                        {preset === 'custom' ? 'Custom selection' : SEPARATION_PRESETS.find(option => option.id === preset)?.label}
                                        {selectedModules.size
                                            ? (preset === 'custom' ? ` - ${selectedModules.size} modules selected` : ' - processed on your computer')
                                            : ' - Choose an available option to continue'}
                                    </p>
                                    <details className="advanced-separation">
                                        <summary>Advanced separation</summary>
                                        <p>Choose individual modules. Required steps are selected automatically. Choosing a preset replaces this selection.</p>
                                        <div className="modules-list">
                                            {Object.entries(modulesByCategory).map(([category, categoryModules]) => (
                                                <div key={category} className="module-category">
                                                    <h4 className="module-category-title">{category}</h4>
                                                    {categoryModules
                                                        .filter(module => !module.dependsOn || !modules.some(parent => parent.id === module.dependsOn))
                                                        .map(module => renderModuleCheckbox(module))}
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                </>
                            )}
                        </section>
                    </>
                )}

                {visibleError ? <div className="error-banner" role="alert">{visibleError}</div> : null}

                {!isSnapshotMode ? (
                    <div className="actions">
                        <button
                            onClick={handleUpload}
                            disabled={controlsLocked || modulesLoading || Boolean(modulesError) || !selectedModules.size || (mode === 'file' && !file) || (mode === 'url' && !url.trim())}
                            className="btn btn-primary btn-large"
                        >
                            {isLoading ? (
                                <>
                                    <div className="loader" />
                                    <span>Processing...</span>
                                </>
                            ) : (
                                <span>Process Track</span>
                            )}
                        </button>
                    </div>
                ) : null}
            </div>
        </div>
    );
};

export default UploadView;
