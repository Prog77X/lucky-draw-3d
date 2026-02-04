/**
 * 年会抽奖系统主程序
 */

import { PRIZES_CONFIG, PARTICIPANTS } from './config.js';

// 从全局作用域获取 MediaPipe 类（通过 CDN 加载）
const getHandsClass = () => window.Hands || (typeof Hands !== 'undefined' ? Hands : null);
const getCameraClass = () => window.Camera || (typeof Camera !== 'undefined' ? Camera : null);

/** 核心配置 */
const CONFIG = {
    cardWidth: 3.2, 
    cardHeight: 5.5, 
    spacing: 4, 
    camZ: 14,
    colors: { primary: 0x00aaff, glow: 0x0088ff, bg: 0x000205 }
};


const STATE = {
    mode: 'NONE', 
    phase: 'BROWSING', 
    scroll: 0, 
    targetScroll: 0, 
    selectedIndex: 0,
    cursor: { x: 0, y: 0, active: false, isFist: false },
    cursorTimeout: null,
    revealTime: 0,
    currentPrize: null, 
    prizes: [],  // 奖项列表
    participants: [],  // 可参与抽奖的人员（已排除已抽取的）
    drawnList: []  // 已抽取的人员 [{id, name, prizeId, prizeName, timestamp}]
};

let scene, camera, renderer, clock;
let cardMeshes = [];
let chargeParticles, explosionSystem, ashSystem;
let hands, cameraInput;
let isVideoPlaying = false;

// 保存状态到 localStorage
function saveState() {
    try {
        localStorage.setItem('luckyDraw_drawnList', JSON.stringify(STATE.drawnList));
        localStorage.setItem('luckyDraw_currentPrizeId', STATE.currentPrize ? STATE.currentPrize.id : null);
        console.log('状态已保存到本地存储');
    } catch (e) {
        console.error('保存状态失败:', e);
    }
}

// 从 localStorage 恢复状态
function loadState() {
    try {
        const savedDrawnList = localStorage.getItem('luckyDraw_drawnList');
        if (savedDrawnList) {
            STATE.drawnList = JSON.parse(savedDrawnList);
            console.log('已恢复', STATE.drawnList.length, '条中奖记录');
        }
        
        const savedPrizeId = localStorage.getItem('luckyDraw_currentPrizeId');
        return savedPrizeId;
    } catch (e) {
        console.error('恢复状态失败:', e);
        return null;
    }
}

// 重置所有状态
function resetState() {
    if (confirm('确定要重置所有中奖记录吗？此操作不可恢复！')) {
        try {
            localStorage.removeItem('luckyDraw_drawnList');
            localStorage.removeItem('luckyDraw_currentPrizeId');
            STATE.drawnList = [];
            
            // 重新初始化配置
            STATE.prizes = JSON.parse(JSON.stringify(PRIZES_CONFIG));
            STATE.participants = JSON.parse(JSON.stringify(PARTICIPANTS));
            
            // 清空历史记录显示
            document.getElementById('history-list').innerHTML = '';
            
            // 重新渲染
            renderPrizeList();
            
            // 默认选择奖项（按分组逻辑：第一部分从下往上，第二部分从上往下）
            const defaultPrize = getDefaultPrize();
            if (defaultPrize) {
                selectPrize(defaultPrize.id);
            }
            
            // 如果已经启动，重置所有卡片为空
            if (cardMeshes.length > 0) {
                cardMeshes.forEach(mesh => {
                    // 重置卡片内容
                    const ctx = mesh.userData.frontCtx;
                    const canvas = mesh.userData.frontCanvas;
                    if (ctx && canvas) {
                        ctx.clearRect(0, 0, canvas.width, canvas.height);
                        // 重新绘制背景（不绘制名字）
                        if (mesh.userData.frontImage && mesh.userData.frontImage.complete) {
                            try {
                                ctx.drawImage(mesh.userData.frontImage, 0, 0, 512, 800);
                            } catch (e) {
                                const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
                                frontBgG.addColorStop(0, '#001a33');
                                frontBgG.addColorStop(1, '#000810');
                                ctx.fillStyle = frontBgG;
                                ctx.fillRect(0, 0, 512, 800);
                            }
                        } else {
                            const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
                            frontBgG.addColorStop(0, '#001a33');
                            frontBgG.addColorStop(1, '#000810');
                            ctx.fillStyle = frontBgG;
                            ctx.fillRect(0, 0, 512, 800);
                        }
                        mesh.userData.frontTex.needsUpdate = true;
                        mesh.userData.id = null;
                        mesh.userData.name = '';
                        mesh.userData.isEmpty = true;
                        mesh.rotation.y = Math.PI;
                        mesh.scale.setScalar(1);
                    }
                });
            }
            
            alert('已重置所有中奖记录！');
        } catch (e) {
            console.error('重置状态失败:', e);
            alert('重置失败，请刷新页面重试');
        }
    }
}

// 初始化配置
function initConfig() {
    STATE.prizes = JSON.parse(JSON.stringify(PRIZES_CONFIG));
    STATE.participants = JSON.parse(JSON.stringify(PARTICIPANTS));
    
    // 从 localStorage 恢复状态
    const savedPrizeId = loadState();
    
    // 恢复历史记录显示
    STATE.drawnList.forEach(item => {
        const person = { id: item.id, name: item.name };
        const prize = STATE.prizes.find(p => p.id === item.prizeId);
        if (prize) {
            addToHistory(person, prize, false);
        }
    });
    
    // 渲染奖项列表
    renderPrizeList();
    
    // 恢复或默认选择奖项
    if (savedPrizeId) {
        const savedPrize = STATE.prizes.find(p => p.id === savedPrizeId);
        if (savedPrize) {
            const drawn = STATE.drawnList.filter(d => d.prizeId === savedPrizeId).length;
            if (drawn < savedPrize.count) {
                selectPrize(savedPrizeId);
            } else {
                // 如果保存的奖项已抽完，选择下一个有剩余名额的奖项（按分组顺序）
                const nextPrize = getNextAvailablePrize();
                if (nextPrize) {
                    selectPrize(nextPrize.id);
                } else if (STATE.prizes.length > 0) {
                    // 如果所有奖项都抽完，选择默认奖项
                    selectPrize(getDefaultPrize().id);
                }
            }
        } else if (STATE.prizes.length > 0) {
            selectPrize(getDefaultPrize().id);
        }
    } else if (STATE.prizes.length > 0) {
        // 默认选择：第一部分从下往上（最后一个），第二部分从上往下（第一个）
        selectPrize(getDefaultPrize().id);
    }
    
    // 检查摄像头是否可用
    const isLocalhost = window.location.hostname === 'localhost' || 
                       window.location.hostname === '127.0.0.1' ||
                       window.location.hostname === '[::1]';
    const isHTTPS = window.location.protocol === 'https:';
    const cameraAvailable = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (isHTTPS || isLocalhost);
    
    // 显示启动按钮
    document.getElementById('loading-msg').style.display = 'none';
    
    // 根据摄像头可用性显示按钮
    const btnCamera = document.getElementById('btn-camera');
    const btnMouse = document.getElementById('btn-mouse');
    const cameraTip = document.querySelector('#start-screen > div:last-child');
    const btnSwitch = document.getElementById('btn-switch');
    
    if (cameraAvailable) {
        btnCamera.style.display = 'block';
        if (cameraTip) {
            cameraTip.textContent = '注：摄像头模式需允许浏览器权限';
            cameraTip.style.color = '#666';
        }
        // 显示切换按钮
        if (btnSwitch) {
            btnSwitch.style.display = 'block';
        }
    } else {
        // 摄像头不可用，隐藏按钮并显示提示
        btnCamera.style.display = 'none';
        if (cameraTip) {
            if (!isHTTPS && !isLocalhost) {
                cameraTip.innerHTML = '⚠️ 摄像头模式需要 HTTPS 或 localhost<br/>当前使用 HTTP，建议使用鼠标模式';
            } else {
                cameraTip.textContent = '⚠️ 摄像头功能不可用，请使用鼠标模式';
            }
            cameraTip.style.color = '#ff6b6b';
        }
        // 隐藏切换按钮（因为只能使用鼠标模式）
        if (btnSwitch) {
            btnSwitch.style.display = 'none';
        }
    }
    
    btnMouse.style.display = 'block';
}

