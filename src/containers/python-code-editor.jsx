import PropTypes from 'prop-types';
import React from 'react';
import CodeMirror from 'codemirror';
import 'codemirror/mode/python/python';
import 'codemirror/addon/edit/matchbrackets';
import 'codemirror/addon/edit/closebrackets';
import 'codemirror/addon/selection/active-line';
import 'codemirror/lib/codemirror.css';

class PythonCodeEditor extends React.Component {
    constructor (props) {
        super(props);
        this.textArea = null;
        this.editor = null;
        this.errorLine = null;
        this.setTextArea = element => {
            this.textArea = element;
        };
        this.handleChange = this.handleChange.bind(this);
    }

    componentDidMount () {
        this.editor = CodeMirror.fromTextArea(this.textArea, {
            mode: 'python',
            lineNumbers: true,
            indentUnit: 4,
            indentWithTabs: false,
            smartIndent: true,
            styleActiveLine: true,
            matchBrackets: true,
            autoCloseBrackets: true,
            lineWrapping: false,
            extraKeys: {
                'Ctrl-S': this.props.onSave,
                'Cmd-S': this.props.onSave,
                'Ctrl-Enter': this.props.onRun,
                'Cmd-Enter': this.props.onRun,
                'Tab': editor => {
                    if (editor.somethingSelected()) editor.indentSelection('add');
                    else editor.replaceSelection('    ', 'end');
                },
                'Shift-Tab': editor => editor.indentSelection('subtract')
            }
        });
        this.editor.setValue(this.props.value);
        this.editor.on('change', this.handleChange);
        this.updateErrorLine(this.props.errorLine);
    }

    componentDidUpdate (prevProps) {
        if (!this.editor) return;
        if (this.props.value !== this.editor.getValue()) {
            const cursor = this.editor.getCursor();
            this.updating = true;
            this.editor.setValue(this.props.value);
            this.editor.setCursor(cursor);
            this.updating = false;
        }
        if (prevProps.isVisible !== this.props.isVisible && this.props.isVisible) {
            this.editor.refresh();
            this.editor.focus();
        }
        if (prevProps.errorLine !== this.props.errorLine) {
            this.updateErrorLine(this.props.errorLine);
        }
    }

    componentWillUnmount () {
        if (!this.editor) return;
        this.editor.off('change', this.handleChange);
        this.editor.toTextArea();
        this.editor = null;
    }

    handleChange () {
        if (!this.updating && this.editor) this.props.onChange(this.editor.getValue());
    }

    updateErrorLine (line) {
        if (this.errorLine !== null && this.editor) {
            this.editor.removeLineClass(this.errorLine, 'background', 'python-error-line');
        }
        this.errorLine = null;
        if (this.editor && line > 0 && line <= this.editor.lineCount()) {
            this.errorLine = line - 1;
            this.editor.addLineClass(this.errorLine, 'background', 'python-error-line');
            this.editor.setCursor({line: this.errorLine, ch: 0});
            this.editor.scrollIntoView({line: this.errorLine, ch: 0}, 80);
        }
    }

    goToLine (line) {
        this.updateErrorLine(line);
        if (this.editor) this.editor.focus();
    }

    render () {
        return (
            <textarea
                ref={this.setTextArea}
                defaultValue={this.props.value}
                aria-label="Python 源码编辑器"
            />
        );
    }
}

PythonCodeEditor.propTypes = {
    errorLine: PropTypes.number,
    isVisible: PropTypes.bool,
    onChange: PropTypes.func.isRequired,
    onRun: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    value: PropTypes.string.isRequired
};

PythonCodeEditor.defaultProps = {
    errorLine: null,
    isVisible: true
};

export default PythonCodeEditor;
