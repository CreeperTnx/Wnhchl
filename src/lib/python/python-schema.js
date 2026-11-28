import {ERROR_CODES, PythonError} from './python-errors.js';

const PYTHON_DOCUMENT_SCHEMA_VERSION = 1;
const PYTHON_BACKUP_FORMAT = 'wnhchl-python-document';
const PYTHON_BACKUP_VERSION = 1;
const PYTHON_BACKUP_EXTENSION = '.wnhchlpy.json';
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const invalidDocument = (message, details) => new PythonError(
    ERROR_CODES.INVALID_PYTHON_DOCUMENT,
    message,
    details
);

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const CONTROL_CHARACTER_PATTERN = /[\u0001-\u001f\u007f]/; // eslint-disable-line no-control-regex

const normalizeFileName = fileName => {
    if (typeof fileName !== 'string') {
        throw invalidDocument('Python 文件名必须是字符串');
    }
    let normalized = fileName.trim().normalize('NFC');
    if (!/\.py$/i.test(normalized)) normalized += '.py';
    normalized = normalized.replace(/\.py$/i, '.py');
    const baseName = normalized.slice(0, -3);
    if (
        !baseName || baseName === '.' || baseName === '..' ||
        normalized.length > 255 || /[/\\\0]/.test(normalized) ||
        CONTROL_CHARACTER_PATTERN.test(normalized) ||
        /\.py\.py$/i.test(normalized) || /[. ]$/.test(baseName)
    ) {
        throw invalidDocument('Python 文件名必须是非路径名称，并且只有一个 .py 后缀', {fileName});
    }
    return normalized;
};

const normalizeDate = (value, fieldName) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw invalidDocument(`${fieldName} 不是有效时间`, {fieldName, value});
    }
    return date.toISOString();
};

