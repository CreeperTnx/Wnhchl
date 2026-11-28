/* eslint-env worker */
// Python Worker 独立入口：直接 import pyodide.js 初始化，接收主线程命令执行 Python。
// 注意：不通过 webpack 的 import worker-loader——pyodide.asm.wasm / stdlib.zip 需要和
// pyodide.js 放在同一目录下（indexURL 相对于 pyodide.js），所以我们让 worker 自己
// importScripts 同目录下的 pyodide.js，再调用 loadPyodide({indexURL})。

self.version = 'wnhchl-python-worker-1';

const pendingBridgeRequests = new Map();
let activeRunId = null;

const MESSAGE_TYPES = {
    INIT: 'init',
    RUN: 'run',
    STOP: 'stop',
    INSTALL: 'install',
    READY: 'ready',
    RUN_RESULT: 'run-result',
    INSTALL_RESULT: 'install-result',
    STDOUT: 'stdout',
    STDERR: 'stderr',
    BRIDGE_REQUEST: 'bridge-request',
    BRIDGE_RESPONSE: 'bridge-response',
    ERROR: 'error'
};

let pyodide = null;
let initializing = null;
let loadedIndexUrl = null;

const normalizeIndexUrl = indexUrl => {
    const value = indexUrl || 'static/pyodide/';
    return value.endsWith('/') ? value : `${value}/`;
};

const ensureInitialized = indexUrl => {
    const normalized = normalizeIndexUrl(indexUrl);
    if (pyodide && loadedIndexUrl === normalized) return Promise.resolve(pyodide);
    if (initializing && loadedIndexUrl === normalized) return initializing;
    loadedIndexUrl = normalized;
    initializing = (async () => {
        // pyodide.js 在 self / globalThis 上暴露 loadPyodide
        if (typeof self.loadPyodide !== 'function') {
            self.importScripts(`${normalized}pyodide.js`);
        }
        if (typeof self.loadPyodide !== 'function') {
            throw new Error('本地 pyodide.js 未暴露 loadPyodide');
        }
        pyodide = await self.loadPyodide({
            indexURL: normalized,
            stdout: null, // 我们在 runSource 时用 setStdout({batched}) 重新挂
            stderr: null
        });
        return pyodide;
    })().catch(error => {
        initializing = null;
        pyodide = null;
        throw error;
    });
    return initializing;
};

const post = (type, message = {}) => {
    try {
        self.postMessage({type, ...message});
    } catch (err) {
        // Transferable 序列化失败时降级
        self.postMessage({type, ...message, error: String(err)});
    }
};

const createOutputSender = (runId, channel) => {
    let pending = '';
    let timer = null;
    const flush = () => {
        timer = null;
        if (!pending || activeRunId !== runId) return;
        const text = pending;
        pending = '';
        post(channel, {runId, text});
    };
    return {
        write: text => {
            pending += String(text);
            if (!timer) timer = setTimeout(flush, 16);
        },
        flush: () => {
            if (timer) clearTimeout(timer);
            flush();
        }
    };
};

const serializeError = error => ({
    code: error.code || 'PY_RUNTIME_ERROR',
    message: error.message || String(error),
    type: error.type || error.name || 'Error',
    traceback: error.traceback || error.message || String(error),
    lineno: error.lineno || null,
    col_offset: error.col_offset || null
});

const bridgeRequest = (runId, request) => {
    const requestId = `${runId}:bridge:${Date.now()}:${Math.random().toString(36)
        .slice(2)}`;
    return new Promise(resolve => {
        pendingBridgeRequests.set(requestId, resolve);
        post(MESSAGE_TYPES.BRIDGE_REQUEST, {
            requestId,
            runId,
            sessionId: request.sessionId,
            targetId: request.targetId,
            operation: request.operation,
            args: request.args,
            location: request.location
        });
    }).then(response => JSON.stringify(response));
};

