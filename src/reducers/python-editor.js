// Python 编辑器状态：源码 / 文件名 / 控制台 / 运行状态。
// 不依赖 Pyodide——没有 Worker 时 `status` 保持 idle，控制台只保留用户交互消息。
const SET_SOURCE = 'wnhchl/python-editor/SET_SOURCE';
const SET_FILE_NAME = 'wnhchl/python-editor/SET_FILE_NAME';
const APPEND_LINE = 'wnhchl/python-editor/APPEND_LINE';
const CLEAR_LINES = 'wnhchl/python-editor/CLEAR_LINES';
const SET_STATUS = 'wnhchl/python-editor/SET_STATUS';
const SET_ERROR_LINE = 'wnhchl/python-editor/SET_ERROR_LINE';
const RESET_FILE = 'wnhchl/python-editor/RESET_FILE';
const QUEUE_STDIN = 'wnhchl/python-editor/QUEUE_STDIN';
const DRAIN_STDIN = 'wnhchl/python-editor/DRAIN_STDIN';

const initialState = {
    source: '',
    fileName: 'main.py',
    lines: [],
    status: 'idle',
    errorLine: null,
    revision: 0,
    stdinQueue: []
};

const reducer = (state = initialState, action) => {
    switch (action.type) {
    case SET_SOURCE: {
        if (action.source === state.source) return state;
        return {
            ...state,
            source: action.source,
            revision: state.revision + 1,
            errorLine: null
        };
    }
    case SET_FILE_NAME:
        return {...state, fileName: action.fileName || 'main.py'};
    case APPEND_LINE: {
        const maxLines = 400;
        const lines = [...state.lines, action.line];
        if (lines.length > maxLines) lines.splice(0, lines.length - maxLines);
        return {...state, lines};
    }
    case CLEAR_LINES:
        return {...state, lines: []};
    case SET_STATUS:
        return {...state, status: action.status};
    case SET_ERROR_LINE:
        return {...state, errorLine: action.line};
    case RESET_FILE:
        return {
            ...initialState,
            source: action.source || '',
            fileName: action.fileName || 'main.py',
            stdinQueue: []
        };
    case QUEUE_STDIN: {
        if (action.line === null || typeof action.line === 'undefined') return state;
        const stdinQueue = [...state.stdinQueue, String(action.line)];
        // 最多保留 1000 行，防止内存泄漏
        if (stdinQueue.length > 1000) stdinQueue.splice(0, stdinQueue.length - 1000);
        return {...state, stdinQueue};
    }
    case DRAIN_STDIN: {
        if (state.stdinQueue.length === 0) return state;
        return {...state, stdinQueue: []};
    }
    default:
        return state;
    }
};

const setPythonSource = source => ({type: SET_SOURCE, source});
const setPythonFileName = fileName => ({type: SET_FILE_NAME, fileName});
const appendPythonLine = line => ({type: APPEND_LINE, line});
const clearPythonLines = () => ({type: CLEAR_LINES});
const setPythonStatus = status => ({type: SET_STATUS, status});
const setPythonErrorLine = line => ({type: SET_ERROR_LINE, line});
const resetPythonFile = (fileName, source) => ({
    type: RESET_FILE,
    fileName,
    source
});
const queuePythonStdin = line => ({type: QUEUE_STDIN, line});
const drainPythonStdin = () => ({type: DRAIN_STDIN});
const flushPythonStdin = () => (dispatch, getState) => {
    const pythonEditor = (getState() && getState().scratchGui &&
        getState().scratchGui.pythonEditor) || {};
    const queue = pythonEditor.stdinQueue || [];
    dispatch(drainPythonStdin());
    return queue;
};
const importPythonFile = (fileName, source) => dispatch => {
    dispatch(resetPythonFile(fileName, source));
    dispatch(appendPythonLine({
        kind: 'info',
        text: `已打开 ${fileName}`
    }));
};
const createPythonFile = fileName => dispatch => {
    const base = fileName || 'main';
    const safeBase = (typeof base === 'string' && base.replace) ?
        base.replace(/\.py$/i, '') : 'main';
    const safeBaseOrWnhchl = safeBase || 'Wnhchl';
    const content = [
        '# Wnhchl Python 示例',
        `# 新建于 ${new Date().toLocaleString()}`,
        '',
        'def greet(name):',
        '    return f"你好，{name}！"',
        '',
        `print(greet(${JSON.stringify(safeBaseOrWnhchl)}))`,
        ''
    ].join('\n');
    dispatch(resetPythonFile((fileName || `${base}.py`), content));
    dispatch(appendPythonLine({
        kind: 'info',
        text: `已创建 ${fileName || `${base}.py`}`
    }));
};

export {
    reducer as default,
    initialState as pythonEditorInitialState,
    setPythonSource,
    setPythonFileName,
    appendPythonLine,
    clearPythonLines,
    setPythonStatus,
    setPythonErrorLine,
    resetPythonFile,
    queuePythonStdin,
    drainPythonStdin,
    flushPythonStdin,
    importPythonFile,
    createPythonFile
};
