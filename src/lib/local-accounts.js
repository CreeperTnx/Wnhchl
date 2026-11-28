// 本地用户系统：账户信息保存在浏览器 localStorage 中，无需联网。
const ACCOUNTS_KEY = 'wnhchl.accounts';
const CURRENT_USER_KEY = 'wnhchl.currentUser';

const readAccounts = () => {
    try {
        return JSON.parse(localStorage.getItem(ACCOUNTS_KEY)) || {};
    } catch (e) {
        return {};
    }
};

const writeAccounts = accounts => {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
};

const hashPassword = async password => {
    const data = new TextEncoder().encode(password);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
};

const validate = (username, password) => {
    if (!username || username.trim().length < 2 || username.trim().length > 20) {
        throw new Error('用户名长度需为 2-20 个字符');
    }
    if (!password || password.length < 4) {
        throw new Error('密码至少需要 4 个字符');
    }
};

const register = async (username, password) => {
    username = (username || '').trim();
    validate(username, password);
    const accounts = readAccounts();
    if (accounts[username]) {
        throw new Error('该用户名已被注册');
    }
    accounts[username] = {
        passwordHash: await hashPassword(password),
        createdAt: Date.now()
    };
    writeAccounts(accounts);
    localStorage.setItem(CURRENT_USER_KEY, username);
    return username;
};

const login = async (username, password) => {
    username = (username || '').trim();
    validate(username, password);
    const accounts = readAccounts();
    const account = accounts[username];
    if (!account || account.passwordHash !== await hashPassword(password)) {
        throw new Error('用户名或密码错误');
    }
    localStorage.setItem(CURRENT_USER_KEY, username);
    return username;
};

const logout = () => {
    localStorage.removeItem(CURRENT_USER_KEY);
};

const getCurrentUser = () => {
    try {
        return localStorage.getItem(CURRENT_USER_KEY) || null;
    } catch (e) {
        return null;
    }
};

export {
    register,
    login,
    logout,
    getCurrentUser
};
