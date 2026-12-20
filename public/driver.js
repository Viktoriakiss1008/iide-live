const form = document.querySelector('#driver-form');
const message = document.querySelector('#driver-message');
const activePanel = document.querySelector('#active-trip-panel');
const activeName = document.querySelector('#active-trip-name');
const activeSummary = document.querySelector('#active-trip-summary');
const endTripButton = document.querySelector('#end-trip');
const routeTemplateSelect = document.querySelector('#route-template');
const routeNameInput = document.querySelector('#route-name');
const directionInput = document.querySelector('#direction');
const nextStopInput = document.querySelector('#next-stop');
const etaInput = document.querySelector('#eta-minutes');
const arrivalTimeInput = document.querySelector('#arrival-time');
const schedulePhotoInput = document.querySelector('#schedule-photo');
const photoPreview = document.querySelector('#photo-preview');
const photoImage = document.querySelector('#schedule-photo-preview');
const parsePhotoButton = document.querySelector('#parse-photo');
const photoStatus = document.querySelector('#photo-status');
const photoUploader = document.querySelector('#photo-uploader');

let scheduleTimes = [];
let currentObjectUrl = '';

function setMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle('is-error', isError);
}

async function readTrips() {
  try {
    const response = await fetch('/api/trips', { cache: 'no-store' });
    if (!response.ok) throw new Error(`сервер повернув статус ${response.status}`);
    const saved = await response.json();
    if (!Array.isArray(saved)) throw new Error('неочікуваний формат даних');
    return saved;
  } catch (error) {
    setMessage(`Не вдалося отримати рейси із сервера: ${error.message}`, true);
    return null;
  }
}

