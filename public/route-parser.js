(function () {
  const STOP_NAMES = [
    'Рівне ПВА',
    'Рівне',
    'Луцьке кільце',
    'Обарів',
    'Ставки',
    'Карпилівка',
    'Бронники',
    'пов. Грабів',
    'Склозавод',
    'Зоря',
    'Клевань ЦРЛ',
    'Клевань-2',
    'Клевань-1',
    'Клевань'
  ];

  function extractTimes(text) {
    const matches = text.matchAll(/\b([01]?\d|2[0-3])[:.−-]([0-5]\d)\b/g);
    const times = [];
    for (const match of matches) {
      const time = `${match[1].padStart(2, '0')}:${match[2]}`;
      if (!times.includes(time)) times.push(time);
    }
    return times;
  }

  function inferRouteName(text) {
    const normalized = text.toLocaleLowerCase('uk-UA');
    const hasKlevan = normalized.includes('клевань');
    const hasRivne = normalized.includes('рівне');
    if (hasKlevan && hasRivne) return 'Клевань — Рівне';
    return '';
  }

  function extractStops(text) {
    const normalized = text.toLocaleLowerCase('uk-UA');
    const found = STOP_NAMES
      .map((stop) => ({
        stop,
        index: normalized.indexOf(stop.toLocaleLowerCase('uk-UA'))
      }))
      .filter((item) => item.index >= 0)
      .sort((a, b) => a.index - b.index)
      .map((item) => item.stop);
    return [...new Set(found)];
  }

  function parseScheduleText(text) {
    const times = extractTimes(text);
    return {
      text,
      times,
      routeName: inferRouteName(text),
      stops: extractStops(text)
    };
  }

  window.IIDE_ROUTE_PARSER = {
    extractTimes,
    inferRouteName,
    extractStops,
    parseScheduleText
  };
})();
