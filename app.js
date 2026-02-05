(function () {
  "use strict";

  const STORAGE_KEY = "task-manager-tasks";
  const THEME_KEY = "task-manager-theme";

  // DOM Elements
  const taskForm = document.getElementById("task-form");
  const taskTitleInput = document.getElementById("task-title");
  const taskDescriptionInput = document.getElementById("task-description");
  const taskPrioritySelect = document.getElementById("task-priority");
  const taskDueDateInput = document.getElementById("task-due-date");
  const taskCategoryInput = document.getElementById("task-category");
  const taskList = document.getElementById("task-list");
  const emptyState = document.getElementById("empty-state");
  const searchInput = document.getElementById("search-input");
  const sortSelect = document.getElementById("sort-select");
  const filterBtns = document.querySelectorAll(".filter-btn");
  const clearCompletedBtn = document.getElementById("clear-completed-btn");

  // Edit modal elements
  const editModal = document.getElementById("edit-modal");
  const editForm = document.getElementById("edit-form");
  const editTaskId = document.getElementById("edit-task-id");
  const editTitle = document.getElementById("edit-title");
  const editDescription = document.getElementById("edit-description");
  const editPriority = document.getElementById("edit-priority");
  const editDueDate = document.getElementById("edit-due-date");
  const editCategory = document.getElementById("edit-category");
  const cancelEditBtn = document.getElementById("cancel-edit-btn");
  const modalBackdrop = editModal.querySelector(".modal-backdrop");

  // New elements
  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const shortcutsBtn = document.getElementById("shortcuts-btn");
  const shortcutsModal = document.getElementById("shortcuts-modal");
  const closeShortcutsBtn = document.getElementById("close-shortcuts-btn");
  const shortcutsBackdrop = shortcutsModal.querySelector(".modal-backdrop");
  const exportBtn = document.getElementById("export-btn");
  const importBtn = document.getElementById("import-btn");
  const importFile = document.getElementById("import-file");
  const toastContainer = document.getElementById("toast-container");

  // State
  let tasks = [];
  let currentFilter = "all";
  let currentSort = "created-desc";
  let searchQuery = "";
  let editingTaskId = null;
  let deletedTaskBackup = null;
  let undoTimeout = null;

  // --- Theme ---

  function loadTheme() {
    const savedTheme = localStorage.getItem(THEME_KEY) || "light";
    document.documentElement.setAttribute("data-theme", savedTheme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const newTheme = current === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", newTheme);
    localStorage.setItem(THEME_KEY, newTheme);
    showToast(`Switched to ${newTheme} mode`, "info");
  }

  // --- Toast Notifications ---

  function showToast(message, type = "info", action = null) {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;

    let html = `<span class="toast-message">${escapeHTML(message)}</span>`;
    if (action) {
      html += `<button class="toast-action">${action.label}</button>`;
    }
    html += `<button class="toast-close">&times;</button>`;

    toast.innerHTML = html;
    toastContainer.appendChild(toast);

    if (action) {
      toast.querySelector(".toast-action").addEventListener("click", () => {
        action.callback();
        removeToast(toast);
      });
    }

    toast.querySelector(".toast-close").addEventListener("click", () => {
      removeToast(toast);
    });

    // Auto-remove after 5 seconds (longer if there's an action)
    setTimeout(() => removeToast(toast), action ? 8000 : 4000);

    return toast;
  }

  function removeToast(toast) {
    if (!toast.parentNode) return;
    toast.style.animation = "slideOut 0.3s ease-in forwards";
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 300);
  }

  // --- Persistence ---

  function loadTasks() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      tasks = data ? JSON.parse(data) : [];
    } catch {
      tasks = [];
    }
  }

  function saveTasks() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }

  // --- Export/Import ---

  function exportTasks() {
    const data = JSON.stringify(tasks, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tasks-backup-${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${tasks.length} tasks`, "success");
  }

  function importTasks(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        if (!Array.isArray(imported)) {
          throw new Error("Invalid format");
        }
        // Validate structure
        const validTasks = imported.filter(t =>
          t && typeof t.id === "string" && typeof t.title === "string"
        );
        if (validTasks.length === 0) {
          showToast("No valid tasks found in file", "error");
          return;
        }
        // Merge with existing (avoid duplicates by id)
        const existingIds = new Set(tasks.map(t => t.id));
        let addedCount = 0;
        validTasks.forEach(task => {
          if (!existingIds.has(task.id)) {
            tasks.push(task);
            addedCount++;
          }
        });
        saveTasks();
        render();
        showToast(`Imported ${addedCount} new tasks (${validTasks.length - addedCount} duplicates skipped)`, "success");
      } catch (err) {
        showToast("Failed to import: Invalid JSON file", "error");
      }
    };
    reader.readAsText(file);
  }

  // --- Task CRUD ---

  function createTask(title, description, priority, dueDate, category) {
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      title: title.trim(),
      description: description.trim(),
      priority,
      dueDate: dueDate || null,
      category: category.trim() || null,
      completed: false,
      createdAt: new Date().toISOString(),
    };
  }

  function addTask(title, description, priority, dueDate, category) {
    const task = createTask(title, description, priority, dueDate, category);
    tasks.unshift(task);
    saveTasks();
    render();
    showToast("Task added", "success");
  }

  function deleteTask(id, showUndo = true) {
    const taskIndex = tasks.findIndex((t) => t.id === id);
    if (taskIndex === -1) return;

    const task = tasks[taskIndex];

    if (showUndo) {
      // Clear any existing undo timeout
      if (undoTimeout) {
        clearTimeout(undoTimeout);
        undoTimeout = null;
      }

      // Backup for undo
      deletedTaskBackup = { task, index: taskIndex };

      tasks.splice(taskIndex, 1);
      saveTasks();
      render();

      showToast(`Deleted "${task.title}"`, "info", {
        label: "Undo",
        callback: undoDelete
      });

      // Clear backup after timeout
      undoTimeout = setTimeout(() => {
        deletedTaskBackup = null;
        undoTimeout = null;
      }, 8000);
    } else {
      tasks.splice(taskIndex, 1);
      saveTasks();
      render();
    }
  }

  function undoDelete() {
    if (!deletedTaskBackup) return;

    const { task, index } = deletedTaskBackup;
    tasks.splice(index, 0, task);
    saveTasks();
    render();
    showToast(`Restored "${task.title}"`, "success");

    deletedTaskBackup = null;
    if (undoTimeout) {
      clearTimeout(undoTimeout);
      undoTimeout = null;
    }
  }

  function duplicateTask(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    const newTask = createTask(
      task.title + " (copy)",
      task.description,
      task.priority,
      task.dueDate,
      task.category
    );

    // Insert after the original task
    const index = tasks.findIndex((t) => t.id === id);
    tasks.splice(index + 1, 0, newTask);
    saveTasks();
    render();
    showToast("Task duplicated", "success");
  }

  function toggleTask(id) {
    const task = tasks.find((t) => t.id === id);
    if (task) {
      task.completed = !task.completed;
      saveTasks();
      render();
    }
  }

  function updateTask(id, updates) {
    const task = tasks.find((t) => t.id === id);
    if (task) {
      Object.assign(task, updates);
      saveTasks();
      render();
      showToast("Task updated", "success");
    }
  }

  function clearCompleted() {
    const completedCount = tasks.filter((t) => t.completed).length;
    if (completedCount === 0) {
      showToast("No completed tasks to clear", "info");
      return;
    }
    tasks = tasks.filter((t) => !t.completed);
    saveTasks();
    render();
    showToast(`Cleared ${completedCount} completed tasks`, "success");
  }

  // --- Filtering & Sorting ---

  function getFilteredTasks() {
    let filtered = [...tasks];

    // Filter by status
    if (currentFilter === "active") {
      filtered = filtered.filter((t) => !t.completed);
    } else if (currentFilter === "completed") {
      filtered = filtered.filter((t) => t.completed);
    }

    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.category && t.category.toLowerCase().includes(q))
      );
    }

    // Sort
    const priorityOrder = { high: 0, medium: 1, low: 2 };

    filtered.sort((a, b) => {
      switch (currentSort) {
        case "created-desc":
          return new Date(b.createdAt) - new Date(a.createdAt);
        case "created-asc":
          return new Date(a.createdAt) - new Date(b.createdAt);
        case "priority":
          return priorityOrder[a.priority] - priorityOrder[b.priority];
        case "due-date": {
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return new Date(a.dueDate) - new Date(b.dueDate);
        }
        case "alpha":
          return a.title.localeCompare(b.title);
        default:
          return 0;
      }
    });

    return filtered;
  }

  // --- Rendering ---

  function formatDate(dateStr) {
    if (!dateStr) return null;
    const date = new Date(dateStr + "T00:00:00");
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function isOverdue(dateStr) {
    if (!dateStr) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dateStr + "T00:00:00");
    return due < today;
  }

  function isDueSoon(dateStr) {
    if (!dateStr) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const due = new Date(dateStr + "T00:00:00");
    return due >= today && due <= tomorrow;
  }

  function renderTask(task) {
    const li = document.createElement("li");
    li.className = `task-item priority-${task.priority}`;
    if (task.completed) li.classList.add("completed");

    const overdue = !task.completed && isOverdue(task.dueDate);
    const dueSoon = !task.completed && !overdue && isDueSoon(task.dueDate);

    let metaHTML = "";
    metaHTML += `<span class="priority-badge ${task.priority}">${task.priority}</span>`;
    if (task.dueDate) {
      let cls = "";
      let prefix = "Due: ";
      if (overdue) {
        cls = "overdue";
        prefix = "Overdue: ";
      } else if (dueSoon) {
        cls = "due-soon";
        prefix = "Due soon: ";
      }
      metaHTML += `<span class="${cls}">${prefix}${formatDate(task.dueDate)}</span>`;
    }
    if (task.category) {
      metaHTML += `<span>${escapeHTML(task.category)}</span>`;
    }

    li.innerHTML = `
      <input type="checkbox" class="task-checkbox" ${task.completed ? "checked" : ""} aria-label="Toggle task completion">
      <div class="task-body">
        <div class="task-title">${escapeHTML(task.title)}</div>
        ${task.description ? `<div class="task-description">${escapeHTML(task.description)}</div>` : ""}
        <div class="task-meta">${metaHTML}</div>
      </div>
      <div class="task-actions">
        <button class="duplicate-btn" aria-label="Duplicate task" title="Duplicate">Dup</button>
        <button class="edit-btn" aria-label="Edit task">Edit</button>
        <button class="delete-btn" aria-label="Delete task">Delete</button>
      </div>
    `;

    // Event listeners
    li.querySelector(".task-checkbox").addEventListener("change", () => toggleTask(task.id));
    li.querySelector(".duplicate-btn").addEventListener("click", () => duplicateTask(task.id));
    li.querySelector(".edit-btn").addEventListener("click", () => openEditModal(task.id));
    li.querySelector(".delete-btn").addEventListener("click", () => deleteTask(task.id));

    return li;
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function updateStats() {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const active = total - completed;

    document.querySelector("#stat-total .stat-num").textContent = total;
    document.querySelector("#stat-active .stat-num").textContent = active;
    document.querySelector("#stat-completed .stat-num").textContent = completed;

    // Update browser tab title
    document.title = active > 0 ? `(${active}) Task Manager` : "Task Manager";
  }

  function render() {
    const filtered = getFilteredTasks();

    taskList.innerHTML = "";
    filtered.forEach((task) => {
      taskList.appendChild(renderTask(task));
    });

    if (filtered.length === 0) {
      emptyState.classList.remove("hidden");
      // Update empty state message based on filter
      const messages = {
        all: "No tasks yet. Add one above to get started!",
        active: "No active tasks. Great job!",
        completed: "No completed tasks yet."
      };
      emptyState.querySelector("p").textContent =
        searchQuery ? "No tasks match your search." : messages[currentFilter];
    } else {
      emptyState.classList.add("hidden");
    }

    updateStats();
  }

  // --- Edit Modal ---

  function openEditModal(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    editingTaskId = id;
    editTaskId.value = id;
    editTitle.value = task.title;
    editDescription.value = task.description;
    editPriority.value = task.priority;
    editDueDate.value = task.dueDate || "";
    editCategory.value = task.category || "";
    editModal.classList.remove("hidden");
    editTitle.focus();
  }

  function closeEditModal() {
    editModal.classList.add("hidden");
    editingTaskId = null;
  }

  // --- Shortcuts Modal ---

  function openShortcutsModal() {
    shortcutsModal.classList.remove("hidden");
  }

  function closeShortcutsModal() {
    shortcutsModal.classList.add("hidden");
  }

  // --- Keyboard Shortcuts ---

  function handleKeyboardShortcuts(e) {
    // Don't trigger if typing in an input
    const isTyping = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);

    // Ctrl/Cmd shortcuts work even when typing
    if (e.ctrlKey || e.metaKey) {
      switch (e.key.toLowerCase()) {
        case "d":
          e.preventDefault();
          toggleTheme();
          return;
        case "e":
          e.preventDefault();
          exportTasks();
          return;
        case "i":
          e.preventDefault();
          importFile.click();
          return;
      }
    }

    // Other shortcuts only work when not typing
    if (isTyping) return;

    switch (e.key) {
      case "n":
        e.preventDefault();
        taskTitleInput.focus();
        break;
      case "/":
        e.preventDefault();
        searchInput.focus();
        break;
      case "?":
        e.preventDefault();
        openShortcutsModal();
        break;
      case "1":
        e.preventDefault();
        setFilter("all");
        break;
      case "2":
        e.preventDefault();
        setFilter("active");
        break;
      case "3":
        e.preventDefault();
        setFilter("completed");
        break;
      case "Escape":
        if (!editModal.classList.contains("hidden")) {
          closeEditModal();
        } else if (!shortcutsModal.classList.contains("hidden")) {
          closeShortcutsModal();
        }
        break;
    }
  }

  function setFilter(filter) {
    filterBtns.forEach((b) => b.classList.remove("active"));
    document.querySelector(`[data-filter="${filter}"]`).classList.add("active");
    currentFilter = filter;
    render();
  }

  // --- Event Handlers ---

  taskForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = taskTitleInput.value;
    const description = taskDescriptionInput.value;
    const priority = taskPrioritySelect.value;
    const dueDate = taskDueDateInput.value;
    const category = taskCategoryInput.value;

    if (!title.trim()) return;

    addTask(title, description, priority, dueDate, category);
    taskForm.reset();
    taskPrioritySelect.value = "medium";
    taskTitleInput.focus();
  });

  editForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!editingTaskId) return;

    updateTask(editingTaskId, {
      title: editTitle.value.trim(),
      description: editDescription.value.trim(),
      priority: editPriority.value,
      dueDate: editDueDate.value || null,
      category: editCategory.value.trim() || null,
    });

    closeEditModal();
  });

  cancelEditBtn.addEventListener("click", closeEditModal);
  modalBackdrop.addEventListener("click", closeEditModal);

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      setFilter(btn.dataset.filter);
    });
  });

  sortSelect.addEventListener("change", () => {
    currentSort = sortSelect.value;
    render();
  });

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim();
    render();
  });

  clearCompletedBtn.addEventListener("click", clearCompleted);

  // Theme toggle
  themeToggleBtn.addEventListener("click", toggleTheme);

  // Shortcuts modal
  shortcutsBtn.addEventListener("click", openShortcutsModal);
  closeShortcutsBtn.addEventListener("click", closeShortcutsModal);
  shortcutsBackdrop.addEventListener("click", closeShortcutsModal);

  // Export/Import
  exportBtn.addEventListener("click", exportTasks);
  importBtn.addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", (e) => {
    if (e.target.files[0]) {
      importTasks(e.target.files[0]);
      e.target.value = ""; // Reset so same file can be imported again
    }
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", handleKeyboardShortcuts);

  // --- Init ---

  loadTheme();
  loadTasks();
  render();
})();
