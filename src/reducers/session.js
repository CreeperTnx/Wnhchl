// 本地用户会话：结构与 Scratch 在线 session 保持一致，
// 以便菜单栏等组件复用 state.session.session.user 的读取方式。
import {getCurrentUser} from '../lib/local-accounts';

const LOCAL_LOGIN = 'wnhchl/session/LOCAL_LOGIN';
const LOCAL_LOGOUT = 'wnhchl/session/LOCAL_LOGOUT';

const getInitialState = () => {
    const username = getCurrentUser();
    return {
        session: {
            user: username ? {username} : null
        },
        permissions: {}
    };
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = getInitialState();
    switch (action.type) {
    case LOCAL_LOGIN:
        return Object.assign({}, state, {
            session: {user: {username: action.username}}
        });
    case LOCAL_LOGOUT:
        return Object.assign({}, state, {
            session: {user: null}
        });
    default:
        return state;
    }
};

const localLoginSuccess = username => ({type: LOCAL_LOGIN, username});
const localLogout = () => ({type: LOCAL_LOGOUT});

export {
    reducer as default,
    getInitialState as sessionInitialState,
    localLoginSuccess,
    localLogout
};
