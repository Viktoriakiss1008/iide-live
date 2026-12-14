const STORAGE_KEY = 'telegram-aggregate-analytics-v1';
const rangeButtons = document.querySelectorAll('.range-button');
const postDialog = document.querySelector('#post-dialog');
const postForm = document.querySelector('#post-form');
const toast = document.querySelector('#toast');
let selectedRange = 7;
let posts = [];

async function fetchChannelPosts() {
  try {
    const response = await fetch('/api/telegram', { cache: 'no-store' });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || `статус ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data.posts) || data.posts.length === 0) {
      throw new Error('Публічні дописи каналу не знайдено.');
    }
    posts = data.posts;
    document.querySelector('#channel-name').textContent = `@${data.channel}`;
    document.title = `${data.title} — аналітика`;
    persistPosts();
    render();
    showToast(`Дані каналу оновлено: ${posts.length} дописів.`);
  } catch (error) {
    showToast(error.message);
  }
}

function readPosts() {
  try {
    posts = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    posts = [];
  }
  if (!Array.isArray(posts)) posts = [];
}

function persistPosts() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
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
  window.setTimeout(() => toast.classList.remove('show'), 2200);
}

function postsInRange() {
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - selectedRange + 1);
  return posts
    .filter((post) => new Date(`${post.date}T12:00:00`) >= cutoff)
    .sort((a, b) => b.date.localeCompare(a.date));
}

function render() {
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
    line.setAttribute('stroke', 'rgba(255,255,255,.07)');
    svg.append(line);

    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', 0);
    label.setAttribute('y', y + 4);
    label.setAttribute('fill', '#98a5bd');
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
    const linePoints = points.map(([x, y]) => `${x},${y}`).join(' ');
    area.setAttribute('d', `M ${points[0][0]},${top + chartHeight} L ${points.map(([x, y]) => `${x},${y}`).join(' L ')} L ${points.at(-1)[0]},${top + chartHeight} Z`);
    area.setAttribute('fill', 'rgba(90,165,255,.12)');
    svg.append(area);

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', linePoints);
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', '#5aa5ff');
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
    dot.setAttribute('fill', '#66d9d1');
    dot.setAttribute('stroke', '#17233a');
    dot.setAttribute('stroke-width', '3');
    svg.append(dot);

    if (index === 0 || index === points.length - 1 || values.length <= 7) {
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', x);
      label.setAttribute('y', height - 8);
      label.setAttribute('fill', '#98a5bd');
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

document.querySelector('#add-post').addEventListener('click', () => {
  fetchChannelPosts();
});

document.querySelector('#close-dialog').addEventListener('click', () => postDialog.close());

postForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const post = {
    id: crypto.randomUUID(),
    title: document.querySelector('#post-title').value.trim(),
    date: document.querySelector('#post-date').value,
    views: Number(document.querySelector('#post-views').value),
    reactions: Number(document.querySelector('#post-reactions').value),
    clicks: Number(document.querySelector('#post-clicks').value)
  };
  if (!post.title) return;
  posts.push(post);
  persistPosts();
  postForm.reset();
  postDialog.close();
  render();
  showToast('Показники допису збережено.');
});

readPosts();
render();
fetchChannelPosts();
