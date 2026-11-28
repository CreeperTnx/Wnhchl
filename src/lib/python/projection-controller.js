// 全文件原子文本 ↔ 积木投影控制器。任何转换失败都保留 source。
import {ERROR_CODES, PythonError} from './python-errors';
import {getProjectionFreshness, sha256} from './python-schema';

const SOURCE_REVISION_CONFLICT = ERROR_CODES.SOURCE_REVISION_CONFLICT;

class ProjectionController {
    constructor (options = {}) {
        this.parseSource = options.parseSource;
        this.sourceToBlocks = options.sourceToBlocks;
        this.blocksToSource = options.blocksToSource;
        this.registryVersions = options.registryVersions || (() => ({}));
    }

    async sourceToProjection (document, expectedRevision) {
        if (document.revision !== expectedRevision) {
            throw new PythonError(
                SOURCE_REVISION_CONFLICT,
                '源码已被其他修改覆盖'
            );
        }
        const currentHash = await sha256(document.source);
        if (currentHash !== document.contentHash) {
            throw new PythonError(
                SOURCE_REVISION_CONFLICT,
                '源码哈希与文档不一致'
            );
        }
        let ast;
        try {
            ast = await this.parseSource(document.source);
        } catch (error) {
            throw new PythonError(
                ERROR_CODES.PY_SYNTAX_ERROR,
                `Python 语法错误：${error.message}`,
                error.details
            );
        }
        const result = this.sourceToBlocks(document.source, ast, document);
        if (!result || !result.workspaceXml) {
            throw new PythonError(
                ERROR_CODES.ADAPTER_NOT_FOUND,
                (result && result.reason) || '没有适配器可以转换该 Python 文件'
            );
        }
        const sourceMapEntries = Array.isArray(result.sourceMap) ?
            result.sourceMap :
            (result.sourceMap && result.sourceMap.toArray ?
                result.sourceMap.toArray() :
                []);
        return {
            workspaceXml: result.workspaceXml,
            sourceMap: sourceMapEntries,
            baseRevision: document.revision,
            baseSourceHash: currentHash,
            adapterVersions: this.registryVersions()
        };
    }

    projectionToSource (document, workspaceXml) {
        const freshness = getProjectionFreshness(document);
        if (!freshness.fresh) {
            throw new PythonError(
                SOURCE_REVISION_CONFLICT,
                `积木投影已过期：${freshness.reason}`
            );
        }
        const updated = this.blocksToSource(document, workspaceXml, document.blockProjection);
        if (typeof updated !== 'string') {
            throw new PythonError(
                ERROR_CODES.ADAPTER_KIND_UNSUPPORTED,
                '积木→源码转换返回了无效结果'
            );
        }
        return updated;
    }
}

export {ProjectionController, SOURCE_REVISION_CONFLICT};
export default ProjectionController;
