import {rooms, money, localDate} from './catalog.js';
import {calendarEvent, shareText} from './booking-tools.js';

const routes = {
  home: {label:'Нүүр', icon:'<path d="m3 11 9-8 9 8v9h-6v-6H9v6H3z"/>'},
  rooms: {label:'Өрөө ба үнэ', icon:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m8 15 8-6"/><circle cx="8" cy="9" r="1"/>'},
  book: {label:'Захиалга', icon:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4"/>'},
  club: {label:'Клуб', icon:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>'}
};
const screen = document.querySelector('#screen');
const tabs = document.querySelector('.tabs');
let latest;

function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}

function receipt(booking, title = 'Захиалга хадгалагдлаа') {
  const box = document.createElement('section');
  box.className = 'panel booking-history';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const summary = document.createElement('p');
  summary.textContent = `${rooms[booking.room].name} · ${booking.date} · ${booking.time} · ${booking.hours} цаг · ${money(booking.price)}`;
  const code = document.createElement('p');
  code.className = 'receipt-code';
  code.textContent = booking.id;
  box.innerHTML = `<div class="receipt-tools">
    <label>Тоглох хүний тоо<select name="players"></select></label>
    <p class="muted" data-split aria-live="polite"></p>
    <div class="receipt-actions">
      <button class="cta" type="button" data-calendar>Календарьт нэмэх</button>
      <button class="secondary" type="button" data-share>Хуваалцах</button>
    </div>
    <p class="muted" data-feedback role="status"></p>
    <textarea class="share-copy" aria-label="Хуваалцах мэдээлэл" readonly hidden></textarea>
    </div>`;
  box.prepend(heading, summary, code);
  const players = box.querySelector('[name=players]');
  const capacity = booking.room === 'vip' ? 6 : 4;
  for (let count = 1; count <= capacity; count++) players.add(new Option(String(count), String(count)));
  const split = box.querySelector('[data-split]');
  function updateSplit() {
    split.textContent = 'Нэг хүнд ойролцоогоор ' + money(Math.round(booking.price / Number(players.value)));
  }
  players.addEventListener('change', updateSplit);
  updateSplit();
  box.querySelector('[data-calendar]').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([calendarEvent(booking)], {type:'text/calendar;charset=utf-8'}));
    const link = Object.assign(document.createElement('a'), {href:url, download:'ePool-' + booking.date + '.ics'});
    box.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  box.querySelector('[data-share]').addEventListener('click', async () => {
    const text = shareText(booking, Number(players.value));
    const feedback = box.querySelector('[data-feedback]');
    const fallback = box.querySelector('.share-copy');
    feedback.textContent = '';
    fallback.hidden = true;
    if (navigator.share) {
      try { await navigator.share({text}); return; }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      feedback.textContent = 'Хуваалцах мэдээллийг хууллаа.';
    } catch {
      fallback.value = text;
      fallback.hidden = false;
      fallback.select();
      feedback.textContent = 'Сонгогдсон мэдээллийг хуулж хуваалцаарай.';
    }
  });
  return box;
}

function home() {
  return `<section class="hero"><div class="hero-content">
      <h1>Биллиард тоглох цагаа аваарай</h1>
      <p>Өрөөгөө сонгоод, өөрт тохирох цагаар захиалаарай.</p>
      <a class="cta" href="#book">Сул цаг харах <span aria-hidden="true">↗</span></a>
    </div></section>
    <div class="section-title"><h2>Манай өрөөнүүд</h2><a href="#rooms">Бүх тариф →</a></div>
    <div class="cards">${Object.entries(rooms).map(([id, room]) => `
      <a class="card" href="#book/${id}"><img src="${room.image}" alt=""><div class="card-content">
        <h3>${room.name}</h3><p class="muted">${room.capacity}</p><strong>${money(room.prices[1])} / цаг</strong>
      </div></a>`).join('')}</div>`;
}

function tariffs() {
  return `<section class="intro"><h1>Өрөө ба үнэ</h1><p>Өрөөний багтаамж болон багцын үнээ харьцуулаарай.</p></section>
    ${Object.entries(rooms).map(([id, room]) => `
      <article class="card" style="margin-bottom:16px"><img src="${room.image}" alt="${room.name}">
      <div class="panel" style="border:0;margin:0"><h2>${room.name}</h2><p class="muted">${room.capacity}</p>
      <ul class="prices">${Object.entries(room.prices).map(([hours,price]) => `<li><span>${hours} цаг</span><strong>${money(price)}</strong></li>`).join('')}</ul>
      <a class="cta" href="#book/${id}">Захиалах ↗</a></div></article>`).join('')}`;
}

function booking() {
  return `<section class="intro"><h1>Цаг захиалах</h1><p>Огноо, цагаа Улаанбаатарын цагаар сонгоно уу.</p></section>
    <details class="panel lookup">
      <summary>Миний захиалга</summary>
      <form class="form" id="lookup-form">
        <label>Захиалгын дугаар<input name="id" placeholder="Захиалгын дугаараа хуулж оруулна уу" required></label>
        <label>Утас<input name="phone" type="tel" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required></label>
        <button class="secondary" type="submit">Захиалга олох</button><p class="status" role="status"></p>
      </form>
      <div id="lookup-result"></div>
    </details>
    <section class="panel" aria-label="Захиалгын мэдээлэл">
    <form class="form" id="booking-form">
      <div class="fields"><label>Өрөө<select name="room"><option value="standard">Энгийн өрөө</option><option value="vip">VIP өрөө</option></select></label>
      <label>Үргэлжлэх хугацаа<select name="hours"><option value="1">1 цаг</option><option value="2">2 цаг</option><option value="4">4 цаг</option></select></label></div>
      <label>Огноо<input type="date" name="date" required min="${localDate()}" value="${localDate()}"></label>
      <fieldset class="slot-picker"><legend>Эхлэх цаг</legend>
        <p class="muted slot-message" role="status"></p>
        <div class="slot-grid"></div>
        <button class="alternative" data-earliest type="button" hidden>Хамгийн ойрын сул цагийг сонгох</button>
        <button class="alternative" data-next-day type="button" hidden>Дараагийн өдрийн сул цагийг харах →</button>
        <button class="alternative" type="button" hidden></button>
      </fieldset>
      <label>Нэр<input name="name" autocomplete="name" minlength="2" maxlength="80" placeholder="Таны нэр" required></label>
      <label>Утас<input type="tel" name="phone" autocomplete="tel-national" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" placeholder="8 оронтой дугаар" required></label>
      <div class="total"><span>Нийт төлбөр</span><output class="accent" aria-live="polite"></output></div>
      <button class="cta" type="submit">Захиалга хадгалах</button>
      <p class="muted save-progress" role="status"></p>
      <p class="status" role="alert"></p>
    </form></section>`;
}

function club() {
  return `<section class="intro"><h1>Клубын мэдээлэл</h1><p>Холбоо барих болон байршлын мэдээлэл.</p></section>
    <section class="panel"><h2>Холбоо барих</h2><a class="contact-link" href="tel:+97699998888">+976 9999-8888 <span>↗</span></a>
    <a class="contact-link" href="mailto:info@epool.mn">info@epool.mn <span>↗</span></a></section>
    <section class="panel"><h2>Байршлууд</h2>
    <a class="contact-link" href="https://www.google.com/maps/search/?api=1&query=47.9145659%2C106.8683481">Metropool · БГД, 6-р хороо <span>↗</span></a>
    <a class="contact-link" href="https://www.google.com/maps/search/?api=1&query=47.9171234%2C106.9123456">Танай Хаус 101 · СБД, 5-р хороо <span>↗</span></a>
    <a class="contact-link" href="https://www.google.com/maps/search/?api=1&query=JOY%20billiard%20lounge%20Ulaanbaatar">JOY Billiard &amp; Lounge · БГД, 9-р хороо <span>↗</span></a></section>`;
}

function bindBooking(selectedRoom) {
  const form = screen.querySelector('#booking-form');
  const {room, hours, date} = form.elements;
  const picker = form.querySelector('.slot-picker');
  const grid = picker.querySelector('.slot-grid');
  const message = picker.querySelector('.slot-message');
  const earliest = picker.querySelector('[data-earliest]');
  const nextDay = picker.querySelector('[data-next-day]');
  const alternative = picker.querySelector('.alternative:not([data-earliest]):not([data-next-day])');
  const button = form.querySelector('button[type=submit]');
  let lookup;
  let options;
  let chosen = '';
  let saving = false;
  let attempt;

  if (Object.hasOwn(rooms, selectedRoom)) room.value = selectedRoom;
  const updateTotal = () => { form.querySelector('output').value = money(rooms[room.value].prices[hours.value]); };
  const updateButton = () => { button.disabled = saving || !chosen; };

  function renderSlots() {
    const current = options[room.value].filter(slot => slot.status !== 'past');
    const available = current.filter(slot => slot.status === 'free');
    if (!available.some(slot => slot.time === chosen)) chosen = '';
    grid.replaceChildren(...current.map(slot => {
      const item = document.createElement('button');
      item.type = 'button';
      item.textContent = slot.time;
      item.disabled = slot.status !== 'free';
      item.setAttribute('aria-label', slot.time + (item.disabled ? ' · Захиалгатай' : ' · Сул'));
      item.setAttribute('aria-pressed', String(slot.time === chosen));
      item.addEventListener('click', () => {
        chosen = slot.time;
        for (const other of grid.children) other.setAttribute('aria-pressed', String(other === item));
        updateButton();
      });
      return item;
    }));
    message.textContent = available.length
      ? `${available.length} сул цаг · ${hours.value} цаг тоглох боломжтой эхлэх цагууд`
      : 'Энэ өрөөнд сонгосон хугацаагаар сул цаг алга.';
    earliest.hidden = available.length === 0;
    earliest.onclick = () => {
      const first = grid.querySelector('button:not(:disabled)');
      first?.click();
      first?.focus();
    };
    nextDay.hidden = available.length > 0;
    nextDay.onclick = () => {
      const next = new Date(date.value + 'T00:00:00Z');
      next.setUTCDate(next.getUTCDate() + 1);
      date.value = next.toISOString().slice(0,10);
      form.querySelector('.save-progress').textContent = '';
      loadSlots();
    };
    const otherRoom = room.value === 'vip' ? 'standard' : 'vip';
    const otherSlot = options[otherRoom].find(slot => slot.status === 'free');
    alternative.hidden = available.length > 0 || !otherSlot;
    alternative.onclick = () => {
      room.value = otherRoom;
      chosen = otherSlot.time;
      updateTotal();
      renderSlots();
      grid.querySelector('[aria-pressed=true]')?.focus();
    };
    if (otherSlot) alternative.textContent = `${rooms[otherRoom].name} · ${otherSlot.time} · ${money(rooms[otherRoom].prices[hours.value])} →`;
    updateButton();
  }

  async function loadSlots() {
    lookup?.abort();
    lookup = new AbortController();
    const {signal} = lookup;
    chosen = '';
    button.disabled = true;
    grid.replaceChildren();
    alternative.hidden = earliest.hidden = nextDay.hidden = true;
    if (!date.value || !date.validity.valid) {
      message.textContent = 'Хүчинтэй огноо сонгоно уу.';
      return;
    }
    message.textContent = 'Сул цаг шалгаж байна…';
    try {
      const query = new URLSearchParams({date:date.value, hours:hours.value});
      const response = await fetch('/api/availability?' + query, {signal:AbortSignal.any([signal, AbortSignal.timeout(8000)])});
      const result = await response.json();
      if (signal.aborted || !form.isConnected) return;
      if (!response.ok) throw new Error(result.error);
      options = result.slots;
      renderSlots();
    } catch {
      if (signal.aborted || !form.isConnected) return;
      chosen = '';
      updateButton();
      message.textContent = 'Сул цаг шалгаж чадсангүй.';
      alternative.textContent = 'Дахин шалгах';
      alternative.onclick = () => loadSlots();
      alternative.hidden = false;
    }
  }

  for (const field of [room, hours, date]) field.addEventListener('change', () => {
    form.querySelector('.status').textContent = '';
    form.querySelector('.save-progress').textContent = '';
    updateTotal();
    loadSlots();
  });
  updateTotal();
  loadSlots();
  if (latest) screen.append(receipt(latest));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled || !chosen) return;
    const status = form.querySelector('.status');
    const progress = form.querySelector('.save-progress');
    const body = Object.fromEntries(new FormData(form));
    body.hours = Number(body.hours);
    body.time = chosen;
    const signature = JSON.stringify(body);
    if (attempt?.signature !== signature) attempt = {signature, id:newRequestId()};
    body.requestId = attempt.id;
    saving = true;
    for (const control of [room, hours, date, picker]) control.disabled = true;
    updateButton();
    status.textContent = '';
    progress.textContent = 'SQLite санд хадгалж байна…';
    try {
      const response = await fetch('/api/bookings', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body), signal:AbortSignal.timeout(10000)
      });
      const result = await response.json();
      if (!response.ok) {
        status.textContent = result.error;
        if (response.status === 409) void loadSlots();
        return;
      }
      if (typeof result.id !== 'string' || !Object.hasOwn(rooms, result.room)) throw new Error('Invalid receipt');
      latest = result;
      if (!form.isConnected) return;
      screen.querySelector(':scope > .booking-history')?.remove();
      const box = receipt(result);
      screen.append(box);
      box.scrollIntoView({block:'nearest'});
      void loadSlots();
    } catch (error) {
      status.textContent = error.name === 'TimeoutError'
        ? 'Сервер хугацаандаа хариу өгсөнгүй. Ижил мэдээллээр дахин дарахад давхар захиалга үүсэхгүй.'
        : 'Серверийн хариуг авч чадсангүй. Терминалаа шалгаад дахин оролдоно уу.';
    } finally {
      progress.textContent = '';
      saving = false;
      for (const control of [room, hours, date, picker]) control.disabled = false;
      updateButton();
    }
  });
}

