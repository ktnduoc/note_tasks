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

  return {
    key,
    read,
    createCategory(data) {
      return change(state => {
        const category = { ...data, _id: crypto.randomUUID() };
        state.categories.unshift(category);
        return category;
      });
    },
    updateCategory(id, data) {
      return change(state => {
        const category = requireRecord(state.categories, id, 'Không tìm thấy danh mục.');
        return Object.assign(category, data);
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
        const task = { ...data, _id: crypto.randomUUID(), createdAt: new Date().toISOString() };
        state.tasks.push(task);
        return task;
      });
    },
    updateTask(id, data) {
      return change(state => {
        const task = requireRecord(state.tasks, id, 'Không tìm thấy task.');
        return Object.assign(task, data);
      });
    },
    deleteTask(id) {
      return change(state => {
        state.tasks = state.tasks.filter(task => task._id !== id);
      });
    }
  };
})();
