(function () {
  'use strict';
  var dbName = 'lori-trusted-state-probe-v1';
  var marker = 'trusted-state-fixture-v1';
  var results = document.getElementById('results');
  var buttons = document.querySelectorAll('button');
  var rows = [];
  var busy = false;
  var clockSample;

  function log(message) {
    rows.push(message);
    if (rows.length > 40) rows.shift();
    results.textContent = rows.join('\n');
  }

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }

  async function check(label, work) {
    var timer;
    try {
      await Promise.race([Promise.resolve().then(work), new Promise(function (_, reject) {
        timer = setTimeout(function () { reject(new Error('Timeout')); }, 10000);
      })]);
      log('PASS ' + label);
    } catch (error) {
      log('FAIL ' + label + ': ' + String(error.name).slice(0, 50) + ' / ' + String(error.message).slice(0, 100));
    } finally {
      clearTimeout(timer);
    }
  }

  async function verifyRoundTrip(keyAlgorithm, signatureAlgorithm) {
    var subtle = window.crypto && window.crypto.subtle;
    requireValue(subtle, 'WebCrypto unavailable');
    // Ephemeral test keys stay in memory. Export only the public key.
    var keys = await subtle.generateKey(keyAlgorithm, false, ['sign', 'verify']);
    var spki = await subtle.exportKey('spki', keys.publicKey);
    var key = await subtle.importKey('spki', spki, keyAlgorithm, false, ['verify']);
    var bytes = new Uint8Array([76, 79, 82, 73, 0, 1]);
    var signature = await subtle.sign(signatureAlgorithm, keys.privateKey, bytes);
    requireValue(await subtle.verify(signatureAlgorithm, key, signature, bytes), 'Valid signature rejected');
    bytes[0] ^= 1;
    requireValue(!(await subtle.verify(signatureAlgorithm, key, signature, bytes)), 'Changed payload accepted');
  }

  async function runtime() {
    log('Context: ' + location.protocol + ', secure=' + String(window.isSecureContext));
    log('Tizen global=' + Boolean(window.tizen) + ', IndexedDB=' + Boolean(window.indexedDB));
    await check('RSA PKCS#1 v1.5 SHA-256, SPKI import and verify', function () {
      return verifyRoundTrip({
        name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
      }, 'RSASSA-PKCS1-v1_5');
    });
    await check('ECDSA P-256 SHA-256, SPKI import and verify', function () {
      return verifyRoundTrip({ name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' });
    });
    await check('getRandomValues 32-byte nonce smoke check', function () {
      var first = crypto.getRandomValues(new Uint8Array(32));
      var second = crypto.getRandomValues(new Uint8Array(32));
      requireValue(first.some(function (byte) { return byte !== 0; }) &&
        second.some(function (byte) { return byte !== 0; }) &&
        first.some(function (byte, index) { return byte !== second[index]; }), 'Unexpected nonce samples');
    });
    await check('UTF-8 round trip and fatal malformed UTF-8 rejection', function () {
      var value = 'Shqip ë Ç 🛰';
      var decoder = new TextDecoder('utf-8', { fatal: true });
      requireValue(decoder.decode(new TextEncoder().encode(value)) === value, 'Unicode mismatch');
      try { decoder.decode(new Uint8Array([0xc3, 0x28])); } catch (error) {
        requireValue(error.name === 'TypeError', 'Unexpected decode error');
        return;
      }
      throw new Error('Malformed UTF-8 accepted');
    });
    await check('structuredClone independent nested values and bytes', function () {
      var original = { data: [new Uint8Array([7])] };
      var clone = structuredClone(original);
      clone.data[0][0] = 8;
      requireValue(original.data[0][0] === 7 && clone.data[0][0] === 8, 'Clone mismatch');
    });
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(dbName, 1);
      var settled = false;
      var timer = setTimeout(function () { settled = true; reject(new Error('Open timeout')); }, 3000);
      request.onupgradeneeded = function () {
        if (settled) request.transaction.abort();
        else request.result.createObjectStore('probe');
      };
      request.onerror = request.onblocked = function () {
        clearTimeout(timer);
        settled = true;
        reject(request.error || new Error('Database blocked'));
      };
      request.onsuccess = function () {
        clearTimeout(timer);
        if (settled) request.result.close();
        else resolve(request.result);
      };
    });
  }

  function transact(db, mode, operation, expectAbort) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction('probe', mode);
      var request;
      var timer = setTimeout(function () {
        reject(new Error('Transaction timeout'));
        try { tx.abort(); } catch (error) { /* Already complete. */ }
      }, 3000);
      tx.oncomplete = function () {
        clearTimeout(timer);
        if (expectAbort) reject(new Error('Interrupted write committed'));
        else resolve(request && request.result);
      };
      tx.onabort = function () {
        clearTimeout(timer);
        if (expectAbort && !tx.error) resolve();
        else reject(tx.error || new Error('Transaction aborted'));
      };
      try { request = operation(tx.objectStore('probe'), tx); } catch (error) {
        reject(error);
        tx.abort();
      }
    });
  }

  async function readPair(db) {
    var pair = [];
    await transact(db, 'readonly', function (store) {
      ['marker', 'sequence'].forEach(function (key, index) {
        var request = store.get(key);
        request.onsuccess = function () { pair[index] = request.result; };
      });
    });
    requireValue(pair[0] === marker && pair[1] === 1, 'Committed pair missing or inconsistent');
  }

  async function storage() {
    await check('IndexedDB commit and explicit interrupted transaction', async function () {
      var db = await openDb();
      try {
        await transact(db, 'readwrite', function (store) {
          store.put(marker, 'marker');
          store.put(1, 'sequence');
        });
        await transact(db, 'readwrite', function (store, tx) {
          store.put('interrupted', 'marker');
          var request = store.put(2, 'sequence');
          request.onsuccess = function () { tx.abort(); };
        }, true);
        await readPair(db);
        log('Marker ready. Fully exit and relaunch before selecting Read marker.');
      } finally { db.close(); }
    });
    await check('IndexedDB bounded 256 KiB write and cleanup', async function () {
      var db = await openDb();
      try {
        await transact(db, 'readwrite', function (store) {
          store.put(new Uint8Array(262144), 'quota-sample');
        });
        await transact(db, 'readwrite', function (store) { store.delete('quota-sample'); });
      } finally { db.close(); }
    });
  }

  function wire(id, action) {
    document.getElementById(id).addEventListener('click', async function () {
      if (busy) return;
      busy = true;
      try { await action(); } finally { busy = false; }
    });
  }

  wire('runtime', runtime);
  wire('storage', storage);
  wire('restart', function () {
    return check('Persisted marker pair (operator confirms restart)', async function () {
      var db = await openDb();
      try { await readPair(db); } finally { db.close(); }
    });
  });
  wire('clock', function () {
    var sample = { wall: Date.now(), mono: window.performance ? performance.now() : null };
    log('Clock UTC=' + new Date(sample.wall).toISOString() + ', monotonic ms=' + sample.mono);
    if (clockSample && sample.mono !== null && clockSample.mono !== null) {
      log('Clock delta ms: wall=' + (sample.wall - clockSample.wall) + ', monotonic=' + (sample.mono - clockSample.mono).toFixed(1));
    }
    clockSample = sample;
  });
  wire('cleanup', function () {
    return check('Delete probe database only', function () {
      return new Promise(function (resolve, reject) {
        var request = indexedDB.deleteDatabase(dbName);
        request.onsuccess = resolve;
        request.onerror = request.onblocked = function () { reject(new Error('Deletion failed or blocked')); };
      });
    });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      var index = Array.prototype.indexOf.call(buttons, document.activeElement);
      var step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
      buttons[(Math.max(index, 0) + step + buttons.length) % buttons.length].focus();
    }
    if (event.keyCode === 10009 || event.key === 'Escape') location.href = 'index.html';
  });
})();
