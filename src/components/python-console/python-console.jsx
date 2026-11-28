import PropTypes from 'prop-types';
import React from 'react';
import Box from '../box/box.jsx';
import styles from './python-console.css';

const STATUS_LABEL = {
    idle: {cls: 'ok', text: '就绪'},
    running: {cls: 'running', text: '运行中...'},
    success: {cls: 'ok', text: '成功'},
    error: {cls: 'error', text: '错误'}
};

class PythonConsole extends React.Component {
    constructor (props) {
        super(props);
        this.bodyRef = React.createRef();
        this.state = {prompt: ''};
        this.handleStop = this.handleStop.bind(this);
        this.handleClear = this.handleClear.bind(this);
        this.handleInputChange = this.handleInputChange.bind(this);
        this.handleKeyDown = this.handleKeyDown.bind(this);
    }
    componentDidUpdate (prevProps) {
        if (prevProps.lines !== this.props.lines) {
            const el = this.bodyRef.current;
            if (el) el.scrollTop = el.scrollHeight;
        }
    }
    handleStop () {
        if (this.props.onStop) this.props.onStop();
    }
    handleClear () {
        if (this.props.onClear) this.props.onClear();
    }
    handleInputChange (event) {
        this.setState({prompt: event.target.value});
    }
    handleKeyDown (event) {
        if (event.key === 'Enter' && this.props.onInputSubmit) {
            this.props.onInputSubmit(this.state.prompt);
            this.setState({prompt: ''});
        }
    }
    render () {
        const {lines, status, isActive, onInputSubmit, className} = this.props;
        if (!isActive) return null;
        const statusMeta = STATUS_LABEL[status] || STATUS_LABEL.idle;

        return (
            <Box className={`${styles.pythonConsole} ${className || ''}`}>
                <div className={styles.pythonConsoleHeader}>
                    <span>
                        {'Python 控制台'}
                        <span className={`${styles.consoleStatus} ${styles[statusMeta.cls]}`}>
                            {'— '}{statusMeta.text}
                        </span>
                    </span>
                    <div>
                        {status === 'running' ? (
                            <button
                                className={styles.danger}
                                onClick={this.handleStop}
                                title={'停止运行'}
                            >
                                {'停止'}
                            </button>
                        ) : null}
                        <button
                            onClick={this.handleClear}
                            title={'清空控制台'}
                        >
                            {'清空'}
                        </button>
                    </div>
                </div>
                <div
                    className={styles.pythonConsoleBody}
                    ref={this.bodyRef}
                >
                    {lines && lines.length ? lines.map((line, index) => {
                        const kind = line.kind || 'stdout';
                        const cls = styles[`line-${kind}`] || styles.lineStdout;
                        return (
                            <div
                                key={index}
                                className={cls}
                            >
                                {line.text}
                            </div>
                        );
                    }) : (
                        <div className={styles.consoleEmpty}>
                            {'点击“运行” (Cmd/Ctrl+Enter) 执行 Python 代码，输出显示在这里。'}
                        </div>
                    )}
                </div>
                {onInputSubmit ? (
                    <div className={styles.pythonConsolePrompt}>
                        <span className={styles.promptSign}>{'>>>'}</span>
                        <input
                            type="text"
                            value={this.state.prompt}
                            onChange={this.handleInputChange}
                            onKeyDown={this.handleKeyDown}
                            placeholder={'stdin（回车提交）'}
                        />
                    </div>
                ) : null}
            </Box>
        );
    }
}

PythonConsole.propTypes = {
    className: PropTypes.string,
    isActive: PropTypes.bool,
    lines: PropTypes.arrayOf(PropTypes.shape({
        kind: PropTypes.oneOf(['stdout', 'stderr', 'error', 'info', 'success', 'prompt']),
        text: PropTypes.string.isRequired
    })),
    onClear: PropTypes.func.isRequired,
    onInputSubmit: PropTypes.func,
    onStop: PropTypes.func,
    status: PropTypes.oneOf(['idle', 'running', 'success', 'error']).isRequired
};

PythonConsole.defaultProps = {
    isActive: false,
    lines: []
};

export default PythonConsole;
