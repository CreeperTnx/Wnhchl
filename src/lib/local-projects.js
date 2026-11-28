// 本地项目库：项目以 sb3（base64）形式保存在浏览器 localStorage 中，按用户区分。
const PROJECTS_KEY = 'wnhchl.projects';

const readAll = () => {
    try {
        return JSON.parse(localStorage.getItem(PROJECTS_KEY)) || {};
    } catch (e) {
        return {};
    }
};

const writeAll = all => {
    try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(all));
    } catch (e) {
        throw new Error('本地存储空间不足，请删除部分项目后重试');
    }
};

const uint8ArrayToBase64 = data => {
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
};

const base64ToUint8Array = base64 => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

const listProjects = username => {
    const all = readAll();
    const projects = all[username] || [];
    // 列表不携带文件内容，避免大对象拷贝
    return projects.map(({id, name, updatedAt}) => ({id, name, updatedAt}));
};

const saveProject = (username, name, base64Data) => {
    const all = readAll();
    const projects = all[username] || [];
    const existing = projects.find(p => p.name === name);
    if (existing) {
        existing.data = base64Data;
        existing.updatedAt = Date.now();
    } else {
        projects.push({
            id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
            name,
            data: base64Data,
            updatedAt: Date.now()
        });
    }
    all[username] = projects;
    writeAll(all);
};

const getProjectData = (username, id) => {
    const all = readAll();
    const project = (all[username] || []).find(p => p.id === id);
    return project ? project.data : null;
};

const deleteProject = (username, id) => {
    const all = readAll();
    all[username] = (all[username] || []).filter(p => p.id !== id);
    writeAll(all);
};

export {
    uint8ArrayToBase64,
    base64ToUint8Array,
    listProjects,
    saveProject,
    getProjectData,
    deleteProject
};
