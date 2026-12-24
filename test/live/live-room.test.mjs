// RoomCore against fakes: a database built from migrations/, storage on
// node:sqlite, sockets that record what they were sent, and a hand-moved
// clock with one alarm.
//
//   npm ci --prefix collab && node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { awarenessProtocol, Y } from '../../collab/src/deps.js';
import { decodePresence } from '../../collab/src/presence.js';
import { CLOSE, encodeSyncStep1, encodeUpdate, PROTOCOL_VERSION } from '../../collab/src/protocol.js';
import {
  EMPTY_AFTER_MS, MAX_BACKOFF_MS, MAX_BODY_LENGTH, MAX_MESSAGE_BYTES, MAX_SOCKETS, MAX_SOCKETS_PER_USER, RATE_LIMIT,
  RECHECK_MS, RoomCore, SNAPSHOT_MS, WRITE_BACK_MS,
} from '../../collab/src/room-core.js';
import liveCore from '../../live-core.js';
import { createFakeD1 } from '../support/fake-d1.mjs';
import { FakeSocket, TestClient, createRoomHost } from '../support/fake-room-host.mjs';

const PAGE = 'page-1';
const ANN = { userId: 'ann', email: 'ann@example.com', name: 'Ann', colour: 'hsl(1 65% 42%)' };
const BO = { userId: 'bo', email: 'bo@example.com', name: 'Bo', colour: 'hsl(2 65% 42%)' };
const SESSIONS = { ann: 'session-ann', bo: 'session-bo' };

let db;
let host;
let room;

async function exec(sql, ...params) {
  await db.prepare(sql).bind(...params).run();
}

async function readStored() {
  return db.prepare('SELECT body, title, revision FROM lyrics WHERE id = ?').bind(PAGE).first();
}

async function connect(identity, { protocol = PROTOCOL_VERSION, epoch = null } = {}) {
  const socket = new FakeSocket();
  host.open.push(socket);
  const sessionId = SESSIONS[identity.userId] ?? SESSIONS.bo;
  await room.join(socket, { identity, sessionId, protocol, epoch });
  const client = new TestClient(room, socket);
  // As the browser does on open: tell the room what it has, get the rest.
  if (!socket.closed) client.askForEverything();
  await client.sync();
  return client;
}

beforeEach(async () => {
  db = createFakeD1();
  for (const person of [ANN, BO]) {
    await exec('INSERT INTO users (id, email, email_normalized, name, created_at) VALUES (?, ?, ?, ?, 1)',
      person.userId, person.email, person.email, person.name);
    await exec('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, 1)',
      SESSIONS[person.userId], person.userId, 9e15);
  }
  await exec('INSERT INTO lyrics (id, user_id, title, body, revision, updated_at, created_at) ' +
    "VALUES (?, 'ann', 'Song', 'hello', 0, 1, 1)", PAGE);
  await exec('INSERT INTO lyric_shares (lyric_id, email_normalized, email, user_id, had_account, emailed, ' +
    "created_at) VALUES (?, 'bo@example.com', 'bo@example.com', 'bo', 1, 0, 1)", PAGE);
  host = createRoomHost({ db, lyricId: PAGE });
  room = new RoomCore(host);
});

async function readLiveSessions() {
  const { results } = await db.prepare("SELECT user_id FROM logs WHERE event = 'live_session'").all();
  return results.map(row => row.user_id);
}

