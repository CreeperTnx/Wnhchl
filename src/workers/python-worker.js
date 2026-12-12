/* eslint-env worker */
// Python Worker 独立入口：pyodide.js 初始化 + 执行 + wnhchl 桥接。
// wnhchl.* 指令直接映射到主线程 VmBridge handler（同名），支持 scratch motion/looks/sound/event/control/data/sensing 全集。

self.version = 'wnhchl-python-worker-2';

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
    const v = indexUrl || 'static/pyodide/';
    return v.endsWith('/') ? v : `${v}/`;
};

const ensureInitialized = indexUrl => {
    const normalized = normalizeIndexUrl(indexUrl);
    if (pyodide && loadedIndexUrl === normalized) return Promise.resolve(pyodide);
    if (initializing && loadedIndexUrl === normalized) return initializing;
    loadedIndexUrl = normalized;
    initializing = (async () => {
        if (typeof self.loadPyodide !== 'function') {
            self.importScripts(`${normalized}pyodide.js`);
        }
        if (typeof self.loadPyodide !== 'function') {
            throw new Error('本地 pyodide.js 未暴露 loadPyodide');
        }
        pyodide = await self.loadPyodide({
            indexURL: normalized, stdout: null, stderr: null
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
        self.postMessage({type, ...message, error: String(err)});
    }
};

const createOutputSender = (runId, channel) => {
    let pending = '';
    let timer = null;
    const flush = () => {
        timer = null;
        if (!pending || activeRunId !== runId) return;
        const text = pending; pending = '';
        post(channel, {runId, text});
    };
    return {
        write: text => {
            pending += String(text);
            if (!timer) timer = setTimeout(flush, 16);
        },
        flush: () => {
            if (timer) {
                clearTimeout(timer); flush();
            }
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
    pyodide.setStdin({stdin: () => (stdinIndex < stdinLines.length ? stdinLines[stdinIndex++] : null)});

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

        /* eslint-disable max-len */
        // NOTE: Below is a Python code string; JS max-len rule does not apply.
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

async def __wnhchl_request(operation, args, location=None):
    if location is None: location = {}
    response = __wnhchl_json.loads(await __wnhchlBridge(
        operation=operation, args=__wnhchl_json.dumps(args),
        location=__wnhchl_json.dumps(location)
    ))
    if not response.get('ok'):
        err = response.get('error', {})
        raise __WnhchlError(err.get('code','PY_RUNTIME_ERROR'), err.get('message','wnhchl 桥接失败'))
    return response.get('result')

# ============================================================
# wnhchl.sprite — 角色 Motion / Looks
# ============================================================
async def move(steps): return await __wnhchl_request('move', {'steps': float(steps)})
async def goToXY(x, y): return await __wnhchl_request('goToXY', {'x': float(x), 'y': float(y)})
async def turnRight(degrees): return await __wnhchl_request('turnRight', {'degrees': float(degrees)})
async def turnLeft(degrees): return await __wnhchl_request('turnLeft', {'degrees': float(degrees)})
async def pointInDirection(d): return await __wnhchl_request('pointInDirection', {'direction': float(d)})
async def changeX(dx): return await __wnhchl_request('changeX', {'dx': float(dx)})
async def setX(x): return await __wnhchl_request('setX', {'x': float(x)})
async def changeY(dy): return await __wnhchl_request('changeY', {'dy': float(dy)})
async def setY(y): return await __wnhchl_request('setY', {'y': float(y)})
async def bounceOnEdge(): return await __wnhchl_request('ifOnEdgeBounce', {})
async def setRotationStyle(style): return await __wnhchl_request('setRotationStyle', {'style': str(style)})

async def say(text): return await __wnhchl_request('say', {'text': str(text)})
async def sayFor(text, seconds=2): return await __wnhchl_request('sayAndWait', {'text': str(text), 'seconds': float(seconds)})
async def think(text): return await __wnhchl_request('think', {'text': str(text)})
async def thinkFor(text, seconds=2): return await __wnhchl_request('thinkAndWait', {'text': str(text), 'seconds': float(seconds)})
async def show(): return await __wnhchl_request('show', {})
async def hide(): return await __wnhchl_request('hide', {})
async def changeSize(change): return await __wnhchl_request('changeSize', {'change': float(change)})
async def setSize(size=100): return await __wnhchl_request('setSize', {'size': float(size)})
async def nextCostume(): return await __wnhchl_request('nextCostume', {})
async def switchCostume(costume): return await __wnhchl_request('switchCostume', {'costume': costume})
async def changeEffect(effect, change): return await __wnhchl_request('changeEffect', {'effect': str(effect), 'change': float(change)})
async def setEffect(effect, value): return await __wnhchl_request('setEffect', {'effect': str(effect), 'value': float(value)})
async def clearEffects(): return await __wnhchl_request('clearEffects', {})
async def goToFront(): return await __wnhchl_request('goToFrontBack', {'position':'front'})
async def goToBack(): return await __wnhchl_request('goToFrontBack', {'position':'back'})
async def goForwardLayers(n=1): return await __wnhchl_request('goForwardBackwardLayers', {'direction':'forward','num': float(n)})
async def goBackwardLayers(n=1): return await __wnhchl_request('goForwardBackwardLayers', {'direction':'backward','num': float(n)})

# 查询
async def getX(): return await __wnhchl_request('getX', {})
async def getY(): return await __wnhchl_request('getY', {})
async def getDirection(): return await __wnhchl_request('getDirection', {})
async def getSize(): return await __wnhchl_request('getSize', {})
async def getCostume(): return await __wnhchl_request('getCostume', {})
async def isVisible(): return await __wnhchl_request('getVisibility', {})

# ============================================================
# wnhchl.sound
# ============================================================
async def setVolume(volume): return await __wnhchl_request('setVolume', {'volume': float(volume)})
async def changeVolume(change): return await __wnhchl_request('changeVolume', {'change': float(change)})

# ============================================================
# wnhchl.data — 变量
# ============================================================
async def setVar(name, value): return await __wnhchl_request('setVariableTo', {'name': str(name), 'value': value})
async def changeVar(name, delta=1): return await __wnhchl_request('changeVariableBy', {'name': str(name), 'delta': float(delta)})
async def getVar(name): return await __wnhchl_request('getVariable', {'name': str(name)})

# ============================================================
# wnhchl.sensing — 只读查询（主线程统一处理，不需要 target 绑定）
# ============================================================
async def getMouseX(): return await __wnhchl_request('getMouseX', {})
async def getMouseY(): return await __wnhchl_request('getMouseY', {})
async def mouseDown(): return await __wnhchl_request('getMouseDown', {})
async def getTimer(): return await __wnhchl_request('getTimer', {})

# ============================================================
# wnhchl.control
# ============================================================
async def wait(seconds): return await __wnhchl_request('wait', {'seconds': float(seconds)})
async def stop(level='all'): return await __wnhchl_request('stop', {'level': str(level)})

# ============================================================
# wnhchl.event
# ============================================================
async def broadcast(message): return await __wnhchl_request('broadcast', {'message': str(message)})
async def broadcastAndWait(message): return await __wnhchl_request('broadcastAndWait', {'message': str(message)})

# ============================================================
# 事件装饰器
# ============================================================
def when_green_flag(function):
    function.__wnhchl_event__ = 'when_green_flag'
    return function

def when_key_pressed(key):
    def decorator(function):
        function.__wnhchl_event__ = ('when_key_pressed', key)
        return function
    return decorator

def when_receive(message):
    def decorator(function):
        function.__wnhchl_event__ = ('when_receive', message)
        return function
    return decorator

class __WnhchlEventQueue:
    def __init__(self):
        self.handlers = {}
        self.running = set()
    def register(self, key, function):
        self.handlers.setdefault(key, []).append(function)
    async def emit(self, key):
        for fn in list(self.handlers.get(key, [])):
            if fn in self.running: continue
            self.running.add(fn)
            try: await fn()
            finally: self.running.discard(fn)

__wnhchl_events = __WnhchlEventQueue()

# ============================================================
# 组装模块层级
# ============================================================
__wnhchl_module = __wnhchl_types.ModuleType('wnhchl')
__wnhchl_sprite = __wnhchl_types.ModuleType('wnhchl.sprite')
__wnhchl_sound = __wnhchl_types.ModuleType('wnhchl.sound')
__wnhchl_data = __wnhchl_types.ModuleType('wnhchl.data')
__wnhchl_sensing = __wnhchl_types.ModuleType('wnhchl.sensing')
__wnhchl_control = __wnhchl_types.ModuleType('wnhchl.control')
__wnhchl_event = __wnhchl_types.ModuleType('wnhchl.event')

# sprite — motion + looks 所有函数都挂进来
for __f in [move, goToXY, turnRight, turnLeft, pointInDirection, changeX, setX,
            changeY, setY, bounceOnEdge, setRotationStyle,
            say, sayFor, think, thinkFor, show, hide, changeSize, setSize,
            nextCostume, switchCostume, changeEffect, setEffect, clearEffects,
            goToFront, goToBack, goForwardLayers, goBackwardLayers,
            getX, getY, getDirection, getSize, getCostume, isVisible]:
    setattr(__wnhchl_sprite, __f.__name__, __f)

for __f in [setVolume, changeVolume]:
    setattr(__wnhchl_sound, __f.__name__, __f)

for __f in [setVar, changeVar, getVar]:
    setattr(__wnhchl_data, __f.__name__, __f)

for __f in [getMouseX, getMouseY, mouseDown, getTimer]:
    setattr(__wnhchl_sensing, __f.__name__, __f)

for __f in [wait, stop]:
    setattr(__wnhchl_control, __f.__name__, __f)

for __f in [broadcast, broadcastAndWait]:
    setattr(__wnhchl_event, __f.__name__, __f)

__wnhchl_module.sprite = __wnhchl_sprite
__wnhchl_module.sound = __wnhchl_sound
__wnhchl_module.data = __wnhchl_data
__wnhchl_module.sensing = __wnhchl_sensing
__wnhchl_module.control = __wnhchl_control
__wnhchl_module.event = __wnhchl_event
# 顶层常用函数直接导出（方便用户 import wnhchl; await wnhchl.move(10)）
__wnhchl_module.move = move
__wnhchl_module.goToXY = goToXY
__wnhchl_module.turnRight = turnRight
__wnhchl_module.turnLeft = turnLeft
__wnhchl_module.pointInDirection = pointInDirection
__wnhchl_module.say = say
__wnhchl_module.sayFor = sayFor
__wnhchl_module.think = think
__wnhchl_module.show = show
__wnhchl_module.hide = hide
__wnhchl_module.changeSize = changeSize
__wnhchl_module.setSize = setSize
__wnhchl_module.nextCostume = nextCostume
__wnhchl_module.switchCostume = switchCostume
__wnhchl_module.setVar = setVar
__wnhchl_module.changeVar = changeVar
__wnhchl_module.getVar = getVar
__wnhchl_module.broadcast = broadcast
__wnhchl_module.broadcastAndWait = broadcastAndWait
__wnhchl_module.wait = wait
__wnhchl_module.stop = stop
__wnhchl_module.when_green_flag = when_green_flag
__wnhchl_module.when_key_pressed = when_key_pressed
__wnhchl_module.when_receive = when_receive
__wnhchl_module.WnhchlError = __WnhchlError

__wnhchl_sys.modules['wnhchl'] = __wnhchl_module
__wnhchl_sys.modules['wnhchl.sprite'] = __wnhchl_sprite
__wnhchl_sys.modules['wnhchl.sound'] = __wnhchl_sound
__wnhchl_sys.modules['wnhchl.data'] = __wnhchl_data
__wnhchl_sys.modules['wnhchl.sensing'] = __wnhchl_sensing
__wnhchl_sys.modules['wnhchl.control'] = __wnhchl_control
__wnhchl_sys.modules['wnhchl.event'] = __wnhchl_event

async def __wnhchl_execute():
    filename = __wnhchl_file_name
    try:
        user_globals = {'__name__': '__main__', '__file__': filename}
        code = compile(__wnhchl_user_source, filename, 'exec')
        exec(code, user_globals, user_globals)
        for value in list(user_globals.values()):
            ev = getattr(value, '__wnhchl_event__', None)
            if ev and callable(value):
                if isinstance(ev, tuple):
                    __wnhchl_events.register(ev, value)
                else:
                    __wnhchl_events.register(ev, value)
        await __wnhchl_events.emit('when_green_flag')
        return {'ok': True}
    except SyntaxError as error:
        return {'ok': False, 'error': {
            'code': 'PY_SYNTAX_ERROR', 'message': error.msg,
            'type': 'SyntaxError',
            'traceback': __wnhchl_traceback.format_exc(),
            'lineno': error.lineno, 'col_offset': error.offset,
            'phase': 'syntax'
        }}
    except BaseException as error:
        frames = [f for f in __wnhchl_traceback.extract_tb(error.__traceback__)
                  if f.filename == filename]
        line = frames[-1].lineno if frames else None
        return {'ok': False, 'error': {
            'code': getattr(error, 'code', 'PY_RUNTIME_ERROR'),
            'message': str(error), 'type': type(error).__name__,
            'traceback': ''.join(__wnhchl_traceback.format_exception(
                type(error), error, error.__traceback__)),
            'lineno': line, 'col_offset': None, 'phase': 'runtime'
        }}

__wnhchl_json.dumps(await __wnhchl_execute())
        `, {globals});

        /* eslint-enable max-len */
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
