// ============================================================================
// WORK PAGE LOGIC — Stage 4 Project Cards + Classic Task Board & Quick Timer
// Preserves localStorage 'rise_tasks' and syncs projects with rise-data.js
// ============================================================================
import { auth } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { loadBucket, saveBucket } from './rise-data.js';

function escapeWorkHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
}

document.addEventListener('DOMContentLoaded', () => {
    // -----------------------------------------
    // Local Sub-Tabs (Project Cards vs Board)
    // -----------------------------------------
    const subTabs = document.querySelectorAll('.work-subtab');
    const subPanes = ['workProjectsPane', 'workBoardPane'];
    subTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const target = tab.getAttribute('data-work-pane');
            subTabs.forEach(t => t.classList.toggle('active', t === tab));
            subPanes.forEach(pid => {
                const el = document.getElementById(pid);
                if (el) el.style.display = pid === target ? '' : 'none';
            });
        });
    });

    // -----------------------------------------
    // Project Cards Synced with users/{uid}/private/productivity
    // -----------------------------------------
    let prodStore = { tasks: [], projects: [], focusSessions: [], goals: [], habits: [], habitLogs: {} };
    let activeWorkProjFilter = 'All';

    const projGrid = document.getElementById('workProjectsGrid');
    const projForm = document.getElementById('workProjForm');
    const projRange = document.getElementById('workProjProgress');
    const projRangeVal = document.getElementById('workProjProgressVal');
    const projCancelBtn = document.getElementById('workProjCancelBtn');

    function getCachedProjects() {
        try {
            const raw = localStorage.getItem('rise_projects');
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    async function saveProjectsStore() {
        try {
            localStorage.setItem('rise_projects', JSON.stringify(prodStore.projects || []));
        } catch { /* ignore */ }
        await saveBucket('productivity', prodStore);
    }

    function renderWorkProjects() {
        if (!projGrid) return;
        const list = (prodStore.projects || []).filter(p => {
            if (activeWorkProjFilter === 'All') return true;
            return (p.status || 'In Progress') === activeWorkProjFilter;
        });

        if (list.length === 0) {
            projGrid.innerHTML = `<div class="work-empty">No projects yet in this filter. Add your first academic or coding project on the left.</div>`;
            return;
        }

        projGrid.innerHTML = list.map(p => {
            const pct = Math.min(100, Math.max(0, Number(p.progress || 0)));
            const status = p.status || 'In Progress';
            return `
                <article class="work-proj-card">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                        <div>
                            <div style="font-weight:800;font-size:0.98rem;color:#191715;">${escapeWorkHtml(p.title)}</div>
                            <div style="font-size:0.75rem;color:#594333;margin-top:2px;">${escapeWorkHtml(p.subject || 'Project')}${p.dueDate ? ' · Due ' + escapeWorkHtml(p.dueDate) : ''}</div>
                        </div>
                        <span class="work-pill ${status === 'Completed' ? 'work-pill--gold' : ''}">${escapeWorkHtml(status)}</span>
                    </div>
                    ${p.description ? `<p style="font-size:0.8rem;color:#594333;line-height:1.45;">${escapeWorkHtml(p.description)}</p>` : ''}
                    <div>
                        <div style="display:flex;justify-content:space-between;font-size:0.74rem;font-weight:700;margin-bottom:5px;">
                            <span style="color:#594333;">Progress</span>
                            <span style="color:#5546D8;">${pct}%</span>
                        </div>
                        <div class="work-gold-track"><div class="work-gold-fill" style="width:${pct}%"></div></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;padding-top:8px;border-top:1px solid rgba(85,70,216,0.1);">
                        <button type="button" class="work-btn-sm work-proj-inc" data-id="${p.id}">+10%</button>
                        <div style="display:flex;gap:6px;">
                            <button type="button" class="work-btn-sm work-proj-edit" data-id="${p.id}">Edit</button>
                            <button type="button" class="work-btn-sm work-proj-del" data-id="${p.id}" style="color:#9D3422;">Delete</button>
                        </div>
                    </div>
                </article>
            `;
        }).join('');

        projGrid.querySelectorAll('.work-proj-inc').forEach(btn => {
            btn.addEventListener('click', async () => {
                const p = prodStore.projects.find(x => x.id === btn.dataset.id);
                if (p) {
                    p.progress = Math.min(100, Number(p.progress || 0) + 10);
                    if (p.progress === 100) p.status = 'Completed';
                    await saveProjectsStore();
                    renderWorkProjects();
                }
            });
        });

        projGrid.querySelectorAll('.work-proj-edit').forEach(btn => {
            btn.addEventListener('click', () => {
                const p = prodStore.projects.find(x => x.id === btn.dataset.id);
                if (!p) return;
                document.getElementById('workProjEditId').value = p.id;
                document.getElementById('workProjTitle').value = p.title || '';
                document.getElementById('workProjSubject').value = p.subject || '';
                document.getElementById('workProjDue').value = p.dueDate || '';
                document.getElementById('workProjStatus').value = p.status || 'In Progress';
                document.getElementById('workProjProgress').value = Number(p.progress || 0);
                if (projRangeVal) projRangeVal.textContent = Number(p.progress || 0);
                document.getElementById('workProjDesc').value = p.description || '';
                document.getElementById('workProjFormTitle').textContent = 'Edit Project';
                if (projCancelBtn) projCancelBtn.style.display = 'inline-block';
            });
        });

        projGrid.querySelectorAll('.work-proj-del').forEach(btn => {
            btn.addEventListener('click', async () => {
                prodStore.projects = prodStore.projects.filter(x => x.id !== btn.dataset.id);
                await saveProjectsStore();
                renderWorkProjects();
            });
        });
    }

    function resetProjForm() {
        document.getElementById('workProjEditId').value = '';
        projForm?.reset();
        if (projRangeVal) projRangeVal.textContent = '0';
        document.getElementById('workProjFormTitle').textContent = 'New Project';
        if (projCancelBtn) projCancelBtn.style.display = 'none';
    }

    projRange?.addEventListener('input', () => {
        if (projRangeVal) projRangeVal.textContent = projRange.value;
    });
    projCancelBtn?.addEventListener('click', resetProjForm);

    projForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const editId = document.getElementById('workProjEditId').value;
        const progress = Number(document.getElementById('workProjProgress').value || 0);
        const status = document.getElementById('workProjStatus').value;
        const payload = {
            id: editId || 'prj_' + Date.now(),
            title: document.getElementById('workProjTitle').value.trim(),
            subject: document.getElementById('workProjSubject').value.trim() || 'Academic Project',
            dueDate: document.getElementById('workProjDue').value,
            status: progress === 100 ? 'Completed' : status,
            progress,
            description: document.getElementById('workProjDesc').value.trim()
        };
        if (!payload.title) return;

        prodStore.projects = prodStore.projects || [];
        const idx = prodStore.projects.findIndex(p => p.id === payload.id);
        if (idx !== -1) prodStore.projects[idx] = payload;
        else prodStore.projects.unshift(payload);

        await saveProjectsStore();
        resetProjForm();
        renderWorkProjects();
    });

    document.getElementById('workProjFilterPills')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.work-filter-pill');
        if (!btn) return;
        activeWorkProjFilter = btn.dataset.workProjFilter || 'All';
        document.querySelectorAll('#workProjFilterPills .work-filter-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderWorkProjects();
    });

    async function hydrateProjects() {
        const bucket = await loadBucket('productivity');
        prodStore = bucket;
        if (!Array.isArray(prodStore.projects) || prodStore.projects.length === 0) {
            const cached = getCachedProjects();
            if (cached.length > 0) prodStore.projects = cached;
        }
        renderWorkProjects();
    }

    hydrateProjects().catch(() => {});
    onAuthStateChanged(auth, () => {
        hydrateProjects().catch(() => {});
    });

    // -----------------------------------------
    // Preserved Legacy Task Checklist Logic
    // -----------------------------------------
    const taskForm = document.getElementById('taskForm');
    const taskInput = document.getElementById('taskInput');
    const taskDate = document.getElementById('taskDate');
    const taskPriority = document.getElementById('taskPriority');
    const todoList = document.getElementById('todoList');
    const doneList = document.getElementById('doneList');
    const todoCount = document.getElementById('todoCount');
    const doneCount = document.getElementById('doneCount');
    const dailyLimitBanner = document.getElementById('dailyLimitBanner');

    const today = new Date().toISOString().split('T')[0];
    if (taskDate) taskDate.value = today;

    let tasks = JSON.parse(localStorage.getItem('rise_tasks')) || [];

    function renderTasks() {
        if (!todoList || !doneList) return;
        todoList.innerHTML = '';
        doneList.innerHTML = '';

        let todo = 0;
        let done = 0;

        const priorityOrder = { "High": 1, "Medium": 2, "Low": 3 };
        tasks.sort((a, b) => {
            if (a.completed !== b.completed) return 0;
            if (a.dueDate !== b.dueDate) {
                return (a.dueDate || "") > (b.dueDate || "") ? 1 : -1;
            }
            return (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2);
        });

        tasks.forEach((task, index) => {
            const li = document.createElement('li');
            li.className = 'task-item';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'task-checkbox';
            checkbox.checked = task.completed;
            checkbox.addEventListener('change', () => toggleTask(index));

            const textWrap = document.createElement('div');
            textWrap.className = 'task-text-wrap';

            const span = document.createElement('span');
            span.className = 'task-text';
            span.textContent = task.text;

            const metaWrap = document.createElement('div');
            metaWrap.className = 'task-meta';
            if (task.dueDate) {
                const d = document.createElement('span');
                d.className = 'task-date';
                d.textContent = task.dueDate;
                metaWrap.appendChild(d);
            }
            if (task.priority) {
                const p = document.createElement('span');
                p.className = `task-priority prio-${task.priority.toLowerCase()}`;
                p.textContent = task.priority;
                metaWrap.appendChild(p);
            }

            textWrap.appendChild(span);
            textWrap.appendChild(metaWrap);

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'delete-btn';
            deleteBtn.innerHTML = '×';
            deleteBtn.title = 'Delete Task';
            deleteBtn.addEventListener('click', () => deleteTask(index));

            li.appendChild(checkbox);
            li.appendChild(textWrap);
            li.appendChild(deleteBtn);

            if (task.completed) {
                doneList.appendChild(li);
                done++;
            } else {
                todoList.appendChild(li);
                todo++;
            }
        });

        if (todoCount) todoCount.textContent = todo;
        if (doneCount) doneCount.textContent = done;

        if (dailyLimitBanner) {
            if (todo > 5) dailyLimitBanner.classList.remove('hidden');
            else dailyLimitBanner.classList.add('hidden');
        }

        localStorage.setItem('rise_tasks', JSON.stringify(tasks));
    }

    taskForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = taskInput.value.trim();
        const dueDate = taskDate.value;
        const priority = taskPriority.value;
        if (text) {
            tasks.unshift({ text, dueDate, priority, completed: false });
            taskInput.value = '';
            taskDate.value = today;
            taskPriority.value = 'Medium';
            renderTasks();
        }
    });

    function toggleTask(index) {
        tasks[index].completed = !tasks[index].completed;
        renderTasks();
    }

    function deleteTask(index) {
        tasks.splice(index, 1);
        renderTasks();
    }

    renderTasks();

    // -----------------------------------------
    // Preserved Legacy Pomodoro Timer Logic
    // -----------------------------------------
    const timeDisplay = document.getElementById('timeDisplay');
    const pomoToggleBtn = document.getElementById('pomoToggleBtn');
    const pomoResetBtn = document.getElementById('pomoResetBtn');
    const modeFocus = document.getElementById('modeFocus');
    const modeBreak = document.getElementById('modeBreak');

    let timerInterval = null;
    let isTimerRunning = false;
    let timeLeft = 25 * 60;
    let currentMode = 'focus';

    function formatTime(seconds) {
        const m = Math.floor(seconds / 60).toString().padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    }

    function updateTimeDisplay() {
        if (timeDisplay) timeDisplay.textContent = formatTime(timeLeft);
    }

    function setMode(mode) {
        if (isTimerRunning) toggleTimer();
        currentMode = mode;
        if (mode === 'focus') {
            timeLeft = 25 * 60;
            modeFocus?.classList.add('active');
            modeBreak?.classList.remove('active');
        } else {
            timeLeft = 5 * 60;
            modeBreak?.classList.add('active');
            modeFocus?.classList.remove('active');
        }
        updateTimeDisplay();
    }

    modeFocus?.addEventListener('click', () => setMode('focus'));
    modeBreak?.addEventListener('click', () => setMode('break'));

    function toggleTimer() {
        if (isTimerRunning) {
            clearInterval(timerInterval);
            if (pomoToggleBtn) {
                pomoToggleBtn.textContent = 'Start';
                pomoToggleBtn.classList.remove('active');
            }
        } else {
            timerInterval = setInterval(() => {
                if (timeLeft > 0) {
                    timeLeft--;
                    updateTimeDisplay();
                } else {
                    clearInterval(timerInterval);
                    if (pomoToggleBtn) {
                        pomoToggleBtn.textContent = 'Start';
                        pomoToggleBtn.classList.remove('active');
                    }
                    isTimerRunning = false;
                    setMode(currentMode === 'focus' ? 'break' : 'focus');
                    alert(currentMode === 'break' ? 'Focus time complete! Take a break.' : 'Break time over! Back to focus.');
                }
            }, 1000);
            if (pomoToggleBtn) {
                pomoToggleBtn.textContent = 'Pause';
                pomoToggleBtn.classList.add('active');
            }
        }
        isTimerRunning = !isTimerRunning;
    }

    pomoToggleBtn?.addEventListener('click', toggleTimer);
    pomoResetBtn?.addEventListener('click', () => setMode(currentMode));
    updateTimeDisplay();
});
