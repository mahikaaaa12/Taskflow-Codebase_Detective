import React, { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import api from "./api";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Login({ onLogin }) {
  const [email, setEmail] = useState("admin@taskflow.local");
  const [password, setPassword] = useState("Admin123!");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (loading) return;
    setError(""); setLoading(true);
    try {
      const { data } = await api.post("/auth/login", { email: email.trim(), password });
      if (!data?.token || !data?.user) throw new Error("Unexpected response from server");
      localStorage.setItem("taskflow_token", data.token);
      onLogin(data.user);
    } catch (err) { setError(err.response?.data?.message || err.message || "Login failed"); }
    finally { setLoading(false); }
  }
  return <div className="auth-card"><h1>Welcome to TaskFlow</h1><p>Sign in to manage your projects.</p>
    <form onSubmit={submit}><label>Email<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
      {error && <p className="error" role="alert">{error}</p>}<button disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button></form>
    <p className="auth-switch">New to TaskFlow? <Link to="/register">Create an account</Link></p>
    <small>Training demo: admin@taskflow.local / Admin123!</small></div>;
}

function Register({ onLogin, onSuccess }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);
  function update(field, value) { setForm(current => ({ ...current, [field]: value })); }
  function validate() {
    const next = {};
    if (!form.name.trim()) next.name = "Enter your full name.";
    if (!form.email.trim()) next.email = "Enter your email address.";
    else if (!emailPattern.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (!form.password) next.password = "Enter a password.";
    if (!form.confirmPassword) next.confirmPassword = "Confirm your password.";
    else if (form.password !== form.confirmPassword) next.confirmPassword = "Passwords do not match.";
    return next;
  }
  async function submit(e) {
    e.preventDefault();
    if (loading) return;
    const nextErrors = validate();
    setErrors(nextErrors); setApiError("");
    if (Object.keys(nextErrors).length) return;
    setLoading(true);
    try {
      const { data } = await api.post("/auth/register", { name: form.name.trim(), email: form.email.trim(), password: form.password });
      if (!data?.token || !data?.user) throw new Error("Registration response was incomplete. Please sign in.");
      localStorage.setItem("taskflow_token", data.token);
      onSuccess("Your account has been created.");
      onLogin(data.user);
    } catch (err) { setApiError(err.response?.data?.message || err.message || "Could not create your account."); }
    finally { setLoading(false); }
  }
  return <div className="auth-card"><h1>Create your account</h1><p>Join TaskFlow to manage your projects.</p>
    <form onSubmit={submit} noValidate>
      <label>Full name<input autoComplete="name" value={form.name} onChange={e=>update("name",e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? "register-name-error" : undefined} />{errors.name && <span id="register-name-error" className="field-error">{errors.name}</span>}</label>
      <label>Email address<input type="email" autoComplete="email" value={form.email} onChange={e=>update("email",e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? "register-email-error" : undefined} />{errors.email && <span id="register-email-error" className="field-error">{errors.email}</span>}</label>
      <label>Password<input type="password" autoComplete="new-password" value={form.password} onChange={e=>update("password",e.target.value)} aria-invalid={!!errors.password} aria-describedby={errors.password ? "register-password-error" : undefined} />{errors.password && <span id="register-password-error" className="field-error">{errors.password}</span>}</label>
      <label>Confirm password<input type="password" autoComplete="new-password" value={form.confirmPassword} onChange={e=>update("confirmPassword",e.target.value)} aria-invalid={!!errors.confirmPassword} aria-describedby={errors.confirmPassword ? "register-confirm-error" : undefined} />{errors.confirmPassword && <span id="register-confirm-error" className="field-error">{errors.confirmPassword}</span>}</label>
      {apiError && <p className="error" role="alert">{apiError}</p>}<button disabled={loading}>{loading ? "Creating account…" : "Register"}</button></form>
    <p className="auth-switch">Already registered? <Link to="/login">Sign in</Link></p></div>;
}

function ProjectDialog({ project, onClose, onSaved }) {
  const [name, setName] = useState(project?.name || "");
  const [description, setDescription] = useState(project?.description || "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    function onKeyDown(event) { if (event.key === "Escape" && !loading) onClose(); }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, onClose]);
  async function submit(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) { setError("Project name is required."); return; }
    if (loading) return;
    setLoading(true); setError("");
    try {
      if (project) await api.put(`/projects/${project._id}`, { name: cleanName, description: description.trim() });
      else await api.post("/projects", { name: cleanName, description: description.trim() });
      await onSaved(project ? "Project updated." : "Project created.");
    } catch (err) { setError(err.response?.data?.message || "Could not save this project."); }
    finally { setLoading(false); }
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !loading) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="project-dialog-title">
      <div className="modal-heading"><h2 id="project-dialog-title">{project ? "Edit project" : "Create project"}</h2><button className="icon-button" type="button" aria-label="Close" onClick={onClose} disabled={loading}>×</button></div>
      <form onSubmit={submit}><label>Project name<input autoFocus value={name} onChange={event=>setName(event.target.value)} required maxLength={120} /></label>
        <label>Description <span className="optional">(optional)</span><textarea rows="4" value={description} onChange={event=>setDescription(event.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose} disabled={loading}>Cancel</button><button disabled={loading}>{loading ? "Saving…" : project ? "Save changes" : "Create project"}</button></div>
      </form>
    </section>
  </div>;
}

function Dashboard({ user, notice, clearNotice }) {
  const [stats, setStats] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [project, setProject] = useState("");
  const [search, setSearch] = useState("");
  const [dialogProject, setDialogProject] = useState(undefined);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  async function load() {
    setError("");
    try {
      const [statsResult, tasksResult, projectsResult] = await Promise.all([api.get("/dashboard"), api.get("/tasks"), api.get("/projects")]);
      const projectList = Array.isArray(projectsResult.data) ? projectsResult.data : [];
      setStats(statsResult.data); setTasks(Array.isArray(tasksResult.data) ? tasksResult.data : []); setProjects(projectList);
      setProject(current => projectList.some(item => item._id === current) ? current : projectList[0]?._id || "");
    } catch (err) { setError(err.response?.data?.message || "Could not load dashboard data."); }
    finally { setProjectsLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function addTask(e) {
    e.preventDefault(); setError("");
    if (!projects.some(item => item._id === project)) { setError("Please select a project before creating a task."); return; }
    try { await api.post("/tasks", { title, project }); setTitle(""); await load(); }
    catch (err) { setError(err.response?.data?.message || "Could not create task."); }
  }
  async function completeTask(task) {
    try { await api.put(`/tasks/${task._id}`, { status: "done" }); await load(); }
    catch (err) { setError(err.response?.data?.message || "Could not update task."); }
  }
  async function removeTask(id) {
    try { await api.delete(`/tasks/${id}`); await load(); }
    catch (err) { setError(err.response?.data?.message || "Could not delete task."); }
  }
  async function saveProject(message) {
    setDialogOpen(false); setNotice(message); await load();
  }
  async function deleteProject(item) {
    if (!window.confirm(`Delete “${item.name}”? This cannot be undone.`)) return;
    setDeletingId(item._id); setError("");
    try { await api.delete(`/projects/${item._id}`); setNotice("Project deleted."); await load(); }
    catch (err) { setError(err.response?.data?.message || "Could not delete this project."); }
    finally { setDeletingId(""); }
  }
  const visibleTasks = tasks.filter(task => task.title.toLowerCase().includes(search.toLowerCase()));

  return <main className="container">
    <section className="hero"><div><p className="eyebrow">WORKSPACE OVERVIEW</p><h1>Your work, in one place.</h1><p>Plan projects, track tasks and keep your team moving.</p></div><div className="hero-mark">TF</div></section>
    {notice && <p className="success" role="status">{notice}<button className="notice-dismiss" aria-label="Dismiss notification" onClick={clearNotice}>×</button></p>}
    {error && <p className="error" role="alert">{error}</p>}
    <section className="stats"><div className="stat"><span>Total tasks</span><strong>{stats?.total ?? "—"}</strong></div><div className="stat"><span>Completed</span><strong>{stats?.completed ?? "—"}</strong></div><div className="stat"><span>In progress</span><strong>{stats?.inProgress ?? "—"}</strong></div><div className="stat"><span>Completion</span><strong>{stats?.completionRate ?? 0}%</strong></div></section>
    <section className="panel"><div className="section-head"><div><p className="eyebrow">TASK MANAGEMENT</p><h2>Tasks</h2></div><input className="search" placeholder="Search tasks..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
      <form className="new-task" onSubmit={addTask}><input aria-label="Task title" placeholder="What needs to be done?" value={title} onChange={e=>setTitle(e.target.value)} required />
        <select aria-label="Project" value={project} onChange={e=>setProject(e.target.value)} disabled={projectsLoading || projects.length === 0} required><option value="" disabled>{projectsLoading ? "Loading projects…" : projects.length === 0 ? "No projects available" : "Select a project"}</option>{projects.map(item=><option key={item._id} value={item._id}>{item.name}</option>)}</select><button disabled={projectsLoading || projects.length === 0}>Add task</button></form>
      <div className="task-list">{visibleTasks.map(task=><article className="task" key={task._id}><div><strong>{task.title}</strong><p>{task.project?.name || "Project"} · {task.assignee?.name || "Unassigned"}</p></div><span className={`status ${task.status}`}>{task.status}</span><div className="actions"><button className="secondary" onClick={()=>completeTask(task)}>Complete</button><button className="danger" onClick={()=>removeTask(task._id)}>Delete</button></div></article>)}{!visibleTasks.length && <p className="empty">No tasks found.</p>}</div>
    </section>
    <section className="panel projects"><div className="section-head project-section-head"><div><p className="eyebrow">YOUR WORKSPACES</p><h2>Projects</h2></div><button onClick={()=>{setDialogProject(undefined);setDialogOpen(true);}}>Create project</button></div>
      {projectsLoading ? <p className="empty">Loading projects…</p> : projects.length === 0 ? <p className="empty">No projects yet. Create one to get started.</p> : projects.map(item=>{
        const ownerId = item.owner?._id || item.owner;
        const canManage = user?.role === "admin" || String(ownerId) === String(user?.id || user?._id);
        return <article className="project-row" key={item._id}><div className="project-details"><strong>{item.name}</strong><p>{item.description || "No description"}</p><small>Owner: {item.owner?.name || "Unknown"}{item.createdAt ? ` · Created ${new Date(item.createdAt).toLocaleDateString()}` : ""}</small></div><div className="project-actions">{canManage && <><button className="secondary" onClick={()=>{setDialogProject(item);setDialogOpen(true);}}>Edit</button><button className="danger" onClick={()=>deleteProject(item)} disabled={deletingId===item._id}>{deletingId===item._id?"Deleting…":"Delete"}</button></>}</div></article>;
      })}
    </section>
    {dialogOpen && <ProjectDialog project={dialogProject} onClose={()=>setDialogOpen(false)} onSaved={saveProject} />}
  </main>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    async function restoreSession() {
      const token = localStorage.getItem("taskflow_token");
      if (!token) { setIsCheckingAuth(false); return; }
      try { const response = await api.get("/auth/me"); setUser(response.data.user); }
      catch { localStorage.removeItem("taskflow_token"); setUser(null); }
      finally { setIsCheckingAuth(false); }
    }
    restoreSession();
  }, []);
  function logout() { localStorage.removeItem("taskflow_token"); setUser(null); setNotice(""); navigate("/login"); }
  if (isCheckingAuth) return <div className="container">Restoring session…</div>;
  return <><header className="topbar"><Link to="/" className="brand"><span>TF</span> TaskFlow</Link><div className="top-actions">{user ? <><span className="user-label">{user.name} · {user.role}</span><button className="secondary" onClick={logout}>Sign out</button></> : <span className="user-label">Codebase Detective Challenge</span>}</div></header>
    <Routes><Route path="/" element={user ? <Dashboard user={user} notice={notice} clearNotice={()=>setNotice("")} /> : <Navigate to="/login" replace />} /><Route path="/login" element={user ? <Navigate to="/" replace /> : <Login onLogin={setUser} />} /><Route path="/register" element={user ? <Navigate to="/" replace /> : <Register onLogin={setUser} onSuccess={setNotice} />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>
  </>;
}
