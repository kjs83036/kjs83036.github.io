// 가짜 드라이브 서버를 띄우고 가져오기 스크립트를 실제로 돌린다. 진짜 드라이브에는 접속하지 않는다.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const tmp = join(root, '.test-tmp-drive');
const FOLDER = 'application/vnd.google-apps.folder';
const TODAY = '2026-12-25';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';

const post = (publishDate, { image, drop } = {}) =>
  `---\n${[
    'title: "비밀제목"',
    `publishDate: "${publishDate}"`,
    'tags: ["시험"]',
    'sourceIds: ["S-0001"]',
    'summary: "비밀요약"',
  ].filter((line) => !drop || !line.startsWith(drop)).join('\n')}\n---\n\n비밀본문\n${image ? `\n![그림](./images/${image})\n` : ''}`;

/** { 이름: 문자열이면 파일, 객체면 폴더 } 를 드라이브 응답으로 바꾼다. 목록은 한 번에 2개씩만 준다. */
function fakeDrive(tree, { status, flaky = 0 } = {}) {
  const items = [{ id: 'root', name: 'root', mimeType: FOLDER }];
  const add = (parent, entries) => {
    for (const [key, value] of Object.entries(entries)) {
      const item = { id: `f${items.length}`, name: key.replace(/#\d+$/, ''), parent };
      items.push(item);
      if (typeof value === 'string') Object.assign(item, { mimeType: 'text/plain', body: value });
      else {
        item.mimeType = FOLDER;
        add(item.id, value);
      }
    }
  };
  add('root', tree);
  const downloads = [];
  let failures = flaky;
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://drive');
    if (status || failures > 0) {
      failures -= 1;
      response.writeHead(status ?? 503).end('비밀오류');
      return;
    }
    if (request.headers.authorization !== 'Bearer token') return void response.writeHead(401).end();
    const parent = /^'(.+)' in parents and trashed = false$/.exec(url.searchParams.get('q') ?? '')?.[1];
    if (parent) {
      const start = Number(url.searchParams.get('pageToken') ?? 0);
      const all = items.filter((item) => item.parent === parent);
      const files = all.slice(start, start + 2).map(({ id, name, mimeType }) => ({ id, name, mimeType }));
      return void response.end(JSON.stringify({ files, ...(start + 2 < all.length && { nextPageToken: String(start + 2) }) }));
    }
    const item = items.find(({ id }) => url.pathname === `/files/${id}`);
    if (!item) return void response.writeHead(404).end();
    if (url.searchParams.get('alt') !== 'media') return void response.end(JSON.stringify({ id: item.id }));
    downloads.push(item.name);
    response.end(item.body);
  });
  return { server, downloads };
}

async function run(tree, { existing = {}, folder = 'root', ...options } = {}) {
  await mkdir(tmp, { recursive: true });
  const dir = await mkdtemp(join(tmp, 'case-'));
  for (const name of ['package.json', 'astro.config.mjs', 'src', 'scripts']) await cp(join(root, name), join(dir, name), { recursive: true });
  const posts = join(dir, 'src/content/posts');
  await rm(posts, { recursive: true });
  await mkdir(join(posts, 'images'), { recursive: true });
  for (const [name, text] of Object.entries(existing)) await writeFile(join(posts, name), text);

  const { server, downloads } = fakeDrive(tree, options);
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const { code, output } = await new Promise((done) => {
    execFile(process.execPath, ['scripts/import-drive.mjs'], {
      cwd: dir,
      env: {
        ...process.env, ASTRO_TELEMETRY_DISABLED: '1', BUILD_DATE: TODAY, NO_PROXY: '127.0.0.1',
        DRIVE_FOLDER_ID: folder, DRIVE_TOKEN: 'token', DRIVE_API: `http://127.0.0.1:${server.address().port}`,
      },
    }, (error, stdout, stderr) => done({ code: error ? error.code : 0, output: stdout + stderr }));
  });
  await new Promise((done) => { server.close(done); });
  assert.doesNotMatch(output, /비밀/, '공개되는 로그에 글 내용이 찍히면 안 된다');
  const files = (await readdir(posts, { recursive: true })).filter((name) => /\.\w+$/.test(name)).sort();
  return { code, output, downloads, files, read: (name) => readFile(join(posts, name), 'utf8') };
}

after(() => rm(tmp, { recursive: true, force: true }));

