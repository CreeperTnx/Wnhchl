/* eslint-disable no-undef, camelcase, no-negated-condition */
// PythonRuntimeClient 单例：首次调用 ensureClient() 才真正实例化 Worker。
// 这样生产部署没有 Pyodide 包时 GUI 也能正常显示，只是运行按钮报初始化错误。
import PythonRuntimeClient from './python-runtime-client.js';
import VmBridge from './vm-bridge.js';

let client = null;

const buildWorkerFactory = () => {
    // webpack 独立入口会把 python-worker.js 放到 build/python-worker.js
    // publicPath auto 模式下 __webpack_public_path__ 已经是 build/ 根
    // 但 Worker 构造函数的 URL 需要显式字符串
    let workerUrl;
    if (typeof __webpack_public_path__ !== 'undefined') {
        workerUrl = `${__webpack_public_path__}python-worker.js`;
    } else {
        workerUrl = new URL('../python-worker.js', import.meta.url).href;
    }
    return () => new Worker(workerUrl, {type: 'classic'});
};

const resolveIndexUrl = () => {
    if (typeof __webpack_public_path__ !== 'undefined') {
        return `${__webpack_public_path__}static/pyodide/`;
    }
    return 'static/pyodide/';
};

const ensureClient = vm => {
    if (client) {
        if (vm && client.vmBridge && client.vmBridge.vm !== vm) {
            client.vmBridge = new VmBridge(vm);
        }
        return client;
    }
    const bridge = new VmBridge(vm);
    client = new PythonRuntimeClient({
        workerFactory: buildWorkerFactory(),
        indexUrl: resolveIndexUrl(),
        vmBridge: bridge
    });
    return client;
};

const getClient = () => client;

const destroyClient = () => {
    if (client) {
        client.destroy();
        client = null;
    }
};

export {ensureClient, getClient, destroyClient};
export default ensureClient;
