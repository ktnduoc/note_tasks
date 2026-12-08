// ===== State =====
let categories = [];
let tasks = [];

// ===== Helpers =====
function formatDate(d) {
  if (!d) return '';
  const date = new Date(d);
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function localDateInput(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return [year, month, day].join('-');
}

function formatDateInput(d) {
  if (!d) return '';
  const date = new Date(d);
  return date.toISOString().split('T')[0];
}

function showToast(msg, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className = `toast ${type}`;
  setTimeout(() => toast.classList.add('hidden'), 2500);
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function isOverdue(dueDate) {
  if (!dueDate) return false;
  return new Date(dueDate) < new Date();
}

// ===== Render =====
function renderCategories() {
  const filter = document.getElementById('filterCategory');
  const selected = filter.value;
  filter.replaceChildren(new Option('Tất cả danh mục', ''));
  categories.forEach(category => filter.add(new Option(category.name, category._id)));
  if (categories.some(category => category._id === selected)) filter.value = selected;
}

function renderTasks() {
  renderBoard();
}

// ===== Kanban Board =====
function statusFromProgress(progress) {
  const p = Number(progress) || 0;
  if (p >= 100) return 'done';
  if (p > 0) return 'doing';
  return 'todo';
}

function progressFromStatus(status, currentProgress) {
  if (status === 'done') return 100;
  if (status === 'todo') return 0;
  const p = Number(currentProgress) || 0;
  return (p > 0 && p < 100) ? p : 50;
}

function stripHtmlPlain(html) {
  if (!html) return '';
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.textContent;
}

function isHtmlContent(str) {
  return typeof str === 'string' && /<\/?[a-z][\s\S]*>/i.test(str);
}

function renderBoard() {
  const lists = {
    todo: document.querySelector('.kanban-list[data-status="todo"]'),
    doing: document.querySelector('.kanban-list[data-status="doing"]'),
    done: document.querySelector('.kanban-list[data-status="done"]'),
  };
  if (!lists.todo) return;

  const buckets = { todo: [], doing: [], done: [] };
  tasks.forEach(t => {
    const s = statusFromProgress(t.progress);
    buckets[s].push(t);
  });

  Object.keys(lists).forEach(s => {
    lists[s].innerHTML = buckets[s].length
      ? buckets[s].map(t => stickyNoteHtml(t)).join('')
      : `<div class="kanban-empty">Kéo task vào đây</div>`;
  });

  document.getElementById('countTodo').textContent = buckets.todo.length;
  document.getElementById('countDoing').textContent = buckets.doing.length;
  document.getElementById('countDone').textContent = buckets.done.length;

  bindStickyEvents();
}

function stickyNoteHtml(t) {
  const catColor = t.category?.color || '#6366f1';
  const catName = escapeHtml(t.category?.name || 'Không có');
  const prio = t.priority || 'medium';
  const isDone = (t.progress || 0) >= 100 || t.completed;

  // Màu sticky note: ưu tiên task.color, fallback theo priority
  let bgColor = t.color || '';
  if (!bgColor) {
    if (prio === 'high') bgColor = '#fee2e2';
    else if (prio === 'low') bgColor = '#dcfce7';
    else bgColor = '#fef9c3';
  }

  let bodyHtml = '';
  if (t.description) {
    if (isHtmlContent(t.description)) {
      bodyHtml = `<div class="sticky-body">${t.description}</div>`;
    } else {
      bodyHtml = `<div class="sticky-body">${escapeHtml(t.description).replace(/\n/g, '<br>')}</div>`;
    }
  }

  const dueLabel = t.dueDate ? formatDate(t.dueDate) : '';
  const overdueClass = (t.dueDate && isOverdue(t.dueDate) && !isDone) ? 'overdue' : '';
  const dueHtml = dueLabel
    ? `<span class="sticky-due ${overdueClass}">📅 ${dueLabel}</span>`
    : '<span class="sticky-due"></span>';

  const progress = Number(t.progress) || 0;

  return `
    <article class="sticky-note ${isDone ? 'is-done' : ''}"
             style="--note-accent:${catColor};background:${bgColor}"
             data-id="${t._id}"
             draggable="true">
      <div class="sticky-header">
        <div class="sticky-title">${escapeHtml(t.name)}</div>
        <span class="sticky-cat" style="background:${catColor}20;color:${catColor}">${catName}</span>
      </div>
      ${bodyHtml}
      <div class="sticky-progress-wrap"><div class="sticky-progress-fill" style="width:${progress}%"></div></div>
      <div class="sticky-footer">
        <span class="sticky-prio-badge ${prio}" title="Ưu tiên ${prio}"></span>
        ${dueHtml}
        <span>${progress}%</span>
      </div>
    </article>`;
}

let dragTaskId = null;

function bindStickyEvents() {
  document.querySelectorAll('.sticky-note').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.id;
      if (id) viewTaskDetail(id);
    });
    el.addEventListener('dragstart', (e) => {
      dragTaskId = el.dataset.id;
      el.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragTaskId); } catch (_) {}
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('dragging');
      dragTaskId = null;
      document.querySelectorAll('.kanban-column.drag-over').forEach(c => c.classList.remove('drag-over'));
    });
  });
}

