const routeList = document.querySelector('#route-list');
const searchInput = document.querySelector('#route-search');
const updatedLabel = document.querySelector('#board-updated');
const STATUS_LABELS = {
  'on-time': 'За графіком',
  delayed: 'Затримується',
  'at-stop': 'На зупинці'
};

async function readTrips() {
  try {
    const response = await fetch('/api/trips', { cache: 'no-store' });
    if (!response.ok) throw new Error(`сервер повернув статус ${response.status}`);
    const trips = await response.json();
    return Array.isArray(trips) ? trips.filter(isValidTrip) : [];
  } catch (error) {
    routeList.replaceChildren();
    const errorMessage = document.createElement('p');
    errorMessage.className = 'board-empty';
    errorMessage.textContent = `Не вдалося отримати рейси із сервера: ${error.message}`;
    routeList.append(errorMessage);
    return null;
  }
}

function isValidTrip(trip) {
  return trip && typeof trip.id === 'string'
    && typeof trip.routeName === 'string'
    && typeof trip.nextStop === 'string'
    && Number.isFinite(trip.etaMinutes)
    && Number.isFinite(Date.parse(trip.updatedAt));
}

function formatClock(date) {
  return new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' }).format(date);
}

function minutesUntilClockTime(time) {
  if (!time) return null;
  const [hours, minutes] = time.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = hours * 60 + minutes;
  let difference = targetMinutes - currentMinutes;
  if (difference < 0) difference += 24 * 60;
  return difference;
}

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

function getNextCatalogDeparture(route) {
  const entries = route.directions.map((direction) => {
    const entry = IIDE_ROUTE_DATA.getNextScheduleEntry(direction.times);
    return entry ? { direction: direction.name, ...entry } : null;
  }).filter(Boolean);
  entries.sort((a, b) => a.minutesUntil - b.minutesUntil);
  return entries[0] || null;
}

function createCatalogCard(route) {
  const next = getNextCatalogDeparture(route);
  const card = document.createElement('article');
  card.className = 'route-card catalog-route-card';
  const main = document.createElement('div');
  main.className = 'route-card-main';
  main.append(createTextElement('h3', 'route-card-name', route.name));
  const meta = createTextElement('div', 'route-card-meta', 'Офіційний розклад · маршрут додано');
  main.append(meta);

  const etaBlock = document.createElement('div');
  etaBlock.className = 'eta-block';
  const eta = createTextElement('div', 'eta-time', next ? String(next.minutesUntil) : '—');
  if (next) {
    const unit = document.createElement('small');
    unit.textContent = 'хв';
    eta.append(unit);
  }
  etaBlock.append(eta);
  etaBlock.append(createTextElement('div', 'eta-clock', next ? `Відправлення ${next.time}` : 'Розклад недоступний'));
  etaBlock.append(createTextElement('span', 'trip-status', next ? next.direction : 'Маршрут'));

  const stop = document.createElement('div');
  stop.className = 'route-card-stop';
  stop.append(document.createTextNode('Наступний рейс: '), createTextElement('strong', '', next ? `${next.direction} · ${next.time}` : route.name));

  const schedule = createTextElement(
    'div',
    'route-card-updated',
    route.directions.map((direction) => `${direction.name}: ${direction.times.join(', ')}`).join(' · ')
  );

  const links = document.createElement('div');
  links.className = 'route-card-links';
  if (route.photo) {
    const routePhotoLink = document.createElement('a');
    routePhotoLink.href = route.photo;
    routePhotoLink.target = '_blank';
    routePhotoLink.rel = 'noopener';
    routePhotoLink.textContent = 'Карта маршруту';
    links.append(routePhotoLink);
  }
  if (route.schedulePhoto) {
    const schedulePhotoLink = document.createElement('a');
    schedulePhotoLink.href = route.schedulePhoto;
    schedulePhotoLink.target = '_blank';
    schedulePhotoLink.rel = 'noopener';
    schedulePhotoLink.textContent = 'Фото розкладу';
    links.append(schedulePhotoLink);
  }

  card.append(main, etaBlock, stop, schedule, links);
  return card;
}

