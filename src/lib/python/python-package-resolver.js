// 包兼容检查：返回候选 wheel 与需要用户确认的安装计划，不自动安装。
import {ERROR_CODES, PythonError} from './python-errors';

let defaultFetch = null;
if (typeof fetch !== 'undefined') defaultFetch = fetch;
const PYPI_JSON_PREFIX = 'https://pypi.org/pypi';
const pyodideCompatibilityTags = ['cp311', 'py311', 'py3', 'none', 'any'];

const isPyodideCompatible = filename => {
    if (!filename.endsWith('.whl')) return false;
    const parts = filename.slice(0, -4).split('-');
    if (parts.length < 5) return false;
    const platformTag = parts[parts.length - 1];
    if (platformTag === 'any') return true;
    const implTag = parts[parts.length - 2];
    return pyodideCompatibilityTags.indexOf(implTag) !== -1;
};

class PythonPackageResolver {
    constructor (options = {}) {
        this.fetchImpl = options.fetch || defaultFetch;
        this.pyodideVersion = options.pyodideVersion;
        this.lockedPackages = options.lockedPackages || [];
    }

    async resolve (packageName, requestedVersion) {
        if (!this.fetchImpl) {
            throw new PythonError(
                ERROR_CODES.PACKAGE_NOT_FOUND,
                '当前环境不支持网络请求，无法查询 PyPI'
            );
        }
        const response = await this.fetchImpl(
            `${PYPI_JSON_PREFIX}/${encodeURIComponent(packageName)}/json`
        );
        if (!response.ok) {
            if (response.status === 404) {
                throw new PythonError(
                    ERROR_CODES.PACKAGE_NOT_FOUND,
                    `PyPI 未找到包：${packageName}`
                );
            }
            throw new PythonError(
                ERROR_CODES.PACKAGE_NOT_FOUND,
                `PyPI 查询失败：${response.status}`
            );
        }
        const data = await response.json();
        const releases = data.releases || {};
        const availableVersions = Object.keys(releases);
        const version = requestedVersion ||
            (data.info && data.info.version) ||
            availableVersions[availableVersions.length - 1];
        if (!releases[version]) {
            throw new PythonError(
                ERROR_CODES.PACKAGE_NOT_FOUND,
                `PyPI 版本不存在：${packageName}==${version}`
            );
        }
        const wheels = releases[version].filter(item => isPyodideCompatible(item.filename));
        if (!wheels.length) {
            throw new PythonError(
                ERROR_CODES.PACKAGE_UNSUPPORTED,
                `包 ${packageName}==${version} 没有可在 Pyodide 中运行的 wheel；sdist、ctypes 或原生 CPython 扩展不能自动兼容`
            );
        }
        const bestWheel = wheels.slice().sort((a, b) =>
            String(a.python_version || '').localeCompare(String(b.python_version || ''))
        )[0];
        return {
            packageName,
            version,
            wheelUrl: bestWheel.url,
            fileName: bestWheel.filename,
            candidates: wheels.map(item => item.filename),
            requiresPython: (data.info && data.info.requires_python) || null
        };
    }

    resolveLocked (packageName) {
        const hit = this.lockedPackages.find(item => item.name === packageName);
        if (!hit) return null;
        return {
            packageName,
            version: hit.version,
            prebuilt: true,
            fileName: hit.fileName,
            wheelUrl: hit.fileName ?
                `https://cdn.jsdelivr.net/pyodide/v${this.pyodideVersion}/full/${hit.fileName}` :
                null
        };
    }

    async buildInstallPlan (packageName, requestedVersion) {
        const locked = this.resolveLocked(packageName);
        if (locked) {
            return {prebuilt: true, packages: [locked.packageName]};
        }
        const candidate = await this.resolve(packageName, requestedVersion);
        return {
            prebuilt: false,
            packages: [],
            wheelUrls: [candidate.wheelUrl],
            summary: `准备安装 ${candidate.packageName}==${candidate.version}` +
                `（wheel: ${candidate.fileName}），需要用户确认后才能注入 Pyodide 运行时。`
        };
    }
}

export {PythonPackageResolver};
export default PythonPackageResolver;
