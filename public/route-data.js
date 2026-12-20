(function () {
  const catalog = [
    {
      id: 'klevan-rivne',
      name: 'Клевань — Рівне',
      photo: './routes/klevan-rivne-route.png',
      schedulePhoto: './routes/klevan-rivne-schedule.png',
      defaultStop: 'Рівне ПВА',
      directions: [
        {
          name: 'Клевань → Рівне',
          times: ['09:45', '12:48', '16:05', '19:20']
        },
        {
          name: 'Рівне → Клевань',
          times: ['11:30', '14:45']
        }
      ],
      stops: [
        'Клевань',
        'Клевань-1',
        'Клевань-2',
        'Клевань ЦРЛ',
        'Зоря',
        'Склозавод',
        'пов. Грабів',
        'Бронники',
        'Карпилівка',
        'Ставки',
        'Обарів',
        'Рівне (Луцьке кільце)',
        'Рівне ПВА'
      ]
    },
    {
      id: 'rivnen-direction',
      name: 'Рівненський напрям',
      schedulePhoto: './routes/rivnen-direction-schedule.png',
      defaultStop: 'Рівненський напрям',
      directions: [
        {
          name: 'Рівненський напрям',
          times: [
            '06:10', '07:00', '07:20', '07:40', '08:00', '08:20', '08:40',
            '09:15', '09:40', '10:15', '10:45', '11:15', '11:45', '12:20',
            '12:45', '13:30', '13:55', '14:30', '14:55', '15:45', '16:10',
            '16:40', '17:15', '17:45', '18:15', '19:00', '20:10'
          ],
          note: 'Крім НД: 06:40, 08:50, 12:00, 15:15, 18:30'
        }
      ],
      stops: ['Рівненський напрям']
    },
    {
      id: 'obariv',
      name: 'Обарів',
      schedulePhoto: './routes/obariv-schedule.png',
      defaultStop: 'Обарів',
      directions: [
        {
          name: 'Обарів',
          times: [
            '05:40', '06:40', '07:40', '08:40', '09:40', '10:40', '11:40',
            '13:40', '14:40', '15:40', '16:40', '17:40', '18:40'
          ],
          note: 'Деражне через Жобрин, Лишва, Дюксин, Сухівці, Білів'
        }
      ],
      stops: ['Обарів', 'Деражне', 'Жобрин', 'Лишва', 'Дюксин', 'Сухівці', 'Білів']
    }
  ];

  function timeToMinutes(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  }

  function getNextScheduleEntry(times, now = new Date()) {
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const sorted = [...times].sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
    const next = sorted.find((time) => timeToMinutes(time) >= currentMinutes);
    const chosen = next || sorted[0];
    if (!chosen) return null;

    let minutesUntil = timeToMinutes(chosen) - currentMinutes;
    if (minutesUntil < 0) minutesUntil += 24 * 60;
    return {
      time: chosen,
      minutesUntil,
      isTomorrow: !next
    };
  }

  function getRouteById(id) {
    return catalog.find((route) => route.id === id) || null;
  }

  window.IIDE_ROUTE_DATA = {
    catalog,
    getRouteById,
    getNextScheduleEntry,
    timeToMinutes
  };
})();
