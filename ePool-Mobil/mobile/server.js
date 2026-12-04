import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {resolve, extname, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {rooms} from './public/catalog.js';

const root = fileURLToPath(new URL('./public/', import.meta.url));
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json'};

function dayStart(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const start = Date.parse(date + 'T00:00:00+08:00');
  return Number.isFinite(start) && new Date(start + 28800000).toISOString().slice(0,10) === date ? start : NaN;
}

export function createApp(databasePath) {
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), {recursive:true});
  const db = new DatabaseSync(databasePath);
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, room TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      starts INTEGER NOT NULL, ends INTEGER NOT NULL, price INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bookings_room_time ON bookings(room, starts, ends);`);
  const overlap = db.prepare('SELECT 1 FROM bookings WHERE room = ? AND starts < ? AND ends > ? LIMIT 1');
  const dailyBookings = db.prepare('SELECT room, starts, ends FROM bookings WHERE starts < ? AND ends > ?');
  const findBooking = db.prepare('SELECT id, room, starts, ends, price FROM bookings WHERE id = ? AND phone = ?');
  const findRequest = db.prepare('SELECT room, name, phone, starts, ends, price FROM bookings WHERE id = ?');
  const insert = db.prepare('INSERT INTO bookings VALUES (?, ?, ?, ?, ?, ?, ?)');

  const server = createServer(async (req, res) => {
    const json = (status, body) => res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(body));
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/availability' && req.method === 'GET') {
        const date = url.searchParams.get('date');
        const hours = Number(url.searchParams.get('hours'));
        const start = dayStart(date);
        if (!Number.isFinite(start) || ![1,2,4].includes(hours)) {
          return json(400, {error:'Огноо болон үргэлжлэх хугацаагаа шалгана уу.'});
        }
        const duration = hours * 3600000;
        const busy = dailyBookings.all(start + 86400000 + duration, start);
        const now = Date.now();
        const slots = Object.fromEntries(Object.keys(rooms).map(room => [
          room,
          Array.from({length:48}, (_, index) => {
            const begins = start + index * 1800000;
            const time = String(Math.floor(index / 2)).padStart(2, '0') + (index % 2 ? ':30' : ':00');
            const conflict = busy.some(item => item.room === room && item.starts < begins + duration && item.ends > begins);
            return {time, status: begins <= now ? 'past' : conflict ? 'busy' : 'free'};
          })
        ]));
        return json(200, {date, hours, slots});
      }
      if (['/api/bookings', '/api/bookings/lookup'].includes(url.pathname) && req.method === 'POST') {
        req.setEncoding('utf8');
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (Buffer.byteLength(raw) > 4096) {
            json(413, {error:'Мэдээлэл хэт урт байна.'});
            return;
          }
        }
        let body;
        try { body = JSON.parse(raw); } catch { return json(400, {error:'Мэдээллийн формат буруу байна.'}); }
        if (url.pathname === '/api/bookings/lookup') {
          const {id, phone} = body ?? {};
          if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
              typeof phone !== 'string' || !/^\d{8}$/.test(phone)) {
            return json(400, {error:'Захиалгын дугаар болон 8 оронтой утсаа шалгана уу.'});
          }
          const booking = findBooking.get(id.toLowerCase(), phone);
          if (!booking) return json(404, {error:'Энэ дугаар, утсанд тохирох захиалга олдсонгүй.'});
          const local = new Date(booking.starts + 28800000).toISOString();
          return json(200, {
            id:booking.id, room:booking.room, date:local.slice(0,10), time:local.slice(11,16),
            hours:(booking.ends - booking.starts) / 3600000, price:booking.price
          });
        }
        const {room, name, phone, date, time, hours, requestId} = body ?? {};
        if ((requestId !== undefined && (typeof requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId))) ||
            typeof room !== 'string' || !Object.hasOwn(rooms, room) || ![1,2,4].includes(hours) ||
            typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80 ||
            typeof phone !== 'string' || !/^\d{8}$/.test(phone) ||
            typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
          return json(400, {error:'Талбаруудаа шалгана уу. Утас 8 оронтой байна.'});
        }
        const starts = Date.parse(date + 'T' + time + ':00+08:00');
        const ends = starts + hours * 3600000;
        if (!Number.isFinite(dayStart(date))) {
          return json(400, {error:'Ирээдүйн огноо, цаг сонгоно уу.'});
        }
        const id = requestId ?? randomUUID();
        const price = rooms[room].prices[hours];
        db.exec('BEGIN IMMEDIATE');
        try {
          const previous = requestId && findRequest.get(id);
          if (previous) {
            db.exec('ROLLBACK');
            if (previous.room !== room || previous.name !== name.trim() || previous.phone !== phone ||
                previous.starts !== starts || previous.ends !== ends) {
              return json(409, {error:'Хүсэлтийн мэдээлэл өөрчлөгдсөн байна. Цагаа дахин сонгоно уу.'});
            }
            return json(200, {id, room, date, time, hours, price:previous.price});
          }
          if (starts <= Date.now()) {
            db.exec('ROLLBACK');
            return json(400, {error:'Ирээдүйн огноо, цаг сонгоно уу.'});
          }
          if (overlap.get(room, ends, starts)) {
            db.exec('ROLLBACK');
            return json(409, {error:'Энэ өрөө сонгосон хугацаанд захиалгатай байна. Өөр цаг сонгоно уу.'});
          }
          insert.run(id, room, name.trim(), phone, starts, ends, price);
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return json(201, {id, room, date, time, hours, price});
      }
      if (req.method !== 'GET' || url.pathname.startsWith('/api/')) return json(404, {error:'Хуудас олдсонгүй.'});
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
      const path = resolve(root, '.' + pathname);
      const type = types[extname(path)];
      if (!path.startsWith(root) || !type) return json(404, {error:'Хуудас олдсонгүй.'});
      let data;
      try { data = readFileSync(path); } catch (error) {
        if (error.code === 'ENOENT') return json(404, {error:'Хуудас олдсонгүй.'});
        throw error;
      }
      res.writeHead(200, {'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}).end(data);
    } catch (error) {
      console.error(error);
      if (res.headersSent || res.destroyed) return;
      if ([5, 6].includes(error.errcode & 255)) {
        return json(503, {error:'SQLite сан одоогоор түгжээтэй байна. SQLite засварын цонхоо хаагаад дахин хадгална уу.'});
      }
      json(500, {error:'Серверийн алдаа гарлаа. Терминалын алдааг шалгаад дахин оролдоно уу.'});
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const databasePath = resolve(process.env.EPOOL_DB ?? fileURLToPath(new URL('./data/epool.sqlite', import.meta.url)));
  createApp(databasePath)
    .listen(port, '0.0.0.0', () => {
      console.log('SQLite · ' + databasePath);
      console.log('ePool · http://localhost:' + port);
      console.log('Lirobi Mobile Preview: Show → http://localhost:' + port + '/');
    });
}
