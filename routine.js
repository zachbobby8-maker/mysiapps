// Routine SI: timed tasks, daily words and a lightweight movement log.
const DAY = 86400000;
const $ = (id) => document.getElementById(id);
const uid = () => `rt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const dayKey = (date = new Date()) => { const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const d = String(date.getDate()).padStart(2, '0'); return `${y}-${m}-${d}`; };
const dayNum = (date = new Date()) => date.getDay() || 7;
const esc = (value) => String(value || '').trim();

const seed = () => ({
  tasks: [
    { id: uid(), time: '07:30', task: 'Check the water tank', instruction: 'Refill if it is below 35%.', level: 'important', days: [1, 2, 3, 4, 5, 6, 7], enabled: true },
    { id: uid(), time: '12:00', task: 'Movement check', instruction: 'Take a short break if movement is below normal.', level: 'gentle', days: [1, 2, 3, 4, 5, 6, 7], enabled: true },
    { id: uid(), time: '18:00', task: 'Check the battery', instruction: 'Reduce heavy loads if charge is below 25%.', level: 'important', days: [1, 2, 3, 4, 5, 6, 7], enabled: true },
  ],
  words: ['steady', 'notice', 'begin', 'repair', 'rest'],
  wordHistory: {},
  completions: {},
  movement: { enabled: true, target: 30, minutes: {} },
  alerts: {},
});

export function normalizeRoutine(value) {
  const base = seed();
  const source = value && typeof value === 'object' ? value : {};
  const tasks = Array.isArray(source.tasks) ? source.tasks.map((task) => ({
    id: esc(task.id) || uid(), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(task.time) ? task.time : '09:00',
    task: esc(task.task) || 'Routine task', instruction: esc(task.instruction) || 'Follow the plan.',
    level: ['gentle', 'important', 'urgent'].includes(task.level) ? task.level : 'gentle',
    days: Array.isArray(task.days) && task.days.length ? task.days.filter((n) => n >= 1 && n <= 7) : [1, 2, 3, 4, 5, 6, 7], enabled: task.enabled !== false,
  })) : base.tasks;
  const words = Array.isArray(source.words) ? source.words.map(esc).filter(Boolean).slice(0, 365) : base.words;
  return {
    tasks, words, wordHistory: source.wordHistory && typeof source.wordHistory === 'object' ? source.wordHistory : {},
    completions: source.completions && typeof source.completions === 'object' ? source.completions : {},
    movement: { ...base.movement, ...(source.movement || {}), target: Math.max(1, Number(source.movement?.target) || base.movement.target), minutes: source.movement?.minutes || {} },
    alerts: source.alerts && typeof source.alerts === 'object' ? source.alerts : {},
  };
}

let ctx = null;
let selected = '';
const text = {
  title: "Today's plan", sub: 'Timed tasks, decisions and a small daily signal.', local: 'Times use this device', noTasks: 'Nothing scheduled today.', done: 'Done', skip: 'Skip', skipped: 'Skipped', upcoming: 'Upcoming', overdue: 'Due now',
  word: "Today's word", read: 'Mark as read', seen: 'Seen today', movement: 'Movement', movementText: (n, target) => `${n} of ${target} minutes`, log: 'Log 5 minutes', movementOff: 'Movement tracking is off.',
  edit: 'Edit routine', add: 'Add timed task', save: 'Save task', cancel: 'Cancel', remove: 'Remove', task: 'Task name', time: 'Time', instruction: 'Decision or instruction', level: 'Alert level', gentle: 'Gentle reminder', important: 'Important', urgent: 'Urgent', days: 'Repeat on', enabled: 'Enabled', words: 'Daily words or messages', wordsHint: 'One per line', target: 'Movement target (minutes)', movementEnable: 'Track movement while SI Player is open', saved: 'Routine saved.', movementSaved: 'Movement logged.', taskNeeded: 'Add a task name and instruction first.',
};
const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const localDate = () => new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const todayTasks = () => { const r = ctx.getLib().routine; const day = dayNum(); return r.tasks.filter((task) => task.enabled && task.days.includes(day)).sort((a, b) => a.time.localeCompare(b.time)); };
const state = (task, key = dayKey()) => ctx.getLib().routine.completions[key]?.[task.id] || '';
const setState = (task, value, key = dayKey()) => { const r = ctx.getLib().routine; r.completions[key] = { ...(r.completions[key] || {}), [task.id]: value }; ctx.save(); };

function make(tag, cls, value) { const node = document.createElement(tag); if (cls) node.className = cls; if (value !== undefined) node.textContent = value; return node; }
function levelLabel(level) { return level === 'urgent' ? text.urgent : level === 'important' ? text.important : text.gentle; }
function due(task) { const now = new Date(); const [hour, minute] = task.time.split(':').map(Number); return now.getHours() > hour || (now.getHours() === hour && now.getMinutes() >= minute); }
function wordForToday() {
  const r = ctx.getLib().routine;
  if (!r.words.length) return '';
  const key = dayKey();
  if (!r.wordHistory[key]) r.wordHistory[key] = { word: r.words[Math.floor((Date.now() / DAY + 3) % r.words.length)], read: false };
  return r.wordHistory[key];
}

function renderTasks() {
  const list = $('routineTasks');
  const tasks = todayTasks();
  list.replaceChildren();
  if (!tasks.length) { list.append(make('p', 'routine-empty', text.noTasks)); return; }
  tasks.forEach((task) => {
    const status = state(task);
    const li = make('li', `routine-task ${status ? `is-${status}` : ''}`);
    const time = make('time', 'routine-time', task.time);
    const copy = make('div', 'routine-copy');
    copy.append(make('strong', '', task.task), make('small', '', task.instruction), make('em', `routine-level is-${task.level}`, levelLabel(task.level)));
    const actions = make('div', 'routine-actions');
    if (status) actions.append(make('span', 'routine-state', status === 'done' ? text.done : text.skipped));
    else {
      const done = make('button', 'btn btn-main', text.done); done.type = 'button'; done.addEventListener('click', () => { setState(task, 'done'); render(); });
      const skip = make('button', 'btn', text.skip); skip.type = 'button'; skip.addEventListener('click', () => { setState(task, 'skipped'); render(); }); actions.append(done, skip);
    }
    li.append(time, copy, actions); list.append(li);
  });
}

function renderWord() {
  const r = ctx.getLib().routine; const word = wordForToday(); const box = $('routineWord');
  box.replaceChildren(make('span', 'routine-label', text.word));
  if (!word) { box.append(make('strong', '', '—')); return; }
  box.append(make('strong', '', word.word));
  const button = make('button', 'btn', word.read ? text.seen : text.read); button.type = 'button'; button.disabled = word.read;
  button.addEventListener('click', () => { word.read = true; ctx.save(); renderWord(); ctx.toast(text.saved); }); box.append(button);
}

function renderMovement() {
  const r = ctx.getLib().routine; const box = $('routineMovement'); box.replaceChildren();
  if (!r.movement.enabled) { box.append(make('span', 'routine-label', text.movementOff)); return; }
  const minutes = Number(r.movement.minutes[dayKey()]) || 0; const target = Number(r.movement.target) || 30;
  const copy = make('div', 'routine-movement-copy'); copy.append(make('strong', '', text.movement), make('span', '', text.movementText(minutes, target)));
  const track = make('div', 'routine-track'); const fill = make('i'); fill.style.width = `${Math.min(100, (minutes / target) * 100)}%`; track.append(fill);
  const button = make('button', 'btn', text.log); button.type = 'button'; button.addEventListener('click', () => { r.movement.minutes[dayKey()] = minutes + 5; ctx.save(); renderMovement(); ctx.toast(text.movementSaved); });
  box.append(copy, track, button);
}

function field(label, type, value, name, placeholder = '') { const wrap = make('label', 'routine-field'); wrap.append(make('span', '', label)); const input = document.createElement(type === 'select' ? 'select' : 'input'); input.name = name; input.value = value || ''; if (placeholder) input.placeholder = placeholder; if (type !== 'select') input.type = type; wrap.append(input); return wrap; }
function renderEditor() {
  const r = ctx.getLib().routine; const list = $('routineEditorList'); list.replaceChildren();
  r.tasks.forEach((task) => {
    const row = make('article', 'routine-edit-row');
    const head = make('div', 'routine-edit-head'); head.append(make('strong', '', task.task), make('span', 'routine-edit-time', task.time));
    const grid = make('div', 'routine-edit-grid');
    const name = field(text.task, 'text', task.task, 'task'); name.querySelector('input').maxLength = 80;
    const time = field(text.time, 'time', task.time, 'time');
    const instruction = field(text.instruction, 'text', task.instruction, 'instruction'); instruction.classList.add('wide'); instruction.querySelector('input').maxLength = 180;
    const level = field(text.level, 'select', '', 'level'); const select = level.querySelector('select'); [['gentle', text.gentle], ['important', text.important], ['urgent', text.urgent]].forEach(([value, label]) => { const option = make('option', '', label); option.value = value; option.selected = value === task.level; select.append(option); });
    grid.append(name, time, instruction, level);
    const days = make('fieldset', 'routine-days'); days.append(make('legend', '', text.days)); dayNames.forEach((nameText, index) => { const label = make('label'); const check = document.createElement('input'); check.type = 'checkbox'; check.value = String(index + 1); check.checked = task.days.includes(index + 1); label.append(check, make('span', '', nameText)); days.append(label); });
    const controls = make('div', 'routine-edit-controls'); const enabled = make('label', 'routine-check'); const enabledBox = document.createElement('input'); enabledBox.type = 'checkbox'; enabledBox.name = 'enabled'; enabledBox.checked = task.enabled; enabled.append(enabledBox, make('span', '', text.enabled));
    const saveButton = make('button', 'btn btn-main', text.save); saveButton.type = 'button'; saveButton.addEventListener('click', () => saveTask(task, row));
    const removeButton = make('button', 'btn btn-risk', text.remove); removeButton.type = 'button'; removeButton.addEventListener('click', () => { r.tasks = r.tasks.filter((item) => item.id !== task.id); ctx.save(); render(); ctx.toast(text.saved); }); controls.append(enabled, saveButton, removeButton);
    row.append(head, grid, days, controls); list.append(row);
  });
}
function saveTask(task, row) {
  const input = (name) => row.querySelector(`[name="${name}"]`);
  const name = esc(input('task').value), instruction = esc(input('instruction').value), chosen = [...row.querySelectorAll('.routine-days input:checked')].map((box) => Number(box.value));
  if (!name || !instruction || !chosen.length) { ctx.toast(text.taskNeeded); return; }
  Object.assign(task, { task: name, instruction, time: input('time').value || '09:00', level: input('level').value, days: chosen, enabled: input('enabled').checked }); ctx.save(); render(); ctx.toast(text.saved);
}
function addTask() { const r = ctx.getLib().routine; r.tasks.push({ id: uid(), time: '09:00', task: 'New task', instruction: 'Write the decision here.', level: 'gentle', days: [1, 2, 3, 4, 5], enabled: true }); selected = 'editor'; render(); }
function saveSettings() { const r = ctx.getLib().routine; r.words = $('routineWords').value.split(/\r?\n/).map(esc).filter(Boolean).slice(0, 365); r.movement.enabled = $('routineMovementEnable').checked; r.movement.target = Math.max(1, Number($('routineTarget').value) || 30); ctx.save(); renderWord(); renderMovement(); ctx.toast(text.saved); }

export function render() {
  const r = ctx.getLib().routine; $('routineDate').textContent = `${localDate()} · ${text.local}`; renderTasks(); renderWord(); renderMovement();
  $('routineWords').value = r.words.join('\n'); $('routineMovementEnable').checked = r.movement.enabled; $('routineTarget').value = r.movement.target;
  $('routineEditor').hidden = selected !== 'editor'; $('routineEditToggle').textContent = selected === 'editor' ? 'Hide editor' : text.edit;
  if (selected === 'editor') renderEditor();
}

export function tick() {
  const r = ctx.getLib().routine; const key = dayKey();
  todayTasks().forEach((task) => {
    if (!due(task) || state(task, key) || r.alerts[`${key}:${task.id}`]) return;
    r.alerts[`${key}:${task.id}`] = true; ctx.post(`${task.task}: ${task.instruction}`, { title: 'Routine reminder' }); ctx.save();
  });
}
export function initRoutine(context) { ctx = context; ctx.getLib().routine = normalizeRoutine(ctx.getLib().routine); $('routineEditToggle').addEventListener('click', () => { selected = selected === 'editor' ? '' : 'editor'; render(); }); $('routineAdd').addEventListener('click', addTask); $('routineSettings').addEventListener('submit', (event) => { event.preventDefault(); saveSettings(); }); render(); }

