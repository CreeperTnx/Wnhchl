import PropTypes from 'prop-types';
import React from 'react';
import ReactModal from 'react-modal';

import styles from './local-projects.css';

const LocalProjects = props => (
    <ReactModal
        isOpen={props.isOpen}
        className={styles.modalContent}
        contentLabel="本地项目库"
        overlayClassName={styles.modalOverlay}
        onRequestClose={props.onClose}
    >
        <div className={styles.header}>
            <span>{'本地项目库'}</span>
            <button
                className={styles.closeButton}
                type="button"
                onClick={props.onClose}
            >
                {'关闭'}
            </button>
        </div>
        <div className={styles.body}>
            <p className={styles.notice}>
                {'项目仅保存在当前浏览器中。同名保存会覆盖原项目，也可以从“文件”菜单下载到电脑备份。'}
            </p>
            {props.error ? (
                <div
                    className={styles.error}
                    role="alert"
                >
                    {props.error}
                </div>
            ) : null}
            {props.projects.length === 0 ? (
                <div className={styles.empty}>
                    {'还没有本地项目，请从“文件”菜单选择“保存到本地项目库”。'}
                </div>
            ) : (
                <ul className={styles.list}>
                    {props.projects.map(project => (
                        <li
                            className={styles.project}
                            key={project.id}
                        >
                            <div className={styles.projectInfo}>
                                <div className={styles.projectName}>{project.name}</div>
                                <div className={styles.projectDate}>
                                    {new Date(project.updatedAt).toLocaleString('zh-CN')}
                                </div>
                            </div>
                            <div className={styles.actions}>
                                <button
                                    className={styles.openButton}
                                    type="button"
                                    disabled={props.busy}
                                    data-project-id={project.id}
                                    onClick={props.onLoad}
                                >
                                    {'打开'}
                                </button>
                                <button
                                    className={styles.deleteButton}
                                    type="button"
                                    disabled={props.busy}
                                    data-project-id={project.id}
                                    onClick={props.onDelete}
                                >
                                    {'删除'}
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {props.busy ? <div className={styles.busy}>{'正在处理，请稍候…'}</div> : null}
        </div>
    </ReactModal>
);

LocalProjects.propTypes = {
    busy: PropTypes.bool.isRequired,
    error: PropTypes.string.isRequired,
    isOpen: PropTypes.bool.isRequired,
    onClose: PropTypes.func.isRequired,
    onDelete: PropTypes.func.isRequired,
    onLoad: PropTypes.func.isRequired,
    projects: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        name: PropTypes.string.isRequired,
        updatedAt: PropTypes.number.isRequired
    })).isRequired
};

export default LocalProjects;
