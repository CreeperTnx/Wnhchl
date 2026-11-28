// Python 文件独立 IndexedDB 存储，不破坏旧 SB3 localStorage。
import {ERROR_CODES, PythonError} from './python-errors';
import {
    createPythonDocument,
    normalizeFileName,
    sha256
} from './python-schema';

const DB_NAME = 'wnhchl-python';
const DB_VERSION = 1;
const FILES_STORE = 'files';
const METADATA_STORE = 'metadata';

const openDatabase = () => new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
        reject(new PythonError(ERROR_CODES.STORAGE_UNAVAILABLE, '当前环境不支持 IndexedDB'));
        return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(new PythonError(
        ERROR_CODES.STORAGE_UNAVAILABLE,
        `IndexedDB 打开失败：${request.error && request.error.message}`
    ));
    request.onupgradeneeded = event => {
        const database = event.target.result;
        if (!database.objectStoreNames.contains(FILES_STORE)) {
            database.createObjectStore(FILES_STORE, {keyPath: 'id'});
        }
        if (!database.objectStoreNames.contains(METADATA_STORE)) {
            database.createObjectStore(METADATA_STORE, {keyPath: 'key'});
        }
    };
    request.onsuccess = event => resolve(event.target.result);
});

const runTransaction = (database, storeName, mode, handler) => new Promise((resolve, reject) => {
    const transaction = database.transaction([storeName], mode);
    const store = transaction.objectStore(storeName);
    let result;
    try {
        result = handler(store);
    } catch (error) {
        transaction.abort();
        reject(error);
        return;
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => {
        const err = ((transaction.error && transaction.error.message) ||
            'IndexedDB 事务失败');
        let code = ERROR_CODES.STORAGE_UNAVAILABLE;
        if (err.indexOf('quota') !== -1) code = ERROR_CODES.STORAGE_QUOTA_EXCEEDED;
        reject(new PythonError(code, err));
    };
});

const databasePromise = openDatabase().catch(error => error);
const getDatabase = async () => {
    const db = await databasePromise;
    if (db instanceof PythonError) throw db;
    return db;
};

const setActiveFileId = async id => {
    const db = await getDatabase();
    await runTransaction(db, METADATA_STORE, 'readwrite', store =>
        store.put({key: 'activeFileId', value: id})
    );
    return id;
};

const getActiveFileId = async () => {
    const db = await getDatabase();
    const result = await runTransaction(db, METADATA_STORE, 'readonly', store =>
        store.get('activeFileId'));
    return result ? result.value : null;
};

const listFiles = async () => {
    const db = await getDatabase();
    return runTransaction(db, FILES_STORE, 'readonly', store => store.getAll());
};

const openFile = async id => {
    const db = await getDatabase();
    const records = await runTransaction(db, FILES_STORE, 'readonly', store => store.get(id));
    if (!records) {
        throw new PythonError(ERROR_CODES.INVALID_PYTHON_DOCUMENT, `找不到 Python 文件：${id}`);
    }
    return records;
};

const createFile = async options => {
    const db = await getDatabase();
    const normalizedName = normalizeFileName(options.fileName || options.name || 'untitled.py');
    const all = await runTransaction(db, FILES_STORE, 'readonly', store => store.getAll());
    const matches = (all || []).filter(doc =>
        doc.fileName.toLowerCase() === normalizedName.toLowerCase());
    if (matches.length > 0) {
        throw new PythonError(
            ERROR_CODES.DUPLICATE_FILE_NAME,
            `Python 文件名已存在：${normalizedName}`
        );
    }
    const document = await createPythonDocument({
        fileName: normalizedName,
        source: options.source || '',
        blockProjection: options.blockProjection
    });
    await runTransaction(db, FILES_STORE, 'readwrite', store => store.add(document));
    return document;
};

const saveFile = async (id, source, expectedRevision) => {
    const db = await getDatabase();
    const existing = await openFile(id);
    if (typeof expectedRevision === 'number' && expectedRevision !== existing.revision) {
        throw new PythonError(
            ERROR_CODES.SOURCE_REVISION_CONFLICT,
            'Python 文件已被其他修改覆盖，请重新加载后再保存'
        );
    }
    const updatedAt = new Date().toISOString();
    const hash = await sha256(source);
    const next = {
        ...existing,
        source,
        revision: existing.revision + 1,
        contentHash: hash,
        updatedAt
    };
    await runTransaction(db, FILES_STORE, 'readwrite', store => store.put(next));
    return next;
};

const renameFile = async (id, newName) => {
    const db = await getDatabase();
    const existing = await openFile(id);
    const normalized = normalizeFileName(newName);
    const all = await runTransaction(db, FILES_STORE, 'readonly', store => store.getAll());
    const conflict = (all || []).filter(doc =>
        doc.id !== id && doc.fileName.toLowerCase() === normalized.toLowerCase());
    if (conflict.length > 0) {
        throw new PythonError(
            ERROR_CODES.DUPLICATE_FILE_NAME,
            `Python 文件名已存在：${normalized}`
        );
    }
    const updated = {...existing, fileName: normalized, updatedAt: new Date().toISOString()};
    await runTransaction(db, FILES_STORE, 'readwrite', store => store.put(updated));
    return updated;
};

const deleteFile = async id => {
    const db = await getDatabase();
    const existing = await openFile(id);
    await runTransaction(db, FILES_STORE, 'readwrite', store => store.delete(id));
    const active = await getActiveFileId();
    if (active === id) await setActiveFileId(null);
    return existing;
};

const updateProjection = async (id, blockProjection, expectedRevision) => {
    const db = await getDatabase();
    const existing = await openFile(id);
    if (typeof expectedRevision === 'number' && expectedRevision !== existing.revision) {
        throw new PythonError(
            ERROR_CODES.SOURCE_REVISION_CONFLICT,
            '源码已变化，积木投影不能覆盖新文本'
        );
    }
    const updated = {
        ...existing,
        blockProjection,
        updatedAt: new Date().toISOString()
    };
    await runTransaction(db, FILES_STORE, 'readwrite', store => store.put(updated));
    return updated;
};

const closeDatabase = async () => {
    const db = await databasePromise;
    if (db && typeof db.close === 'function') db.close();
};

export {
    DB_NAME,
    listFiles,
    openFile,
    createFile,
    saveFile,
    renameFile,
    deleteFile,
    setActiveFileId,
    getActiveFileId,
    updateProjection,
    closeDatabase
};
