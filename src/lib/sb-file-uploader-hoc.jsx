import bindAll from 'lodash.bindall';
import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, intlShape, injectIntl} from 'react-intl';
import {connect} from 'react-redux';
import log from '../lib/log';
import sharedMessages from './shared-messages';
import {peToC} from './pe-to-c';
import CodeViewer from '../components/code-viewer/code-viewer.jsx';

import {
    LoadingStates,
    getIsLoadingUpload,
    getIsShowingWithoutId,
    onLoadedProject,
    requestProjectUpload
} from '../reducers/project-state';
import {setProjectTitle} from '../reducers/project-title';
import {
    closeLoadingProject
} from '../reducers/modals';
import {closeFileMenu} from '../reducers/menus';
import {activateTab} from '../reducers/editor-tab';
import {importPythonFile} from '../reducers/python-editor';

const messages = defineMessages({
    loadError: {
        id: 'gui.projectLoader.loadError',
        defaultMessage: 'The project file that was selected failed to load.',
        description: 'An error that displays when a local project file fails to load.'
    }
});

const CODE_EXTENSIONS = ['.c', '.js', '.html', '.java', '.cpp', '.i'];
const PYTHON_EXTENSION = '.py';

const getFileExtension = filename => {
    const dotIndex = filename.lastIndexOf('.');
    return dotIndex === -1 ? '' : filename.substring(dotIndex).toLowerCase();
};

/**
 * Higher Order Component to provide behavior for loading local project files into editor.
 * @param {React.Component} WrappedComponent the component to add project file loading functionality to
 * @returns {React.Component} WrappedComponent with project file loading functionality added
 */
