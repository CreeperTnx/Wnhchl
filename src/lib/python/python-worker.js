import {MESSAGE_TYPES, MAX_EVENT_QUEUE, normalizeIndexUrl} from './python-worker-protocol';

let pyodide = null;
let initialization = null;
let loadedIndexUrl = null;
let activeRunId = null;
const pendingBridgeRequests = new Map();

const post = (type, message = {}) => self.postMessage({type, ...message});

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

const ensureInitialized = indexUrl => {
    const normalized = normalizeIndexUrl(indexUrl);
    if (pyodide && loadedIndexUrl === normalized) return Promise.resolve(pyodide);
    if (initialization && loadedIndexUrl === normalized) return initialization;
    loadedIndexUrl = normalized;
    initialization = (async () => {
        if (typeof self.loadPyodide !== 'function') {
            self.importScripts(`${normalized}pyodide.js`);
        }
        if (typeof self.loadPyodide !== 'function') {
            throw new Error('本地 pyodide.js 未提供 loadPyodide');
        }
        pyodide = await self.loadPyodide({indexURL: normalized});
        return pyodide;
    })().catch(error => {
        initialization = null;
        pyodide = null;
        throw error;
    });
    return initialization;
};

const serializeError = error => ({
    code: error.code || 'PY_RUNTIME_ERROR',
    message: error.message || String(error),
    type: error.type || error.name || 'Error',
    traceback: error.traceback || error.message || String(error),
    lineno: error.lineno || null,
    col_offset: error.col_offset || null,
    end_lineno: error.end_lineno || null,
    end_col_offset: error.end_col_offset || null,
    phase: error.phase || 'runtime'
});

const parseSource = source => {
    pyodide.globals.set('__wnhchl_parse_source', source);
    try {
        const json = pyodide.runPython(`
import ast as __wnhchl_ast
import base64 as __wnhchl_base64
import json as __wnhchl_json

def __wnhchl_encode_value(value, path):
    if isinstance(value, __wnhchl_ast.AST):
        result = {
            'type': value.__class__.__name__,
            'path': path,
            'fields': {}
        }
        for field in value._fields:
            child = getattr(value, field, None)
            result['fields'][field] = __wnhchl_encode_value(
                child, path + '.' + field
            )
            if isinstance(child, (str, int, float, bool)) or child is None:
                result[field] = child
        for location in ('lineno', 'col_offset', 'end_lineno', 'end_col_offset'):
            if hasattr(value, location):
                result[location] = getattr(value, location)
        return result
    if isinstance(value, list):
        return [
            __wnhchl_encode_value(item, path + '[' + str(index) + ']')
            for index, item in enumerate(value)
        ]
    if isinstance(value, bytes):
        return {
            '__python_type__': 'bytes',
            'base64': __wnhchl_base64.b64encode(value).decode('ascii')
        }
    if value is Ellipsis:
        return {'__python_type__': 'ellipsis'}
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return {'__python_type__': type(value).__name__, 'repr': repr(value)}

def __wnhchl_parse(source):
    try:
        tree = __wnhchl_ast.parse(source, filename='<python>', type_comments=True)
        return __wnhchl_json.dumps({
            'ast': __wnhchl_encode_value(tree, '$'),
            'pythonVersion': __wnhchl_ast.sys.version if hasattr(__wnhchl_ast, 'sys') else None
        })
    except SyntaxError as error:
        return __wnhchl_json.dumps({'error': {
            'code': 'PY_SYNTAX_ERROR',
            'message': error.msg,
            'type': 'SyntaxError',
            'lineno': error.lineno,
            'col_offset': error.offset,
            'end_lineno': error.end_lineno,
            'end_col_offset': error.end_offset,
            'phase': 'syntax'
        }})

__wnhchl_parse(__wnhchl_parse_source)
        `);
        return JSON.parse(json);
    } finally {
        pyodide.globals.delete('__wnhchl_parse_source');
    }
};

const bridgeRequest = (runId, sessionId, targetId, operation, argsJson, locationJson) => {
    const randomId = Math.random().toString(36)
        .slice(2);
    const requestId = `${runId}:bridge:${Date.now()}:${randomId}`;
    return new Promise(resolve => {
        pendingBridgeRequests.set(requestId, resolve);
        post(MESSAGE_TYPES.BRIDGE_REQUEST, {
            requestId,
            runId,
            sessionId,
            targetId,
            operation,
            args: JSON.parse(argsJson),
            location: JSON.parse(locationJson)
        });
    }).then(response => JSON.stringify(response));
};

const installPackages = async message => {
    await ensureInitialized(message.indexUrl);
    if (message.names && message.names.length) {
        await pyodide.loadPackage(message.names);
    }
    if (message.wheelUrls && message.wheelUrls.length) {
        pyodide.globals.set('__wnhchl_wheel_urls', pyodide.toPy(message.wheelUrls));
        try {
            await pyodide.runPythonAsync(`
import micropip as __wnhchl_micropip
await __wnhchl_micropip.install(list(__wnhchl_wheel_urls))
            `);
        } finally {
            pyodide.globals.delete('__wnhchl_wheel_urls');
        }
    }
};

