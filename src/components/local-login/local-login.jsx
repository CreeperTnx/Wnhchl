import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import ReactModal from 'react-modal';

import {login, register} from '../../lib/local-accounts';
import styles from './local-login.css';

class LocalLogin extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            username: '',
            password: '',
            confirmPassword: '',
            error: '',
            busy: false
        };
        bindAll(this, [
            'handleChange',
            'handleSubmit'
        ]);
    }
    handleChange (event) {
        this.setState({
            [event.target.name]: event.target.value,
            error: ''
        });
    }
    async handleSubmit (event) {
        event.preventDefault();
        if (this.state.busy) return;
        if (this.props.mode === 'register' &&
            this.state.password !== this.state.confirmPassword) {
            this.setState({error: '两次输入的密码不一致'});
            return;
        }
        this.setState({busy: true, error: ''});
        const action = this.props.mode === 'register' ? register : login;
        try {
            const username = await action(this.state.username, this.state.password);
            this.props.onSuccess(username);
        } catch (error) {
            this.setState({error: error.message});
        } finally {
            this.setState({busy: false});
        }
    }
    render () {
        const isRegister = this.props.mode === 'register';
        return (
            <ReactModal
                isOpen={this.props.isOpen}
                className={styles.modalContent}
                contentLabel={isRegister ? '注册' : '登录'}
                overlayClassName={styles.modalOverlay}
                onRequestClose={this.props.onClose}
            >
                <div className={styles.header}>
                    <span>{isRegister ? '注册 Wnhchl 账户' : '登录 Wnhchl'}</span>
                    <button
                        className={styles.closeButton}
                        type="button"
                        onClick={this.props.onClose}
                    >
                        {'关闭'}
                    </button>
                </div>
                <form
                    className={styles.form}
                    onSubmit={this.handleSubmit}
                >
                    <p className={styles.notice}>
                        {'账户仅保存在当前浏览器中，不会上传到网络。'}
                    </p>
                    <label className={styles.label}>
                        {'用户名'}
                        <input
                            className={styles.input}
                            name="username"
                            type="text"
                            value={this.state.username}
                            autoComplete="username"
                            maxLength={20}
                            required
                            onChange={this.handleChange}
                        />
                    </label>
                    <label className={styles.label}>
                        {'密码'}
                        <input
                            className={styles.input}
                            name="password"
                            type="password"
                            value={this.state.password}
                            autoComplete={isRegister ? 'new-password' : 'current-password'}
                            minLength={4}
                            required
                            onChange={this.handleChange}
                        />
                    </label>
                    {isRegister ? (
                        <label className={styles.label}>
                            {'确认密码'}
                            <input
                                className={styles.input}
                                name="confirmPassword"
                                type="password"
                                value={this.state.confirmPassword}
                                autoComplete="new-password"
                                minLength={4}
                                required
                                onChange={this.handleChange}
                            />
                        </label>
                    ) : null}
                    {this.state.error ? (
                        <div
                            className={styles.error}
                            role="alert"
                        >
                            {this.state.error}
                        </div>
                    ) : null}
                    <button
                        className={styles.submitButton}
                        type="submit"
                        disabled={this.state.busy}
                    >
                        {this.state.busy ? '请稍候…' : (isRegister ? '注册并登录' : '登录')}
                    </button>
                    <button
                        className={styles.switchButton}
                        type="button"
                        onClick={this.props.onSwitchMode}
                    >
                        {isRegister ? '已有账户？去登录' : '没有账户？去注册'}
                    </button>
                </form>
            </ReactModal>
        );
    }
}

LocalLogin.propTypes = {
    isOpen: PropTypes.bool.isRequired,
    mode: PropTypes.oneOf(['login', 'register']).isRequired,
    onClose: PropTypes.func.isRequired,
    onSuccess: PropTypes.func.isRequired,
    onSwitchMode: PropTypes.func.isRequired
};

export default LocalLogin;
