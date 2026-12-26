const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { guardQueueClose } = require('../electron/queue-close');

function windowFixture() {
    const win = new EventEmitter();
    const contents = win.webContents = new EventEmitter();
    const ipc = contents.ipc = new EventEmitter();
    const senderFrame = contents.mainFrame = {};
    const events = [];
    contents.send = channel => events.push(channel);
    win.isMinimized = () => false;
    win.focus = () => {};
    function close() {
        let prevented = false;
        win.emit('close', { preventDefault() { prevented = true; } });
        if (!prevented) events.push('closed');
    }
    guardQueueClose(win, () => {
        events.push('quit');
        close();
    });
    const busy = value => ipc.emit('queue-busy', { senderFrame }, value);
    const respond = value => ipc.emit('queue-close-response', { senderFrame }, value);
    return { close, busy, respond, events, contents };
}

test('closing while idle needs no confirmation', () => {
    const { close, events } = windowFixture();
    close();
    assert.deepEqual(events, ['closed']);
});

test('keep open protects the next close too, then explicit quit closes only once', () => {
    const { busy, close, respond, events } = windowFixture();
    busy(true);
    respond(true); // No close was requested yet.
    close();
    respond(false);
    respond(true); // The cancelled prompt no longer owns a close request.
    close();
    assert.deepEqual(events, ['queue-close-requested', 'queue-close-requested']);
    respond(true);
    respond(true);
    assert.deepEqual(events.slice(2), ['quit', 'closed']);
});

test('finishing the queue invalidates an open prompt and restores ordinary close', () => {
    const { busy, close, respond, events } = windowFixture();
    busy(true);
    close();
    busy(false);
    respond(true);
    close();
    assert.deepEqual(events, ['queue-close-requested', 'closed']);
});

test('a different frame cannot disable the guard or confirm quitting', () => {
    const { busy, close, contents, events } = windowFixture();
    busy(true);
    contents.ipc.emit('queue-busy', { senderFrame: {} }, false);
    close();
    contents.ipc.emit('queue-close-response', { senderFrame: {} }, true);
    assert.deepEqual(events, ['queue-close-requested']);
});

test('a lost renderer cannot trap the user in the app', () => {
    for (const event of ['render-process-gone', 'did-navigate']) {
        const { busy, close, contents, events } = windowFixture();
        busy(true);
        contents.emit(event);
        close();
        assert.deepEqual(events, ['closed']);
    }
});
