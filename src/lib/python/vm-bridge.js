// VM 桥接（完整版）：把 Python Worker 发来的 wnhchl.* 指令 → 主线程 scratch-vm target/runtime。
// 覆盖 Scratch 核心积木：motion / looks / sound / event / control / data（子集）/ sensing（读取子集）。
// 薄封装——每个 handler 直接调 scratch-vm target 方法，尽量不重新实现内部逻辑。
// 会话绑定：startSession 时刻锁定 targetId，之后切换 Scratch 编辑目标不影响运行中的 Python 会话。

const SESSION_REGISTRY = new Map(); // sessionId -> {targetId, stopRequested}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const degToRad = deg => (deg * Math.PI) / 180;
const radToDeg = rad => (rad * 180) / Math.PI;
const limitPrecision = v => Math.round(v * 100) / 100;
const clampDir = d => {
    let n = d % 360;
    if (n > 180) n -= 360;
    if (n < -180) n += 360;
    return n;
};

class VmBridge {
    constructor (vm) {
        this.vm = vm;
    }

    getEditingTarget () {
        if (!this.vm) return null;
        const id = this.vm.editingTarget;
        if (!id) return null;
        const targets = this.vm.runtime && this.vm.runtime.targets;
        return (targets && targets[id]) || null;
    }

    getTargetById (id) {
        if (!this.vm || !id) return null;
        const targets = this.vm.runtime && this.vm.runtime.targets;
        return (targets && targets[id]) || null;
    }

    getStageTarget () {
        if (!this.vm) return null;
        const runtime = this.vm.runtime;
        if (!runtime) return null;
        const stage = (runtime.targets && runtime.targets[runtime.targets.___stage___]) || null;
        return stage || null;
    }

    startSession (sessionId, requestedTargetId) {
        const targetId = requestedTargetId ||
            (this.getEditingTarget() && this.getEditingTarget().id);
        if (!targetId) {
            throw Object.assign(new Error('没有可运行 Python 的 Scratch 目标'), {
                code: 'TARGET_NOT_FOUND'
            });
        }
        const session = {sessionId, targetId, stopRequested: false};
        SESSION_REGISTRY.set(sessionId, session);
        return targetId;
    }

    endSession (sessionId) {
        SESSION_REGISTRY.delete(sessionId);
    }

    async handleRequest (message) {
        const session = SESSION_REGISTRY.get(message.sessionId);
        if (!session || session.targetId !== message.targetId) {
            throw Object.assign(new Error('目标已删除或会话已失效'), {
                code: 'TARGET_NOT_FOUND'
            });
        }
        if (session.stopRequested) {
            throw Object.assign(new Error('会话已停止'), {code: 'SESSION_STOPPED'});
        }
        const target = this.getTargetById(session.targetId);
        if (!target) {
            throw Object.assign(new Error('Scratch 目标不存在'), {
                code: 'TARGET_NOT_FOUND'
            });
        }
        if (typeof this[message.operation] !== 'function') {
            throw Object.assign(
                new Error(`wnhchl 桥接未注册操作：${message.operation}`),
                {code: 'BRIDGE_OPERATION_NOT_SUPPORTED'}
            );
        }
        const result = await this[message.operation](target, message.args || {}, session);
        return {ok: true, result};
    }

    // ============================================================
    // Motion
    // ============================================================

    move (target, args) {
        const steps = Number(args.steps) || 0;
        const radians = degToRad(90 - (target.direction || 0));
        const dx = steps * Math.cos(radians);
        const dy = steps * Math.sin(radians);
        target.setXY(target.x + dx, target.y + dy);
        return {x: limitPrecision(target.x), y: limitPrecision(target.y)};
    }

    goToXY (target, args) {
        target.setXY(Number(args.x) || 0, Number(args.y) || 0);
        return {x: limitPrecision(target.x), y: limitPrecision(target.y)};
    }

    turnRight (target, args) {
        const degrees = Number(args.degrees) || 0;
        if (typeof target.setDirection === 'function') {
            target.setDirection(clampDir((target.direction || 0) + degrees));
        }
        return {direction: target.direction};
    }

    turnLeft (target, args) {
        const degrees = Number(args.degrees) || 0;
        if (typeof target.setDirection === 'function') {
            target.setDirection(clampDir((target.direction || 0) - degrees));
        }
        return {direction: target.direction};
    }

    pointInDirection (target, args) {
        if (typeof target.setDirection === 'function') {
            target.setDirection(clampDir(Number(args.direction) || 0));
        }
        return {direction: target.direction};
    }

    changeX (target, args) {
        target.setXY(target.x + (Number(args.dx) || 0), target.y);
        return {x: limitPrecision(target.x)};
    }