describe('joining', () => {
  it('logs a live session for whoever joins second, and nobody else', async () => {
    await connect(ANN);
    assert.deepEqual(await readLiveSessions(), []);
    await connect(BO);
    assert.deepEqual(await readLiveSessions(), ['bo']);
  });

  it('does not log a second tab of the same person', async () => {
    await connect(ANN);
    await connect(ANN);
    assert.deepEqual(await readLiveSessions(), []);
  });

  it('still lets the person join when the log write fails', async () => {
    host.recordEvent = async () => {
      throw new Error('db down');
    };
    await connect(ANN);
    const bo = await connect(BO);
    assert.equal(bo.text, 'hello');
    assert.ok(host.logs.some(entry => entry.event === 'record_failed'));
  });

  it('greets with an epoch, the page and a saved snapshot', async () => {
    const ann = await connect(ANN);
    assert.match(ann.hello.epoch, /^[0-9a-f-]{36}$/);
    assert.equal(ann.hello.oldEpochSnapshot, null);
    assert.equal(ann.text, 'hello');
    assert.equal(ann.title, 'Song');
    assert.ok(ann.persisted);
  });

  it('seeds the page once, so a second person joins the same history', async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    assert.equal(bo.hello.epoch, ann.hello.epoch);
    assert.equal(bo.text, 'hello');
    assert.ok(host.storage.loadState().snapshot);
  });

  it('refuses an old protocol with 4001', async () => {
    const socket = new FakeSocket();
    host.open.push(socket);
    await room.join(socket, { identity: ANN, sessionId: SESSIONS.ann, protocol: 0, epoch: null });
    assert.equal(socket.closed.code, CLOSE.OLD_PROTOCOL);
  });

  it('ignores what a refused socket sends afterwards', async () => {
    const socket = new FakeSocket();
    host.open.push(socket);
    await room.join(socket, { identity: ANN, sessionId: SESSIONS.ann, protocol: 0, epoch: null });
    await room.message(socket, encodeSyncStep1(new Y.Doc()));
    assert.deepEqual(socket.sent, []);
  });

  it(`refuses a socket past ${MAX_SOCKETS_PER_USER} for one person with 4008`, async () => {
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) await connect(ANN);
    const extra = await connect(ANN);
    assert.equal(extra.socket.closed.code, CLOSE.TOO_MANY_TABS);
  });

  it(`refuses a socket past ${MAX_SOCKETS} in one room with 4007`, async () => {
    for (let i = 0; i < MAX_SOCKETS; i += 1) {
      await connect({ ...BO, userId: `bo-${i}` });
    }
    const extra = await connect(ANN);
    assert.equal(extra.socket.closed.code, CLOSE.ROOM_FULL);
  });
});

describe('relaying', () => {
  it("sends one person's typing to the other, not back to them", async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    const sentToAnn = ann.socket.sent.length;
    ann.type(5, ' world');
    await ann.sync();
    await bo.sync();
    assert.equal(bo.text, 'hello world');
    assert.equal(ann.socket.sent.length, sentToAnn);
  });

  it('closes a socket that sends more than 4 MB with 4002', async () => {
    const ann = await connect(ANN);
    await room.message(ann.socket, new Uint8Array(MAX_MESSAGE_BYTES + 1));
    assert.equal(ann.socket.closed.code, CLOSE.TOO_LARGE);
  });

  it('closes a socket whose update could pass the length cap with 4002', async () => {
    const ann = await connect(ANN);
    const big = new Y.Doc();
    big.getText('body').insert(0, 'x'.repeat(500_000));
    await room.message(ann.socket, encodeUpdate(Y.encodeStateAsUpdate(big)));
    assert.equal(ann.socket.closed.code, CLOSE.TOO_LARGE);
  });

  async function fillPage() {
    await exec('UPDATE lyrics SET body = ? WHERE id = ?', 'x'.repeat(MAX_BODY_LENGTH), PAGE);
    return connect(ANN);
  }

  it('lets someone delete from a full page', async () => {
    const ann = await fillPage();
    assert.equal(ann.socket.closed, null);
    ann.doc.getText('body').delete(0, 100);
    await ann.sync();
    assert.equal(ann.socket.closed, null);
    await room.leave(ann.socket);
    const again = await connect(ANN);
    assert.equal(again.socket.closed, null);
    assert.equal(again.text.length, MAX_BODY_LENGTH - 100);
  });

  it('refuses typing into a full page with 4002', async () => {
    const ann = await fillPage();
    ann.type(0, 'y');
    await ann.sync();
    assert.equal(ann.socket.closed.code, CLOSE.TOO_LARGE);
    assert.equal((await connect(ANN)).text.length, MAX_BODY_LENGTH);
  });

  it('closes a socket that sends an unreadable update with 4009', async () => {
    const ann = await connect(ANN);
    await room.message(ann.socket, encodeUpdate(new Uint8Array([200, 200, 200])));
    assert.equal(ann.socket.closed.code, CLOSE.BAD_MESSAGE);
  });

  it(`closes a socket that sends more than ${RATE_LIMIT} messages in 10 s with 4003`, async () => {
    const ann = await connect(ANN);
    for (let i = 0; i <= RATE_LIMIT; i += 1) await room.message(ann.socket, new Uint8Array([9]));
    assert.equal(ann.socket.closed.code, CLOSE.TOO_FAST);
  });
});

