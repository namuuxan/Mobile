import assert from 'node:assert/strict';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {createApp} from '../server.js';
import {calendarEvent, shareText} from '../public/booking-tools.js';

async function start(path) {
  const server = createApp(path);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => server.close(resolve))
  };
}

const base = {name:'Бат', phone:'99112233', room:'vip', date:'2090-12-05', time:'14:00', hours:2};
const book = (app, fields) => fetch(app.url + '/api/bookings', {
  method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...base,...fields})
});

test('persists bookings across restarts and permits adjacent times and other rooms', async () => {
  const directory = mkdtempSync(join(tmpdir(),'epool-'));
  const path = join(directory,'bookings.sqlite');
  let app = await start(path);
  try {
    const response = await book(app, {price:1});
    assert.equal(response.status,201);
    const booking = await response.json();
    assert.equal(booking.price,70000);
    assert.match(booking.id,/^[a-f0-9-]{36}$/);
    assert.equal(booking.phone,undefined);
    await app.close();
    app = await start(path);
    assert.equal((await book(app,{time:'15:00'})).status,409);
    assert.equal((await book(app,{time:'16:00'})).status,201);
    assert.equal((await book(app,{room:'standard'})).status,201);
  } finally {
    await app.close();
    rmSync(directory,{recursive:true,force:true});
  }
});

test('rejects invalid dates, times, room, hours, phone and past bookings', async () => {
  const app = await start(':memory:');
  try {
    for (const change of [{date:'2090-02-30'},{date:'2000-01-01'},{time:'24:00'},
      {room:'constructor'},{hours:3},{phone:'wrong'},{name:'  '}]) {
      assert.equal((await book(app,change)).status,400,JSON.stringify(change));
    }
  } finally {
    await app.close();
  }
});

test('accepts one of two concurrent requests for the same room and time', async () => {
  const app = await start(':memory:');
  try {
    const responses = await Promise.all([book(app,{}),book(app,{})]);
    assert.deepEqual(responses.map(response => response.status).sort(),[201,409]);
  } finally {
    await app.close();
  }
});

test('serves the four-screen design and all offline assets', async () => {
  const app = await start(':memory:');
  try {
    const home = await fetch(app.url + '/');
    assert.equal(home.status,200);
    assert.match(await home.text(),/id="screen"/);
    const design = await fetch(app.url + '/design.html');
    assert.equal(design.status,200);
    assert.equal((await design.text()).match(/<iframe /g).length,4);
    const manifest = await (await fetch(app.url + '/app.webmanifest')).json();
    assert.equal(manifest.display,'standalone');
    const worker = await (await fetch(app.url + '/sw.js')).text();
    const assets = JSON.parse(worker.match(/const SHELL = (\[.*?\]);/)[1].replaceAll("'",'"'));
    for (const path of assets) {
      const response = await fetch(app.url + path);
      assert.equal(response.status,200,path);
      assert.ok((await response.arrayBuffer()).byteLength > 0,path);
    }
  } finally {
    await app.close();
  }
});

test('offers start times only when the full duration fits, including across midnight', async () => {
  const app = await start(':memory:');
  try {
    assert.equal((await book(app,{date:'2090-12-04',time:'23:30',hours:2})).status,201);
    assert.equal((await book(app,{time:'13:30',hours:1})).status,201);
    const list = await fetch(app.url + '/api/availability?date=2090-12-05&hours=2');
    assert.equal(list.status,200);
    assert.equal(list.headers.get('cache-control'),'no-store');
    const {slots} = await list.json();
    const status = (room, time) => slots[room].find(slot => slot.time === time).status;
    assert.equal(status('vip','00:00'),'busy');
    assert.equal(status('vip','01:30'),'free');
    assert.equal(status('vip','11:30'),'free');
    assert.equal(status('vip','12:00'),'busy');
    assert.equal(status('vip','14:30'),'free');
    assert.equal(status('standard','12:00'),'free');
    assert.deepEqual(Object.keys(slots.vip[0]), ['time','status']);
    assert.equal((await fetch(app.url + '/api/availability?date=2090-02-30&hours=2')).status,400);
    assert.equal((await fetch(app.url + '/api/availability?date=2090-12-05&hours=3')).status,400);
  } finally {
    await app.close();
  }
});

