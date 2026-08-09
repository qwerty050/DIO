import './style.css';

let scheduleItems: any[] = [];
let medications: any[] = [];
let adherenceDays: any[] = [];
let focusItems: any[] = [];
let replies: any[] = [];
let insights: any[] = [];

async function fetchData() {
  try {
    const [schedRes, medRes, adRes, focRes, repRes, insRes] = await Promise.all([
      fetch('/api/schedule'),
      fetch('/api/medications'),
      fetch('/api/adherence'),
      fetch('/api/focus'),
      fetch('/api/replies'),
      fetch('/api/insights')
    ]);

    if (schedRes.ok) scheduleItems = await schedRes.json();
    if (medRes.ok) medications = await medRes.json();
    if (adRes.ok) adherenceDays = await adRes.json();
    if (focRes.ok) focusItems = await focRes.json();
    if (repRes.ok) replies = await repRes.json();
    if (insRes.ok) insights = await insRes.json();

    renderSchedule();
    renderAdherence();
    renderFocus();
    renderReplies();
    renderInsights();
  } catch (err) {
    console.error("Error fetching data:", err);
  }
}

// DOM Elements
const timeEl = document.getElementById('current-time');
const dateEl = document.getElementById('current-date');
const scheduleList = document.getElementById('schedule-list');
const adherenceBars = document.getElementById('adherence-bars');
const medList = document.getElementById('medication-list');
const focusList = document.getElementById('focus-list');
const repliesList = document.getElementById('replies-list');
const insightsContainer = document.getElementById('insights-container');

// Functions to render data
function updateClock() {
  if (!timeEl || !dateEl) return;
  const now = new Date();
  timeEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  dateEl.textContent = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function renderSchedule() {
  if (!scheduleList) return;
  scheduleList.innerHTML = scheduleItems.map(item => `
    <li class="list-item">
      <div class="item-title">${item.title}</div>
      <div class="item-meta">
        <span class="time-tag">${item.time}</span>
        <span class="badge ${item.status === 'due' ? 'danger' : item.status === 'done' ? 'success' : ''}">${item.status.toUpperCase()}</span>
      </div>
    </li>
  `).join('');
}

function renderAdherence() {
  if (!adherenceBars || !medList) return;
  
  // Bars
  adherenceBars.innerHTML = adherenceDays.map(day => `
    <div class="bar-container">
      <div class="bar">
        <div class="bar-fill" style="height: 0%" data-height="${day.value}%" 
             style="background: ${day.value < 100 && day.value > 0 ? 'var(--accent-warning)' : day.value === 0 ? 'var(--bg-panel-hover)' : 'var(--accent-success)'}">
        </div>
      </div>
      <span class="bar-label">${day.day}</span>
    </div>
  `).join('');

  // Animate bars after a short delay
  setTimeout(() => {
    document.querySelectorAll('.bar-fill').forEach(el => {
      (el as HTMLElement).style.height = (el as HTMLElement).dataset.height || '0%';
    });
  }, 100);

  // List
  medList.innerHTML = medications.map(med => `
    <li class="list-item compact">
      <div>
        <div class="item-title">${med.name} <span style="font-size: 0.8em; color: var(--text-secondary)">${med.dose}</span></div>
        <div class="item-meta">${med.status}</div>
      </div>
      ${med.ok ? '<span class="status-text success">✓</span>' : med.ok === false ? '<span class="badge danger">Missed</span>' : ''}
    </li>
  `).join('');
}

function renderFocus() {
  if (!focusList) return;
  focusList.innerHTML = focusItems.map(item => `
    <li class="list-item">
      <div class="item-title">${item.title}</div>
      <div class="item-meta">
        <span>${item.category} • ${item.status}</span>
        <span>${item.meta}</span>
      </div>
    </li>
  `).join('');
}

function renderReplies() {
  if (!repliesList) return;
  repliesList.innerHTML = replies.map(reply => `
    <li class="list-item">
      <div class="item-title" style="display: flex; justify-content: space-between;">
        <span>${reply.name} <span style="font-weight: normal; color: var(--text-secondary)">via ${reply.channel}</span></span>
        ${reply.important ? '<span class="badge warning">Needs Reply</span>' : ''}
      </div>
      <div class="item-meta">
        <span style="color: var(--text-primary)">"${reply.summary}"</span>
        <span>${reply.time}</span>
      </div>
    </li>
  `).join('');
}

function renderInsights() {
  if (!insightsContainer) return;
  insightsContainer.innerHTML = insights.map(insight => `
    <div class="insight-card">
      <div class="insight-header">
        <span>${insight.icon}</span>
        <span class="insight-title">${insight.title}</span>
        <span class="badge ${insight.type === 'Observation' ? 'info' : 'success'}" style="margin-left: auto; transform: scale(0.8)">${insight.type}</span>
      </div>
      <div class="insight-body">
        ${insight.body}
      </div>
    </div>
  `).join('');
}

// Initialize
setInterval(updateClock, 1000);
updateClock();

// Fetch live data on load and every 60 seconds
fetchData();
setInterval(fetchData, 60000);