describe('presence', () => {
  function presenceOf(name) {
    const awareness = new awarenessProtocol.Awareness(new Y.Doc());
    awareness.setLocalState({ user: { name, colour: 'red' }, cursor: 4 });
    const update = awarenessProtocol.encodeAwarenessUpdate(awareness, [awareness.clientID]);
    awareness.destroy();
    return update;
  }

  it("relays presence stamped with the sender's own name, colour and slot", async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    ann.sendPresence(presenceOf('Mallory'));
    await ann.sync();
    await bo.sync();
    const [entry] = decodePresence(bo.presence.at(-1));
    assert.deepEqual(entry.state.user, { name: 'Ann', colour: ANN.colour, slot: 0 });
    assert.equal(entry.state.cursor, 4);
  });

  it('gives a newcomer the presence of everyone already there', async () => {
    const ann = await connect(ANN);
    ann.sendPresence(presenceOf('Ann'));
    await ann.sync();
    const bo = await connect(BO);
    assert.equal(decodePresence(bo.presence[0])[0].state.user.name, 'Ann');
  });

  it('gives people different colours, even after someone was taken off the page', async () => {
    const share = (email, at) => exec('INSERT INTO lyric_shares (lyric_id, email_normalized, email, had_account, ' +
      'emailed, created_at) VALUES (?, ?, ?, 1, 0, ?)', PAGE, email, email, at);
    const person = name => ({ userId: name, email: `${name}@example.com`, name, colour: ANN.colour });
    const slotOf = client => client.socket.attachment.slot;
    await share('cy@example.com', 2);
    const [ann, cy] = [await connect(ANN), await connect(person('cy'))];
    assert.deepEqual([slotOf(ann), slotOf(cy)], [0, 2]);
    await exec("DELETE FROM lyric_shares WHERE email_normalized = 'bo@example.com'");
    await share('dee@example.com', 3);
    const dee = await connect(person('dee'));
    assert.equal(slotOf(dee), 1);
    assert.equal(slotOf(await connect(person('cy'))), 2);
  });

  it('still lets someone in when their colour cannot be read', async () => {
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      if (sql.includes('is_guest')) throw new Error('D1 down');
      return prepare(sql);
    };
    const ann = await connect(ANN);
    assert.equal(ann.socket.closed, null);
    assert.equal(ann.text, 'hello');
    assert.equal(ann.socket.attachment.slot, 0);
  });
});

async function runAlarm(at) {
  host.clock = at;
  host.alarmAt = null;
  await room.alarm();
}

// Fires every alarm due by `until`, in order, as the platform would.
async function runDueAlarms(until) {
  for (let fired = 0; host.alarmAt !== null && host.alarmAt <= until; fired += 1) {
    if (fired > 20) throw new Error('alarms never settle');
    await runAlarm(host.alarmAt);
  }
}

function failD1Writes() {
  const prepare = db.prepare.bind(db);
  db.prepare = sql => (sql.includes('UPDATE lyrics')
    ? { bind: () => ({ first: async () => { throw new Error('D1 down'); } }) }
    : prepare(sql));
  return () => { db.prepare = prepare; };
}

