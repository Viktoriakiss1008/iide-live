const CHANNELS_KEY = 'telegram-channels-v1';
const ACTIVE_CHANNEL_KEY = 'telegram-active-channel-v1';
const POSTS_CACHE_KEY = 'telegram-channel-posts-v1';
const DEFAULT_CHANNELS = [];

const rangeButtons = document.querySelectorAll('.range-button');
const channelSelect = document.querySelector('#channel-select');
const channelDialog = document.querySelector('#channel-dialog');
const channelForm = document.querySelector('#channel-form');
const toast = document.querySelector('#toast');

let selectedRange = 90;
let channels = readChannels();
let activeChannel = readActiveChannel();
let postsCache = readPostsCache();

function privateHashData() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const channelList = params.get('channels');
  if (!channelList) return null;
  const privateChannels = channelList.split(',')
    .map((channel) => channel.trim())
    .filter((channel) => isValidChannel(channel));
  return privateChannels.length
    ? { channels: [...new Set(privateChannels)], active: params.get('active') }
    : null;
}

function safeParse(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

function readChannels() {
  const privateData = privateHashData();
  if (privateData) return privateData.channels;
  const stored = safeParse(CHANNELS_KEY, DEFAULT_CHANNELS);
  const validChannels = Array.isArray(stored)
    ? [...new Set(stored.filter((channel) => isValidChannel(channel)))]
    : [...DEFAULT_CHANNELS];
  return validChannels;
}

function readActiveChannel() {
  const privateData = privateHashData();
  if (privateData && privateData.channels.includes(privateData.active)) return privateData.active;
  const stored = localStorage.getItem(ACTIVE_CHANNEL_KEY);
  return stored && channels.includes(stored) ? stored : channels[0] || null;
}

function readPostsCache() {
  const stored = safeParse(POSTS_CACHE_KEY, {});
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
}

function isValidChannel(value) {
  return /^[A-Za-z0-9_]{5,32}$/.test(String(value || ''));
}

function normalizeChannelLink(value) {
  let raw = String(value || '').trim();
  if (!raw) throw new Error('Введіть посилання на канал.');
  const usernameOnly = raw.startsWith('@');
  if (usernameOnly) raw = raw.slice(1);
  if (usernameOnly || /^[A-Za-z0-9_]{5,32}$/.test(raw)) return raw;

  let parsed;
  try {
    parsed = new URL(raw.includes('://') ? raw : `https://${raw}`);
  } catch {
    parsed = null;
  }

  if (parsed && ['t.me', 'www.t.me', 'telegram.me', 'www.telegram.me'].includes(parsed.hostname.toLowerCase())) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    raw = parts[0]?.toLowerCase() === 's' ? parts[1] || '' : parts[0] || '';
  } else if (parsed && parsed.hostname) {
    throw new Error('Підтримуються лише посилання t.me або telegram.me.');
  } else {
    raw = raw.split('/')[0];
  }

  raw = raw.replace(/^@/, '').split('?')[0].split('#')[0];
  if (!isValidChannel(raw)) {
    throw new Error('Введіть коректне посилання на публічний канал Telegram.');
  }
  return raw;
}

function persistChannelState() {
  localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels));
  localStorage.setItem(ACTIVE_CHANNEL_KEY, activeChannel);
  localStorage.setItem(POSTS_CACHE_KEY, JSON.stringify(postsCache));
}

function renderChannelSelector() {
  channelSelect.replaceChildren();
  channels.forEach((channel) => {
    const option = document.createElement('option');
    option.value = channel;
    option.textContent = `@${channel}`;
    option.selected = channel === activeChannel;
    channelSelect.append(option);
  });
  const currentName = document.querySelector('#channel-name');
  const deleteButton = document.querySelector('#delete-channel');
  currentName.textContent = activeChannel ? `@${activeChannel}` : 'Канали не додано';
  document.title = activeChannel ? `@${activeChannel} — аналітика` : 'Telegram аналітика';
  deleteButton.disabled = !activeChannel;
  deleteButton.style.opacity = activeChannel ? '' : '0.45';
}