async function render() {
  const trips = await readTrips();
  if (!trips) return;
  const query = searchInput.value.trim().toLocaleLowerCase('uk-UA');
  const catalog = IIDE_ROUTE_DATA.catalog.filter((route) =>
    `${route.name} ${route.stops.join(' ')}`.toLocaleLowerCase('uk-UA').includes(query)
  );
  const matchingTrips = trips
    .filter((trip) => `${trip.routeName} ${trip.vehicleName} ${trip.direction} ${trip.nextStop}`
      .toLocaleLowerCase('uk-UA').includes(query))
    .sort((first, second) => Date.parse(second.updatedAt) - Date.parse(first.updatedAt));

  routeList.replaceChildren();
  catalog.forEach((route) => routeList.append(createCatalogCard(route)));
  matchingTrips.forEach((trip) => routeList.append(createTripCard(trip)));

  if (catalog.length === 0 && matchingTrips.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'board-empty';
    empty.textContent = trips.length === 0
      ? 'Поки немає активних рейсів. Коли водій оновить маршрут, він з’явиться тут.'
      : 'За цим запитом маршруток не знайдено.';
    routeList.append(empty);
  }
  updatedLabel.textContent = `Табло оновлено о ${formatClock(new Date())}`;
}

function createTripCard(trip) {
  const card = document.createElement('article');
  card.className = 'route-card';
  const main = document.createElement('div');
  main.className = 'route-card-main';
  main.append(createTextElement('h3', 'route-card-name', trip.routeName));
  const meta = document.createElement('div');
  meta.className = 'route-card-meta';
  if (trip.vehicleName) meta.append(createTextElement('span', '', `Маршрутка ${trip.vehicleName}`));
  if (trip.direction) meta.append(createTextElement('span', '', trip.direction));
  main.append(meta);

  const exactArrivalMinutes = minutesUntilClockTime(trip.arrivalTime);
  const scheduleEntry = Array.isArray(trip.scheduleTimes)
    ? IIDE_ROUTE_DATA.getNextScheduleEntry(trip.scheduleTimes)
    : null;
  const remainingMinutes = exactArrivalMinutes !== null
    ? exactArrivalMinutes
    : scheduleEntry
      ? scheduleEntry.minutesUntil
      : trip.etaMinutes;
  const etaBlock = document.createElement('div');
  etaBlock.className = 'eta-block';
  const eta = document.createElement('div');
  eta.className = 'eta-time';
  eta.append(document.createTextNode(String(remainingMinutes)));
  const unit = document.createElement('small');
  unit.textContent = 'хв';
  eta.append(unit);
  etaBlock.append(eta);
  const etaClock = trip.arrivalTime
    ? `Прибуде о ${trip.arrivalTime}`
    : scheduleEntry
      ? `Відправлення ${scheduleEntry.time}`
      : `≈ ${formatClock(new Date(Date.now() + remainingMinutes * 60000))}`;
  etaBlock.append(createTextElement('div', 'eta-clock', etaClock));
  const status = createTextElement('span', `trip-status${trip.status === 'delayed' ? ' is-delayed' : ''}${trip.status === 'at-stop' ? ' is-at-stop' : ''}`, STATUS_LABELS[trip.status] || STATUS_LABELS['on-time']);
  etaBlock.append(status);

  const stop = document.createElement('div');
  stop.className = 'route-card-stop';
  stop.append(document.createTextNode('Наступна зупинка: '), createTextElement('strong', '', trip.nextStop));
  const updated = createTextElement('div', 'route-card-updated', `Оновлено о ${formatClock(new Date(trip.updatedAt))}`);
  card.append(main, etaBlock, stop, updated);
  return card;
}

searchInput.addEventListener('input', render);
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && document.activeElement !== searchInput) {
    event.preventDefault();
    searchInput.focus();
  }
});
render();
window.setInterval(render, 15000);
