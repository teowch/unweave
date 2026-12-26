// Guard both window close (including Alt+F4) and app.quit(). A cancelled
// close must leave the audio engine and the renderer's File objects alive.
function guardQueueClose(win, quit) {
    const contents = win.webContents;
    let busy = false;
    let requested = false;

    function reset() {
        busy = false;
        requested = false;
    }

    contents.on('render-process-gone', reset);
    contents.on('did-navigate', reset);
    contents.ipc.on('queue-busy', (event, value) => {
        if (event.senderFrame !== contents.mainFrame) return;
        if (value === true) busy = true;
        else reset();
    });
    win.on('close', event => {
        if (!busy) return;
        event.preventDefault();
        if (win.isMinimized()) win.restore();
        win.focus();
        requested = true;
        contents.send('queue-close-requested');
    });
    contents.ipc.on('queue-close-response', (event, confirmed) => {
        if (event.senderFrame !== contents.mainFrame || !requested) return;
        requested = false;
        if (confirmed !== true) return;
        busy = false;
        quit();
    });
}

module.exports = { guardQueueClose };