const runSource = async message => {
    await ensureInitialized(message.indexUrl);
    if (activeRunId !== null) {
        throw new Error('当前 Worker 已有运行中的 Python 会话');
    }
    activeRunId = message.runId;

    const stdout = createOutputSender(message.runId, MESSAGE_TYPES.STDOUT);
    const stderr = createOutputSender(message.runId, MESSAGE_TYPES.STDERR);
    pyodide.setStdout({batched: stdout.write});
    pyodide.setStderr({batched: stderr.write});

    const stdinLines = String(message.stdin || '').replace(/\r\n?/g, '\n')
        .split('\n');
    if (message.stdin && message.stdin.endsWith('\n')) stdinLines.pop();
    let stdinIndex = 0;
    pyodide.setStdin({
        stdin: () => (stdinIndex < stdinLines.length ? stdinLines[stdinIndex++] : null)
    });

    // 暴露给 Python 端的桥接函数：调用主线程 VM
    const bridgeWrapper = ({operation, args, location}) => bridgeRequest(message.runId, {
        sessionId: message.sessionId,
        targetId: message.targetId,
        operation,
        args,
        location
    });
    self.__wnhchlBridge = bridgeWrapper;

    const globals = pyodide.runPython('{}');
    try {
        globals.set('__wnhchl_user_source', message.source || '');
        globals.set('__wnhchl_file_name', message.fileName || 'main.py');

        const resultJson = await pyodide.runPythonAsync(`
import asyncio as __wnhchl_asyncio
import inspect as __wnhchl_inspect
import json as __wnhchl_json
import sys as __wnhchl_sys
import traceback as __wnhchl_traceback
import types as __wnhchl_types
from js import __wnhchlBridge

class __WnhchlError(RuntimeError):
    def __init__(self, code, message):
        self.code = code
        super().__init__(message)

async def __wnhchl_request(operation, args, location):
    response = __wnhchl_json.loads(await __wnhchlBridge(
        operation=operation, args=__wnhchl_json.dumps(args),
        location=__wnhchl_json.dumps(location)
    ))
    if not response.get('ok'):
        error = response.get('error', {})
        raise __WnhchlError(
            error.get('code', 'PY_RUNTIME_ERROR'),
            error.get('message', 'wnhchl 桥接失败')
        )
    return response.get('result')

async def __wnhchl_move(steps):
    return await __wnhchl_request('move', {'steps': float(steps)}, {})

async def __wnhchl_say(text):
    return await __wnhchl_request('say', {'text': str(text)}, {})

async def __wnhchl_wait(seconds):
    return await __wnhchl_request('wait', {'seconds': float(seconds)}, {})

def __wnhchl_when_green_flag(function):
    function.__wnhchl_event__ = 'when_green_flag'
    return function

class __WnhchlEventQueue:
    def __init__(self):
        self.handlers = {}
        self.running = set()
    def register(self, event, function):
        self.handlers.setdefault(event, []).append(function)
    async def emit(self, event):
        for function in list(self.handlers.get(event, [])):
            if function in self.running:
                continue
            self.running.add(function)
            try:
                await function()
            finally:
                self.running.remove(function)

__wnhchl_events = __WnhchlEventQueue()
__wnhchl_module = __wnhchl_types.ModuleType('wnhchl')
__wnhchl_sprite = __wnhchl_types.ModuleType('wnhchl.sprite')
__wnhchl_sprite.move = __wnhchl_move
__wnhchl_sprite.say = __wnhchl_say
__wnhchl_module.sprite = __wnhchl_sprite
__wnhchl_module.wait = __wnhchl_wait
__wnhchl_module.when_green_flag = __wnhchl_when_green_flag
__wnhchl_module.WnhchlError = __WnhchlError
__wnhchl_sys.modules['wnhchl'] = __wnhchl_module
__wnhchl_sys.modules['wnhchl.sprite'] = __wnhchl_sprite

async def __wnhchl_execute():
    filename = __wnhchl_file_name
    try:
        user_globals = {'__name__': '__main__', '__file__': filename}
        code = compile(__wnhchl_user_source, filename, 'exec')
        exec(code, user_globals, user_globals)
        for value in list(user_globals.values()):
            event = getattr(value, '__wnhchl_event__', None)
            if event and callable(value):
                __wnhchl_events.register(event, value)
        await __wnhchl_events.emit('when_green_flag')
        return {'ok': True}
    except SyntaxError as error:
        return {'ok': False, 'error': {
            'code': 'PY_SYNTAX_ERROR',
            'message': error.msg,
            'type': 'SyntaxError',
            'traceback': __wnhchl_traceback.format_exc(),
            'lineno': error.lineno,
            'col_offset': error.offset,
            'phase': 'syntax'
        }}
    except BaseException as error:
        frames = [frame for frame in __wnhchl_traceback.extract_tb(error.__traceback__)
                  if frame.filename == filename]
        line = frames[-1].lineno if frames else None
        return {'ok': False, 'error': {
            'code': getattr(error, 'code', 'PY_RUNTIME_ERROR'),
            'message': str(error),
            'type': type(error).__name__,
            'traceback': ''.join(__wnhchl_traceback.format_exception(
                type(error), error, error.__traceback__)),
            'lineno': line,
            'col_offset': None,
            'phase': 'runtime'
        }}

__wnhchl_json.dumps(await __wnhchl_execute())
        `, {globals});

        stdout.flush(); stderr.flush();
        return JSON.parse(resultJson);
    } finally {
        stdout.flush(); stderr.flush();
        if (globals.destroy) globals.destroy();
        delete self.__wnhchlBridge;
        // eslint-disable-next-line require-atomic-updates
        activeRunId = null;
    }
};

