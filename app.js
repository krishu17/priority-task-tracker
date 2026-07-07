// ===== Firebase config (compat SDK) =====
const firebaseConfig = {
  apiKey: "AIzaSyCa9pHEYNQ5hYoHS3hLci_1wrw9StIWJmM",
  authDomain: "todotracker-7d214.firebaseapp.com",
  projectId: "todotracker-7d214",
  storageBucket: "todotracker-7d214.firebasestorage.app",
  messagingSenderId: "1002866374446",
  appId: "1:1002866374446:web:5e37036d16160d9440ecbf"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const SUPER_ADMIN_EMAIL = "agenticexpert17@gmail.com";

// ===== DOM refs =====
const loginScreen = document.getElementById("login-screen");
const appShell = document.getElementById("app");
const googleBtn = document.getElementById("google-signin-btn");
const signoutBtn = document.getElementById("signout-btn");
const loginError = document.getElementById("login-error");

const userPhoto = document.getElementById("user-photo");
const userName = document.getElementById("user-name");
const adminBadge = document.getElementById("admin-badge");
const adminSwitcherWrap = document.getElementById("admin-user-switcher-wrap");
const adminUserSelect = document.getElementById("admin-user-select");

const taskForm = document.getElementById("task-form");
const taskTitleInput = document.getElementById("task-title");
const taskPriorityInput = document.getElementById("task-priority");
const taskDueInput = document.getElementById("task-due");
const taskList = document.getElementById("task-list");
const emptyState = document.getElementById("empty-state");
const filterChips = document.getElementById("filter-chips");

const countHighEl = document.getElementById("count-high");
const countMediumEl = document.getElementById("count-medium");
const countLowEl = document.getElementById("count-low");
const countDoneEl = document.getElementById("count-done");

// ===== State =====
let currentUser = null;
let isSuperAdmin = false;
let currentFilter = "all";
let viewingUid = null; // which user's tasks are shown (admin can switch)
let unsubscribeTasks = null;
let allTasksCache = []; // tasks currently loaded for the active view
let donutChart = null;
let barChart = null;

// ===== Auth =====
googleBtn.addEventListener("click", () => {
  loginError.textContent = "";
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch((err) => {
    console.error(err);
    loginError.textContent = err.message || "Sign-in failed. Please try again.";
  });
});

signoutBtn.addEventListener("click", () => {
  auth.signOut();
});

auth.onAuthStateChanged(async (user) => {
  if (user) {
    currentUser = user;
    isSuperAdmin = user.email === SUPER_ADMIN_EMAIL;

    await upsertUserProfile(user);

    loginScreen.classList.add("hidden");
    appShell.classList.remove("hidden");

    userPhoto.src = user.photoURL || "";
    userName.textContent = user.displayName || user.email;
    adminBadge.classList.toggle("hidden", !isSuperAdmin);

    if (isSuperAdmin) {
      adminSwitcherWrap.classList.remove("hidden");
      await loadUserListForAdmin();
      viewingUid = "__ALL__";
    } else {
      adminSwitcherWrap.classList.add("hidden");
      viewingUid = user.uid;
    }

    subscribeToTasks();
  } else {
    currentUser = null;
    isSuperAdmin = false;
    if (unsubscribeTasks) { unsubscribeTasks(); unsubscribeTasks = null; }
    appShell.classList.add("hidden");
    loginScreen.classList.remove("hidden");
  }
});

// Store/update a lightweight user profile doc so admin can list all users
async function upsertUserProfile(user) {
  try {
    await db.collection("users").doc(user.uid).set({
      uid: user.uid,
      displayName: user.displayName || "",
      email: user.email || "",
      photoURL: user.photoURL || "",
      lastLogin: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  } catch (e) {
    console.error("Failed to upsert user profile", e);
  }
}

async function loadUserListForAdmin() {
  adminUserSelect.innerHTML = "";
  const allOpt = document.createElement("option");
  allOpt.value = "__ALL__";
  allOpt.textContent = "All Users";
  adminUserSelect.appendChild(allOpt);

  try {
    const snap = await db.collection("users").orderBy("displayName").get();
    snap.forEach((doc) => {
      const u = doc.data();
      const opt = document.createElement("option");
      opt.value = u.uid;
      opt.textContent = u.displayName || u.email;
      adminUserSelect.appendChild(opt);
    });
  } catch (e) {
    console.error("Failed to load users list", e);
  }
}

adminUserSelect.addEventListener("change", () => {
  viewingUid = adminUserSelect.value;
  subscribeToTasks();
});

// ===== Firestore: tasks =====
function tasksCollection() {
  return db.collection("tasks");
}

function subscribeToTasks() {
  if (unsubscribeTasks) { unsubscribeTasks(); unsubscribeTasks = null; }

  let query;
  if (isSuperAdmin && viewingUid === "__ALL__") {
    query = tasksCollection().orderBy("createdAt", "desc");
  } else {
    const uidToShow = isSuperAdmin ? viewingUid : currentUser.uid;
    query = tasksCollection().where("ownerUid", "==", uidToShow).orderBy("createdAt", "desc");
  }

  unsubscribeTasks = query.onSnapshot((snap) => {
    allTasksCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderTasks();
    renderStats();
    renderCharts();
  }, (err) => {
    console.error("Task subscription error:", err);
  });
}

taskForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = taskTitleInput.value.trim();
  if (!title) return;

  const priority = taskPriorityInput.value;
  const dueDate = taskDueInput.value || null;

  try {
    await tasksCollection().add({
      title,
      priority,
      dueDate,
      completed: false,
      ownerUid: currentUser.uid,
      ownerName: currentUser.displayName || currentUser.email,
      ownerEmail: currentUser.email,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    taskForm.reset();
    taskPriorityInput.value = "Medium";
  } catch (err) {
    console.error("Failed to add task", err);
    alert("Failed to add task: " + err.message);
  }
});

async function toggleComplete(taskId, completed) {
  try {
    await tasksCollection().doc(taskId).update({ completed: !completed });
  } catch (err) {
    console.error("Failed to update task", err);
  }
}

async function deleteTask(taskId) {
  if (!confirm("Delete this task?")) return;
  try {
    await tasksCollection().doc(taskId).delete();
  } catch (err) {
    console.error("Failed to delete task", err);
  }
}

async function changePriority(taskId, newPriority) {
  try {
    await tasksCollection().doc(taskId).update({ priority: newPriority });
  } catch (err) {
    console.error("Failed to change priority", err);
    alert("Failed to change priority: " + err.message);
  }
}

// ===== Filters =====
filterChips.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip");
  if (!btn) return;
  currentFilter = btn.dataset.filter;
  [...filterChips.children].forEach((c) => c.classList.remove("active"));
  btn.classList.add("active");
  renderTasks();
});

function getFilteredTasks() {
  return allTasksCache.filter((t) => {
    if (currentFilter === "all") return true;
    if (currentFilter === "active") return !t.completed;
    if (currentFilter === "completed") return !!t.completed;
    return t.priority === currentFilter;
  });
}

// ===== Render tasks =====
function renderTasks() {
  const tasks = getFilteredTasks();
  taskList.innerHTML = "";

  emptyState.classList.toggle("hidden", tasks.length > 0);

  const todayStr = new Date().toISOString().slice(0, 10);

  tasks.forEach((task) => {
    const li = document.createElement("li");
    li.className = `task-item priority-${task.priority}` + (task.completed ? " completed" : "");

    const canEditPriority = isSuperAdmin; // superadmin can change priority for any task
    const isOwnTask = currentUser && task.ownerUid === currentUser.uid;
    const canToggleOrDelete = isOwnTask || isSuperAdmin;

    const overdue = task.dueDate && task.dueDate < todayStr && !task.completed;

    li.innerHTML = `
      <input type="checkbox" class="task-checkbox" ${task.completed ? "checked" : ""} ${canToggleOrDelete ? "" : "disabled"} />
      <div class="task-body">
        <div class="task-title">${escapeHtml(task.title)}</div>
        <div class="task-meta">
          <span class="badge ${task.priority}">${task.priority}</span>
          ${task.dueDate ? `<span class="due-date ${overdue ? "overdue" : ""}">📅 ${task.dueDate}</span>` : ""}
          ${isSuperAdmin && viewingUid === "__ALL__" ? `<span class="task-owner">${escapeHtml(task.ownerName || task.ownerEmail || "")}</span>` : ""}
        </div>
      </div>
      <div class="task-actions">
        ${canEditPriority ? `
          <select class="priority-select-inline" data-id="${task.id}">
            <option value="High" ${task.priority === "High" ? "selected" : ""}>High</option>
            <option value="Medium" ${task.priority === "Medium" ? "selected" : ""}>Medium</option>
            <option value="Low" ${task.priority === "Low" ? "selected" : ""}>Low</option>
          </select>
        ` : ""}
        ${canToggleOrDelete ? `<button class="icon-btn delete-btn" data-id="${task.id}" title="Delete">🗑️</button>` : ""}
      </div>
    `;

    const checkbox = li.querySelector(".task-checkbox");
    if (canToggleOrDelete) {
      checkbox.addEventListener("change", () => toggleComplete(task.id, task.completed));
    }

    const delBtn = li.querySelector(".delete-btn");
    if (delBtn) delBtn.addEventListener("click", () => deleteTask(task.id));

    const prioritySelect = li.querySelector(".priority-select-inline");
    if (prioritySelect) {
      prioritySelect.addEventListener("change", (e) => changePriority(task.id, e.target.value));
    }

    taskList.appendChild(li);
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ===== Stats =====
function renderStats() {
  const high = allTasksCache.filter((t) => t.priority === "High").length;
  const medium = allTasksCache.filter((t) => t.priority === "Medium").length;
  const low = allTasksCache.filter((t) => t.priority === "Low").length;
  const done = allTasksCache.filter((t) => t.completed).length;

  countHighEl.textContent = high;
  countMediumEl.textContent = medium;
  countLowEl.textContent = low;
  countDoneEl.textContent = done;
}

// ===== Charts =====
function renderCharts() {
  const high = allTasksCache.filter((t) => t.priority === "High").length;
  const medium = allTasksCache.filter((t) => t.priority === "Medium").length;
  const low = allTasksCache.filter((t) => t.priority === "Low").length;

  const highDone = allTasksCache.filter((t) => t.priority === "High" && t.completed).length;
  const mediumDone = allTasksCache.filter((t) => t.priority === "Medium" && t.completed).length;
  const lowDone = allTasksCache.filter((t) => t.priority === "Low" && t.completed).length;

  const highActive = high - highDone;
  const mediumActive = medium - mediumDone;
  const lowActive = low - lowDone;

  const donutCtx = document.getElementById("priorityDonutChart").getContext("2d");
  const barCtx = document.getElementById("priorityBarChart").getContext("2d");

  if (donutChart) donutChart.destroy();
  if (barChart) barChart.destroy();

  donutChart = new Chart(donutCtx, {
    type: "doughnut",
    data: {
      labels: ["High", "Medium", "Low"],
      datasets: [{
        data: [high, medium, low],
        backgroundColor: ["#ff5c5c", "#ffb020", "#2ecc71"],
        borderWidth: 2,
        borderColor: "#ffffff"
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { family: "Poppins" } } },
        title: { display: true, text: "Tasks by Priority", font: { family: "Poppins", size: 14 } }
      }
    }
  });

  barChart = new Chart(barCtx, {
    type: "bar",
    data: {
      labels: ["High", "Medium", "Low"],
      datasets: [
        {
          label: "Active",
          data: [highActive, mediumActive, lowActive],
          backgroundColor: "#4361ee",
          borderRadius: 6
        },
        {
          label: "Completed",
          data: [highDone, mediumDone, lowDone],
          backgroundColor: "#7b61ff",
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1 } }
      },
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { family: "Poppins" } } },
        title: { display: true, text: "Active vs Completed", font: { family: "Poppins", size: 14 } }
      }
    }
  });
}