test('serves the interactive mobile preview and viewport controls', async () => {
  const app = await start(':memory:');
  try {
    const response = await fetch(app.url + '/mobile-preview.html');
    assert.equal(response.status,200);
    const preview = await response.text();
    assert.match(preview,/<iframe src="\/#home"/);
    for (const size of [360,390,430]) assert.match(preview,new RegExp(size + ' px'));
    assert.equal((await fetch(app.url + '/mobile-preview.js')).status,200);
  } finally {
    await app.close();
  }
});

test('retrieves an existing booking only when its code and phone match', async () => {
  const app = await start(':memory:');
  try {
    const booking = await (await book(app, {time:'23:30', hours:4})).json();
    const lookup = (id, phone) => fetch(app.url + '/api/bookings/lookup', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id, phone})
    });
    assert.equal((await lookup(booking.id, '99887766')).status,404);
    assert.equal((await lookup('invalid', base.phone)).status,400);
    const response = await lookup(booking.id.toUpperCase(), base.phone);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.deepEqual(await response.json(),booking);
  } finally {
    await app.close();
  }
});

test('generates a timezone-correct calendar entry and contact-free share text', () => {
  const booking = {...base, id:'3da53846-8e82-11ee-b9d1-0242ac120002', time:'01:30', price:70000};
  const calendar = calendarEvent(booking, new Date('2090-12-04T12:00:00Z'));
  assert.match(calendar,/DTSTART:20901204T173000Z\r\nDTEND:20901204T193000Z/);
  assert.match(calendar,/TRIGGER:-PT30M/);
  const share = shareText(booking, 3);
  assert.match(share,/23,333₮/);
  assert.match(share,/01:30/);
  for (const privateField of [booking.name, booking.phone]) {
    assert.ok(!calendar.includes(privateField));
    assert.ok(!share.includes(privateField));
  }
  assert.ok(!share.includes(booking.id));
});

test('writes to the SQLite file and a retry after restart returns the same receipt', async () => {
  const directory = mkdtempSync(join(tmpdir(),'epool-retry-'));
  const path = join(directory,'bookings.sqlite');
  const requestId = '6988a9c2-618e-4ae4-9359-5c92b40695bf';
  let app = await start(path);
  try {
    const response = await book(app,{requestId});
    assert.equal(response.status,201);
    const receipt = await response.json();
    const viewer = new DatabaseSync(path,{readOnly:true});
    try {
      const row = viewer.prepare('SELECT id, name, phone, price FROM bookings').get();
      assert.deepEqual({...row},{id:requestId,name:base.name,phone:base.phone,price:70000});
    } finally {
      viewer.close();
    }
    await app.close();
    app = await start(path);
    const retry = await book(app,{requestId});
    assert.equal(retry.status,200);
    assert.deepEqual(await retry.json(),receipt);
    assert.equal((await book(app,{requestId,time:'18:00'})).status,409);
    const check = new DatabaseSync(path,{readOnly:true});
    try {
      assert.equal(check.prepare('SELECT count(*) AS count FROM bookings').get().count,1);
    } finally {
      check.close();
    }
  } finally {
    await app.close();
    rmSync(directory,{recursive:true,force:true});
  }
});

test('returns a clear response when SQLite is locked and saves after release', async () => {
  const directory = mkdtempSync(join(tmpdir(),'epool-lock-'));
  const path = join(directory,'bookings.sqlite');
  const app = await start(path);
  const editor = new DatabaseSync(path);
  try {
    editor.exec('BEGIN IMMEDIATE');
    const response = await book(app,{});
    assert.equal(response.status,503);
    assert.match((await response.json()).error,/SQLite.*түгжээтэй/);
    editor.exec('ROLLBACK');
    assert.equal((await book(app,{})).status,201);
  } finally {
    editor.close();
    await app.close();
    rmSync(directory,{recursive:true,force:true});
  }
});