const createDocumentId = () => {
    if (typeof window.crypto === 'undefined') {
        throw invalidDocument('当前环境不支持 Web Crypto');
    }
    if (typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const sha256 = async text => {
    if (typeof text !== 'string') throw invalidDocument('只能计算文本的 SHA-256');
    if (
        typeof window.crypto === 'undefined' || !window.crypto.subtle ||
        typeof window.TextEncoder === 'undefined'
    ) {
        throw invalidDocument('当前环境不支持 Web Crypto SHA-256');
    }
    const data = new window.TextEncoder().encode(text);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

const cloneJson = (value, depth = 0) => {
    if (depth > 100) throw invalidDocument('blockProjection 嵌套过深');
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw invalidDocument('blockProjection 包含无效数字');
        return value;
    }
    if (Array.isArray(value)) return value.map(item => cloneJson(item, depth + 1));
    if (isObject(value)) {
        const clone = {};
        Object.keys(value).forEach(key => {
            clone[key] = cloneJson(value[key], depth + 1);
        });
        return clone;
    }
    throw invalidDocument('blockProjection 只能包含 JSON 数据');
};

const validateBlockProjection = projection => {
    if (!isObject(projection)) throw invalidDocument('blockProjection 必须是对象');
    const allowed = ['workspaceXml', 'baseRevision', 'baseSourceHash', 'adapterVersions', 'sourceMap'];
    if (Object.keys(projection).some(key => !allowed.includes(key))) {
        throw invalidDocument('blockProjection 包含未知字段');
    }
    if (typeof projection.workspaceXml !== 'string') {
        throw invalidDocument('blockProjection.workspaceXml 必须是字符串');
    }
    if (!Number.isSafeInteger(projection.baseRevision) || projection.baseRevision < 1) {
        throw invalidDocument('blockProjection.baseRevision 必须是正整数');
    }
    if (typeof projection.baseSourceHash !== 'string' || !HASH_PATTERN.test(projection.baseSourceHash)) {
        throw invalidDocument('blockProjection.baseSourceHash 无效');
    }
    if (!isObject(projection.adapterVersions)) {
        throw invalidDocument('blockProjection.adapterVersions 必须是对象');
    }
    Object.keys(projection.adapterVersions).forEach(id => {
        if (!id || typeof projection.adapterVersions[id] !== 'string' || !projection.adapterVersions[id]) {
            throw invalidDocument('blockProjection.adapterVersions 包含无效版本');
        }
    });
    if (!Array.isArray(projection.sourceMap) && !isObject(projection.sourceMap)) {
        throw invalidDocument('blockProjection.sourceMap 必须是对象或数组');
    }
    cloneJson(projection);
    return true;
};

const validateBaseDocument = document => {
    if (!isObject(document)) throw invalidDocument('PythonDocument 必须是对象');
    const allowed = [
        'id', 'fileName', 'source', 'revision', 'contentHash', 'schemaVersion',
        'createdAt', 'updatedAt', 'blockProjection'
    ];
    if (Object.keys(document).some(key => !allowed.includes(key))) {
        throw invalidDocument('PythonDocument 包含未知字段');
    }
    if (typeof document.id !== 'string' || !ID_PATTERN.test(document.id)) {
        throw invalidDocument('PythonDocument.id 无效');
    }
    normalizeFileName(document.fileName);
    if (document.fileName !== normalizeFileName(document.fileName)) {
        throw invalidDocument('PythonDocument.fileName 未规范化');
    }
    if (typeof document.source !== 'string') throw invalidDocument('PythonDocument.source 必须是字符串');
    if (!Number.isSafeInteger(document.revision) || document.revision < 1) {
        throw invalidDocument('PythonDocument.revision 必须是正整数');
    }
    if (typeof document.contentHash !== 'string' || !HASH_PATTERN.test(document.contentHash)) {
        throw invalidDocument('PythonDocument.contentHash 无效');
    }
    if (document.schemaVersion !== PYTHON_DOCUMENT_SCHEMA_VERSION) {
        throw invalidDocument('不支持的 PythonDocument schemaVersion', {
            expected: PYTHON_DOCUMENT_SCHEMA_VERSION,
            actual: document.schemaVersion
        });
    }
    normalizeDate(document.createdAt, 'createdAt');
    normalizeDate(document.updatedAt, 'updatedAt');
    return true;
};

const validatePythonDocument = async document => {
    validateBaseDocument(document);
    if (await sha256(document.source) !== document.contentHash) {
        throw invalidDocument('PythonDocument.source 与 contentHash 不匹配');
    }
    if (document.blockProjection !== void 0 && document.blockProjection !== null) {
        validateBlockProjection(document.blockProjection);
    }
    return true;
};

// 规范化只修复文档元数据；损坏的投影会被移除，不会导致 source 被丢弃。
const normalizePythonDocument = async document => {
    if (!isObject(document)) throw invalidDocument('PythonDocument 必须是对象');
    const normalized = {
        id: document.id,
        fileName: normalizeFileName(document.fileName),
        source: document.source,
        revision: document.revision,
        contentHash: '',
        schemaVersion: PYTHON_DOCUMENT_SCHEMA_VERSION,
        createdAt: normalizeDate(document.createdAt, 'createdAt'),
        updatedAt: normalizeDate(document.updatedAt, 'updatedAt')
    };
    if (typeof normalized.id !== 'string' || !ID_PATTERN.test(normalized.id)) {
        throw invalidDocument('PythonDocument.id 无效');
    }
    if (typeof normalized.source !== 'string') throw invalidDocument('PythonDocument.source 必须是字符串');
    if (!Number.isSafeInteger(normalized.revision) || normalized.revision < 1) {
        throw invalidDocument('PythonDocument.revision 必须是正整数');
    }
    if (document.schemaVersion !== PYTHON_DOCUMENT_SCHEMA_VERSION) {
        throw invalidDocument('不支持的 PythonDocument schemaVersion');
    }
    normalized.contentHash = await sha256(normalized.source);
    if (document.blockProjection !== void 0 && document.blockProjection !== null) {
        try {
            validateBlockProjection(document.blockProjection);
            normalized.blockProjection = cloneJson(document.blockProjection);
        } catch (error) {
            // 文本是权威数据，投影可以随时重新生成。
        }
    }
    return normalized;
};

const createPythonDocument = async options => {
    const input = typeof options === 'string' ? {fileName: options} : (options || {});
    const timestamp = normalizeDate(input.now || new Date(), 'now');
    const document = {
        id: input.id || createDocumentId(),
        fileName: normalizeFileName(input.fileName || input.name || 'untitled.py'),
        source: input.source === void 0 ? '' : input.source,
        revision: 1,
        contentHash: '',
        schemaVersion: PYTHON_DOCUMENT_SCHEMA_VERSION,
        createdAt: timestamp,
        updatedAt: timestamp
    };
    if (input.blockProjection) document.blockProjection = input.blockProjection;
    document.contentHash = await sha256(document.source);
    return normalizePythonDocument(document);
};

const getProjectionFreshness = (document, projection = document && document.blockProjection) => {
    if (!projection) return {fresh: false, reason: 'missing'};
    try {
        validateBlockProjection(projection);
    } catch (error) {
        return {fresh: false, reason: 'invalid'};
    }
    if (!document || !Number.isSafeInteger(document.revision) || !HASH_PATTERN.test(document.contentHash)) {
        return {fresh: false, reason: 'invalid-document'};
    }
    if (projection.baseRevision !== document.revision) {
        return {fresh: false, reason: 'revision-mismatch'};
    }
    if (projection.baseSourceHash !== document.contentHash) {
        return {fresh: false, reason: 'source-mismatch'};
    }
    return {fresh: true, reason: 'fresh'};
};

const isProjectionFresh = (document, projection) => getProjectionFreshness(document, projection).fresh;

const verifyProjectionFreshness = async (document, projection) => {
    const freshness = getProjectionFreshness(document, projection);
    if (!freshness.fresh) return freshness;
    if (await sha256(document.source) !== document.contentHash) {
        return {fresh: false, reason: 'source-hash-mismatch'};
    }
    return freshness;
};

const createPythonBackup = async document => {
    const withoutProjection = Object.assign({}, document);
    delete withoutProjection.blockProjection;
    await validatePythonDocument(withoutProjection);
    return {
        format: PYTHON_BACKUP_FORMAT,
        backupVersion: PYTHON_BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        document: await normalizePythonDocument(document)
    };
};

const serializePythonBackup = async document => JSON.stringify(await createPythonBackup(document), null, 2);

const exportPythonBackup = async document => {
    const json = await serializePythonBackup(document);
    if (typeof window.TextEncoder === 'undefined') {
        throw invalidDocument('当前环境不支持 UTF-8 TextEncoder');
    }
    return new window.TextEncoder().encode(json);
};

const decodeBackup = async input => {
    if (typeof input === 'string') return input;
    let bytes;
    if (input instanceof ArrayBuffer) {
        bytes = new Uint8Array(input);
    } else if (ArrayBuffer.isView(input)) {
        bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else if (input && typeof input.arrayBuffer === 'function') {
        bytes = new Uint8Array(await input.arrayBuffer());
    } else {
        throw invalidDocument('备份必须是 UTF-8 文本或字节数据');
    }
    try {
        return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    } catch (error) {
        throw invalidDocument('备份不是有效的 UTF-8 数据');
    }
};

const importPythonBackup = async input => {
    const text = await decodeBackup(input);
    let backup;
    try {
        backup = JSON.parse(text);
    } catch (error) {
        throw invalidDocument('备份不是有效的 JSON');
    }
    if (!isObject(backup) || backup.format !== PYTHON_BACKUP_FORMAT ||
        backup.backupVersion !== PYTHON_BACKUP_VERSION || !isObject(backup.document)) {
        throw invalidDocument('备份格式或版本不受支持');
    }
    if (Object.keys(backup).some(key => !['format', 'backupVersion', 'exportedAt', 'document'].includes(key))) {
        throw invalidDocument('备份包含未知字段');
    }
    normalizeDate(backup.exportedAt, 'exportedAt');

    // 先验证文本及其哈希，再单独处理投影，避免坏投影使整份备份不可用。
    const sourceDocument = Object.assign({}, backup.document);
    delete sourceDocument.blockProjection;
    await validatePythonDocument(sourceDocument);
    return normalizePythonDocument(backup.document);
};

const getPythonBackupFileName = fileName => `${normalizeFileName(fileName).slice(0, -3)}${PYTHON_BACKUP_EXTENSION}`;

export {
    PYTHON_DOCUMENT_SCHEMA_VERSION,
    PYTHON_BACKUP_FORMAT,
    PYTHON_BACKUP_VERSION,
    PYTHON_BACKUP_EXTENSION,
    sha256,
    normalizeFileName,
    createPythonDocument,
    normalizePythonDocument,
    validatePythonDocument,
    validateBlockProjection,
    getProjectionFreshness,
    isProjectionFresh,
    verifyProjectionFreshness,
    createPythonBackup,
    serializePythonBackup,
    exportPythonBackup,
    importPythonBackup,
    getPythonBackupFileName
};