// 渲染奖项列表
function renderPrizeList() {
    const listEl = document.getElementById('prize-list');
    listEl.innerHTML = '';
    
    STATE.prizes.forEach(prize => {
        const drawn = STATE.drawnList.filter(d => d.prizeId === prize.id).length;
        const remaining = Math.max(0, prize.count - drawn);
        const isActive = STATE.currentPrize && STATE.currentPrize.id === prize.id;
        
        const item = document.createElement('div');
        item.className = 'prize-item' + (isActive ? ' active' : '');
        item.innerHTML = `
            <div class="prize-name">${prize.name}</div>
            <div class="prize-info">
                已抽取: <span class="prize-count">${drawn}/${prize.count}</span> | 
                剩余: <span class="prize-count">${remaining}</span>
            </div>
        `;
        item.onclick = () => selectPrize(prize.id);
        listEl.appendChild(item);
    });
}

// 选择奖项
function selectPrize(prizeId) {
    const prize = STATE.prizes.find(p => p.id === prizeId);
    if (!prize) {
        // 如果找不到奖项，尝试选择第一个奖项
        if (STATE.prizes.length > 0) {
            STATE.currentPrize = STATE.prizes[0];
            renderPrizeList();
        }
        return;
    }
    
    // 设置当前奖项（即使已抽完也要设置，这样用户可以看到状态）
    STATE.currentPrize = prize;
    renderPrizeList();
    
    // 检查是否还有剩余名额
    const drawn = STATE.drawnList.filter(d => d.prizeId === prizeId).length;
    if (drawn >= prize.count) {
        // 奖项已抽完，但不阻止选择，用户可以查看状态
        // 确保状态回到BROWSING，这样用户可以继续操作
        STATE.phase = 'BROWSING';
        updateStatusText("FINISHED");
        return;
    }
    
    // 更新可参与抽奖的人员（排除已抽取的）
    updateParticipantPool();
    
    // 初始化卡片池（如果还没有）
    if (cardMeshes.length === 0) {
        initCardPool();
    }
    
    // 确保状态是BROWSING
    STATE.phase = 'BROWSING';
    updateStatusText("BROWSING");
}

// 更新可参与抽奖的人员池（排除已抽取的）
function updateParticipantPool() {
    const drawnIds = STATE.drawnList.map(d => d.id);
    STATE.participants = PARTICIPANTS.filter(p => !drawnIds.includes(p.id));
}

// 获取默认奖项：第一部分从下往上（最后一个），第二部分从上往下（第一个）
function getDefaultPrize() {
    if (!STATE.prizes || STATE.prizes.length === 0) {
        return null;
    }
    
    // 确保所有奖项都有 group 字段（默认值为 1）
    STATE.prizes.forEach(p => {
        if (!p.group) {
            p.group = 1;
        }
    });
    
    // 第一部分（group: 1）：从下往上，返回最后一个
    const group1Prizes = STATE.prizes.filter(p => (p.group || 1) === 1);
    if (group1Prizes.length > 0) {
        // 返回第一部分最后一个奖项
        return group1Prizes[group1Prizes.length - 1];
    }
    
    // 第二部分（group: 2）：从上往下，返回第一个
    const group2Prizes = STATE.prizes.filter(p => (p.group || 2) === 2);
    if (group2Prizes.length > 0) {
        return group2Prizes[0];
    }
    
    // 如果没有分组，返回第一个奖项
    return STATE.prizes[0] || null;
}

// 获取下一个有剩余名额的奖项（按分组顺序）
function getNextAvailablePrize() {
    if (!STATE.currentPrize || !STATE.prizes || STATE.prizes.length === 0) {
        return getDefaultPrize();
    }
    
    // 确保所有奖项都有 group 字段（默认值为 1）
    STATE.prizes.forEach(p => {
        if (!p.group) {
            p.group = 1;
        }
    });
    
    const currentPrize = STATE.currentPrize;
    const currentGroup = currentPrize.group || 1;
    const currentIndex = STATE.prizes.findIndex(p => p.id === currentPrize.id);
    
    if (currentIndex === -1) {
        return getDefaultPrize();
    }
    
    // 获取当前分组的所有奖项（保持原始顺序）
    const groupPrizes = STATE.prizes.filter(p => (p.group || 1) === currentGroup);
    const groupIndices = groupPrizes.map(p => STATE.prizes.findIndex(prize => prize.id === p.id));
    
    // 在当前分组内查找下一个有剩余名额的奖项
    if (currentGroup === 1) {
        // 第一部分：从下往上（从后往前）
        // 从当前奖项的前一个开始，向前查找
        const currentGroupIndex = groupIndices.indexOf(currentIndex);
        for (let i = currentGroupIndex - 1; i >= 0; i--) {
            const prize = groupPrizes[i];
            const drawn = STATE.drawnList.filter(d => d.prizeId === prize.id).length;
            if (drawn < prize.count) {
                return prize;
            }
        }
    } else {
        // 第二部分：从上往下（从前往后）
        // 从当前奖项的后一个开始，向后查找
        const currentGroupIndex = groupIndices.indexOf(currentIndex);
        for (let i = currentGroupIndex + 1; i < groupPrizes.length; i++) {
            const prize = groupPrizes[i];
            const drawn = STATE.drawnList.filter(d => d.prizeId === prize.id).length;
            if (drawn < prize.count) {
                return prize;
            }
        }
    }
    
    // 如果当前分组已抽完，切换到下一个分组
    if (currentGroup === 1) {
        // 第一部分抽完，切换到第二部分（从上往下）
        const group2Prizes = STATE.prizes.filter(p => (p.group || 2) === 2);
        for (const prize of group2Prizes) {
            const drawn = STATE.drawnList.filter(d => d.prizeId === prize.id).length;
            if (drawn < prize.count) {
                return prize;
            }
        }
    }
    
    // 所有奖项都已抽完
    return null;
}

// 1. 初始化 3D 场景
function initThree() {
    const container = document.getElementById('canvas-container');
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(CONFIG.colors.bg, 0.02);
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.z = CONFIG.camZ;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    
    scene.add(new THREE.AmbientLight(CONFIG.colors.primary, 0.3));
    const pLight = new THREE.PointLight(CONFIG.colors.glow, 2, 50);
    pLight.position.set(0, 5, 10);
    scene.add(pLight);
    const grid = new THREE.GridHelper(100, 40, 0x003355, 0x001122);
    grid.position.y = -6; 
    scene.add(grid);

    clock = new THREE.Clock();
    chargeParticles = new ChargeEffect();
    
    // 初始化固定数量的卡片（50张）
    initCardPool();
    
    animate();
    
    // 监听窗口
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // 鼠标输入监听
    let isMouseDown = false;
    let mouseStartY = null;
    let mouseStartTime = null;
    
    document.addEventListener('mousemove', e => {
        if (STATE.mode === 'MOUSE') {
            STATE.cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
            STATE.cursor.y = -(e.clientY / window.innerHeight) * 2 + 1;
            
            // 检测向上滑动（在REVEALED状态下）
            if (STATE.phase === 'REVEALED' && isMouseDown && mouseStartY !== null) {
                const yDiff = mouseStartY - e.clientY; // 向上滑动为正值
                const timeDiff = Date.now() - mouseStartTime;
                
                // 向上滑动超过阈值（50px）且时间合理（小于500ms）
                if (yDiff > 50 && timeDiff < 500) {
                    handleDissolveTrigger();
                    mouseStartY = null; // 重置，避免重复触发
                }
            }
            
            updateCursorUI(e.clientX, e.clientY, false);
        }
    });
    document.addEventListener('mousedown', (e) => {
        // 如果点击的是按钮或其他UI元素，不处理
        if (e.target.tagName === 'BUTTON' || e.target.closest('button') || e.target.closest('.prize-item')) {
            return;
        }
        
        if (STATE.mode === 'MOUSE' && !STATE.isResetting) {
            isMouseDown = true;
            mouseStartY = e.clientY;
            mouseStartTime = Date.now();
            
            // 在BROWSING状态下，点击触发CHARGING状态
            if (STATE.phase === 'BROWSING' && cardMeshes.length > 0) {
                STATE.cursor.isFist = true;
                STATE.phase = 'CHARGING';
                updateStatusText("CHARGING");
            }
            
            updateCursorUI(e.clientX, e.clientY, true);
        }
    });
    document.addEventListener('mouseup', (e) => {
        // 如果点击的是按钮或其他UI元素，不处理
        if (e.target.tagName === 'BUTTON' || e.target.closest('button') || e.target.closest('.prize-item')) {
            return;
        }
        
        if (STATE.mode === 'MOUSE' && !STATE.isResetting) {
            isMouseDown = false;
            
            // 在CHARGING状态下，释放鼠标触发抽取
            if (STATE.phase === 'CHARGING') {
                STATE.cursor.isFist = false;
                triggerReveal();
            }
            
            // 在REVEALED状态下，检查是否是向上滑动
            if (STATE.phase === 'REVEALED' && mouseStartY !== null) {
                const yDiff = mouseStartY - e.clientY; // 向上滑动为正值
                const timeDiff = Date.now() - mouseStartTime;
                
                // 向上滑动超过阈值（50px）且时间合理（小于500ms）
                if (yDiff > 50 && timeDiff < 500) {
                    handleDissolveTrigger();
                }
            }
            
            mouseStartY = null;
            mouseStartTime = null;
            updateCursorUI(e.clientX, e.clientY, false);
        }
    });
}