function bindBoardEvents() {
  document.querySelectorAll('.kanban-column').forEach(col => {
    col.addEventListener('dragover', (e) => {
      if (!dragTaskId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      col.classList.add('drag-over');
    });
    col.addEventListener('dragleave', (e) => {
      if (e.target === col) col.classList.remove('drag-over');
    });
    col.addEventListener('drop', async (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const id = dragTaskId;
      if (!id) return;
      const newStatus = col.dataset.status;
      const task = tasks.find(t => t._id === id);
      if (!task) return;
      const currentStatus = statusFromProgress(task.progress);
      if (currentStatus === newStatus) return;
      const newProgress = progressFromStatus(newStatus, task.progress);

      // Optimistic UI: di chuyển ngay sang cột mới + spinner cho biết đang đồng bộ
      const cardEl = document.querySelector(`.sticky-note[data-id="${id}"]`);
      const targetList = col.querySelector('.kanban-list');
      if (cardEl && targetList) {
        const emptyEl = targetList.querySelector('.kanban-empty');
        if (emptyEl) emptyEl.remove();
        targetList.appendChild(cardEl);
        cardEl.classList.add('is-syncing');
        cardEl.setAttribute('draggable', 'false');
        if (!cardEl.querySelector('.sticky-loading')) {
          const sp = document.createElement('div');
          sp.className = 'sticky-loading';
          sp.innerHTML = '<div class="sticky-spinner"></div>';
          cardEl.appendChild(sp);
        }
      }
      col.classList.add('is-syncing');

      try {
        await noteStorage.updateTask(id, { progress: newProgress, completed: newProgress >= 100 });
        loadAll();
        showToast('Đã chuyển task');
      } catch (err) {
        showToast(err.message, 'error');
        loadAll();
      } finally {
        col.classList.remove('is-syncing');
      }
    });
  });

  document.querySelectorAll('.kanban-add-btn').forEach(btn => {
    btn.onclick = () => {
      const status = btn.dataset.status;
      openAddTaskModal({ initialStatus: status });
    };
  });
}

// ===== Copy Task ID =====
function copyTaskId(id) {
  navigator.clipboard.writeText(id).then(() => {
    showToast('Đã copy mã task!');
  }).catch(() => {
    // Fallback
    const el = document.createElement('textarea');
    el.value = id;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    showToast('Đã copy mã task!');
  });
}

// ===== Task Detail Modal =====
function viewTaskDetail(id) {
  const task = fetchTasks().find(task => task._id === id);
  if (!task) return;

  const modal = document.getElementById('taskModal');
  const name = document.getElementById('taskModalName');
  const category = document.getElementById('taskModalCategory');
  const status = document.getElementById('taskModalStatus');
  const description = document.getElementById('taskModalDescription');
  const descSection = document.getElementById('taskModalDescSection');
  const progressBar = document.getElementById('taskModalProgressBar');
  const progressText = document.getElementById('taskModalProgressText');
  const createdDate = document.getElementById('taskModalCreatedDate');
  const dueDate = document.getElementById('taskModalDueDate');
  const dueDateItem = document.getElementById('taskModalDueDateItem');
  const editBtn = document.getElementById('taskModalEdit');
  const accentColor = task.color || task.category?.color || '#6366f1';

  modal.style.setProperty('--task-accent', accentColor);

  name.textContent = task.name;

  if (task.description) {
    if (isHtmlContent(task.description)) {
      description.innerHTML = task.description;
      description.classList.add('rich-content');
    } else {
      description.textContent = task.description;
      description.classList.remove('rich-content');
    }
    descSection.style.display = 'block';
  } else {
    description.innerHTML = '<span class="task-empty-description">Chưa có mô tả chi tiết</span>';
    description.classList.remove('rich-content');
    descSection.style.display = 'block';
  }

  const catDot = category.querySelector('.task-category-dot');
  const catText = category.querySelector('span:last-child');
  catDot.style.background = task.category?.color || '#6366f1';
  catText.textContent = task.category?.name || 'Không có';

  if (task.completed) {
    status.className = 'task-status-badge completed';
    status.textContent = '✓ Đã hoàn thành';
  } else {
    status.className = 'task-status-badge pending';
    status.textContent = '⏳ Đang thực hiện';
  }

  const progress = task.progress || 0;
  progressBar.style.width = `${progress}%`;
  progressText.textContent = `${progress}%`;

  createdDate.textContent = formatDate(task.date);

  if (task.dueDate) {
    dueDate.textContent = formatDate(task.dueDate);
    if (isOverdue(task.dueDate) && !task.completed) {
      dueDateItem.classList.add('overdue');
    } else {
      dueDateItem.classList.remove('overdue');
    }
  } else {
    dueDate.textContent = 'Chưa đặt';
    dueDateItem.classList.remove('overdue');
  }

  editBtn.style.display = 'inline-block';
  editBtn.onclick = () => {
    modal.classList.remove('active');
    openEditModal(id);
  };

  modal.classList.add('active');
}

// ===== Edit Task Modal =====
let editingTaskId = null;
let editQuill = null;
let addQuill = null;

const QUILL_TOOLBAR = [
  [{ header: [1, 2, 3, false] }],
  [{ font: [] }, { size: ['small', false, 'large', 'huge'] }],
  ['bold', 'italic', 'underline', 'strike'],
  [{ color: [] }, { background: [] }],
  [{ list: 'ordered' }, { list: 'bullet' }, { indent: '-1' }, { indent: '+1' }],
  [{ align: [] }],
  ['blockquote', 'code-block', 'link'],
  ['clean']
];

function ensureEditQuill() {
  if (editQuill || typeof Quill === 'undefined') return editQuill;
  const el = document.getElementById('editTaskDescEditor');
  if (!el) return null;
  editQuill = new Quill(el, {
    theme: 'snow',
    placeholder: 'Nhập mô tả chi tiết...',
    modules: { toolbar: QUILL_TOOLBAR }
  });
  return editQuill;
}

function ensureAddQuill() {
  if (addQuill || typeof Quill === 'undefined') return addQuill;
  const el = document.getElementById('addTaskDescEditor');
  if (!el) return null;
  addQuill = new Quill(el, {
    theme: 'snow',
    placeholder: 'Nhập mô tả chi tiết...',
    modules: { toolbar: QUILL_TOOLBAR }
  });
  return addQuill;
}

function quillIsEmpty(q) {
  if (!q) return true;
  const text = q.getText().trim();
  return text === '';
}

function openEditModal(id) {
  const task = fetchTasks().find(t => t._id === id);
  if (!task) return;

  editingTaskId = id;
  document.getElementById('editTaskName').value = task.name;
  const q = ensureEditQuill();
  if (q) {
    if (task.description && isHtmlContent(task.description)) {
      q.root.innerHTML = task.description;
    } else {
      q.setText(task.description || '');
    }
  }
  const taskColor = task.color || '';
  document.getElementById('editTaskColorValue').value = taskColor;
  syncTaskColorSwatches('edit', taskColor);
  document.getElementById('editTaskProgress').value = task.progress || 0;
  document.getElementById('editProgressLabel').textContent = task.progress || 0;
  document.getElementById('editTaskDueDate').value = task.dueDate ? formatDateInput(task.dueDate) : '';
  document.getElementById('editTaskModal').classList.add('active');
}

function closeEditModal() {
  document.getElementById('editTaskModal').classList.remove('active');
  editingTaskId = null;
}

function openAddTaskModal(opts = {}) {
  document.getElementById('addTaskDate').value = localDateInput();
  document.getElementById('addTaskName').value = '';
  const q = ensureAddQuill();
  if (q) q.setText('');
  document.getElementById('addTaskPriority').value = 'medium';
  document.getElementById('addTaskColorValue').value = '';
  syncTaskColorSwatches('add', '');

  let initialProgress = 0;
  if (opts.initialStatus === 'doing') initialProgress = 50;
  else if (opts.initialStatus === 'done') initialProgress = 100;
  document.getElementById('addTaskProgress').value = initialProgress;
  document.getElementById('addProgressLabel').textContent = initialProgress;
  document.getElementById('addTaskDueDate').value = '';
  // Đổ danh sách danh mục
  const catSelect = document.getElementById('addTaskCategory');
  catSelect.innerHTML = (categories || []).map(c => `<option value="${c._id}">${escapeHtml(c.name)}</option>`).join('');
  document.getElementById('addTaskModal').classList.add('active');
}
window.openAddTaskModal = openAddTaskModal;

function closeAddModal() {
  document.getElementById('addTaskModal').classList.remove('active');
}

// ===== Category Modal (Add / Edit) =====
let editingCategoryId = null;

function openCategoryModal(mode, categoryId = null) {
  const modal = document.getElementById('categoryModal');
  const title = document.getElementById('categoryModalTitle');
  const nameInput = document.getElementById('categoryModalName');
  const colorInput = document.getElementById('categoryModalColor');
  const colorHex = document.getElementById('categoryModalColorHex');
  const delBtn = document.getElementById('categoryModalDelete');

  if (mode === 'edit') {
    const cat = categories.find(c => c._id === categoryId);
    if (!cat) {
      showToast('Không tìm thấy danh mục', 'error');
      return;
    }
    editingCategoryId = categoryId;
    title.textContent = 'Sửa danh mục';
    nameInput.value = cat.name || '';
    const color = cat.color || '#6366f1';
    colorInput.value = color;
    colorHex.value = color;
    delBtn.style.display = '';
  } else {
    editingCategoryId = null;
    title.textContent = 'Thêm danh mục';
    nameInput.value = '';
    colorInput.value = '#6366f1';
    colorHex.value = '#6366f1';
    delBtn.style.display = 'none';
  }
  syncCategoryColorPresets(colorInput.value);
  modal.classList.add('active');
  setTimeout(() => nameInput.focus(), 50);
}

function closeCategoryModal() {
  document.getElementById('categoryModal').classList.remove('active');
  editingCategoryId = null;
}

function syncCategoryColorPresets(activeColor) {
  document.querySelectorAll('.cat-color-preset').forEach(b => {
    b.classList.toggle('active', (b.dataset.color || '').toLowerCase() === (activeColor || '').toLowerCase());
  });
}

function repopulateAddTaskCategorySelect(selectedId) {
  const catSelect = document.getElementById('addTaskCategory');
  if (!catSelect) return;
  catSelect.innerHTML = (categories || []).map(c => `<option value="${c._id}">${escapeHtml(c.name)}</option>`).join('');
  if (selectedId) catSelect.value = selectedId;
}

function syncTaskColorSwatches(mode, activeColor) {
  const modal = mode === 'edit' ? 'editTaskModal' : 'addTaskModal';
  document.querySelectorAll(`#${modal} .task-color-swatch`).forEach(btn => {
    btn.classList.toggle('active', btn.dataset.color === activeColor);
  });
}

function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

document.addEventListener('DOMContentLoaded', async () => {
  // Close detail modal
  document.getElementById('taskModalClose').addEventListener('click', () => {
    document.getElementById('taskModal').classList.remove('active');
  });
  document.getElementById('taskModalCloseBtn').addEventListener('click', () => {
    document.getElementById('taskModal').classList.remove('active');
  });
  document.getElementById('taskModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('taskModal')) {
      document.getElementById('taskModal').classList.remove('active');
    }
  });

  // Edit modal events
  document.getElementById('editTaskModalClose').addEventListener('click', closeEditModal);
  document.getElementById('editTaskCancel').addEventListener('click', closeEditModal);
  document.getElementById('editTaskModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('editTaskModal')) closeEditModal();
  });

  document.getElementById('editTaskDelete')?.addEventListener('click', async () => {
    if (!editingTaskId) return;
    if (!confirm('Xoá task này?')) return;
    try {
      await noteStorage.deleteTask(editingTaskId);
      showToast('Đã xoá task');
      closeEditModal();
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('editTaskSave').addEventListener('click', async () => {
    if (!editingTaskId) return;
    const q = ensureEditQuill();
    const desc = (q && !quillIsEmpty(q)) ? q.root.innerHTML : '';
    const colorValue = document.getElementById('editTaskColorValue').value.trim();
    const updates = {
      name: document.getElementById('editTaskName').value.trim(),
      description: desc,
      color: colorValue || null,
      progress: Math.min(100, Math.max(0, parseInt(document.getElementById('editTaskProgress').value) || 0)),
      dueDate: document.getElementById('editTaskDueDate').value || null,
    };
    updates.completed = updates.progress >= 100;
    if (!updates.name) return showToast('Tên task không được để trống', 'error');
    try {
      await noteStorage.updateTask(editingTaskId, updates);
      showToast('Đã cập nhật task');
      closeEditModal();
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Add modal events
  document.getElementById('addTaskModalClose').addEventListener('click', closeAddModal);
  document.getElementById('addTaskCancel').addEventListener('click', closeAddModal);
  document.getElementById('addTaskModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('addTaskModal')) closeAddModal();
  });
  document.getElementById('addTaskSave').addEventListener('click', async () => {
    const name = document.getElementById('addTaskName').value.trim();
    const q = ensureAddQuill();
    const desc = (q && !quillIsEmpty(q)) ? q.root.innerHTML : '';
    const category = document.getElementById('addTaskCategory').value;
    const priority = document.getElementById('addTaskPriority').value;
    const date = document.getElementById('addTaskDate').value;
    const dueDate = document.getElementById('addTaskDueDate').value;
    const progress = Math.min(100, Math.max(0, parseInt(document.getElementById('addTaskProgress').value) || 0));
    const colorValue = document.getElementById('addTaskColorValue').value.trim();
    if (!name || !category || !date) return showToast('Vui lòng điền tên, danh mục và ngày', 'error');
    try {
      await noteStorage.createTask({ name, description: desc, category, priority, date, dueDate: dueDate || null, progress, completed: progress >= 100, color: colorValue || null });
      showToast('Đã thêm task');
      closeAddModal();
      loadAll();
    } catch (err) { showToast(err.message, 'error'); }
  });

  // Category modal trigger từ icon trong Add Task
  document.getElementById('btnAddCategory')?.addEventListener('click', () => openCategoryModal('create'));
  document.getElementById('btnEditCategory')?.addEventListener('click', () => {
    const id = document.getElementById('addTaskCategory').value;
    if (!id) return showToast('Hãy chọn danh mục cần sửa', 'error');
    openCategoryModal('edit', id);
  });

  // Category modal events
  document.getElementById('categoryModalClose')?.addEventListener('click', closeCategoryModal);
  document.getElementById('categoryModalCancel')?.addEventListener('click', closeCategoryModal);
  document.getElementById('categoryModal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('categoryModal')) closeCategoryModal();
  });

  const catColorInput = document.getElementById('categoryModalColor');
  const catColorHex = document.getElementById('categoryModalColorHex');
  catColorInput?.addEventListener('input', (e) => {
    catColorHex.value = e.target.value;
    syncCategoryColorPresets(e.target.value);
  });
  catColorHex?.addEventListener('input', (e) => {
    const v = e.target.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) {
      catColorInput.value = v;
      syncCategoryColorPresets(v);
    }
  });
  document.querySelectorAll('.cat-color-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      catColorInput.value = color;
      catColorHex.value = color;
      syncCategoryColorPresets(color);
    });
  });

  document.getElementById('categoryModalSave')?.addEventListener('click', async () => {
    const name = document.getElementById('categoryModalName').value.trim();
    const color = document.getElementById('categoryModalColor').value;
    if (!name) return showToast('Tên danh mục không được trống', 'error');
    try {
      let saved;
      if (editingCategoryId) {
        saved = await noteStorage.updateCategory(editingCategoryId, { name, color });
        showToast('Đã cập nhật danh mục');
      } else {
        saved = await noteStorage.createCategory({ name, color, date: new Date().toISOString() });
        showToast('Đã thêm danh mục');
      }
      const savedId = saved?._id || editingCategoryId;
      closeCategoryModal();
      loadAll();
      repopulateAddTaskCategorySelect(savedId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('categoryModalDelete')?.addEventListener('click', async () => {
    if (!editingCategoryId) return;
    if (!confirm('Xoá danh mục này? Tất cả task thuộc danh mục cũng sẽ bị xoá.')) return;
    try {
      await noteStorage.deleteCategory(editingCategoryId);
      showToast('Đã xoá danh mục');
      closeCategoryModal();
      loadAll();
      repopulateAddTaskCategorySelect();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Task color swatch handlers
  document.querySelectorAll('.task-color-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      const modal = btn.closest('.task-modal-overlay');
      const isEdit = modal && modal.id === 'editTaskModal';
      const hiddenInput = document.getElementById(isEdit ? 'editTaskColorValue' : 'addTaskColorValue');
      if (hiddenInput) {
        hiddenInput.value = color;
        syncTaskColorSwatches(isEdit ? 'edit' : 'add', color);
      }
    });
  });

  document.getElementById('editTaskColorReset')?.addEventListener('click', () => {
    document.getElementById('editTaskColorValue').value = '';
    syncTaskColorSwatches('edit', '');
    showToast('Sẽ dùng màu mặc định theo priority');
  });

  document.getElementById('addTaskColorReset')?.addEventListener('click', () => {
    document.getElementById('addTaskColorValue').value = '';
    syncTaskColorSwatches('add', '');
    showToast('Sẽ dùng màu mặc định theo priority');
  });

  bindBoardEvents();

  // Filter events
  document.getElementById('filterDate').addEventListener('change', applyFilters);
  document.getElementById('filterCategory').addEventListener('change', applyFilters);
  document.getElementById('filterStatus').addEventListener('change', applyFilters);
  document.getElementById('filterSearch').addEventListener('input', debounce(applyFilters, 300));

  window.addEventListener('storage', event => {
    if (event.key === noteStorage.key || event.key === null) loadAll();
  });
  loadAll();
});

function applyFilters() {
  loadAll();
}

function fetchCategories() {
  return noteStorage.read().categories;
}

function fetchTasks(filters = {}, state = noteStorage.read()) {
  const categoriesById = new Map(state.categories.map(item => [item._id, item]));
  const search = (filters.search || '').trim().toLowerCase();
  return state.tasks.filter(task =>
    (filters.includeDeleted || !task.deletedAt) &&
    (!filters.date || task.date === filters.date) &&
    (!filters.dateFrom || task.date >= filters.dateFrom) &&
    (!filters.dateTo || task.date <= filters.dateTo) &&
    (!filters.category || task.category === filters.category) &&
    (filters.completed == null || filters.completed === '' ||
      task.completed === (String(filters.completed) === 'true')) &&
    (!search || task.name.toLowerCase().includes(search) ||
      stripHtmlPlain(task.description).toLowerCase().includes(search))
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map(task => ({ ...task, category: categoriesById.get(task.category) }));
}

function queryLocalNotes(collection, { filter, sort, limit, includeDeleted }) {
  const state = noteStorage.read();
  const records = collection === 'tasks' ? state.tasks : state.categories;
  const matches = (record, conditions) => Object.entries(conditions).every(([field, expected]) => {
    if (field === '$or' || field === '$and') {
      if (!Array.isArray(expected)) return false;
      return field === '$or'
        ? expected.some(condition => matches(record, condition))
        : expected.every(condition => matches(record, condition));
    }
    const actual = Object.hasOwn(record, field) ? record[field] : null;
    if (expected === null || typeof expected !== 'object') return actual === expected;
    return Object.entries(expected).every(([operator, argument]) => {
      switch (operator) {
        case '$gte': return actual >= argument;
        case '$lte': return actual <= argument;
        case '$gt': return actual > argument;
        case '$lt': return actual < argument;
        case '$ne': return actual !== argument;
        case '$in': return Array.isArray(argument) && argument.includes(actual);
        case '$options': return true;
        case '$regex': return String(actual ?? '').toLowerCase().includes(String(argument).toLowerCase());
        default: return false;
      }
    });
  });

  const results = records.filter(record => (includeDeleted || !record.deletedAt) && matches(record, filter));
  for (const [field, direction] of Object.entries(sort).reverse()) {
    results.sort((a, b) => String(a[field] ?? '').localeCompare(String(b[field] ?? ''), 'vi', { numeric: true }) * (direction === -1 ? -1 : 1));
  }
  const categoriesById = new Map(state.categories.map(category => [category._id, category]));
  return results.slice(0, Math.min(200, Math.max(1, Number(limit) || 50))).map(record =>
    collection === 'tasks' ? { ...record, category: categoriesById.get(record.category) } : record
  );
}

const { createCategory, updateCategory, deleteCategory, createTask, updateTask, deleteTask } = noteStorage;

function loadAll() {
  try {
    const state = noteStorage.read();
    categories = state.categories;
    window._categories = categories;
    renderCategories();

    window._tasks = fetchTasks({}, state);
    tasks = fetchTasks({
      date: document.getElementById('filterDate').value,
      category: document.getElementById('filterCategory').value,
      completed: document.getElementById('filterStatus').value,
      search: document.getElementById('filterSearch').value,
    }, state);
    renderTasks();
  } catch (err) {
    showToast(err.message, 'error');
  }
}
