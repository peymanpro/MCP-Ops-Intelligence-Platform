const MCP_ENDPOINT = "/api/mcp";
const PROTOCOL_VERSION = "2025-11-25";
const SERVICE_ID = "github-platform";

const toolMeta = {
  build_incident_brief: {
    title: "Unified incident brief",
    description: "A time-bounded view across independent operational sources.",
    label: "EVIDENCE TIMELINE"
  },
  get_service_health: {
    title: "Service health",
    description: "Public Statuspage components and unresolved incidents.",
    label: "SERVICE COMPONENTS"
  },
  get_recent_changes: {
    title: "Repository changes",
    description: "Recent published GitHub releases and repository commits.",
    label: "REPOSITORY EVENTS"
  },
  get_recent_workflow_runs: {
    title: "GitHub Actions workflow runs",
    description: "Recent workflow execution statuses and conclusions.",
    label: "WORKFLOW EXECUTIONS"
  }
};

let requestId = 0;
let negotiatedProtocolVersion = PROTOCOL_VERSION;
let connected = false;
let selectedTool = "build_incident_brief";
let isRunning = false;

const $ = (id) => document.getElementById(id);

function setConnection(ready, message) {
  connected = ready;
  $("connectionPill").classList.toggle("is-connected", ready);
  $("connectionPill").classList.toggle("is-error", !ready && message !== "Connecting to MCP");
  $("connectionText").textContent = message;
  $("runButton").disabled = !ready || isRunning;
  $("runButtonText").textContent = isRunning
    ? "Running query"
    : ready
      ? "Run selected tool"
      : "Connect to run";
}

function parseSseMessage(raw, expectedId) {
  const events = raw.split(/\r?\n\r?\n/);
  for (const event of events) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data) continue;
    try {
      const parsed = JSON.parse(data);
      if (expectedId === undefined || parsed.id === expectedId) return parsed;
    } catch {
      continue;
    }
  }
  throw new Error("The MCP endpoint returned an unreadable event stream.");
}

async function sendRpc(method, params = {}, notification = false) {
  const id = notification ? undefined : ++requestId;
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream"
  };
  if (method !== "initialize") {
    headers["mcp-protocol-version"] = negotiatedProtocolVersion;
  }

  const payload = {
    jsonrpc: "2.0",
    method,
    params
  };
  if (id !== undefined) payload.id = id;

  const response = await fetch(MCP_ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });

  const raw = await response.text();
  if (!response.ok) {
    let detail = raw;
    try {
      const error = JSON.parse(raw);
      detail = error.message || error.error || raw;
    } catch {
      // Keep the text response for useful diagnostics.
    }
    throw new Error("MCP HTTP " + response.status + ": " + detail);
  }

  if (notification || response.status === 202 || !raw.trim()) return null;

  const contentType = response.headers.get("content-type") || "";
  const message = contentType.includes("text/event-stream")
    ? parseSseMessage(raw, id)
    : JSON.parse(raw);

  if (message.error) {
    throw new Error(message.error.message || "MCP request failed.");
  }
  return message.result;
}

async function connectMcp() {
  setConnection(false, "Connecting to MCP");
  try {
    const initialized = await sendRpc("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: {
        name: "opscontext-live-demo",
        version: "0.1.0"
      }
    });
    negotiatedProtocolVersion = initialized.protocolVersion || PROTOCOL_VERSION;
    await sendRpc("notifications/initialized", {}, true);

    const listed = await sendRpc("tools/list");
    const available = new Set((listed.tools || []).map((tool) => tool.name));
    const required = Object.keys(toolMeta);
    const missing = required.filter((name) => !available.has(name));
    if (missing.length) {
      throw new Error("The endpoint is missing expected tools: " + missing.join(", "));
    }

    $("resultDescription").textContent = "Connected to the remote MCP server. Choose a tool to retrieve live evidence.";
    setConnection(true, "MCP endpoint ready · 4 tools");
  } catch (error) {
    setConnection(false, "MCP connection failed");
    $("jsonOutput").textContent = JSON.stringify({
      error: error instanceof Error ? error.message : String(error)
    }, null, 2);
    showEmptyState("Could not connect to the MCP endpoint", "Check the deployment and try again.");
  }
}

