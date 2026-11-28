import React from 'react';
import PropTypes from 'prop-types';

import styles from './code-viewer.css';

const CodeViewer = props => (
    <div
        className={styles.overlay}
        role="dialog"
        aria-modal="true"
    >
        <div className={styles.panel}>
            <div className={styles.header}>
                <span className={styles.title}>{props.fileName}</span>
                <button
                    className={styles.closeButton}
                    type="button"
                    onClick={props.onClose}
                >
                    {'关闭'}
                </button>
            </div>
            {props.isBinary ? (
                <div className={styles.binaryNotice}>
                    {`这是二进制文件，无法以文本方式显示（${props.binarySize} 字节）。`}
                </div>
            ) : (
                <pre className={styles.content}>{props.content}</pre>
            )}
        </div>
    </div>
);

CodeViewer.propTypes = {
    binarySize: PropTypes.number,
    content: PropTypes.string,
    fileName: PropTypes.string,
    isBinary: PropTypes.bool,
    onClose: PropTypes.func
};

CodeViewer.defaultProps = {
    binarySize: 0,
    content: '',
    fileName: '',
    isBinary: false,
    onClose: () => {}
};

export default CodeViewer;