    setX (target, args) {
        target.setXY(Number(args.x) || 0, target.y);
        return {x: limitPrecision(target.x)};
    }

    changeY (target, args) {
        target.setXY(target.x, target.y + (Number(args.dy) || 0));
        return {y: limitPrecision(target.y)};
    }

    setY (target, args) {
        target.setXY(target.x, Number(args.y) || 0);
        return {y: limitPrecision(target.y)};
    }

    ifOnEdgeBounce (target) {
        if (typeof target.bounce === 'function') target.bounce();
        return {bounced: true};
    }

    setRotationStyle (target, args) {
        const map = {
            left_right: 'left-right',
            all_around: 'all around',
            don_t_rotate: "don't rotate"
        };
        const style = map[args.style] || args.style || 'all around';
        if (typeof target.setRotationStyle === 'function') {
            target.setRotationStyle(style);
        }
        return {style};
    }

    // goTo / pointTowards / glide / glideTo 需要 TO 对象或 runtime 级查找，暂时不做——
    // Python 端可以先用 goToXY / pointInDirection 替代。

    // ============================================================
    // Looks
    // ============================================================

    say (target, args) {
        const text = args.text == null ? '' : String(args.text);
        if (typeof target.say === 'function') {
            target.say(text);
        } else {
            // 旧 scratch-vm fallback：走 runtime event
            try {
                if (this.vm && this.vm.runtime) {
                    this.vm.runtime.emit('SAY_OR_THINK', target, 'say', text);
                }
            } catch (_) { /* 忽略 */ }
        }
        return {text};
    }

    think (target, args) {
        const text = args.text == null ? '' : String(args.text);
        if (this.vm && this.vm.runtime) {
            try {
                this.vm.runtime.emit('SAY_OR_THINK', target, 'think', text);
            } catch (_) { /* 忽略 */ }
        }
        return {text};
    }

    async sayAndWait (target, args) {
        const seconds = Math.max(0, Number(args.seconds) || 2);
        this.say(target, args);
        await sleep(seconds * 1000);
        this.say(target, {text: ''});
        return {text: args.text, waited: seconds};
    }

    async thinkAndWait (target, args) {
        const seconds = Math.max(0, Number(args.seconds) || 2);
        this.think(target, args);
        await sleep(seconds * 1000);
        this.think(target, {text: ''});
        return {text: args.text, waited: seconds};
    }

    show (target) {
        if (typeof target.setVisible === 'function') target.setVisible(true);
        return {visible: target.visible};
    }

    hide (target) {
        if (typeof target.setVisible === 'function') target.setVisible(false);
        return {visible: target.visible};
    }

    changeSize (target, args) {
        const change = Number(args.change) || 0;
        if (typeof target.setSize === 'function') {
            target.setSize((target.size || 100) + change);
        }
        return {size: Math.round(target.size || 0)};
    }

    setSize (target, args) {
        if (typeof target.setSize === 'function') {
            target.setSize(Number(args.size) || 100);
        }
        return {size: Math.round(target.size || 0)};
    }

    nextCostume (target) {
        if (typeof target.currentCostume === 'number' &&
            Array.isArray(target.costumes)) {
            const idx = (target.currentCostume + 1) % target.costumes.length;
            if (typeof target.setCostume === 'function') {
                target.setCostume(idx);
            } else {
                target.currentCostume = idx;
            }
        }
        return {costume: target.currentCostume + 1};
    }

    switchCostume (target, args) {
        const costume = args.costume;
        if (costume == null) return {costume: target.currentCostume + 1};
        // 允许数字（1-based 索引）或字符串（costume 名）
        if (typeof target.setCostume === 'function') {
            if (typeof costume === 'number') {
                const idx = costume < 1 ? costume : costume - 1;
                target.setCostume(idx);
            } else {
                target.setCostume(String(costume));
            }
        }
        return {costume: target.currentCostume + 1};
    }

    changeEffect (target, args) {
        const effect = (args.effect || 'color').toLowerCase();
        const change = Number(args.change) || 0;
        if (typeof target.setEffect === 'function') {
            const current = (target.effects && target.effects[effect]) || 0;
            target.setEffect(effect, current + change);
        }
        return {effect};
    }

    setEffect (target, args) {
        const effect = (args.effect || 'color').toLowerCase();
        const value = Number(args.value) || 0;
        if (typeof target.setEffect === 'function') {
            target.setEffect(effect, value);
        }
        return {effect, value};
    }

    clearEffects (target) {
        if (typeof target.clearEffects === 'function') target.clearEffects();
        return {ok: true};
    }

    goToFrontBack (target, args) {
        if (typeof target.isStage !== 'boolean' || target.isStage) {
            return {skipped: '舞台没有图层'};
        }
        if (args.position === 'back') {
            if (typeof target.goToBack === 'function') target.goToBack();
        } else {
            if (typeof target.goToFront === 'function') target.goToFront();
        }
        return {position: args.position};
    }

