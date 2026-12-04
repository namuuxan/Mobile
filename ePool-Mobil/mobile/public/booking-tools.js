import {rooms, money} from './catalog.js';

export function calendarEvent(booking, now = new Date()) {
  const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const start = Date.parse(`${booking.date}T${booking.time}:00+08:00`);
  const end = start + booking.hours * 3600000;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ePool//Booking//MN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${booking.id}@epool`, `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(new Date(start))}`, `DTEND:${stamp(new Date(end))}`,
    `SUMMARY:ePool Billiards (${booking.room === 'vip' ? 'VIP' : 'Standard'})`,
    'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:ePool Billiards',
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''
  ].join('\r\n');
}

export function shareText(booking, players) {
  const perPlayer = players > 1 ? ` · ${players} хүн × ойролцоогоор ${money(Math.round(booking.price / players))}` : '';
  return `ePool · ${rooms[booking.room].name}\n${booking.date} · ${booking.time} (Улаанбаатарын цаг) · ${booking.hours} цаг\nНийт ${money(booking.price)}${perPlayer}`;
}