async function fetchChannelPosts(channel = activeChannel) {
  if (!channel) return;
  const refreshButton = document.querySelector('#refresh-channel');
  refreshButton.disabled = true;
  refreshButton.style.opacity = '0.65';
  try {
    const response = await fetch(`/api/telegram?channel=${encodeURIComponent(channel)}`, { cache: 'no-store' });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || `статус ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data.posts)) throw new Error('Telegram повернув некоректні дані.');
    postsCache[channel] = data.posts;
    persistChannelState();
    render();
    showToast(`Дані @${channel} оновлено: ${data.posts.length} дописів.`);
  } catch (error) {
    const cached = postsCache[channel];
    if (Array.isArray(cached) && cached.length) {
      render();
      showToast(`Показано збережені дані. ${error.message}`);
    } else {
      showToast(error.message);
    }
  } finally {
    refreshButton.disabled = false;
    refreshButton.style.opacity = '';
  }
}

function isoDaysAgo(days) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function formatNumber(value) {
  return new Intl.NumberFormat('uk-UA').format(value);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 2600);
}

function postsInRange() {
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - selectedRange + 1);
  return (postsCache[activeChannel] || [])
    .filter((post) => post.date && new Date(`${post.date}T12:00:00`) >= cutoff)
    .sort((a, b) => b.date.localeCompare(a.date));
}

function render() {
  renderChannelSelector();
  const filtered = postsInRange();
  const views = filtered.reduce((sum, post) => sum + Number(post.views || 0), 0);
  const reactions = filtered.reduce((sum, post) => sum + Number(post.reactions || 0), 0);
  const clicks = filtered.reduce((sum, post) => sum + Number(post.clicks || 0), 0);

  document.querySelector('#views-total').textContent = formatNumber(views);
  document.querySelector('#reactions-total').textContent = formatNumber(reactions);
  document.querySelector('#clicks-total').textContent = formatNumber(clicks);
  document.querySelector('#views-change').textContent = `${filtered.length} дописів у періоді`;
  document.querySelector('#reactions-change').textContent =
    views ? `${((reactions / views) * 100).toFixed(1).replace('.', ',')}% від переглядів` : 'Немає даних';

  renderChart(filtered);
  renderPosts(filtered);
}

function renderChart(filtered) {
  const svg = document.querySelector('#views-chart');
  svg.replaceChildren();
  const values = filtered.length ? [...filtered].reverse() : [{ date: isoDaysAgo(0), views: 0 }];
  const width = 720;
  const height = 240;
  const left = 42;
  const right = 12;
  const top = 16;
  const bottom = 34;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const max = Math.max(...values.map((post) => Number(post.views || 0)), 1);

  for (let index = 0; index <= 4; index += 1) {
    const y = top + (chartHeight / 4) * index;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', left);
    line.setAttribute('x2', width - right);
    line.setAttribute('y1', y);
    line.setAttribute('y2', y);
    line.setAttribute('stroke', 'rgba(255,255,255,.09)');
    svg.append(line);

    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', 0);
    label.setAttribute('y', y + 4);
    label.setAttribute('fill', '#bbaec7');
    label.setAttribute('font-size', '11');
    label.textContent = formatNumber(Math.round(max - (max / 4) * index));
    svg.append(label);
  }

  const points = values.map((post, index) => {
    const x = values.length === 1
      ? left + chartWidth / 2
      : left + (chartWidth / (values.length - 1)) * index;
    const y = top + chartHeight - (Number(post.views || 0) / max) * chartHeight;
    return [x, y];
  });

  if (points.length > 1) {
    const area = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    area.setAttribute('d', `M ${points[0][0]},${top + chartHeight} L ${points.map(([x, y]) => `${x},${y}`).join(' L ')} L ${points.at(-1)[0]},${top + chartHeight} Z`);
    area.setAttribute('fill', 'rgba(197,72,255,.15)');
    svg.append(area);

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', points.map(([x, y]) => `${x},${y}`).join(' '));
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', '#c548ff');
    line.setAttribute('stroke-width', '4');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    svg.append(line);
  }

  points.forEach(([x, y], index) => {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    dot.setAttribute('r', '5');
    dot.setAttribute('fill', '#ff61cb');
    dot.setAttribute('stroke', '#180a29');
    dot.setAttribute('stroke-width', '3');
    svg.append(dot);

    if (index === 0 || index === points.length - 1 || values.length <= 7) {
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', x);
      label.setAttribute('y', height - 8);
      label.setAttribute('fill', '#bbaec7');
      label.setAttribute('font-size', '11');
      label.setAttribute('text-anchor', index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle');
      const date = new Date(`${values[index].date}T12:00:00`);
      label.textContent = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit' }).format(date);
      svg.append(label);
    }
  });
}

function renderPosts(filtered) {
  const list = document.querySelector('#posts-list');
  list.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'post-date';
    empty.style.padding = '18px 0';
    empty.textContent = 'За вибраний період дописів ще немає.';
    list.append(empty);
    return;
  }

  filtered.forEach((post) => {
    const row = document.createElement('article');
    row.className = 'post-row';
    const title = document.createElement('div');
    title.className = 'post-title';
    title.textContent = post.title;
    const date = document.createElement('span');
    date.className = 'post-date';
    date.textContent = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: 'long' }).format(new Date(`${post.date}T12:00:00`));
    title.append(date);

    const views = metric(post.views, 'Переглядів');
    const reactions = metric(post.reactions, 'Реакцій');
    const clicks = metric(post.clicks, 'Переходів');
    clicks.classList.add('clicks');
    row.append(title, views, reactions, clicks);
    list.append(row);
  });
}

function metric(value, label) {
  const element = document.createElement('div');
  element.className = 'post-metric';
  const strong = document.createElement('strong');
  strong.textContent = formatNumber(Number(value || 0));
  element.append(strong, document.createTextNode(label));
  return element;
}

rangeButtons.forEach((button) => {
  button.addEventListener('click', () => {
    rangeButtons.forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    selectedRange = Number(button.dataset.range);
    render();
  });
});

channelSelect.addEventListener('change', () => {
  activeChannel = channelSelect.value;
  persistChannelState();
  render();
  fetchChannelPosts(activeChannel);
});

document.querySelector('#delete-channel').addEventListener('click', () => {
  if (!activeChannel) return;
  if (!window.confirm(`Видалити @${activeChannel} зі свого списку?`)) return;
  channels = channels.filter((channel) => channel !== activeChannel);
  delete postsCache[activeChannel];
  activeChannel = channels[0] || null;
  persistChannelState();
  render();
  showToast('Канал видалено зі свого списку.');
});

document.querySelector('#share-app').addEventListener('click', async () => {
  const shareUrl = `${window.location.origin}${window.location.pathname}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast('Посилання застосунку скопійовано.');
  } catch {
    const input = document.createElement('textarea');
    input.value = shareUrl;
    document.body.append(input);
    input.select();
    document.execCommand('copy');
    input.remove();
    showToast('Посилання застосунку скопійовано.');
  }
});