// 2. 启动系统
async function startSystem(mode) {
    if (!STATE.currentPrize) {
        alert('请先选择一个奖项！');
        return;
    }
    
    document.getElementById('start-screen').style.display = 'none';
    STATE.mode = mode;
    updateStatusText("BROWSING");

    if (mode === 'CAMERA') {
        // 检查是否支持摄像头访问
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            const isLocalhost = window.location.hostname === 'localhost' || 
                               window.location.hostname === '127.0.0.1' ||
                               window.location.hostname === '[::1]';
            const isHTTPS = window.location.protocol === 'https:';
            
            let errorMsg = "摄像头功能不可用。\n\n";
            if (!isHTTPS && !isLocalhost) {
                errorMsg += "原因：浏览器安全策略要求使用 HTTPS 或 localhost 才能访问摄像头。\n\n";
                errorMsg += "解决方案：\n";
                errorMsg += "1. 使用 HTTPS 协议部署（推荐）\n";
                errorMsg += "2. 使用 localhost 访问（开发环境）\n";
                errorMsg += "3. 使用鼠标模式（当前可用）";
            } else {
                errorMsg += "可能的原因：\n";
                errorMsg += "1. 浏览器不支持摄像头 API\n";
                errorMsg += "2. 摄像头权限被拒绝\n";
                errorMsg += "3. 没有可用的摄像头设备";
            }
            
            alert(errorMsg);
            STATE.mode = 'MOUSE';
            return;
        }
        
        try {
            await setupCamera();
        } catch (e) {
            let errorMsg = "摄像头启动失败，自动切换到鼠标模式。\n\n";
            if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') {
                errorMsg += "原因：摄像头权限被拒绝。\n";
                errorMsg += "解决：请在浏览器设置中允许摄像头权限。";
            } else if (e.name === 'NotFoundError' || e.name === 'DevicesNotFoundError') {
                errorMsg += "原因：未找到可用的摄像头设备。\n";
                errorMsg += "解决：请检查摄像头是否已连接。";
            } else if (e.message && e.message.includes('mediaDevices')) {
                errorMsg += "原因：浏览器不支持摄像头 API 或需要 HTTPS。\n";
                errorMsg += "解决：请使用 HTTPS 协议或 localhost 访问。";
            } else {
                errorMsg += "错误信息：" + (e.message || '未知错误');
            }
            alert(errorMsg);
            STATE.mode = 'MOUSE';
        }
    }
}

// 3. 摄像头设置（使用Camera工具类，参考代码的方法）
async function setupCamera() {
    const video = document.querySelector('.input_video');
    
    // 如果摄像头已经在运行，先停止
    if (cameraInput) {
        try {
            await cameraInput.stop();
        } catch (e) {
            console.warn('停止旧摄像头失败:', e);
        }
        cameraInput = null;
    }
    
    // MediaPipe Hands 对象不支持多次初始化，如果已存在且正常工作，就复用它
    // 只在 hands 对象不存在时才创建新的
    if (!hands) {
        try {
            console.log('创建新的 Hands 对象...');
            // 确保 Hands 类已加载（从 window 或全局作用域获取）
            const HandsClass = getHandsClass();
            if (!HandsClass) {
                throw new Error('MediaPipe Hands 库未加载，请检查 CDN 链接。确保 index.html 中的脚本已加载。');
            }
            // 创建新的 Hands 对象
            // locateFile 用于定位 MediaPipe Hands 所需的 wasm 和资源文件
            hands = new HandsClass({
                locateFile: (file) => {
                    // 所有 MediaPipe Hands 资源文件都在 /js/ 目录下
                    // 使用相对路径以适配 GitHub Pages 的 base path
                    const basePath = import.meta.env.BASE_URL || '/';
                    return `${basePath}js/${file}`;
                }
            });
            
            // 降低modelComplexity以减少内存使用
            hands.setOptions({ 
                maxNumHands: 1, 
                modelComplexity: 0,  // 0 = 轻量级，减少内存使用
                minDetectionConfidence: 0.6, 
                minTrackingConfidence: 0.5 
            });
            
            // 设置结果回调
            hands.onResults(onHandResults);
            console.log('Hands 对象创建成功');
        } catch (err) {
            console.error("创建 Hands 对象失败:", err);
            // 注意：即使创建失败也不要设置为 null，避免后续再次创建时出错
            throw err;
        }
    } else {
        // 如果 hands 对象已存在，确保回调已设置
        console.log('复用现有的 Hands 对象');
        try {
            hands.onResults(onHandResults);
        } catch (e) {
            console.warn('重新设置回调失败:', e);
        }
    }
    
    try {
        // 确保 Camera 类已加载（从 window 或全局作用域获取）
        const CameraClass = getCameraClass();
        if (!CameraClass) {
            throw new Error('MediaPipe Camera 库未加载，请检查 CDN 链接。确保 index.html 中的脚本已加载。');
        }
        // 使用Camera工具类，参考代码的方法
        cameraInput = new CameraClass(video, {
            onFrame: async () => {
                if (hands && STATE.mode === 'CAMERA') {
                    await hands.send({ image: video });
                }
            },
            width: 320,
            height: 240
        });
        
        await cameraInput.start();
        isVideoPlaying = true;
        console.log('摄像头启动成功');
    } catch (err) {
        console.error("摄像头启动失败:", err);
        // 清理失败的对象
        cameraInput = null;
        isVideoPlaying = false;
        // 注意：不要清理 hands 对象，因为它可能还在使用
        throw err;
    }
}

