import {ERROR_CODES, PythonError} from '../python-errors';
import SourceMap, {createEntry} from '../source-map';

const sourceOf = (source, node) => {
    if (!node || !node.sourceRange) return '';
    return source.slice(node.sourceRange.start, node.sourceRange.end);
};

const emitBlock = (blockType, node, extra = {}) => ({
    type: blockType,
    fields: extra.fields || {},
    inputs: extra.inputs || {},
    sourceRange: node && node.sourceRange ? {...node.sourceRange} : null,
    source: node && sourceOf(extra.source || '', node)
});

const buildIntermediateTree = (source, node, path = ['$'], blocks = []) => {
    if (!node) return null;
    const addPath = (...parts) => [...path, ...parts];
    const append = (block, id) => {
        block.blockId = id;
        blocks.push(block);
        return block;
    };

    switch (node.type) {
    case 'Module': {
        const statements = (node.fields && node.fields.body) || [];
        return {
            type: 'module',
            children: statements.map((stmt, index) =>
                buildIntermediateTree(source, stmt, addPath('body', index), blocks)).filter(Boolean)
        };
    }
    case 'FunctionDef':
    case 'AsyncFunctionDef': {
        const decorators = (node.fields.decorator_list || [])
            .map(decorator => sourceOf(source, decorator));
        const isGreenFlag = decorators.some(text => /wnhchl\.when_green_flag/.test(text));
        if (isGreenFlag) {
            const block = append(
                emitBlock('python_when_green_flag', node, {source}),
                `${node.type}:${node.fields.name}`
            );
            block.children = (node.fields.body || []).map((stmt, index) =>
                buildIntermediateTree(source, stmt, addPath('body', index), blocks)).filter(Boolean);
            return block;
        }
        return null;
    }
    case 'Assign': {
        const block = append(
            emitBlock('variables_set', node, {source}),
            `assign:${node.sourceRange.start}`
        );
        block.value = buildIntermediateTree(source, node.fields.value, addPath('value'), blocks);
        return block;
    }
    case 'If': {
        const block = append(emitBlock('control_if', node, {source}), `if:${node.sourceRange.start}`);
        block.condition = buildIntermediateTree(source, node.fields.test, addPath('test'), blocks);
        block.thenBody = (node.fields.body || []).map((stmt, index) =>
            buildIntermediateTree(source, stmt, addPath('body', index), blocks)).filter(Boolean);
        block.elseBody = (node.fields.orelse || []).map((stmt, index) =>
            buildIntermediateTree(source, stmt, addPath('orelse', index), blocks)).filter(Boolean);
        return block;
    }
    case 'Call': {
        const funcSource = sourceOf(source, node.fields.func);
        if (funcSource === 'print') {
            return append(emitBlock('text_print', node, {source}), `print:${node.sourceRange.start}`);
        }
        if (funcSource === 'input') {
            return append(emitBlock('python_input', node, {source}), `input:${node.sourceRange.start}`);
        }
        return null;
    }
    case 'Await': {
        const call = node.fields.value;
        const attr = call && call.type === 'Call' && call.fields.func &&
            call.fields.func.type === 'Attribute' ? call.fields.func : null;
        if (attr) {
            const valueName = sourceOf(source, attr.fields.value);
            const methodName = attr.fields.attr;
            const fullSignature = `${valueName}.${methodName}`;
            switch (fullSignature) {
            case 'wnhchl.sprite.move': {
                const arg = call.fields.args && call.fields.args[0];
                const block = append(emitBlock('python_move', node, {source}),
                    `wnhchl.move:${node.sourceRange.start}`);
                block.steps = buildIntermediateTree(source, arg, addPath('args', 0), blocks);
                return block;
            }
            case 'wnhchl.sprite.say': {
                const arg = call.fields.args && call.fields.args[0];
                const block = append(emitBlock('python_say', node, {source}),
                    `wnhchl.say:${node.sourceRange.start}`);
                block.text = buildIntermediateTree(source, arg, addPath('args', 0), blocks);
                return block;
            }
            case 'wnhchl.wait': {
                const arg = call.fields.args && call.fields.args[0];
                const block = append(emitBlock('python_wait', node, {source}),
                    `wnhchl.wait:${node.sourceRange.start}`);
                block.seconds = buildIntermediateTree(source, arg, addPath('args', 0), blocks);
                return block;
            }
            default:
                throw new PythonError(
                    ERROR_CODES.ADAPTER_NOT_FOUND,
                    `不支持的 wnhchl 指令：${fullSignature}`
                );
            }
        }
        return null;
    }
    case 'Num':
    case 'Str':
    case 'NameConstant':
    case 'Constant': {
        const value = node.fields.value;
        return append(emitBlock(
            typeof value === 'number' ? 'math_number' : 'text',
            node,
            {source}
        ), `literal:${node.sourceRange.start}`);
    }
    case 'Name':
        return append(
            emitBlock('variables_get', node, {source}),
            `name:${node.sourceRange.start}`
        );
    default:
        return null;
    }
};

const buildSourceMap = (source, node, path, blocks, map) => {
    if (!node) return;
    const block = blocks.find(item =>
        item.sourceRange && item.sourceRange.start === node.sourceRange &&
        item.sourceRange.start === node.sourceRange.start);
    if (node.sourceRange) {
        map.set(createEntry({
            path,
            sourceRange: node.sourceRange,
            blockId: block && block.blockId,
            nodeType: node.type
        }));
    }
    if (node.fields) {
        Object.keys(node.fields).forEach(key => {
            const child = node.fields[key];
            if (Array.isArray(child)) {
                child.forEach((item, index) =>
                    buildSourceMap(source, item, [...path, key, index], blocks, map));
            } else if (child && child.type) {
                buildSourceMap(source, child, [...path, key], blocks, map);
            }
        });
    }
};

const sourceToBlocks = (source, ast) => {
    const blocks = [];
    const tree = buildIntermediateTree(source, ast, ['$'], blocks);
    const map = new SourceMap();
    buildSourceMap(source, ast, ['$'], blocks, map);
    if (!tree) {
        throw new PythonError(
            ERROR_CODES.ADAPTER_NOT_FOUND,
            '没有任何 AST 节点可用的适配器'
        );
    }
    return {tree, blocks, sourceMap: map};
};

const blocksToSource = document => document.source;

export {buildIntermediateTree, sourceToBlocks, blocksToSource};