describe('드라이브 가져오기', { concurrency: 3 }, () => {
  test('발행일이 된 글과 그림을 가져온다', async () => {
    const result = await run({
      '2026-12-24-late.md': post('2026-12-24'),
      'blog_2026-12-25_flat': { '2026-12-25-flat.md': post('2026-12-25', { image: 'flat.svg' }), 'flat.svg': SVG },
      'blog_2026-12-25_nested': { '2026-12-25-nested.md': post('2026-12-25', { image: 'nested.svg' }), images: { 'nested.svg': SVG } },
    });
    assert.equal(result.code, 0, result.output);
    assert.deepEqual(result.files, [
      '2026-12-24-late.md', '2026-12-25-flat.md', '2026-12-25-nested.md', 'images/flat.svg', 'images/nested.svg',
    ]);
  });

  test('미래 글은 내려받지 않고 이름도 찍지 않는다', async () => {
    const result = await run({ '2026-12-26-later.md': post('2026-12-26') });
    assert.equal(result.code, 0, result.output);
    assert.deepEqual(result.files, []);
    assert.deepEqual(result.downloads, []);
    assert.doesNotMatch(result.output, /later/);
  });

  test('잘못된 글만 건너뛰고 나머지는 가져온다', async () => {
    const result = await run({
      '2026-12-25-a-no-title.md': post('2026-12-25', { image: 'a.svg', drop: 'title' }),
      'a.svg': SVG,
      '2026-12-25-b-future.md': post('2026-12-31'),
      '2026-12-25-c-no-image.md': post('2026-12-25', { image: 'none.svg' }),
      '2026-12-25-d-bad-yaml.md': post('2026-12-25').replace('title: "비밀제목"', 'title: "비밀제목'),
      '2026-12-25-e-path.md': post('2026-12-25', { image: '../../../x.svg' }),
      '2026-12-25-f-good.md': post('2026-12-25'),
    });
    assert.equal(result.code, 1);
    assert.deepEqual(result.files, ['2026-12-25-f-good.md']);
    assert.match(result.output, /a-no-title\.md 건너뜀 - 항목 확인 필요: title\n/);
    for (const name of ['b-future', 'c-no-image', 'd-bad-yaml', 'e-path']) assert.match(result.output, new RegExp(`${name}\\.md 건너뜀`));
  });

  test('카테고리는 없어도 가져오고, 목록에 없는 이름이면 건너뛴다', async () => {
    const withCategory = (name) => post('2026-12-25').replace('tags:', `category: "${name}"\ntags:`);
    const result = await run({
      '2026-12-25-known.md': withCategory('보안'),
      '2026-12-25-none.md': post('2026-12-25'),
      '2026-12-25-unknown.md': withCategory('비밀분류'),
    });
    assert.equal(result.code, 1);
    assert.deepEqual(result.files, ['2026-12-25-known.md', '2026-12-25-none.md']);
    assert.match(result.output, /unknown\.md 건너뜀 - 항목 확인 필요: category\n/);
  });

  test('이름 형식이 다른 파일은 개수만 알린다', async () => {
    const result = await run({ '초안메모.md': post('2026-12-25'), '2026-12-25-대문자.md': post('2026-12-25') });
    assert.equal(result.code, 0, result.output);
    assert.deepEqual(result.files, []);
    assert.match(result.output, /건너뛴 파일 2개/);
    assert.doesNotMatch(result.output, /초안메모|대문자/);
  });

  test('이미 공개된 글은 드라이브에서 바뀌거나 지워져도 그대로 둔다', async () => {
    const existing = { '2026-12-20-old.md': '예전 글', '2026-12-21-merged.md': '병합한 글' };
    const result = await run({ '2026-12-20-old.md': post('2026-12-20') }, { existing });
    assert.equal(result.code, 0, result.output);
    assert.equal(await result.read('2026-12-20-old.md'), '예전 글');
    assert.equal(await result.read('2026-12-21-merged.md'), '병합한 글');
  });

  test('이름이 겹치면 건너뛰고 기존 그림을 덮어쓰지 않는다', async () => {
    const result = await run({
      '2026-12-25-twice.md#1': post('2026-12-25'),
      '2026-12-25-twice.md#2': post('2026-12-25'),
      '2026-12-25-image.md': post('2026-12-25', { image: 'used.svg' }),
      'used.svg': SVG,
    }, { existing: { 'images/used.svg': '다른 그림' } });
    assert.equal(result.code, 1);
    assert.deepEqual(result.files, ['images/used.svg']);
    assert.equal(await result.read('images/used.svg'), '다른 그림');
  });

  test('연결에 실패하면 기존 글을 건드리지 않고 실패로 끝난다', async () => {
    const existing = { '2026-12-20-old.md': '예전 글' };
    for (const options of [{ status: 500 }, { status: 403 }, { folder: 'not-shared' }]) {
      const result = await run({ '2026-12-25-new.md': post('2026-12-25') }, { existing, ...options });
      assert.equal(result.code, 1);
      assert.deepEqual(result.files, ['2026-12-20-old.md']);
      assert.match(result.output, /드라이브 응답 오류\((500|403|404)\)/);
    }
  });

  test('잠깐 끊기면 다시 시도한다', async () => {
    const result = await run({ '2026-12-25-new.md': post('2026-12-25') }, { flaky: 2 });
    assert.equal(result.code, 0, result.output);
    assert.deepEqual(result.files, ['2026-12-25-new.md']);
  });
});
