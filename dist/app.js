const CSV_FILE = 'blood_pressure.csv';
const CSV_BACKUP_PREFIX = 'blood_pressure_backup_';
const STORAGE_KEY = 'health_manager_records';
let records = [];
let currentPage = 0;
let pageSize = 50;
let chart = null;
let pendingImportData = null;
let toastTimer = null;

if (window.Chart && window.ChartZoom) {
    Chart.register(window.ChartZoom);
}

function isCapacitor() {
    return !!(window.Capacitor && window.Capacitor.isNative);
}

function isCapacitorFilesystemReady() {
    return !!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem);
}

function getCapacitorDataDirectory() {
    return window.Capacitor?.Plugins?.Filesystem?.Directory?.Data;
}

function getCapacitorDocumentsDirectory() {
    return window.Capacitor?.Plugins?.Filesystem?.Directory?.Documents;
}

function getExportFileName() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mi = String(now.getMinutes()).padStart(2, '0');
    return `健康管家${yyyy}${mm}${dd}${hh}${mi}.csv`;
}

async function init() {
    await loadData();
    setupNavigation();
    setupRecordForm();
    setupAnalysis();
    setupDataPage();
    renderHomePage();
}

async function loadData() {
    if (isCapacitor()) {
        await loadDataFromFile();
        return;
    }
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
            records = JSON.parse(stored);
        }
    } catch (e) {
        records = [];
    }
}

async function loadDataFromFile() {
    try {
        if (!isCapacitorFilesystemReady()) {
            records = [];
            return;
        }

        const { Filesystem } = window.Capacitor.Plugins;
        const directory = getCapacitorDataDirectory();
        const result = await Filesystem.readFile({
            path: CSV_FILE,
            directory
        });
        let text = '';
        if (result.data) {
            if (typeof result.data === 'string') {
                text = result.data;
            } else {
                const bytes = new Uint8Array(result.data);
                for (let i = 0; i < bytes.length; i++) {
                    text += String.fromCharCode(bytes[i]);
                }
                text = decodeURIComponent(escape(text));
            }
        }
        records = parseCSV(text);
    } catch (e) {
        records = await loadBundledCsvSeed();
        await ensurePrimaryCsvFile();
    }
    backupToLocalStorage();
}

function saveData() {
    if (isCapacitor()) {
        backupToLocalStorage();
        return;
    }
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch (e) {
        console.error('保存数据失败:', e);
    }
}

async function saveDataToFile() {
    try {
        if (!isCapacitorFilesystemReady()) return;

        const { Filesystem } = window.Capacitor.Plugins;
        const directory = getCapacitorDataDirectory();
        const csv = toCSV(records);
        await Filesystem.writeFile({
            path: CSV_FILE,
            data: csv,
            directory,
            encoding: 'utf8'
        });
    } catch (e) {
        console.error('保存到文件失败:', e);
    }
    backupToLocalStorage();
}

async function ensurePrimaryCsvFile() {
    if (!isCapacitorFilesystemReady()) return;

    const { Filesystem } = window.Capacitor.Plugins;
    const directory = getCapacitorDataDirectory();

    await Filesystem.writeFile({
        path: CSV_FILE,
        data: toCSV(records),
        directory,
        encoding: 'utf8'
    });
}

async function loadBundledCsvSeed() {
    try {
        const response = await fetch(CSV_FILE, { cache: 'no-store' });
        if (!response.ok) return [];

        const text = await response.text();
        const parsed = parseCSV(text);
        return parsed;
    } catch (e) {
        return [];
    }
}

function backupToLocalStorage() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch (e) {}
}

async function persistRecords() {
    saveData();
    if (isCapacitor()) {
        await saveDataToFile();
    }
}

function parseCSV(text) {
    if (!text || text.trim() === '') return [];
    const lines = text.trim().split('\n');
    if (lines.length < 2) return [];
    const result = [];
    for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',');
        if (parts.length >= 4) {
            result.push({
                date: parts[0].trim(),
                diastolic: parseInt(parts[1]),
                systolic: parseInt(parts[2]),
                heartrate: parseInt(parts[3])
            });
        }
    }
    return result;
}

function toCSV(data) {
    let csv = 'date,diastolic,systolic,heartrate\n';
    data.forEach(r => {
        csv += `${r.date},${r.diastolic},${r.systolic},${r.heartrate}\n`;
    });
    return csv;
}