async function saveTrip(trip) {
  try {
    const response = await fetch(`/api/trips/${encodeURIComponent(trip.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trip)
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || `сервер повернув статус ${response.status}`);
    }
    return true;
  } catch (error) {
    setMessage(`Не вдалося опублікувати рейс: ${error.message}`, true);
    return false;
  }
}

async function deleteTrip(tripId) {
  try {
    const response = await fetch(`/api/trips/${encodeURIComponent(tripId)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error(`сервер повернув статус ${response.status}`);
    return true;
  } catch (error) {
    setMessage(`Не вдалося завершити рейс: ${error.message}`, true);
    return false;
  }
}

function renderActiveTrip(trip) {
  activePanel.hidden = !trip;
  if (!trip) return;
  activeName.textContent = trip.routeName;
  const arrival = trip.arrivalTime ? `прибуде о ${trip.arrivalTime}` : `прибуття приблизно за ${trip.etaMinutes} хв.`;
  activeSummary.textContent = `${trip.vehicleName ? `Маршрутка ${trip.vehicleName} · ` : ''}${trip.direction ? `${trip.direction} · ` : ''}наступна зупинка: ${trip.nextStop}, ${arrival}`;
}

function getDriverTripId() {
  try {
    return sessionStorage.getItem('minibus-driver-trip-id');
  } catch (error) {
    setMessage(`Не вдалося відновити активний рейс: ${error.message}`, true);
    return null;
  }
}

function rememberDriverTripId(id) {
  try {
    sessionStorage.setItem('minibus-driver-trip-id', id);
  } catch (error) {
    setMessage(`Рейс збережено, але його не вдалося запам’ятати: ${error.message}`, true);
  }
}

function restoreForm(trip) {
  if (!trip) return;
  routeTemplateSelect.value = trip.routeTemplate || '';
  routeNameInput.value = trip.routeName;
  document.querySelector('#vehicle-name').value = trip.vehicleName || '';
  directionInput.value = trip.direction || '';
  nextStopInput.value = trip.nextStop;
  etaInput.value = String(trip.etaMinutes);
  arrivalTimeInput.value = trip.arrivalTime || '';
  document.querySelector('#trip-status').value = trip.status || 'on-time';
  scheduleTimes = Array.isArray(trip.scheduleTimes) ? trip.scheduleTimes : [];
  updatePhotoUploaderVisibility();
}

async function refreshActiveTrip() {
  const trips = await readTrips();
  if (!trips) return;
  const tripId = getDriverTripId();
  const trip = trips.find((item) => item.id === tripId) || null;
  renderActiveTrip(trip);
  if (trip) restoreForm(trip);
}

function updatePhotoUploaderVisibility() {
  photoUploader.hidden = Boolean(routeTemplateSelect.value);
}

function applyBuiltInRoute() {
  const route = IIDE_ROUTE_DATA.getRouteById(routeTemplateSelect.value);
  if (!route) {
    scheduleTimes = [];
    updatePhotoUploaderVisibility();
    return;
  }

  routeNameInput.value = route.name;
  directionInput.value = route.directions[0].name;
  nextStopInput.value = route.defaultStop || route.directions[0].name;
  scheduleTimes = route.directions[0].times;
  const entry = IIDE_ROUTE_DATA.getNextScheduleEntry(scheduleTimes);
  etaInput.value = String(entry ? entry.minutesUntil : 0);
  photoStatus.textContent = `Додано розклад ${route.name}: ${scheduleTimes.join(', ')}`;
  updatePhotoUploaderVisibility();
}

routeTemplateSelect.addEventListener('change', () => {
  if (routeTemplateSelect.value) {
    applyBuiltInRoute();
  } else {
    scheduleTimes = [];
    photoStatus.textContent = '';
    updatePhotoUploaderVisibility();
  }
});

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

arrivalTimeInput.addEventListener('change', () => {
  const minutes = minutesUntilClockTime(arrivalTimeInput.value);
  if (minutes !== null) etaInput.value = String(minutes);
});

schedulePhotoInput.addEventListener('change', () => {
  const file = schedulePhotoInput.files?.[0];
  if (!file) {
    photoPreview.hidden = true;
    return;
  }
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentObjectUrl = URL.createObjectURL(file);
  photoImage.src = currentObjectUrl;
  photoPreview.hidden = false;
  photoStatus.textContent = 'Фото вибрано. Натисніть «Розпізнати розклад».';
});

parsePhotoButton.addEventListener('click', async () => {
  const file = schedulePhotoInput.files?.[0];
  if (!file) {
    photoStatus.textContent = 'Спочатку виберіть фото розкладу.';
    return;
  }
  parsePhotoButton.disabled = true;
  photoStatus.textContent = 'Розпізнаємо текст і часи на фото…';
  try {
    const formData = new FormData();
    formData.append('apikey', 'helloworld');
    formData.append('language', 'eng');
    formData.append('OCREngine', '2');
    formData.append('file', file);
    const response = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST',
      body: formData
    });
    if (!response.ok) throw new Error(`OCR-сервіс повернув статус ${response.status}`);
    const result = await response.json();
    if (result.IsErroredOnProcessing || result.OCRExitCode !== 1) {
      throw new Error(result.ErrorMessage?.join(' ') || 'OCR-сервіс не розпізнав фото');
    }
    const text = result.ParsedResults?.[0]?.ParsedText || '';
    const parsed = IIDE_ROUTE_PARSER.parseScheduleText(text);
    scheduleTimes = parsed.times;
    if (parsed.routeName && !routeNameInput.value.trim()) routeNameInput.value = parsed.routeName;
    if (parsed.stops.length && !nextStopInput.value.trim()) nextStopInput.value = parsed.stops.at(-1);
    if (parsed.times.length) {
      const entry = IIDE_ROUTE_DATA.getNextScheduleEntry(parsed.times);
      etaInput.value = String(entry ? entry.minutesUntil : 0);
      photoStatus.textContent = `Розпізнано ${parsed.times.length} часів: ${parsed.times.join(', ')}`;
    } else {
      photoStatus.textContent = 'Часи не знайдено. Перевірте чіткість фото або введіть час вручну.';
    }
  } catch (error) {
    photoStatus.textContent = `Не вдалося розпізнати фото: ${error.message}`;
  } finally {
    parsePhotoButton.disabled = false;
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const trips = await readTrips();
  if (!trips) return;

  const id = getDriverTripId() || (
    globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `trip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const trip = {
    id,
    routeTemplate: routeTemplateSelect.value,
    routeName: routeNameInput.value.trim(),
    vehicleName: document.querySelector('#vehicle-name').value.trim(),
    direction: directionInput.value.trim(),
    nextStop: nextStopInput.value.trim(),
    arrivalTime: arrivalTimeInput.value,
    etaMinutes: arrivalTimeInput.value
      ? minutesUntilClockTime(arrivalTimeInput.value)
      : Number(etaInput.value),
    status: document.querySelector('#trip-status').value,
    scheduleTimes,
    updatedAt: new Date().toISOString()
  };
  if (!Number.isInteger(trip.etaMinutes) || trip.etaMinutes < 0 || trip.etaMinutes > 180) {
    setMessage('Вкажіть час прибуття від 0 до 180 хвилин.', true);
    return;
  }

  if (!(await saveTrip(trip))) return;
  rememberDriverTripId(id);
  renderActiveTrip(trip);
  setMessage('Час прибуття опубліковано на спільному табло.');
});

endTripButton.addEventListener('click', async () => {
  const trips = await readTrips();
  if (!trips) return;
  const tripId = getDriverTripId();
  if (!tripId) {
    setMessage('Не вдалося знайти активний рейс.', true);
    return;
  }
  if (!(await deleteTrip(tripId))) return;
  try {
    sessionStorage.removeItem('minibus-driver-trip-id');
  } catch (error) {
    setMessage(`Рейс завершено, але активний рейс не вдалося очистити: ${error.message}`, true);
  }
  form.reset();
  routeTemplateSelect.value = '';
  scheduleTimes = [];
  etaInput.value = '10';
  arrivalTimeInput.value = '';
  photoStatus.textContent = '';
  updatePhotoUploaderVisibility();
  renderActiveTrip(null);
  setMessage('Рейс завершено та прибрано з табло.');
});

updatePhotoUploaderVisibility();
refreshActiveTrip();
