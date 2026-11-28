// worker-loader 3.x 与 TurboWarp 的 Webpack 4 兼容，产物使用应用 publicPath。
// eslint-disable-next-line import/default, import/no-unresolved
import PythonWorker from 'worker-loader!./python-worker.js';

const createPythonWorker = () => new PythonWorker();

export {createPythonWorker};
export default createPythonWorker;