describe('saving', () => {
  it('saves a snapshot after an edit and tells everyone it covers the edit', async () => {
    const ann = await connect(ANN);
    let edit = null;
    ann.doc.once('update', update => { edit = update; });
    ann.type(5, '!');
    await ann.sync();
    assert.equal(liveCore.isUpdateSaved(Y, edit, ann.persisted), false);
    assert.ok(host.alarmAt !== null && host.alarmAt <= host.clock + SNAPSHOT_MS);
    await runDueAlarms(host.clock + SNAPSHOT_MS);
    await ann.sync();
    assert.equal(liveCore.isUpdateSaved(Y, edit, ann.persisted), true);
  });

  it('writes the text and a live rename back to D1', async () => {
    const ann = await connect(ANN);
    ann.type(5, ' world');
    ann.doc.getMap('meta').set('title', 'Rain Song');
    await ann.sync();
    await runDueAlarms(host.clock + WRITE_BACK_MS);
    assert.deepEqual(await readStored(), { body: 'hello world', title: 'Rain Song', revision: 1 });
  });

  it('moves the one alarm only ever earlier', async () => {
    const ann = await connect(ANN);
    for (const letter of 'abcde') {
      ann.type(0, letter);
      await ann.sync();
    }
    assert.equal(host.alarmSets, 1);
  });

  it('merges a save made outside the room, keeping both sides', async () => {
    const ann = await connect(ANN);
    ann.type(0, 'oh ');
    await ann.sync();
    await exec("UPDATE lyrics SET body = 'hello there', revision = revision + 1 WHERE id = ?", PAGE);
    await runDueAlarms(host.clock + WRITE_BACK_MS);
    await ann.sync();
    assert.equal(ann.text, 'oh hello there');
    assert.equal((await readStored()).body, 'oh hello there');
  });

  it('takes a rename made outside the room when the room did not rename', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    await exec("UPDATE lyrics SET title = 'Outside' WHERE id = ?", PAGE);
    await runDueAlarms(host.clock + WRITE_BACK_MS);
    await ann.sync();
    assert.equal(ann.title, 'Outside');
    assert.equal((await readStored()).title, 'Outside');
  });

  it("keeps the room's rename over an older one made outside", async () => {
    const ann = await connect(ANN);
    ann.doc.getMap('meta').set('title', 'Inside');
    await ann.sync();
    await exec("UPDATE lyrics SET title = 'Outside' WHERE id = ?", PAGE);
    await runDueAlarms(host.clock + WRITE_BACK_MS);
    assert.equal((await readStored()).title, 'Inside');
  });

  it('merges an outside save it finds when it loads', async () => {
    await connect(ANN);
    await exec("UPDATE lyrics SET body = 'hello again', revision = revision + 1 WHERE id = ?", PAGE);
    room = new RoomCore(host);
    const bo = await connect(BO);
    assert.equal(bo.text, 'hello again');
  });

  it('closes everyone with 4005 and clears its storage when the page is gone', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    await exec('DELETE FROM lyric_shares WHERE lyric_id = ?', PAGE);
    await exec('DELETE FROM lyrics WHERE id = ?', PAGE);
    await runDueAlarms(host.clock + WRITE_BACK_MS);
    assert.equal(ann.socket.closed.code, CLOSE.PAGE_DELETED);
    assert.equal(host.storage.loadPageId(), null);
  });

  it('backs off and retries when D1 fails, keeping the edit', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    const restore = failD1Writes();
    await runDueAlarms(host.clock + WRITE_BACK_MS);
    assert.equal((await readStored()).body, 'hello');
    assert.ok(host.alarmAt !== null, 'a retry is scheduled');
    restore();
    await runDueAlarms(host.clock + MAX_BACKOFF_MS);
    assert.equal((await readStored()).body, 'hello!');
  });
});

