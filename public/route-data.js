(function () {
  const catalog = [
    {
      id: 'klevan-rivne',
      name: 'Клевань — Рівне',
      photo: './routes/klevan-rivne-route.png',
      schedulePhoto: './routes/klevan-rivne-schedule.png',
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