// 4. 手势逻辑（参考代码的方法）
function onHandResults(results) {
    if (STATE.mode !== 'CAMERA') return;

    const handCursor = document.getElementById('hand-cursor');
    
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        
        // 使用索引 9 (中指根部 MCP) 作为手掌中心
        const palmX = landmarks[9].x;
        const palmY = landmarks[9].y;
        
        // 映射坐标 (MediaPipe x是反的? 需要检查 mirror)
        // 视频是镜像的，所以 landmarks.x 0在左边（对应画面的右边）
        // 我们在CSS里 flip了 video，所以这里要把 x 反过来匹配屏幕视觉
        // 确保坐标在有效范围内，避免超出屏幕或停留在按钮位置
        let screenX = Math.max(0, Math.min(window.innerWidth - 1, (1 - palmX) * window.innerWidth));
        let screenY = Math.max(0, Math.min(window.innerHeight - 1, palmY * window.innerHeight));
        
        // 手势识别逻辑（先处理手势识别，再决定是否更新光标位置）
        // 检测向上滑动：记录手的位置历史，检测y坐标持续减小
        const currentY = palmY; // MediaPipe坐标系，y越小越靠上
        
        // 保存当前位置到历史记录（最多保存10帧）
        if (!STATE.handHistory) {
            STATE.handHistory = [];
        }
        STATE.handHistory.push({
            y: currentY,
            timestamp: Date.now()
        });
        if (STATE.handHistory.length > 10) {
            STATE.handHistory.shift();
        }
        
        // 检测向上滑动：需要至少3帧数据，且y坐标持续减小
        let isSwipeUp = false;
        if (STATE.handHistory.length >= 3 && STATE.phase === 'REVEALED') {
            const recent = STATE.handHistory.slice(-3); // 最近3帧
            const yDiff = recent[0].y - recent[recent.length - 1].y; // y坐标变化（向上为正值）
            const timeDiff = recent[recent.length - 1].timestamp - recent[0].timestamp;
            
            // 向上滑动：y坐标减小超过阈值，且时间间隔合理（避免太慢）
            if (yDiff > 0.05 && timeDiff < 500) { // 0.05是阈值，可以根据需要调整
                isSwipeUp = true;
            }
        }
        
        // 简单的 Fist 检测：计算指尖到手腕(0)的平均距离，如果很短则为 Fist（用于其他功能）
        const wrist = landmarks[0];
        const tips = [8, 12, 16, 20]; // 食指、中指、无名指、小指尖
        let totalDist = 0;
        tips.forEach(idx => {
            const tip = landmarks[idx];
            const d = Math.sqrt(Math.pow(tip.x - wrist.x, 2) + Math.pow(tip.y - wrist.y, 2));
            totalDist += d;
        });
        const avgDist = totalDist / 4;
        const isFist = avgDist < 0.25;
        
        // 检测向上滑动触发消散
        if (isSwipeUp) {
            handleDissolveTrigger();
            // 清空历史记录，避免重复触发
            STATE.handHistory = [];
        }
        
        // 更新手势状态（无论是否在按钮区域都要更新）
        STATE.cursor.isFist = isFist;
        STATE.cursor.active = true;
        
        // 如果之前有延迟隐藏的定时器，清除它
        if (STATE.cursorTimeout) {
            clearTimeout(STATE.cursorTimeout);
            STATE.cursorTimeout = null;
        }
        
        // 检查是否在按钮区域（只检查按钮本身，不包括整个cam-wrapper）
        const btnSwitch = document.getElementById('btn-switch');
        let shouldUpdateCursor = true;
        if (btnSwitch) {
            const rect = btnSwitch.getBoundingClientRect();
            // 添加一些边距，避免光标在按钮边缘时闪烁
            const margin = 10;
            if (screenX >= rect.left - margin && screenX <= rect.right + margin && 
                screenY >= rect.top - margin && screenY <= rect.bottom + margin) {
                // 在按钮区域，不更新光标位置，但手势状态已更新
                shouldUpdateCursor = false;
            }
        }
        
        // 更新逻辑光标 (-1 to 1) - 只有在非按钮区域才更新
        if (shouldUpdateCursor) {
            STATE.cursor.x = (screenX / window.innerWidth) * 2 - 1;
            STATE.cursor.y = -(screenY / window.innerHeight) * 2 + 1;
            // 更新UI - 确保光标显示
            updateCursorUI(screenX, screenY, isFist);
        } else {
            // 在按钮区域，保持光标在之前的位置，但不更新位置
            // 确保光标始终显示，不会消失
            const handCursor = document.getElementById('hand-cursor');
            if (handCursor) {
                // 如果光标之前被隐藏了，恢复显示（使用之前的位置）
                if (handCursor.style.display === 'none') {
                    handCursor.style.display = 'block';
                }
                // 确保光标状态正确
                if (isFist !== undefined) {
                    if (isFist) {
                        handCursor.classList.add('fist');
                        handCursor.style.backgroundColor = 'rgba(255, 50, 50, 0.5)';
                    } else {
                        handCursor.classList.remove('fist');
                        handCursor.style.backgroundColor = 'rgba(100, 200, 255, 0.2)';
                    }
                }
            }
        }

    } else {
        // 没有检测到手，但不要立即隐藏光标，给一个较长的延迟
        // 这样可以避免手势检测偶尔失败导致光标闪烁或消失
        if (!STATE.cursorTimeout) {
            STATE.cursorTimeout = setTimeout(() => {
                // 只有在确实没有检测到手且不在切换过程中才隐藏
                if (STATE.mode === 'CAMERA' && !STATE.cursor.active) {
                    handCursor.style.display = 'none';
                    STATE.cursor.active = false;
                    STATE.cursor.isFist = false;
                }
                STATE.cursorTimeout = null;
            }, 500); // 500ms延迟，如果500ms内没有检测到手才隐藏
        }
    }
}

function updateCursorUI(x, y, isFist) {
    const cursor = document.getElementById('hand-cursor');
    if (!cursor) return;
    
    // 如果提供了坐标，设置位置并显示
    if (x !== null && y !== null) {
        cursor.style.left = x + 'px';
        cursor.style.top = y + 'px';
        // 强制显示光标，确保不会因为其他原因被隐藏
        cursor.style.display = 'block';
    }
    
    // 更新握拳状态
    if (isFist !== undefined) {
        if (isFist) {
            cursor.classList.add('fist');
            cursor.style.backgroundColor = 'rgba(255, 50, 50, 0.5)';
        } else {
            cursor.classList.remove('fist');
            cursor.style.backgroundColor = 'rgba(100, 200, 255, 0.2)';
        }
    }
    
    // 清除任何延迟隐藏的定时器，因为手势是活跃的
    if (STATE.cursorTimeout) {
        clearTimeout(STATE.cursorTimeout);
        STATE.cursorTimeout = null;
    }
}

// 5. 动画与逻辑循环
function animate() {
    requestAnimationFrame(animate);

    if (STATE.phase === 'BROWSING' && cardMeshes.length > 0) {
        const maxIdx = cardMeshes.length - 1;
        if (maxIdx >= 0) {
            let inputX = -STATE.cursor.x;
            let norm = Math.max(0, Math.min(1, (inputX + 1) / 2));
            
            // 计算目标索引（离散化，每张牌一个位置）
            const targetIdx = Math.round(norm * maxIdx);
            
            // 使用更快的插值速度，让卡片快速对齐到目标位置
            STATE.targetScroll = targetIdx;
            
            // 根据距离调整插值速度：距离越远，速度越快
            const distance = Math.abs(STATE.targetScroll - STATE.scroll);
            const lerpSpeed = Math.min(0.5, 0.15 + distance * 0.1);
            STATE.scroll += (STATE.targetScroll - STATE.scroll) * lerpSpeed;
            
            // 如果非常接近目标位置，直接对齐
            if (Math.abs(STATE.scroll - STATE.targetScroll) < 0.01) {
                STATE.scroll = STATE.targetScroll;
            }
            
            // 确保选中索引与滚动位置同步
            STATE.selectedIndex = Math.round(STATE.scroll);
            
            // 确保索引在有效范围内
            STATE.selectedIndex = Math.max(0, Math.min(maxIdx, STATE.selectedIndex));
        }
    }

    updateCardTransforms();
    handleStateLogic();

    if (chargeParticles) {
        const centerPos = cardMeshes[STATE.selectedIndex]?.position || new THREE.Vector3();
        chargeParticles.update(centerPos, STATE.phase === 'CHARGING' ? 1 : 0);
    }
    if (explosionSystem) { 
        explosionSystem.update(); 
        if (!explosionSystem.alive) explosionSystem = null; 
    }
    if (ashSystem) { 
        ashSystem.update(); 
        if (!ashSystem.alive) ashSystem = null; 
    }

    renderer.render(scene, camera);
}

// 6. 状态机
function handleStateLogic() {
    const isFist = STATE.cursor.isFist;
    if (STATE.phase === 'BROWSING') {
        if (isFist && cardMeshes.length > 0) {
            STATE.phase = 'CHARGING';
            updateStatusText("CHARGING");
        }
    } else if (STATE.phase === 'CHARGING') {
        if (!isFist) {
            triggerReveal();
        }
    }
}

function handleDissolveTrigger() {
    if (STATE.phase === 'REVEALED' && Date.now() - STATE.revealTime > 800) {
        triggerDissolve();
    }
}

