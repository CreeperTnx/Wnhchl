// AST path、源码范围、blockId 和 adapterVersion 双向映射。
const PATH_SEPARATOR = '.';

const createEntry = ({path, sourceRange, blockId, adapterVersion, nodeType, meta}) => ({
    path,
    sourceRange: {...sourceRange},
    blockId: blockId || null,
    adapterVersion: adapterVersion || null,
    nodeType: nodeType || null,
    meta: meta || null
});

const clonePath = path => path.slice();

const joinPath = path => path.join(PATH_SEPARATOR);

const pathStartsWith = (path, prefix) => {
    if (path.length < prefix.length) return false;
    for (let i = 0; i < prefix.length; i++) if (path[i] !== prefix[i]) return false;
    return true;
};

class SourceMap {
    constructor () {
        this.entries = new Map();
    }

    set (entry) {
        if (!entry || !entry.path) return;
        this.entries.set(joinPath(entry.path), entry);
    }

    get (path) {
        return this.entries.get(joinPath(path));
    }

    entriesForBlock (blockId) {
        return Array.from(this.entries.values()).filter(entry => entry.blockId === blockId);
    }

    entriesWithinRange (range) {
        return Array.from(this.entries.values()).filter(entry =>
            entry.sourceRange.start >= range.start && entry.sourceRange.end <= range.end);
    }

    entriesStartingAt (path) {
        return Array.from(this.entries.values()).filter(entry =>
            pathStartsWith(entry.path, path));
    }

    toArray () {
        return Array.from(this.entries.values());
    }

    static fromArray (items) {
        const map = new SourceMap();
        items.forEach(item => map.set(createEntry(item)));
        return map;
    }
}

export {SourceMap, createEntry, clonePath, joinPath};
export default SourceMap;