describe('leaving and emptying', () => {
  it('writes back at once when the last person leaves', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    await room.leave(ann.socket);
    assert.equal((await readStored()).body, 'hello!');
    assert.equal(host.storage.loadState().meta.emptySince, host.clock);
  });

  it('tells the others when someone leaves, once, even if leaving runs twice', async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    const awareness = new awarenessProtocol.Awareness(new Y.Doc());
    awareness.setLocalState({ cursor: 1 });
    ann.sendPresence(awarenessProtocol.encodeAwarenessUpdate(awareness, [awareness.clientID]));
    awareness.destroy();
    await ann.sync();
    await room.leave(ann.socket);
    await room.leave(ann.socket);
    await bo.sync();
    const leaves = bo.presence.filter(update => decodePresence(update)[0].state === null);
    assert.equal(leaves.length, 1);
  });

  it("empties 10 minutes later, keeping only the epoch's final snapshot", async () => {
    const ann = await connect(ANN);
    await room.leave(ann.socket);
    await runAlarm(host.clock + EMPTY_AFTER_MS);
    assert.equal(host.storage.loadState().snapshot, null);
    assert.ok(host.storage.loadEpochSnapshot(ann.hello.epoch));
  });

  it('does not empty if someone came back within the 10 minutes', async () => {
    const ann = await connect(ANN);
    await room.leave(ann.socket);
    const emptyAt = host.alarmAt;
    await connect(BO);
    await runAlarm(emptyAt);
    assert.ok(host.storage.loadState().snapshot);
  });

  it('does not empty while D1 lacks the text', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    const restore = failD1Writes();
    await room.leave(ann.socket);
    await runAlarm(host.clock + EMPTY_AFTER_MS);
    assert.ok(host.storage.loadState().snapshot);
    restore();
  });

  it("starts a new epoch after emptying, and hands back the old one's snapshot", async () => {
    const ann = await connect(ANN);
    const oldEpoch = ann.hello.epoch;
    await room.leave(ann.socket);
    await runAlarm(host.clock + EMPTY_AFTER_MS);
    const back = await connect(ANN, { epoch: oldEpoch });
    assert.notEqual(back.hello.epoch, oldEpoch);
    assert.deepEqual(back.hello.oldEpochSnapshot, host.storage.loadEpochSnapshot(oldEpoch));
  });
});

describe('access', () => {
  it('closes a signed-out socket with 4006 before applying its next message', async () => {
    const bo = await connect(BO);
    await exec('DELETE FROM sessions WHERE id = ?', SESSIONS.bo);
    host.clock += RECHECK_MS;
    bo.type(0, 'sneaky ');
    await bo.sync();
    assert.equal(bo.socket.closed.code, CLOSE.SIGNED_OUT);
    assert.equal(room.text(), 'hello');
  });

  it('closes a socket whose share was removed with 4004 on the re-check', async () => {
    const bo = await connect(BO);
    await exec('DELETE FROM lyric_shares WHERE lyric_id = ?', PAGE);
    host.clock += RECHECK_MS;
    bo.type(0, 'x');
    await bo.sync();
    assert.equal(bo.socket.closed.code, CLOSE.UNSHARED);
  });

  it("evicts one person's sockets with 4004 and leaves the rest", async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    await room.evict(BO.email);
    assert.equal(bo.socket.closed.code, CLOSE.UNSHARED);
    assert.equal(ann.socket.closed, null);
  });

  it('closes the room with 4005 and deletes its storage', async () => {
    const ann = await connect(ANN);
    await room.leave(ann.socket);
    await runAlarm(host.clock + EMPTY_AFTER_MS);
    const bo = await connect(BO);
    await room.closeRoom();
    assert.equal(bo.socket.closed.code, CLOSE.PAGE_DELETED);
    assert.equal(host.storage.loadEpochSnapshot(ann.hello.epoch), null);
    assert.equal(host.alarmAt, null);
  });

  it('evicts on an idle room without reading D1', async () => {
    db.prepare = () => { throw new Error('D1 should not be read'); };
    await room.evict(BO.email);
  });
});

describe('waking', () => {
  it('asks open sockets for what it lost since the last snapshot', async () => {
    const ann = await connect(ANN);
    ann.type(5, ' world');
    await ann.sync();
    room = new RoomCore(host);
    ann.room = room;
    await runAlarm(host.clock + 1);
    await ann.sync();
    assert.equal(room.text(), 'hello world');
  });
});