self.onmessage = async event => {
    const message = event.data || {};
    try {
        switch (message.type) {
        case MESSAGE_TYPES.INIT: {
            await ensureInitialized(message.indexUrl);
            post(MESSAGE_TYPES.READY, {
                requestId: message.requestId,
                version: pyodide.version,
                sysVersion: pyodide.runPython('import sys; sys.version')
            });
            break;
        }
        case MESSAGE_TYPES.RUN: {
            if (activeRunId !== null) {
                throw new Error('Python Worker 已在运行，先停止再执行新代码');
            }
            const result = await runSource(message);
            post(MESSAGE_TYPES.RUN_RESULT, {
                requestId: message.requestId,
                runId: message.runId,
                result
            });
            break;
        }
        case MESSAGE_TYPES.STOP: {
            // Worker 不支持真正中断（runPythonAsync 无法取消），
            // 主线程收到 STOP 后会 terminate 并重建，这里只置空 activeRunId。
            activeRunId = null;
            break;
        }
        case MESSAGE_TYPES.INSTALL: {
            await ensureInitialized(message.indexUrl);
            if (message.names && message.names.length) {
                await pyodide.loadPackage(message.names);
            }
            post(MESSAGE_TYPES.INSTALL_RESULT, {requestId: message.requestId});
            break;
        }
        case MESSAGE_TYPES.BRIDGE_RESPONSE: {
            const resolve = pendingBridgeRequests.get(message.requestId);
            if (resolve) {
                pendingBridgeRequests.delete(message.requestId);
                resolve(message.response);
            }
            break;
        }
        default:
            throw new Error(`未知 Python Worker 消息类型：${message.type}`);
        }
    } catch (error) {
        if (message.runId) {
            // eslint-disable-next-line require-atomic-updates
            activeRunId = null;
        }
        post(MESSAGE_TYPES.ERROR, {
            requestId: message.requestId,
            runId: message.runId,
            error: serializeError(error)
        });
    }
};

self.onerror = event => {
    post(MESSAGE_TYPES.ERROR, {
        requestId: 'worker-error',
        error: {code: 'WORKER_ERROR', message: String(event.message || event), type: 'WorkerError'}
    });
};
