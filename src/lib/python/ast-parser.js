import {ERROR_CODES, PythonError} from './python-errors';

// CPython AST 的列偏移是 UTF-8 字节数；这里换成 JavaScript UTF-16 offset。
const utf8ByteLength = text => new TextEncoder().encode(text).length;

const byteOffsetToCodeUnitOffset = (line, byteOffset) => {
    if (byteOffset <= 0) return 0;
    let bytes = 0;
    let units = 0;
    for (const character of line) {
        const size = utf8ByteLength(character);
        if (bytes + size > byteOffset) break;
        bytes += size;
        units += character.length;
        if (bytes === byteOffset) break;
    }
    return units;
};

const createLocationIndex = source => {
    const lines = source.split('\n');
    const starts = [];
    let offset = 0;
    for (const line of lines) {
        starts.push(offset);
        // split 会去掉换行；即使原文件使用 CRLF，line 末尾的 CR 仍被保留。
        offset += line.length + 1;
    }
    return {lines, starts};
};

const locationToOffset = (index, line, byteOffset) => {
    if (!line || line < 1 || line > index.lines.length) return 0;
    return index.starts[line - 1] + byteOffsetToCodeUnitOffset(
        index.lines[line - 1],
        Math.max(0, byteOffset || 0)
    );
};

const addSourceRanges = (node, index) => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) {
        node.forEach(item => addSourceRanges(item, index));
        return node;
    }
    if (node.type && node.fields) {
        const start = locationToOffset(index, node.lineno, node.col_offset);
        const end = locationToOffset(
            index,
            node.end_lineno || node.lineno,
            node.end_col_offset || node.col_offset
        );
        node.sourceRange = {start, end: Math.max(start, end)};
    }
    Object.keys(node.fields || {}).forEach(key => addSourceRanges(node.fields[key], index));
    return node;
};

const parseAstResult = (source, result) => {
    if (!result || result.error) {
        const error = (result && result.error) || {};
        throw new PythonError(
            ERROR_CODES.PY_SYNTAX_ERROR,
            error.message || 'Python 语法错误',
            error
        );
    }
    return addSourceRanges(result.ast, createLocationIndex(source));
};

export {
    addSourceRanges,
    byteOffsetToCodeUnitOffset,
    createLocationIndex,
    locationToOffset,
    parseAstResult
};