describe('review fixes', () => {
  it('does not merge its own write back in when D1 took it but the answer was lost', async () => {
    const ann = await connect(ANN);
    ann.type(5, ' world');
    await ann.sync();
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = prepare(sql);
      if (!sql.includes('UPDATE lyrics')) return statement;
      return { bind: (...args) => ({ first: async () => { await statement.bind(...args).first(); throw new Error('answer lost'); } }) };
    };
    await runAlarm(host.clock);
    db.prepare = prepare;
    await runDueAlarms(host.clock + MAX_BACKOFF_MS);
    await ann.sync();
    assert.equal(ann.text, 'hello world');
    assert.equal((await readStored()).body, 'hello world');
  });

  it('runs one write-back at a time, even when two are asked for at once', async () => {
    const ann = await connect(ANN);
    ann.type(5, ' world');
    await ann.sync();
    await Promise.all([room.writeBack(), room.writeBack()]);
    await ann.sync();
    assert.equal(ann.text, 'hello world');
    assert.deepEqual(await readStored(), { body: 'hello world', title: 'Song', revision: 1 });
  });

  it('never lets D1 get ahead of the snapshot, so a restart cannot write older text back', async () => {
    const ann = await connect(ANN);
    ann.type(5, ' my new line');
    await ann.sync();
    await runAlarm(host.clock);
    assert.equal((await readStored()).body, 'hello my new line');
    host.open = [];
    room = new RoomCore(host);
    await runAlarm(host.clock + 1);
    await room.ensureLoaded();
    await room.alarm();
    assert.equal((await readStored()).body, 'hello my new line');
  });

  it('applies nothing from a signed-out person while the re-check is still waiting on D1', async () => {
    const tab1 = await connect(BO);
    const tab2 = await connect(BO);
    await exec('DELETE FROM sessions WHERE id = ?', SESSIONS.bo);
    host.clock += RECHECK_MS;
    // D1 takes time; the other tab's message must not slip past while it does.
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = prepare(sql);
      if (!sql.includes('FROM sessions')) return statement;
      return { bind: (...args) => ({ all: async () => {
        await new Promise(resolve => setTimeout(resolve, 20));
        return statement.bind(...args).all();
      } }) };
    };
    tab1.type(5, 'X');
    tab2.type(0, 'Y');
    await Promise.all([tab1.sync(), tab2.sync()]);
    db.prepare = prepare;
    assert.equal(room.text(), 'hello');
  });

  it('does not close the sender when sending to someone else fails', async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    const broken = await connect({ ...BO, userId: 'bo-2' });
    broken.socket.send = () => { throw new Error('socket already gone'); };
    ann.type(5, '!');
    await ann.sync();
    await bo.sync();
    assert.equal(ann.socket.closed, null);
    assert.equal(bo.text, 'hello!');
  });

  it('closes a joining socket when loading fails, so it blocks nothing', async () => {
    const prepare = db.prepare.bind(db);
    db.prepare = sql => (sql.includes('SELECT body') ? { bind: () => ({ first: async () => { throw new Error('D1 down'); } }) } : prepare(sql));
    const socket = new FakeSocket();
    host.open.push(socket);
    await room.join(socket, { identity: ANN, sessionId: SESSIONS.ann, protocol: PROTOCOL_VERSION, epoch: null });
    db.prepare = prepare;
    assert.equal(socket.closed.code, CLOSE.TRY_AGAIN);
    assert.equal(room.openSockets().length, 0);
  });

  it('closes a socket that joins after the room was closed', async () => {
    await connect(ANN);
    await room.closeRoom();
    const late = await connect(BO);
    assert.equal(late.socket.closed.code, CLOSE.PAGE_DELETED);
  });
});