const SBFileUploaderHOC = function (WrappedComponent) {
    class SBFileUploaderComponent extends React.Component {
        constructor (props) {
            super(props);
            this.state = {
                codeViewer: null
            };
            bindAll(this, [
                'createFileObjects',
                'getProjectTitleFromFilename',
                'handleStartSelectingFileUpload',
                'handleChange',
                'loadCodeFile',
                'loadPythonFile',
                'handleClose',
                'onload',
                'removeFileObjects'
            ]);
        }
        componentDidUpdate (prevProps) {
            if (this.props.isLoadingUpload && !prevProps.isLoadingUpload) {
                this.handleFinishedLoadingUpload();
            }
        }
        componentWillUnmount () {
            this.removeFileObjects();
        }
        handleStartSelectingFileUpload () {
            this.createFileObjects();
        }
        createFileObjects () {
            this.removeFileObjects();
            this.fileReader = new FileReader();
            this.fileReader.onload = this.onload;
            this.inputElement = document.createElement('input');
            this.inputElement.accept = '.sb,.sb2,.sb3,.c,.py,.js,.html,.java,.cpp,.i';
            this.inputElement.style = 'display: none;';
            this.inputElement.type = 'file';
            this.inputElement.onchange = this.handleChange;
            document.body.appendChild(this.inputElement);
            this.inputElement.click();
        }
        handleChange (e) {
            const {
                intl,
                isShowingWithoutId,
                loadingState,
                projectChanged,
                userOwnsProject
            } = this.props;
            const thisFileInput = e.target;
            if (thisFileInput.files) {
                this.fileToUpload = thisFileInput.files[0];
                const ext = getFileExtension(this.fileToUpload.name);

                if (ext === PYTHON_EXTENSION) {
                    this.loadPythonFile(this.fileToUpload);
                    this.props.closeFileMenu();
                    this.removeFileObjects();
                    return;
                }
                if (CODE_EXTENSIONS.indexOf(ext) !== -1) {
                    this.loadCodeFile(this.fileToUpload);
                    this.props.closeFileMenu();
                    this.removeFileObjects();
                    return;
                }

                let uploadAllowed = true;
                if (userOwnsProject || (projectChanged && isShowingWithoutId)) {
                    uploadAllowed = confirm( // eslint-disable-line no-alert
                        intl.formatMessage(sharedMessages.replaceProjectWarning)
                    );
                }
                if (uploadAllowed) {
                    this.props.requestProjectUpload(loadingState);
                } else {
                    this.removeFileObjects();
                }
                this.props.closeFileMenu();
            }
        }

        loadCodeFile (file) {
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const content = peToC(reader.result, file.name);
                    this.setState({
                        codeViewer: {
                            content,
                            fileName: `${file.name} → C 代码`,
                            isBinary: false
                        }
                    });
                } catch (error) {
                    const content = `/* 无法把 ${file.name} 转换为 C 代码: ${error.message} */`;
                    this.setState({
                        codeViewer: {content, fileName: `${file.name} → C 代码`, isBinary: false}
                    });
                }
            };
            reader.readAsArrayBuffer(file);
        }

        // .py 文件直接在 Python 编辑器 Tab 中打开
        loadPythonFile (file) {
            const reader = new FileReader();
            reader.onload = () => {
                this.props.activatePythonTab(3); // PYTHON_TAB_INDEX
                this.props.openPythonFile(file.name, reader.result);
            };
            reader.readAsText(file);
        }

        handleClose () {
            this.setState({codeViewer: null});
        }

        handleFinishedLoadingUpload () {
            if (this.fileToUpload && this.fileReader) {
                this.fileReader.readAsArrayBuffer(this.fileToUpload);
            } else {
                this.props.cancelFileUpload(this.props.loadingState);
                this.removeFileObjects();
            }
        }
        getProjectTitleFromFilename (fileInputFilename) {
            if (!fileInputFilename) return '';
            const matches = fileInputFilename.match(/^(.*)\.sb[23]?$/);
            if (!matches) return '';
            return matches[1].substring(0, 100);
        }
        onload () {
            if (this.fileReader) {
                const filename = this.fileToUpload && this.fileToUpload.name;
                let loadingSuccess = false;
                this.props.vm.loadProject(this.fileReader.result)
                    .then(() => {
                        if (filename) {
                            const uploadedProjectTitle = this.getProjectTitleFromFilename(filename);
                            this.props.onSetProjectTitle(uploadedProjectTitle);
                        }
                        loadingSuccess = true;
                    })
                    .catch(error => {
                        log.warn(error);
                        alert(this.props.intl.formatMessage(messages.loadError)); // eslint-disable-line no-alert
                    })
                    .then(() => {
                        this.props.onLoadingFinished(this.props.loadingState, loadingSuccess);
                        this.removeFileObjects();
                    });
            }
        }
        removeFileObjects () {
            if (this.inputElement) {
                this.inputElement.value = null;
                document.body.removeChild(this.inputElement);
            }
            this.inputElement = null;
            this.fileReader = null;
            this.fileToUpload = null;
        }
        render () {
            const {
                /* eslint-disable no-unused-vars */
                cancelFileUpload,
                closeFileMenu: closeFileMenuProp,
                isLoadingUpload,
                isShowingWithoutId,
                loadingState,
                onLoadingFinished,
                onSetProjectTitle,
                projectChanged,
                requestProjectUpload: requestProjectUploadProp,
                requestProjectUpload: requestProjectUploadArg,
                userOwnsProject,
                activatePythonTab,
                openPythonFile,
                /* eslint-enable no-unused-vars */
                ...componentProps
            } = this.props;
            return (
                <React.Fragment>
                    <WrappedComponent
                        onStartSelectingFileUpload={this.handleStartSelectingFileUpload}
                        {...componentProps}
                    />
                    {this.state.codeViewer ? (
                        <CodeViewer
                            content={this.state.codeViewer.content}
                            fileName={this.state.codeViewer.fileName}
                            isBinary={this.state.codeViewer.isBinary}
                            onClose={this.handleClose}
                        />
                    ) : null}
                </React.Fragment>
            );
        }
    }

    SBFileUploaderComponent.propTypes = {
        canSave: PropTypes.bool,
        cancelFileUpload: PropTypes.func,
        closeFileMenu: PropTypes.func,
        intl: intlShape.isRequired,
        isLoadingUpload: PropTypes.bool,
        isShowingWithoutId: PropTypes.bool,
        loadingState: PropTypes.oneOf(LoadingStates),
        onLoadingFinished: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        openPythonFile: PropTypes.func,
        projectChanged: PropTypes.bool,
        requestProjectUpload: PropTypes.func,
        activatePythonTab: PropTypes.func,
        userOwnsProject: PropTypes.bool,
        vm: PropTypes.shape({
            loadProject: PropTypes.func
        })
    };
    const mapStateToProps = (state, ownProps) => {
        const loadingState = state.scratchGui.projectState.loadingState;
        const user = state.session && state.session.session && state.session.session.user;
        return {
            isLoadingUpload: getIsLoadingUpload(loadingState),
            isShowingWithoutId: getIsShowingWithoutId(loadingState),
            loadingState: loadingState,
            projectChanged: state.scratchGui.projectChanged,
            userOwnsProject: ownProps.authorUsername && user &&
                (ownProps.authorUsername === user.username),
            vm: state.scratchGui.vm
        };
    };
    const mapDispatchToProps = (dispatch, ownProps) => ({
        cancelFileUpload: loadingState => dispatch(onLoadedProject(loadingState, false, false)),
        closeFileMenu: () => dispatch(closeFileMenu()),
        onLoadingFinished: (loadingState, success) => {
            dispatch(onLoadedProject(loadingState, ownProps.canSave, success));
            dispatch(closeLoadingProject());
            dispatch(closeFileMenu());
        },
        onSetProjectTitle: title => dispatch(setProjectTitle(title)),
        requestProjectUpload: loadingState => dispatch(requestProjectUpload(loadingState)),
        activatePythonTab: tab => dispatch(activateTab(tab)),
        openPythonFile: (fileName, source) => dispatch(importPythonFile(fileName, source))
    });
    const mergeProps = (stateProps, dispatchProps, ownProps) => Object.assign(
        {}, stateProps, dispatchProps, ownProps
    );
    return injectIntl(connect(
        mapStateToProps,
        mapDispatchToProps,
        mergeProps
    )(SBFileUploaderComponent));
};

export {
    SBFileUploaderHOC as default
};