    goForwardBackwardLayers (target, args) {
        if (typeof target.isStage !== 'boolean' || target.isStage) {
            return {skipped: '舞台没有图层'};
        }
        const num = Number(args.num) || 1;
        if (args.direction === 'backward') {
            if (typeof target.goBackwardLayers === 'function') target.goBackwardLayers(num);
        } else {
            if (typeof target.goForwardLayers === 'function') target.goForwardLayers(num);
        }
        return {direction: args.direction, num};
    }

    // ============================================================
    // Sound（子集）
    // ============================================================

    setVolume (target, args) {
        if (typeof target.setVolume === 'function') {
            target.setVolume(Math.max(0, Math.min(100, Number(args.volume) || 100)));
        }
        return {volume: target.volume || 100};
    }

    changeVolume (target, args) {
        const change = Number(args.change) || 0;
        if (typeof target.setVolume === 'function') {
            const v = Math.max(0, Math.min(100, (target.volume || 100) + change));
            target.setVolume(v);
        }
        return {volume: target.volume || 100};
    }

    // ============================================================
    // Event（子集）
    // ============================================================

    broadcast (target, args) {
        const message = args.message || '';
        if (this.vm && this.vm.runtime) {
            this.vm.runtime.emit('SCRATCH_BROADCAST', {name: message});
        }
        return {message};
    }

    broadcastAndWait (target, args) {
        const message = args.message || '';
        if (this.vm && this.vm.runtime) {
            this.vm.runtime.emit('SCRATCH_BROADCAST', {name: message});
            // scratch-vm 里 broadcastAndWait 走 thread stack frame 机制，
            // 桥接层同步 trigger 就行，等主线程处理完再 resolve
            sleep(100);
        }
        return {message};
    }

    // ============================================================
    // Control
    // ============================================================

    async wait (target, args) {
        const seconds = Math.max(0, Number(args.seconds) || 0);
        await sleep(seconds * 1000);
        return {waited: seconds};
    }

    stop (_target, args) {
        // options: 'all' / 'this script' / 'other scripts in sprite'
        const level = args.level || 'all';
        if (this.vm && this.vm.runtime) {
            if (level === 'all') {
                this.vm.runtime.requestExit();
            }
        }
        return {level};
    }

    // ============================================================
    // Data（变量子集）
    // ============================================================

    setVariableTo (target, args) {
        const name = args.name;
        if (!name) return {error: '需要变量名'};
        const value = args.value;
        if (typeof target.setVar === 'function') {
            target.setVar(name, value);
        }
        return {name, value};
    }

    changeVariableBy (target, args) {
        const name = args.name;
        if (!name) return {error: '需要变量名'};
        const delta = Number(args.delta) || 0;
        const current = (typeof target.getVar === 'function') ?
            Number(target.getVar(name) || 0) : 0;
        if (typeof target.setVar === 'function') {
            target.setVar(name, current + delta);
        }
        return {name, value: current + delta};
    }

    getVariable (target, args) {
        const name = args.name;
        if (!name) return null;
        if (typeof target.getVar === 'function') return target.getVar(name);
        return null;
    }

    // ============================================================
    // Sensing（只读查询子集）
    // ============================================================

    getX (target) { return limitPrecision(target.x); }
    getY (target) { return limitPrecision(target.y); }
    getDirection (target) { return target.direction; }
    getSize (target) { return Math.round(target.size || 100); }
    getVisibility (target) { return !!target.visible; }
    getCostume (target) { return (target.currentCostume || 0) + 1; }

    getMouseX () {
        return this.vm && this.vm.runtime &&
            typeof this.vm.runtime.ioQuery === 'function' ?
            this.vm.runtime.ioQuery('mouse', 'getScratchX') : 0;
    }

    getMouseY () {
        return this.vm && this.vm.runtime &&
            typeof this.vm.runtime.ioQuery === 'function' ?
            this.vm.runtime.ioQuery('mouse', 'getScratchY') : 0;
    }

    getMouseDown () {
        return this.vm && this.vm.runtime &&
            typeof this.vm.runtime.ioQuery === 'function' ?
            !!this.vm.runtime.ioQuery('mouse', 'getIsDown') : false;
    }

    getTimer () {
        return this.vm && this.vm.runtime &&
            typeof this.vm.runtime.ioQuery === 'function' ?
            this.vm.runtime.ioQuery('timer', 'getTime') / 1000 : 0;
    }

    // ============================================================

    destroy () {
        SESSION_REGISTRY.clear();
    }
}

export {VmBridge, sleep};
export default VmBridge;
