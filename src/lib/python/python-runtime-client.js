import {ERROR_CODES, PythonError, asPythonError} from './python-errors';
import {MAX_OUTPUT_CHARACTERS, MESSAGE_TYPES} from './python-worker-protocol';

const RESPONSE_TYPES = [
    MESSAGE_TYPES.READY,
    MESSAGE_TYPES.PARSE_RESULT,
    MESSAGE_TYPES.RUN_RESULT,
    MESSAGE_TYPES.INSTALL_RESULT
];

class PythonRuntimeClient {
    constructor (options) {
        this.workerFactory = options.workerFactory;
        this.indexUrl = options.indexUrl;
        this.vmBridge = options.vmBridge;
        this.worker = null;
        this.pending = new Map();
        this.initialization = null;
        this.requestCounter = 0;
        this.runCounter = 0;
        this.activeRun = null;
        this.handleMessage = this.handleMessage.bind(this);
        this.handleWorkerError = this.handleWorkerError.bind(this);
    }

    ensureWorker () {
        if (this.worker) return this.worker;
        if (!this.workerFactory) {
            throw new PythonError(ERROR_CODES.PY_RUNTIME_ERROR, '未配置 Python Worker');
        }
        const worker = this.workerFactory();
        worker.onmessage = this.handleMessage;
        worker.onerror = this.handleWorkerError;
        this.worker = worker;
        return worker;
    }

    ensureReady () {
        this.ensureWorker();
        if (!this.initialization) {
            this.initialization = this.request(MESSAGE_TYPES.INIT, {
                indexUrl: this.indexUrl
            }).catch(error => {
                this.initialization = null;
                throw new PythonError(
                    'PYODIDE_INITIALIZATION_ERROR',
                    `Pyodide 初始化失败：${error.message}`,
                    error.details
                );
            });
        }
        return this.initialization;
    }

    request (type, payload = {}) {
        const worker = this.ensureWorker();
        const requestId = `python:${++this.requestCounter}`;
        return new Promise((resolve, reject) => {
            this.pending.set(requestId, {resolve, reject, type, runId: payload.runId});
            worker.postMessage({type, requestId, ...payload});
        });
    }

    async parse (source) {
        await this.ensureReady();
        const result = await this.request(MESSAGE_TYPES.PARSE, {
            source,
            indexUrl: this.indexUrl
        });
        return result.result;
    }

    async run (options) {
        if (this.activeRun) this.stop();
        await this.ensureReady();
        const runId = `run:${++this.runCounter}`;
        const sessionId = `session:${runId}`;
        let targetId;
        try {
            targetId = this.vmBridge.startSession(sessionId, options.targetId);
        } catch (error) {
            throw asPythonError(error, ERROR_CODES.TARGET_NOT_FOUND);
        }
        const run = {
            runId,
            sessionId,
            targetId,
            outputCharacters: 0,
            truncationNotified: false,
            onStdout: options.onStdout || (() => {}),
            onStderr: options.onStderr || (() => {}),
            onStateChange: options.onStateChange || (() => {})
        };
        this.activeRun = run;
        run.onStateChange('running');
        try {
            const response = await this.request(MESSAGE_TYPES.RUN, {
                runId,
                sessionId,
                targetId,
                source: options.source,
                fileName: options.fileName,
                stdin: options.stdin || '',
                indexUrl: this.indexUrl
            });
            if (!response.result.ok) {
                const details = response.result.error;
                throw new PythonError(
                    details.code || ERROR_CODES.PY_RUNTIME_ERROR,
                    details.message,
                    details
                );
            }
            run.onStateChange('finished');
            return {runId};
        } finally {
            this.vmBridge.endSession(sessionId);
            if (this.activeRun === run) this.activeRun = null;
        }
    }

    async install (plan) {
        if (this.activeRun) {
            throw new PythonError(ERROR_CODES.PY_RUNTIME_ERROR, '请先停止当前 Python 运行');
        }
        await this.ensureReady();
        return this.request(MESSAGE_TYPES.INSTALL, {
            names: plan.names || [],
            wheelUrls: plan.wheelUrls || [],
            indexUrl: this.indexUrl
        });
    }

    appendOutput (run, channel, text) {
        if (this.activeRun !== run) return;
        const callback = channel === MESSAGE_TYPES.STDOUT ? run.onStdout : run.onStderr;
        const remaining = MAX_OUTPUT_CHARACTERS - run.outputCharacters;
        if (remaining > 0) {
            const visible = text.slice(0, remaining);
            run.outputCharacters += visible.length;
            callback(visible, {runId: run.runId, truncated: false});
        }
        if (run.outputCharacters >= MAX_OUTPUT_CHARACTERS && !run.truncationNotified) {
            run.truncationNotified = true;
            callback('\n[输出已截断]\n', {runId: run.runId, truncated: true});
        }
    }

    async handleBridgeRequest (message) {
        const run = this.activeRun;
        if (!run || run.runId !== message.runId || run.sessionId !== message.sessionId) return;
        let response;
        try {
            const result = await this.vmBridge.handleRequest(message);
            response = {ok: true, result};
        } catch (error) {
            response = {
                ok: false,
                error: {
                    code: error.code || ERROR_CODES.PY_RUNTIME_ERROR,
                    message: error.message || String(error)
                }
            };
        }
        if (this.worker && this.activeRun === run) {
            this.worker.postMessage({
                type: MESSAGE_TYPES.BRIDGE_RESPONSE,
                requestId: message.requestId,
                response
            });
        }
    }

    handleMessage (event) {
        const message = event.data || {};
        if (message.type === MESSAGE_TYPES.STDOUT || message.type === MESSAGE_TYPES.STDERR) {
            const run = this.activeRun;
            if (run && message.runId === run.runId) {
                this.appendOutput(run, message.type, String(message.text || ''));
            }
            return;
        }
        if (message.type === MESSAGE_TYPES.BRIDGE_REQUEST) {
            this.handleBridgeRequest(message);
            return;
        }
        const pending = this.pending.get(message.requestId);
        if (!pending) return;
        this.pending.delete(message.requestId);
        if (message.type === MESSAGE_TYPES.ERROR) {
            const details = message.error || {};
            pending.reject(new PythonError(
                details.code || ERROR_CODES.PY_RUNTIME_ERROR,
                details.message || 'Python Worker 执行失败',
                details
            ));
            return;
        }
        if (RESPONSE_TYPES.indexOf(message.type) !== -1) {
            pending.resolve(message);
        }
    }

    handleWorkerError (event) {
        const error = new PythonError(
            ERROR_CODES.PY_RUNTIME_ERROR,
            event.message || 'Python Worker 加载或执行失败'
        );
        this.rejectAll(error);
    }

    rejectAll (error) {
        const pending = Array.from(this.pending.values());
        this.pending.clear();
        pending.forEach(item => item.reject(error));
    }

    stop () {
        const run = this.activeRun;
        if (run) {
            this.vmBridge.endSession(run.sessionId);
            run.onStateChange('stopped');
            this.activeRun = null;
        }
        this.rejectAll(new PythonError('PYTHON_STOPPED', 'Python 运行已停止'));
        if (this.worker) {
            const worker = this.worker;
            this.worker = null;
            worker.onmessage = null;
            worker.onerror = null;
            worker.terminate();
        }
        this.initialization = null;
    }

    destroy () {
        this.stop();
        if (this.vmBridge) this.vmBridge.destroy();
    }
}

export {PythonRuntimeClient};
export default PythonRuntimeClient;