function getStatus(diastolic, systolic, heartrate) {
    if (systolic < 120 && diastolic < 80) {
        return { text: '正常', class: 'normal' };
    }

    if (systolic >= 140 && diastolic < 90) {
        return { text: '收缩高血压', class: 'isolated-systolic' };
    }

    if (systolic < 140 && diastolic >= 90) {
        return { text: '舒张高血压', class: 'isolated-diastolic' };
    }

    if (systolic >= 180 || diastolic >= 110) {
        return { text: '高血压3级', class: 'grade-3' };
    }

    if ((systolic >= 160 && systolic <= 179) || (diastolic >= 100 && diastolic <= 109)) {
        return { text: '高血压2级', class: 'grade-2' };
    }

    if ((systolic >= 140 && systolic <= 159) || (diastolic >= 90 && diastolic <= 99)) {
        return { text: '高血压1级', class: 'grade-1' };
    }

    if ((systolic >= 120 && systolic <= 139) || (diastolic >= 80 && diastolic <= 89)) {
        return { text: '正常高值', class: 'elevated' };
    }

    return { text: '正常', class: 'normal' };
}

function formatDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('zh-CN') + ' ' + d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function formatShortDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('zh-CN', {
        month: 'numeric',
        day: 'numeric'
    });
}

function formatTooltipDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short'
    });
}

function formatTooltipTime(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit'
    });
}

function setupNavigation() {
    const items = document.querySelectorAll('.nav-item');
    console.log('Setting up navigation, items:', items.length);
    items.forEach(item => {
        item.onclick = function() {
            console.log('Nav item clicked:', this.dataset.page);
            const page = this.dataset.page;
            showPage(page);
        };
    });
}

function showPage(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.getElementById('page-' + page).classList.add('active');
    document.querySelector(`.nav-item[data-page="${page}"]`).classList.add('active');
    syncGlobalTheme(page);

    if (page === 'home') renderHomePage();
    if (page === 'analysis') renderChart();
    if (page === 'data') loadMoreData(true);
}

function syncGlobalTheme(page) {
    const body = document.body;
    if (!body) return;

    body.classList.toggle('record-theme-active', page === 'record');
}

function renderHomePage() {
    const recentContainer = document.getElementById('recent-data');
    const avgContainer = document.getElementById('avg-data');
    const recentCard = document.getElementById('home-recent-card');
    const avgCard = document.getElementById('home-avg-card');

    const homeStatusClasses = ['normal', 'elevated', 'grade-1', 'grade-2', 'grade-3', 'isolated-systolic', 'isolated-diastolic'];
    recentCard?.classList.remove(...homeStatusClasses);
    avgCard?.classList.remove(...homeStatusClasses);

    if (records.length === 0) {
        recentContainer.innerHTML = '<div class="home-empty-card"><div class="no-data-tips">暂无数据，请先记录血压</div></div>';
        avgContainer.innerHTML = '<div class="home-empty-card"><div class="no-data-tips">暂无足够数据</div></div>';
        return;
    }

    const recent = records[records.length - 1];
    const status = getStatus(recent.diastolic, recent.systolic, recent.heartrate);
    recentCard?.classList.add(status.class);

    recentContainer.innerHTML = `
        <div class="home-hero-card ${status.class}">
            <div class="home-hero-top">
                <div>
                    <div class="home-hero-label">最近一次测量</div>
                    <div class="home-hero-date">${formatDate(recent.date)}</div>
                </div>
                <span class="status ${status.class}">${status.text}</span>
            </div>
            <div class="home-hero-main">
                <span class="home-hero-bp">${recent.systolic}<span>/ ${recent.diastolic}</span></span>
                <span class="home-hero-unit">mmHg</span>
                <span class="home-hero-heart-value">${recent.heartrate}<span>bpm</span></span>
            </div>
        </div>
    `;

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const recentRecords = records.filter(r => new Date(r.date) >= thirtyDaysAgo);

    if (recentRecords.length > 0) {
        const avgDiastolic = Math.round(recentRecords.reduce((a, b) => a + b.diastolic, 0) / recentRecords.length);
        const avgSystolic = Math.round(recentRecords.reduce((a, b) => a + b.systolic, 0) / recentRecords.length);
        const avgHeartrate = Math.round(recentRecords.reduce((a, b) => a + b.heartrate, 0) / recentRecords.length);
        const avgStatus = getStatus(avgDiastolic, avgSystolic, avgHeartrate);
        avgCard?.classList.add(avgStatus.class);

        avgContainer.innerHTML = `
            <div class="home-summary-card ${avgStatus.class}">
                <div class="home-summary-top">
                    <div class="home-summary-heading">近 30 天平均</div>
                </div>
                <div class="home-summary-meta">
                    <div class="home-summary-subheading">基于最近 30 天记录自动计算</div>
                    <span class="status ${avgStatus.class}">${avgStatus.text}</span>
                </div>
                <div class="home-hero-main home-summary-main">
                    <span class="home-hero-bp">${avgSystolic}<span>/ ${avgDiastolic}</span></span>
                    <span class="home-hero-unit">mmHg</span>
                    <span class="home-hero-heart-value">${avgHeartrate}<span>bpm</span></span>
                </div>
            </div>
        `;
    } else {
        avgContainer.innerHTML = '<div class="home-empty-card"><div class="no-data-tips">暂无足够数据</div></div>';
    }
}