function triggerReveal() {
    if (!STATE.currentPrize || cardMeshes.length === 0) return;
    
    // 检查当前奖项是否还有剩余名额
    const drawn = STATE.drawnList.filter(d => d.prizeId === STATE.currentPrize.id).length;
    if (drawn >= STATE.currentPrize.count) {
        // 当前奖项已抽完，自动切换到下一个有剩余名额的奖项（按分组顺序）
        const nextPrize = getNextAvailablePrize();
        if (nextPrize) {
            selectPrize(nextPrize.id);
            // 确保状态回到BROWSING，让用户可以继续操作
            STATE.phase = 'BROWSING';
            updateStatusText("BROWSING");
            // 不自动触发抽取，让用户自己选择
        } else {
            alert('所有奖项已抽取完毕！');
            STATE.phase = 'FINISHED';
            updateStatusText("FINISHED");
        }
        return;
    }
    
    // 如果选中的卡片是空的，先随机分配一个参与者
    const mesh = cardMeshes[STATE.selectedIndex];
    if (!mesh) {
        alert('没有可用的卡片！');
        return;
    }
    
    // 如果卡片是空的，先随机分配一个参与者
    if (mesh.userData.isEmpty || !mesh.userData.name || !mesh.userData.id) {
        if (!assignRandomParticipant()) {
            alert('没有可参与抽奖的人员！');
            return;
        }
    }
    
    STATE.phase = 'REVEALED';
    STATE.revealTime = Date.now();
    updateStatusText("REVEALED");
    
    explosionSystem = new ExplosionParticles(mesh.position);
    
    const person = { id: mesh.userData.id, name: mesh.userData.name };
    
    // 记录到已抽取列表
    STATE.drawnList.push({
        id: person.id,
        name: person.name,
        prizeId: STATE.currentPrize.id,
        prizeName: STATE.currentPrize.name,
        timestamp: Date.now()
    });
    
    // 从参与者列表中移除
    STATE.participants = STATE.participants.filter(p => p.id !== person.id);
    
    // 保存到 localStorage
    saveState();
    
    // 隐藏文字显示，只显示放大的卡片
    document.getElementById('result-display').style.display = 'none';

    // 添加到历史记录
    addToHistory(person, STATE.currentPrize);
    
    // 更新奖项列表显示
    renderPrizeList();
}

function triggerDissolve() {
    STATE.phase = 'DISSOLVING';
    // 确保结果展示已隐藏
    document.getElementById('result-display').style.display = 'none';
    updateStatusText("DISSOLVING");
    
    const mesh = cardMeshes[STATE.selectedIndex];
    ashSystem = new AshEffect(mesh);
    
    // 重置卡片为空（不删除，只重置内容）
    setTimeout(() => {
        // 清除卡片内容
        const ctx = mesh.userData.frontCtx;
        const canvas = mesh.userData.frontCanvas;
        if (ctx && canvas) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            // 重新绘制背景（不绘制名字）
            if (mesh.userData.frontImage && mesh.userData.frontImage.complete) {
                try {
                    ctx.drawImage(mesh.userData.frontImage, 0, 0, 512, 800);
                } catch (e) {
                    const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
                    frontBgG.addColorStop(0, '#001a33');
                    frontBgG.addColorStop(1, '#000810');
                    ctx.fillStyle = frontBgG;
                    ctx.fillRect(0, 0, 512, 800);
                }
            } else {
                const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
                frontBgG.addColorStop(0, '#001a33');
                frontBgG.addColorStop(1, '#000810');
                ctx.fillStyle = frontBgG;
                ctx.fillRect(0, 0, 512, 800);
            }
            
            mesh.userData.frontTex.needsUpdate = true;
            mesh.userData.id = null;
            mesh.userData.name = '';
            mesh.userData.isEmpty = true;
        }
        
        // 重置卡片位置和旋转
        mesh.rotation.y = Math.PI;
        mesh.scale.setScalar(1);
    }, 1200);
    
    // 检查当前奖项是否已抽完
    const drawn = STATE.drawnList.filter(d => d.prizeId === STATE.currentPrize.id).length;
    
    setTimeout(() => {
        if (STATE.participants.length === 0) { 
            updateStatusText("FINISHED"); 
            alert('所有参与人员已抽取完毕！');
            return; 
        }
        
        // 如果当前奖项已抽完，自动选择下一个有剩余名额的奖项（按分组顺序）
        if (drawn >= STATE.currentPrize.count) {
            const nextPrize = getNextAvailablePrize();
            if (nextPrize) {
                selectPrize(nextPrize.id);
            } else {
                updateStatusText("FINISHED");
                alert('所有奖项已抽取完毕！');
                return;
            }
        } else {
            // 更新参与人员池（不需要刷新卡片，卡片已经重置）
            updateParticipantPool();
            
            // 确保卡片回到背面状态（强制设置，不使用插值）
            if (mesh && mesh.userData) {
                mesh.rotation.y = Math.PI;
                mesh.scale.setScalar(1);
            }
            
            STATE.phase = 'BROWSING';
            updateStatusText("BROWSING");
        }
    }, 1200);
}

// 添加到历史记录
function addToHistory(person, prize) {
    const h = document.getElementById('history-list');
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `
        <div>
            <div class="history-prize">${prize.name}</div>
            <div>${person.name} <span style="font-size:12px; color:#888;">#${person.id}</span></div>
        </div>
    `;
    h.insertBefore(div, h.firstChild);
}

// 7. 辅助函数
function updateCardTransforms() {
    cardMeshes.forEach((mesh, i) => {
        const off = i - STATE.scroll;
        const absOff = Math.abs(off);
        let tx = off * CONFIG.spacing, ty = 0, tz = -absOff * 2.5, ry = -off * 0.3, s = 1 - Math.min(absOff * 0.1, 0.5);
        
        if (STATE.phase === 'REVEALED' && i === STATE.selectedIndex) {
            // 揭晓状态：卡片水平居中，垂直居中，不放大，并翻转显示正面
            tx = 0; 
            // 跳动效果：使用sin函数实现上下跳动
            const bounceTime = Date.now() * 0.003;
            ty = Math.sin(bounceTime) * 0.3; // 上下跳动幅度
            tz = 8; 
            s = 0.8; // 稍微缩小，并调远一些
            // 翻转动画：从背面（Math.PI）翻转到正面（0）
            ry = 0;
            mesh.material[4].color.setHex(0xffffff);
            // 直接设置缩放，不使用平滑插值
            mesh.scale.setScalar(0.8);
            
            // 添加流光特效
            updateGlowEffect(mesh);
        } else if (STATE.phase === 'CHARGING' && i === STATE.selectedIndex) {
            tx += (Math.random() - 0.5) * 0.1; tz = 6; s = 0.9; ry = Math.PI; // 蓄力时保持背面
            mesh.scale.setScalar(0.9);
        } else {
            if (i === STATE.selectedIndex) {
                mesh.material[0].color.setHex(0x00aaff);
                // 浏览模式下选中的卡片也不放大，保持原始大小，显示背面
                ry = Math.PI;
                mesh.scale.setScalar(1);
            } else {
                mesh.material[0].color.setHex(0x002244);
                // 非选中的卡片使用平滑插值，显示背面
                ry = Math.PI;
                mesh.scale.setScalar(mesh.scale.x + (s - mesh.scale.x) * 0.15);
            }
            mesh.material[4].color.setHex(0xffffff);
        }
        mesh.position.lerp(new THREE.Vector3(tx, ty, tz), 0.15);
        // 使用平滑插值实现翻转动画
        // 揭晓状态下翻转速度更快
        const rotSpeed = (STATE.phase === 'REVEALED' && i === STATE.selectedIndex) ? 0.25 : 0.15;
        mesh.rotation.y += (ry - mesh.rotation.y) * rotSpeed;
    });
}

// 更新名字显示（去掉流光，保留加粗和阴影）
function updateGlowEffect(mesh) {
    if (!mesh.userData.frontCanvas || !mesh.userData.frontCtx) return;
    
    const canvas = mesh.userData.frontCanvas;
    const ctx = mesh.userData.frontCtx;
    const name = mesh.userData.name;
    
    // 重新绘制背景图片（如果存在）
    if (mesh.userData.frontImage && mesh.userData.frontImage.complete) {
        try {
            ctx.drawImage(mesh.userData.frontImage, 0, 0, 512, 800);
        } catch (e) {
            // 如果图片无法绘制（可能被污染），使用备用背景
            const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
            frontBgG.addColorStop(0, '#001a33');
            frontBgG.addColorStop(1, '#000810');
            ctx.fillStyle = frontBgG;
            ctx.fillRect(0, 0, 512, 800);
        }
    } else {
        // 使用备用背景
        const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
        frontBgG.addColorStop(0, '#001a33');
        frontBgG.addColorStop(1, '#000810');
        ctx.fillStyle = frontBgG;
        ctx.fillRect(0, 0, 512, 800);
    }
    
    // 绘制名字 - 加粗显示，带阴影效果
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 75px Arial';
    ctx.textAlign = 'center';
    
    // 绘制文字阴影（减少阴影效果）
    // 外层蓝色光晕
    ctx.shadowColor = '#00aaff';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillText(name, 256, 400);
    
    // 重置阴影
    ctx.shadowBlur = 0;
    
    // 更新纹理
    mesh.userData.frontTex.needsUpdate = true;
}