function bindLookup() {
  const form = screen.querySelector('#lookup-form');
  const result = screen.querySelector('#lookup-result');
  const message = form.querySelector('.status');
  const button = form.querySelector('button');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    result.replaceChildren();
    message.textContent = '';
    button.disabled = true;
    const fields = Object.fromEntries(new FormData(form));
    fields.id = fields.id.trim();
    try {
      const response = await fetch('/api/bookings/lookup', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(fields), signal:AbortSignal.timeout(8000)
      });
      const booking = await response.json();
      if (!response.ok) {
        message.textContent = booking.error;
        return;
      }
      result.append(receipt(booking, 'Захиалгын мэдээлэл'));
      message.textContent = 'Захиалга олдлоо.';
    } catch {
      message.textContent = 'Сервертэй холбогдож чадсангүй.';
    } finally {
      button.disabled = false;
    }
  });
}

function render() {
  const [requested, selectedRoom] = location.hash.slice(1).split('/');
  const page = Object.hasOwn(routes, requested) ? requested : 'home';
  screen.innerHTML = {home, rooms:tariffs, book:booking, club}[page]();
  tabs.innerHTML = Object.entries(routes).map(([id, {label,icon}]) =>
    `<a href="#${id}"${id === page ? ' aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${label}</span></a>`).join('');
  if (page === 'book') {
    bindBooking(selectedRoom);
    bindLookup();
  }
  window.scrollTo(0,0);
}

window.addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(console.warn);