function toolArguments() {
  const lookbackHours = Number.parseInt($("lookbackHours").value, 10);
  if (selectedTool === "get_service_health") return { serviceId: SERVICE_ID };
  if (selectedTool === "get_recent_changes") {
    return { serviceId: SERVICE_ID, lookbackHours, limit: 10 };
  }
  if (selectedTool === "get_recent_workflow_runs") {
    return { serviceId: SERVICE_ID, lookbackHours, limit: 10 };
  }
  return {
    serviceId: SERVICE_ID,
    lookbackHours,
    maxChanges: 10,
    maxWorkflowRuns: 10
  };
}

function extractData(result) {
  if (result && result.structuredContent) return result.structuredContent;
  const textContent = result?.content?.find((item) => item.type === "text")?.text;
  if (textContent) {
    try {
      return JSON.parse(textContent);
    } catch {
      return { text: textContent };
    }
  }
  return result;
}

function statusLabel(value) {
  if (!value) return "Not queried";
  return String(value).replaceAll("_", " ");
}

function setSourceStatus(elementId, value) {
  const element = $(elementId);
  element.textContent = statusLabel(value);
  element.classList.remove("state-available", "state-partial", "state-unavailable", "state-unknown");
  const normalized = String(value || "").toLowerCase();
  element.classList.add(
    normalized === "available" ? "state-available" :
    normalized === "partial" ? "state-partial" :
    normalized === "unavailable" ? "state-unavailable" :
    "state-unknown"
  );
}

function resetSourceStatuses() {
  setSourceStatus("statusStatus", "pending");
  setSourceStatus("githubStatus", "pending");
  setSourceStatus("actionsStatus", "pending");
}

function updateSourceStatuses(data) {
  if (data.sourceStatus) {
    setSourceStatus("statusStatus", data.sourceStatus.statuspage);
    setSourceStatus("githubStatus", data.sourceStatus.github);
    setSourceStatus("actionsStatus", data.sourceStatus.githubActions);
    return;
  }
  if (data.sourceState) {
    const state = data.sourceState;
    if (selectedTool === "get_service_health") setSourceStatus("statusStatus", state);
    if (selectedTool === "get_recent_changes") setSourceStatus("githubStatus", state);
    if (selectedTool === "get_recent_workflow_runs") setSourceStatus("actionsStatus", state);
  }
}

function setMetric(id, value) {
  $(id).textContent = value === undefined || value === null ? "—" : String(value);
}

function updateMetrics(data) {
  setMetric("metricCompleteness", statusLabel(data.dataCompleteness || data.sourceState || "—"));
  setMetric("metricEvidence", Array.isArray(data.evidence) ? data.evidence.length :
    Array.isArray(data.changes) ? data.changes.length :
    Array.isArray(data.components) ? data.components.length + (data.activeIncidents || []).length : "—");
  setMetric("metricSignals", Array.isArray(data.signals) ? data.signals.length : "—");
  setMetric("metricRuns", data.workflowRunsTotalCount ?? data.totalCount ??
    (Array.isArray(data.workflowRuns) ? data.workflowRuns.length : "—"));
}

function appendEvidenceItem(item, index) {
  const row = document.createElement("article");
  row.className = "evidence-row";

  const marker = document.createElement("span");
  marker.className = "evidence-marker";
  marker.textContent = String(index + 1).padStart(2, "0");

  const body = document.createElement("div");
  body.className = "evidence-body";

  const heading = document.createElement("div");
  heading.className = "evidence-heading";
  const title = document.createElement("strong");
  title.textContent = item.title || item.name || item.kind || "Evidence item";
  const kind = document.createElement("span");
  kind.textContent = statusLabel(item.kind || item.status || item.conclusion || "event");
  heading.append(title, kind);

  const summary = document.createElement("p");
  summary.textContent = item.summary || item.description || item.status || item.conclusion || "No summary provided.";

  const meta = document.createElement("div");
  meta.className = "evidence-meta";
  const source = document.createElement("span");
  source.textContent = statusLabel(item.source || item.event || "source");
  const timestamp = document.createElement("span");
  timestamp.textContent = item.eventAt || item.createdAt || item.updatedAt || item.observedAt || "";
  meta.append(source, timestamp);

  body.append(heading, summary, meta);
  row.append(marker, body);
  return row;
}

