function serviceRuns(service, day, weekday) {
  const [start, end, days, exceptions] = service;
  const exception = exceptions[day];
  if (exception) return exception === 1;
  return day >= start && day <= end && days[weekday] === '1';
}

export function selectTiming(route, date, time, first) {
  if (!route.schedule) {
    return {label: route.timingSource ? 'Tempos de referência' : 'Tempo estimado'};
  }
  const [hour, minute] = time.split(':').map(Number);
  const boardingMinute = hour * 60 + minute;
  const current = new Date(date + 'T00:00:00Z');
  const previous = new Date(+current - 86400000);
  const dayNumber = value => Number(value.toISOString().slice(0, 10).replaceAll('-', ''));
  const days = [
    {date: dayNumber(current), weekday: current.getUTCDay(), boardingMinute},
    {date: dayNumber(previous), weekday: previous.getUTCDay(), boardingMinute: boardingMinute + 1440}
  ];
  let best;
  let earliest = Infinity, latest = -Infinity;
  for (const [service, start, offsets] of route.schedule.profiles) {
    const atStop = start + offsets[first];
    for (const day of days) {
      if ((atStop >= 1440) !== (day.boardingMinute >= 1440) ||
          !serviceRuns(route.schedule.services[service], day.date, day.weekday)) continue;
      const offset = atStop - day.boardingMinute;
      earliest = Math.min(earliest, offset);
      latest = Math.max(latest, offset);
      const distance = Math.abs(offset);
      if (!best || distance < best.distance) best = {distance, offsets};
    }
  }
  if (!best) return {label: 'Simulação · sem tabela para esta data', noService: true};
  if (earliest > 15 || latest < -15) {
    return {offsets: best.offsets, label: 'Simulação · fora da faixa de horários da tabela'};
  }
  return {offsets: best.offsets, label: 'Perfil de horário da tabela'};
}
