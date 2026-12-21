'use strict';

const {spawn} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MAX_INPUT_BYTES = 512 * 1024;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const FAILURE_MESSAGE = 'Apple judge failed';
const ALLOWED_OUTPUT_KEYS = new Set([
  'sequence', 'inputHash', 'prompt', 'useful', 'failure',
  'inputTokens', 'cachedInputTokens', 'outputTokens', 'milliseconds',
]);

function trustedExecutable(executable) {
  if (typeof executable !== 'string' || !path.isAbsolute(executable) || executable.includes('\0')) return false;
  try {
    const stat = fs.statSync(executable);
    return stat.isFile() && (stat.mode & 0o111) !== 0;
  } catch (_) {
    return false;
  }
}

function validNumber(value) {
  return Number.isFinite(value) && value >= 0;
}

function validRecord(value, expectedHash) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  for (const key of Object.keys(value)) if (!ALLOWED_OUTPUT_KEYS.has(key)) return false;
  if (value.sequence !== 1 || value.inputHash !== expectedHash || typeof value.prompt !== 'string') return false;
  for (const key of ['inputTokens', 'cachedInputTokens', 'outputTokens', 'milliseconds']) {
    if (value[key] !== undefined && (!validNumber(value[key]) || (key!=='milliseconds' && !Number.isSafeInteger(value[key])))) return false;
  }
  if (value.failure !== undefined || value.cachedInputTokens > value.inputTokens) return false;
  return typeof value.useful === 'boolean';
}

function createAppleJudge({executable, timeoutMs = 15000} = {}) {
  if (!trustedExecutable(executable)) throw new TypeError('executable must be an executable absolute path');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs>2147483647) throw new RangeError('Invalid timeoutMs');

  return function judge(input = {}, options = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        (options !== undefined && (!options || typeof options !== 'object' || Array.isArray(options))))
      return Promise.reject(new Error(FAILURE_MESSAGE));
    const {request, memo} = input;
    const signal = options.signal;
    if (typeof request !== 'string' || typeof memo !== 'string' || !request.trim() || !memo.trim())
      return Promise.reject(new Error(FAILURE_MESSAGE));
    const inputLine = JSON.stringify({request, memos: [memo]});
    const inputBytes = Buffer.byteLength(inputLine, 'utf8');
    if (inputBytes > MAX_INPUT_BYTES) return Promise.reject(new Error(FAILURE_MESSAGE));
    if (signal !== undefined && !(signal instanceof AbortSignal))
      return Promise.reject(new Error(FAILURE_MESSAGE));
    if (signal?.aborted) return Promise.reject(new Error(FAILURE_MESSAGE));
    const expectedHash = createHash('sha256').update(inputLine).digest('hex');

    return new Promise((resolve, reject) => {
      let child;
      let settled = false;
      let invalid = false;
      let timer;
      const terminate = () => {
        invalid = true;
        if (child?.pid && !child.killed && child.exitCode===null && child.signalCode===null)
          child.kill('SIGKILL');
      };
      const fail = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', terminate);
        reject(new Error(FAILURE_MESSAGE));
      };
      try {
        child = spawn(executable, [], {shell: false, stdio: ['pipe', 'pipe', 'pipe']});
      } catch (_) {
        fail();
        return;
      }
      let outputBytes = 0;
      timer = setTimeout(terminate, timeoutMs);
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', terminate);
        resolve(Boolean(value));
      };
      if (signal) signal.addEventListener('abort', terminate, {once: true});
      const stdout = [];
      child.stdout.on('data', chunk => {
        outputBytes += chunk.length;
        if (outputBytes > MAX_OUTPUT_BYTES) {
          terminate();
          return;
        }
        stdout.push(chunk);
      });
      // Consume stderr without retaining or exposing it.
      child.stderr.resume();
      // Drain and reap the process even when stdin closes unexpectedly.
      for (const stream of [child,child.stdin,child.stdout,child.stderr])
        stream.on('error', terminate);
      child.on('close', (code, termSignal) => {
        if (invalid || code !== 0 || termSignal || outputBytes > MAX_OUTPUT_BYTES) return fail();
        let output;
        try { output = new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(stdout)); }
        catch (_) { return fail(); }
        if (!output.endsWith('\n')) return fail();
        const body = output.slice(0, -1);
        if (!body || body.includes('\n') || body.includes('\r')) return fail();
        let record;
        try { record = JSON.parse(body); } catch (_) { return fail(); }
        if (!validRecord(record, expectedHash)) return fail();
        return finish(record.useful === true);
      });
      child.stdin.end(inputLine + '\n', 'utf8');
    });
  };
}

module.exports = {createAppleJudge};
