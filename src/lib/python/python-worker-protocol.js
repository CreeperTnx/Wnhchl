// Worker 消息均带 requestId；运行消息额外带 runId/sessionId，便于丢弃迟到结果。
const MESSAGE_TYPES = {
    INIT: 'init',
    PARSE: 'parse',
    RUN: 'run',
    INSTALL: 'install',
    READY: 'ready',
    PARSE_RESULT: 'parse-result',
    RUN_RESULT: 'run-result',
    INSTALL_RESULT: 'install-result',
    STDOUT: 'stdout',
    STDERR: 'stderr',
    BRIDGE_REQUEST: 'bridge-request',
    BRIDGE_RESPONSE: 'bridge-response',
    ERROR: 'error'
};

const MAX_OUTPUT_CHARACTERS = 1000000;
const MAX_EVENT_QUEUE = 64;

const normalizeIndexUrl = indexUrl => {
    const value = indexUrl || 'static/pyodide/';
    return value.endsWith('/') ? value : `${value}/`;
};

export {MESSAGE_TYPES, MAX_OUTPUT_CHARACTERS, MAX_EVENT_QUEUE, normalizeIndexUrl};