// 初始化固定数量的卡片（50张），不绑定具体名字
function initCardPool() {
    // 如果场景还没有初始化，不创建卡片
    if (!scene) {
        return;
    }
    
    // 如果已经初始化过，不重复创建
    if (cardMeshes.length > 0) {
        return;
    }
    
    const CARD_COUNT = 50; // 固定50张卡片
    const geo = new THREE.BoxGeometry(CONFIG.cardWidth, CONFIG.cardHeight, 0.1);
    
    // 获取 base path（在循环外部声明，避免重复声明）
    const basePath = import.meta.env.BASE_URL || '/';
    
    // 创建50张空白卡片（背面显示，正面暂时空白）
    for (let i = 0; i < CARD_COUNT; i++) {
        // 创建正面纹理（使用image.png作为背景，只显示姓名）
        const frontCvs = document.createElement('canvas');
        frontCvs.width = 512;
        frontCvs.height = 800;
        const frontCtx = frontCvs.getContext('2d');
        
        // 先创建一个占位纹理，稍后会被图片替换
        const frontTex = new THREE.CanvasTexture(frontCvs);
        frontTex.flipY = true;
        frontTex.needsUpdate = true;
        
        // 加载正面背景图片
        const frontImg = new Image();
        const frontImagePaths = [`${basePath}assets/card_front_base.png`, './assets/card_front_base.png'];
        let frontImagePathIndex = 0;
        
        function tryLoadFrontImage() {
            if (frontImagePathIndex >= frontImagePaths.length) {
                console.error('正面背景图片加载失败，使用备用背景');
                // 使用备用背景
                const frontBgG = frontCtx.createLinearGradient(0, 0, 512, 800);
                frontBgG.addColorStop(0, '#001a33');
                frontBgG.addColorStop(1, '#000810');
                frontCtx.fillStyle = frontBgG;
                frontCtx.fillRect(0, 0, 512, 800);
                drawFrontText();
                frontTex.needsUpdate = true;
                return;
            }
            console.log('尝试加载正面背景图片:', frontImagePaths[frontImagePathIndex]);
            frontImg.src = frontImagePaths[frontImagePathIndex];
        }
        
        function drawFrontText(name = '') {
            // 如果有名字，绘制姓名 - 加粗显示
            if (name) {
                frontCtx.fillStyle = '#fff';
                frontCtx.font = 'bold 75px Arial';
                frontCtx.textAlign = 'center';
                frontCtx.fillText(name, 256, 400);
            }
        }
        
        frontImg.onload = function() {
            console.log('正面背景图片加载成功');
            try {
                // 将图片绘制到Canvas
                frontCtx.drawImage(frontImg, 0, 0, 512, 800);
                
                // 测试 Canvas 是否被污染
                try {
                    frontCtx.getImageData(0, 0, 1, 1);
                } catch (e) {
                    throw new Error('正面Canvas被污染，无法使用。请使用HTTP服务器运行项目。');
                }
                
                // 绘制名字
                drawFrontText();
                frontTex.needsUpdate = true;
            } catch (error) {
                console.error('正面纹理创建失败:', error.message);
                // 使用备用背景
                const frontBgG = frontCtx.createLinearGradient(0, 0, 512, 800);
                frontBgG.addColorStop(0, '#001a33');
                frontBgG.addColorStop(1, '#000810');
                frontCtx.fillStyle = frontBgG;
                frontCtx.fillRect(0, 0, 512, 800);
                drawFrontText();
                frontTex.needsUpdate = true;
            }
        };
        
        frontImg.onerror = function(err) {
            console.error('正面背景图片路径失败:', frontImagePaths[frontImagePathIndex], err);
            frontImagePathIndex++;
            if (frontImagePathIndex < frontImagePaths.length) {
                tryLoadFrontImage();
            } else {
                // 使用备用背景
                const frontBgG = frontCtx.createLinearGradient(0, 0, 512, 800);
                frontBgG.addColorStop(0, '#001a33');
                frontBgG.addColorStop(1, '#000810');
                frontCtx.fillStyle = frontBgG;
                frontCtx.fillRect(0, 0, 512, 800);
                drawFrontText();
                frontTex.needsUpdate = true;
            }
        };
        
        tryLoadFrontImage();
        
        // 创建背面纹理（使用图片贴图）
        // 先创建一个占位纹理
        const placeholderCanvas = document.createElement('canvas');
        placeholderCanvas.width = 512;
        placeholderCanvas.height = 800;
        const placeholderCtx = placeholderCanvas.getContext('2d');
        placeholderCtx.fillStyle = '#001a33';
        placeholderCtx.fillRect(0, 0, 512, 800);
        let backTex = new THREE.CanvasTexture(placeholderCanvas);
        backTex.flipY = true; // 翻转Y轴，与加载的图片保持一致
        
        // 使用Image对象预加载图片
        const img = new Image();
        // 重要：不要设置 crossOrigin，避免跨域问题
        // 对于本地文件或同源资源，不需要 crossOrigin
        
        // 开始加载图片（使用循环外部声明的 basePath）
        const imagePaths = [`${basePath}assets/card_back_base.png`, './assets/card_back_base.png'];
        let currentPathIndex = 0;
        
        function tryLoadImage() {
            if (currentPathIndex >= imagePaths.length) {
                console.error('所有图片路径都尝试失败');
                return;
            }
            console.log('尝试加载图片路径:', imagePaths[currentPathIndex]);
            // 重置图片对象，清除之前的 crossOrigin 设置
            img.src = '';
            img.src = imagePaths[currentPathIndex];
        }
        
        img.onload = function() {
            console.log('背面图片加载成功，图片尺寸:', img.width, 'x', img.height);
            
            try {
                // 使用 Canvas 重新绘制图片
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                
                // 测试 Canvas 是否被污染（tainted）
                try {
                    ctx.getImageData(0, 0, 1, 1);
                } catch (e) {
                    throw new Error('Canvas被污染，无法使用。请使用HTTP服务器运行项目。');
                }
                
                // 从 Canvas 创建纹理
                const loadedTex = new THREE.CanvasTexture(canvas);
                loadedTex.flipY = true; // 翻转Y轴，修正倒置问题
                loadedTex.wrapS = THREE.ClampToEdgeWrapping;
                loadedTex.wrapT = THREE.ClampToEdgeWrapping;
                loadedTex.minFilter = THREE.LinearFilter;
                loadedTex.magFilter = THREE.LinearFilter;
                loadedTex.needsUpdate = true;
                
                // 更新材质
                if (mesh && mesh.material && mesh.material[5]) {
                    mesh.material[5].map = loadedTex;
                    mesh.material[5].needsUpdate = true;
                    console.log('背面材质已更新');
                }
                // 更新backTex引用
                backTex = loadedTex;
            } catch (error) {
                console.error('纹理创建失败:', error.message);
                console.error('⚠️ 重要提示：');
                console.error('1. 请使用 HTTP 服务器运行项目，不要直接用 file:// 打开');
                console.error('2. 在项目目录运行: python -m http.server 8000');
                console.error('3. 然后访问: http://localhost:8000');
                // 使用备用纹理
            }
        };
        
        img.onerror = function(err) {
            console.error('图片路径失败:', imagePaths[currentPathIndex], err);
            currentPathIndex++;
            if (currentPathIndex < imagePaths.length) {
                console.log('尝试下一个路径...');
                tryLoadImage();
            } else {
                console.log('所有路径都失败，使用备用纹理');
                console.warn('提示：如果通过 file:// 协议打开，请使用 HTTP 服务器运行');
            }
        };
        
        tryLoadImage();
        
        // 创建材质：右左上下前后（4是正面z+，5是背面z-）
        // 背面材质：使用图片纹理，不设置color以确保纹理显示
        const backMat = new THREE.MeshBasicMaterial({ 
            map: backTex,
            color: 0xffffff // 设置为白色，确保纹理颜色正确显示
        });
        const frontMat = new THREE.MeshBasicMaterial({ map: frontTex });
        const side = new THREE.MeshBasicMaterial({ color: 0x004488 });
        const materials = [side, side, side, side, frontMat, backMat];
        
        const mesh = new THREE.Mesh(geo, materials);
        mesh.userData = { 
            id: null, // 初始为空，抽奖时分配
            name: '', // 初始为空，抽奖时分配
            index: i,
            frontCanvas: frontCvs,
            frontCtx: frontCtx,
            frontTex: frontTex,
            frontImage: frontImg, // 保存正面背景图片引用
            backTex: backTex, // 保存背面纹理引用
            glowOffset: 0, // 流光偏移量
            isEmpty: true // 标记卡片是否为空
        };
        
        // 如果纹理已经加载完成，立即更新材质
        if (backTex.image && backTex.image.complete && backTex.image.width > 0) {
            mesh.material[5].map = backTex;
            mesh.material[5].needsUpdate = true;
            console.log('纹理已加载，立即应用');
        }
        
        // 初始状态：背面朝外（rotation.y = Math.PI）
        mesh.rotation.y = Math.PI;
        // 确保初始缩放为1
        mesh.scale.setScalar(1);
        scene.add(mesh);
        cardMeshes.push(mesh);
    }
    
    STATE.targetScroll = Math.floor((CARD_COUNT - 1) / 2);
    STATE.scroll = STATE.targetScroll;
    updateStatusText("BROWSING");
    STATE.phase = 'BROWSING';
}

