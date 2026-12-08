const noteStorage = (() => {
  const key = 'note-tasks.local.v1';

  function read() {
    try {
      const stored = localStorage.getItem(key);
      if (stored === null) return { categories: [], tasks: [] };
      const state = JSON.parse(stored);
      if (Array.isArray(state?.tasks) && Array.isArray(state?.categories)) return state;
    } catch {
      // Surface the failure without replacing the saved workspace.
    }
    throw new Error('Không đọc được dữ liệu đã lưu trong trình duyệt.');
  }

  async function change(update) {
    const save = () => {
      const state = read();
      const result = update(state);
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        throw new Error('Không lưu được dữ liệu. Hãy kiểm tra dung lượng và quyền lưu trữ của trình duyệt.');
      }
      return result;
    };

    // Serialize read-modify-write across tabs on supported browsers.
    return navigator.locks ? navigator.locks.request(key, save) : save();
  }

  function requireRecord(records, id, message) {
    const record = records.find(item => item._id === id);
    if (!record) throw new Error(message);
    return record;
  }

  function cleanName(name, maxLength) {
    const value = String(name ?? '').trim();
    if (!value || value.length > maxLength) throw new Error('Tên trống hoặc vượt quá độ dài cho phép.');
    return value;
  }

  function cleanColor(color) {
    return /^#[0-9a-f]{6}$/i.test(color || '') ? color : null;
  }

  function cleanDescription(description) {
    const text = String(description || '').slice(0, 20000);
    if (!/<\/?[a-z]/i.test(text)) return text;
    const template = document.createElement('template');
    template.innerHTML = text;
    const allowed = new Set('A B BLOCKQUOTE BR CODE DIV EM H1 H2 H3 H4 I LI OL P PRE S SPAN STRIKE STRONG SUB SUP U UL'.split(' '));
    for (const element of template.content.querySelectorAll('*')) {
      if (!allowed.has(element.tagName)) {
        element.replaceWith(document.createTextNode(element.textContent || ''));
        continue;
      }
      const href = element.getAttribute('href');
      const classNames = Array.from(element.classList).filter(name => /^ql-(?:align|font|indent|size|syntax)(?:-[a-z0-9-]+)?$/i.test(name));
      const color = element.style.color;
      const background = element.style.backgroundColor;
      for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name);
      if (element.tagName === 'A' && /^(https?:\/\/|mailto:)/i.test(href || '')) {
        element.setAttribute('href', href);
        element.setAttribute('rel', 'noopener noreferrer');
        element.setAttribute('target', '_blank');
      }
      if (classNames.length) element.classList.add(...classNames);
      if (color) element.style.color = color;
      if (background) element.style.backgroundColor = background;
    }
    return template.innerHTML;
  }

  function normalizeTask(data) {
    const result = { ...data };
    if ('name' in data) result.name = cleanName(data.name, 200);
    if ('date' in data) result.date = String(data.date).slice(0, 10);
    if ('color' in data) result.color = cleanColor(data.color);
    if ('description' in data) result.description = cleanDescription(data.description);
    if ('priority' in data && !['low', 'medium', 'high'].includes(data.priority)) result.priority = 'medium';
    if ('progress' in data) {
      result.progress = Math.min(100, Math.max(0, Number(data.progress) || 0));
      result.completed = result.progress >= 100;
    } else if ('completed' in data) {
      result.progress = data.completed ? 100 : 0;
    }
    return result;
  }

  function normalizeCategory(data) {
    return { ...data, ...(data.name !== undefined && { name: cleanName(data.name, 100) }),
      ...(data.color !== undefined && { color: cleanColor(data.color) || '#6366f1' }) };
  }

  return {
    key,
    read,
    createCategory(data) {
      return change(state => {
        const category = { ...normalizeCategory(data), _id: crypto.randomUUID() };
        state.categories.unshift(category);
        return category;
      });
    },
    updateCategory(id, data) {
      return change(state => {
        const category = requireRecord(state.categories, id, 'Không tìm thấy danh mục.');
        return Object.assign(category, normalizeCategory(data));
      });
    },
    deleteCategory(id) {
      return change(state => {
        state.categories = state.categories.filter(category => category._id !== id);
        state.tasks = state.tasks.filter(task => task.category !== id);
      });
    },
    createTask(data) {
      return change(state => {
        requireRecord(state.categories, data.category, 'Danh mục không còn tồn tại.');
        const task = { progress: 0, completed: false, ...normalizeTask(data), _id: crypto.randomUUID(), createdAt: new Date().toISOString() };
        state.tasks.push(task);
        return task;
      });
    },
    updateTask(id, data) {
      return change(state => {
        const task = requireRecord(state.tasks, id, 'Không tìm thấy task.');
        return Object.assign(task, normalizeTask(data));
      });
    },
    deleteTask(id) {
      return change(state => {
        const task = requireRecord(state.tasks, id, 'Không tìm thấy task.');
        task.deletedAt = new Date().toISOString();
      });
    },
    restoreTasks(ids) {
      return change(state => {
        const restored = ids.map(id => requireRecord(state.tasks, id, 'Không tìm thấy task đã xoá.'));
        restored.forEach(task => { delete task.deletedAt; });
        return restored;
      });
    }
  };
})();
