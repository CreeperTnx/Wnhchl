// 独立 scratch-blocks 候选工作区，不注册 VM block listener、不修改 editingTarget。
import {PYTHON_BLOCKS_XML} from './python-blocks';

let alreadyRegistered = false;

const ensureRegistered = Blockly => {
    if (alreadyRegistered) return;
    alreadyRegistered = true;
    Blockly.defineBlocksWithJsonArray([
        {
            type: 'python_move',
            message0: 'wnhchl 移动 %1 步 %2 度',
            args0: [
                {type: 'input_value', name: 'STEPS'},
                {type: 'field_dropdown',
                    name: 'DIR',
                    options: [
                        ['向前', '180'], ['后退', '0'], ['向左', '90'], ['向右', '270']
                    ]}
            ],
            category: 'wnhchl',
            previousStatement: null,
            nextStatement: null
        },
        {
            type: 'python_say',
            message0: 'wnhchl 说 %1',
            args0: [{type: 'input_value', name: 'TEXT'}],
            category: 'wnhchl',
            previousStatement: null,
            nextStatement: null
        },
        {
            type: 'python_wait',
            message0: 'wnhchl 等待 %1 秒',
            args0: [{type: 'input_value', name: 'SECONDS'}],
            category: 'wnhchl',
            previousStatement: null,
            nextStatement: null
        },
        {
            type: 'python_when_green_flag',
            message0: 'wnhchl 当绿旗被点击',
            category: 'wnhchl',
            extensions: ['shape_statement'],
            hat: 'cap'
        }
    ]);
    Blockly.JavaScript.python_move = () => '';
    Blockly.JavaScript.python_say = () => '';
    Blockly.JavaScript.python_wait = () => '';
    Blockly.JavaScript.python_when_green_flag = () => '';
};

const createWorkspace = (Blockly, containerElement, toolboxXml) => {
    if (!Blockly || !containerElement) {
        throw new Error('创建候选 Python 积木工作区需要 Blockly 和 DOM 容器');
    }
    ensureRegistered(Blockly);
    return Blockly.inject(containerElement, {
        toolbox: toolboxXml || PYTHON_BLOCKS_XML,
        zoom: {controls: false, wheel: false},
        trashcan: false,
        grid: false
    });
};

const loadWorkspaceXml = (workspace, xml) => {
    workspace.clear();
    if (!xml) return;
    const dom = window.Blockly.Xml.textToDom(xml);
    window.Blockly.Xml.domToWorkspace(dom, workspace);
};

const serializeWorkspaceXml = workspace =>
    window.Blockly.Xml.domToPrettyText(
        window.Blockly.Xml.workspaceToDom(workspace)
    );

export {
    createWorkspace,
    loadWorkspaceXml,
    serializeWorkspaceXml,
    ensureRegistered
};
export default {
    createWorkspace,
    loadWorkspaceXml,
    serializeWorkspaceXml
};