// 更新卡片名字（抽奖时调用）
function updateCardName(mesh, person) {
    if (!mesh || !mesh.userData.frontCtx) return;
    
    const ctx = mesh.userData.frontCtx;
    const canvas = mesh.userData.frontCanvas;
    
    // 清除画布
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 重新绘制背景图片（如果存在）
    if (mesh.userData.frontImage && mesh.userData.frontImage.complete) {
        try {
            ctx.drawImage(mesh.userData.frontImage, 0, 0, 512, 800);
        } catch (e) {
            // 如果图片无法绘制，使用备用背景
            const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
            frontBgG.addColorStop(0, '#001a33');
            frontBgG.addColorStop(1, '#000810');
            ctx.fillStyle = frontBgG;
            ctx.fillRect(0, 0, 512, 800);
        }
    } else {
        // 使用备用背景
        const frontBgG = ctx.createLinearGradient(0, 0, 512, 800);
        frontBgG.addColorStop(0, '#001a33');
        frontBgG.addColorStop(1, '#000810');
        ctx.fillStyle = frontBgG;
        ctx.fillRect(0, 0, 512, 800);
    }
    
    // 绘制名字 - 加粗显示
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 75px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(person.name, 256, 400);
    
    // 更新纹理
    mesh.userData.frontTex.needsUpdate = true;
    
    // 更新mesh数据
    mesh.userData.id = person.id;
    mesh.userData.name = person.name;
    mesh.userData.isEmpty = false;
}

function getSecureRandomIndex(max) {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    return array[0] % max;
}

// 随机选择一个参与者并更新到选中的卡片
function assignRandomParticipant() {
    if (STATE.participants.length === 0) {
        return false;
    }
    
    // 随机选择一个参与者
    const randomIndex = getSecureRandomIndex(STATE.participants.length);
    const selectedPerson = STATE.participants[randomIndex];
    
    // 更新选中卡片的名字
    const selectedMesh = cardMeshes[STATE.selectedIndex];
    if (selectedMesh) {
        updateCardName(selectedMesh, selectedPerson);
        return true;
    }
    
    return false;
}

function refreshCardPool() {
    // 如果卡片池还没有初始化，先初始化
    if (cardMeshes.length === 0) {
        initCardPool();
    }
    
    // refreshCardPool 现在只用于更新参与者列表，不重新创建卡片
    // 卡片已经在 initCardPool 中创建好了
}

function updateStatusText(phase) {
    const m = document.getElementById('status-main');
    const s = document.getElementById('status-sub');
    
    if (phase === 'BROWSING') { 
        m.innerText = "抽取模式"; 
        s.innerText = "点击选择 · 握拳蓄力"; 
    } else if (phase === 'CHARGING') { 
        m.innerText = "蓄力中..."; 
        s.innerText = "保持握拳 · 松开揭晓"; 
    } else if (phase === 'REVEALED') { 
        m.innerText = "中奖揭晓"; 
        s.innerText = "拖拽向上 或 向上滑动 消除"; 
    } else if (phase === 'DISSOLVING') { 
        m.innerText = "数据清除"; 
        s.innerText = "下一轮..."; 
    } else if (phase === 'FINISHED') { 
        m.innerText = "结束"; 
        s.innerText = "完成"; 
    }
}

// 粒子效果类
class ChargeEffect {
    constructor() {
        const pos = new Float32Array(1500), sz = new Float32Array(500);
        for (let i = 0; i < 500; i++) { 
            pos[i * 3] = (Math.random() - 0.5) * 10; 
            pos[i * 3 + 1] = (Math.random() - 0.5) * 10; 
            pos[i * 3 + 2] = (Math.random() - 0.5) * 10; 
            sz[i] = Math.random(); 
        }
        const geo = new THREE.BufferGeometry(); 
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); 
        geo.setAttribute('size', new THREE.BufferAttribute(sz, 1));
        this.mesh = new THREE.Points(geo, new THREE.PointsMaterial({
            color: 0x00aaff, 
            size: 0.15, 
            transparent: true, 
            opacity: 0, 
            blending: THREE.AdditiveBlending
        }));
        scene.add(this.mesh);
    }
    update(tPos, str) {
        if (str <= 0) { 
            this.mesh.material.opacity = 0; 
            return; 
        }
        const p = this.mesh.geometry.attributes.position.array;
        const t = Date.now() * 0.005;
        for (let i = 0; i < 500; i++) {
            const idx = i * 3, ang = t * 2 + i, r = 3.5 + Math.sin(t * 3 + i) * 0.5;
            p[idx] += (tPos.x + Math.cos(ang) * r - p[idx]) * 0.2; 
            p[idx + 1] += (tPos.y + Math.sin(ang) * r - p[idx + 1]) * 0.2; 
            p[idx + 2] += (tPos.z - p[idx + 2]) * 0.2;
        }
        this.mesh.geometry.attributes.position.needsUpdate = true; 
        this.mesh.material.opacity = str;
    }
}

class ExplosionParticles {
    constructor(p) {
        this.alive = true; 
        this.life = 1.0;
        const pos = [], vel = [], col = []; 
        const c1 = new THREE.Color(0x00aaff), c2 = new THREE.Color(0xffffff);
        for (let i = 0; i < 1200; i++) {
            pos.push(p.x, p.y, p.z);
            const s = 0.1 + Math.random() * 0.4, th = Math.random() * 6.28, ph = Math.random() * 3.14;
            vel.push(Math.sin(ph) * Math.cos(th) * s, Math.sin(ph) * Math.sin(th) * s, Math.cos(ph) * s);
            const c = Math.random() > 0.3 ? c1 : c2; 
            col.push(c.r, c.g, c.b);
        }
        const geo = new THREE.BufferGeometry(); 
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); 
        geo.setAttribute('velocity', new THREE.Float32BufferAttribute(vel, 3)); 
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        this.mesh = new THREE.Points(geo, new THREE.PointsMaterial({
            size: 0.2, 
            vertexColors: true, 
            transparent: true, 
            blending: THREE.AdditiveBlending
        }));
        scene.add(this.mesh);
    }
    update() {
        this.life -= 0.015; 
        if (this.life <= 0) {
            scene.remove(this.mesh);
            this.alive = false;
            return;
        }
        const p = this.mesh.geometry.attributes.position.array;
        const v = this.mesh.geometry.attributes.velocity.array;
        for (let i = 0; i < p.length / 3; i++) { 
            p[i * 3] += v[i * 3]; 
            p[i * 3 + 1] += v[i * 3 + 1]; 
            p[i * 3 + 2] += v[i * 3 + 2]; 
            v[i * 3] *= 0.96; 
            v[i * 3 + 1] *= 0.96; 
            v[i * 3 + 2] *= 0.96; 
        }
        this.mesh.geometry.attributes.position.needsUpdate = true; 
        this.mesh.material.opacity = this.life;
    }
}