describe('replacing the whole page', () => {
  const NEW = { title: 'New', body: 'new words' };

  // Records the body of every UPDATE that writes the page, in order.
  function recordPageWrites() {
    const bodies = [];
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = prepare(sql);
      if (!sql.includes('UPDATE lyrics')) return statement;
      return { bind: (...params) => { bodies.push(params[0]); return statement.bind(...params); } };
    };
    return bodies;
  }

  it('puts the new words and title on every screen and in D1', async () => {
    const ann = await connect(ANN);
    const bo = await connect(BO);
    const answer = await room.replace(NEW);
    await ann.sync();
    await bo.sync();
    assert.equal(ann.text, 'new words');
    assert.equal(bo.text, 'new words');
    assert.equal(bo.doc.getMap('meta').get('title'), 'New');
    assert.deepEqual(await readStored(), { body: 'new words', title: 'New', revision: answer.revision });
    assert.equal(answer.updatedAt, host.clock);
  });

  it('writes typed words to D1 before replacing them', async () => {
    const ann = await connect(ANN);
    ann.type(5, ' there');
    await ann.sync();
    const bodies = recordPageWrites();
    await room.replace(NEW);
    assert.deepEqual(bodies, ['hello there', 'new words']);
  });

  it('lands on a room nobody is in', async () => {
    await room.replace(NEW);
    assert.equal((await readStored()).body, 'new words');
  });

  it('lands on a room that was emptied', async () => {
    const ann = await connect(ANN);
    await room.leave(ann.socket);
    await runAlarm(host.clock + EMPTY_AFTER_MS);
    assert.equal(host.storage.loadState().snapshot, null);
    await room.replace(NEW);
    assert.equal((await readStored()).body, 'new words');
  });

  // Holds each page write until its gate is opened, in the order they come.
  function holdPageWrites() {
    const gates = [];
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = prepare(sql);
      if (!sql.includes('UPDATE lyrics')) return statement;
      let open;
      const gate = new Promise(resolve => { open = resolve; });
      gates.push(open);
      return { bind: (...params) => ({ first: async () => { await gate; return statement.bind(...params).first(); } }) };
    };
    return { gates, stop: () => { db.prepare = prepare; } };
  }

  async function untilWrites(held, count) {
    for (let tries = 0; held.gates.length < count; tries += 1) {
      if (tries > 50) throw new Error(`only ${held.gates.length} writes started`);
      await new Promise(resolve => setImmediate(resolve));
    }
  }

  it('keeps the lock after the write-back it waited for ends', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    const held = holdPageWrites();
    const writing = room.writeBack();
    await untilWrites(held, 1);
    const replacing = room.replace(NEW);
    held.gates[0]();
    await writing;
    await untilWrites(held, 2);
    room.writeBack();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(held.gates.length, 2);
    held.gates[1]();
    assert.ok((await replacing).revision);
    held.stop();
  });

  it('does not empty the room while a replace is writing', async () => {
    const ann = await connect(ANN);
    await room.leave(ann.socket);
    const held = holdPageWrites();
    const replacing = room.replace(NEW);
    await untilWrites(held, 1);
    await runAlarm(host.clock + EMPTY_AFTER_MS);
    held.gates[0]();
    assert.ok((await replacing).revision);
    held.stop();
    assert.equal((await readStored()).body, 'new words');
  });

  it('waits for a write-back in flight, so it lands last', async () => {
    const ann = await connect(ANN);
    ann.type(5, '!');
    await ann.sync();
    let release;
    const held = new Promise(resolve => { release = resolve; });
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = prepare(sql);
      if (!sql.includes('UPDATE lyrics')) return statement;
      return { bind: (...params) => ({ first: async () => { await held; return statement.bind(...params).first(); } }) };
    };
    const writing = room.writeBack();
    const replacing = room.replace(NEW);
    release();
    await Promise.all([writing, replacing]);
    db.prepare = prepare;
    await ann.sync();
    assert.equal((await readStored()).body, 'new words');
    assert.equal(ann.text, 'new words');
  });

  it('merges a save made outside the room, then replaces it', async () => {
    const ann = await connect(ANN);
    await exec("UPDATE lyrics SET body = 'hello there', revision = revision + 1 WHERE id = ?", PAGE);
    const answer = await room.replace(NEW);
    await ann.sync();
    assert.ok(answer.revision);
    assert.equal(ann.text, 'new words');
    assert.equal((await readStored()).body, 'new words');
  });

  it('answers busy when D1 fails, and leaves everyone their words', async () => {
    const ann = await connect(ANN);
    const restore = failD1Writes();
    assert.deepEqual(await room.replace(NEW), { error: 'busy' });
    restore();
    await ann.sync();
    assert.equal(ann.text, 'hello');
  });

  it('says not found for a deleted page', async () => {
    await connect(ANN);
    await exec('DELETE FROM lyric_shares WHERE lyric_id = ?', PAGE);
    await exec('DELETE FROM lyrics WHERE id = ?', PAGE);
    assert.deepEqual(await room.replace(NEW), { error: 'not_found' });
  });
});