const runSource = async message => {
    await ensureInitialized(message.indexUrl);
    if (activeRunId !== null) throw new Error('当前 Worker 已有运行中的 Python 会话');
    const {runId, sessionId, targetId, source, fileName = 'main.py'} = message;
    activeRunId = runId;
    const stdout = createOutputSender(runId, MESSAGE_TYPES.STDOUT);
    const stderr = createOutputSender(runId, MESSAGE_TYPES.STDERR);
    const stdinText = String(message.stdin || '').replace(/\r\n?/g, '\n');
    const stdinLines = stdinText ? stdinText.split('\n') : [];
    if (stdinText.endsWith('\n')) stdinLines.pop();
    let stdinIndex = 0;
    pyodide.setStdout({batched: stdout.write});
    pyodide.setStderr({batched: stderr.write});
    pyodide.setStdin({
        stdin: () => {
            if (stdinIndex >= stdinLines.length) return null;
            return stdinLines[stdinIndex++];
        }
    });
    self.__wnhchlRequest = bridgeRequest.bind(null, runId, sessionId, targetId);

    const globals = pyodide.runPython('{}');
    try {
        globals.set('__wnhchl_user_source', source);
        globals.set('__wnhchl_file_name', fileName);
        globals.set('__wnhchl_max_event_queue', MAX_EVENT_QUEUE);
        const resultJson = await pyodide.runPythonAsync(`
import asyncio as __wnhchl_asyncio
import inspect as __wnhchl_inspect
import json as __wnhchl_json
import sys as __wnhchl_sys
import traceback as __wnhchl_traceback
import types as __wnhchl_types
from js import __wnhchlRequest

class __WnhchlError(RuntimeError):
    def __init__(self, code, message):
        self.code = code
        super().__init__(message)

def __wnhchl_location():
    frame = __wnhchl_inspect.currentframe()
    caller = frame.f_back.f_back
    return {'line': caller.f_lineno, 'file': caller.f_code.co_filename}

async def __wnhchl_request(operation, args, location):
    response = __wnhchl_json.loads(await __wnhchlRequest(
        operation, __wnhchl_json.dumps(args), __wnhchl_json.dumps(location)
    ))
    if not response.get('ok'):
        error = response.get('error', {})
        raise __WnhchlError(error.get('code', 'PY_RUNTIME_ERROR'),
                            error.get('message', 'wnhchl 桥接失败'))
    return response.get('result')

async def __wnhchl_move(steps):
    return await __wnhchl_request('move', {'steps': float(steps)}, __wnhchl_location())

async def __wnhchl_say(text):
    return await __wnhchl_request('say', {'text': str(text)}, __wnhchl_location())

async def __wnhchl_wait(seconds):
    return await __wnhchl_request('wait', {'seconds': float(seconds)}, __wnhchl_location())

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
        queue = list(self.handlers.get(event, []))
        if len(queue) > __wnhchl_max_event_queue:
            raise RuntimeError('wnhchl 事件队列溢出（最多 64 个待处理事件）')
        for function in queue:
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
        # 顶层注册全部完成后事件才 armed。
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
            'end_lineno': error.end_lineno,
            'end_col_offset': error.end_offset,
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
        const result = JSON.parse(resultJson);
        stdout.flush();
        stderr.flush();
        return result;
    } finally {
        stdout.flush();
        stderr.flush();
        if (globals.destroy) globals.destroy();
        delete self.__wnhchlRequest;
        // Worker 同一时间仅允许一个 runId，不存在并发赋值。
        // eslint-disable-next-line require-atomic-updates
        activeRunId = null;
    }
};

self.onmessage = async event => {
    const message = event.data || {};
    const {requestId} = message;
    try {
        switch (message.type) {
        case MESSAGE_TYPES.INIT:
            await ensureInitialized(message.indexUrl);
            post(MESSAGE_TYPES.READY, {requestId, version: pyodide.version});
            break;
        case MESSAGE_TYPES.PARSE: {
            await ensureInitialized(message.indexUrl);
            const result = parseSource(message.source);
            post(MESSAGE_TYPES.PARSE_RESULT, {requestId, result});
            break;
        }
        case MESSAGE_TYPES.RUN: {
            const result = await runSource(message);
            post(MESSAGE_TYPES.RUN_RESULT, {requestId, runId: message.runId, result});
            break;
        }
        case MESSAGE_TYPES.INSTALL:
            await installPackages(message);
            post(MESSAGE_TYPES.INSTALL_RESULT, {requestId});
            break;
        case MESSAGE_TYPES.BRIDGE_RESPONSE: {
            const resolve = pendingBridgeRequests.get(requestId);
            if (resolve) {
                pendingBridgeRequests.delete(requestId);
                resolve(message.response);
            }
            break;
        }
        default:
            throw new Error(`未知 Python Worker 消息：${message.type}`);
        }
    } catch (error) {
        if (message.runId) activeRunId = null;
        post(MESSAGE_TYPES.ERROR, {
            requestId,
            runId: message.runId,
            error: serializeError(error)
        });
    }
};
