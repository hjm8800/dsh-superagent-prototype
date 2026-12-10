/* 工程物资全过程管理记录表生成器 —— 页面逻辑（无框架，原生 JS） */
"use strict";

const state = {
  status: null,
  projects: [],
  selected: null,
  preview: null,
  overrides: {},
  files: { requisitions: null, demands: null },
};

const $ = (id) => document.getElementById(id);

function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.className = isError ? "toast err" : "toast";
  el.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    el.hidden = true;
  }, isError ? 6000 : 3200);
}

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    let detail = `请求失败（${response.status}）`;
    if (contentType.includes("application/json")) {
      try {
        const body = await response.json();
        if (body.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      } catch (_) { /* ignore */ }
    }
    throw new Error(detail);
  }
  if (contentType.includes("application/json")) return response.json();
  return response;
}

function fmtNumber(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const num = Number(value);
  const rounded = digits === 0 ? num : Number(num.toFixed(digits));
  return rounded.toLocaleString("zh-CN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ---------------- 状态 ---------------- */

function renderStatus() {
  const status = state.status;
  if (!status) return;
  const dataChip = $("chip-data");
  const requisition = status.requisition || {};
  const demand = status.demand || {};
  if (requisition.loaded && demand.loaded) {
    dataChip.textContent = `数据：领料 ${requisition.rows.toLocaleString("zh-CN")} 行 / 需求 ${demand.rows.toLocaleString("zh-CN")} 行`;
    dataChip.classList.add("ok");
    dataChip.classList.remove("warn");
  } else if (requisition.loaded || demand.loaded) {
    dataChip.textContent = "数据：只载入了其中一份";
    dataChip.classList.add("warn");
    dataChip.classList.remove("ok");
  } else {
    dataChip.textContent = "数据：未载入";
    dataChip.classList.remove("ok", "warn");
  }

  const templateChip = $("chip-template");
  const template = status.template || {};
  if (template.loaded) {
    templateChip.textContent = template.builtin ? "模板：内置模板" : "模板：已上传飞书模板";
    templateChip.classList.add("ok");
  } else {
    templateChip.textContent = "模板：不可用";
    templateChip.classList.remove("ok");
    templateChip.classList.add("warn");
  }

  const templateState = $("template-state");
  if (template.loaded) {
    if (template.builtin) {
      templateState.textContent = "当前使用内置模板（结构与飞书模板一致，样式为简化版）；如需与飞书模板完全一致，请上传飞书「下载为 Excel」的模板文件。";
    } else {
      const layout = template.layout || {};
      templateState.textContent = `已载入模板：${layout.title || "记录表"}（数据区 ${layout.capacity} 行，保留模板原有样式与公式）。`;
    }
  } else {
    templateState.textContent = template.error || "模板不可用，请上传模板文件";
  }

  const requisitionBox = $("box-requisition");
  const demandBox = $("box-demand");
  if (requisition.loaded) requisitionBox.classList.add("loaded");
  if (demand.loaded) demandBox.classList.add("loaded");
  $("name-requisition").textContent = requisition.loaded
    ? `${requisition.sheet_name} · ${requisition.rows.toLocaleString("zh-CN")} 行`
    : "未载入";
  $("name-demand").textContent = demand.loaded
    ? `${demand.sheet_name} · ${demand.rows.toLocaleString("zh-CN")} 行`
    : "未载入";
}

/* ---------------- 项目 ---------------- */

async function loadProjects(selectFirst = false) {
  try {
    const data = await api("/api/projects");
    state.projects = data.projects || [];
    renderProjects();
    const hasData = state.projects.length > 0;
    $("project-search").disabled = !hasData;
    $("project-hint").textContent = hasData
      ? `共 ${state.projects.length} 个项目，点击选择要生成记录表的项目`
      : "先导入数据文件";
    if (selectFirst && hasData) selectProject(state.projects[0].code);
  } catch (error) {
    toast(error.message, true);
  }
}

function renderProjects() {
  const keyword = ($("project-search").value || "").trim().toLowerCase();
  const list = $("project-list");
  const projects = state.projects.filter((project) => {
    if (!keyword) return true;
    return (
      (project.code || "").toLowerCase().includes(keyword) ||
      (project.name || "").toLowerCase().includes(keyword)
    );
  });
  if (!projects.length) {
    list.innerHTML = `<div class="empty">${state.projects.length ? "没有匹配的项目" : "还没有可用的项目数据"}</div>`;
    return;
  }
  list.innerHTML = projects
    .map(
      (project) => `
      <button type="button" class="project-item${state.selected === project.code ? " active" : ""}" data-code="${escapeHtml(project.code)}">
        <div class="code">${escapeHtml(project.code)}</div>
        <div class="name">${escapeHtml(project.name)}</div>
        <div class="meta">
          <span>需求计划 ${project.demand_count} 条</span>
          <span>综合领料 ${project.requisition_count} 条</span>
          <span>物资 ${project.material_count} 种</span>
        </div>
      </button>`
    )
    .join("");
}

async function selectProject(code) {
  state.selected = code;
  state.overrides = {};
  renderProjects();
  try {
    const preview = await api(`/api/preview?code=${encodeURIComponent(code)}`);
    state.preview = preview;
    renderPreview();
  } catch (error) {
    toast(error.message, true);
  }
}

function renderPreview() {
  const preview = state.preview;
  if (!preview) return;
  $("card-preview").classList.remove("is-hidden");
  $("preview-subtitle").textContent = `${preview.project.code} · ${preview.project.name}（需求计划 ${preview.project.demand_count} 条，综合领料 ${preview.project.requisition_count} 条）`;
  $("project-name").value = preview.project.name || "";
  renderKpis();
  renderWarnings();
  renderTable();
  renderTemplateNote();
}

function typeOf(row) {
  return state.overrides[row.material_name] || row.material_type;
}

function renderKpis() {
  const rows = state.preview.rows;
  let deviceAmount = 0;
  let materialAmount = 0;
  let deviceCount = 0;
  let materialCount = 0;
  rows.forEach((row) => {
    const amount = (row.remaining_qty ?? 0) * (row.unit_price ?? 0);
    if (typeOf(row) === "设备") {
      deviceCount += 1;
      deviceAmount += amount;
    } else {
      materialCount += 1;
      materialAmount += amount;
    }
  });
  const total = deviceAmount + materialAmount;
  $("kpis").innerHTML = `
    <div class="kpi"><div class="label">物资行数</div><div class="value">${rows.length}<small>行</small></div></div>
    <div class="kpi"><div class="label">设备（${deviceCount} 项）</div><div class="value">${fmtNumber(deviceAmount, 2)}<small>元</small></div></div>
    <div class="kpi"><div class="label">材料（${materialCount} 项）</div><div class="value">${fmtNumber(materialAmount, 2)}<small>元</small></div></div>
    <div class="kpi"><div class="label">总金额（不含税）</div><div class="value">${fmtNumber(total, 2)}<small>元</small></div></div>`;
}

function renderWarnings() {
  const warnings = state.preview.warnings || [];
  const box = $("warnings");
  if (!warnings.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML = `<strong>请核对以下 ${warnings.length} 条数据提示</strong><ul>${warnings
    .slice(0, 8)
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("")}${warnings.length > 8 ? `<li>… 另有 ${warnings.length - 8} 条</li>` : ""}</ul>`;
}

function renderTable() {
  const rows = state.preview.rows;
  $("preview-body").innerHTML = rows
    .map((row) => {
      const amount = (row.remaining_qty ?? 0) * (row.unit_price ?? 0);
      const warn = row.warnings && row.warnings.length
        ? `<span class="warn-dot" title="${escapeHtml(row.warnings.join("；"))}">⚠</span>`
        : "";
      return `<tr>
        <td class="num">${row.seq}</td>
        <td>${escapeHtml(row.category_code || "—")}</td>
        <td class="name">${escapeHtml(row.material_name)}${warn}</td>
        <td class="num">${row.demand_qty === null ? "—" : fmtNumber(row.demand_qty, 4)}</td>
        <td>${escapeHtml(row.unit || "—")}</td>
        <td>
          <select data-name="${escapeHtml(row.material_name)}" class="type-select">
            <option value="设备"${typeOf(row) === "设备" ? " selected" : ""}>设备</option>
            <option value="材料"${typeOf(row) === "材料" ? " selected" : ""}>材料</option>
          </select>
        </td>
        <td class="num">${row.inbound_qty === null ? "—" : fmtNumber(row.inbound_qty, 4)}</td>
        <td class="num">${row.unit_price === null ? "—" : fmtNumber(row.unit_price, 2)}</td>
        <td class="num">${fmtNumber(amount, 2)}</td>
      </tr>`;
    })
    .join("");
  document.querySelectorAll(".type-select").forEach((select) => {
    select.addEventListener("change", (event) => {
      const name = event.target.dataset.name;
      state.overrides[name] = event.target.value;
      renderKpis();
    });
  });
}

function renderTemplateNote() {
  const status = state.status;
  const note = $("template-note");
  const preview = state.preview;
  if (!status || !status.template || !status.template.loaded) {
    note.className = "template-note bad";
    note.textContent = "没有可用模板，无法生成记录表。";
    $("btn-generate").disabled = true;
    return;
  }
  if (!preview.capacity_ok) {
    note.className = "template-note bad";
    note.textContent = `本项目有 ${preview.rows.length} 行物资，超过模板数据区 ${preview.template_capacity} 行，生成时会自动复制数据行扩展模板。`;
  } else {
    note.className = "template-note";
    const source = status.template.builtin ? "内置模板" : "已上传模板";
    note.textContent = `将使用${source}生成，数据区模板容量 ${preview.template_capacity} 行、本项目 ${preview.rows.length} 行；模板中的金额/合计公式保留，用 Excel 或飞书表格打开后自动计算。`;
  }
  $("btn-generate").disabled = false;
}

/* ---------------- 生成 ---------------- */

async function generate() {
  if (!state.preview) return;
  const params = new URLSearchParams();
  params.set("code", state.preview.project.code);
  const name = $("project-name").value.trim();
  if (name) params.set("name", name);
  if (Object.keys(state.overrides).length) {
    params.set("type_overrides", JSON.stringify(state.overrides));
  }
  $("btn-generate").disabled = true;
  $("btn-generate").textContent = "正在生成…";
  try {
    const response = await fetch(`/api/generate?${params.toString()}`);
    if (!response.ok) {
      let detail = `生成失败（${response.status}）`;
      try {
        const body = await response.json();
        if (body.detail) detail = body.detail;
      } catch (_) { /* ignore */ }
      throw new Error(detail);
    }
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition") || "";
    const match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    let filename = "工程物资全过程管理记录表.xlsx";
    if (match) {
      try {
        filename = decodeURIComponent(match[1]);
      } catch (_) { /* ignore */ }
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast(`已生成：${filename}`);
  } catch (error) {
    toast(error.message, true);
  } finally {
    $("btn-generate").disabled = false;
    $("btn-generate").textContent = "生成并下载记录表";
  }
}

/* ---------------- 文件上传 ---------------- */

function refreshImportButton() {
  const ready = Boolean(state.files.requisitions || state.files.demands);
  $("btn-import").disabled = !ready;
  const parts = [];
  if (state.files.requisitions) parts.push("综合领料查询明细");
  if (state.files.demands) parts.push("需求计划查询列表");
  $("import-hint").textContent = ready ? `将上传：${parts.join("、")}` : "选择两份文件后点击上传";
}

function bindFileInput(inputId, nameId, key) {
  $(inputId).addEventListener("change", (event) => {
    const file = event.target.files[0] || null;
    state.files[key] = file;
    const nameEl = $(nameId);
    nameEl.textContent = file ? file.name : "未选择文件";
    nameEl.classList.toggle("has-file", Boolean(file));
    refreshImportButton();
  });
}

async function importData() {
  const form = new FormData();
  if (state.files.requisitions) form.append("requisitions", state.files.requisitions);
  if (state.files.demands) form.append("demands", state.files.demands);
  $("btn-import").disabled = true;
  $("btn-import").textContent = "正在解析…";
  try {
    const result = await api("/api/import-data", { method: "POST", body: form });
    state.status = result.status;
    renderStatus();
    toast("数据解析完成");
    state.files = { requisitions: null, demands: null };
    $("name-requisition").textContent = "未选择文件";
    $("name-demand").textContent = "未选择文件";
    refreshImportButton();
    await loadProjects(true);
  } catch (error) {
    toast(error.message, true);
  } finally {
    $("btn-import").textContent = "上传并解析";
    refreshImportButton();
  }
}

async function uploadTemplate(file) {
  const form = new FormData();
  form.append("template", file);
  try {
    const result = await api("/api/import-template", { method: "POST", body: form });
    state.status = result.status || state.status;
    await refreshStatus();
    toast(`模板已载入：${result.layout.title || "记录表"}（数据区 ${result.layout.capacity} 行）`);
    if (state.selected) await selectProject(state.selected);
  } catch (error) {
    toast(error.message, true);
  }
}

async function refreshStatus() {
  try {
    state.status = await api("/api/status");
    renderStatus();
  } catch (error) {
    toast(error.message, true);
  }
}

/* ---------------- 初始化 ---------------- */

function bindEvents() {
  bindFileInput("file-requisition", "name-requisition", "requisitions");
  bindFileInput("file-demand", "name-demand", "demands");
  $("btn-import").addEventListener("click", importData);
  $("btn-generate").addEventListener("click", generate);
  $("project-search").addEventListener("input", renderProjects);
  $("project-list").addEventListener("click", (event) => {
    const item = event.target.closest(".project-item");
    if (item) selectProject(item.dataset.code);
  });
  $("file-template").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (file) uploadTemplate(file);
    event.target.value = "";
  });
  $("btn-builtin").addEventListener("click", async () => {
    try {
      const result = await api("/api/use-builtin-template", { method: "POST" });
      state.status = result.status || state.status;
      await refreshStatus();
      toast("已恢复内置模板");
      if (state.selected) await selectProject(state.selected);
    } catch (error) {
      toast(error.message, true);
    }
  });
  $("btn-demo").addEventListener("click", async () => {
    $("btn-demo").disabled = true;
    try {
      const result = await api("/api/demo-data", { method: "POST" });
      state.status = result.status || state.status;
      renderStatus();
      toast("已载入匿名演示数据");
      await loadProjects(true);
    } catch (error) {
      toast(error.message, true);
    } finally {
      $("btn-demo").disabled = false;
    }
  });
}

async function init() {
  bindEvents();
  await refreshStatus();
  const params = new URLSearchParams(window.location.search);
  if (params.get("demo") === "1" && !(state.status && (state.status.requisition || {}).loaded)) {
    try {
      const result = await api("/api/demo-data", { method: "POST" });
      state.status = result.status || state.status;
      renderStatus();
    } catch (error) {
      toast(error.message, true);
    }
  }
  await loadProjects(false);
  const projectCode = params.get("project");
  if (projectCode && state.projects.some((project) => project.code === projectCode)) {
    await selectProject(projectCode);
  }
}

document.addEventListener("DOMContentLoaded", init);
