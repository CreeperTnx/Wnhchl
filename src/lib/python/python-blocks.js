// python_ 前缀的 TurboWarp scratch-blocks 自定义块定义。
const PYTHON_BLOCKS_XML = `
<xml xmlns="http://www.w3.org/1999/xhtml">
  <block type="python_move">
    <field name="DIR">180</field>
    <value name="STEPS">
      <shadow type="math_number">
        <field name="NUM">10</field>
      </shadow>
    </value>
  </block>
  <block type="python_say">
    <value name="TEXT">
      <shadow type="text">
        <field name="TEXT">你好</field>
      </shadow>
    </value>
  </block>
  <block type="python_wait">
    <value name="SECONDS">
      <shadow type="math_number">
        <field name="NUM">1</field>
      </shadow>
    </value>
  </block>
  <block type="python_when_green_flag">
    <statement name="BODY"/>
  </block>
</xml>
`;

const PYTHON_DEFINITIONS = [
    {
        type: 'python_move',
        message0: 'wnhchl 移动 %1 步 %2 度',
        args0: [
            {type: 'input_value', name: 'STEPS'},
            {type: 'field_dropdown', name: 'DIR', options: [['向前', '180'], ['后退', '0'], ['向左', '90'], ['向右', '270']]}
        ],
        category: 'wnhchl',
        previousStatement: null,
        nextStatement: null
    },
    {
        type: 'python_say',
        message0: 'wnhchl 说 %1',
        args0: [
            {type: 'input_value', name: 'TEXT'}
        ],
        category: 'wnhchl',
        previousStatement: null,
        nextStatement: null
    },
    {
        type: 'python_wait',
        message0: 'wnhchl 等待 %1 秒',
        args0: [
            {type: 'input_value', name: 'SECONDS'}
        ],
        category: 'wnhchl',
        previousStatement: null,
        nextStatement: null
    },
    {
        type: 'python_when_green_flag',
        message0: 'wnhchl 当绿旗被点击',
        category: 'wnhchl',
        outputShape: 'hat',
        hat: 'cap',
        extensions: ['shape_statement']
    }
];

export {PYTHON_BLOCKS_XML, PYTHON_DEFINITIONS};
export default PYTHON_BLOCKS_XML;
