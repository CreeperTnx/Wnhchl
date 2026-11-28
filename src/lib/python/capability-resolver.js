// 适配器能力查询：本地 static/python-adapters/index.json 与用户显式配置的 HTTPS registry。
// 仅接受声明式规则；拒绝可执行脚本、eval 或非 https:// URL。
import {ERROR_CODES, PythonError} from './python-errors';

const DEFAULT_LOCAL_REGISTRY_PATH = 'static/python-adapters/index.json';

const decodeBase64 = value => {
    try {
        return atob(value);
    } catch (error) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_VERSION_INCOMPATIBLE,
            `适配器完整性校验失败：${error.message}`
        );
    }
};

const verifyIntegrity = async (text, integrity) => {
    if (!integrity) return true;
    const match = /^sha256-([A-Za-z0-9+/=]+)$/.exec(integrity);
    if (!match) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_REGISTRY_NOT_CONFIGURED,
            `适配器 integrity 格式错误：${integrity}`
        );
    }
    const expectedHex = Array.from(decodeBase64(match[1]))
        .map(char => char.charCodeAt(0).toString(16)
            .padStart(2, '0'))
        .join('');
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const actualHex = Array.from(new Uint8Array(digest))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
    if (actualHex !== expectedHex) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_NETWORK_UNAVAILABLE,
            '适配器完整性校验失败'
        );
    }
    return true;
};

const loadRegistry = async url => {
    if (/^https?:\/\//.test(url) && !/^https:\/\//.test(url)) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_REGISTRY_NOT_CONFIGURED,
            `远程适配器注册表必须使用 https://：${url}`
        );
    }
    let response;
    try {
        response = await fetch(url);
    } catch (error) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_NETWORK_UNAVAILABLE,
            `无法访问适配器注册表：${error.message}`
        );
    }
    if (!response.ok) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_NETWORK_UNAVAILABLE,
            `适配器注册表请求失败：${response.status}`
        );
    }
    const text = await response.text();
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.adapters)) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_REGISTRY_NOT_CONFIGURED,
            '适配器注册表缺少 adapters 字段'
        );
    }
    if (data.integrity) await verifyIntegrity(text, data.integrity);
    return data.adapters;
};

const satisfies = (range, version) => {
    if (!range) return true;
    return range.split(',').every(fragment => {
        const [operator, value] = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(fragment.trim()).slice(1);
        const compare = (a, b) => {
            const pa = a.split('.').map(n => parseInt(n, 10) || 0);
            const pb = b.split('.').map(n => parseInt(n, 10) || 0);
            for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
                const diff = (pa[i] || 0) - (pb[i] || 0);
                if (diff !== 0) return diff;
            }
            return 0;
        };
        const diff = compare(version, value);
        switch (operator || '=') {
        case '>=': return diff >= 0;
        case '<=': return diff <= 0;
        case '>': return diff > 0;
        case '<': return diff < 0;
        default: return diff === 0;
        }
    });
};

const matchAdapter = (adapter, query, runtime) => {
    if (!adapter || !Array.isArray(adapter.capabilities)) return false;
    if (adapter.runtimes && Array.isArray(adapter.runtimes) &&
        adapter.runtimes.indexOf(runtime) === -1) return false;
    if (adapter.pythonVersionRange && !satisfies(adapter.pythonVersionRange, query.pythonVersion)) {
        return false;
    }
    if (adapter.pyodideVersionRange &&
        !satisfies(adapter.pyodideVersionRange, query.pyodideVersion)) {
        return false;
    }
    if (adapter.dependencies &&
        !adapter.dependencies.every(dep => query.dependencies && query.dependencies.indexOf(dep) !== -1)) {
        return false;
    }
    return adapter.capabilities.some(cap =>
        cap.shape === query.astShape && cap.callSignature === query.callSignature);
};

let defaultFetch = null;
if (typeof fetch !== 'undefined') defaultFetch = fetch;

class CapabilityResolver {
    constructor (options = {}) {
        this.fetchImpl = options.fetch || defaultFetch;
        this.registryUrl = options.registryUrl;
        this.localUrl = options.localRegistryUrl || DEFAULT_LOCAL_REGISTRY_PATH;
    }

    async findAdapter (query, runtime = 'wnhchl') {
        const sources = [];
        if (this.fetchImpl) sources.push(this.localUrl);
        if (this.registryUrl) sources.push(this.registryUrl);
        if (!sources.length) {
            throw new PythonError(
                ERROR_CODES.ADAPTER_REGISTRY_NOT_CONFIGURED,
                '没有可用的适配器注册表'
            );
        }
        const errors = [];
        for (const source of sources) {
            try {
                const adapters = await loadRegistry(source);
                const match = adapters.find(adapter => matchAdapter(adapter, query, runtime));
                if (match) return match;
            } catch (error) {
                errors.push({source, message: error.message});
            }
        }
        const allUnavailable = errors.length === sources.length &&
            errors.some(item => /网络|fetch|失败|network/i.test(item.message));
        if (allUnavailable) {
            throw new PythonError(
                ERROR_CODES.ADAPTER_NETWORK_UNAVAILABLE,
                '所有适配器注册表均不可用'
            );
        }
        throw new PythonError(
            ERROR_CODES.ADAPTER_NOT_FOUND,
            `未找到 AST 形状 ${query.astShape} 的适配器`,
            {query, attempts: errors}
        );
    }
}

export {CapabilityResolver, satisfies, DEFAULT_LOCAL_REGISTRY_PATH};
export default CapabilityResolver;
