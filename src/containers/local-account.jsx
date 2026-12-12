import bindAll from 'lodash.bindall';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';

import LocalLogin from '../components/local-login/local-login.jsx';
import MenuBarMenu from '../components/menu-bar/menu-bar-menu.jsx';
import {MenuItem, MenuSection} from '../components/menu/menu.jsx';
import {logout} from '../lib/local-accounts';
import {localLoginSuccess, localLogout} from '../reducers/session';
import {openLocalProjects} from '../reducers/modals';
import {
    accountMenuOpen,
    closeAccountMenu,
    openAccountMenu
} from '../reducers/menus';

import accountStyles from '../components/menu-bar/account-nav.css';
import styles from '../components/menu-bar/menu-bar.css';
import dropdownCaret from '../components/menu-bar/dropdown-caret.svg';
import mystuffIcon from '../components/menu-bar/icon--mystuff.png';
import profileIcon from '../components/menu-bar/icon--profile.png';

class LocalAccount extends React.Component {
    constructor (props) {
        super(props);
        this.state = {loginMode: null};
        bindAll(this, [
            'handleCloseLogin',
            'handleLoginSuccess',
            'handleLogout',
            'handleOpenLogin',
            'handleOpenProjects',
            'handleOpenRegister',
            'handleSwitchMode'
        ]);
    }
    handleOpenLogin () {
        this.setState({loginMode: 'login'});
    }
    handleOpenRegister () {
        this.setState({loginMode: 'register'});
    }
    handleCloseLogin () {
        this.setState({loginMode: null});
    }
    handleSwitchMode () {
        this.setState(state => ({
            loginMode: state.loginMode === 'register' ? 'login' : 'register'
        }));
    }
    handleLoginSuccess (username) {
        this.props.onLoginSuccess(username);
        this.handleCloseLogin();
    }
    handleLogout () {
        logout();
        this.props.onLogout();
        this.props.onRequestCloseAccount();
    }
    handleOpenProjects () {
        this.props.onRequestCloseAccount();
        this.props.onOpenLocalProjects();
    }
    render () {
        return (
            <React.Fragment>
                {this.props.username ? (
                    <React.Fragment>
                        <div
                            className={classNames(
                                styles.menuBarItem,
                                styles.hoverable,
                                styles.mystuffButton
                            )}
                            title="我的项目"
                            onClick={this.handleOpenProjects}
                        >
                            <img
                                className={styles.mystuffIcon}
                                src={mystuffIcon}
                            />
                        </div>
                        <div
                            className={classNames(
                                styles.menuBarItem,
                                styles.hoverable,
                                accountStyles.userInfo,
                                {[styles.active]: this.props.accountMenuOpen}
                            )}
                            onMouseUp={this.props.onClickAccount}
                        >
                            <img
                                className={styles.profileIcon}
                                src={profileIcon}
                            />
                            <span className={accountStyles.profileName}>
                                {this.props.username}
                            </span>
                            <img
                                className={styles.dropdownCaretIcon}
                                src={dropdownCaret}
                            />
                            <MenuBarMenu
                                className={styles.menuBarMenu}
                                open={this.props.accountMenuOpen}
                                place={this.props.isRtl ? 'right' : 'left'}
                                onRequestClose={this.props.onRequestCloseAccount}
                            >
                                <MenuItem onClick={this.handleOpenProjects}>
                                    {'我的项目'}
                                </MenuItem>
                                <MenuSection>
                                    <MenuItem onClick={this.handleLogout}>
                                        {'退出登录'}
                                    </MenuItem>
                                </MenuSection>
                            </MenuBarMenu>
                        </div>
                    </React.Fragment>
                ) : (
                    <React.Fragment>
                        <div
                            className={classNames(styles.menuBarItem, styles.hoverable)}
                            onClick={this.handleOpenRegister}
                        >
                            {'注册'}
                        </div>
                        <div
                            className={classNames(styles.menuBarItem, styles.hoverable)}
                            onClick={this.handleOpenLogin}
                        >
                            {'登录'}
                        </div>
                    </React.Fragment>
                )}
                {this.state.loginMode ? (
                    <LocalLogin
                        isOpen
                        key={this.state.loginMode}
                        mode={this.state.loginMode}
                        onClose={this.handleCloseLogin}
                        onSuccess={this.handleLoginSuccess}
                        onSwitchMode={this.handleSwitchMode}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

LocalAccount.propTypes = {
    accountMenuOpen: PropTypes.bool,
    isRtl: PropTypes.bool,
    onClickAccount: PropTypes.func.isRequired,
    onLoginSuccess: PropTypes.func.isRequired,
    onLogout: PropTypes.func.isRequired,
    onOpenLocalProjects: PropTypes.func.isRequired,
    onRequestCloseAccount: PropTypes.func.isRequired,
    username: PropTypes.string
};

const mapStateToProps = state => ({
    accountMenuOpen: accountMenuOpen(state),
    isRtl: state.locales.isRtl,
    // null-safe：上游测试 store 没挂 session reducer，这里要兼容
    username:
        state.session && state.session.session && state.session.session.user ?
            state.session.session.user.username :
            null
});

const mapDispatchToProps = dispatch => ({
    onClickAccount: () => dispatch(openAccountMenu()),
    onLoginSuccess: username => dispatch(localLoginSuccess(username)),
    onLogout: () => dispatch(localLogout()),
    onOpenLocalProjects: () => dispatch(openLocalProjects()),
    onRequestCloseAccount: () => dispatch(closeAccountMenu())
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(LocalAccount);
