import PropTypes from 'prop-types';
import React from 'react';
import PythonCodeEditor from '../../containers/python-code-editor.jsx';
import Box from '../box/box.jsx';
import styles from './python-editor-pane.css';

class PythonEditorPane extends React.Component {
    constructor (props) {
        super(props);
        this.handleNew = this.handleNew.bind(this);
        this.handleOpen = this.handleOpen.bind(this);
        this.handleDownload = this.handleDownload.bind(this);
        this.handleRun = this.handleRun.bind(this);
    }
    handleNew () {
        if (this.props.onNew) this.props.onNew();
    }
    handleOpen (event) {
        const input = event.target;
        if (!input.files || !input.files[0]) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (this.props.onOpen) {
                this.props.onOpen({fileName: input.files[0].name, content: reader.result});
            }
        };
        reader.readAsText(input.files[0]);
        input.value = '';
    }
    handleDownload () {
        const {content, fileName, onDownload} = this.props;
        const safeName = (fileName || 'main.py').replace(/[/\\]/g, '_');
        const blob = new Blob([content], {type: 'text/x-python;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = safeName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (onDownload) onDownload({fileName, content});
    }
    handleRun () {
        if (this.props.onRun) this.props.onRun();
    }
    render () {
        const {content, errorLine, fileName, isVisible, onChange} = this.props;
        return (
            <Box className={styles.pythonEditorPane}>
                <div className={styles.pythonEditorPaneHeader}>
                    <span
                        className={styles.pythonFilename}
                        title={fileName || 'main.py'}
                    >
                        {fileName || 'main.py'}
                    </span>
                    <div className={styles.pythonActions}>
                        <button
                            onClick={this.handleNew}
                            title={'新建 Python 文件'}
                        >
                            {'新建'}
                        </button>
                        <label title={'打开 .py 文件'}>
                            <input
                                type="file"
                                accept=".py"
                                onChange={this.handleOpen}
                                style={{display: 'none'}}
                            />
                            {'打开'}
                        </label>
                        <button
                            onClick={this.handleDownload}
                            title={'Cmd/Ctrl+S 保存到本地'}
                        >
                            {'保存'}
                        </button>
                        <button
                            className={styles.primary}
                            onClick={this.handleRun}
                            title={'Cmd/Ctrl+Enter 运行'}
                        >
                            {'运行'}
                        </button>
                    </div>
                </div>
                <PythonCodeEditor
                    errorLine={errorLine}
                    isVisible={isVisible}
                    onChange={onChange}
                    onRun={this.handleRun}
                    onSave={this.handleDownload}
                    value={content}
                />
            </Box>
        );
    }
}

PythonEditorPane.propTypes = {
    content: PropTypes.string.isRequired,
    errorLine: PropTypes.number,
    fileName: PropTypes.string,
    isVisible: PropTypes.bool.isRequired,
    onChange: PropTypes.func.isRequired,
    onDownload: PropTypes.func,
    onNew: PropTypes.func,
    onOpen: PropTypes.func,
    onRun: PropTypes.func.isRequired
};

PythonEditorPane.defaultProps = {
    errorLine: null,
    fileName: 'main.py'
};

export default PythonEditorPane;