function setupRecordForm() {
    initPicker('systolic', 90, 250, document.getElementById('scroller-systolic').dataset.value || 120);
    initPicker('diastolic', 30, 140, document.getElementById('scroller-diastolic').dataset.value || 80);
    initPicker('heartrate', 30, 200, document.getElementById('scroller-heartrate').dataset.value || 80);
    updateRecordHero();

    document.getElementById('btn-save').addEventListener('click', () => {
        const systolic = parseInt(document.getElementById('scroller-systolic').dataset.value);
        const diastolic = parseInt(document.getElementById('scroller-diastolic').dataset.value);
        const heartrate = parseInt(document.getElementById('scroller-heartrate').dataset.value);

        if (!systolic || !diastolic || !heartrate) {
            showToast('请选择所有字段', 'info');
            return;
        }

        document.getElementById('save-confirm-content').textContent = 
            `收缩压 ${systolic} / 舒张压 ${diastolic} mmHg，心率 ${heartrate} bpm`;
        document.getElementById('modal-save-confirm').classList.add('show');
    });

    document.getElementById('btn-cancel-save').addEventListener('click', () => {
        document.getElementById('modal-save-confirm').classList.remove('show');
    });

    document.getElementById('btn-confirm-save').addEventListener('click', async () => {
        document.getElementById('modal-save-confirm').classList.remove('show');
        
        const systolic = parseInt(document.getElementById('scroller-systolic').dataset.value);
        const diastolic = parseInt(document.getElementById('scroller-diastolic').dataset.value);
        const heartrate = parseInt(document.getElementById('scroller-heartrate').dataset.value);

        if (!systolic || !diastolic || !heartrate) {
            showToast('请选择所有字段', 'info');
            return;
        }

        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const mi = String(now.getMinutes()).padStart(2, '0');
        const dateStr = `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
        records.push({ date: dateStr, diastolic, systolic, heartrate });
        records.sort((a, b) => new Date(a.date) - new Date(b.date));

        await persistRecords();

        document.getElementById('scroller-systolic').dataset.value = 120;
        document.getElementById('scroller-diastolic').dataset.value = 80;
        document.getElementById('scroller-heartrate').dataset.value = 80;
        updatePickerPosition('systolic', 120);
        updatePickerPosition('diastolic', 80);
        updatePickerPosition('heartrate', 80);
        updateRecordHero();

        showToast('记录保存成功', 'success');
    });
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('success-toast');
    if (!toast) return;

    const toastIcon = toast.querySelector('.success-toast-icon');
    const toastText = toast.querySelector('.success-toast-text');

    toast.classList.remove('toast-success', 'toast-error', 'toast-info');
    toast.classList.add(`toast-${type}`);

    if (toastIcon) {
        if (type === 'error') {
            toastIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>';
        } else if (type === 'info') {
            toastIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 10v6"/><path d="M12 7h.01"/></svg>';
        } else {
            toastIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
        }
    }

    if (toastText) {
        toastText.textContent = message;
    }
    toast.classList.add('show');

    if (toastTimer) {
        clearTimeout(toastTimer);
    }

    toastTimer = setTimeout(() => {
        toast.classList.remove('show');
        toastTimer = null;
    }, type === 'error' ? 2200 : 1800);
}

function showExportResult(isSuccess, message) {
    const exportResultModal = document.getElementById('modal-export-result');
    const exportResultTitle = document.getElementById('export-result-title');
    const exportResultContent = document.getElementById('export-result-content');
    const exportResultIcon = document.querySelector('#modal-export-result .modal-icon');
    
    if (isSuccess) {
        exportResultTitle.textContent = '导出成功';
        exportResultContent.textContent = message;
        exportResultIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
    } else {
        exportResultTitle.textContent = '导出失败';
        exportResultContent.textContent = message;
        exportResultIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>';
    }
    
    exportResultModal.classList.add('show');
}

function updateRecordHero() {
    const heroValue = document.getElementById('record-hero-value');
    const heroSubtitle = document.getElementById('record-hero-subtitle');
    const heroStatus = document.getElementById('record-hero-status');
    if (!heroValue || !heroSubtitle || !heroStatus) return;

    const systolic = parseInt(document.getElementById('scroller-systolic')?.dataset.value || 120);
    const diastolic = parseInt(document.getElementById('scroller-diastolic')?.dataset.value || 80);
    const heartrate = parseInt(document.getElementById('scroller-heartrate')?.dataset.value || 80);
    const status = getStatus(diastolic, systolic, heartrate);

    heroValue.innerHTML = `${systolic}<span>/${diastolic}</span>`;
    heroSubtitle.textContent = `心率 ${heartrate} bpm，选择收缩压、舒张压与心率后即可保存`;
    heroStatus.textContent = `状态：${status.text}`;
    const statusPalette = {
        normal: { color: '#2f9f61', background: '#ecfbf2' },
        elevated: { color: '#d48b1f', background: '#fff8e8' },
        'grade-1': { color: '#e56a61', background: '#fff2f1' },
        'grade-2': { color: '#dd4f48', background: '#ffeded' },
        'grade-3': { color: '#c93a36', background: '#ffe6e5' },
        'isolated-systolic': { color: '#df6155', background: '#fff0ef' },
        'isolated-diastolic': { color: '#e17856', background: '#fff2ec' }
    };
    const palette = statusPalette[status.class] || statusPalette.normal;
    heroStatus.style.color = palette.color;
    heroStatus.style.background = palette.background;
}

function initPicker(name, min, max, defaultVal) {
    const scroller = document.getElementById('scroller-' + name);
    const container = document.getElementById('values-' + name);
    const itemHeight = 40;
    const padding = 2;

    function getCenterOffset() {
        return ((scroller.clientHeight || 132) - itemHeight) / 2;
    }
    
    scroller.dataset.min = min;
    scroller.dataset.max = max;
    scroller.dataset.value = defaultVal;
    scroller.dataset.name = name;
    
    for (let i = min; i <= max; i++) {
        const span = document.createElement('span');
        span.textContent = i;
        span.dataset.value = i;
        container.appendChild(span);
    }

    let startY = 0;
    let startTransform = 0;
    let isDragging = false;
    let currentValue = defaultVal;
    let lastY = 0;
    let lastMoveTime = 0;
    let velocity = 0;

    function updateDisplay(value) {
        currentValue = Math.max(min, Math.min(max, value));
        scroller.dataset.value = currentValue;
        
        const offset = -(currentValue - min) * itemHeight + getCenterOffset();
        container.style.transform = `translateY(${offset}px)`;
        
        Array.from(container.children).forEach(span => {
            const v = parseInt(span.dataset.value);
            const distance = Math.abs(v - currentValue);
            span.classList.toggle('active', v === currentValue);
            span.style.opacity = distance === 0 ? '1' : distance === 1 ? '0.78' : distance === 2 ? '0.5' : '0.22';
            span.style.transform = distance === 0 ? 'scale(1.08)' : distance === 1 ? 'scale(0.96)' : distance === 2 ? 'scale(0.9)' : 'scale(0.84)';
            span.style.fontSize = v === currentValue ? '32px' : distance === 1 ? '21px' : '18px';
            span.style.fontWeight = v === currentValue ? '700' : '400';
            span.style.filter = distance === 0 ? 'blur(0)' : distance === 1 ? 'blur(0.2px)' : 'blur(0.6px)';
        });

        updateRecordHero();
    }

    updateDisplay(defaultVal);

    function startDrag(e) {
        isDragging = true;
        if (e.cancelable) e.preventDefault();
        startY = e.type.includes('touch') ? e.touches[0].clientY : e.clientY;
        lastY = startY;
        lastMoveTime = Date.now();
        velocity = 0;
        startTransform = -(currentValue - min) * itemHeight + getCenterOffset();
        container.style.transition = 'none';
        scroller.closest('.picker-item')?.classList.add('dragging');
    }

    function drag(e) {
        if (!isDragging) return;
        if (e.cancelable) e.preventDefault();
        const currentY = e.type.includes('touch') ? e.touches[0].clientY : e.clientY;
        const now = Date.now();
        const deltaTime = Math.max(now - lastMoveTime, 1);
        const delta = currentY - startY;
        const newTransform = startTransform + delta;
        const newValue = Math.round((-(newTransform - getCenterOffset()) / itemHeight) + min);

        velocity = (currentY - lastY) / deltaTime;
        lastY = currentY;
        lastMoveTime = now;

        const pickerItem = scroller.closest('.picker-item');
        if (pickerItem) {
            const floatOffset = Math.max(-6, Math.min(6, -velocity * 10));
            pickerItem.style.transform = `translateY(${floatOffset - 2}px)`;
        }

        updateDisplay(newValue);
    }

    function endDrag() {
        if (!isDragging) return;
        isDragging = false;
        const inertialSteps = Math.round(Math.max(-2, Math.min(2, velocity * 9)));
        const targetValue = Math.max(min, Math.min(max, currentValue - inertialSteps));

        container.style.transition = 'transform 0.52s cubic-bezier(0.22, 1.12, 0.24, 1)';
        const pickerItem = scroller.closest('.picker-item');
        if (pickerItem) {
            pickerItem.classList.remove('dragging');
            pickerItem.style.transform = '';
        }
        updateDisplay(targetValue);
    }

    scroller.addEventListener('mousedown', startDrag);
    scroller.addEventListener('touchstart', startDrag, { passive: false });
    document.addEventListener('mousemove', drag);
    document.addEventListener('touchmove', drag, { passive: false });
    document.addEventListener('mouseup', endDrag);
    document.addEventListener('touchend', endDrag);

    scroller.swipeHandlers = { startDrag, drag, endDrag };
}

function updatePickerPosition(name, value) {
    const scroller = document.getElementById('scroller-' + name);
    const container = document.getElementById('values-' + name);
    const min = parseInt(scroller.dataset.min);
    const itemHeight = 40;
    const padding = 2;
    const currentValue = value;
    const centerOffset = ((scroller.clientHeight || 132) - itemHeight) / 2;
    
    const offset = -(currentValue - min) * itemHeight + centerOffset;
    container.style.transform = `translateY(${offset}px)`;
    
    Array.from(container.children).forEach(span => {
        const v = parseInt(span.dataset.value);
        const distance = Math.abs(v - currentValue);
        span.classList.toggle('active', v === currentValue);
        span.style.opacity = distance === 0 ? '1' : distance === 1 ? '0.78' : distance === 2 ? '0.5' : '0.22';
        span.style.transform = distance === 0 ? 'scale(1.08)' : distance === 1 ? 'scale(0.96)' : distance === 2 ? 'scale(0.9)' : 'scale(0.84)';
        span.style.fontSize = v === currentValue ? '32px' : distance === 1 ? '21px' : '18px';
        span.style.fontWeight = v === currentValue ? '700' : '400';
        span.style.filter = distance === 0 ? 'blur(0)' : distance === 1 ? 'blur(0.2px)' : 'blur(0.6px)';
    });

    updateRecordHero();
}

function setupAnalysis() {
    const timeBtns = document.querySelectorAll('.time-btn');
    const customRange = document.getElementById('custom-range');
    const resetZoomBtn = document.getElementById('btn-reset-zoom');

    timeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            timeBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            if (btn.dataset.range === 'custom') {
                customRange.classList.add('show');
            } else {
                customRange.classList.remove('show');
            }
            resetZoomBtn?.classList.remove('show');
            renderChart();
        });
    });

    document.getElementById('date-start').addEventListener('change', renderChart);
    document.getElementById('date-end').addEventListener('change', renderChart);

    resetZoomBtn?.addEventListener('click', () => {
        if (!chart) return;
        chart.resetZoom();
        resetZoomBtn.classList.remove('show');
    });

    document.querySelectorAll('.chart-legend-item').forEach(item => {
        item.addEventListener('click', () => {
            const index = parseInt(item.dataset.index);
            if (!chart || !chart.data.datasets || index >= chart.data.datasets.length) return;
            const visible = chart.isDatasetVisible(index);
            chart.setDatasetVisibility(index, !visible);
            chart.update();
            item.classList.toggle('legend-hidden', visible);
        });
    });
}

function getDateRange() {
    const now = new Date();
    let start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    let end = now;

    const activeBtn = document.querySelector('.time-btn.active');
    const range = activeBtn ? activeBtn.dataset.range : 'week';

    if (range === 'week') {
        start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (range === 'month') {
        start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (range === 'halfyear') {
        start = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
    } else if (range === 'year') {
        start = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    } else if (range === 'custom') {
        const startInput = document.getElementById('date-start').value;
        const endInput = document.getElementById('date-end').value;
        if (startInput) start = new Date(startInput);
        if (endInput) end = new Date(endInput);
    }

    return { start, end };
}

function renderAnalysisSummary(filtered) {
    const avgDiastolic = document.getElementById('avg-diastolic');
    const avgSystolic = document.getElementById('avg-systolic');
    const avgHeartrate = document.getElementById('avg-heartrate');
    const countEl = document.getElementById('analysis-summary-count');
    if (!avgDiastolic || !avgSystolic || !avgHeartrate || !countEl) return;

    if (filtered.length === 0) {
        avgDiastolic.textContent = '--';
        avgSystolic.textContent = '--';
        avgHeartrate.textContent = '--';
        countEl.textContent = '该周期内暂无记录';
        return;
    }

    const avg = arr => Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    avgDiastolic.textContent = avg(filtered.map(r => r.diastolic));
    avgSystolic.textContent = avg(filtered.map(r => r.systolic));
    avgHeartrate.textContent = avg(filtered.map(r => r.heartrate));
    countEl.textContent = `共 ${filtered.length} 条记录`;
}

function renderChart() {
    const { start, end } = getDateRange();
    const resetZoomBtn = document.getElementById('btn-reset-zoom');
    const filtered = records.filter(r => {
        const d = new Date(r.date);
        return d >= start && d <= end;
    });
    renderAnalysisSummary(filtered);

    const chartColors = {
        diastolic: '#ffb300',
        systolic: '#e53935',
        heartrate: '#1e88e5',
        grid: 'rgba(127, 181, 219, 0.18)',
        text: '#6f8fad',
        tooltipBg: 'rgba(255, 255, 255, 0.96)',
        tooltipBorder: 'rgba(117, 205, 255, 0.28)',
        tooltipTitle: '#1f4f7d',
        tooltipBody: '#587999'
    };

    document.getElementById('dot-diastolic').style.backgroundColor = chartColors.diastolic;
    document.getElementById('dot-systolic').style.backgroundColor = chartColors.systolic;
    document.getElementById('dot-heartrate').style.backgroundColor = chartColors.heartrate;
    document.querySelectorAll('.chart-legend-item.legend-hidden').forEach(item => {
        item.classList.remove('legend-hidden');
    });

    const ctx = document.getElementById('bp-chart').getContext('2d');

    if (chart) {
        chart.destroy();
    }

    if (filtered.length === 0) {
        resetZoomBtn?.classList.remove('show');
        chart = new Chart(ctx, {
            type: 'line',
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false },
                    title: {
                        display: true,
                        text: '暂无数据',
                        color: chartColors.text,
                        font: {
                            size: 16,
                            weight: '700'
                        },
                        padding: {
                            top: 12,
                            bottom: 12
                        }
                    }
                },
                scales: {
                    x: { display: false },
                    y: { display: false }
                }
            }
        });
        return;
    }

    const labels = filtered.map(r => formatShortDate(r.date));
    const diastolicData = filtered.map(r => r.diastolic);
    const systolicData = filtered.map(r => r.systolic);
    const heartrateData = filtered.map(r => r.heartrate);

    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: '舒张压',
                    data: diastolicData,
                    borderColor: chartColors.diastolic,
                    backgroundColor: 'rgba(255, 179, 0, 0.16)',
                    pointBackgroundColor: chartColors.diastolic,
                    pointBorderColor: chartColors.diastolic,
                    pointBorderWidth: 0,
                    pointRadius: 1,
                    pointHoverRadius: 2,
                    pointHoverBackgroundColor: chartColors.diastolic,
                    pointHoverBorderColor: chartColors.diastolic,
                    fill: false,
                    borderWidth: 1,
                    tension: 0.36
                },
                {
                    label: '收缩压',
                    data: systolicData,
                    borderColor: chartColors.systolic,
                    backgroundColor: 'rgba(229, 57, 53, 0.12)',
                    pointBackgroundColor: chartColors.systolic,
                    pointBorderColor: chartColors.systolic,
                    pointBorderWidth: 0,
                    pointRadius: 1,
                    pointHoverRadius: 2,
                    pointHoverBackgroundColor: chartColors.systolic,
                    pointHoverBorderColor: chartColors.systolic,
                    fill: false,
                    borderWidth: 1,
                    tension: 0.36
                },
                {
                    label: '心率',
                    data: heartrateData,
                    borderColor: chartColors.heartrate,
                    backgroundColor: 'rgba(30, 136, 229, 0.12)',
                    pointBackgroundColor: chartColors.heartrate,
                    pointBorderColor: chartColors.heartrate,
                    pointBorderWidth: 0,
                    pointRadius: 1,
                    pointHoverRadius: 2,
                    pointHoverBackgroundColor: chartColors.heartrate,
                    pointHoverBorderColor: chartColors.heartrate,
                    fill: false,
                    borderWidth: 1,
                    tension: 0.36
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: chartColors.tooltipBg,
                    titleColor: chartColors.tooltipTitle,
                    bodyColor: chartColors.tooltipBody,
                    borderColor: chartColors.tooltipBorder,
                    borderWidth: 1,
                    padding: 12,
                    displayColors: true,
                    usePointStyle: true,
                    titleFont: {
                        size: 13,
                        weight: '700'
                    },
                    bodyFont: {
                        size: 12,
                        weight: '600'
                    },
                    callbacks: {
                        title(items) {
                            if (!items.length) return '';
                            return formatTooltipDate(filtered[items[0].dataIndex].date);
                        },
                        afterTitle(items) {
                            if (!items.length) return '';
                            return `测量时间 ${formatTooltipTime(filtered[items[0].dataIndex].date)}`;
                        },
                        label(context) {
                            const unit = context.dataset.label === '心率' ? 'bpm' : 'mmHg';
                            return `${context.dataset.label} ${context.parsed.y} ${unit}`;
                        }
                    }
                },
                zoom: {
                    limits: {
                        x: { minRange: 3 }
                    },
                    onZoomComplete() {
                        resetZoomBtn?.classList.add('show');
                    },
                    onPanComplete() {
                        resetZoomBtn?.classList.add('show');
                    },
                    pan: {
                        enabled: true,
                        mode: 'x',
                        modifierKey: null
                    },
                    zoom: {
                        wheel: {
                            enabled: true
                        },
                        pinch: {
                            enabled: true
                        },
                        drag: {
                            enabled: false
                        },
                        mode: 'x'
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: chartColors.text,
                        maxRotation: 0,
                        autoSkip: true,
                        font: {
                            size: 11
                        }
                    },
                    grid: {
                        display: false,
                        drawBorder: false
                    },
                    border: {
                        display: false
                    }
                },
                y: {
                    beginAtZero: false,
                    ticks: {
                        color: chartColors.text,
                        font: {
                            size: 11
                        }
                    },
                    grid: {
                        color: chartColors.grid,
                        drawBorder: false
                    },
                    border: {
                        display: false
                    }
                }
            }
        }
    });
}

function setupDataPage() {
    document.getElementById('btn-export').addEventListener('click', async () => {
        if (records.length === 0) {
            showToast('暂无数据可导出', 'info');
            return;
        }

        const exportFileName = getExportFileName();
        const csv = toCSV(records);

        if (window.AndroidFileSaver) {
            const result = window.AndroidFileSaver.saveToDownloads(exportFileName, csv);
            if (result && result.startsWith('success:')) {
                const filePath = result.substring(8);
                showExportResult(true, '导出成功！\n文件已保存到：\n' + filePath);
            } else {
                const errorMsg = result ? result.substring(7) : '未知错误';
                showExportResult(false, '导出失败：\n' + errorMsg);
            }
            return;
        }

        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) {
            try {
                const result = await window.Capacitor.Plugins.Filesystem.writeFile({
                    path: exportFileName,
                    data: csv,
                    directory: 'DOCUMENTS',
                    encoding: 'utf8'
                });
                showExportResult(true, '导出成功！\n文件已保存到：\n' + (result.uri || '应用文档目录'));
            } catch (e) {
                showExportResult(false, '导出失败：\n' + (e.message || '未知错误'));
            }
            return;
        }

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = exportFileName;
        a.click();
        URL.revokeObjectURL(url);
        showExportResult(true, '浏览器默认下载目录/' + exportFileName);
    });

    document.getElementById('btn-import').addEventListener('click', () => {
        document.getElementById('file-import').click();
    });

    document.getElementById('file-import').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            pendingImportData = parseCSV(event.target.result);
            if (pendingImportData.length === 0) {
                showToast('CSV文件格式不正确或无数据', 'error');
                return;
            }
            document.getElementById('modal-import').classList.add('show');
        };
        reader.readAsText(file);
        e.target.value = '';
    });

    document.getElementById('btn-cancel-import').addEventListener('click', () => {
        document.getElementById('modal-import').classList.remove('show');
        pendingImportData = null;
    });

    document.getElementById('btn-confirm-import').addEventListener('click', async () => {
        if (!pendingImportData) return;

        const timestamp = new Date().getTime();
        const backupName = `${CSV_BACKUP_PREFIX}${timestamp}.csv`;

        if (isCapacitor()) {
            const { Filesystem } = window.Capacitor.Plugins;
            const directory = getCapacitorDataDirectory();
            const currentData = toCSV(records);
            await Filesystem.writeFile({
                path: backupName,
                data: currentData,
                directory,
                encoding: 'utf8'
            });
            
            records = pendingImportData;
            await persistRecords();
            
            document.getElementById('modal-import').classList.remove('show');
            pendingImportData = null;
            currentPage = 0;
            loadMoreData(true);
            showToast('数据导入成功，原数据已备份为: ' + backupName, 'success');
            return;
        }

        const currentCSV = toCSV(records);
        const blob = new Blob([currentCSV], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = backupName;
        a.click();
        URL.revokeObjectURL(url);

        records = pendingImportData;
        await persistRecords();

        document.getElementById('modal-import').classList.remove('show');
        pendingImportData = null;
        currentPage = 0;
        loadMoreData(true);
        showToast('数据导入成功，原数据已备份为: ' + backupName, 'success');
    });

    document.getElementById('btn-confirm-export-result').addEventListener('click', () => {
        document.getElementById('modal-export-result').classList.remove('show');
    });
}

async function exportDataForCapacitor(exportFileName) {
    let debugInfo = [];
    debugInfo.push('文件名: ' + exportFileName);

    try {
        const csv = toCSV(records);
        debugInfo.push('CSV数据长度: ' + csv.length);

        debugInfo.push('AndroidFileSaver: ' + (typeof window.AndroidFileSaver !== 'undefined' ? '已定义' : '未定义'));

        if (typeof window.AndroidFileSaver !== 'undefined' && window.AndroidFileSaver && typeof window.AndroidFileSaver.saveToDownloads === 'function') {
            debugInfo.push('调用AndroidFileSaver.saveToDownloads...');
            try {
                const result = window.AndroidFileSaver.saveToDownloads(exportFileName, csv);
                debugInfo.push('保存结果: ' + result);

                if (result && result.startsWith('success:')) {
                    const filePath = result.substring(8);
                    debugInfo.push('导出成功!');
                    debugInfo.push('文件路径: ' + filePath);
                    showExportResult(true, debugInfo.join('\n'));
                } else {
                    const errorMsg = result ? result.substring(7) : '未知错误';
                    debugInfo.push('导出失败: ' + errorMsg);
                    showExportResult(false, debugInfo.join('\n'));
                }
            } catch (e) {
                debugInfo.push('调用异常: ' + e.message);
                showExportResult(false, debugInfo.join('\n'));
            }
        } else {
            debugInfo.push('AndroidFileSaver不可用或方法不存在');
            debugInfo.push('尝试使用Capacitor.Plugins.Filesystem...');

            const Filesystem = window.Capacitor?.Plugins?.Filesystem;
            if (Filesystem) {
                debugInfo.push('Filesystem插件可用');

                try {
                    const result = await Filesystem.writeFile({
                        path: exportFileName,
                        data: csv,
                        directory: 'DOCUMENTS',
                        encoding: 'utf8'
                    });
                    debugInfo.push('Filesystem写入成功: ' + JSON.stringify(result));
                    showExportResult(true, debugInfo.join('\n'));
                } catch (fsErr) {
                    debugInfo.push('Filesystem异常: ' + fsErr.message);
                    showExportResult(false, debugInfo.join('\n'));
                }
            } else {
                debugInfo.push('Filesystem插件也不可用');
                showExportResult(false, debugInfo.join('\n'));
            }
        }
    } catch (error) {
        debugInfo.push('异常: ' + (error.message || '未知错误'));
        showExportResult(false, debugInfo.join('\n'));
    }
}

function loadMoreData(reset = false) {
    if (reset) {
        currentPage = 0;
        document.getElementById('record-list').innerHTML = '';
    }

    const listEl = document.getElementById('record-list');
    const loadingEl = document.getElementById('loading');
    const emptyEl = document.getElementById('empty');

    if (records.length === 0) {
        listEl.innerHTML = '';
        emptyEl.style.display = 'block';
        loadingEl.style.display = 'none';
        return;
    }

    emptyEl.style.display = 'none';
    loadingEl.style.display = 'block';

    const sorted = [...records].sort((a, b) => new Date(b.date) - new Date(a.date));
    const start = currentPage * pageSize;
    const end = Math.min(start + pageSize, sorted.length);
    const pageData = sorted.slice(start, end);

    if (pageData.length === 0) {
        loadingEl.style.display = 'none';
        return;
    }

    pageData.forEach(r => {
        const status = getStatus(r.diastolic, r.systolic, r.heartrate);
        const item = document.createElement('div');
        item.className = 'record-item';
        item.innerHTML = `
            <div>
                <div class="record-date">${formatDate(r.date)}</div>
            </div>
            <div class="record-values">
                <div class="record-bp">${r.systolic}/${r.diastolic} <span class="unit">mmHg</span></div>
                <div class="record-hr">心率: ${r.heartrate} <span class="unit">bpm</span></div>
            </div>
            <span class="status ${status.class}" style="margin-left: 12px;">${status.text}</span>
        `;
        listEl.appendChild(item);
    });

    currentPage++;
    loadingEl.style.display = 'none';

    if (end < sorted.length) {
        window.onscroll = () => {
            if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 100) {
                loadMoreData(false);
            }
        };
    }
}

init();
