// Python IDE 的结构化错误。code 用于界面区分失败阶段，details 仅供展示和诊断。
class PythonError extends Error {
    constructor (code, message, details) {
        super(message);
        this.name = 'PythonError';
        this.code = code;
        this.details = details || null;
    }
}

const ERROR_CODES = {
    PY_SYNTAX_ERROR: 'PY_SYNTAX_ERROR',
    ADAPTER_REGISTRY_NOT_CONFIGURED: 'ADAPTER_REGISTRY_NOT_CONFIGURED',
    ADAPTER_NETWORK_UNAVAILABLE: 'ADAPTER_NETWORK_UNAVAILABLE',
    ADAPTER_NOT_FOUND: 'ADAPTER_NOT_FOUND',
    ADAPTER_VERSION_INCOMPATIBLE: 'ADAPTER_VERSION_INCOMPATIBLE',
    ADAPTER_KIND_UNSUPPORTED: 'ADAPTER_KIND_UNSUPPORTED',
    PACKAGE_NOT_FOUND: 'PACKAGE_NOT_FOUND',
    PACKAGE_UNSUPPORTED: 'PACKAGE_UNSUPPORTED',
    DEPENDENCY_CONFLICT: 'DEPENDENCY_CONFLICT',
    SOURCE_REVISION_CONFLICT: 'SOURCE_REVISION_CONFLICT',
    PY_RUNTIME_ERROR: 'PY_RUNTIME_ERROR',
    STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
    STORAGE_QUOTA_EXCEEDED: 'STORAGE_QUOTA_EXCEEDED',
    INVALID_PYTHON_DOCUMENT: 'INVALID_PYTHON_DOCUMENT',
    DUPLICATE_FILE_NAME: 'DUPLICATE_FILE_NAME',
    TARGET_NOT_FOUND: 'TARGET_NOT_FOUND',
    INVALID_TARGET_OPERATION: 'INVALID_TARGET_OPERATION'
};

const asPythonError = (error, fallbackCode, fallbackMessage) => {
    if (error instanceof PythonError) return error;
    return new PythonError(
        (error && error.code) || fallbackCode || ERROR_CODES.PY_RUNTIME_ERROR,
        (error && error.message) || fallbackMessage || String(error)
    );
};

export {ERROR_CODES, PythonError, asPythonError};
