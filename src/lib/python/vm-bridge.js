// VM 桥接：Worker 发来的 move/say/wait 等指令 → 主线程 scratch-vm 目标。
// 首批只实现 move / say / wait，其他操作在 python-worker.js 里会返回未注册错误。
// 注意：这个 bridge 故意做得很薄——目标绑定在 startSession 的那刻就确定，
// 之后切换 Scratch 编辑目标不影响运行中的 Python 会话，避免交叉污染。

const SESSION_REGISTRY = new Map(); // sessionId -> {targetId, stopFn}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class VmBridge {
    constructor (vm) {
        this.vm = vm;
    }

    getEditingTarget () {
        if (!this.vm) return null;
        const id = this.vm.editingTarget;
        if (!id) return null;
        const target = (this.vm.runtime && this.vm.runtime.targets &&
            this.vm.runtime.targets[id]) || null;
        return target;
    }

    getTargetById (id) {
        if (!this.vm || !id) return null;
        const runtime = this.vm.runtime;
        if (!runtime || !runtime.targets) return null;
        return runtime.targets[id] || null;
    }

    startSession (sessionId, requestedTargetId) {
        const targetId = requestedTargetId ||
            (this.getEditingTarget() && this.getEditingTarget().id);
        if (!targetId) {
            throw Object.assign(new Error('没有可运行 Python 的 Scratch 目标'), {
                code: 'TARGET_NOT_FOUND'
            });
        }
        const session = {
            sessionId,
            targetId,
            createdAt: Date.now(),
            stopRequested: false
        };
        SESSION_REGISTRY.set(sessionId, session);
        return targetId;
    }

    endSession (sessionId) {
        SESSION_REGISTRY.delete(sessionId);
    }

    getSession (sessionId) {
        return SESSION_REGISTRY.get(sessionId) || null;
    }

    async handleRequest (message) {
        const session = SESSION_REGISTRY.get(message.sessionId);
        if (!session || session.targetId !== message.targetId) {
            throw Object.assign(new Error('目标已删除或会话已失效'), {
                code: 'TARGET_NOT_FOUND'
            });
        }
        const target = this.getTargetById(session.targetId);
        if (!target) {
            throw Object.assign(new Error('Scratch 目标不存在'), {
                code: 'TARGET_NOT_FOUND'
            });
        }

        switch (message.operation) {
        case 'move': {
            const steps = Number(message.args && message.args.steps) || 0;
            const x = target.x || 0;
            const y = target.y || 0;
            target.setXY(x + steps, y);
            return {ok: true, result: {x: target.x, y: target.y}};
        }
        case 'say': {
            const text = String(message.args && message.args.text);
            try {
                target.say(text);
            } catch (err) {
                // 旧版 scratch-vm 没有 target.say，手动触发 SAY block
                if (this.vm && this.vm.runtime && target.startHats) {
                    // 简化版：直接设置气泡变量
                    target.setVar('say', text);
                }
            }
            return {ok: true, result: {text}};
        }
        case 'wait': {
            const seconds = Math.max(0, Number(message.args && message.args.seconds) || 0);
            await sleep(seconds * 1000);
            return {ok: true, result: {waited: seconds}};
        }
        default:
            throw Object.assign(
                new Error(`wnhchl 桥接未注册操作：${message.operation}`),
                {code: 'BRIDGE_OPERATION_NOT_SUPPORTED'}
            );
        }
    }

    destroy () {
        SESSION_REGISTRY.clear();
    }
}

export {VmBridge, sleep};
export default VmBridge;
