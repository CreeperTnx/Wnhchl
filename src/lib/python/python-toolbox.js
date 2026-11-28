// Python 专用工具箱 XML，复用 TurboWarp scratch-blocks 已加载的核心块类型。
const PYTHON_TOOLBOX = `
<xml xmlns="http://www.w3.org/1999/xhtml">
  <category name="wnhchl" colour="#3373cc">
    <block type="python_when_green_flag"/>
    <block type="python_move"/>
    <block type="python_say"/>
    <block type="python_wait"/>
  </category>
  <category name="变量" colour="#f7b500">
    <block type="variables_set">
      <field name="VAR">item</field>
      <value name="VALUE">
        <shadow type="math_number">
          <field name="NUM">0</field>
        </shadow>
      </value>
    </block>
    <block type="variables_get">
      <field name="VAR">item</field>
    </block>
  </category>
  <category name="控制" colour="#e1a91a">
    <block type="control_repeat">
      <value name="TIMES">
        <shadow type="math_number">
          <field name="NUM">10</field>
        </shadow>
      </value>
      <statement name="DO"/>
    </block>
    <block type="control_if">
      <value name="IF"/>
      <statement name="THEN"/>
    </block>
  </category>
  <category name="运算" colour="#59c059">
    <block type="math_number">
      <field name="NUM">0</field>
    </block>
    <block type="math_text_string">
      <field name="TEXT">你好</field>
    </block>
  </category>
</xml>
`;

export {PYTHON_TOOLBOX};
export default PYTHON_TOOLBOX;