function showEmptyState(title, message) {
  const list = $("evidenceList");
  list.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty-state";
  const mark = document.createElement("div");
  mark.className = "empty-mark";
  mark.textContent = "◎";
  const heading = document.createElement("strong");
  heading.textContent = title;
  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  empty.append(mark, heading, paragraph);
  list.append(empty);
  $("outputCount").textContent = "No records";
}

function renderRecords(data) {
  const list = $("evidenceList");
  list.replaceChildren();

  let records = [];
  if (Array.isArray(data.evidence)) records = data.evidence;
  else if (Array.isArray(data.changes)) records = data.changes;
  else if (Array.isArray(data.workflowRuns)) records = data.workflowRuns;
  else if (Array.isArray(data.activeIncidents) || Array.isArray(data.components)) {
    records = [
      ...(data.activeIncidents || []).map((item) => ({ ...item, kind: "incident", source: "statuspage" })),
      ...(data.components || []).map((item) => ({ ...item, kind: "component", source: "statuspage" }))
    ];
  }

  if (!records.length) {
    showEmptyState("No records in this time window", "The source returned a successful response with no matching events.");
    return;
  }

  records.slice(0, 40).forEach((item, index) => {
    list.append(appendEvidenceItem(item, index));
  });
  $("outputCount").textContent = records.length + " record" + (records.length === 1 ? "" : "s");
}

function renderResult(data) {
  const meta = toolMeta[selectedTool];
  $("resultTitle").textContent = meta.title;
  $("resultDescription").textContent = meta.description;
  $("outputLabel").textContent = meta.label;
  $("jsonOutput").textContent = JSON.stringify(data, null, 2);
  updateSourceStatuses(data);
  updateMetrics(data);
  renderRecords(data);
}

async function runSelectedTool() {
  if (!connected || isRunning) return;

  isRunning = true;
  setConnection(true, "Querying public sources");
  $("runButton").classList.add("is-loading");
  $("runButtonText").textContent = "Querying sources";
  $("evidenceList").setAttribute("aria-busy", "true");
  resetSourceStatuses();

  try {
    const result = await sendRpc("tools/call", {
      name: selectedTool,
      arguments: toolArguments()
    });
    const data = extractData(result);
    renderResult(data);
    if (result?.isError) {
      $("connectionText").textContent = "Tool returned an error";
    } else {
      $("connectionText").textContent = "MCP endpoint ready · 4 tools";
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    $("jsonOutput").textContent = JSON.stringify({ error: message }, null, 2);
    showEmptyState("The query could not be completed", message);
    $("connectionText").textContent = "Query failed";
  } finally {
    isRunning = false;
    $("runButton").classList.remove("is-loading");
    $("evidenceList").removeAttribute("aria-busy");
    $("runButton").disabled = !connected;
    $("runButtonText").textContent = "Run selected tool";
  }
}

function selectTool(name) {
  if (!toolMeta[name]) return;
  selectedTool = name;
  document.querySelectorAll(".tool-button").forEach((button) => {
    const active = button.dataset.tool === name;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("resultTitle").textContent = toolMeta[name].title;
  $("resultDescription").textContent = toolMeta[name].description;
  $("outputLabel").textContent = toolMeta[name].label;
  $("jsonOutput").textContent = "Run this tool to see its structured response.";
  resetMetrics();
  resetSourceStatuses();
  showEmptyState("Ready to query", "Select the run button to retrieve " + toolMeta[name].title.toLowerCase() + ".");
}

function resetMetrics() {
  ["metricCompleteness", "metricEvidence", "metricSignals", "metricRuns"].forEach((id) => setMetric(id, "—"));
}

document.querySelectorAll(".tool-button").forEach((button) => {
  button.addEventListener("click", () => selectTool(button.dataset.tool));
});

$("runButton").addEventListener("click", () => {
  void runSelectedTool();
});

$("lookbackHours").addEventListener("change", () => {
  $("outputCount").textContent = "Window updated";
});

void connectMcp();
