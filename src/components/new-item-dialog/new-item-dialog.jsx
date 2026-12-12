import PropTypes from 'prop-types';
import React from 'react';
import ReactModal from 'react-modal';

import styles from './new-item-dialog.css';

const TYPE_OPTIONS = [
    {
        value: 'sb3',
        label: 'TurboWarp/Scratch 项目（.sb3）',
        description: '默认项目，包含积木、角色、造型和声音'
    },
    {
        value: 'py',
        label: 'Python 文件（.py）',
        description: '在 Python 编辑器中编写、运行和转换为积木'
    }
];

class NewItemDialog extends React.Component {
    constructor (props) {
        super(props);
        const {defaultType = 'sb3', defaultName = 'main.py'} = props;
        const initialType = props.type ?? defaultType;
        const initialName = props.name ?? defaultName;
        this.state = {
            type: initialType,
            name: initialType === 'py' ? initialName : 'main.py'
        };
        this.handleTypeChange = this.handleTypeChange.bind(this);
        this.handleNameChange = this.handleNameChange.bind(this);
        this.handleConfirm = this.handleConfirm.bind(this);
        this.handleKeyDown = this.handleKeyDown.bind(this);
        this.resetOnOpen = this.resetOnOpen.bind(this);
    }

    componentDidUpdate (prevProps) {
        if (this.props.isOpen !== prevProps.isOpen && this.props.isOpen) {
            this.resetOnOpen();
        }
    }

    resetOnOpen () {
        const {defaultType = 'sb3', defaultName = 'main.py'} = this.props;
        const initialType = defaultType;
        const initialName = defaultName;
        this.setState({
            type: initialType,
            name: initialType === 'py' ? initialName : 'main.py'
        });
    }

    handleTypeChange (event) {
        const type = event.target.value;
        this.setState({type});
        if (this.props.onChangeType) this.props.onChangeType(type);
    }

    handleNameChange (event) {
        this.setState({name: event.target.value});
        if (this.props.onChangeName) this.props.onChangeName(event.target.value);
    }

    handleConfirm () {
        this.props.onConfirm({type: this.state.type, name: this.state.name});
    }

    handleKeyDown (event) {
        if (event.key === 'Enter') this.handleConfirm();
    }

    render () {
        const {isOpen, onCancel, isRtl} = this.props;
        const {type, name} = this.state;

        return (
            <ReactModal
                isOpen={isOpen}
                contentLabel={'新建项目或 Python 文件'}
                className={styles.newItemDialogContent}
                overlayClassName={styles.newItemDialogOverlay}
                onRequestClose={onCancel}
                shouldCloseOnOverlayClick={false}
            >
                <div className={styles.newItemDialogTitle}>
                    {'选择要创建的内容类型'}
                </div>

                <div className={styles.newItemDialogField}>
                    <label>{'文件类型'}</label>
                    <div className={styles.newItemDialogOptions}>
                        {TYPE_OPTIONS.map(option => (
                            <label
                                key={option.value}
                                className={`${styles.newItemDialogOption} ${
                                    type === option.value ? styles.selected : ''
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="new-item-type"
                                    value={option.value}
                                    checked={type === option.value}
                                    onChange={this.handleTypeChange}
                                />
                                <span>
                                    <span className={styles.newItemDialogOptionLabel}>
                                        {option.label}
                                    </span>
                                    <span className={styles.newItemDialogOptionDesc}>
                                        {option.description}
                                    </span>
                                </span>
                            </label>
                        ))}
                    </div>
                </div>

                {type === 'py' ? (
                    <div className={styles.newItemDialogField}>
                        <label>{'文件名'}</label>
                        <input
                            type="text"
                            className={styles.newItemDialogNameInput}
                            value={name}
                            onChange={this.handleNameChange}
                            onKeyDown={this.handleKeyDown}
                            placeholder={'main.py'}
                        />
                    </div>
                ) : null}

                <div
                    className={styles.newItemDialogActions}
                    dir={isRtl ? 'rtl' : 'ltr'}
                >
                    <button onClick={onCancel}>{'取消'}</button>
                    <button
                        className="primary"
                        onClick={this.handleConfirm}
                    >
                        {'创建'}
                    </button>
                </div>
            </ReactModal>
        );
    }
}

NewItemDialog.propTypes = {
    defaultName: PropTypes.string,
    defaultType: PropTypes.oneOf(['sb3', 'py']),
    isOpen: PropTypes.bool.isRequired,
    isRtl: PropTypes.bool,
    name: PropTypes.string,
    onChangeName: PropTypes.func,
    onChangeType: PropTypes.func,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
    type: PropTypes.oneOf(['sb3', 'py'])
};

NewItemDialog.defaultProps = {
    defaultName: 'main.py',
    defaultType: 'sb3',
    isRtl: false,
    onChangeName: null,
    onChangeType: null
};

export default NewItemDialog;
