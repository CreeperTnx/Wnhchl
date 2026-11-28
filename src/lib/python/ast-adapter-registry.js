// 内置 AST 适配器注册表：稳定 id + semver + 形状/调用签名匹配。
import {PythonError} from './python-errors';

class AdapterRegistry {
    constructor () {
        this.adapters = new Map();
    }

    register (adapter) {
        if (!adapter || !adapter.id || !adapter.version || !Array.isArray(adapter.shapes)) {
            throw new PythonError(
                'ADAPTER_KIND_UNSUPPORTED',
                '适配器缺少 id / version / shapes'
            );
        }
        const existing = this.adapters.get(adapter.id);
        if (existing) {
            throw new PythonError(
                'ADAPTER_KIND_UNSUPPORTED',
                `适配器已注册：${adapter.id}`
            );
        }
        this.adapters.set(adapter.id, adapter);
    }

    find (astNode, callSignature) {
        for (const adapter of this.adapters.values()) {
            const matches = adapter.shapes.some(shape =>
                shape === astNode.type || shape === astNode);
            if (!matches) continue;
            if (!callSignature || !adapter.callSignatures ||
                adapter.callSignatures.indexOf(callSignature) !== -1) {
                return adapter;
            }
        }
        return null;
    }

    versions () {
        const versions = {};
        for (const [id, adapter] of this.adapters.entries()) {
            versions[id] = adapter.version;
        }
        return versions;
    }
}

const defaultRegistry = new AdapterRegistry();

const builtinExpressions = {
    id: 'builtin-expressions',
    version: '1.0.0',
    shapes: [
        'Num', 'Str', 'NameConstant', 'Constant', 'BinOp', 'UnaryOp',
        'BoolOp', 'Compare', 'Call', 'Name', 'List', 'Tuple'
    ],
    callSignatures: [
        'print', 'input', 'int', 'float', 'str', 'bool', 'len', 'range',
        'list.append', 'list.index', 'list.pop', 'list.insert', 'list.remove'
    ]
};

const builtinStatements = {
    id: 'builtin-statements',
    version: '1.0.0',
    shapes: [
        'Assign', 'AugAssign', 'If', 'For', 'While', 'Return', 'Expr',
        'Pass', 'Break', 'Continue', 'FunctionDef', 'Import', 'ImportFrom'
    ]
};

const wnhchlAdapters = {
    id: 'wnhchl-directives',
    version: '1.0.0',
    shapes: ['AsyncFunctionDef', 'Await', 'Call', 'Attribute'],
    callSignatures: [
        'wnhchl.sprite.move',
        'wnhchl.sprite.say',
        'wnhchl.wait'
    ],
    decorators: ['wnhchl.when_green_flag']
};

defaultRegistry.register(builtinExpressions);
defaultRegistry.register(builtinStatements);
defaultRegistry.register(wnhchlAdapters);

export {AdapterRegistry, defaultRegistry};
export default defaultRegistry;