class AshEffect {
    constructor(m) {
        this.alive = true; 
        this.life = 1; 
        const pos = [], vel = [], mp = m.position;
        for (let i = 0; i < 2000; i++) {
            pos.push(mp.x + (Math.random() - 0.5) * 3, mp.y + (Math.random() - 0.5) * 5, mp.z);
            vel.push((Math.random() - 0.5) * 0.05, Math.random() * 0.1 + 0.05, (Math.random() - 0.5) * 0.05);
        }
        this.mesh = new THREE.Points(
            new THREE.BufferGeometry()
                .setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
                .setAttribute('velocity', new THREE.Float32BufferAttribute(vel, 3)), 
            new THREE.PointsMaterial({
                color: 0x88ccff, 
                size: 0.1, 
                transparent: true, 
                blending: THREE.AdditiveBlending
            })
        );
        scene.add(this.mesh);
    }
    update() {
        this.life -= 0.02; 
        if (this.life <= 0) {
            scene.remove(this.mesh);
            this.alive = false;
            return;
        }
        const p = this.mesh.geometry.attributes.position.array;
        const v = this.mesh.geometry.attributes.velocity.array;
        for (let i = 0; i < p.length / 3; i++) { 
            p[i * 3] += v[i * 3] + Math.sin(p[i * 3 + 1] * 5) * 0.01; 
            p[i * 3 + 1] += v[i * 3 + 1]; 
            p[i * 3 + 2] += v[i * 3 + 2]; 
        }
        this.mesh.geometry.attributes.position.needsUpdate = true; 
        this.mesh.material.opacity = this.life;
    }
}

// 切换输入源
const btnSwitch = document.getElementById('btn-switch');
if (btnSwitch) {
    btnSwitch.addEventListener('click', async (e) => {
        // 阻止事件冒泡，避免触发其他鼠标事件
        e.stopPropagation();
        e.preventDefault();
    
    const oldMode = STATE.mode;
    STATE.mode = STATE.mode === 'CAMERA' ? 'MOUSE' : 'CAMERA';
    
    // 如果从摄像头模式切换到鼠标模式
    if (oldMode === 'CAMERA' && STATE.mode === 'MOUSE') {
        // 停止摄像头
        if (cameraInput) {
            try {
                if (typeof cameraInput.stop === 'function') {
                    await cameraInput.stop();
                }
            } catch (err) {
                console.error('停止摄像头失败:', err);
            }
            cameraInput = null;
        }
        
        // 注意：不要清理 hands 对象！
        // MediaPipe Hands 对象不支持多次初始化，一旦创建就应该一直复用
        // 设置为 null 会导致下次创建时出现 Module.arguments 错误
        // 保持 hands 对象存在，只停止摄像头即可
        
        // 停止视频流
        const video = document.querySelector('.input_video');
        if (video && video.srcObject) {
            const stream = video.srcObject;
            const tracks = stream.getTracks();
            tracks.forEach(track => {
                track.stop();
            });
            video.srcObject = null;
        }
        
        isVideoPlaying = false;
        
        // 清除延迟隐藏定时器
        if (STATE.cursorTimeout) {
            clearTimeout(STATE.cursorTimeout);
            STATE.cursorTimeout = null;
        }
        
        // 隐藏手部光标
        const handCursor = document.getElementById('hand-cursor');
        if (handCursor) {
            handCursor.style.display = 'none';
        }
        
        // 重置手部状态
        STATE.cursor.active = false;
        STATE.cursor.isFist = false;
        STATE.handHistory = [];
        
        // 更新状态文本
        updateStatusText(STATE.phase);
    }
    // 如果从鼠标模式切换到摄像头模式
    else if (oldMode === 'MOUSE' && STATE.mode === 'CAMERA') {
        // 检查摄像头是否可用
        const isLocalhost = window.location.hostname === 'localhost' || 
                           window.location.hostname === '127.0.0.1' ||
                           window.location.hostname === '[::1]';
        const isHTTPS = window.location.protocol === 'https:';
        
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            let errorMsg = "摄像头功能不可用，已切换回鼠标模式。\n\n";
            if (!isHTTPS && !isLocalhost) {
                errorMsg += "原因：浏览器安全策略要求使用 HTTPS 或 localhost 才能访问摄像头。\n\n";
                errorMsg += "解决方案：\n";
                errorMsg += "1. 使用 HTTPS 协议部署（推荐）\n";
                errorMsg += "2. 使用 localhost 访问（开发环境）\n";
                errorMsg += "3. 继续使用鼠标模式";
            } else {
                errorMsg += "可能的原因：\n";
                errorMsg += "1. 浏览器不支持摄像头 API\n";
                errorMsg += "2. 摄像头权限被拒绝\n";
                errorMsg += "3. 没有可用的摄像头设备";
            }
            alert(errorMsg);
            STATE.mode = 'MOUSE';
            return;
        }
        
        // 清除之前的延迟隐藏定时器
        if (STATE.cursorTimeout) {
            clearTimeout(STATE.cursorTimeout);
            STATE.cursorTimeout = null;
        }
        
        // 重置手部状态和历史
        STATE.cursor.active = false;
        STATE.cursor.isFist = false;
        STATE.handHistory = [];
        STATE.cursor.x = 0;
        STATE.cursor.y = 0;
        
        // 隐藏手部光标，等待新的手势数据
        const handCursor = document.getElementById('hand-cursor');
        if (handCursor) {
            handCursor.style.display = 'none';
        }
        
        // 启动摄像头（如果还没启动或 hands/cameraInput 对象不存在）
        if (!isVideoPlaying || !hands || !cameraInput) {
            console.log('启动摄像头...');
            setupCamera().then(() => {
                console.log('摄像头启动成功，手势检测已激活');
            }).catch((err) => {
                console.error('摄像头启动失败:', err);
                let errorMsg = "摄像头启动失败，已切换回鼠标模式。\n\n";
                if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
                    errorMsg += "原因：摄像头权限被拒绝。\n";
                    errorMsg += "解决：请在浏览器设置中允许摄像头权限。";
                } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
                    errorMsg += "原因：未找到可用的摄像头设备。\n";
                    errorMsg += "解决：请检查摄像头是否已连接。";
                } else if (err.message && err.message.includes('mediaDevices')) {
                    errorMsg += "原因：浏览器不支持摄像头 API 或需要 HTTPS。\n";
                    errorMsg += "解决：请使用 HTTPS 协议或 localhost 访问。";
                } else {
                    errorMsg += "错误信息：" + (err.message || '未知错误');
                }
                alert(errorMsg);
                STATE.mode = 'MOUSE';
            });
        } else {
            // 摄像头已经在运行，确保 hands 对象正确配置
            console.log('摄像头已在运行，检查手势检测配置...');
            if (hands) {
                // 确保结果回调已设置
                try {
                    hands.onResults(onHandResults);
                    console.log('手势检测已重新激活');
                } catch (e) {
                    console.error('重新设置手势回调失败，重新初始化摄像头:', e);
                    // 如果设置回调失败，重新初始化
                    setupCamera().catch((err) => {
                        console.error('重新初始化摄像头失败:', err);
                        let errorMsg = "摄像头初始化失败，已切换回鼠标模式。\n\n";
                        if (err.message) {
                            errorMsg += "错误信息：" + err.message;
                        } else {
                            errorMsg += "未知错误";
                        }
                        alert(errorMsg);
                        STATE.mode = 'MOUSE';
                    });
                }
            } else {
                // 如果 hands 对象不存在，重新初始化
                console.log('hands 对象不存在，重新初始化摄像头...');
                setupCamera().catch((err) => {
                    console.error('重新初始化摄像头失败:', err);
                    let errorMsg = "摄像头初始化失败，已切换回鼠标模式。\n\n";
                    if (err.message) {
                        errorMsg += "错误信息：" + err.message;
                    } else {
                        errorMsg += "未知错误";
                    }
                    alert(errorMsg);
                    STATE.mode = 'MOUSE';
                });
            }
        }
    }}
)}

// 将函数挂载到 window 对象，以便 HTML 中的 onclick 可以访问
// 必须在函数定义之后挂载
window.startSystem = startSystem;
window.resetState = resetState;

// 初始化
window.addEventListener('DOMContentLoaded', () => {
    initConfig();
    initThree();
});

