(function () {
  "use strict";

  const STORAGE_KEY = "task-manager-tasks";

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
  const addBtn = document.getElementById("add-btn");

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

  // State
  let tasks = [];
  let currentFilter = "all";
  let currentSort = "created-desc";
  let searchQuery = "";
  let editingTaskId = null;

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
  }

  function deleteTask(id) {
    tasks = tasks.filter((t) => t.id !== id);
    saveTasks();
    render();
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
    }
  }

  function clearCompleted() {
    tasks = tasks.filter((t) => !t.completed);
    saveTasks();
    render();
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

  function renderTask(task) {
    const li = document.createElement("li");
    li.className = `task-item priority-${task.priority}`;
    if (task.completed) li.classList.add("completed");

    const overdue = !task.completed && isOverdue(task.dueDate);

    let metaHTML = "";
    metaHTML += `<span class="priority-badge ${task.priority}">${task.priority}</span>`;
    if (task.dueDate) {
      const cls = overdue ? "overdue" : "";
      metaHTML += `<span class="${cls}">${overdue ? "Overdue: " : "Due: "}${formatDate(task.dueDate)}</span>`;
    }
    if (task.category) {
      metaHTML += `<span>${task.category}</span>`;
    }

    li.innerHTML = `
      <input type="checkbox" class="task-checkbox" ${task.completed ? "checked" : ""} aria-label="Toggle task completion">
      <div class="task-body">
        <div class="task-title">${escapeHTML(task.title)}</div>
        ${task.description ? `<div class="task-description">${escapeHTML(task.description)}</div>` : ""}
        <div class="task-meta">${metaHTML}</div>
      </div>
      <div class="task-actions">
        <button class="edit-btn" aria-label="Edit task">Edit</button>
        <button class="delete-btn" aria-label="Delete task">Delete</button>
      </div>
    `;

    // Event listeners
    li.querySelector(".task-checkbox").addEventListener("change", () => toggleTask(task.id));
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
  }

  function render() {
    const filtered = getFilteredTasks();

    taskList.innerHTML = "";
    filtered.forEach((task) => {
      taskList.appendChild(renderTask(task));
    });

    if (filtered.length === 0) {
      emptyState.classList.remove("hidden");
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

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !editModal.classList.contains("hidden")) {
      closeEditModal();
    }
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      filterBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentFilter = btn.dataset.filter;
      render();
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

  // --- Button Component Demo ---

  const demoToggleBtn = document.getElementById("demo-toggle-loading");
  if (demoToggleBtn) {
    demoToggleBtn.addEventListener("click", function () {
      this.classList.toggle("btn-loading");
      this.textContent = this.classList.contains("btn-loading")
        ? "Loading..."
        : "Click to Toggle Loading";
    });
  }

  // --- Init ---

  loadTasks();
  render();
})();