document.querySelector('#share-private').addEventListener('click', async () => {
  if (!channels.length) {
    showToast('Спочатку додайте хоча б один канал.');
    return;
  }
  const privateHash = new URLSearchParams({
    channels: channels.join(','),
    active: activeChannel || channels[0]
  }).toString();
  const privateUrl = `${window.location.origin}${window.location.pathname}#${privateHash}`;
  try {
    await navigator.clipboard.writeText(privateUrl);
    showToast('Приватне посилання скопійовано.');
  } catch {
    const input = document.createElement('textarea');
    input.value = privateUrl;
    document.body.append(input);
    input.select();
    document.execCommand('copy');
    input.remove();
    showToast('Приватне посилання скопійовано.');
  }
});

document.querySelector('#refresh-channel').addEventListener('click', () => {
  fetchChannelPosts(activeChannel);
});

document.querySelector('#open-channel-dialog').addEventListener('click', () => {
  channelDialog.showModal();
  document.querySelector('#channel-link').focus();
});

document.querySelector('#close-channel-dialog').addEventListener('click', () => channelDialog.close());

channelForm.addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    const channel = normalizeChannelLink(document.querySelector('#channel-link').value);
    if (!channels.includes(channel)) channels.push(channel);
    activeChannel = channel;
    persistChannelState();
    channelForm.reset();
    channelDialog.close();
    render();
    fetchChannelPosts(channel);
  } catch (error) {
    showToast(error.message);
  }
});

if (!channels.includes(activeChannel)) {
  activeChannel = channels[0] || null;
  persistChannelState();
}

if (privateHashData()) persistChannelState();
render();
if (activeChannel) fetchChannelPosts(activeChannel);
